# Aperto iOS Client (Foundation)

Honest OS capability overview for iOS:

- **System-wide shields**: Require Apple's `FamilyControls`, `ManagedSettings`, and `DeviceActivity` entitlements.
- **Browser filtering**: Safari Web Extension can run Aperto's MV3 content rules inside Safari.
- **Technical restriction**: iOS sandboxing prohibits hiding Shorts/Reels elements inside third-party native apps (YouTube / Instagram). Aperto documents this honestly rather than claiming unsupported enforcement.
- **Policy core**: `ApertoCore/FocusPolicy.swift` mirrors `@aperto/core` and `crates/aperto-core`.
