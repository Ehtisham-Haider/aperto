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
  assert.match(appJs, /data-value="\$\{escapeHtml\(item\)\}"/);
  assert.match(appJs, /<span>\$\{escapeHtml\(item\)\}<\/span>/);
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

test('desktop manages YouTube/Instagram allowlist and blocklist entries safely and syncs them', () => {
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

  vm.runInContext(
    `hydrateStateFromDaemon({
      youtube: {
        blockShorts: true,
        hideHomeFeed: true,
        hideRecommendations: true,
        disableAutoplay: true,
        allowProgramming: true,
        blockGaming: true,
        allowedChannels: ['3Blue1Brown'],
        blockedChannels: ['DramaHub'],
        allowedKeywords: ['rust'],
        blockedKeywords: ['prank']
      },
      instagram: {
        blockReels: true,
        blockExplore: true,
        hideSuggestedPosts: true,
        allowedAccounts: ['nasa'],
        blockedAccounts: ['memes']
      }
    }, false)`,
    sandbox
  );

  // Normalization, deduplication, addition, and removal
  assert.equal(vm.runInContext(`addSocialListItem('youtube', 'allowedChannels', '3blue1brown')`, sandbox), false);
  assert.equal(vm.runInContext(`addSocialListItem('youtube', 'allowedChannels', 'Computerphile')`, sandbox), true);
  assert.equal(vm.runInContext(`addSocialListItem('youtube', 'blockedChannels', '<img src=x>')`, sandbox), true);
  assert.equal(vm.runInContext(`addSocialListItem('youtube', 'allowedKeywords', 'TypeScript')`, sandbox), true);
  assert.equal(vm.runInContext(`addSocialListItem('youtube', 'blockedKeywords', 'Reaction')`, sandbox), true);
  assert.equal(vm.runInContext(`addSocialListItem('instagram', 'allowedAccounts', '@ESA')`, sandbox), true);
  assert.equal(vm.runInContext(`addSocialListItem('instagram', 'allowedAccounts', 'esa')`, sandbox), false);
  assert.equal(vm.runInContext(`addSocialListItem('instagram', 'blockedAccounts', '@ClickBait')`, sandbox), true);
  assert.equal(vm.runInContext(`removeSocialListItem('youtube', 'blockedChannels', 'DramaHub')`, sandbox), true);

  const payload = vm.runInContext(`buildDaemonPayload()`, sandbox);
  assert.deepEqual(Array.from(payload.youtube.allowedChannels), ['3Blue1Brown', 'Computerphile']);
  assert.deepEqual(Array.from(payload.youtube.blockedChannels), ['<img src=x>']);
  assert.deepEqual(Array.from(payload.youtube.allowedKeywords), ['rust', 'typescript']);
  assert.deepEqual(Array.from(payload.youtube.blockedKeywords), ['prank', 'reaction']);
  assert.deepEqual(Array.from(payload.instagram.allowedAccounts), ['nasa', 'esa']);
  assert.deepEqual(Array.from(payload.instagram.blockedAccounts), ['memes', 'clickbait']);

  const socialHtml = vm.runInContext(`renderSocial()`, sandbox);
  assert.match(socialHtml, /data-social-add-form="youtube:allowedChannels"/);
  assert.match(socialHtml, /data-social-add-form="youtube:blockedChannels"/);
  assert.match(socialHtml, /data-social-add-form="youtube:allowedKeywords"/);
  assert.match(socialHtml, /data-social-add-form="youtube:blockedKeywords"/);
  assert.match(socialHtml, /data-social-add-form="instagram:allowedAccounts"/);
  assert.match(socialHtml, /data-social-add-form="instagram:blockedAccounts"/);
  assert.match(socialHtml, /&lt;img src=x&gt;/);
  assert.doesNotMatch(socialHtml, /<img src=x>/);
});

