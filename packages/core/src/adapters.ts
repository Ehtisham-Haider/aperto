import type {
  ClassificationResult,
  ContentCandidate,
  GoalPolicy,
  InstagramPolicy,
  YouTubePolicy,
} from './types.js';
import { extractHostname, evaluateWebsiteRule } from './websites.js';

const EDUCATION_TERMS = [
  'tutorial',
  'course',
  'lecture',
  'learn',
  'explained',
  'documentation',
  'programming',
  'coding',
  'algorithm',
  'data structure',
  'rust',
  'typescript',
  'python',
  'math',
  'calculus',
  'physics',
  'architecture',
  'system design',
  'how to',
  'guide',
  'workshop',
];

const DISTRACTION_TERMS = [
  'prank',
  'reaction',
  'drama',
  'gossip',
  'funny moments',
  'compilation',
  'unboxing',
  'vlog',
  'gameplay',
  'walkthrough',
  'stream highlights',
  'tier list',
  'shorts',
  'reels',
  'meme',
  'roast',
  'challenge',
];

const GAMING_TERMS = ['gameplay', 'fortnite', 'minecraft', 'valorant', 'gta', 'stream highlights', 'esports', 'let\'s play'];

function normalize(text?: string): string {
  return (text ?? '').toLowerCase().trim();
}

function includesTerm(haystack: string, term: string): boolean {
  const clean = term.toLowerCase().trim();
  return clean.length > 0 && haystack.includes(clean);
}

export function evaluateYouTube(candidate: ContentCandidate, policy: YouTubePolicy): ClassificationResult {
  if (policy.blockEntireSite) {
    return {
      decision: 'block',
      confidence: 1,
      category: 'entertainment',
      reason: 'YouTube is completely blocked by active policy',
      source: 'hard_rule',
    };
  }

  const lowerUrl = normalize(candidate.url);
  if (policy.blockShorts && (candidate.isShort || lowerUrl.includes('/shorts/'))) {
    return {
      decision: 'block',
      confidence: 1,
      category: 'entertainment',
      reason: 'YouTube Shorts are blocked while full videos remain controllable',
      matchedRule: 'youtube.blockShorts',
      source: 'hard_rule',
    };
  }

  if (policy.hideHomeFeed && candidate.isHomeFeed) {
    return {
      decision: 'block',
      confidence: 1,
      category: 'social_media',
      reason: 'YouTube Home Feed is hidden to prevent algorithmic distraction',
      matchedRule: 'youtube.hideHomeFeed',
      source: 'hard_rule',
    };
  }

  const channel = normalize(candidate.channel);
  if (channel) {
    const blockedMatch = policy.blockedChannels.find((c) => normalize(c) === channel);
    if (blockedMatch) {
      return {
        decision: 'block',
        confidence: 1,
        category: 'entertainment',
        reason: `Channel "${candidate.channel}" is on your blocklist`,
        matchedRule: blockedMatch,
        source: 'channel_list',
      };
    }

    const allowedMatch = policy.allowedChannels.find((c) => normalize(c) === channel);
    if (allowedMatch) {
      return {
        decision: 'allow',
        confidence: 1,
        category: 'education',
        reason: `Channel "${candidate.channel}" is on your allowlist`,
        matchedRule: allowedMatch,
        source: 'channel_list',
      };
    }
  }

  const combinedText = [
    candidate.title,
    candidate.description,
    candidate.tags?.join(' '),
    candidate.transcriptSnippet,
  ]
    .map(normalize)
    .join(' ');

  const blockedKw = policy.blockedKeywords.find((k) => includesTerm(combinedText, k));
  if (blockedKw) {
    return {
      decision: 'block',
      confidence: 0.9,
      category: 'entertainment',
      reason: `Matched blocked keyword "${blockedKw}"`,
      matchedRule: blockedKw,
      source: 'keyword_model',
    };
  }

  const allowedKw = policy.allowedKeywords.find((k) => includesTerm(combinedText, k));
  if (allowedKw && (policy.allowEducational || policy.allowProgramming)) {
    return {
      decision: 'allow',
      confidence: 0.9,
      category: 'education',
      reason: `Matched goal-aligned keyword "${allowedKw}"`,
      matchedRule: allowedKw,
      source: 'keyword_model',
    };
  }

  // Weighted local heuristic scoring
  let eduScore = 0;
  let distScore = 0;
  let gamingHits = 0;

  for (const term of EDUCATION_TERMS) {
    if (includesTerm(combinedText, term)) eduScore += 1;
  }
  for (const term of DISTRACTION_TERMS) {
    if (includesTerm(combinedText, term)) distScore += 1;
  }
  for (const term of GAMING_TERMS) {
    if (includesTerm(combinedText, term)) gamingHits += 1;
  }

  if (policy.blockGaming && gamingHits > 0) {
    return {
      decision: 'block',
      confidence: Math.min(0.95, 0.72 + gamingHits * 0.08),
      category: 'gaming',
      reason: 'Detected gaming content restricted by policy',
      source: 'keyword_model',
    };
  }

  if (eduScore === 0 && distScore === 0) {
    return {
      decision: 'friction',
      confidence: 0.35,
      category: 'unknown',
      reason: 'Insufficient local metadata to classify confidently',
      source: 'fallback',
    };
  }

  const total = eduScore + distScore;
  if (eduScore > distScore && (policy.allowEducational || policy.allowProgramming)) {
    return {
      decision: 'allow',
      confidence: Math.min(0.95, 0.55 + (eduScore / total) * 0.4),
      category: 'education',
      reason: `Classified locally as educational/goal-aligned (score ${eduScore}:${distScore})`,
      source: 'keyword_model',
    };
  }

  if (distScore >= eduScore && policy.blockEntertainment) {
    return {
      decision: 'block',
      confidence: Math.min(0.95, 0.55 + (distScore / total) * 0.4),
      category: 'entertainment',
      reason: `Classified locally as entertainment (score ${distScore}:${eduScore})`,
      source: 'keyword_model',
    };
  }

  return {
    decision: 'friction',
    confidence: 0.5,
    category: 'unknown',
    reason: 'Ambiguous local classification',
    source: 'fallback',
  };
}

