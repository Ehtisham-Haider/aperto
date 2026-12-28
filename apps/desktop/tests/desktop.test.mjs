import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

test('desktop app.js has valid JavaScript syntax', () => {
  assert.doesNotThrow(() => new vm.Script(appJs, { filename: 'app.js' }));
});

test('desktop views escape user-supplied fields against XSS', () => {
  assert.match(appJs, /escapeHtml\(g\.horizon\)/);
  assert.match(appJs, /escapeHtml\(g\.title\)/);
  assert.match(appJs, /escapeHtml\(m\.title\)/);
  assert.match(appJs, /allowedChannels \?\? \[\]\)\.map\(escapeHtml\)/);
  assert.match(appJs, /data-remove-site="\$\{escapeHtml\(d\)\}"/);
  assert.match(appJs, /<span>\$\{escapeHtml\(d\)\}<\/span>/);
  assert.match(appJs, /<span>\$\{escapeHtml\(r\.name\)\}<\/span>/);
  assert.match(appJs, /escapeHtml\(r\.identifiers\.join\(', '\)\)/);
  assert.match(appJs, /escapeHtml\(r\.category\)/);
  assert.match(appJs, /escapeHtml\(r\.decision\)/);
  assert.match(appJs, /escapeHtml\(linkedGoal\)/);
  assert.match(appJs, /escapeHtml\(state\.commitment\.name\)/);
  assert.match(appJs, /escapeHtml\(state\.commitment\.trustedContact/);
  assert.match(appJs, /escapeHtml\(state\.commitment\.id\)/);
});

test('desktop syncs daemon Instagram field, commitment state, and handles 403 errors honestly', () => {
  assert.match(appJs, /hideSuggestedPosts/);
  assert.match(appJs, /saveLocalOnly\(\)/);
  assert.match(appJs, /hydrateStateFromDaemon/);
  assert.match(appJs, /\/commitment\/activate/);
  assert.match(appJs, /daemonStatus\.lastSyncError/);
  assert.doesNotMatch(appJs, /commitment:\s*null,/);
  assert.doesNotMatch(appJs, /state\.commitment\.active\s*=\s*true/);
});

test('desktop supports structured appRules, goal/milestone CRUD, and task deletion/linking', () => {
  const storage = new Map();
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    structuredClone,
    setTimeout,
    clearTimeout,
    AbortController,
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
    },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ click() {} }),
    },
    fetch: async () => ({ ok: false, status: 0, json: async () => ({}) }),
  };
  vm.createContext(sandbox);
  vm.runInContext(appJs, sandbox, { filename: 'app.js' });

  // Legacy blockedApps parsing
  const parsed = vm.runInContext(
    `parseLegacyBlockedApps(['discord.exe, discord (Discord)', 'obs64.exe'])`,
    sandbox
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'Discord');
  assert.deepEqual(Array.from(parsed[0].identifiers), ['discord.exe', 'discord']);
  assert.equal(parsed[0].decision, 'block');
  assert.equal(parsed[1].name, 'obs64.exe');

  // Invalid app rule rejected
  const invalid = vm.runInContext(`normalizeAppRule({ name: 'Empty', identifiers: [] })`, sandbox);
  assert.equal(invalid, null);

  // Hydrate and round-trip via buildDaemonPayload
  vm.runInContext(
    `hydrateStateFromDaemon({
      goals: [{ id: 'g-1', title: 'Ship Aperto', horizon: '2027 Resolution', category: 'career', milestones: [{ id: 'm-1', title: 'Finish desktop CRUD', completed: true }] }],
      tasks: [{ id: 't-1', goalId: 'g-1', title: 'Verify sync', cadence: 'daily', completed: false }],
      appRules: [{ id: 'app-discord', name: 'Discord', identifiers: ['discord.exe'], category: 'social', decision: 'block' }],
      blockedDomains: ['reddit.com'],
      youtube: { blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true, allowProgramming: true, blockGaming: true, allowedChannels: ['3Blue1Brown'] },
      instagram: { blockReels: true, blockExplore: true, hideSuggestedPosts: true },
      scheduleWindows: [{ id: 'w1', name: 'Focus', mode: 'exam', daysOfWeek: [1,2,3], startMinute: 480, endMinute: 720, allDay: false, enabled: true }],
      allowance: { dailyLimitMinutes: 60, usedMinutes: 15, resetHour: 4, resetMinute: 0, lastResetKey: '2026-12-29' }
    }, false)`,
    sandbox
  );
  const payload = vm.runInContext(`buildDaemonPayload()`, sandbox);
  assert.equal(payload.goals.length, 1);
  assert.equal(payload.goals[0].milestones[0].completed, true);
  assert.equal(payload.tasks[0].goalId, 'g-1');
  assert.equal(payload.appRules.length, 1);
  assert.equal(payload.appRules[0].id, 'app-discord');
  assert.equal(payload.appRules[0].decision, 'block');
  assert.equal(payload.instagram.hideSuggestedPosts, true);

  // Rendered HTML includes CRUD controls
  const goalsHtml = vm.runInContext(`renderGoals()`, sandbox);
  assert.match(goalsHtml, /data-delete-goal="g-1"/);
  assert.match(goalsHtml, /data-delete-milestone="g-1:m-1"/);
  assert.match(goalsHtml, /data-add-milestone-form="g-1"/);

  const tasksHtml = vm.runInContext(`renderTasks()`, sandbox);
  assert.match(tasksHtml, /data-delete-task="t-1"/);
  assert.match(tasksHtml, /Ship Aperto/);
  assert.match(tasksHtml, /<select name="goalId">/);

  const websitesHtml = vm.runInContext(`renderWebsites()`, sandbox);
  assert.match(websitesHtml, /data-toggle-app-rule="app-discord"/);
  assert.match(websitesHtml, /data-remove-app-rule="app-discord"/);
  assert.match(websitesHtml, /id="addAppRuleForm"/);
});
