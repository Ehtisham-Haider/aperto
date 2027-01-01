package dev.aperto

import java.util.Locale

data class AndroidPolicySnapshot(
    val enforcementEnabled: Boolean = true,
    val blockYouTubeShorts: Boolean = true,
    val blockInstagramReels: Boolean = true,
    val blockInstagramExplore: Boolean = true,
    val blockedDomains: Set<String> = setOf("tiktok.com", "twitch.tv", "netflix.com", "facebook.com"),
    val blockedPackages: Set<String> = setOf("com.zhiliaoapp.musically", "tv.twitch.android.app"),
    val scheduleMode: String = "study",
    val dailyAllowanceMinutes: Int = 120,
    val usedAllowanceMinutes: Int = 0,
    val resetHour: Int = 4,
    val resetMinute: Int = 0,
    val scheduleWindows: List<AndroidScheduleWindow> = emptyList(),
    val goals: List<AndroidGoal> = emptyList(),
    val tasks: List<AndroidTask> = emptyList(),
    val localOnlyPrivacy: Boolean = true
)

data class AndroidDomainPreset(
    val domain: String,
    val displayName: String,
    val category: String,
    val pairedPackage: String? = null
)

data class PolicyBackupImportResult(
    val snapshot: AndroidPolicySnapshot,
    val sourceSchema: String,
    val importedDomains: Int,
    val importedPackages: Int,
    val importedWindows: Int,
    val importedGoals: Int,
    val importedTasks: Int
)

/**
 * Pure Kotlin domain normalization and cross-platform Policy JSON backup/restore
 * engine for Aperto Android.
 *
 * Uses zero Android framework or third-party JSON dependencies so it compiles
 * and runs directly under standalone kotlinc/JUnit in CI.
 */
object PolicyBackupEngine {
    const val SCHEMA_VERSION: String = "aperto-android-policy/v1"
    private const val MAX_JSON_DEPTH = 32
    private val DOMAIN_LABEL_REGEX = Regex("^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")

    val COMMON_DISTRACTING_DOMAINS: List<AndroidDomainPreset> = listOf(
        AndroidDomainPreset("tiktok.com", "TikTok", "social", "com.zhiliaoapp.musically"),
        AndroidDomainPreset("instagram.com", "Instagram", "social", "com.instagram.android"),
        AndroidDomainPreset("x.com", "X / Twitter", "social", "com.twitter.android"),
        AndroidDomainPreset("twitter.com", "Twitter (Legacy)", "social", "com.twitter.android"),
        AndroidDomainPreset("facebook.com", "Facebook", "social", "com.facebook.katana"),
        AndroidDomainPreset("snapchat.com", "Snapchat", "social", "com.snapchat.android"),
        AndroidDomainPreset("threads.net", "Threads", "social", "com.instagram.barcelona"),
        AndroidDomainPreset("youtube.com", "YouTube", "video", "com.google.android.youtube"),
        AndroidDomainPreset("twitch.tv", "Twitch", "video", "tv.twitch.android.app"),
        AndroidDomainPreset("netflix.com", "Netflix", "video", "com.netflix.mediaclient"),
        AndroidDomainPreset("reddit.com", "Reddit", "forum", "com.reddit.frontpage"),
        AndroidDomainPreset("news.ycombinator.com", "Hacker News", "forum", null),
        AndroidDomainPreset("discord.com", "Discord", "chat", "com.discord")
    )

    val DOMAIN_PRESET_CATEGORIES: List<String> = listOf("all", "social", "video", "forum", "chat")

    fun findDomainPreset(domain: String?): AndroidDomainPreset? {
        val clean = normalizeDomainRule(domain.orEmpty()) ?: return null
        return COMMON_DISTRACTING_DOMAINS.firstOrNull { it.domain.lowercase(Locale.ROOT) == clean }
    }

    fun displayLabelForDomain(domain: String?): String {
        val raw = domain?.trim().orEmpty()
        if (raw.isEmpty()) return ""
        return findDomainPreset(raw)?.displayName ?: (normalizeDomainRule(raw) ?: raw)
    }

