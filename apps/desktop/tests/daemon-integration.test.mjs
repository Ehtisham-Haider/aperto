import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function createMockDaemonServer(initialConfig) {
  let config = structuredClone(initialConfig);
  let locked = Boolean(config.commitment?.active);
  const requests = [];

  const readJson = (req) =>
    new Promise((resolve, reject) => {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        if (!body.trim()) return resolve({});
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(err);
        }
      });
      req.on('error', reject);
    });

  const sendJson = (res, status, payload) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    requests.push({ method: req.method, path: url.pathname });

    if (req.method === 'GET' && url.pathname === '/api/v1/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'aperto-daemon',
        version: '0.9.0',
        os: process.platform,
        arch: process.arch,
        enforcementEnabled: config.enabled,
        commitmentLocked: locked,
        autoEnforceIntervalSecs: 30,
        hostsFilePath: '/etc/hosts',
        configPath: '/etc/aperto/config.json',
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/config') {
      return sendJson(res, 200, config);
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/analytics') {
      return sendJson(res, 200, {
        ok: true,
        blockedToday: 4,
        totalBlocked: config.analytics?.totalBlocked ?? 0,
        blockedByPlatform: config.analytics?.blockedByPlatform ?? {},
        blockedByDomain: config.analytics?.blockedByDomain ?? {},
        dailyCounts: config.analytics?.dailyCounts ?? {},
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/allowance/consume') {
      const body = await readJson(req);
      const minutes = Number(body.minutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
        return sendJson(res, 400, { ok: false, error: 'minutes must be between 1 and 1440' });
      }
      config.allowance = config.allowance ?? { dailyLimitMinutes: 120, usedMinutes: 0, resetHour: 4, resetMinute: 0 };
      config.allowance.usedMinutes = (Number(config.allowance.usedMinutes) || 0) + minutes;
      const limit = Number(config.allowance.dailyLimitMinutes) || 0;
      const remaining = Math.max(0, limit - config.allowance.usedMinutes);
      return sendJson(res, 200, {
        ok: true,
        usedMinutes: config.allowance.usedMinutes,
        remainingMinutes: remaining,
        allowanceRemainingMinutes: remaining,
        dailyLimitMinutes: limit,
      });
    }

    if (req.method === 'PUT' && url.pathname === '/api/v1/config') {
      let body;
      try {
        body = await readJson(req);
      } catch {
        return sendJson(res, 400, { ok: false, error: 'Invalid config JSON' });
      }
      if (locked) {
        if (config.youtube?.blockShorts && body.youtube?.blockShorts === false) {
          return sendJson(res, 403, {
            ok: false,
            error: 'Cannot disable YouTube Shorts blocking while Commitment Lock is active.',
          });
        }
        const prevDomains = new Set((config.blockedDomains ?? []).map((d) => d.toLowerCase()));
        const nextDomains = new Set((body.blockedDomains ?? []).map((d) => d.toLowerCase()));
        for (const d of prevDomains) {
          if (!nextDomains.has(d)) {
            return sendJson(res, 403, {
              ok: false,
              error: `Cannot remove blocked domain "${d}" while Commitment Lock is active.`,
            });
          }
        }
      }
      const next = structuredClone(body);
      if (locked) {
        next.commitment = structuredClone(config.commitment);
      }
      config = next;
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/commitment/activate') {
      const body = await readJson(req);
      if (locked) {
        return sendJson(res, 403, {
          ok: false,
          error: 'An active Commitment Lock already exists.',
        });
      }
      const commitment = {
        id: 'cmt-loopback-1',
        name: body.name || 'Focus Lock',
        preset: body.preset || '1_week',
        endsAt: '2027-01-05T00:00:00Z',
        trustedContactEmail: body.trustedContactEmail ?? '',
        trustedPublicKeyHex: body.trustedPublicKeyHex ?? '',
        active: true,
        auditLog: [
          {
            timestamp: '2026-12-29T10:00:00Z',
            action: 'activated',
            details: `Locked for ${body.preset || '1_week'}`,
          },
        ],
      };
      config.commitment = commitment;
      locked = true;
      return sendJson(res, 200, { ok: true, commitment });
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/commitment/release') {
      const token = await readJson(req);
      if (!locked || !config.commitment) {
        return sendJson(res, 404, { ok: false, error: 'No active commitment found' });
      }
      if (token.signatureHex !== 'valid-signature') {
        config.commitment.auditLog.push({
          timestamp: '2026-12-29T10:05:00Z',
          action: 'release_rejected',
          details: 'Invalid Ed25519 signature',
        });
        return sendJson(res, 403, { ok: false, error: 'Invalid Ed25519 signature' });
      }
      config.commitment.active = false;
      config.commitment.auditLog.push({
        timestamp: '2026-12-29T10:06:00Z',
        action: 'released',
        details: 'Permanent release accepted',
      });
      locked = false;
      return sendJson(res, 200, { ok: true, message: 'Commitment Lock released.' });
    }

    return sendJson(res, 404, { ok: false, error: 'Endpoint not found' });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        port: addr.port,
        requests,
        getConfig: () => config,
        isLocked: () => locked,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function createDesktopLoopbackHarness(port) {
  const storage = new Map();
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) {
      const listeners = new Map();
      elements.set(id, {
        id,
        innerHTML: '',
        textContent: '',
        value: '',
        style: {},
        files: [],
        addEventListener: (type, fn) => listeners.set(type, fn),
        dispatch: async (type, event = { preventDefault() {} }) => {
          const fn = listeners.get(type);
          return fn ? fn(event) : undefined;
        },
      });
    }
    return elements.get(id);
  };

  class MockFormData {
    constructor(target) {
      this._data = target?._fields ?? {};
    }
    get(key) {
      return this._data[key] ?? null;
    }
  }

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
    FormData: MockFormData,
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
    },
    document: {
      getElementById: (id) => getEl(id),
      querySelectorAll: () => [],
      createElement: () => ({ click() {} }),
    },
    fetch: (url, opts) =>
      fetch(String(url).replace('http://127.0.0.1:47321', `http://127.0.0.1:${port}`), opts),
  };

  vm.createContext(sandbox);
  vm.runInContext(appJs, sandbox, { filename: 'app.js' });
  return { sandbox, storage, getEl };
}

