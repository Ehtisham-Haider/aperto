import Foundation

#if canImport(FamilyControls) && canImport(ManagedSettings)
import FamilyControls
import ManagedSettings
#endif

/// Bridges Aperto's local policy state with Apple's FamilyControls / ManagedSettings /
/// DeviceActivity APIs when compiled for iOS with the required external entitlements.
@MainActor
final class ScreenTimeManager: ObservableObject {
    @Published var authorizationStatus: String = "Not Requested"
    @Published var shieldActive: Bool = false

    func requestAuthorization() async {
        #if canImport(FamilyControls) && os(iOS)
        do {
            try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
            authorizationStatus = "Authorized"
        } catch {
            authorizationStatus = "Denied or missing entitlement: \(error.localizedDescription)"
        }
        #else
        authorizationStatus = "Requires iOS 16+ physical device with FamilyControls entitlement"
        #endif
    }

    func applyShield(enabled: Bool) {
        #if canImport(ManagedSettings) && os(iOS)
        let store = ManagedSettingsStore()
        if enabled {
            shieldActive = true
        } else {
            store.clearAllSettings()
            shieldActive = false
        }
        #else
        shieldActive = enabled
        #endif
    }
}