    fun filterDomainPresets(query: String, category: String = "all"): List<AndroidDomainPreset> {
        val q = query.trim().lowercase(Locale.ROOT)
        val cat = category.trim().lowercase(Locale.ROOT).ifEmpty { "all" }
        return COMMON_DISTRACTING_DOMAINS.filter { preset ->
            val categoryMatch = cat == "all" || preset.category.lowercase(Locale.ROOT) == cat
            val domain = preset.domain.lowercase(Locale.ROOT)
            val domainMatch = if (q.contains('.')) {
                domain == q || domain.startsWith(q) || domain.endsWith(".$q")
            } else {
                domain.contains(q)
            }
            val queryMatch = q.isEmpty() ||
                preset.displayName.lowercase(Locale.ROOT).contains(q) ||
                preset.category.lowercase(Locale.ROOT).contains(q) ||
                domainMatch
            categoryMatch && queryMatch
        }
    }

    fun toggleBlockedDomain(
        current: Set<String>,
        rawDomain: String,
        effectivelyLocked: Boolean
    ): Result<Set<String>> {
        val clean = normalizeDomainRule(rawDomain)
            ?: return Result.failure(IllegalArgumentException("Enter a valid domain (e.g. reddit.com)."))
        val normalizedCurrent = LinkedHashSet<String>()
        current.forEach { d -> normalizeDomainRule(d)?.let(normalizedCurrent::add) }
        return if (clean in normalizedCurrent) {
            if (effectivelyLocked) {
                Result.failure(IllegalStateException("Commitment Lock is active: blocked websites cannot be removed."))
            } else {
                normalizedCurrent.remove(clean)
                Result.success(normalizedCurrent)
            }
        } else {
            normalizedCurrent.add(clean)
            Result.success(normalizedCurrent)
        }
    }

    fun missingPairedDomainsForPackages(
        currentDomains: Set<String>,
        blockedPackages: Set<String>
    ): Set<String> {
        val normalizedDomains = currentDomains.mapNotNull(::normalizeDomainRule).toSet()
        val normalizedPkgs = blockedPackages.map { it.trim().lowercase(Locale.ROOT) }.toSet()
        val missing = LinkedHashSet<String>()
        COMMON_DISTRACTING_DOMAINS.forEach { preset ->
            val paired = preset.pairedPackage?.lowercase(Locale.ROOT) ?: return@forEach
            if (paired in normalizedPkgs && preset.domain !in normalizedDomains) {
                missing.add(preset.domain)
            }
        }
        return missing
    }

    fun blockPairedDomainsForPackages(
        currentDomains: Set<String>,
        blockedPackages: Set<String>
    ): Set<String> = mergeBlockedDomains(
        currentDomains,
        missingPairedDomainsForPackages(currentDomains, blockedPackages)
    )

    /**
     * Normalizes a user-entered domain, URL, or wildcard rule into a bare
     * lowercase hostname (e.g. `https://www.reddit.com/r/all` -> `reddit.com`,
     * `*.x.com.` -> `x.com`). Returns `null` if invalid.
     */
    fun normalizeDomainRule(raw: String): String? {
        var s = raw.trim().lowercase(Locale.ROOT)
        if (s.isEmpty() || s.contains(' ') || s.contains('\t') || s.contains('\n')) return null

        // Strip scheme (http://, https://, etc.)
        val schemeIdx = s.indexOf("://")
        if (schemeIdx >= 0) {
            s = s.substring(schemeIdx + 3)
        }
        // Strip userinfo if present
        val atIdx = s.lastIndexOf('@')
        if (atIdx >= 0) {
            s = s.substring(atIdx + 1)
        }
        // Strip path, query, hash
        s = s.substringBefore('/').substringBefore('?').substringBefore('#')
        // Strip port
        s = s.substringBefore(':')
        // Strip leading wildcard(s), dots, and www.
        while (s.startsWith("*.")) s = s.removePrefix("*.")
        s = s.trim('.')
        if (s.startsWith("www.")) s = s.removePrefix("www.")
        s = s.trim('.')

        if (s.isEmpty() || s.length > 253 || !s.contains('.')) return null
        val labels = s.split('.')
        if (labels.any { it.isEmpty() || !DOMAIN_LABEL_REGEX.matches(it) }) return null
        return s
    }

    fun mergeBlockedDomains(existing: Set<String>, incoming: Iterable<String>): Set<String> {
        val out = LinkedHashSet<String>()
        existing.forEach { d -> normalizeDomainRule(d)?.let(out::add) }
        incoming.forEach { d -> normalizeDomainRule(d)?.let(out::add) }
        return out
    }

