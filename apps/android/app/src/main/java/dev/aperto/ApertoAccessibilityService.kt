package dev.aperto

import android.accessibilityservice.AccessibilityService
import android.os.Build
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.concurrent.atomic.AtomicLong

/**
 * Optional, explicitly opt-in AccessibilityService strictly scoped via XML config to
 * YouTube (com.google.android.youtube) and Instagram (com.instagram.android).
 *
 * Privacy guarantee:
 * - Never reads passwords, messages, banking apps, or any app outside YouTube/Instagram.
 * - Never logs, stores, or transmits screen text off-device.
 * - Inspects only view resource IDs and accessibility descriptions in memory to exit
 *   active Shorts, Reels, or Explore surfaces while keeping regular videos and DMs open.
 */
class ApertoAccessibilityService : AccessibilityService() {
    @Volatile
    private var cachedConfig: AndroidPolicyConfig = AndroidPolicyConfig()

    @Volatile
    private var cachedLockState: CommitmentLockState = CommitmentLockState()

    private var lastConfigLoadMs: Long = 0L
    private var lastActionEpochMs: Long = 0L

    companion object {
        private const val CONFIG_REFRESH_MS = 2000L
        private const val MAX_TRAVERSED_NODES = 160

        @Volatile
        var isConnected: Boolean = false
            private set

        @Volatile
        var lastBlockedSurface: String = ""
            private set

        private val blockedSurfaceCounter = AtomicLong(0)

        val blockedSurfacesCount: Long
            get() = blockedSurfaceCounter.get()
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isConnected = true
        refreshPolicyIfNeeded(System.currentTimeMillis(), force = true)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString()?.trim()?.lowercase().orEmpty()
        if (pkg != AndroidEnforcementPolicy.YOUTUBE_PACKAGE && pkg != AndroidEnforcementPolicy.INSTAGRAM_PACKAGE) {
            return
        }

        val now = System.currentTimeMillis()
        refreshPolicyIfNeeded(now, force = false)
        if (!cachedConfig.enabled) return
        if (!AndroidEnforcementPolicy.hasCooldownElapsed(lastActionEpochMs, now)) return

        val root = rootInActiveWindow ?: return
        val viewIds = mutableSetOf<String>()
        val descriptions = mutableSetOf<String>()
        try {
            val rootPkg = root.packageName?.toString()?.trim()?.lowercase().orEmpty()
            if (rootPkg != pkg) return
            collectSignals(root, viewIds, descriptions, maxNodes = MAX_TRAVERSED_NODES)
        } finally {
            recycleLegacy(root)
        }

        val reason = AndroidEnforcementPolicy.evaluateAccessibilitySurface(
            AccessibilitySurfaceSignal(
                packageName = pkg,
                viewIds = viewIds,
                contentDescriptions = descriptions
            ),
            cachedConfig
        )

        if (reason == SurfaceBlockReason.NONE) return

        lastActionEpochMs = now
        lastBlockedSurface = reason.label
        blockedSurfaceCounter.incrementAndGet()

        performGlobalAction(GLOBAL_ACTION_BACK)
        val effectivelyLocked = CommitmentLockVerifier.isEffectivelyLocked(cachedLockState)
        try {
            startActivity(
                BlockedOverlayActivity.createIntent(
                    context = this,
                    blockedPackage = "",
                    reason = "${reason.label} paused",
                    commitmentLocked = effectivelyLocked,
                    allowSnooze = false
                )
            )
        } catch (_: Exception) {
            // Back action already exited the distraction surface.
        }
    }

    private fun refreshPolicyIfNeeded(now: Long, force: Boolean) {
        if (!force && (now - lastConfigLoadMs) < CONFIG_REFRESH_MS) return
        lastConfigLoadMs = now
        val state = PolicyStore(this).load()
        cachedConfig = state.toPolicyConfig()
        cachedLockState = state.toCommitmentLockState()
    }

    private fun collectSignals(
        root: AccessibilityNodeInfo,
        viewIds: MutableSet<String>,
        descriptions: MutableSet<String>,
        maxNodes: Int
    ) {
        val stack = ArrayDeque<AccessibilityNodeInfo>()
        stack.addLast(root)
        var visited = 0

        while (stack.isNotEmpty() && visited < maxNodes) {
            val node = stack.removeLast()
            visited++
            node.viewIdResourceName?.takeIf { it.isNotBlank() }?.let { viewIds.add(it) }
            node.contentDescription?.toString()?.takeIf { it.isNotBlank() && it.length <= 120 }?.let {
                descriptions.add(it)
            }

            val childCount = node.childCount
            for (i in 0 until childCount) {
                val child = node.getChild(i) ?: continue
                if (visited + stack.size < maxNodes) {
                    stack.addLast(child)
                } else {
                    recycleLegacy(child)
                }
            }
            if (node !== root) {
                recycleLegacy(node)
            }
        }

        while (stack.isNotEmpty()) {
            val remaining = stack.removeLast()
            if (remaining !== root) {
                recycleLegacy(remaining)
            }
        }
    }

    private fun recycleLegacy(node: AccessibilityNodeInfo) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            @Suppress("DEPRECATION")
            node.recycle()
        }
    }

    override fun onInterrupt() {
        // No persistent resources to flush.
    }

    override fun onDestroy() {
        isConnected = false
        super.onDestroy()
    }
}