test('desktop loopback integration: /config, /commitment/activate, 403 rollback, /commitment/release, and backup import', async () => {
  const daemon = await createMockDaemonServer({
    enabled: true,
    goals: [
      {
        id: 'g-1',
        title: 'Ship Aperto',
        horizon: '2027 Resolution',
        category: 'career',
        milestones: [{ id: 'm-1', title: 'Loopback test', completed: false }],
      },
    ],
    tasks: [{ id: 't-1', goalId: 'g-1', title: 'Verify rollback', cadence: 'daily', completed: false }],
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
      allowedChannels: ['3Blue1Brown'],
      blockedChannels: [],
      allowedKeywords: ['rust'],
      blockedKeywords: ['prank'],
    },
    instagram: {
      blockEntireSite: false,
      blockReels: true,
      blockExplore: true,
      hideSuggestedPosts: true,
      allowedAccounts: [],
      blockedAccounts: [],
    },
    blockedDomains: ['reddit.com', 'tiktok.com'],
    appRules: [{ id: 'app-steam', name: 'Steam', identifiers: ['steam.exe'], category: 'game', decision: 'block' }],
    scheduleWindows: [
      {
        id: 'w-1',
        name: 'Deep Focus',
        mode: 'study',
        daysOfWeek: [1, 2, 3, 4, 5],
        startMinute: 480,
        endMinute: 720,
        allDay: false,
        enabled: true,
      },
    ],
    allowance: { dailyLimitMinutes: 60, usedMinutes: 10, resetHour: 4, resetMinute: 0, lastResetKey: '2026-12-29' },
    commitment: null,
    analytics: { totalBlocked: 12, blockedByPlatform: { youtube: 7 }, blockedByDomain: {}, dailyCounts: {} },
  });

  try {
    const { sandbox, storage, getEl } = createDesktopLoopbackHarness(daemon.port);

    // 1. Initial probeDaemon() hydrates from live loopback daemon
    await vm.runInContext('probeDaemon()', sandbox);
    assert.equal(vm.runInContext('daemonStatus.connected', sandbox), true);
    assert.equal(vm.runInContext('state.goals[0].title', sandbox), 'Ship Aperto');
    assert.equal(vm.runInContext('state.instagram.hideSuggested', sandbox), true);
    assert.equal(vm.runInContext('state.commitment.active', sandbox), false);
    assert.equal(vm.runInContext('daemonStatus.analytics.totalBlocked', sandbox), 12);

    // 2. PUT /config persists valid changes to daemon
    vm.runInContext(`state.blockedWebsites.push('twitch.tv')`, sandbox);
    await vm.runInContext('syncConfigToDaemon()', sandbox);
    assert.equal(vm.runInContext('daemonStatus.lastSyncError', sandbox), null);
    assert.deepEqual(daemon.getConfig().blockedDomains, ['reddit.com', 'tiktok.com', 'twitch.tv']);

    // 3. POST /commitment/activate rejects bad Ed25519 key locally without hitting daemon
    const actForm = getEl('activateCommitmentForm');
    const actStatus = getEl('activateCommitmentStatus');
    await actForm.dispatch('submit', {
      preventDefault() {},
      target: {
        _fields: {
          name: 'January Sprint',
          preset: '1_week',
          trustedContactEmail: 'mentor@example.com',
          trustedPublicKeyHex: 'not-hex',
        },
      },
    });
    assert.match(actStatus.textContent, /64 hexadecimal/);
    assert.equal(daemon.isLocked(), false);

    // 4. POST /commitment/activate with valid key locks daemon and re-hydrates state
    await actForm.dispatch('submit', {
      preventDefault() {},
      target: {
        _fields: {
          name: 'January Sprint',
          preset: '1_week',
          trustedContactEmail: 'mentor@example.com',
          trustedPublicKeyHex: 'ab'.repeat(32),
        },
      },
    });
    assert.equal(daemon.isLocked(), true);
    assert.equal(vm.runInContext('state.commitment.active', sandbox), true);
    assert.equal(vm.runInContext('state.commitment.id', sandbox), 'cmt-loopback-1');
    assert.equal(vm.runInContext('state.commitment.name', sandbox), 'January Sprint');

    // 5. PUT /config weakening while locked returns 403 and rolls back local state + localStorage
    vm.runInContext(`state.youtube.blockShorts = false; saveLocalOnly();`, sandbox);
    await vm.runInContext('syncConfigToDaemon()', sandbox);
    assert.match(vm.runInContext('daemonStatus.lastSyncError', sandbox), /Shorts/);
    assert.equal(vm.runInContext('state.youtube.blockShorts', sandbox), true);
    const savedAfterRollback = JSON.parse(storage.get('aperto_desktop_state_v1'));
    assert.equal(savedAfterRollback.youtube.blockShorts, true);

    // 6. Backup import (desktop format) while connected normalizes schema and hits daemon 403 when weakening
    const importInput = getEl('importConfigInput');
    await importInput.dispatch('change', {
      target: {
        value: 'desktop-backup.json',
        files: [
          {
            text: async () =>
              JSON.stringify({
                blockedWebsites: ['twitch.tv'],
                youtube: { blockShorts: true },
                instagram: { blockReels: true, hideSuggested: true },
                allowance: { limitMinutes: 45, usedMinutes: 10, resetTime: '05:00' },
              }),
          },
        ],
      },
    });
    assert.equal(vm.runInContext('backupNotice.isError', sandbox), true);
    assert.match(vm.runInContext('backupNotice.text', sandbox), /reddit\.com/);

    // 7. POST /commitment/release rejects invalid JSON locally
    const releaseInput = getEl('releaseTokenInput');
    const releaseStatus = getEl('releaseTokenStatus');
    const releaseBtn = getEl('submitReleaseTokenBtn');
    releaseInput.value = '{bad json';
    await releaseBtn.dispatch('click');
    assert.match(releaseStatus.textContent, /Invalid JSON/);

    // 8. POST /commitment/release rejects invalid signature with 403 and appends audit log entry
    releaseInput.value = JSON.stringify({ signatureHex: 'wrong-signature' });
    await releaseBtn.dispatch('click');
    assert.match(releaseStatus.textContent, /Invalid Ed25519 signature/);
    assert.equal(daemon.isLocked(), true);
    assert.match(vm.runInContext('state.commitment.auditLog[0]', sandbox), /Release token rejected/);

    // 9. POST /commitment/release accepts valid signature, unlocks daemon, and re-hydrates
    releaseInput.value = JSON.stringify({ signatureHex: 'valid-signature' });
    await releaseBtn.dispatch('click');
    assert.equal(daemon.isLocked(), false);
    assert.equal(vm.runInContext('state.commitment.active', sandbox), false);

    // 10. Desktop-format backup import succeeds once unlocked and translates fields to daemon schema
    await importInput.dispatch('change', {
      target: {
        value: 'desktop-backup.json',
        files: [
          {
            text: async () =>
              JSON.stringify({
                goals: [{ id: 'g-imp', title: 'Imported Goal', milestones: [{ id: 'm-imp', title: 'Step 1', done: true }] }],
                tasks: [{ id: 't-imp', goalId: 'g-imp', title: 'Daily Step', cadence: 'daily', done: true }],
                blockedWebsites: ['Example.com'],
                youtube: { blockShorts: true },
                instagram: { blockReels: true, hideSuggested: false },
                allowance: { limitMinutes: 45, usedMinutes: 5, resetTime: '05:30' },
              }),
          },
        ],
      },
    });
    assert.equal(vm.runInContext('backupNotice.isError', sandbox), false);
    assert.deepEqual(daemon.getConfig().blockedDomains, ['example.com']);
    assert.equal(daemon.getConfig().goals[0].milestones[0].completed, true);
    assert.equal(daemon.getConfig().tasks[0].completed, true);
    assert.equal(daemon.getConfig().instagram.hideSuggestedPosts, false);
    assert.equal(daemon.getConfig().allowance.dailyLimitMinutes, 45);
    assert.equal(daemon.getConfig().allowance.resetHour, 5);
    assert.equal(daemon.getConfig().allowance.resetMinute, 30);
    assert.equal(vm.runInContext('state.goals[0].title', sandbox), 'Imported Goal');

    // 11. Connected allowance consume (+5m and +15m) calls POST /api/v1/allowance/consume
    const beforeConsumeCount = daemon.requests.filter((r) => r.method === 'POST' && r.path === '/api/v1/allowance/consume').length;
    await vm.runInContext('consumeAllowance(5)', sandbox);
    await vm.runInContext('consumeAllowance(15)', sandbox);
    const afterConsumeCount = daemon.requests.filter((r) => r.method === 'POST' && r.path === '/api/v1/allowance/consume').length;
    assert.equal(afterConsumeCount - beforeConsumeCount, 2);
    assert.equal(daemon.getConfig().allowance.usedMinutes, 25);
    assert.equal(vm.runInContext('state.allowance.usedMinutes', sandbox), 25);
    assert.equal(vm.runInContext('daemonConfigCache.allowance.usedMinutes', sandbox), 25);
    assert.equal(vm.runInContext('allowanceNotice.isError', sandbox), false);
    assert.match(vm.runInContext('allowanceNotice.text', sandbox), /25m \/ 45m used, 20m remaining/);
    const scheduleHtml = vm.runInContext('renderSchedule()', sandbox);
    assert.match(scheduleHtml, /id="addUsage5Btn"/);
    assert.match(scheduleHtml, /id="addUsageBtn"/);
    assert.match(scheduleHtml, /20m left/);

    // 12. Invalid allowance minutes rejected locally without hitting daemon
    await vm.runInContext('consumeAllowance(0)', sandbox);
    assert.equal(vm.runInContext('allowanceNotice.isError', sandbox), true);
    assert.equal(daemon.requests.filter((r) => r.method === 'POST' && r.path === '/api/v1/allowance/consume').length, afterConsumeCount);

    // 13. Offline allowance consume updates local state gracefully
    vm.runInContext('daemonStatus.connected = false', sandbox);
    await vm.runInContext('consumeAllowance(30)', sandbox);
    assert.equal(vm.runInContext('state.allowance.usedMinutes', sandbox), 45);
    assert.equal(vm.runInContext('allowanceNotice.isError', sandbox), false);
    assert.match(vm.runInContext('allowanceNotice.text', sandbox), /while offline/);
    assert.match(vm.runInContext('renderSchedule()', sandbox), /Exhausted/);

    // 14. Health diagnostics capture full daemon metadata and latency on custom loopback endpoint
    await vm.runInContext('checkDaemonHealth()', sandbox);
    assert.equal(vm.runInContext('daemonStatus.connected', sandbox), true);
    assert.equal(vm.runInContext('daemonStatus.service', sandbox), 'aperto-daemon');
    assert.equal(vm.runInContext('daemonStatus.enforcementEnabled', sandbox), true);
    assert.equal(vm.runInContext('daemonStatus.commitmentLocked', sandbox), false);
    assert.equal(vm.runInContext('daemonStatus.autoEnforceIntervalSecs', sandbox), 30);
    assert.equal(vm.runInContext('daemonStatus.hostsFilePath', sandbox), '/etc/hosts');
    assert.equal(vm.runInContext('daemonStatus.configPath', sandbox), '/etc/aperto/config.json');
    assert.equal(typeof vm.runInContext('daemonStatus.lastHealthLatencyMs', sandbox), 'number');
    assert.equal(vm.runInContext('healthNotice.isError', sandbox), false);
    assert.match(vm.runInContext('healthNotice.text', sandbox), /Daemon healthy v0\.9\.0/);
    const privacyHtml = vm.runInContext('renderPrivacy()', sandbox);
    assert.match(privacyHtml, /\/etc\/aperto\/config\.json/);
    assert.match(privacyHtml, /\/etc\/hosts/);
    assert.match(privacyHtml, /30s/);
  } finally {
    await daemon.close();
  }
});