    fun normalizePackageName(raw: String): String? {
        val p = raw.trim()
        if (p.isEmpty() || p.contains(' ') || !p.contains('.')) return null
        val segments = p.split('.')
        if (segments.any { it.isEmpty() }) return null
        return p
    }

    /**
     * Checks whether importing `next` over `current` would weaken protections
     * while a Commitment Lock is effectively active.
     */
    fun isWeakeningImport(current: AndroidPolicySnapshot, next: AndroidPolicySnapshot): Boolean {
        if (current.enforcementEnabled && !next.enforcementEnabled) return true
        if (current.blockYouTubeShorts && !next.blockYouTubeShorts) return true
        if (current.blockInstagramReels && !next.blockInstagramReels) return true
        if (current.blockInstagramExplore && !next.blockInstagramExplore) return true

        val currentDomains = current.blockedDomains.mapNotNull(::normalizeDomainRule).toSet()
        val nextDomains = next.blockedDomains.mapNotNull(::normalizeDomainRule).toSet()
        if (!nextDomains.containsAll(currentDomains)) return true

        val currentPackages = current.blockedPackages.mapNotNull(::normalizePackageName).toSet()
        val nextPackages = next.blockedPackages.mapNotNull(::normalizePackageName).toSet()
        if (!nextPackages.containsAll(currentPackages)) return true

        if (ScheduleEngine.normalizeMode(current.scheduleMode) != "recreation" &&
            ScheduleEngine.normalizeMode(next.scheduleMode) == "recreation"
        ) {
            return true
        }

        val prevAllowance = AndroidAllowanceState(
            dailyLimitMinutes = current.dailyAllowanceMinutes,
            usedMinutes = current.usedAllowanceMinutes,
            resetHour = current.resetHour,
            resetMinute = current.resetMinute
        )
        val nextAllowance = AndroidAllowanceState(
            dailyLimitMinutes = next.dailyAllowanceMinutes,
            usedMinutes = next.usedAllowanceMinutes,
            resetHour = next.resetHour,
            resetMinute = next.resetMinute
        )
        return ScheduleEngine.isWeakeningScheduleChange(
            previousWindows = current.scheduleWindows,
            nextWindows = next.scheduleWindows,
            previousAllowance = prevAllowance,
            nextAllowance = nextAllowance
        )
    }

    /**
     * Exports the current Android policy snapshot as a deterministic, pretty-printed
     * JSON document matching `aperto-android-policy/v1`.
     * Never exports Commitment Lock private material or replay nonces.
     */
    fun exportPolicyJson(snapshot: AndroidPolicySnapshot): String {
        val sb = StringBuilder()
        sb.append("{\n")
        sb.append("  \"schema\": ").append(q(SCHEMA_VERSION)).append(",\n")
        sb.append("  \"enforcementEnabled\": ").append(snapshot.enforcementEnabled).append(",\n")
        sb.append("  \"blockYouTubeShorts\": ").append(snapshot.blockYouTubeShorts).append(",\n")
        sb.append("  \"blockInstagramReels\": ").append(snapshot.blockInstagramReels).append(",\n")
        sb.append("  \"blockInstagramExplore\": ").append(snapshot.blockInstagramExplore).append(",\n")
        sb.append("  \"localOnlyPrivacy\": ").append(snapshot.localOnlyPrivacy).append(",\n")
        sb.append("  \"blockedDomains\": ").append(formatStringArray(snapshot.blockedDomains.mapNotNull(::normalizeDomainRule).sorted())).append(",\n")
        sb.append("  \"blockedPackages\": ").append(formatStringArray(snapshot.blockedPackages.mapNotNull(::normalizePackageName).sorted())).append(",\n")
        sb.append("  \"scheduleMode\": ").append(q(ScheduleEngine.normalizeMode(snapshot.scheduleMode))).append(",\n")
        sb.append("  \"dailyAllowanceMinutes\": ").append(snapshot.dailyAllowanceMinutes.coerceIn(0, 1440)).append(",\n")
        sb.append("  \"usedAllowanceMinutes\": ").append(snapshot.usedAllowanceMinutes.coerceIn(0, 1440)).append(",\n")
        sb.append("  \"resetHour\": ").append(snapshot.resetHour.coerceIn(0, 23)).append(",\n")
        sb.append("  \"resetMinute\": ").append(snapshot.resetMinute.coerceIn(0, 59)).append(",\n")
        sb.append("  \"scheduleWindows\": ").append(formatScheduleWindows(snapshot.scheduleWindows)).append(",\n")
        sb.append("  \"goals\": ").append(formatGoals(snapshot.goals)).append(",\n")
        sb.append("  \"tasks\": ").append(formatTasks(snapshot.tasks)).append("\n")
        sb.append("}")
        return sb.toString()
    }

