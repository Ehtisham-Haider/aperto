# Apple iOS Entitlements & External Requirements

Aperto **honestly documents** Apple's platform restrictions for iOS digital self-control apps. A pure policy library (`FocusPolicy.swift`) is **not** a complete iOS application, and Apple requires explicit external approval before Screen Time shields can function on user devices.

## Required Apple Entitlements

To activate system-wide app and website shielding on iOS 16+, the signing Apple Developer Team must request and receive the **Family Controls Distribution** entitlement:

1. `com.apple.developer.family-controls` — enables `FamilyControls`, `ManagedSettings`, and `DeviceActivity`.
2. **App Groups** (`group.dev.aperto.shared`) — shares active rules between the main SwiftUI app and `DeviceActivityMonitor` extension.
3. **Safari Web Extension** (optional) — enables selective YouTube Shorts / Instagram Reels DOM filtering inside Mobile Safari only.

## How to Request

1. Enroll in the [Apple Developer Program](https://developer.apple.com/programs/).
2. Submit the **Family Controls Entitlement Request** form in Apple Developer Account → Certificates, Identifiers & Profiles.
3. Once approved, create an Xcode project referencing `apps/ios/ApertoApp/` and `apps/ios/ApertoCore/`, attach the entitlement plist, and test on a physical iPhone/iPad (Screen Time APIs are restricted on the iOS Simulator).

## Honest Platform Limitations on iOS

- **Third-party native apps (YouTube, Instagram, TikTok):** iOS sandboxing strictly prohibits modifying or hiding Shorts/Reels elements inside third-party apps. Only whole-app shielding (`ManagedSettings`) and Safari Web Extension filtering are possible.
- **CI Status:** `apps/ios/ApertoCore/FocusPolicy.swift` is compiled and tested on `macos-latest`. Full signed `.ipa` distribution requires an Apple Developer Distribution certificate and approved `FamilyControls` entitlement (external blocker).
