package dev.aperto

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.net.VpnService
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.util.UUID

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val store = PolicyStore(this)
        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = androidx.compose.ui.graphics.Color(0xFF14B8A6),
                    secondary = androidx.compose.ui.graphics.Color(0xFF0D9488)
                )
            ) {
                ApertoApp(store)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ApertoApp(store: PolicyStore) {
    val context = LocalContext.current
    var state by remember {
        val loaded = store.load()
        val (rolled, didReset) = ScheduleEngine.rolloverAllowanceIfNeeded(loaded.toAllowanceState())
        val initial = if (didReset || loaded.lastAllowanceResetDate != rolled.lastResetDate) {
            loaded.withAllowanceState(rolled).also { store.save(it) }
        } else {
            loaded
        }
        mutableStateOf(initial)
    }
    var vpnActive by remember { mutableStateOf(ApertoVpnService.isRunning) }
    var blockedDnsCount by remember { mutableLongStateOf(ApertoVpnService.blockedDnsCount) }
    var allowedDnsCount by remember { mutableLongStateOf(ApertoVpnService.allowedDnsCount) }
    var upstreamFailureCount by remember { mutableLongStateOf(ApertoVpnService.upstreamFailureCount) }
    var lastBlockedDomain by remember { mutableStateOf(ApertoVpnService.lastBlockedDomain) }
    var upstreamDnsServers by remember { mutableStateOf(ApertoVpnService.upstreamDnsServers) }
    var usingFallbackDnsOnly by remember { mutableStateOf(ApertoVpnService.usingFallbackDnsOnly) }
    var privateDnsActive by remember { mutableStateOf(ApertoVpnService.privateDnsActive) }
    var privateDnsServerName by remember { mutableStateOf(ApertoVpnService.privateDnsServerName) }
    var appMonitorActive by remember { mutableStateOf(AppBlockMonitorService.isRunning) }
    var hasUsageAccess by remember { mutableStateOf(AppBlockMonitorService.hasUsageStatsPermission(context)) }
    var hasOverlayPermission by remember { mutableStateOf(AppBlockMonitorService.hasOverlayPermission(context)) }
    var blockedAppLaunches by remember { mutableLongStateOf(AppBlockMonitorService.blockedAppLaunches) }
    var lastBlockedPackage by remember { mutableStateOf(AppBlockMonitorService.lastBlockedPackage) }
    var accessibilityActive by remember { mutableStateOf(ApertoAccessibilityService.isConnected) }
    var accessibilityEnabledInSettings by remember { mutableStateOf(ApertoAccessibilityService.isServiceEnabledInSettings(context)) }
    var blockedSurfacesCount by remember { mutableLongStateOf(ApertoAccessibilityService.blockedSurfacesCount) }
    var eventsInspectedCount by remember { mutableLongStateOf(ApertoAccessibilityService.eventsInspectedCount) }
    var youtubeShortsBlockedCount by remember { mutableLongStateOf(ApertoAccessibilityService.youtubeShortsBlockedCount) }
    var instagramReelsBlockedCount by remember { mutableLongStateOf(ApertoAccessibilityService.instagramReelsBlockedCount) }
    var instagramExploreBlockedCount by remember { mutableLongStateOf(ApertoAccessibilityService.instagramExploreBlockedCount) }
    var lastBlockedSurface by remember { mutableStateOf(ApertoAccessibilityService.lastBlockedSurface) }
    var lastMatchedSignalKind by remember { mutableStateOf(ApertoAccessibilityService.lastMatchedSignalKind) }
    var lastInspectedPackage by remember { mutableStateOf(ApertoAccessibilityService.lastInspectedPackage) }
    var lastAccessibilityEventEpochMs by remember { mutableLongStateOf(ApertoAccessibilityService.lastEventEpochMs) }
    var analyticsSnapshot by remember { mutableStateOf(store.loadAnalytics()) }
    var tab by remember { mutableIntStateOf(0) }

    LaunchedEffect(tab) {
        var tick = 0
        while (true) {
            if (tick % 5 == 0) {
                ApertoVpnService.inspectNetworkDnsStatus(context)
                analyticsSnapshot = store.loadAnalytics()
            }
            tick++
            vpnActive = ApertoVpnService.isRunning
            blockedDnsCount = ApertoVpnService.blockedDnsCount
            allowedDnsCount = ApertoVpnService.allowedDnsCount
            upstreamFailureCount = ApertoVpnService.upstreamFailureCount
            lastBlockedDomain = ApertoVpnService.lastBlockedDomain
            upstreamDnsServers = ApertoVpnService.upstreamDnsServers
            usingFallbackDnsOnly = ApertoVpnService.usingFallbackDnsOnly
            privateDnsActive = ApertoVpnService.privateDnsActive
            privateDnsServerName = ApertoVpnService.privateDnsServerName
            appMonitorActive = AppBlockMonitorService.isRunning
            hasUsageAccess = AppBlockMonitorService.hasUsageStatsPermission(context)
            hasOverlayPermission = AppBlockMonitorService.hasOverlayPermission(context)
            blockedAppLaunches = AppBlockMonitorService.blockedAppLaunches
            lastBlockedPackage = AppBlockMonitorService.lastBlockedPackage
            accessibilityActive = ApertoAccessibilityService.isConnected
            accessibilityEnabledInSettings = ApertoAccessibilityService.isServiceEnabledInSettings(context)
            blockedSurfacesCount = ApertoAccessibilityService.blockedSurfacesCount
            eventsInspectedCount = ApertoAccessibilityService.eventsInspectedCount
            youtubeShortsBlockedCount = ApertoAccessibilityService.youtubeShortsBlockedCount
            instagramReelsBlockedCount = ApertoAccessibilityService.instagramReelsBlockedCount
            instagramExploreBlockedCount = ApertoAccessibilityService.instagramExploreBlockedCount
            lastBlockedSurface = ApertoAccessibilityService.lastBlockedSurface
            lastMatchedSignalKind = ApertoAccessibilityService.lastMatchedSignalKind
            lastInspectedPackage = ApertoAccessibilityService.lastInspectedPackage
            lastAccessibilityEventEpochMs = ApertoAccessibilityService.lastEventEpochMs
            kotlinx.coroutines.delay(1000L)
        }
    }

    fun update(next: AndroidAppState) {
        state = next
        store.save(next)
        if (vpnActive) {
            val reload = Intent(context, ApertoVpnService::class.java).setAction(ApertoVpnService.ACTION_RELOAD)
            context.startService(reload)
        }
        if (appMonitorActive) {
            val reloadMonitor = Intent(context, AppBlockMonitorService::class.java).setAction(AppBlockMonitorService.ACTION_RELOAD)
            context.startService(reloadMonitor)
        }
    }

    fun openSystemSettings(intent: Intent) {
        try {
            context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
            // Ignore on restricted OEM builds missing a specific settings activity.
        }
    }

    fun toggleAppMonitor(enable: Boolean) {
        if (enable) {
            val start = Intent(context, AppBlockMonitorService::class.java).setAction(AppBlockMonitorService.ACTION_START)
            context.startForegroundService(start)
            appMonitorActive = true
        } else if (!state.isEffectivelyLocked()) {
            val stop = Intent(context, AppBlockMonitorService::class.java).setAction(AppBlockMonitorService.ACTION_STOP)
            context.startService(stop)
            appMonitorActive = false
        }
    }

    val vpnLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val start = Intent(context, ApertoVpnService::class.java).setAction(ApertoVpnService.ACTION_START)
            context.startForegroundService(start)
            vpnActive = true
        }
    }

    fun toggleVpn(enable: Boolean) {
        if (enable) {
            val prepare = VpnService.prepare(context)
            if (prepare != null) {
                vpnLauncher.launch(prepare)
            } else {
                val start = Intent(context, ApertoVpnService::class.java).setAction(ApertoVpnService.ACTION_START)
                context.startForegroundService(start)
                vpnActive = true
            }
        } else if (!state.isEffectivelyLocked()) {
            val stop = Intent(context, ApertoVpnService::class.java).setAction(ApertoVpnService.ACTION_STOP)
            context.startService(stop)
            vpnActive = false
        }
    }

    if (!state.onboardingComplete) {
        OnboardingScreen(
            onStart = {
                update(state.copy(onboardingComplete = true))
            }
        )
        return
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Aperto", fontWeight = FontWeight.Bold) }
            )
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(selected = tab == 0, onClick = { tab = 0 }, icon = { Icon(Icons.Default.Home, null) }, label = { Text("Focus") })
                NavigationBarItem(selected = tab == 1, onClick = { tab = 1 }, icon = { Icon(Icons.Default.Flag, null) }, label = { Text("Goals") })
                NavigationBarItem(selected = tab == 2, onClick = { tab = 2 }, icon = { Icon(Icons.Default.Shield, null) }, label = { Text("Filters") })
                NavigationBarItem(selected = tab == 3, onClick = { tab = 3 }, icon = { Icon(Icons.Default.Lock, null) }, label = { Text("Lock") })
                NavigationBarItem(selected = tab == 4, onClick = { tab = 4 }, icon = { Icon(Icons.Default.Settings, null) }, label = { Text("Settings") })
            }
        }
    ) { innerPadding ->
        Box(modifier = Modifier.padding(innerPadding).fillMaxSize()) {
            when (tab) {
                0 -> DashboardScreen(
                    state = state,
                    vpnActive = vpnActive,
                    blockedDnsCount = blockedDnsCount,
                    allowedDnsCount = allowedDnsCount,
                    upstreamFailureCount = upstreamFailureCount,
                    lastBlockedDomain = lastBlockedDomain,
                    upstreamDnsServers = upstreamDnsServers,
                    usingFallbackDnsOnly = usingFallbackDnsOnly,
                    privateDnsActive = privateDnsActive,
                    privateDnsServerName = privateDnsServerName,
                    appMonitorActive = appMonitorActive,
                    hasUsageAccess = hasUsageAccess,
                    hasOverlayPermission = hasOverlayPermission,
                    blockedAppLaunches = blockedAppLaunches,
                    lastBlockedPackage = lastBlockedPackage,
                    accessibilityActive = accessibilityActive,
                    accessibilityEnabledInSettings = accessibilityEnabledInSettings,
                    blockedSurfacesCount = blockedSurfacesCount,
                    eventsInspectedCount = eventsInspectedCount,
                    youtubeShortsBlockedCount = youtubeShortsBlockedCount,
                    instagramReelsBlockedCount = instagramReelsBlockedCount,
                    instagramExploreBlockedCount = instagramExploreBlockedCount,
                    lastBlockedSurface = lastBlockedSurface,
                    lastMatchedSignalKind = lastMatchedSignalKind,
                    lastInspectedPackage = lastInspectedPackage,
                    lastAccessibilityEventEpochMs = lastAccessibilityEventEpochMs,
                    onToggleVpn = ::toggleVpn,
                    onToggleAppMonitor = ::toggleAppMonitor,
                    onOpenUsageSettings = { openSystemSettings(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) },
                    onOpenOverlaySettings = {
                        openSystemSettings(
                            Intent(
                                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                Uri.parse("package:${context.packageName}")
                            )
                        )
                    },
                    onOpenAccessibilitySettings = { openSystemSettings(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) },
                    onOpenNetworkSettings = { openSystemSettings(Intent(Settings.ACTION_WIRELESS_SETTINGS)) },
                    onConsumeAllowance = { mins ->
                        val result = ScheduleEngine.consumeAllowance(
                            allowance = state.toAllowanceState(),
                            minutes = mins,
                            windows = state.scheduleWindows,
                            fallbackMode = state.scheduleMode
                        )
                        result.onSuccess { eval ->
                            update(state.withAllowanceState(eval.allowance))
                        }
                    },
                    analyticsSnapshot = analyticsSnapshot,
                    onExportAnalyticsCsv = { csv ->
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/csv"
                            putExtra(Intent.EXTRA_SUBJECT, "Aperto Android Focus Analytics")
                            putExtra(Intent.EXTRA_TEXT, csv)
                        }
                        try {
                            context.startActivity(Intent.createChooser(sendIntent, "Export Focus Analytics CSV"))
                        } catch (_: Exception) {
                            // Ignore if no share target is available.
                        }
                    },
                    onClearAnalytics = {
                        store.clearAnalytics()
                        analyticsSnapshot = AnalyticsSnapshot()
                    }
                )
                1 -> GoalsScreen(
                    state = state,
                    analyticsSnapshot = analyticsSnapshot,
                    onUpdate = ::update,
                    onShareReview = { markdown ->
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_SUBJECT, "Aperto Progress Review")
                            putExtra(Intent.EXTRA_TEXT, markdown)
                        }
                        try {
                            context.startActivity(Intent.createChooser(sendIntent, "Share Progress Review"))
                        } catch (_: Exception) {
                            // Ignore if no share target is available.
                        }
                    }
                )
                2 -> FiltersScreen(state, ::update)
                3 -> CommitmentLockScreen(state, ::update)
                4 -> SettingsScreen(
                    state = state,
                    onUpdate = ::update,
                    onShareBackup = { json ->
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "application/json"
                            putExtra(Intent.EXTRA_SUBJECT, "Aperto Android Policy Backup")
                            putExtra(Intent.EXTRA_TEXT, json)
                        }
                        try {
                            context.startActivity(Intent.createChooser(sendIntent, "Share Policy Backup"))
                        } catch (_: Exception) {
                            // Ignore if no share target is available.
                        }
                    }
                )
            }
        }
    }
}