    /**
     * Parses and normalizes an imported policy JSON document from Android
     * (`aperto-android-policy/v1`), desktop/extension, or daemon format.
     *
     * Rejects malformed JSON and enforces Commitment Lock weakening guards
     * when `isEffectivelyLocked` is `true`.
     */
    fun importPolicyJson(
        rawJson: String,
        current: AndroidPolicySnapshot,
        isEffectivelyLocked: Boolean
    ): Result<PolicyBackupImportResult> {
        val parsed = parseJson(rawJson).getOrElse { return Result.failure(it) }
        val root = parsed as? Map<*, *>
            ?: return Result.failure(IllegalArgumentException("Policy backup JSON must be an object."))

        val schema = stringField(root, "schema") ?: detectSchema(root)

        val ytObj = mapField(root, "youtube")
        val igObj = mapField(root, "instagram")
        val websitesObj = mapField(root, "websites")
        val scheduleObj = mapField(root, "schedule")
        val allowanceObj = mapField(root, "allowance") ?: scheduleObj?.let { mapField(it, "allowance") }

        val enforcementEnabled = boolField(root, "enforcementEnabled")
            ?: boolField(root, "enabled")
            ?: current.enforcementEnabled

        val blockYouTubeShorts = boolField(root, "blockYouTubeShorts")
            ?: boolField(root, "ytShorts")
            ?: ytObj?.let { boolField(it, "blockShorts") }
            ?: current.blockYouTubeShorts

        val blockInstagramReels = boolField(root, "blockInstagramReels")
            ?: boolField(root, "igReels")
            ?: igObj?.let { boolField(it, "blockReels") }
            ?: current.blockInstagramReels

        val blockInstagramExplore = boolField(root, "blockInstagramExplore")
            ?: boolField(root, "igExplore")
            ?: igObj?.let { boolField(it, "blockExplore") }
            ?: current.blockInstagramExplore

        val localOnlyPrivacy = boolField(root, "localOnlyPrivacy") ?: current.localOnlyPrivacy

        val rawDomains = listOfStrings(root, "blockedDomains")
            ?: websitesObj?.let { listOfStrings(it, "blockedDomains") }
        val blockedDomains = if (rawDomains != null) {
            rawDomains.mapNotNull(::normalizeDomainRule).toSet()
        } else {
            current.blockedDomains
        }

        val rawPackages = listOfStrings(root, "blockedPackages")
            ?: extractBlockedPackagesFromAppRules(root["appRules"])
        val blockedPackages = if (rawPackages != null) {
            rawPackages.mapNotNull(::normalizePackageName).toSet()
        } else {
            current.blockedPackages
        }

        val scheduleMode = ScheduleEngine.normalizeMode(
            stringField(root, "scheduleMode")
                ?: scheduleObj?.let { stringField(it, "mode") }
                ?: current.scheduleMode
        )

        val dailyAllowanceMinutes = (
            intField(root, "dailyAllowanceMinutes")
                ?: allowanceObj?.let { intField(it, "dailyLimitMinutes") }
                ?: current.dailyAllowanceMinutes
            ).coerceIn(0, 1440)

        val usedAllowanceMinutes = (
            intField(root, "usedAllowanceMinutes")
                ?: allowanceObj?.let { intField(it, "usedMinutes") }
                ?: current.usedAllowanceMinutes
            ).coerceIn(0, 1440)

        val resetHour = (
            intField(root, "resetHour")
                ?: scheduleObj?.let { intField(it, "resetHour") }
                ?: current.resetHour
            ).coerceIn(0, 23)

        val resetMinute = (
            intField(root, "resetMinute")
                ?: scheduleObj?.let { intField(it, "resetMinute") }
                ?: current.resetMinute
            ).coerceIn(0, 59)

        val rawWindows = root["scheduleWindows"] ?: scheduleObj?.get("windows")
        val scheduleWindows = if (rawWindows is List<*>) {
            parseScheduleWindows(rawWindows)
        } else {
            current.scheduleWindows
        }

        val rawGoals = root["goals"]
        val goals = if (rawGoals is List<*>) {
            parseGoals(rawGoals)
        } else {
            current.goals
        }

        val rawTasks = root["tasks"]
        val tasks = if (rawTasks is List<*>) {
            parseTasks(rawTasks)
        } else {
            current.tasks
        }

        val next = AndroidPolicySnapshot(
            enforcementEnabled = enforcementEnabled,
            blockYouTubeShorts = blockYouTubeShorts,
            blockInstagramReels = blockInstagramReels,
            blockInstagramExplore = blockInstagramExplore,
            blockedDomains = blockedDomains,
            blockedPackages = blockedPackages,
            scheduleMode = scheduleMode,
            dailyAllowanceMinutes = dailyAllowanceMinutes,
            usedAllowanceMinutes = usedAllowanceMinutes,
            resetHour = resetHour,
            resetMinute = resetMinute,
            scheduleWindows = scheduleWindows,
            goals = goals,
            tasks = tasks,
            localOnlyPrivacy = localOnlyPrivacy
        )

        if (isEffectivelyLocked && isWeakeningImport(current, next)) {
            return Result.failure(
                IllegalStateException(
                    "Import rejected: Commitment Lock is active and this backup would weaken existing protections."
                )
            )
        }

        return Result.success(
            PolicyBackupImportResult(
                snapshot = next,
                sourceSchema = schema,
                importedDomains = next.blockedDomains.size,
                importedPackages = next.blockedPackages.size,
                importedWindows = next.scheduleWindows.size,
                importedGoals = next.goals.size,
                importedTasks = next.tasks.size
            )
        )
    }

