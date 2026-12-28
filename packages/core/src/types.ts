export type ID = string;

export type GoalHorizon = 'resolution' | 'annual' | 'long_term' | 'short_term' | 'project';

export type GoalCategory =
  | 'programming'
  | 'learning'
  | 'career'
  | 'academics'
  | 'health'
  | 'creative'
  | 'finance'
  | 'custom';

export interface Milestone {
  id: ID;
  title: string;
  dueDate?: string;
  completed: boolean;
  completedAt?: string;
}

export interface TaskItem {
  id: ID;
  goalId: ID;
  title: string;
  cadence: 'daily' | 'weekly' | 'once';
  completed: boolean;
  dueDate?: string;
  completedAt?: string;
  estimatedMinutes?: number;
}

export interface HabitRecord {
  id: ID;
  goalId: ID;
  name: string;
  completedDates: string[]; // YYYY-MM-DD
}

export interface Goal {
  id: ID;
  title: string;
  description: string;
  horizon: GoalHorizon;
  category: GoalCategory;
  year?: number;
  targetDate?: string;
  milestones: Milestone[];
  createdAt: string;
  updatedAt: string;
  archived: boolean;
}

export type WebsiteCategory =
  | 'education'
  | 'programming'
  | 'productivity'
  | 'entertainment'
  | 'gaming'
  | 'shopping'
  | 'social_media'
  | 'news'
  | 'unknown';

export type FilterDecision = 'allow' | 'block' | 'friction';

export interface WebsiteRule {
  pattern: string;
  decision: FilterDecision;
  category?: WebsiteCategory;
  note?: string;
}

export interface YouTubePolicy {
  blockEntireSite: boolean;
  blockShorts: boolean;
  hideHomeFeed: boolean;
  hideRecommendations: boolean;
  disableAutoplay: boolean;
  blockGaming: boolean;
  blockEntertainment: boolean;
  allowEducational: boolean;
  allowProgramming: boolean;
  allowedChannels: string[];
  blockedChannels: string[];
  allowedKeywords: string[];
  blockedKeywords: string[];
}

export interface InstagramPolicy {
  blockEntireSite: boolean;
  blockReels: boolean;
  blockExplore: boolean;
  hideSuggestedPosts: boolean;
  blockedAccounts: string[];
  allowedAccounts: string[];
}

export interface SimplePlatformPolicy {
  blockEntireSite: boolean;
  hideAlgorithmicFeed: boolean;
  blockShortVideo: boolean;
  allowedKeywords: string[];
  blockedKeywords: string[];
}

export interface PlatformPolicies {
  youtube: YouTubePolicy;
  instagram: InstagramPolicy;
  tiktok: SimplePlatformPolicy;
  reddit: SimplePlatformPolicy;
  x: SimplePlatformPolicy;
  facebook: SimplePlatformPolicy;
}

export interface AppRule {
  id: ID;
  name: string;
  identifiers: string[]; // executable/bundle names, never relying on name alone when path/id present
  category: 'game' | 'entertainment' | 'social' | 'media_player' | 'productivity' | 'custom';
  decision: FilterDecision;
  exceptionWindowMinutes?: number;
}

export interface GoalPolicy {
  id: ID;
  name: string;
  goalId?: ID;
  enabled: boolean;
  unknownSitePolicy: FilterDecision;
  blockedCategories: WebsiteCategory[];
  allowedCategories: WebsiteCategory[];
  websiteRules: WebsiteRule[];
  platforms: PlatformPolicies;
  appRules: AppRule[];
  confidenceThreshold: number; // 0..1
  fallbackDecision: FilterDecision;
  updatedAt: string;
}

export interface ContentCandidate {
  url: string;
  platform?: keyof PlatformPolicies;
  title?: string;
  channel?: string;
  description?: string;
  tags?: string[];
  transcriptSnippet?: string;
  isShort?: boolean;
  isExplore?: boolean;
  isReels?: boolean;
  isHomeFeed?: boolean;
}

export interface ClassificationResult {
  decision: FilterDecision;
  confidence: number;
  category: WebsiteCategory;
  reason: string;
  matchedRule?: string;
  source: 'hard_rule' | 'channel_list' | 'keyword_model' | 'metadata' | 'fallback';
}

export type ScheduleMode = 'focus' | 'recreation' | 'exam' | 'study' | 'work' | 'custom';

export interface ScheduleWindow {
  id: ID;
  name: string;
  mode: ScheduleMode;
  daysOfWeek: number[]; // 0=Sun..6=Sat
  startMinute: number; // 0..1439
  endMinute: number;   // 0..1439 (may wrap past midnight if < startMinute)
  allDay?: boolean;
  customDate?: string; // YYYY-MM-DD
  enabled: boolean;
}

export interface DailyAllowanceState {
  dailyLimitMinutes: number;
  usedMinutes: number;
  resetHour: number; // 0..23
  resetMinute: number; // 0..59
  lastResetKey: string; // YYYY-MM-DD cycle key
}

export type CommitmentDurationPreset = 'exam' | '1_month' | '6_months' | '1_year' | 'custom';

export interface TrustedContact {
  id: ID;
  name: string;
  email: string;
  publicKeyPem?: string;
  verified: boolean;
  addedAt: string;
}

export interface AuditLogEntry {
  id: ID;
  timestamp: string;
  action:
    | 'commitment_activated'
    | 'release_requested'
    | 'release_approved'
    | 'release_rejected'
    | 'release_applied'
    | 'replay_blocked'
    | 'expired_token_rejected'
    | 'invalid_signature_rejected'
    | 'emergency_release_requested';
  actor: string;
  details: string;
}

export interface Commitment {
  id: ID;
  name: string;
  preset: CommitmentDurationPreset;
  startedAt: string;
  endsAt: string;
  active: boolean;
  trustedContactId?: ID;
  temporaryReleaseUntil?: string;
  usedNonces: string[];
  auditLog: AuditLogEntry[];
}

export type ReleaseType = 'temporary' | 'permanent' | 'emergency';

export interface ReleaseTokenPayload {
  commitmentId: ID;
  nonce: string;
  releaseType: ReleaseType;
  issuedAt: string;
  expiresAt: string;
  durationMinutes?: number; // for temporary release
  approvedBy: string;
}

export interface SignedReleaseToken {
  payload: ReleaseTokenPayload;
  signatureHex: string;
}

export interface SyncEnvelope<T> {
  deviceId: string;
  updatedAt: string;
  version: number;
  payload: T;
}

export interface SyncMergeResult<T> {
  merged: SyncEnvelope<T>;
  conflictResolved: boolean;
  keptLocalRestrictions: boolean;
  reason: string;
}