test('desktop manages scheduleWindows CRUD, formats days/times safely, and syncs them with resetTime', () => {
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

  // Pure formatting/parsing helpers
  assert.equal(vm.runInContext(`formatMinutesHHMM(480)`, sandbox), '08:00');
  assert.equal(vm.runInContext(`formatMinutesHHMM(1439)`, sandbox), '23:59');
  assert.equal(vm.runInContext(`parseHHMMToMinutes('14:30', 0)`, sandbox), 870);
  assert.equal(vm.runInContext(`parseHHMMToMinutes('bad', 60)`, sandbox), 60);
  assert.equal(vm.runInContext(`formatScheduleDays([1,2,3,4,5])`, sandbox), 'Mon–Fri');
  assert.equal(vm.runInContext(`formatScheduleDays([0,6])`, sandbox), 'Weekends');
  assert.equal(vm.runInContext(`formatScheduleDays([0,1,2,3,4,5,6])`, sandbox), 'Every day');

  // Hydrate from daemon
  vm.runInContext(
    `hydrateStateFromDaemon({
      scheduleWindows: [
        {
          id: 'w-morning',
          name: 'Morning Deep Work',
          mode: 'exam',
          daysOfWeek: [1, 2, 3, 4, 5],
          startMinute: 480,
          endMinute: 660,
          allDay: false,
          enabled: true
        }
      ],
      allowance: { dailyLimitMinutes: 90, usedMinutes: 15, resetHour: 5, resetMinute: 30 }
    }, false)`,
    sandbox
  );
  assert.equal(vm.runInContext(`state.scheduleMode`, sandbox), 'exam');
  assert.equal(vm.runInContext(`state.allowance.resetTime`, sandbox), '05:30');

  // Add, toggle, update mode, remove
  assert.equal(vm.runInContext(`addScheduleWindow({ name: '   ' })`, sandbox), null);
  const added = vm.runInContext(
    `addScheduleWindow({
      id: 'w-xss',
      name: '<script>alert(1)</script>',
      mode: 'focus',
      daysOfWeek: [0, 6],
      startMinute: 600,
      endMinute: 900,
      allDay: false,
      enabled: true
    })`,
    sandbox
  );
  assert.equal(added.id, 'w-xss');
  assert.equal(vm.runInContext(`toggleScheduleWindow('w-xss')`, sandbox), true);
  assert.equal(vm.runInContext(`state.scheduleWindows.find(w => w.id === 'w-xss').enabled`, sandbox), false);
  assert.equal(vm.runInContext(`updateScheduleWindowMode('w-morning', 'work')`, sandbox), true);
  assert.equal(vm.runInContext(`state.scheduleMode`, sandbox), 'work');

  vm.runInContext(`state.allowance.resetTime = '06:45'`, sandbox);
  const payload = vm.runInContext(`buildDaemonPayload()`, sandbox);
  assert.equal(payload.scheduleWindows.length, 2);
  assert.equal(payload.scheduleWindows[0].mode, 'work');
  assert.equal(payload.scheduleWindows[1].enabled, false);
  assert.equal(payload.allowance.resetHour, 6);
  assert.equal(payload.allowance.resetMinute, 45);

  // XSS escaping in rendered schedule view
  const html = vm.runInContext(`renderSchedule()`, sandbox);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /id="addScheduleWindowForm"/);
  assert.match(html, /id="resetTimeInput"/);

  assert.equal(vm.runInContext(`removeScheduleWindow('w-xss')`, sandbox), true);
  assert.equal(vm.runInContext(`removeScheduleWindow('missing')`, sandbox), false);
  assert.equal(vm.runInContext(`state.scheduleWindows.length`, sandbox), 1);
});

function createDesktopSandbox() {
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
  return sandbox;
}

test('desktop supports inline schedule window editing with XSS escaping', () => {
  const sandbox = createDesktopSandbox();
  vm.runInContext(
    `state.scheduleWindows = [{
      id: 'w-edit',
      name: 'Morning Study',
      mode: 'study',
      daysOfWeek: [1, 2, 3, 4, 5],
      startMinute: 480,
      endMinute: 660,
      allDay: false,
      enabled: true
    }]; state.scheduleMode = 'study';`,
    sandbox
  );

  // Reject empty name
  assert.equal(vm.runInContext(`updateScheduleWindow('w-edit', { name: '   ' })`, sandbox), null);
  assert.equal(vm.runInContext(`updateScheduleWindow('missing', { name: 'Valid' })`, sandbox), null);

  // Update name, mode, days, times, allDay
  const updated = vm.runInContext(
    `updateScheduleWindow('w-edit', {
      name: '<img src=x> Focus',
      mode: 'exam',
      daysOfWeek: [0, 6],
      startMinute: 540,
      endMinute: 900,
      allDay: false
    })`,
    sandbox
  );
  assert.equal(updated.name, '<img src=x> Focus');
  assert.equal(updated.mode, 'exam');
  assert.deepEqual(Array.from(updated.daysOfWeek), [0, 6]);
  assert.equal(updated.startMinute, 540);
  assert.equal(updated.endMinute, 900);
  assert.equal(vm.runInContext(`state.scheduleMode`, sandbox), 'exam');

  // Inline edit form renders safely when editingScheduleWindowId matches
  vm.runInContext(`editingScheduleWindowId = 'w-edit'`, sandbox);
  const html = vm.runInContext(`renderSchedule()`, sandbox);
  assert.match(html, /data-edit-window="w-edit"/);
  assert.match(html, /data-edit-window-form="w-edit"/);
  assert.match(html, /data-cancel-edit-window/);
  assert.match(html, /value="&lt;img src=x&gt; Focus"/);
  assert.doesNotMatch(html, /<img src=x>/);
});