    private fun detectSchema(root: Map<*, *>): String {
        return when {
            root.containsKey("websites") || root.containsKey("appRules") -> "aperto-daemon/v1"
            root.containsKey("youtube") || root.containsKey("instagram") -> "aperto-extension-or-desktop/v1"
            else -> "unknown"
        }
    }

    private fun extractBlockedPackagesFromAppRules(raw: Any?): List<String>? {
        val list = raw as? List<*> ?: return null
        val pkgs = mutableListOf<String>()
        for (item in list) {
            val map = item as? Map<*, *> ?: continue
            val decision = stringField(map, "decision")?.lowercase(Locale.ROOT) ?: "block"
            if (decision != "block") continue
            val ids = listOfStrings(map, "identifiers") ?: listOfStrings(map, "processNames") ?: emptyList()
            for (id in ids) {
                if (id.contains('.') && !id.contains(' ') && !id.endsWith(".exe", ignoreCase = true)) {
                    pkgs.add(id.trim())
                }
            }
        }
        return pkgs
    }

    private fun parseScheduleWindows(list: List<*>): List<AndroidScheduleWindow> {
        val out = mutableListOf<AndroidScheduleWindow>()
        for ((idx, item) in list.withIndex()) {
            val map = item as? Map<*, *> ?: continue
            val id = stringField(map, "id")?.trim()?.ifEmpty { null } ?: "win-import-${idx + 1}"
            val name = stringField(map, "name")?.trim()?.ifEmpty { null } ?: "Focus Window"
            val mode = ScheduleEngine.normalizeMode(stringField(map, "mode") ?: "study")
            val days = (map["daysOfWeek"] as? List<*>)
                ?.mapNotNull { (it as? Number)?.toInt() }
                ?.filter { it in 1..7 }
                ?.toSet()
                ?.ifEmpty { setOf(1, 2, 3, 4, 5) }
                ?: setOf(1, 2, 3, 4, 5)
            val startHour = (intField(map, "startHour") ?: parseHour(stringField(map, "startTime")) ?: 9).coerceIn(0, 23)
            val startMinute = (intField(map, "startMinute") ?: parseMinute(stringField(map, "startTime")) ?: 0).coerceIn(0, 59)
            val endHour = (intField(map, "endHour") ?: parseHour(stringField(map, "endTime")) ?: 17).coerceIn(0, 23)
            val endMinute = (intField(map, "endMinute") ?: parseMinute(stringField(map, "endTime")) ?: 0).coerceIn(0, 59)
            val allDay = boolField(map, "allDay") ?: false
            val enabled = boolField(map, "enabled") ?: true
            out.add(
                AndroidScheduleWindow(
                    id = id,
                    name = name,
                    mode = mode,
                    daysOfWeek = days,
                    startHour = startHour,
                    startMinute = startMinute,
                    endHour = endHour,
                    endMinute = endMinute,
                    allDay = allDay,
                    enabled = enabled
                )
            )
        }
        return out
    }

