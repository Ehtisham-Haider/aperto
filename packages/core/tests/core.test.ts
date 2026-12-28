import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateCommitment,
  calculateGoalProgress,
  calculateStreak,
  categorizeWebsite,
  classifyContent,
  consumeRecreationMinutes,
  domainMatches,
  evaluateSchedule,
  evaluateWebsiteRule,
  generateReviewSummary,
  generateTrustedContactKeyPair,
  isCommitmentLocked,
  issueSignedReleaseToken,
  mergePolicyEnvelopes,
  refreshDailyAllowance,
  suggestPolicyForGoal,
  verifyAndApplyReleaseToken,
} from '../src/index.js';
import type { DailyAllowanceState, Goal, HabitRecord, ScheduleWindow, TaskItem } from '../src/index.js';

test('goal progress, streak, and review summary calculation', () => {
  const goal: Goal = {
    id: 'g1',
    title: 'Learn Systems Programming',
    description: 'Master Rust and OS internals',
    horizon: 'resolution',
    category: 'programming',
    year: 2027,
    milestones: [
      { id: 'm1', title: 'Finish Rust Book', completed: true },
      { id: 'm2', title: 'Build mini HTTP server', completed: false },
    ],
    createdAt: '2026-12-28T00:00:00Z',
    updatedAt: '2026-12-28T00:00:00Z',
    archived: false,
  };
  const tasks: TaskItem[] = [
    { id: 't1', goalId: 'g1', title: 'Read chapter 4', cadence: 'daily', completed: true },
    { id: 't2', goalId: 'g1', title: 'Write ownership exercises', cadence: 'daily', completed: false },
  ];

  assert.equal(calculateGoalProgress(goal, tasks), 50);

  const habit: HabitRecord = {
    id: 'h1',
    goalId: 'g1',
    name: 'Code 60m',
    completedDates: ['2026-12-26', '2026-12-27', '2026-12-28'],
  };
  assert.equal(calculateStreak(habit, '2026-12-28'), 3);
  assert.equal(calculateStreak(habit, '2026-12-29'), 3);
  assert.equal(calculateStreak(habit, '2026-12-30'), 0);

  const review = generateReviewSummary([goal], tasks, 'weekly');
  assert.equal(review.activeGoals, 1);
  assert.equal(review.completionRate, 50);
  assert.equal(review.topGoalTitle, 'Learn Systems Programming');
});

test('YouTube selective filtering allows tutorials and blocks Shorts/gaming/entertainment', () => {
  const policy = suggestPolicyForGoal({ id: 'g1', title: 'Learn Rust', category: 'programming' });

  const short = classifyContent(
    { url: 'https://www.youtube.com/shorts/abc123', title: 'Rust tip in 30s', isShort: true },
    policy
  );
  assert.equal(short.decision, 'block');
  assert.equal(short.matchedRule, 'youtube.blockShorts');

  const tutorial = classifyContent(
    {
      url: 'https://www.youtube.com/watch?v=xyz',
      title: 'Rust Ownership & Borrowing Tutorial',
      channel: 'MIT OpenCourseWare',
    },
    policy
  );
  assert.equal(tutorial.decision, 'allow');

  const gaming = classifyContent(
    {
      url: 'https://www.youtube.com/watch?v=game1',
      title: 'Epic Valorant Gameplay Stream Highlights',
      channel: 'RandomGamer',
    },
    policy
  );
  assert.equal(gaming.decision, 'block');

  const homeFeed = classifyContent(
    { url: 'https://www.youtube.com/', isHomeFeed: true },
    policy
  );
  assert.equal(homeFeed.decision, 'block');
});

test('Instagram selective filtering blocks Reels and Explore while keeping DMs/profiles', () => {
  const policy = suggestPolicyForGoal({ id: 'g1', title: 'Study', category: 'academics' });

  assert.equal(
    classifyContent({ url: 'https://www.instagram.com/reels/xyz/', isReels: true }, policy).decision,
    'block'
  );
  assert.equal(
    classifyContent({ url: 'https://www.instagram.com/explore/', isExplore: true }, policy).decision,
    'block'
  );
  assert.equal(
    classifyContent({ url: 'https://www.instagram.com/direct/inbox/' }, policy).decision,
    'allow'
  );
});

test('website categorization and wildcard rule matching', () => {
  assert.equal(domainMatches('sub.github.com', 'github.com'), true);
  assert.equal(domainMatches('notgithub.com', 'github.com'), false);
  assert.equal(categorizeWebsite('https://docs.rs/tokio/latest'), 'programming');
  assert.equal(categorizeWebsite('https://www.twitch.tv/directory'), 'gaming');

  const res = evaluateWebsiteRule(
    'https://some-new-blog.example',
    [],
    ['entertainment'],
    ['programming'],
    'friction'
  );
  assert.equal(res.decision, 'friction');
  assert.equal(res.category, 'unknown');
});

