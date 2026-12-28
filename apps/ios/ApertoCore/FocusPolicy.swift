import Foundation

public enum FilterDecision: String, Codable, Equatable {
    case allow
    case block
    case friction
}

public struct IOSPolicyConfig: Codable {
    public var enabled: Bool
    public var blockYouTubeShorts: Bool
    public var blockInstagramReels: Bool
    public var blockedDomains: [String]

    public init(
        enabled: Bool = true,
        blockYouTubeShorts: Bool = true,
        blockInstagramReels: Bool = true,
        blockedDomains: [String] = ["tiktok.com", "twitch.tv", "netflix.com", "facebook.com"]
    ) {
        self.enabled = enabled
        self.blockYouTubeShorts = blockYouTubeShorts
        self.blockInstagramReels = blockInstagramReels
        self.blockedDomains = blockedDomains
    }
}

/// Pure Swift domain policy evaluator mirroring `@aperto/core` and `crates/aperto-core`.
/// NOTE: On iOS, system-wide app/domain shields require Apple's `FamilyControls` /
/// `ManagedSettings` entitlement. In-app Shorts/Reels DOM hiding is only available via
/// Safari Web Extensions, not inside third-party native iOS apps.
public enum FocusPolicy {
    public static func evaluateDomain(_ input: String, config: IOSPolicyConfig) -> FilterDecision {
        guard config.enabled else { return .allow }
        let host = input
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
            .replacingOccurrences(of: "https://", with: "")
            .replacingOccurrences(of: "http://", with: "")
            .split(separator: "/").first.map(String.init) ?? input.lowercased()
        let normalized = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host

        let isBlocked = config.blockedDomains.contains { raw in
            let pat = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let clean = pat.hasPrefix("www.") ? String(pat.dropFirst(4)) : pat
            return !clean.isEmpty && (normalized == clean || normalized.hasSuffix(".\(clean)"))
        }
        return isBlocked ? .block : .allow
    }

    public static func evaluateURL(_ input: String, config: IOSPolicyConfig) -> FilterDecision {
        guard config.enabled else { return .allow }
        let lower = input.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let withoutScheme = lower
            .replacingOccurrences(of: "https://", with: "")
            .replacingOccurrences(of: "http://", with: "")
        let hostRaw = withoutScheme.split(separator: "/").first.map(String.init) ?? withoutScheme
        let host = hostRaw.hasPrefix("www.") ? String(hostRaw.dropFirst(4)) : hostRaw
        let path: String
        if let slash = withoutScheme.firstIndex(of: "/") {
            path = String(withoutScheme[slash...])
        } else {
            path = "/"
        }

        if config.blockYouTubeShorts,
           (host == "youtube.com" || host.hasSuffix(".youtube.com")),
           path.hasPrefix("/shorts/") {
            return .block
        }
        if config.blockInstagramReels,
           (host == "instagram.com" || host.hasSuffix(".instagram.com")),
           (path.hasPrefix("/reels") || path.hasPrefix("/reel/")) {
            return .block
        }
        return evaluateDomain(host, config: config)
    }
}