    private fun parseHour(hhmm: String?): Int? {
        if (hhmm == null || !hhmm.contains(':')) return null
        return hhmm.substringBefore(':').trim().toIntOrNull()
    }

    private fun parseMinute(hhmm: String?): Int? {
        if (hhmm == null || !hhmm.contains(':')) return null
        return hhmm.substringAfter(':').trim().toIntOrNull()
    }

    private fun parseGoals(list: List<*>): List<AndroidGoal> {
        val out = mutableListOf<AndroidGoal>()
        for ((idx, item) in list.withIndex()) {
            val map = item as? Map<*, *> ?: continue
            val title = stringField(map, "title")?.trim().orEmpty()
            if (title.isEmpty()) continue
            val id = stringField(map, "id")?.trim()?.ifEmpty { null } ?: "goal-import-${idx + 1}"
            val completed = boolField(map, "completed") ?: false
            val category = GoalsEngine.normalizeCategory(stringField(map, "category") ?: "focus")
            val rawMilestones = map["milestones"] as? List<*> ?: emptyList<Any>()
            val milestones = rawMilestones.mapIndexedNotNull { mIdx, mItem ->
                val mMap = mItem as? Map<*, *> ?: return@mapIndexedNotNull null
                val mTitle = stringField(mMap, "title")?.trim().orEmpty()
                if (mTitle.isEmpty()) return@mapIndexedNotNull null
                val mId = stringField(mMap, "id")?.trim()?.ifEmpty { null } ?: "ms-import-${idx + 1}-${mIdx + 1}"
                AndroidMilestone(
                    id = mId,
                    title = mTitle,
                    completed = boolField(mMap, "completed") ?: false
                )
            }
            out.add(
                AndroidGoal(
                    id = id,
                    title = title,
                    completed = completed,
                    category = category,
                    milestones = milestones
                )
            )
        }
        return out
    }

    private fun parseTasks(list: List<*>): List<AndroidTask> {
        val out = mutableListOf<AndroidTask>()
        for ((idx, item) in list.withIndex()) {
            val map = item as? Map<*, *> ?: continue
            val title = stringField(map, "title")?.trim().orEmpty()
            if (title.isEmpty()) continue
            val id = stringField(map, "id")?.trim()?.ifEmpty { null } ?: "task-import-${idx + 1}"
            val cadence = GoalsEngine.normalizeCadence(stringField(map, "cadence") ?: "daily")
            val goalId = stringField(map, "goalId")?.trim().orEmpty()
            val completed = boolField(map, "completed") ?: false
            out.add(
                AndroidTask(
                    id = id,
                    title = title,
                    cadence = cadence,
                    goalId = goalId,
                    completed = completed
                )
            )
        }
        return out
    }

    private fun formatStringArray(values: List<String>): String {
        return values.joinToString(prefix = "[", postfix = "]", separator = ", ") { q(it) }
    }

    private fun formatScheduleWindows(windows: List<AndroidScheduleWindow>): String {
        if (windows.isEmpty()) return "[]"
        return windows.joinToString(prefix = "[\n", postfix = "\n  ]", separator = ",\n") { w ->
            val days = w.daysOfWeek.filter { it in 1..7 }.sorted().joinToString(", ")
            "    {" +
                "\"id\": ${q(w.id)}, " +
                "\"name\": ${q(w.name)}, " +
                "\"mode\": ${q(ScheduleEngine.normalizeMode(w.mode))}, " +
                "\"daysOfWeek\": [$days], " +
                "\"startHour\": ${w.startHour.coerceIn(0, 23)}, " +
                "\"startMinute\": ${w.startMinute.coerceIn(0, 59)}, " +
                "\"endHour\": ${w.endHour.coerceIn(0, 23)}, " +
                "\"endMinute\": ${w.endMinute.coerceIn(0, 59)}, " +
                "\"allDay\": ${w.allDay}, " +
                "\"enabled\": ${w.enabled}" +
                "}"
        }
    }