test('desktop validates imported policy JSON schemas and translates daemon exports offline', () => {
  const sandbox = createDesktopSandbox();

  // Reject malformed roots and unrecognized objects
  assert.equal(vm.runInContext(`validateImportedConfig(null).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig([]).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ foo: 'bar' }).ok`, sandbox), false);

  // Reject invalid field types and bounds
  assert.equal(vm.runInContext(`validateImportedConfig({ goals: 'nope' }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ goals: [{ title: '' }] }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ goals: [{ title: 'Ok', milestones: [{}] }] }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ tasks: [{ title: 123 }] }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ blockedDomains: ['ok.com', 42] }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ appRules: [{ name: 'Bad', identifiers: [] }] }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ scheduleWindows: [{ name: '  ' }] }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ scheduleMode: 'invalid_mode' }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ youtube: { blockShorts: 'yes' } }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ instagram: { allowedAccounts: 'nasa' } }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ allowance: { dailyLimitMinutes: 2000 } }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ allowance: { resetHour: 24 } }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ allowance: { resetTime: 'bad' } }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ streakDays: -1 }).ok`, sandbox), false);
  assert.equal(vm.runInContext(`validateImportedConfig({ commitment: 'bad' }).ok`, sandbox), false);

  // Accept daemon-format export and translate cleanly offline
  const imported = vm.runInContext(
    `applyImportedConfigOffline({
      goals: [{ id: 'g1', title: 'Read 24 books', horizon: '2027 Resolution', milestones: [{ id: 'm1', title: 'Book 1', completed: true }] }],
      tasks: [{ id: 't1', goalId: 'g1', title: 'Read 30m', cadence: 'daily', completed: true }],
      blockedDomains: ['TikTok.com'],
      appRules: [{ id: 'app-1', name: 'Steam', identifiers: ['steam.exe'], category: 'game', decision: 'block' }],
      youtube: { blockShorts: true, allowedChannels: ['3Blue1Brown'] },
      instagram: { blockReels: true, hideSuggestedPosts: true, allowedAccounts: ['@NASA'] },
      scheduleWindows: [{ id: 'w1', name: 'Focus', mode: 'work', daysOfWeek: [1,2,3,4,5], startMinute: 540, endMinute: 1020, allDay: false, enabled: true }],
      allowance: { dailyLimitMinutes: 45, usedMinutes: 10, resetHour: 5, resetMinute: 15 }
    })`,
    sandbox
  );
  assert.equal(imported.ok, true);
  assert.equal(imported.state.goals[0].milestones[0].done, true);
  assert.equal(imported.state.tasks[0].done, true);
  assert.deepEqual(Array.from(imported.state.blockedWebsites), ['tiktok.com']);
  assert.equal(imported.state.instagram.hideSuggested, true);
  assert.deepEqual(Array.from(imported.state.instagram.allowedAccounts), ['nasa']);
  assert.equal(imported.state.allowance.limitMinutes, 45);
  assert.equal(imported.state.allowance.usedMinutes, 10);
  assert.equal(imported.state.allowance.resetTime, '05:15');
  assert.equal(imported.state.scheduleMode, 'work');

  // Refuse offline overwrite while Commitment Lock is active
  vm.runInContext(`state.commitment.active = true`, sandbox);
  const blocked = vm.runInContext(`applyImportedConfigOffline({ blockedDomains: [] })`, sandbox);
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /Commitment Lock/);

  // Escape backupNotice in Privacy view
  vm.runInContext(`backupNotice = { text: '<b>Error</b>', isError: true }`, sandbox);
  const privacyHtml = vm.runInContext(`renderPrivacy()`, sandbox);
  assert.match(privacyHtml, /&lt;b&gt;Error&lt;\/b&gt;/);
  assert.doesNotMatch(privacyHtml, /<b>Error<\/b>/);
});

