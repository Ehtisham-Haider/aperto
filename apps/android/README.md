# Aperto Android Client (Foundation)

Honest OS capability overview for Android:

- **Domain filtering (`VpnService`)**: Implemented local on-device DNS sinkhole (`DnsPacketFilter.kt` + `ApertoVpnService.kt`) routing only `10.89.0.2/32` through TUN. Blocked domains return `0.0.0.0` (A), `::` (AAAA), or `NODATA` locally; allowed queries forward via protected UDP sockets to active network DNS servers (fallback `1.1.1.1` / `8.8.8.8`). Zero browsing history leaves the device to any Aperto server. *Honest limitation:* Android Private DNS (DNS-over-TLS) and browser DNS-over-HTTPS bypass UDP port 53 filtering when enabled by the user.
- **App blocking (`UsageStatsManager` + overlay)**: Planned next Android milestone (package policy evaluation is implemented in `FocusPolicyEngine.kt`; foreground-app overlay enforcement is not yet wired).
- **Selective YouTube/Instagram filtering (`AccessibilityService`, optional)**: Planned best-effort detection of Shorts/Reels UI surfaces in native apps. Subject to upstream app layout changes and explicit user accessibility consent.
- **Policy core & tests**: `app/src/main/java/dev/aperto/FocusPolicyEngine.kt` and `DnsPacketFilter.kt` mirror `@aperto/core` and `crates/aperto-core`, with JUnit 4 unit tests run on every CI build.
