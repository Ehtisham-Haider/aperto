#if canImport(SwiftUI)
import SwiftUI

struct ApertoGoal: Identifiable, Codable {
    var id: UUID = UUID()
    var title: String
    var completed: Bool = false
}

@MainActor
final class IOSPolicyStore: ObservableObject {
    @Published var config: IOSPolicyConfig = IOSPolicyConfig()
    @Published var goals: [ApertoGoal] = []
    @Published var commitmentLocked: Bool = false
    @Published var commitmentName: String = ""
    @Published var dailyAllowanceMinutes: Int = 120
    @Published var usedAllowanceMinutes: Int = 0
}

@main
struct ApertoApp: App {
    @StateObject private var store = IOSPolicyStore()
    @StateObject private var screenTime = ScreenTimeManager()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(store)
                .environmentObject(screenTime)
        }
    }
}
#endif
