import type { WebsiteCategory, WebsiteRule, FilterDecision } from './types.js';

const DOMAIN_CATEGORIES: Array<{ domains: string[]; category: WebsiteCategory }> = [
  {
    category: 'programming',
    domains: [
      'github.com',
      'gitlab.com',
      'stackoverflow.com',
      'developer.mozilla.org',
      'docs.rs',
      'crates.io',
      'npmjs.com',
      'typescriptlang.org',
      'react.dev',
      'tauri.app',
      'leetcode.com',
    ],
  },
  {
    category: 'education',
    domains: [
      'khanacademy.org',
      'coursera.org',
      'edx.org',
      'ocw.mit.edu',
      'wikipedia.org',
      'arxiv.org',
      'brilliant.org',
    ],
  },
  {
    category: 'productivity',
    domains: ['notion.so', 'linear.app', 'figma.com', 'calendar.google.com', 'docs.google.com'],
  },
  {
    category: 'entertainment',
    domains: ['netflix.com', 'hulu.com', 'disneyplus.com', 'primevideo.com', 'youtube.com', 'youtu.be'],
  },
  {
    category: 'gaming',
    domains: ['twitch.tv', 'store.steampowered.com', 'epicgames.com', 'ign.com', 'roblox.com'],
  },
  {
    category: 'social_media',
    domains: ['instagram.com', 'tiktok.com', 'facebook.com', 'reddit.com', 'x.com', 'twitter.com', 'threads.net'],
  },
  {
    category: 'shopping',
    domains: ['amazon.com', 'ebay.com', 'aliexpress.com', 'etsy.com'],
  },
  {
    category: 'news',
    domains: ['news.ycombinator.com', 'bbc.com', 'cnn.com', 'theverge.com', 'nytimes.com'],
  },
];

export function extractHostname(input: string): string {
  const trimmed = input.trim().toLowerCase();
  try {
    const url = trimmed.includes('://') ? new URL(trimmed) : new URL(`https://${trimmed}`);
    return url.hostname.replace(/^www\./, '');
  } catch {
    return trimmed.replace(/^www\./, '').split('/')[0] ?? trimmed;
  }
}

export function domainMatches(hostname: string, pattern: string): boolean {
  const host = extractHostname(hostname);
  const cleanPattern = extractHostname(pattern).replace(/^\*\./, '');
  return host === cleanPattern || host.endsWith(`.${cleanPattern}`);
}

export function categorizeWebsite(urlOrHost: string): WebsiteCategory {
  const host = extractHostname(urlOrHost);
  for (const entry of DOMAIN_CATEGORIES) {
    if (entry.domains.some((d) => domainMatches(host, d))) {
      return entry.category;
    }
  }
  return 'unknown';
}

export function evaluateWebsiteRule(
  urlOrHost: string,
  rules: WebsiteRule[],
  blockedCategories: WebsiteCategory[],
  allowedCategories: WebsiteCategory[],
  unknownPolicy: FilterDecision
): { decision: FilterDecision; category: WebsiteCategory; reason: string; matchedRule?: string } {
  const host = extractHostname(urlOrHost);

  for (const rule of rules) {
    if (domainMatches(host, rule.pattern)) {
      return {
        decision: rule.decision,
        category: rule.category ?? categorizeWebsite(host),
        reason: rule.note ?? `Matched custom rule for ${rule.pattern}`,
        matchedRule: rule.pattern,
      };
    }
  }

  const category = categorizeWebsite(host);
  if (category === 'unknown') {
    return {
      decision: unknownPolicy,
      category,
      reason: `Unknown domain follows configured policy (${unknownPolicy})`,
    };
  }

  if (allowedCategories.includes(category)) {
    return { decision: 'allow', category, reason: `Category "${category}" is allowed` };
  }
  if (blockedCategories.includes(category)) {
    return { decision: 'block', category, reason: `Category "${category}" is blocked by policy` };
  }

  return { decision: 'allow', category, reason: `No restriction applies to category "${category}"` };
}