test('desktop supports inline app-rule editing with validation, daemon sync, and XSS escaping', () => {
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

  vm.runInContext(
    `state.appRules = [{ id: 'app-1', name: 'Discord', identifiers: ['discord.exe'], category: 'social', decision: 'block' }];`,
    sandbox
  );

  // Valid update succeeds and preserves id + syncs legacy blockedApps
  const ok = vm.runInContext(
    `updateAppRule('app-1', { name: 'Discord <script>', identifiers: ['discord.exe', 'discordptb.exe'], category: 'social', decision: 'block' })`,
    sandbox
  );
  assert.equal(ok, true);
  const rule = vm.runInContext(`state.appRules[0]`, sandbox);
  assert.equal(rule.id, 'app-1');
  assert.equal(rule.name, 'Discord <script>');
  assert.deepEqual(Array.from(rule.identifiers), ['discord.exe', 'discordptb.exe']);

  const legacy = vm.runInContext(`state.blockedApps`, sandbox);
  assert.deepEqual(Array.from(legacy), ['discord.exe, discordptb.exe (Discord <script>)']);

  // Daemon payload carries updated appRule
  const payload = vm.runInContext(`buildDaemonPayload()`, sandbox);
  assert.equal(payload.appRules[0].name, 'Discord <script>');
  assert.deepEqual(Array.from(payload.appRules[0].identifiers), ['discord.exe', 'discordptb.exe']);

  // Invalid edits rejected
  assert.equal(vm.runInContext(`updateAppRule('missing', { name: 'X', identifiers: ['x.exe'] })`, sandbox), false);
  assert.equal(vm.runInContext(`updateAppRule('app-1', { name: '   ', identifiers: ['x.exe'] })`, sandbox), false);
  assert.equal(vm.runInContext(`updateAppRule('app-1', { name: 'Valid', identifiers: [] })`, sandbox), false);

  // Inline edit form renders with XSS escaping
  vm.runInContext(`editingAppRuleId = 'app-1'`, sandbox);
  const html = vm.runInContext(`renderWebsites()`, sandbox);
  assert.match(html, /data-edit-app-rule-form="app-1"/);
  assert.match(html, /value="Discord &lt;script&gt;"/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /value="discord\.exe, discordptb\.exe"/);
  assert.match(html, /data-cancel-edit-app-rule/);
});

