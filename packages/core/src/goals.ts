import type {
  Goal,
  GoalCategory,
  GoalPolicy,
  HabitRecord,
  PlatformPolicies,
  TaskItem,
} from './types.js';

export function calculateGoalProgress(goal: Goal, tasks: TaskItem[]): number {
  const goalTasks = tasks.filter((t) => t.goalId === goal.id);
  const totalItems = goal.milestones.length + goalTasks.length;
  if (totalItems === 0) return 0;

  const doneMilestones = goal.milestones.filter((m) => m.completed).length;
  const doneTasks = goalTasks.filter((t) => t.completed).length;
  return Math.round(((doneMilestones + doneTasks) / totalItems) * 100);
}

export function calculateStreak(habit: HabitRecord, todayDate: string): number {
  const uniqueDates = new Set(habit.completedDates);
  if (uniqueDates.size === 0) return 0;

  let cursor = new Date(`${todayDate}T00:00:00Z`);
  if (!uniqueDates.has(formatUtcDate(cursor))) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    if (!uniqueDates.has(formatUtcDate(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (uniqueDates.has(formatUtcDate(cursor))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface ReviewSummary {
  period: 'weekly' | 'monthly';
  generatedAt: string;
  activeGoals: number;
  completedTasks: number;
  totalTasks: number;
  completionRate: number;
  topGoalTitle?: string;
}

export function generateReviewSummary(
  goals: Goal[],
  tasks: TaskItem[],
  period: 'weekly' | 'monthly',
  nowIso: string = new Date().toISOString()
): ReviewSummary {
  const activeGoals = goals.filter((g) => !g.archived);
  const completedTasks = tasks.filter((t) => t.completed).length;
  const totalTasks = tasks.length;
  const completionRate = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  let topGoalTitle: string | undefined;
  let bestScore = -1;
  for (const goal of activeGoals) {
    const score = calculateGoalProgress(goal, tasks);
    if (score > bestScore) {
      bestScore = score;
      topGoalTitle = goal.title;
    }
  }

  return {
    period,
    generatedAt: nowIso,
    activeGoals: activeGoals.length,
    completedTasks,
    totalTasks,
    completionRate,
    topGoalTitle,
  };
}

export function createDefaultPlatformPolicies(): PlatformPolicies {
  return {
    youtube: {
      blockEntireSite: false,
      blockShorts: true,
      hideHomeFeed: true,
      hideRecommendations: true,
      disableAutoplay: true,
      blockGaming: true,
      blockEntertainment: true,
      allowEducational: true,
      allowProgramming: true,
      allowedChannels: ['MIT OpenCourseWare', '3Blue1Brown', 'Fireship', 'Computerphile'],
      blockedChannels: [],
      allowedKeywords: ['tutorial', 'programming', 'course', 'lecture', 'algorithm', 'rust', 'typescript', 'documentation', 'architecture'],
      blockedKeywords: ['prank', 'reaction', 'drama', 'vlog', 'gameplay', 'stream highlights', 'unboxing', 'shorts'],
    },
    instagram: {
      blockEntireSite: false,
      blockReels: true,
      blockExplore: true,
      hideSuggestedPosts: true,
      blockedAccounts: [],
      allowedAccounts: [],
    },
    tiktok: {
      blockEntireSite: true,
      hideAlgorithmicFeed: true,
      blockShortVideo: true,
      allowedKeywords: [],
      blockedKeywords: [],
    },
    reddit: {
      blockEntireSite: false,
      hideAlgorithmicFeed: true,
      blockShortVideo: true,
      allowedKeywords: ['programming', 'rust', 'typescript', 'linux', 'study', 'engineering'],
      blockedKeywords: ['memes', 'gaming', 'drama', 'nsfw'],
    },
    x: {
      blockEntireSite: false,
      hideAlgorithmicFeed: true,
      blockShortVideo: true,
      allowedKeywords: ['release notes', 'engineering', 'open source', 'research'],
      blockedKeywords: ['viral', 'thread', 'drama'],
    },
    facebook: {
      blockEntireSite: true,
      hideAlgorithmicFeed: true,
      blockShortVideo: true,
      allowedKeywords: [],
      blockedKeywords: [],
    },
  };
}

export function suggestPolicyForGoal(goal: Pick<Goal, 'id' | 'title' | 'category'>): GoalPolicy {
  const basePlatforms = createDefaultPlatformPolicies();
  const base: GoalPolicy = {
    id: `policy-${goal.id}`,
    name: `${goal.title} — Focus Policy`,
    goalId: goal.id,
    enabled: true,
    unknownSitePolicy: 'friction',
    blockedCategories: ['entertainment', 'gaming', 'social_media'],
    allowedCategories: ['education', 'productivity', 'programming'],
    websiteRules: [
      { pattern: 'github.com', decision: 'allow', category: 'programming' },
      { pattern: 'developer.mozilla.org', decision: 'allow', category: 'programming' },
      { pattern: 'stackoverflow.com', decision: 'allow', category: 'programming' },
      { pattern: 'twitch.tv', decision: 'block', category: 'gaming' },
      { pattern: 'netflix.com', decision: 'block', category: 'entertainment' },
      { pattern: 'tiktok.com', decision: 'block', category: 'social_media' },
    ],
    platforms: basePlatforms,
    appRules: [
      {
        id: 'app-steam',
        name: 'Steam',
        identifiers: ['steam.exe', 'steam', 'com.valvesoftware.Steam'],
        category: 'game',
        decision: 'block',
      },
      {
        id: 'app-epic',
        name: 'Epic Games Launcher',
        identifiers: ['EpicGamesLauncher.exe'],
        category: 'game',
        decision: 'block',
      },
    ],
    confidenceThreshold: 0.65,
    fallbackDecision: 'friction',
    updatedAt: new Date().toISOString(),
  };

  const categoryOverrides: Partial<Record<GoalCategory, Partial<GoalPolicy>>> = {
    programming: {
      allowedCategories: ['programming', 'education', 'productivity'],
      blockedCategories: ['entertainment', 'gaming', 'social_media', 'shopping'],
    },
    academics: {
      allowedCategories: ['education', 'productivity', 'programming'],
      blockedCategories: ['entertainment', 'gaming', 'social_media', 'news', 'shopping'],
    },
    health: {
      allowedCategories: ['education', 'productivity'],
      blockedCategories: ['entertainment', 'gaming', 'social_media'],
    },
    creative: {
      allowedCategories: ['education', 'productivity'],
      blockedCategories: ['gaming', 'social_media', 'shopping'],
    },
  };

  return { ...base, ...(categoryOverrides[goal.category] ?? {}) };
}
