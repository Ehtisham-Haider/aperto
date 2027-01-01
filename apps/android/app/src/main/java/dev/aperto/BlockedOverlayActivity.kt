package dev.aperto

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/**
 * Full-screen local focus pause prompt shown when a blocked Android app or selective
 * YouTube/Instagram distraction surface (Shorts, Reels, Explore) is opened.
 */
class BlockedOverlayActivity : ComponentActivity() {
    companion object {
        const val EXTRA_BLOCKED_PACKAGE = "dev.aperto.EXTRA_BLOCKED_PACKAGE"
        const val EXTRA_REASON = "dev.aperto.EXTRA_REASON"
        const val EXTRA_COMMITMENT_LOCKED = "dev.aperto.EXTRA_COMMITMENT_LOCKED"
        const val EXTRA_ALLOW_SNOOZE = "dev.aperto.EXTRA_ALLOW_SNOOZE"

        fun createIntent(
            context: Context,
            blockedPackage: String,
            reason: String,
            commitmentLocked: Boolean,
            allowSnooze: Boolean
        ): Intent {
            return Intent(context, BlockedOverlayActivity::class.java)
                .addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP
                )
                .putExtra(EXTRA_BLOCKED_PACKAGE, blockedPackage)
                .putExtra(EXTRA_REASON, reason)
                .putExtra(EXTRA_COMMITMENT_LOCKED, commitmentLocked)
                .putExtra(EXTRA_ALLOW_SNOOZE, allowSnooze)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                goHome()
            }
        })

        renderOverlay(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        renderOverlay(intent)
    }

    private fun renderOverlay(currentIntent: Intent) {
        val blockedPackage = currentIntent.getStringExtra(EXTRA_BLOCKED_PACKAGE).orEmpty()
        val displayLabel = AndroidEnforcementPolicy.displayLabelForPackage(blockedPackage)
        val reason = currentIntent.getStringExtra(EXTRA_REASON).orEmpty().ifBlank { "Focus Rule Active" }
        val store = PolicyStore(this)
        val appState = store.load()
        val locked = currentIntent.getBooleanExtra(EXTRA_COMMITMENT_LOCKED, false) || appState.isEffectivelyLocked()
        val scheduleEval = appState.evaluateSchedule()
        val resetLabel = ScheduleEngine.formatTime(
            scheduleEval.allowance.resetHour,
            scheduleEval.allowance.resetMinute
        )
        val requestedSnoozeMinutes = 5
        val snoozeEligible = currentIntent.getBooleanExtra(EXTRA_ALLOW_SNOOZE, false) && !locked && blockedPackage.isNotBlank()
        val previewDecision = if (snoozeEligible) {
            AndroidEnforcementPolicy.resolveSnoozeRequest(
                blockedPackage = blockedPackage,
                commitmentLocked = locked,
                allowance = appState.toAllowanceState(),
                windows = appState.scheduleWindows,
                fallbackMode = appState.scheduleMode,
                requestedMinutes = requestedSnoozeMinutes
            )
        } else {
            null
        }

        setContent {
            var snoozeNotice by remember(blockedPackage, locked) { mutableStateOf("") }
            var currentPreview by remember(blockedPackage, locked) { mutableStateOf(previewDecision) }

            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Color(0xFF14B8A6),
                    secondary = Color(0xFF0D9488)
                )
            ) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    Column(
                        modifier = Modifier.fillMaxSize().padding(28.dp),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            "Aperto Focus Pause",
                            style = MaterialTheme.typography.headlineMedium,
                            fontWeight = FontWeight.Bold,
                            textAlign = TextAlign.Center
                        )
                        Spacer(Modifier.height(10.dp))
                        Text(
                            reason,
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.primary,
                            textAlign = TextAlign.Center
                        )
                        if (blockedPackage.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text(
                                displayLabel,
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                textAlign = TextAlign.Center
                            )
                            if (displayLabel != blockedPackage) {
                                Text(
                                    blockedPackage,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = TextAlign.Center
                                )
                            }
                        }
                        Spacer(Modifier.height(14.dp))
                        Text(
                            if (scheduleEval.allowanceExhausted) {
                                "Daily allowance: 0m / ${scheduleEval.allowance.dailyLimitMinutes}m left (resets $resetLabel)"
                            } else {
                                "Daily allowance: ${scheduleEval.remainingMinutes}m / ${scheduleEval.allowance.dailyLimitMinutes}m left"
                            },
                            style = MaterialTheme.typography.labelMedium,
                            color = if (scheduleEval.allowanceExhausted) {
                                MaterialTheme.colorScheme.error
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            textAlign = TextAlign.Center
                        )
                        Spacer(Modifier.height(14.dp))
                        Text(
                            if (locked) {
                                "Commitment Lock is active. Stay aligned with your goals until your lock ends or a trusted contact releases it."
                            } else {
                                "Take a breath and return to what matters. Regular educational videos and messages stay open."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            textAlign = TextAlign.Center
                        )
                        Spacer(Modifier.height(28.dp))
                        Button(
                            onClick = { goHome() },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Return Home")
                        }
                        Spacer(Modifier.height(10.dp))
                        OutlinedButton(
                            onClick = {
                                startActivity(
                                    Intent(this@BlockedOverlayActivity, MainActivity::class.java)
                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                                )
                                finish()
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Open Aperto Goals")
                        }
                        if (snoozeEligible) {
                            Spacer(Modifier.height(10.dp))
                            val canSnooze = currentPreview?.allowed == true
                            val grantMins = currentPreview?.grantedMinutes ?: 0
                            TextButton(
                                enabled = canSnooze,
                                onClick = {
                                    val decision = store.tryConsumeSnoozeAllowance(
                                        blockedPackage = blockedPackage,
                                        requestedMinutes = requestedSnoozeMinutes
                                    )
                                    if (decision.allowed) {
                                        AppBlockMonitorService.snoozePackage(blockedPackage, decision.durationMs)
                                        try {
                                            startService(
                                                Intent(this@BlockedOverlayActivity, AppBlockMonitorService::class.java)
                                                    .setAction(AppBlockMonitorService.ACTION_RELOAD)
                                            )
                                        } catch (_: Exception) {
                                            // Best-effort refresh; service also polls PolicyStore.
                                        }
                                        finish()
                                    } else {
                                        currentPreview = decision
                                        snoozeNotice = decision.reason
                                    }
                                }
                            ) {
                                Text(
                                    if (canSnooze) {
                                        "Use ${grantMins}m of daily allowance (Flexible Mode)"
                                    } else {
                                        "Allowance exhausted (resets $resetLabel)"
                                    }
                                )
                            }
                            if (snoozeNotice.isNotBlank()) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    snoozeNotice,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.error,
                                    textAlign = TextAlign.Center
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    private fun goHome() {
        val home = Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_HOME)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(home)
        finish()
    }
}