test('desktop renders analytics trend chart, proportional breakdowns, XSS escaping, and safe CSV export', async () => {
  const storage = new Map();
  let fetchCalls = 0;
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
    fetch: async () => {
      fetchCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          totalBlocked: 19,
          blockedToday: 5,
          dailyCounts: {
            '2026-12-23': 2,
            '2026-12-26': 7,
            '2026-12-29': 5,
          },
          blockedByPlatform: {
            youtube: 10,
            instagram: 6,
            'evil<script>': 3,
          },
          blockedByDomain: {
            'reddit.com': 8,
            'x.com': 4,
            '=HYPERLINK("http://bad")': 1,
          },
        }),
      };
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(appJs, sandbox, { filename: 'app.js' });

  // 7-day and 14-day series generation with zero-day gap filling and clamping
  const trend7 = vm.runInContext(
    `buildDailyAnalyticsSeries({ '2026-12-23': 2, '2026-12-26': 7, '2026-12-29': 5, '2026-12-25': -3, '2026-12-24': 'bad' }, 7, new Date('2026-12-29T12:00:00Z'))`,
    sandbox
  );
  assert.equal(trend7.days, 7);
  assert.equal(trend7.series.length, 7);
  assert.equal(trend7.series[0].dateKey, '2026-12-23');
  assert.equal(trend7.series[6].dateKey, '2026-12-29');
  assert.equal(trend7.total, 14);
  assert.equal(trend7.peak.dateKey, '2026-12-26');
  assert.equal(trend7.peak.count, 7);
  assert.equal(trend7.average, 2);

  const trend14 = vm.runInContext(
    `buildDailyAnalyticsSeries({ '2026-12-16': 4 }, 14, new Date('2026-12-29T12:00:00Z'))`,
    sandbox
  );
  assert.equal(trend14.days, 14);
  assert.equal(trend14.series.length, 14);
  assert.equal(trend14.series[0].dateKey, '2026-12-16');
  assert.equal(trend14.total, 4);

  // Sorted breakdown with percentages and filtering
  const breakdown = vm.runInContext(
    `buildSortedBreakdown({ alpha: 2, beta: 8, gamma: 0, delta: -1 }, 2)`,
    sandbox
  );
  assert.equal(breakdown.length, 2);
  assert.equal(breakdown[0].key, 'beta');
  assert.equal(breakdown[0].sharePct, 80);
  assert.equal(breakdown[0].barPct, 100);
  assert.equal(breakdown[1].key, 'alpha');
  assert.equal(breakdown[1].sharePct, 20);
  assert.equal(breakdown[1].barPct, 25);

  // CSV formula-injection neutralization and structured sections
  const csv = vm.runInContext(
    `buildAnalyticsCsv({
      totalBlocked: 13,
      blockedToday: 5,
      dailyCounts: { '2026-12-29': 5, '2026-12-26': 7 },
      blockedByPlatform: { youtube: 10 },
      blockedByDomain: { '=SUM(A1:A2)': 1, 'reddit.com': 8 }
    })`,
    sandbox
  );
  assert.match(csv, /^section,key,count\n/);
  assert.match(csv, /summary,totalBlocked,13/);
  assert.match(csv, /daily,2026-12-26,7\ndaily,2026-12-29,5/);
  assert.match(csv, /platform,youtube,10/);
  assert.match(csv, /domain,'=SUM\(A1:A2\),1/);

  // Refresh while offline reports honest error
  vm.runInContext(`daemonStatus.connected = false`, sandbox);
  const offlineOk = await vm.runInContext(`refreshAnalytics()`, sandbox);
  assert.equal(offlineOk, false);
  assert.match(vm.runInContext(`analyticsNotice.text`, sandbox), /offline/i);

  // Refresh while connected populates analytics and renders dashboard safely
  vm.runInContext(`daemonStatus.connected = true`, sandbox);
  const onlineOk = await vm.runInContext(`refreshAnalytics()`, sandbox);
  assert.equal(onlineOk, true);
  assert.ok(fetchCalls >= 1);

  const html = vm.runInContext(`renderDashboard()`, sandbox);
  assert.match(html, /data-analytics-range="7"/);
  assert.match(html, /data-analytics-range="14"/);
  assert.match(html, /id="refreshAnalyticsBtn"/);
  assert.match(html, /id="exportAnalyticsCsvBtn"/);
  assert.match(html, /analytics-chart/);
  assert.match(html, /evil&lt;script&gt;/);
  assert.doesNotMatch(html, /evil<script>/);

  // Honest empty state when zero blocks recorded
  vm.runInContext(
    `daemonStatus.analytics = { ok: true, totalBlocked: 0, blockedToday: 0, dailyCounts: {}, blockedByPlatform: {}, blockedByDomain: {} }`,
    sandbox
  );
  const emptyHtml = vm.runInContext(`renderAnalyticsCard()`, sandbox);
  assert.match(emptyHtml, /No distraction blocks recorded yet/);
});