export function evaluateInstagram(candidate: ContentCandidate, policy: InstagramPolicy): ClassificationResult {
  if (policy.blockEntireSite) {
    return {
      decision: 'block',
      confidence: 1,
      category: 'social_media',
      reason: 'Instagram is completely blocked by active policy',
      source: 'hard_rule',
    };
  }

  const lowerUrl = normalize(candidate.url);
  if (policy.blockReels && (candidate.isReels || lowerUrl.includes('/reels/') || lowerUrl.includes('/reel/'))) {
    return {
      decision: 'block',
      confidence: 1,
      category: 'social_media',
      reason: 'Instagram Reels are blocked while DMs and allowed profiles stay accessible',
      matchedRule: 'instagram.blockReels',
      source: 'hard_rule',
    };
  }

  if (policy.blockExplore && (candidate.isExplore || lowerUrl.includes('/explore/'))) {
    return {
      decision: 'block',
      confidence: 1,
      category: 'social_media',
      reason: 'Instagram Explore page is blocked to stop mindless browsing',
      matchedRule: 'instagram.blockExplore',
      source: 'hard_rule',
    };
  }

  const account = normalize(candidate.channel).replace(/^@/, '');
  if (account) {
    if (policy.blockedAccounts.some((a) => normalize(a).replace(/^@/, '') === account)) {
      return {
        decision: 'block',
        confidence: 1,
        category: 'social_media',
        reason: `Account "@${account}" is blocked`,
        source: 'channel_list',
      };
    }
    if (policy.allowedAccounts.some((a) => normalize(a).replace(/^@/, '') === account)) {
      return {
        decision: 'allow',
        confidence: 1,
        category: 'social_media',
        reason: `Account "@${account}" is allowlisted`,
        source: 'channel_list',
      };
    }
  }

  return {
    decision: 'allow',
    confidence: 0.7,
    category: 'social_media',
    reason: 'Non-Reels/non-Explore Instagram functionality allowed',
    source: 'metadata',
  };
}

export function classifyContent(candidate: ContentCandidate, policy: GoalPolicy): ClassificationResult {
  const host = extractHostname(candidate.url);
  const platform =
    candidate.platform ??
    (host.includes('youtube.com') || host === 'youtu.be'
      ? 'youtube'
      : host.includes('instagram.com')
        ? 'instagram'
        : host.includes('tiktok.com')
          ? 'tiktok'
          : host.includes('reddit.com')
            ? 'reddit'
            : host === 'x.com' || host.includes('twitter.com')
              ? 'x'
              : host.includes('facebook.com')
                ? 'facebook'
                : undefined);

  if (platform === 'youtube') {
    const res = evaluateYouTube(candidate, policy.platforms.youtube);
    if (res.source !== 'hard_rule' && res.source !== 'channel_list' && res.confidence < policy.confidenceThreshold) {
      return {
        ...res,
        decision: policy.fallbackDecision,
        reason: `Confidence (${res.confidence.toFixed(2)}) below threshold (${policy.confidenceThreshold.toFixed(2)}); fallback applied`,
        source: 'fallback',
      };
    }
    return res;
  }

  if (platform === 'instagram') {
    return evaluateInstagram(candidate, policy.platforms.instagram);
  }

  if (platform && platform in policy.platforms) {
    const sp = policy.platforms[platform];
    if (sp.blockEntireSite) {
      return {
        decision: 'block',
        confidence: 1,
        category: 'social_media',
        reason: `${platform} is blocked by policy`,
        source: 'hard_rule',
      };
    }
    const text = normalize(`${candidate.title ?? ''} ${candidate.description ?? ''}`);
    const blockedKw = sp.blockedKeywords.find((k) => includesTerm(text, k));
    if (blockedKw) {
      return {
        decision: 'block',
        confidence: 0.9,
        category: 'social_media',
        reason: `Matched blocked keyword "${blockedKw}" on ${platform}`,
        matchedRule: blockedKw,
        source: 'keyword_model',
      };
    }
    const allowedKw = sp.allowedKeywords.find((k) => includesTerm(text, k));
    if (allowedKw) {
      return {
        decision: 'allow',
        confidence: 0.9,
        category: 'education',
        reason: `Matched allowed keyword "${allowedKw}" on ${platform}`,
        matchedRule: allowedKw,
        source: 'keyword_model',
      };
    }
  }

  const webResult = evaluateWebsiteRule(
    candidate.url,
    policy.websiteRules,
    policy.blockedCategories,
    policy.allowedCategories,
    policy.unknownSitePolicy
  );

  return {
    decision: webResult.decision,
    confidence: webResult.category === 'unknown' ? 0.5 : 0.9,
    category: webResult.category,
    reason: webResult.reason,
    matchedRule: webResult.matchedRule,
    source: webResult.matchedRule ? 'hard_rule' : 'metadata',
  };
}