@Composable
private fun OnboardingScreen(onStart: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().padding(28.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text("Aperto", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        Text("Open to what matters. Closed to the noise.", style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(20.dp))
        Text(
            "Aperto filters distractions locally on your device using an on-device VPN shield, " +
                "goal-aligned rules, recreation allowances, and optional Commitment Locks. " +
                "Zero browsing history ever leaves your phone.",
            style = MaterialTheme.typography.bodyMedium
        )
        Spacer(Modifier.height(28.dp))
        Button(onClick = onStart, modifier = Modifier.fillMaxWidth()) {
            Text("Get Started")
        }
    }
}

@Composable
private fun DashboardScreen(
    state: AndroidAppState,
    vpnActive: Boolean,
    blockedDnsCount: Long,
    allowedDnsCount: Long,
    upstreamFailureCount: Long,
    lastBlockedDomain: String,
    upstreamDnsServers: List<String>,
    usingFallbackDnsOnly: Boolean,
    privateDnsActive: Boolean,
    privateDnsServerName: String,
    appMonitorActive: Boolean,
    hasUsageAccess: Boolean,
    hasOverlayPermission: Boolean,
    blockedAppLaunches: Long,
    lastBlockedPackage: String,
    accessibilityActive: Boolean,
    accessibilityEnabledInSettings: Boolean,
    blockedSurfacesCount: Long,
    eventsInspectedCount: Long,
    youtubeShortsBlockedCount: Long,
    instagramReelsBlockedCount: Long,
    instagramExploreBlockedCount: Long,
    lastBlockedSurface: String,
    lastMatchedSignalKind: SurfaceMatchKind,
    lastInspectedPackage: String,
    lastAccessibilityEventEpochMs: Long,
    onToggleVpn: (Boolean) -> Unit,
    onToggleAppMonitor: (Boolean) -> Unit,
    onOpenUsageSettings: () -> Unit,
    onOpenOverlaySettings: () -> Unit,
    onOpenAccessibilitySettings: () -> Unit,
    onOpenNetworkSettings: () -> Unit,
    onConsumeAllowance: (Int) -> Unit,
    analyticsSnapshot: AnalyticsSnapshot,
    onExportAnalyticsCsv: (String) -> Unit,
    onClearAnalytics: () -> Unit
) {
    val scheduleEval = state.evaluateSchedule()
    val remaining = scheduleEval.remainingMinutes
    val effectivelyLocked = state.isEffectivelyLocked()
    val enforcementDecision = ScheduleEngine.resolveEffectiveEnforcement(
        configEnabled = state.enforcementEnabled,
        windows = state.scheduleWindows,
        fallbackMode = state.scheduleMode,
        allowance = state.toAllowanceState(),
        commitmentLocked = effectivelyLocked
    )
    val privateDnsWarning = DnsDiagnostics.formatPrivateDnsWarning(privateDnsActive, privateDnsServerName)
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Local VPN Focus Shield", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text(if (vpnActive) "Active — filtering blocked domains on-device." else "Inactive — tap to grant VPN permission and activate.")
                if (vpnActive) {
                    val lastDomainLabel = if (lastBlockedDomain.isNotBlank()) {
                        val friendly = PolicyBackupEngine.displayLabelForDomain(lastBlockedDomain)
                        if (friendly != lastBlockedDomain) "$friendly ($lastBlockedDomain)" else lastBlockedDomain
                    } else {
                        ""
                    }
                    Text(
                        "DNS Queries: $blockedDnsCount blocked • $allowedDnsCount allowed" +
                            if (upstreamFailureCount > 0) " • $upstreamFailureCount upstream error(s)" else "",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        "Upstream DNS: ${DnsDiagnostics.formatUpstreamSummary(upstreamDnsServers, usingFallbackDnsOnly)}",
                        style = MaterialTheme.typography.bodySmall
                    )
                    if (lastDomainLabel.isNotBlank()) {
                        Text(
                            "Last blocked: $lastDomainLabel",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
                if (privateDnsWarning != null) {
                    Text(
                        privateDnsWarning,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { onToggleVpn(!vpnActive) },
                        enabled = !vpnActive || !effectivelyLocked
                    ) {
                        Text(if (vpnActive) (if (effectivelyLocked) "Locked Active" else "Stop Shield") else "Activate Shield")
                    }
                    if (privateDnsWarning != null) {
                        OutlinedButton(onClick = onOpenNetworkSettings) {
                            Text("Network Settings")
                        }
                    }
                }
            }
        }
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("App Blocker (UsageStatsManager)", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text(
                    "Usage Access: ${if (hasUsageAccess) "Granted" else "Needed"} • Overlay: ${if (hasOverlayPermission) "Granted" else "Fallback Notification"}",
                    style = MaterialTheme.typography.bodySmall
                )
                if (appMonitorActive) {
                    val lastLabel = AndroidEnforcementPolicy.displayLabelForPackage(lastBlockedPackage)
                    val lastSuffix = if (lastLabel.isNotBlank()) " (last: $lastLabel)" else ""
                    Text("Blocked launches: $blockedAppLaunches$lastSuffix", style = MaterialTheme.typography.bodySmall)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (!hasUsageAccess) {
                        OutlinedButton(onClick = onOpenUsageSettings) { Text("Grant Usage") }
                    }
                    if (!hasOverlayPermission) {
                        OutlinedButton(onClick = onOpenOverlaySettings) { Text("Grant Overlay") }
                    }
                }
                Button(
                    onClick = { onToggleAppMonitor(!appMonitorActive) },
                    enabled = if (appMonitorActive) !effectivelyLocked else hasUsageAccess
                ) {
                    Text(
                        if (appMonitorActive) {
                            if (effectivelyLocked) "Locked Active" else "Stop App Monitor"
                        } else {
                            "Start App Monitor"
                        }
                    )
                }
            }
        }
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Selective Shorts/Reels Filter (Optional)", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                val statusLabel = AccessibilityDiagnostics.formatStatusLabel(accessibilityActive, accessibilityEnabledInSettings)
                val activeFilters = AccessibilityDiagnostics.formatActiveProtections(state.toPolicyConfig())
                Text(
                    "Status: $statusLabel • Scoped to YouTube & Instagram only.",
                    style = MaterialTheme.typography.bodySmall,
                    color = if (!accessibilityActive && accessibilityEnabledInSettings) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurface
                    }
                )
                Text(
                    "Active protections: $activeFilters",
                    style = MaterialTheme.typography.bodySmall
                )
                if (accessibilityActive || blockedSurfacesCount > 0L || eventsInspectedCount > 0L) {
                    val lastAge = AccessibilityDiagnostics.formatLastEventAge(
                        lastEventEpochMs = lastAccessibilityEventEpochMs,
                        nowEpochMs = System.currentTimeMillis()
                    )
                    val lastAppLabel = if (lastInspectedPackage.isNotBlank()) {
                        " (${AndroidEnforcementPolicy.displayLabelForPackage(lastInspectedPackage)})"
                    } else {
                        ""
                    }
                    Text(
                        "Events inspected: $eventsInspectedCount$lastAppLabel • Last event: $lastAge",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        "Surface exits ($blockedSurfacesCount total): " +
                            AccessibilityDiagnostics.formatSurfaceBreakdown(
                                youtubeShortsBlockedCount,
                                instagramReelsBlockedCount,
                                instagramExploreBlockedCount
                            ),
                        style = MaterialTheme.typography.bodySmall
                    )
                    val lastBlockedSummary = AccessibilityDiagnostics.formatLastBlockedSummary(
                        lastBlockedSurface,
                        lastMatchedSignalKind
                    )
                    if (lastBlockedSummary.isNotBlank()) {
                        Text(
                            "Last blocked surface: $lastBlockedSummary",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
                OutlinedButton(onClick = onOpenAccessibilitySettings) {
                    Text(
                        when {
                            accessibilityActive -> "Accessibility Settings"
                            accessibilityEnabledInSettings -> "Reconnect Accessibility Service"
                            else -> "Enable Optional Filter"
                        }
                    )
                }
            }
        }
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    "Schedule Mode: ${scheduleEval.activeMode.uppercase()}",
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    ScheduleEngine.formatEnforcementSummary(enforcementDecision),
                    style = MaterialTheme.typography.bodySmall,
                    color = if (enforcementDecision.shouldEnforce) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    }
                )
                val activeWindow = scheduleEval.activeWindow
                Text(
                    if (activeWindow != null) {
                        val windowTime = if (activeWindow.allDay) {
                            "All day"
                        } else {
                            "${ScheduleEngine.formatTime(activeWindow.startHour, activeWindow.startMinute)}–${ScheduleEngine.formatTime(activeWindow.endHour, activeWindow.endMinute)}"
                        }
                        "Active window: ${activeWindow.name} ($windowTime)"
                    } else {
                        "Fallback mode • Resets daily at ${ScheduleEngine.formatTime(state.resetHour, state.resetMinute)}"
                    },
                    style = MaterialTheme.typography.bodySmall
                )
                Text(
                    "Recreation Allowance: ${scheduleEval.allowance.usedMinutes}m / ${scheduleEval.allowance.dailyLimitMinutes}m " +
                        if (scheduleEval.allowanceExhausted) "(EXHAUSTED)" else "($remaining min left)",
                    color = if (scheduleEval.allowanceExhausted) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { onConsumeAllowance(5) }) { Text("+5m") }
                    OutlinedButton(onClick = { onConsumeAllowance(15) }) { Text("+15m") }
                    OutlinedButton(onClick = { onConsumeAllowance(30) }) { Text("+30m") }
                }
            }
        }
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Active Rules Summary", fontWeight = FontWeight.SemiBold)
                Text("Blocked domains: ${state.blockedDomains.size}")
                Text("Blocked apps: ${state.blockedPackages.size}")
                Text("Schedule windows: ${state.scheduleWindows.count { it.enabled }} active / ${state.scheduleWindows.size} total")
                val progress = GoalsEngine.buildProgressSummary(state.goals, state.tasks)
                Text("Goals: ${progress.completedGoals}/${progress.totalGoals} • Milestones: ${progress.completedMilestones}/${progress.totalMilestones} • Tasks: ${progress.completedTasks}/${progress.totalTasks}")
                val lockStatus = CommitmentLockVerifier.describeStatus(
                    state.toCommitmentLockState(),
                    state.commitmentName
                )
                Text("Commitment Lock: ${lockStatus.summary}")
            }
        }
        LocalAnalyticsCard(
            snapshot = analyticsSnapshot,
            onExportCsv = onExportAnalyticsCsv,
            onClear = onClearAnalytics
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LocalAnalyticsCard(
    snapshot: AnalyticsSnapshot,
    onExportCsv: (String) -> Unit,
    onClear: () -> Unit
) {
    var selectedRange by remember { mutableIntStateOf(AnalyticsEngine.DEFAULT_RANGE_DAYS) }
    var confirmClear by remember { mutableStateOf(false) }

    val summary = remember(snapshot, selectedRange) {
        AnalyticsEngine.buildSummary(
            snapshot = snapshot,
            rangeDays = selectedRange,
            labelResolver = { category, raw ->
                when (category) {
                    BlockCategory.DNS -> PolicyBackupEngine.displayLabelForDomain(raw)
                    BlockCategory.APP -> AndroidEnforcementPolicy.displayLabelForPackage(raw)
                    BlockCategory.SURFACE -> raw.replaceFirstChar { it.uppercase() }
                    null -> raw
                }
            }
        )
    }
    val hasAnyHistory = snapshot.daily.isNotEmpty() || snapshot.targetCounts.isNotEmpty()
    val maxBarValue = (summary.series.maxOfOrNull { it.total } ?: 0L).coerceAtLeast(1L)

    if (confirmClear) {
        AlertDialog(
            onDismissRequest = { confirmClear = false },
            title = { Text("Clear local analytics?") },
            text = { Text("This deletes saved daily block counts and top rule totals on this device. Your rules and Commitment Lock are unaffected.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmClear = false
                    onClear()
                }) {
                    Text("Clear", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmClear = false }) {
                    Text("Cancel")
                }
            }
        )
    }

    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Local Focus Analytics", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Text(
                "Stored only on this device. Tracks aggregated block counts without saving URLs or screen text.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(7, 14, 30).forEach { days ->
                    FilterChip(
                        selected = selectedRange == days,
                        onClick = { selectedRange = days },
                        label = { Text("${days}d") }
                    )
                }
            }
            if (!hasAnyHistory) {
                Text(
                    "No blocks recorded yet. Once the VPN shield, app monitor, or optional accessibility filter blocks a distraction, daily trends will appear here.",
                    style = MaterialTheme.typography.bodySmall
                )
            } else {
                val avgText = String.format(java.util.Locale.US, "%.1f", summary.dailyAverage)
                val peakText = if (summary.peakCount > 0L && summary.peakDate != null) {
                    "${summary.peakCount} (${summary.peakDate})"
                } else {
                    "0"
                }
                Text(
                    "Blocked (${selectedRange}d): ${summary.totalBlocked} • Avg: $avgText/day • Peak: $peakText",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium
                )
                Text(
                    "Breakdown: ${summary.dnsBlocked} DNS • ${summary.appBlocked} Apps • ${summary.surfaceBlocked} Surfaces",
                    style = MaterialTheme.typography.bodySmall
                )
                Row(
                    modifier = Modifier.fillMaxWidth().height(64.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    verticalAlignment = Alignment.Bottom
                ) {
                    summary.series.forEach { point ->
                        val fraction = (point.total.toFloat() / maxBarValue.toFloat()).coerceIn(0f, 1f)
                        val barColor = if (point.total > 0L) {
                            MaterialTheme.colorScheme.primary
                        } else {
                            MaterialTheme.colorScheme.surfaceVariant
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight(),
                            contentAlignment = Alignment.BottomCenter
                        ) {
                            Surface(
                                color = barColor,
                                shape = MaterialTheme.shapes.extraSmall,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .fillMaxHeight(if (point.total > 0L) fraction.coerceAtLeast(0.12f) else 0.08f)
                            ) {}
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(summary.series.firstOrNull()?.label.orEmpty(), style = MaterialTheme.typography.labelSmall)
                    Text(summary.series.lastOrNull()?.label.orEmpty(), style = MaterialTheme.typography.labelSmall)
                }
                if (summary.breakdown.isNotEmpty()) {
                    Text("Top Blocked Rules", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                    summary.breakdown.take(5).forEach { entry ->
                        val catTag = when (entry.category) {
                            BlockCategory.DNS -> "DNS"
                            BlockCategory.APP -> "App"
                            BlockCategory.SURFACE -> "Surface"
                            null -> "Rule"
                        }
                        Text(
                            "• ${entry.label} ($catTag): ${entry.count} (${entry.sharePercent}%)",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = { onExportCsv(AnalyticsEngine.buildCsv(snapshot, rangeDays = selectedRange)) },
                    enabled = hasAnyHistory
                ) {
                    Text("Export CSV")
                }
                OutlinedButton(
                    onClick = { confirmClear = true },
                    enabled = hasAnyHistory
                ) {
                    Text("Clear History")
                }
            }
        }
    }
}

@Composable
private fun GoalsScreen(
    state: AndroidAppState,
    analyticsSnapshot: AnalyticsSnapshot,
    onUpdate: (AndroidAppState) -> Unit,
    onShareReview: (String) -> Unit
) {
    var goalInput by remember { mutableStateOf("") }
    var goalCategory by remember { mutableStateOf("focus") }
    var expandedGoalId by remember { mutableStateOf<String?>(null) }
    var milestoneInput by remember { mutableStateOf("") }
    var taskInput by remember { mutableStateOf("") }
    var taskCadence by remember { mutableStateOf("daily") }
    var taskGoalId by remember { mutableStateOf("") }
    var cadenceFilter by remember { mutableStateOf("all") }

    val summary = GoalsEngine.buildProgressSummary(state.goals, state.tasks)
    val categories = listOf("focus", "study", "work", "health", "creative", "personal")
    val cadences = listOf("daily", "weekly", "monthly", "once")
    val filteredTasks = GoalsEngine.tasksForCadence(state.tasks, cadenceFilter)
    val goalTitleById = state.goals.associate { it.id to it.title }
    val scheduleEval = state.evaluateSchedule()
    val resolveAnalyticsLabel: (BlockCategory?, String) -> String = { cat, raw ->
        when (cat) {
            BlockCategory.DNS -> PolicyBackupEngine.displayLabelForDomain(raw)
            BlockCategory.APP -> AndroidEnforcementPolicy.displayLabelForPackage(raw)
            else -> raw
        }
    }
    val weeklyAnalytics = remember(analyticsSnapshot) {
        AnalyticsEngine.buildSummary(
            snapshot = analyticsSnapshot,
            rangeDays = 7,
            labelResolver = resolveAnalyticsLabel
        )
    }
    val monthlyAnalytics = remember(analyticsSnapshot) {
        AnalyticsEngine.buildSummary(
            snapshot = analyticsSnapshot,
            rangeDays = 30,
            labelResolver = resolveAnalyticsLabel
        )
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Progress Overview", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Text(
                        "Goals: ${summary.completedGoals}/${summary.totalGoals} • " +
                            "Milestones: ${summary.completedMilestones}/${summary.totalMilestones} • " +
                            "Tasks: ${summary.completedTasks}/${summary.totalTasks}",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        "Daily ${summary.dailyTasksCompleted}/${summary.dailyTasksTotal} • " +
                            "Weekly ${summary.weeklyTasksCompleted}/${summary.weeklyTasksTotal} • " +
                            "Monthly ${summary.monthlyTasksCompleted}/${summary.monthlyTasksTotal} • " +
                            "Once ${summary.onceTasksCompleted}/${summary.onceTasksTotal}",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        "Local Blocks — 7d: ${weeklyAnalytics.totalBlocked} • 30d: ${monthlyAnalytics.totalBlocked}",
                        style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedButton(
                        onClick = {
                            val markdown = GoalsEngine.formatProgressReviewMarkdown(
                                goals = state.goals,
                                tasks = state.tasks,
                                allowanceRemainingMinutes = scheduleEval.remainingMinutes,
                                dailyLimitMinutes = scheduleEval.allowance.dailyLimitMinutes,
                                effectivelyLocked = state.isEffectivelyLocked(),
                                lockName = state.commitmentName,
                                weeklyAnalytics = weeklyAnalytics,
                                monthlyAnalytics = monthlyAnalytics
                            )
                            onShareReview(markdown)
                        }
                    ) { Text("Share Progress Review (.md)") }
                }
            }
        }
        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Add Goal", fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = goalInput,
                            onValueChange = { goalInput = it },
                            label = { Text("New goal") },
                            modifier = Modifier.weight(1f),
                            singleLine = true
                        )
                        Button(onClick = {
                            val trimmed = goalInput.trim()
                            if (trimmed.isNotEmpty()) {
                                val nextGoal = AndroidGoal(
                                    id = "g-${UUID.randomUUID().toString().replace("-", "").take(10)}",
                                    title = trimmed,
                                    category = goalCategory
                                )
                                onUpdate(state.copy(goals = state.goals + nextGoal))
                                goalInput = ""
                            }
                        }) { Text("Add") }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        categories.take(3).forEach { cat ->
                            FilterChip(
                                selected = goalCategory == cat,
                                onClick = { goalCategory = cat },
                                label = { Text(cat.replaceFirstChar { it.uppercase() }) }
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        categories.drop(3).forEach { cat ->
                            FilterChip(
                                selected = goalCategory == cat,
                                onClick = { goalCategory = cat },
                                label = { Text(cat.replaceFirstChar { it.uppercase() }) }
                            )
                        }
                    }
                }
            }
        }
        if (state.goals.isEmpty()) {
            item { Text("No goals yet. Add your first focus goal above.") }
        } else {
            items(state.goals, key = { "goal-${it.id}" }) { goal ->
                val (mDone, mTotal) = GoalsEngine.milestoneProgress(goal)
                val linkedCount = GoalsEngine.tasksForGoal(state.tasks, goal.id).size
                val isExpanded = expandedGoalId == goal.id
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(
                                checked = goal.completed,
                                onCheckedChange = { checked ->
                                    onUpdate(
                                        state.copy(
                                            goals = state.goals.map { if (it.id == goal.id) it.copy(completed = checked) else it }
                                        )
                                    )
                                }
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(goal.title, fontWeight = FontWeight.Medium)
                                Text(
                                    "${GoalsEngine.normalizeCategory(goal.category).replaceFirstChar { it.uppercase() }} • $mDone/$mTotal milestones • $linkedCount task(s)",
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                            TextButton(onClick = {
                                expandedGoalId = if (isExpanded) null else goal.id
                                milestoneInput = ""
                            }) {
                                Text(if (isExpanded) "Hide" else "Milestones")
                            }
                            IconButton(onClick = {
                                val (nextGoals, nextTasks) = GoalsEngine.deleteGoalAndUnlinkTasks(state.goals, state.tasks, goal.id)
                                if (taskGoalId == goal.id) taskGoalId = ""
                                if (expandedGoalId == goal.id) expandedGoalId = null
                                onUpdate(state.copy(goals = nextGoals, tasks = nextTasks))
                            }) {
                                Icon(Icons.Default.Delete, contentDescription = "Delete goal")
                            }
                        }
                        if (isExpanded) {
                            HorizontalDivider()
                            goal.milestones.forEach { milestone ->
                                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    Checkbox(
                                        checked = milestone.completed,
                                        onCheckedChange = { checked ->
                                            onUpdate(
                                                state.copy(
                                                    goals = GoalsEngine.toggleMilestone(state.goals, goal.id, milestone.id, checked)
                                                )
                                            )
                                        }
                                    )
                                    Text(milestone.title, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                                    IconButton(onClick = {
                                        onUpdate(
                                            state.copy(
                                                goals = GoalsEngine.removeMilestone(state.goals, goal.id, milestone.id)
                                            )
                                        )
                                    }) {
                                        Icon(Icons.Default.Delete, contentDescription = "Delete milestone")
                                    }
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(
                                    value = milestoneInput,
                                    onValueChange = { milestoneInput = it },
                                    label = { Text("Add milestone") },
                                    modifier = Modifier.weight(1f),
                                    singleLine = true
                                )
                                Button(onClick = {
                                    val trimmed = milestoneInput.trim()
                                    if (trimmed.isNotEmpty()) {
                                        val mId = "m-${UUID.randomUUID().toString().replace("-", "").take(10)}"
                                        onUpdate(
                                            state.copy(
                                                goals = GoalsEngine.addMilestone(state.goals, goal.id, mId, trimmed)
                                            )
                                        )
                                        milestoneInput = ""
                                    }
                                }) { Text("Add") }
                            }
                        }
                    }
                }
            }
        }
        item {
            HorizontalDivider()
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Tasks (${state.tasks.size})", fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = taskInput,
                            onValueChange = { taskInput = it },
                            label = { Text("New task") },
                            modifier = Modifier.weight(1f),
                            singleLine = true
                        )
                        Button(onClick = {
                            val trimmed = taskInput.trim()
                            if (trimmed.isNotEmpty()) {
                                val nextTask = AndroidTask(
                                    id = "t-${UUID.randomUUID().toString().replace("-", "").take(10)}",
                                    title = trimmed,
                                    cadence = taskCadence,
                                    goalId = taskGoalId
                                )
                                onUpdate(state.copy(tasks = state.tasks + nextTask))
                                taskInput = ""
                            }
                        }) { Text("Add") }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        cadences.forEach { c ->
                            FilterChip(
                                selected = taskCadence == c,
                                onClick = { taskCadence = c },
                                label = { Text(c.replaceFirstChar { it.uppercase() }) }
                            )
                        }
                    }
                    if (state.goals.isNotEmpty()) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text("Goal:", style = MaterialTheme.typography.bodySmall)
                            FilterChip(
                                selected = taskGoalId.isEmpty(),
                                onClick = { taskGoalId = "" },
                                label = { Text("None") }
                            )
                            state.goals.take(2).forEach { g ->
                                FilterChip(
                                    selected = taskGoalId == g.id,
                                    onClick = { taskGoalId = g.id },
                                    label = { Text(g.title.take(12)) }
                                )
                            }
                        }
                    }
                    HorizontalDivider()
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        (listOf("all") + cadences).forEach { f ->
                            FilterChip(
                                selected = cadenceFilter == f,
                                onClick = { cadenceFilter = f },
                                label = { Text(f.replaceFirstChar { it.uppercase() }) }
                            )
                        }
                    }
                }
            }
        }
        if (filteredTasks.isEmpty()) {
            item { Text("No tasks in this cadence view yet.", style = MaterialTheme.typography.bodySmall) }
        } else {
            items(filteredTasks, key = { "task-${it.id}" }) { task ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.padding(12.dp).fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Checkbox(
                            checked = task.completed,
                            onCheckedChange = { checked ->
                                onUpdate(
                                    state.copy(
                                        tasks = state.tasks.map { if (it.id == task.id) it.copy(completed = checked) else it }
                                    )
                                )
                            }
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(task.title)
                            val linkedLabel = goalTitleById[task.goalId]?.let { " • $it" } ?: ""
                            Text(
                                "${GoalsEngine.normalizeCadence(task.cadence).replaceFirstChar { it.uppercase() }}$linkedLabel",
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        IconButton(onClick = {
                            onUpdate(state.copy(tasks = state.tasks.filterNot { it.id == task.id }))
                        }) {
                            Icon(Icons.Default.Delete, contentDescription = "Delete task")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FiltersScreen(state: AndroidAppState, onUpdate: (AndroidAppState) -> Unit) {
    var newDomain by remember { mutableStateOf("") }
    var domainError by remember { mutableStateOf<String?>(null) }
    var domainSearch by remember { mutableStateOf("") }
    var domainCategory by remember { mutableStateOf("all") }
    var testInput by remember { mutableStateOf("") }
    var testResult by remember { mutableStateOf<PolicyTestResult?>(null) }
    var newPkg by remember { mutableStateOf("") }
    var pkgError by remember { mutableStateOf<String?>(null) }
    var appSearch by remember { mutableStateOf("") }
    var appCategory by remember { mutableStateOf("all") }
    val effectivelyLocked = state.isEffectivelyLocked()
    val filteredDomainPresets = PolicyBackupEngine.filterDomainPresets(domainSearch, domainCategory)
    val missingPairedDomains = PolicyBackupEngine.missingPairedDomainsForPackages(state.blockedDomains, state.blockedPackages)
    val filteredPresets = AndroidEnforcementPolicy.filterAppPresets(appSearch, appCategory)
    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text("Selective Content Filters", fontWeight = FontWeight.SemiBold)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Block YouTube Shorts URLs", modifier = Modifier.weight(1f))
                        Switch(checked = state.blockYouTubeShorts, enabled = !effectivelyLocked || !state.blockYouTubeShorts, onCheckedChange = { onUpdate(state.copy(blockYouTubeShorts = it)) })
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Block Instagram Reels URLs", modifier = Modifier.weight(1f))
                        Switch(checked = state.blockInstagramReels, enabled = !effectivelyLocked || !state.blockInstagramReels, onCheckedChange = { onUpdate(state.copy(blockInstagramReels = it)) })
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Block Instagram Explore", modifier = Modifier.weight(1f))
                        Switch(checked = state.blockInstagramExplore, enabled = !effectivelyLocked || !state.blockInstagramExplore, onCheckedChange = { onUpdate(state.copy(blockInstagramExplore = it)) })
                    }
                }
            }
        }
        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Test Domain or URL", fontWeight = FontWeight.SemiBold)
                    Text(
                        "Check how your active rules evaluate any website or YouTube/Instagram URL.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = testInput,
                            onValueChange = { testInput = it },
                            label = { Text("Domain or URL") },
                            placeholder = { Text("e.g. youtube.com/shorts/abc") },
                            modifier = Modifier.weight(1f),
                            singleLine = true
                        )
                        Button(onClick = {
                            testResult = FocusPolicyEngine.testInput(testInput, state.toPolicyConfig())
                        }) { Text("Test") }
                    }
                    testResult?.let { res ->
                        val isBlocked = res.decision == FilterDecision.BLOCK
                        val color = when {
                            res.kind == "invalid" || res.kind == "empty" -> MaterialTheme.colorScheme.error
                            isBlocked -> MaterialTheme.colorScheme.error
                            else -> MaterialTheme.colorScheme.primary
                        }
                        Text(
                            "${res.decision.name}: ${res.reason}",
                            color = color,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium
                        )
                    }
                }
            }
        }
        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Blocked Websites (${state.blockedDomains.size})", fontWeight = FontWeight.SemiBold)
                    if (effectivelyLocked) {
                        Text(
                            "Commitment Lock active: you can add blocked websites, but removals are locked.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    if (missingPairedDomains.isNotEmpty()) {
                        OutlinedButton(
                            onClick = {
                                val updated = PolicyBackupEngine.blockPairedDomainsForPackages(
                                    state.blockedDomains,
                                    state.blockedPackages
                                )
                                onUpdate(state.copy(blockedDomains = updated))
                                domainError = null
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Sync ${missingPairedDomains.size} Website${if (missingPairedDomains.size == 1) "" else "s"} from Blocked Apps")
                        }
                    }
                    Text("Quick-Add Common Websites", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                    OutlinedTextField(
                        value = domainSearch,
                        onValueChange = { domainSearch = it },
                        label = { Text("Search website or domain") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
                    ) {
                        PolicyBackupEngine.DOMAIN_PRESET_CATEGORIES.forEach { cat ->
                            FilterChip(
                                selected = domainCategory == cat,
                                onClick = { domainCategory = cat },
                                label = { Text(cat.replaceFirstChar { it.uppercase() }) }
                            )
                        }
                    }
                    if (filteredDomainPresets.isEmpty()) {
                        Text(
                            "No preset websites match '$domainSearch'. Add a custom domain below.",
                            style = MaterialTheme.typography.bodySmall
                        )
                    } else {
                        val normalizedBlockedDomains = state.blockedDomains.mapNotNull(PolicyBackupEngine::normalizeDomainRule).toSet()
                        filteredDomainPresets.forEach { preset ->
                            val isBlocked = preset.domain in normalizedBlockedDomains
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        "${preset.displayName} (${preset.category.replaceFirstChar { it.uppercase() }})",
                                        fontWeight = FontWeight.Medium
                                    )
                                    Text(preset.domain, style = MaterialTheme.typography.bodySmall)
                                }
                                if (isBlocked) {
                                    if (effectivelyLocked) {
                                        Text(
                                            "Locked",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    } else {
                                        TextButton(onClick = {
                                            PolicyBackupEngine.toggleBlockedDomain(
                                                current = state.blockedDomains,
                                                rawDomain = preset.domain,
                                                effectivelyLocked = effectivelyLocked
                                            ).onSuccess { updated ->
                                                onUpdate(state.copy(blockedDomains = updated))
                                                domainError = null
                                            }.onFailure { err ->
                                                domainError = err.message
                                            }
                                        }) { Text("Unblock") }
                                    }
                                } else {
                                    OutlinedButton(onClick = {
                                        PolicyBackupEngine.toggleBlockedDomain(
                                            current = state.blockedDomains,
                                            rawDomain = preset.domain,
                                            effectivelyLocked = effectivelyLocked
                                        ).onSuccess { updated ->
                                            onUpdate(state.copy(blockedDomains = updated))
                                            domainError = null
                                        }.onFailure { err ->
                                            domainError = err.message
                                        }
                                    }) { Text("Block") }
                                }
                            }
                        }
                    }
                    HorizontalDivider()
                    Text("Custom Domain or URL", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = newDomain,
                            onValueChange = {
                                newDomain = it
                                domainError = null
                            },
                            label = { Text("e.g. reddit.com or URL") },
                            modifier = Modifier.weight(1f),
                            singleLine = true,
                            isError = domainError != null
                        )
                        Button(onClick = {
                            val normalized = PolicyBackupEngine.normalizeDomainRule(newDomain)
                            if (normalized == null) {
                                domainError = "Enter a valid domain (e.g. reddit.com)."
                            } else if (normalized in state.blockedDomains.mapNotNull(PolicyBackupEngine::normalizeDomainRule)) {
                                domainError = "'$normalized' is already blocked."
                            } else {
                                PolicyBackupEngine.toggleBlockedDomain(
                                    current = state.blockedDomains,
                                    rawDomain = normalized,
                                    effectivelyLocked = effectivelyLocked
                                ).onSuccess { updated ->
                                    onUpdate(state.copy(blockedDomains = updated))
                                    newDomain = ""
                                    domainError = null
                                }.onFailure { err ->
                                    domainError = err.message
                                }
                            }
                        }) { Text("Add") }
                    }
                    domainError?.let { err ->
                        Text(err, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                    }
                    if (state.blockedDomains.isNotEmpty()) {
                        HorizontalDivider()
                        Text("Active Blocked Websites", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                    }
                    state.blockedDomains.sorted().forEach { d ->
                        val label = PolicyBackupEngine.displayLabelForDomain(d)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(label, fontWeight = FontWeight.Medium)
                                if (label != d) {
                                    Text(d, style = MaterialTheme.typography.bodySmall)
                                }
                            }
                            if (!effectivelyLocked) {
                                TextButton(onClick = {
                                    PolicyBackupEngine.toggleBlockedDomain(
                                        current = state.blockedDomains,
                                        rawDomain = d,
                                        effectivelyLocked = effectivelyLocked
                                    ).onSuccess { updated ->
                                        onUpdate(state.copy(blockedDomains = updated))
                                        domainError = null
                                    }.onFailure { err ->
                                        domainError = err.message
                                    }
                                }) { Text("Remove") }
                            }
                        }
                    }
                }
            }
        }
        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Blocked Apps (${state.blockedPackages.size})", fontWeight = FontWeight.SemiBold)
                    if (effectivelyLocked) {
                        Text(
                            "Commitment Lock active: you can add blocks, but removals are locked.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    Text("Quick-Add Common Apps", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                    OutlinedTextField(
                        value = appSearch,
                        onValueChange = { appSearch = it },
                        label = { Text("Search app or package") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
                    ) {
                        AndroidEnforcementPolicy.APP_PRESET_CATEGORIES.forEach { cat ->
                            FilterChip(
                                selected = appCategory == cat,
                                onClick = { appCategory = cat },
                                label = { Text(cat.replaceFirstChar { it.uppercase() }) }
                            )
                        }
                    }
                    if (filteredPresets.isEmpty()) {
                        Text(
                            "No preset apps match '$appSearch'. Add a custom package name below.",
                            style = MaterialTheme.typography.bodySmall
                        )
                    } else {
                        filteredPresets.forEach { preset ->
                            val isBlocked = preset.packageName.lowercase() in state.blockedPackages.map { it.trim().lowercase() }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        "${preset.displayName} (${preset.category.replaceFirstChar { it.uppercase() }})",
                                        fontWeight = FontWeight.Medium
                                    )
                                    Text(preset.packageName, style = MaterialTheme.typography.bodySmall)
                                }
                                if (isBlocked) {
                                    if (effectivelyLocked) {
                                        Text(
                                            "Locked",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    } else {
                                        TextButton(onClick = {
                                            AndroidEnforcementPolicy.toggleBlockedPackage(
                                                current = state.blockedPackages,
                                                packageName = preset.packageName,
                                                effectivelyLocked = effectivelyLocked
                                            ).onSuccess { updated ->
                                                onUpdate(state.copy(blockedPackages = updated))
                                                pkgError = null
                                            }.onFailure { err ->
                                                pkgError = err.message
                                            }
                                        }) { Text("Unblock") }
                                    }
                                } else {
                                    OutlinedButton(onClick = {
                                        AndroidEnforcementPolicy.toggleBlockedPackage(
                                            current = state.blockedPackages,
                                            packageName = preset.packageName,
                                            effectivelyLocked = effectivelyLocked
                                        ).onSuccess { updated ->
                                            onUpdate(state.copy(blockedPackages = updated))
                                            pkgError = null
                                        }.onFailure { err ->
                                            pkgError = err.message
                                        }
                                    }) { Text("Block") }
                                }
                            }
                        }
                    }
                    HorizontalDivider()
                    Text("Custom Package Name", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = newPkg,
                            onValueChange = {
                                newPkg = it
                                pkgError = null
                            },
                            label = { Text("Package name") },
                            modifier = Modifier.weight(1f),
                            singleLine = true,
                            isError = pkgError != null
                        )
                        Button(onClick = {
                            val normalized = PolicyBackupEngine.normalizePackageName(newPkg)
                            if (normalized == null) {
                                pkgError = "Enter a valid package (e.g. com.example.app)."
                            } else if (normalized in state.blockedPackages) {
                                pkgError = "'$normalized' is already blocked."
                            } else {
                                onUpdate(state.copy(blockedPackages = state.blockedPackages + normalized))
                                newPkg = ""
                                pkgError = null
                            }
                        }) { Text("Add") }
                    }
                    pkgError?.let { err ->
                        Text(err, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                    }
                    if (state.blockedPackages.isNotEmpty()) {
                        HorizontalDivider()
                        Text("Active Blocked Apps", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                    }
                    state.blockedPackages.sorted().forEach { pkg ->
                        val label = AndroidEnforcementPolicy.displayLabelForPackage(pkg)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(label, fontWeight = FontWeight.Medium)
                                if (label != pkg) {
                                    Text(pkg, style = MaterialTheme.typography.bodySmall)
                                }
                            }
                            if (!effectivelyLocked) {
                                TextButton(onClick = { onUpdate(state.copy(blockedPackages = state.blockedPackages - pkg)) }) { Text("Remove") }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CommitmentLockScreen(state: AndroidAppState, onUpdate: (AndroidAppState) -> Unit) {
    var name by remember { mutableStateOf(state.commitmentName.ifEmpty { "Focus Sprint" }) }
    var pubkey by remember { mutableStateOf(state.trustedPublicKeyHex) }
    var selectedDurationKey by remember { mutableStateOf("24h") }
    var tokenInput by remember { mutableStateOf("") }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var statusIsError by remember { mutableStateOf(false) }

    val lockStatus = CommitmentLockVerifier.describeStatus(
        state.toCommitmentLockState(),
        state.commitmentName
    )
    val effectivelyLocked = lockStatus.effectivelyLocked
    val isExpired = lockStatus.phase == CommitmentLockPhase.EXPIRED
    val selectedDuration = CommitmentLockVerifier.DURATION_OPTIONS
        .firstOrNull { it.key == selectedDurationKey }
        ?: CommitmentLockVerifier.DURATION_OPTIONS[1]

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Commitment Lock", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text(
            when (lockStatus.phase) {
                CommitmentLockPhase.ACTIVE -> {
                    val expiryNote = if (state.commitmentEndsAtIso.isNotBlank()) {
                        " Expires ${state.commitmentEndsAtIso}${lockStatus.remainingText?.let { " ($it left)" } ?: ""}."
                    } else {
                        " No expiry set; requires a signed Ed25519 release token."
                    }
                    "LOCKED: '${state.commitmentName}' (${state.commitmentId.ifBlank { "legacy" }}) is active. " +
                        "Disabling shields or removing blocked rules is prevented in-app until released.$expiryNote"
                }
                CommitmentLockPhase.TEMPORARY_RELEASE ->
                    "TEMPORARY RELEASE ACTIVE until ${state.temporaryReleaseUntilIso}" +
                        "${lockStatus.remainingText?.let { " ($it remaining)" } ?: ""}. The lock automatically resumes afterwards."
                CommitmentLockPhase.EXPIRED ->
                    "COMPLETED: '${state.commitmentName.ifBlank { "Focus Sprint" }}' expired at ${state.commitmentEndsAtIso}. " +
                        "Clear this completed lock to return to Flexible Mode or start a new commitment."
                CommitmentLockPhase.UNLOCKED ->
                    "Lock your current rules during a focus commitment. Choose a duration or provide a trusted contact's Ed25519 public key (64 hex chars) generated off-device."
            }
        )
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text("Commitment name") },
            enabled = !state.commitmentLocked,
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = pubkey,
            onValueChange = { pubkey = it },
            label = { Text("Trusted Contact Ed25519 Public Key (optional with duration)") },
            enabled = !state.commitmentLocked,
            modifier = Modifier.fillMaxWidth()
        )
        if (!state.commitmentLocked) {
            Text("Duration", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                CommitmentLockVerifier.DURATION_OPTIONS.forEach { option ->
                    FilterChip(
                        selected = selectedDurationKey == option.key,
                        onClick = { selectedDurationKey = option.key },
                        label = { Text(option.label) }
                    )
                }
            }
            if (selectedDuration.hours == null && pubkey.trim().isEmpty()) {
                Text(
                    "Indefinite locks require a trusted contact Ed25519 public key so you cannot lock yourself out permanently.",
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall
                )
            }
            Button(
                onClick = {
                    val newId = "cmt-${UUID.randomUUID().toString().replace("-", "").take(16)}"
                    val activation = CommitmentLockVerifier.validateAndBuildActivation(
                        publicKeyHex = pubkey,
                        durationHours = selectedDuration.hours,
                        commitmentId = newId
                    )
                    if (activation.isFailure) {
                        statusIsError = true
                        statusMessage = activation.exceptionOrNull()?.message ?: "Invalid Commitment Lock settings."
                        return@Button
                    }
                    val built = activation.getOrThrow()
                    onUpdate(
                        state.copy(
                            commitmentLocked = built.active,
                            commitmentId = built.commitmentId,
                            commitmentName = name.trim().ifEmpty { "Focus Sprint" },
                            commitmentEndsAtIso = built.endsAtIso,
                            temporaryReleaseUntilIso = built.temporaryReleaseUntilIso,
                            trustedPublicKeyHex = built.trustedPublicKeyHex,
                            usedNonces = built.usedNonces
                        )
                    )
                    statusIsError = false
                    statusMessage = "Commitment Lock activated ($newId, ${selectedDuration.label})."
                },
                modifier = Modifier.fillMaxWidth()
            ) { Text("Activate Commitment Lock") }
        } else if (isExpired) {
            Button(
                onClick = {
                    val cleared = CommitmentLockVerifier.clearExpiredLock(state.toCommitmentLockState())
                    onUpdate(
                        state.copy(
                            commitmentLocked = cleared.active,
                            commitmentEndsAtIso = cleared.endsAtIso,
                            temporaryReleaseUntilIso = cleared.temporaryReleaseUntilIso,
                            usedNonces = cleared.usedNonces
                        )
                    )
                    statusIsError = false
                    statusMessage = "Expired Commitment Lock cleared. Flexible Mode restored."
                },
                modifier = Modifier.fillMaxWidth()
            ) { Text("Clear Expired Lock & Return to Flexible Mode") }
        } else {
            HorizontalDivider()
            Text("Apply Signed Release Token (Ed25519)", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Text(
                if (state.trustedPublicKeyHex.isBlank()) {
                    "No trusted contact Ed25519 public key is registered. This lock will automatically unlock when its duration expires."
                } else {
                    "Paste the single-use JSON release token signed by your trusted contact's Ed25519 private key."
                },
                style = MaterialTheme.typography.bodySmall
            )
            OutlinedTextField(
                value = tokenInput,
                onValueChange = { tokenInput = it },
                label = { Text("Signed release token JSON") },
                minLines = 4,
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = {
                    val parsed = CommitmentLockVerifier.parseSignedTokenJson(tokenInput.trim())
                    if (parsed.isFailure) {
                        statusIsError = true
                        statusMessage = parsed.exceptionOrNull()?.message ?: "Malformed token JSON"
                        return@Button
                    }
                    val result = CommitmentLockVerifier.verifyAndApplyReleaseToken(
                        state.toCommitmentLockState(),
                        parsed.getOrThrow()
                    )
                    statusIsError = !result.ok
                    statusMessage = result.reason
                    if (result.ok) {
                        val updated = result.updatedState
                        onUpdate(
                            state.copy(
                                commitmentLocked = updated.active,
                                temporaryReleaseUntilIso = updated.temporaryReleaseUntilIso,
                                usedNonces = updated.usedNonces
                            )
                        )
                        tokenInput = ""
                    }
                },
                enabled = state.trustedPublicKeyHex.isNotBlank() && effectivelyLocked,
                modifier = Modifier.fillMaxWidth()
            ) { Text("Verify & Apply Release Token") }
        }
        statusMessage?.let { msg ->
            Text(
                msg,
                color = if (statusIsError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                style = MaterialTheme.typography.bodySmall
            )
        }
    }
}

@Composable
private fun SettingsScreen(
    state: AndroidAppState,
    onUpdate: (AndroidAppState) -> Unit,
    onShareBackup: (String) -> Unit
) {
    val context = LocalContext.current
    val effectivelyLocked = state.isEffectivelyLocked()
    var backupNotice by remember { mutableStateOf<String?>(null) }
    var backupIsError by remember { mutableStateOf(false) }

    val exportBackupLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        try {
            val json = PolicyBackupEngine.exportPolicyJson(state.toPolicySnapshot())
            context.contentResolver.openOutputStream(uri)?.use { stream ->
                stream.write(json.toByteArray(Charsets.UTF_8))
            } ?: error("Unable to open output stream.")
            backupIsError = false
            backupNotice = "Exported policy backup JSON successfully."
        } catch (e: Exception) {
            backupIsError = true
            backupNotice = "Export failed: ${e.message ?: "unknown error"}"
        }
    }

    val importBackupLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        try {
            val raw = context.contentResolver.openInputStream(uri)?.use { stream ->
                stream.bufferedReader(Charsets.UTF_8).readText()
            } ?: error("Unable to read selected file.")
            val result = PolicyBackupEngine.importPolicyJson(
                rawJson = raw,
                current = state.toPolicySnapshot(),
                isEffectivelyLocked = state.isEffectivelyLocked()
            )
            result.onSuccess { imported ->
                onUpdate(state.withPolicySnapshot(imported.snapshot))
                backupIsError = false
                backupNotice = "Imported ${imported.importedDomains} domain(s), ${imported.importedPackages} app(s), " +
                    "${imported.importedWindows} window(s), ${imported.importedGoals} goal(s), " +
                    "${imported.importedTasks} task(s) from ${imported.sourceSchema}."
            }.onFailure { err ->
                backupIsError = true
                backupNotice = err.message ?: "Import failed."
            }
        } catch (e: Exception) {
            backupIsError = true
            backupNotice = "Import failed: ${e.message ?: "unknown error"}"
        }
    }
    var windowName by remember { mutableStateOf("") }
    var windowMode by remember { mutableStateOf("study") }
    var windowStartHour by remember { mutableIntStateOf(9) }
    var windowEndHour by remember { mutableIntStateOf(17) }
    var windowAllDay by remember { mutableStateOf(false) }
    var windowDays by remember { mutableStateOf(setOf(1, 2, 3, 4, 5)) }
    var editingWindowId by remember { mutableStateOf<String?>(null) }
    var scheduleNotice by remember { mutableStateOf<String?>(null) }
    var scheduleNoticeIsError by remember { mutableStateOf(false) }
    val dayLabels = listOf(1 to "M", 2 to "T", 3 to "W", 4 to "T", 5 to "F", 6 to "S", 7 to "S")

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Settings & Privacy", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Privacy & Recovery Controls", fontWeight = FontWeight.SemiBold)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Local-only mode (no telemetry)", modifier = Modifier.weight(1f))
                    Switch(checked = state.localOnlyPrivacy, onCheckedChange = { onUpdate(state.copy(localOnlyPrivacy = it)) })
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Resume enforcement after reboot/update", modifier = Modifier.weight(1f))
                    Switch(
                        checked = state.autoResumeOnBoot,
                        enabled = !state.autoResumeOnBoot || !effectivelyLocked,
                        onCheckedChange = { next ->
                            if (next || !effectivelyLocked) {
                                onUpdate(state.copy(autoResumeOnBoot = next))
                            }
                        }
                    )
                }
                if (effectivelyLocked) {
                    Text(
                        "Boot auto-resume cannot be disabled while Commitment Lock is active.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                if (state.lastBootRecoveryStatus.isNotBlank()) {
                    Text(
                        "Last recovery: ${state.lastBootRecoveryStatus}",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
                Text("All policy checks, goals, and blocked domain rules remain strictly on this device.")
            }
        }
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Policy Backup & Restore (JSON)", fontWeight = FontWeight.SemiBold)
                Text(
                    "Export or restore Android, desktop, or daemon policy JSON locally. Commitment Lock state is never cleared by import.",
                    style = MaterialTheme.typography.bodySmall
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { exportBackupLauncher.launch("aperto-policy-backup.json") }) {
                        Text("Export JSON")
                    }
                    OutlinedButton(onClick = { importBackupLauncher.launch(arrayOf("application/json", "text/plain", "*/*")) }) {
                        Text("Import JSON")
                    }
                }
                OutlinedButton(
                    onClick = {
                        val json = PolicyBackupEngine.exportPolicyJson(state.toPolicySnapshot())
                        onShareBackup(json)
                        backupIsError = false
                        backupNotice = "Opened share sheet with policy backup JSON."
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Share Backup JSON")
                }
                backupNotice?.let { msg ->
                    Text(
                        msg,
                        color = if (backupIsError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Fallback Schedule & Daily Budget", fontWeight = FontWeight.SemiBold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("study", "work", "recreation").forEach { mode ->
                        val isWeakening = effectivelyLocked &&
                            ScheduleEngine.normalizeMode(state.scheduleMode) != "recreation" &&
                            mode == "recreation"
                        FilterChip(
                            selected = state.scheduleMode == mode,
                            enabled = !isWeakening,
                            onClick = { onUpdate(state.copy(scheduleMode = mode)) },
                            label = { Text(mode.replaceFirstChar { it.uppercase() }) }
                        )
                    }
                }
                Text("Daily Recreation Limit: ${state.dailyAllowanceMinutes} minutes")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { onUpdate(state.copy(dailyAllowanceMinutes = (state.dailyAllowanceMinutes - 15).coerceAtLeast(15))) }) { Text("-15m") }
                    OutlinedButton(enabled = !effectivelyLocked, onClick = { onUpdate(state.copy(dailyAllowanceMinutes = (state.dailyAllowanceMinutes + 15).coerceAtMost(360))) }) { Text("+15m") }
                }
                HorizontalDivider()
                Text("Daily Allowance Reset: ${ScheduleEngine.formatTime(state.resetHour, state.resetMinute)}")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { onUpdate(state.copy(resetHour = (state.resetHour + 23) % 24, resetMinute = 0)) }) { Text("-1h") }
                    OutlinedButton(onClick = { onUpdate(state.copy(resetHour = (state.resetHour + 1) % 24, resetMinute = 0)) }) { Text("+1h") }
                }
            }
        }
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Schedule Windows (${state.scheduleWindows.size})", fontWeight = FontWeight.SemiBold)
                OutlinedTextField(
                    value = windowName,
                    onValueChange = { windowName = it },
                    label = { Text("Window name (e.g. Morning Study)") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("study", "work", "recreation").forEach { mode ->
                        val editingOriginal = state.scheduleWindows.firstOrNull { it.id == editingWindowId }
                        val blocksDowngrade = effectivelyLocked &&
                            editingOriginal != null &&
                            editingOriginal.enabled &&
                            ScheduleEngine.normalizeMode(editingOriginal.mode) != "recreation" &&
                            mode == "recreation"
                        FilterChip(
                            selected = windowMode == mode,
                            enabled = !blocksDowngrade,
                            onClick = { windowMode = mode },
                            label = { Text(mode.replaceFirstChar { it.uppercase() }) }
                        )
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("All day", modifier = Modifier.weight(1f))
                    Switch(checked = windowAllDay, onCheckedChange = { windowAllDay = it })
                }
                if (!windowAllDay) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("Start ${ScheduleEngine.formatTime(windowStartHour, 0)}")
                        OutlinedButton(onClick = { windowStartHour = (windowStartHour + 23) % 24 }) { Text("-") }
                        OutlinedButton(onClick = { windowStartHour = (windowStartHour + 1) % 24 }) { Text("+") }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("End   ${ScheduleEngine.formatTime(windowEndHour, 0)}")
                        OutlinedButton(onClick = { windowEndHour = (windowEndHour + 23) % 24 }) { Text("-") }
                        OutlinedButton(onClick = { windowEndHour = (windowEndHour + 1) % 24 }) { Text("+") }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    dayLabels.forEach { (isoDay, label) ->
                        val selected = isoDay in windowDays
                        FilterChip(
                            selected = selected,
                            onClick = {
                                windowDays = if (selected && windowDays.size > 1) {
                                    windowDays - isoDay
                                } else {
                                    windowDays + isoDay
                                }
                            },
                            label = { Text(label) }
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = {
                            val activeEditId = editingWindowId
                            if (activeEditId != null) {
                                val existing = state.scheduleWindows.firstOrNull { it.id == activeEditId }
                                if (existing == null) {
                                    editingWindowId = null
                                    scheduleNoticeIsError = true
                                    scheduleNotice = "Selected schedule window no longer exists."
                                } else {
                                    val candidate = existing.copy(
                                        name = windowName,
                                        mode = windowMode,
                                        daysOfWeek = windowDays,
                                        startHour = windowStartHour,
                                        startMinute = existing.startMinute,
                                        endHour = windowEndHour,
                                        endMinute = existing.endMinute,
                                        allDay = windowAllDay
                                    )
                                    val result = ScheduleEngine.applyWindowEdit(
                                        windows = state.scheduleWindows,
                                        updated = candidate,
                                        commitmentLocked = effectivelyLocked,
                                        allowance = state.toAllowanceState()
                                    )
                                    result.onSuccess { updatedList ->
                                        onUpdate(state.copy(scheduleWindows = updatedList))
                                        editingWindowId = null
                                        windowName = ""
                                        scheduleNoticeIsError = false
                                        scheduleNotice = "Updated schedule window."
                                    }.onFailure { err ->
                                        scheduleNoticeIsError = true
                                        scheduleNotice = err.message ?: "Unable to update schedule window."
                                    }
                                }
                            } else {
                                val newWindow = AndroidScheduleWindow(
                                    id = "win-${UUID.randomUUID().toString().replace("-", "").take(10)}",
                                    name = windowName.trim().ifEmpty { "${windowMode.replaceFirstChar { it.uppercase() }} Window" },
                                    mode = windowMode,
                                    daysOfWeek = windowDays,
                                    startHour = windowStartHour,
                                    startMinute = 0,
                                    endHour = windowEndHour,
                                    endMinute = 0,
                                    allDay = windowAllDay,
                                    enabled = true
                                )
                                onUpdate(state.copy(scheduleWindows = state.scheduleWindows + newWindow))
                                windowName = ""
                                scheduleNoticeIsError = false
                                scheduleNotice = "Added schedule window."
                            }
                        },
                        modifier = Modifier.weight(1f)
                    ) { Text(if (editingWindowId != null) "Save Window Changes" else "Add Schedule Window") }
                    if (editingWindowId != null) {
                        OutlinedButton(
                            onClick = {
                                editingWindowId = null
                                windowName = ""
                                scheduleNotice = null
                            }
                        ) { Text("Cancel") }
                    }
                }
                scheduleNotice?.let { msg ->
                    Text(
                        msg,
                        color = if (scheduleNoticeIsError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                        style = MaterialTheme.typography.bodySmall
                    )
                }

                if (state.scheduleWindows.isNotEmpty()) {
                    HorizontalDivider()
                    state.scheduleWindows.forEach { w ->
                        val isLockedFocus = effectivelyLocked && w.enabled && ScheduleEngine.normalizeMode(w.mode) != "recreation"
                        val timeText = if (w.allDay) {
                            "All day"
                        } else {
                            "${ScheduleEngine.formatTime(w.startHour, w.startMinute)}–${ScheduleEngine.formatTime(w.endHour, w.endMinute)}"
                        }
                        val daysText = dayLabels.filter { it.first in w.daysOfWeek }.joinToString("") { it.second }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("${w.name} (${w.mode.uppercase()})", fontWeight = FontWeight.Medium)
                                Text("$daysText • $timeText", style = MaterialTheme.typography.bodySmall)
                            }
                            IconButton(
                                onClick = {
                                    editingWindowId = w.id
                                    windowName = w.name
                                    windowMode = ScheduleEngine.normalizeMode(w.mode)
                                    windowStartHour = w.startHour
                                    windowEndHour = w.endHour
                                    windowAllDay = w.allDay
                                    windowDays = w.daysOfWeek.ifEmpty { setOf(1, 2, 3, 4, 5) }
                                    scheduleNotice = null
                                }
                            ) {
                                Icon(Icons.Default.Edit, contentDescription = "Edit window")
                            }
                            Switch(
                                checked = w.enabled,
                                enabled = !isLockedFocus,
                                onCheckedChange = { enabled ->
                                    val updated = state.scheduleWindows.map { if (it.id == w.id) it.copy(enabled = enabled) else it }
                                    onUpdate(state.copy(scheduleWindows = updated))
                                }
                            )
                            if (!isLockedFocus) {
                                IconButton(
                                    onClick = {
                                        if (editingWindowId == w.id) {
                                            editingWindowId = null
                                            windowName = ""
                                        }
                                        onUpdate(state.copy(scheduleWindows = state.scheduleWindows.filterNot { it.id == w.id }))
                                    }
                                ) {
                                    Icon(Icons.Default.Delete, contentDescription = "Delete window")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