test('scheduler enforces daily recreation allowance, resets properly, and handles overnight windows', () => {
  let allowance: DailyAllowanceState = {
    dailyLimitMinutes: 120,
    usedMinutes: 100,
    resetHour: 4,
    resetMinute: 0,
    lastResetKey: '2026-12-28',
  };

  const beforeReset = new Date(2026, 11, 29, 3, 30); // Dec 29 03:30 (still Dec 28 cycle)
  const consumed = consumeRecreationMinutes(allowance, 25, beforeReset);
  assert.equal(consumed.exhausted, true);
  assert.equal(consumed.remainingMinutes, 0);

  const afterReset = new Date(2026, 11, 29, 4, 5); // Dec 29 04:05 (new cycle!)
  const refreshed = refreshDailyAllowance(consumed.state, afterReset);
  assert.equal(refreshed.usedMinutes, 0);
  assert.equal(refreshed.lastResetKey, '2026-12-29');

  const overnight: ScheduleWindow = {
    id: 'w-night',
    name: 'Sleep Guard',
    mode: 'focus',
    daysOfWeek: [1], // Monday
    startMinute: 22 * 60,
    endMinute: 6 * 60,
    enabled: true,
  };
  const monLate = new Date(2026, 11, 28, 23, 0); // Monday 23:00
  const tueEarly = new Date(2026, 11, 29, 5, 0); // Tuesday 05:00
  assert.equal(evaluateSchedule([overnight], refreshed, monLate).restrictionsActive, true);
  assert.equal(evaluateSchedule([overnight], refreshed, tueEarly).restrictionsActive, true);
});

test('Commitment Lock enforces Ed25519 asymmetric signed single-use tokens, tampering, expiry, and replay protection', () => {
  const trusted = generateTrustedContactKeyPair();
  const attacker = generateTrustedContactKeyPair();
  assert.equal(trusted.publicKeyHex.length, 64);

  const start = new Date('2026-12-28T10:00:00Z');
  const commitment = activateCommitment({
    name: 'Exam Sprint',
    preset: 'exam',
    trustedContactId: 'contact-1',
    now: start,
  });

  assert.equal(isCommitmentLocked(commitment, start), true);

  // Forged signature from attacker keypair rejected
  const forged = issueSignedReleaseToken({
    commitmentId: commitment.id,
    releaseType: 'permanent',
    approvedBy: 'attacker',
    trustedPrivateKeyPem: attacker.privateKeyPem,
    now: start,
  });
  const badRes = verifyAndApplyReleaseToken(commitment, forged, trusted.publicKeyPem, start);
  assert.equal(badRes.ok, false);
  assert.equal(isCommitmentLocked(badRes.commitment, start), true);

  // Tampered payload rejected even with a valid original signature
  const validForTamper = issueSignedReleaseToken({
    commitmentId: commitment.id,
    releaseType: 'temporary',
    approvedBy: 'mentor@example.com',
    trustedPrivateKeyPem: trusted.privateKeyPem,
    durationMinutes: 15,
    now: start,
  });
  const tampered = {
    ...validForTamper,
    payload: { ...validForTamper.payload, releaseType: 'permanent' as const },
  };
  const tamperRes = verifyAndApplyReleaseToken(commitment, tampered, trusted.publicKeyPem, start);
  assert.equal(tamperRes.ok, false);
  assert.equal(isCommitmentLocked(tamperRes.commitment, start), true);

  // Expired token rejected
  const expired = issueSignedReleaseToken({
    commitmentId: commitment.id,
    releaseType: 'permanent',
    approvedBy: 'mentor@example.com',
    trustedPrivateKeyPem: trusted.privateKeyPem,
    ttlMinutes: 5,
    now: start,
  });
  const expCheck = verifyAndApplyReleaseToken(
    commitment,
    expired,
    trusted.publicKeyPem,
    new Date('2026-12-28T10:30:00Z')
  );
  assert.equal(expCheck.ok, false);

  // Valid temporary release token works once
  const tempToken = issueSignedReleaseToken({
    commitmentId: commitment.id,
    releaseType: 'temporary',
    approvedBy: 'mentor@example.com',
    trustedPrivateKeyPem: trusted.privateKeyPem,
    ttlMinutes: 15,
    durationMinutes: 60,
    now: start,
  });
  const tempApplied = verifyAndApplyReleaseToken(commitment, tempToken, trusted.publicKeyPem, new Date('2026-12-28T10:05:00Z'));
  assert.equal(tempApplied.ok, true);
  assert.equal(isCommitmentLocked(tempApplied.commitment, new Date('2026-12-28T10:30:00Z')), false);
  assert.equal(isCommitmentLocked(tempApplied.commitment, new Date('2026-12-28T11:30:00Z')), true);

  // Replay of same token is blocked
  const replay = verifyAndApplyReleaseToken(
    tempApplied.commitment,
    tempToken,
    trusted.publicKeyPem,
    new Date('2026-12-28T10:10:00Z')
  );
  assert.equal(replay.ok, false);
  assert.match(replay.reason, /replay/i);
});

test('offline sync conflict resolution never strips active local Commitment Lock restrictions', () => {
  const local = {
    deviceId: 'laptop-win-arm64',
    updatedAt: '2026-12-28T10:00:00Z',
    version: 2,
    payload: { enabled: true, name: 'Focus' },
  };
  const offlineRes = mergePolicyEnvelopes(local, null, true);
  assert.equal(offlineRes.keptLocalRestrictions, true);

  const disablingRemote = {
    deviceId: 'phone-android',
    updatedAt: '2026-12-28T12:00:00Z',
    version: 3,
    payload: { enabled: false, name: 'Focus' },
  };
  const guarded = mergePolicyEnvelopes(local, disablingRemote, true);
  assert.equal(guarded.keptLocalRestrictions, true);
  assert.equal(guarded.merged.payload.enabled, true);
});