    private fun formatGoals(goals: List<AndroidGoal>): String {
        if (goals.isEmpty()) return "[]"
        return goals.joinToString(prefix = "[\n", postfix = "\n  ]", separator = ",\n") { g ->
            val ms = g.milestones.joinToString(prefix = "[", postfix = "]", separator = ", ") { m ->
                "{\"id\": ${q(m.id)}, \"title\": ${q(m.title)}, \"completed\": ${m.completed}}"
            }
            "    {" +
                "\"id\": ${q(g.id)}, " +
                "\"title\": ${q(g.title)}, " +
                "\"completed\": ${g.completed}, " +
                "\"category\": ${q(GoalsEngine.normalizeCategory(g.category))}, " +
                "\"milestones\": $ms" +
                "}"
        }
    }

    private fun formatTasks(tasks: List<AndroidTask>): String {
        if (tasks.isEmpty()) return "[]"
        return tasks.joinToString(prefix = "[\n", postfix = "\n  ]", separator = ",\n") { t ->
            "    {" +
                "\"id\": ${q(t.id)}, " +
                "\"title\": ${q(t.title)}, " +
                "\"cadence\": ${q(GoalsEngine.normalizeCadence(t.cadence))}, " +
                "\"goalId\": ${q(t.goalId)}, " +
                "\"completed\": ${t.completed}" +
                "}"
        }
    }

    fun escapeJsonString(value: String): String {
        val sb = StringBuilder(value.length + 2)
        for (ch in value) {
            when (ch) {
                '\\' -> sb.append("\\\\")
                '"' -> sb.append("\\\"")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> {
                    if (ch.code < 0x20) {
                        sb.append(String.format(Locale.ROOT, "\\u%04x", ch.code))
                    } else {
                        sb.append(ch)
                    }
                }
            }
        }
        return sb.toString()
    }

    private fun q(value: String): String = "\"${escapeJsonString(value)}\""

    private fun mapField(map: Map<*, *>, key: String): Map<*, *>? = map[key] as? Map<*, *>

    private fun stringField(map: Map<*, *>, key: String): String? = map[key] as? String

    private fun boolField(map: Map<*, *>, key: String): Boolean? = map[key] as? Boolean

    private fun intField(map: Map<*, *>, key: String): Int? = (map[key] as? Number)?.toInt()

    private fun listOfStrings(map: Map<*, *>, key: String): List<String>? {
        val list = map[key] as? List<*> ?: return null
        return list.mapNotNull { it as? String }
    }

    /**
     * Strict recursive-descent JSON parser with zero external dependencies.
     */
    fun parseJson(raw: String): Result<Any?> {
        return try {
            val parser = JsonParser(raw)
            val value = parser.parseValue(0)
            parser.skipWhitespace()
            if (!parser.isAtEnd()) {
                return Result.failure(IllegalArgumentException("Unexpected trailing content at index ${parser.pos}."))
            }
            Result.success(value)
        } catch (e: IllegalArgumentException) {
            Result.failure(e)
        }
    }

    private class JsonParser(private val src: String) {
        var pos: Int = 0

        fun isAtEnd(): Boolean = pos >= src.length

        fun skipWhitespace() {
            while (pos < src.length && (src[pos] == ' ' || src[pos] == '\n' || src[pos] == '\r' || src[pos] == '\t')) {
                pos++
            }
        }

        fun parseValue(depth: Int): Any? {
            if (depth > MAX_JSON_DEPTH) {
                throw IllegalArgumentException("JSON nesting exceeds maximum depth of $MAX_JSON_DEPTH.")
            }
            skipWhitespace()
            if (isAtEnd()) throw IllegalArgumentException("Unexpected end of JSON input.")
            return when (src[pos]) {
                '{' -> parseObject(depth + 1)
                '[' -> parseArray(depth + 1)
                '"' -> parseString()
                't' -> parseLiteral("true", true)
                'f' -> parseLiteral("false", false)
                'n' -> parseLiteral("null", null)
                '-', in '0'..'9' -> parseNumber()
                else -> throw IllegalArgumentException("Unexpected character '${src[pos]}' at index $pos.")
            }
        }

