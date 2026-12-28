# Aperto Android Client (Foundation)

Honest OS capability overview for Android:

- **Domain filtering (`VpnService`)**: Local on-device DNS sinkhole blocks configured domains (`tiktok.com`, `twitch.tv`, etc.) across all browsers and apps without sending browsing history off-device.
- **App blocking (`UsageStatsManager` + overlay)**: Detects foreground package launches (e.g. `com.zhiliaoapp.musically`) and displays an Aperto pause screen.
- **Selective YouTube/Instagram filtering (`AccessibilityService`, optional)**: Best-effort detection of Shorts/Reels UI surfaces in native apps. Subject to upstream app layout changes and explicit user accessibility consent.
- **Policy core**: `app/src/main/java/dev/aperto/FocusPolicyEngine.kt` mirrors `@aperto/core` and `crates/aperto-core`.
