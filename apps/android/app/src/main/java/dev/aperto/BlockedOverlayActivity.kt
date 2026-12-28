package dev.aperto

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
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
        val reason = currentIntent.getStringExtra(EXTRA_REASON).orEmpty().ifBlank { "Focus Rule Active" }
        val locked = currentIntent.getBooleanExtra(EXTRA_COMMITMENT_LOCKED, false)
        val allowSnooze = currentIntent.getBooleanExtra(EXTRA_ALLOW_SNOOZE, false) && !locked && blockedPackage.isNotBlank()

        setContent {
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
                                blockedPackage,
                                style = MaterialTheme.typography.bodySmall,
                                textAlign = TextAlign.Center
                            )
                        }
                        Spacer(Modifier.height(18.dp))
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
                        if (allowSnooze) {
                            Spacer(Modifier.height(10.dp))
                            TextButton(
                                onClick = {
                                    AppBlockMonitorService.snoozePackage(blockedPackage)
                                    finish()
                                }
                            ) {
                                Text("Allow 5 minutes (Flexible Mode)")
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