        private fun parseObject(depth: Int): Map<String, Any?> {
            pos++ // '{'
            val map = LinkedHashMap<String, Any?>()
            skipWhitespace()
            if (!isAtEnd() && src[pos] == '}') {
                pos++
                return map
            }
            while (true) {
                skipWhitespace()
                if (isAtEnd() || src[pos] != '"') {
                    throw IllegalArgumentException("Expected object key string at index $pos.")
                }
                val key = parseString()
                skipWhitespace()
                if (isAtEnd() || src[pos] != ':') {
                    throw IllegalArgumentException("Expected ':' after object key at index $pos.")
                }
                pos++
                val value = parseValue(depth)
                map[key] = value
                skipWhitespace()
                if (isAtEnd()) throw IllegalArgumentException("Unterminated JSON object.")
                when (src[pos]) {
                    ',' -> pos++
                    '}' -> {
                        pos++
                        return map
                    }
                    else -> throw IllegalArgumentException("Expected ',' or '}' at index $pos.")
                }
            }
        }

        private fun parseArray(depth: Int): List<Any?> {
            pos++ // '['
            val list = ArrayList<Any?>()
            skipWhitespace()
            if (!isAtEnd() && src[pos] == ']') {
                pos++
                return list
            }
            while (true) {
                list.add(parseValue(depth))
                skipWhitespace()
                if (isAtEnd()) throw IllegalArgumentException("Unterminated JSON array.")
                when (src[pos]) {
                    ',' -> pos++
                    ']' -> {
                        pos++
                        return list
                    }
                    else -> throw IllegalArgumentException("Expected ',' or ']' at index $pos.")
                }
            }
        }

        private fun parseString(): String {
            pos++ // opening '"'
            val sb = StringBuilder()
            while (pos < src.length) {
                val ch = src[pos++]
                when (ch) {
                    '"' -> return sb.toString()
                    '\\' -> {
                        if (pos >= src.length) throw IllegalArgumentException("Unterminated escape sequence.")
                        val esc = src[pos++]
                        when (esc) {
                            '"' -> sb.append('"')
                            '\\' -> sb.append('\\')
                            '/' -> sb.append('/')
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000C')
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'u' -> {
                                if (pos + 4 > src.length) throw IllegalArgumentException("Invalid unicode escape.")
                                val hex = src.substring(pos, pos + 4)
                                val code = hex.toIntOrNull(16)
                                    ?: throw IllegalArgumentException("Invalid unicode escape '\\u$hex'.")
                                sb.append(code.toChar())
                                pos += 4
                            }
                            else -> throw IllegalArgumentException("Invalid escape character '\\$esc'.")
                        }
                    }
                    else -> sb.append(ch)
                }
            }
            throw IllegalArgumentException("Unterminated JSON string.")
        }

        private fun parseLiteral(literal: String, value: Any?): Any? {
            if (!src.startsWith(literal, pos)) {
                throw IllegalArgumentException("Expected '$literal' at index $pos.")
            }
            pos += literal.length
            return value
        }

        private fun parseNumber(): Number {
            val start = pos
            if (src[pos] == '-') pos++
            if (isAtEnd() || src[pos] !in '0'..'9') {
                throw IllegalArgumentException("Invalid number at index $start.")
            }
            while (!isAtEnd() && src[pos] in '0'..'9') pos++
            var isDouble = false
            if (!isAtEnd() && src[pos] == '.') {
                isDouble = true
                pos++
                if (isAtEnd() || src[pos] !in '0'..'9') {
                    throw IllegalArgumentException("Invalid fractional number at index $start.")
                }
                while (!isAtEnd() && src[pos] in '0'..'9') pos++
            }
            if (!isAtEnd() && (src[pos] == 'e' || src[pos] == 'E')) {
                isDouble = true
                pos++
                if (!isAtEnd() && (src[pos] == '+' || src[pos] == '-')) pos++
                if (isAtEnd() || src[pos] !in '0'..'9') {
                    throw IllegalArgumentException("Invalid exponent in number at index $start.")
                }
                while (!isAtEnd() && src[pos] in '0'..'9') pos++
            }
            val token = src.substring(start, pos)
            return if (isDouble) {
                token.toDoubleOrNull() ?: throw IllegalArgumentException("Invalid number '$token'.")
            } else {
                token.toLongOrNull() ?: throw IllegalArgumentException("Invalid integer '$token'.")
            }
        }
    }
}