test('desktop builds weekly/monthly goal progress review Markdown and renders export controls safely', () => {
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

  // Empty state review
  const emptyReview = vm.runInContext(`buildGoalProgressReview(7, '2026-12-29T12:00:00.000Z')`, sandbox);
  assert.equal(emptyReview.periodDays, 7);
  assert.equal(emptyReview.periodLabel, 'Weekly');
  assert.equal(emptyReview.totalGoals, 0);
  assert.equal(emptyReview.milestonePct, 0);
  const emptyMd = vm.runInContext(`formatGoalReviewMarkdown(buildGoalProgressReview(7, '2026-12-29T12:00:00.000Z'))`, sandbox);
  assert.match(emptyMd, /# Aperto Weekly Focus & Goal Review \(2026-12-29\)/);
  assert.match(emptyMd, /_No goals configured yet\._/);

  // Populated state with analytics
  vm.runInContext(
    `hydrateStateFromDaemon({
      goals: [
        { id: 'g1', title: 'Ship Aperto', horizon: '2027 Resolution', milestones: [{ id: 'm1', title: 'Review export', completed: true }, { id: 'm2', title: 'Device tests', completed: false }] }
      ],
      tasks: [
        { id: 't1', goalId: 'g1', title: 'Write tests', cadence: 'daily', completed: true },
        { id: 't2', goalId: 'g1', title: 'Audit lock', cadence: 'weekly', completed: false }
      ],
      allowance: { dailyLimitMinutes: 60, usedMinutes: 20, resetHour: 4, resetMinute: 0 }
    }, false);
    state.streakDays = 5;
    daemonStatus.analytics = {
      ok: true,
      totalBlocked: 42,
      blockedToday: 6,
      dailyCounts: { '2026-12-29': 6, '2026-12-20': 10 },
      blockedByPlatform: { youtube: 20, instagram: 12 },
      blockedByDomain: { 'reddit.com': 15 }
    };`,
    sandbox
  );

  const monthly = vm.runInContext(`buildGoalProgressReview(30, '2026-12-29T12:00:00.000Z')`, sandbox);
  assert.equal(monthly.periodLabel, 'Monthly');
  assert.equal(monthly.completedMilestones, 1);
  assert.equal(monthly.totalMilestones, 2);
  assert.equal(monthly.milestonePct, 50);
  assert.equal(monthly.completedTasks, 1);
  assert.equal(monthly.totalTasks, 2);
  assert.equal(monthly.analytics.periodBlocked, 16);
  assert.equal(monthly.analytics.peakDay.dateKey, '2026-12-20');

  const monthlyMd = vm.runInContext(`formatGoalReviewMarkdown(buildGoalProgressReview(30, '2026-12-29T12:00:00.000Z'))`, sandbox);
  assert.match(monthlyMd, /# Aperto Monthly Focus & Goal Review \(2026-12-29\)/);
  assert.match(monthlyMd, /Ship Aperto/);
  assert.match(monthlyMd, /1\/2 milestones \(50%\)/);
  assert.match(monthlyMd, /Distractions Blocked \(30d\):\*\* 16/);
  assert.match(monthlyMd, /reddit\.com \(15\)/);

  // Goals view renders export buttons and escapes goalsNotice
  vm.runInContext(`goalsNotice = { text: 'Exported <script>alert(1)</script>', isError: false }`, sandbox);
  const goalsHtml = vm.runInContext(`renderGoals()`, sandbox);
  assert.match(goalsHtml, /data-export-review="7"/);
  assert.match(goalsHtml, /data-export-review="30"/);
  assert.match(goalsHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(goalsHtml, /<script>alert\(1\)<\/script>/);
});

test('desktop filters, sorts, tracks history, and XSS-escapes local media scan results', () => {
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

  vm.runInContext(
    `recordMediaScan({
      scannedPath: 'C:\\\\Videos\\\\<img src=x onerror=alert(1)>',
      filesChecked: 10,
      matchCount: 3,
      totalSizeBytes: 15728640,
      truncated: false,
      matches: [
        { fileName: 'alpha.mp4', extension: 'mp4', sizeBytes: 2097152 },
        { fileName: 'zeta.mkv', extension: 'mkv', sizeBytes: 10485760 },
        { fileName: 'tutorial<script>.mp4', extension: 'mp4', sizeBytes: 3145728 }
      ]
    })`,
    sandbox
  );

  // Filter by extension
  const mp4Only = vm.runInContext(`filterMediaScanFiles(daemonStatus.mediaScan.files, { extension: 'mp4' })`, sandbox);
  assert.equal(mp4Only.length, 2);
  assert.equal(mp4Only[0].fileName, 'tutorial<script>.mp4'); // largest first

  // Filter by query + sort by name ascending
  const searched = vm.runInContext(
    `filterMediaScanFiles(daemonStatus.mediaScan.files, { query: 'ALP', sortBy: 'name_asc' })`,
    sandbox
  );
  assert.equal(searched.length, 1);
  assert.equal(searched[0].fileName, 'alpha.mp4');

  // Record 5 more distinct paths to verify history cap of 5 and deduplication
  for (let i = 1; i <= 5; i++) {
    vm.runInContext(
      `recordMediaScan({ scannedPath: 'C:\\\\Folder${i}', filesChecked: ${i}, matchCount: 0, totalSizeBytes: 0, matches: [] })`,
      sandbox
    );
  }
  assert.equal(vm.runInContext(`mediaScanHistory.length`, sandbox), 5);

  // Re-record first malicious scan to verify rendered XSS escaping & controls
  vm.runInContext(
    `recordMediaScan({
      scannedPath: 'C:\\\\Videos\\\\<img src=x>',
      filesChecked: 3,
      matchCount: 2,
      totalSizeBytes: 5242880,
      matches: [
        { fileName: 'evil<script>.mp4', extension: 'mp4', sizeBytes: 3145728 },
        { fileName: 'clip.mkv', extension: 'mkv', sizeBytes: 2097152 }
      ]
    })`,
    sandbox
  );
  const mediaHtml = vm.runInContext(`renderMediaScanCard()`, sandbox);
  assert.match(mediaHtml, /data-media-ext="all"/);
  assert.match(mediaHtml, /data-media-ext="mp4"/);
  assert.match(mediaHtml, /data-media-ext="mkv"/);
  assert.match(mediaHtml, /id="mediaFilterQueryInput"/);
  assert.match(mediaHtml, /id="mediaSortSelect"/);
  assert.match(mediaHtml, /id="clearMediaHistoryBtn"/);
  assert.match(mediaHtml, /evil&lt;script&gt;\.mp4/);
  assert.doesNotMatch(mediaHtml, /evil<script>\.mp4/);
  assert.match(mediaHtml, /&lt;img src=x&gt;/);
  assert.doesNotMatch(mediaHtml, /<img src=x>/);
});

test('desktop validates loopback daemon URLs, escapes diagnostics, and renders health panel', () => {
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
    URL,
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

  // Valid loopback URLs accepted & normalized
  assert.equal(vm.runInContext(`normalizeDaemonUrl('http://127.0.0.1:47321/api/v1/').url`, sandbox), 'http://127.0.0.1:47321');
  assert.equal(vm.runInContext(`normalizeDaemonUrl('http://localhost:48000').url`, sandbox), 'http://localhost:48000');
  assert.equal(vm.runInContext(`normalizeDaemonUrl('http://[::1]:47321').url`, sandbox), 'http://[::1]:47321');

  // Non-loopback, credentials, query, fragment, and invalid paths rejected
  assert.equal(vm.runInContext(`normalizeDaemonUrl('https://evil.example.com:47321').ok`, sandbox), false);
  assert.equal(vm.runInContext(`normalizeDaemonUrl('http://user:pass@127.0.0.1:47321').ok`, sandbox), false);
  assert.equal(vm.runInContext(`normalizeDaemonUrl('http://127.0.0.1:47321?foo=bar').ok`, sandbox), false);
  assert.equal(vm.runInContext(`normalizeDaemonUrl('http://127.0.0.1:47321/admin').ok`, sandbox), false);
  assert.equal(vm.runInContext(`normalizeDaemonUrl('ftp://127.0.0.1:47321').ok`, sandbox), false);
  assert.equal(vm.runInContext(`normalizeDaemonUrl('').ok`, sandbox), false);

  // Rendered privacy view includes controls and escapes diagnostic strings
  vm.runInContext(`
    daemonStatus = {
      ...daemonStatus,
      connected: true,
      service: 'aperto-daemon',
      version: '0.9.0',
      os: 'windows',
      arch: 'aarch64',
      enforcementEnabled: true,
      commitmentLocked: false,
      autoEnforceIntervalSecs: 30,
      lastHealthLatencyMs: 12,
      lastCheckedAt: '2027-01-01T10:00:00.000Z',
      hostsFilePath: 'C:\\\\Windows\\\\<hosts>',
      configPath: 'C:\\\\Users\\\\<script>\\\\config.json',
    };
    healthNotice = { isError: false, text: 'Healthy <ok>' };
  `, sandbox);
  const html = vm.runInContext(`renderPrivacy()`, sandbox);
  assert.match(html, /id="daemonUrlInput"/);
  assert.match(html, /id="saveDaemonUrlBtn"/);
  assert.match(html, /id="checkDaemonHealthBtn"/);
  assert.match(html, /id="resetDaemonUrlBtn"/);
  assert.match(html, /Daemon Connection &amp; Health Diagnostics/);
  assert.match(html, /12 ms/);
  assert.match(html, /30s/);
  assert.match(html, /Enabled/);
  assert.match(html, /Unlocked/);
  assert.match(html, /&lt;hosts&gt;/);
  assert.doesNotMatch(html, /<hosts>/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Healthy &lt;ok&gt;/);
});
