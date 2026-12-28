#if canImport(SwiftUI)
import SwiftUI

struct ContentView: View {
    @EnvironmentObject var store: IOSPolicyStore
    @EnvironmentObject var screenTime: ScreenTimeManager
    @State private var newGoalTitle = ""
    @State private var newDomain = ""

    var body: some View {
        TabView {
            NavigationStack {
                Form {
                    Section("Focus Shield") {
                        Text("Screen Time: \(screenTime.authorizationStatus)")
                        Button("Request Screen Time Permission") {
                            Task { await screenTime.requestAuthorization() }
                        }
                        Toggle("Shield Active", isOn: Binding(
                            get: { screenTime.shieldActive },
                            set: { if !$0 && store.commitmentLocked { return }; screenTime.applyShield(enabled: $0) }
                        ))
                    }
                    Section("Recreation Allowance") {
                        Text("\(store.usedAllowanceMinutes)m / \(store.dailyAllowanceMinutes)m used")
                        Button("+15 min used") {
                            store.usedAllowanceMinutes += 15
                        }
                    }
                    Section("Honest iOS Note") {
                        Text("System-wide shields require Apple's FamilyControls distribution entitlement. In-app Shorts/Reels hiding inside third-party apps is not permitted by iOS sandboxing.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }
                .navigationTitle("Aperto")
            }
            .tabItem { Label("Focus", systemImage: "shield") }

            NavigationStack {
                Form {
                    Section("Add Goal") {
                        HStack {
                            TextField("New goal", text: $newGoalTitle)
                            Button("Add") {
                                let t = newGoalTitle.trimmingCharacters(in: .whitespaces)
                                guard !t.isEmpty else { return }
                                store.goals.append(ApertoGoal(title: t))
                                newGoalTitle = ""
                            }
                        }
                    }
                    Section("Goals") {
                        ForEach($store.goals) { $goal in
                            Toggle(goal.title, isOn: $goal.completed)
                        }
                    }
                }
                .navigationTitle("Goals")
            }
            .tabItem { Label("Goals", systemImage: "flag") }

            NavigationStack {
                Form {
                    Section("Selective Filters (Safari)") {
                        Toggle("Block YouTube Shorts", isOn: $store.config.blockYouTubeShorts)
                            .disabled(store.commitmentLocked)
                        Toggle("Block Instagram Reels", isOn: $store.config.blockInstagramReels)
                            .disabled(store.commitmentLocked)
                    }
                    Section("Blocked Domains") {
                        HStack {
                            TextField("e.g. tiktok.com", text: $newDomain)
                            Button("Add") {
                                let d = newDomain.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                                guard d.contains(".") else { return }
                                store.config.blockedDomains.append(d)
                                newDomain = ""
                            }
                        }
                        ForEach(store.config.blockedDomains, id: \.self) { domain in
                            Text(domain)
                        }
                    }
                }
                .navigationTitle("Filters")
            }
            .tabItem { Label("Filters", systemImage: "line.3.horizontal.decrease.circle") }

            NavigationStack {
                Form {
                    Section("Commitment Lock") {
                        Text(store.commitmentLocked ? "LOCKED: \(store.commitmentName)" : "Flexible Mode")
                        TextField("Commitment name", text: $store.commitmentName)
                            .disabled(store.commitmentLocked)
                        if !store.commitmentLocked {
                            Button("Activate Lock") {
                                store.commitmentLocked = true
                            }
                        }
                    }
                    Section("Privacy") {
                        Text("Local-only by default. Zero browsing history telemetry.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }
                .navigationTitle("Lock")
            }
            .tabItem { Label("Lock", systemImage: "lock") }
        }
    }
}
#endif
