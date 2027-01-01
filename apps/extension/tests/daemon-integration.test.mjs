import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const bgCode = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

function startMockDaemon(handlers) {
  return new Promise((resolve) => {
    const events = [];
    const server = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/api/v1/health') {
        const result = handlers.health
          ? handlers.health()
          : { status: 200, body: { ok: true, service: 'aperto-daemon', version: '0.9.0', os: 'windows', arch: 'aarch64', enforcementEnabled: true, commitmentLocked: false } };
        res.writeHead(result.status ?? 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
        return;
      }
      if (req.method === 'GET' && req.url === '/api/v1/policy') {
        const result = handlers.policy();
        res.writeHead(result.status ?? 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
        return;
      }
      if (req.method === 'PUT' && req.url === '/api/v1/policy') {
        let raw = '';
        req.on('data', (chunk) => { raw += chunk; });
        req.on('end', () => {
          const payload = JSON.parse(raw || '{}');
          const result = handlers.updatePolicy
            ? handlers.updatePolicy(payload)
            : { status: 404, body: { error: 'Not implemented' } };
          res.writeHead(result.status ?? 200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(result.body));
        });
        return;
      }
      if (req.method === 'GET' && req.url === '/api/v1/schedule') {
        const result = handlers.schedule();
        res.writeHead(result.status ?? 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/v1/allowance/consume') {
        let raw = '';
        req.on('data', (chunk) => { raw += chunk; });
        req.on('end', () => {
          const payload = JSON.parse(raw || '{}');
          const result = handlers.consumeAllowance
            ? handlers.consumeAllowance(payload)
            : { status: 404, body: { error: 'Not implemented' } };
          res.writeHead(result.status ?? 200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(result.body));
        });
        return;
      }
      if (req.method === 'POST' && req.url === '/api/v1/analytics/event') {
        let raw = '';
        req.on('data', (chunk) => { raw += chunk; });
        req.on('end', () => {
          events.push(JSON.parse(raw || '{}'));
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        });
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        events,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function loadBackgroundWithLoopback(baseUrl, initialSettings) {
  let stored = structuredClone(initialSettings);
  let messageListener = null;

  const sandbox = {
    console,
    Date,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: (url, opts) => {
      const rewritten = String(url).replace('http://127.0.0.1:47321', baseUrl);
      return globalThis.fetch(rewritten, opts);
    },
    chrome: {
      storage: {
        local: {
          get: async () => ({ apertoSettings: structuredClone(stored) }),
          set: async (obj) => { stored = structuredClone(obj.apertoSettings); },
        },
      },
      alarms: { create() {}, onAlarm: { addListener() {} } },
      runtime: {
        onInstalled: { addListener() {} },
        onMessage: { addListener: (fn) => { messageListener = fn; } },
      },
    },
  };

  vm.runInNewContext(bgCode, sandbox);

  const sendMessage = (msg, sender = {}) =>
    new Promise((resolve) => {
      messageListener(msg, sender, resolve);
    });

  return {
    sendMessage,
    getStored: () => stored,
  };
}

test('background.js syncs policy & schedule over loopback HTTP, reports blocked events, and falls back offline cleanly', async () => {
  let failPolicy = false;
  let scheduleStatus = 200;

  const daemon = await startMockDaemon({
    policy: () => failPolicy
      ? { status: 500, body: { error: 'internal' } }
      : {
          status: 200,
          body: {
            enabled: true,
            youtube: {
              blockEntireSite: true,
              blockShorts: true,
              hideHomeFeed: true,
              hideRecommendations: true,
              disableAutoplay: true,
              allowedChannels: [' 3Blue1Brown ', ''],
              blockedChannels: ['@distraction'],
              allowedKeywords: ['lecture'],
              blockedKeywords: ['prank'],
            },
            instagram: {
              blockEntireSite: false,
              blockReels: true,
              blockExplore: true,
              hideSuggestedPosts: false,
              allowedAccounts: ['nasa'],
              blockedAccounts: ['spam_account'],
            },
            blockedDomains: ['tiktok.com', ' reddit.com '],
            commitmentLocked: true,
            source: 'aperto-daemon',
          },
        },
    schedule: () => ({
      status: scheduleStatus,
      body: {
        activeMode: 'focus',
        restrictionsActive: true,
        allowanceRemainingMinutes: 15,
        dailyLimitMinutes: 30,
        usedMinutes: 15,
      },
    }),
  });

  try {
    const ext = loadBackgroundWithLoopback(daemon.baseUrl, {
      enabled: true,
      daemonConnected: false,
      commitmentLocked: false,
      blockedDate: '2020-01-01',
      blockedTodayCount: 9,
      youtube: { blockEntireSite: false, blockShorts: false, allowedChannels: ['Old'] },
      instagram: { blockEntireSite: true, blockReels: false, hideSuggested: true },
      blockedDomains: ['example.com'],
    });

    // 1. Live sync succeeds and normalizes arrays + hydrates schedule + rolls over stale date counter.
    const syncRes = await ext.sendMessage({ type: 'APERTO_SYNC_DAEMON' });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.daemonConnected, true);
    let s = ext.getStored();
    assert.equal(s.daemonConnected, true);
    assert.equal(s.commitmentLocked, true);
    assert.equal(s.blockedTodayCount, 0, 'Stale date should roll over to 0 during sync');
    assert.deepEqual([...s.youtube.allowedChannels], ['3Blue1Brown']);
    assert.deepEqual([...s.youtube.blockedChannels], ['@distraction']);
    assert.equal(s.youtube.blockEntireSite, true, 'Daemon youtube.blockEntireSite should override local default');
    assert.equal(s.instagram.blockEntireSite, false, 'Daemon instagram.blockEntireSite should override local state');
    assert.equal(s.instagram.hideSuggested, false, 'Daemon hideSuggestedPosts must normalize to extension hideSuggested');
    assert.equal(s.instagram.hideSuggestedPosts, false, 'hideSuggestedPosts parity should be preserved');
    assert.deepEqual([...s.instagram.blockedAccounts], ['spam_account']);
    assert.deepEqual([...s.blockedDomains], ['tiktok.com', 'reddit.com']);
    assert.equal(s.schedule?.activeMode, 'focus');
    assert.equal(s.schedule?.allowanceRemainingMinutes, 15);
    assert.ok(typeof s.lastSyncedAt === 'string' && s.lastSyncedAt.length > 0);

    // 2. Blocking event increments local counter AND posts JSON to /api/v1/analytics/event.
    const incRes = await ext.sendMessage(
      { type: 'APERTO_INCREMENT_BLOCKED', platform: 'youtube' },
      { tab: { url: 'https://www.youtube.com/shorts/xyz' } }
    );
    assert.equal(incRes.ok, true);
    assert.equal(incRes.count, 1);
    const deadline = Date.now() + 2000;
    while (daemon.events.length < 1 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.equal(daemon.events.length, 1);
    assert.deepEqual(daemon.events[0], { platform: 'youtube', domain: 'www.youtube.com' });

    // 3. Schedule endpoint failure preserves prior schedule while policy sync still succeeds.
    scheduleStatus = 500;
    const partialRes = await ext.sendMessage({ type: 'APERTO_SYNC_DAEMON' });
    assert.equal(partialRes.ok, true);
    assert.equal(partialRes.daemonConnected, true);
    assert.equal(ext.getStored().schedule?.activeMode, 'focus');

    // 4. Policy endpoint failure falls back offline without wiping existing rules or counts.
    failPolicy = true;
    const offlineRes = await ext.sendMessage({ type: 'APERTO_SYNC_DAEMON' });
    assert.equal(offlineRes.ok, false);
    assert.equal(offlineRes.daemonConnected, false);
    s = ext.getStored();
    assert.equal(s.daemonConnected, false);
    assert.equal(s.commitmentLocked, true, 'Offline fallback must preserve active commitment lock');
    assert.equal(s.blockedTodayCount, 1, 'Offline fallback must preserve today count');
    assert.deepEqual([...s.blockedDomains], ['tiktok.com', 'reddit.com']);
  } finally {
    await daemon.close();
  }
});

test('background.js pushes policy updates over loopback HTTP, rolls back on 403 Commitment Lock, and preserves edits offline', async () => {
  let daemonState = {
    enabled: true,
    youtube: {
      blockEntireSite: false,
      blockShorts: true,
      hideHomeFeed: true,
      hideRecommendations: true,
      disableAutoplay: true,
      allowedChannels: ['3Blue1Brown'],
      blockedChannels: [],
      allowedKeywords: ['tutorial'],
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
    blockedDomains: ['tiktok.com'],
    commitmentLocked: false,
    source: 'aperto-daemon',
  };
  let lastPutPayload = null;
  let putStatus = 200;

  const daemon = await startMockDaemon({
    policy: () => ({ status: 200, body: daemonState }),
    updatePolicy: (payload) => {
      lastPutPayload = payload;
      if (putStatus === 403) {
        return {
          status: 403,
          body: { ok: false, error: 'Commitment Lock is active. Removing blocked domains requires a release token.' },
        };
      }
      daemonState = {
        ...daemonState,
        enabled: payload.enabled,
        youtube: { ...daemonState.youtube, ...payload.youtube },
        instagram: { ...daemonState.instagram, ...payload.instagram, hideSuggestedPosts: payload.instagram.hideSuggestedPosts },
        blockedDomains: payload.blockedDomains,
      };
      return { status: 200, body: { ok: true, ...daemonState } };
    },
    schedule: () => ({
      status: 200,
      body: { activeMode: 'focus', restrictionsActive: true, allowanceRemainingMinutes: 20, dailyLimitMinutes: 30, usedMinutes: 10 },
    }),
  });

  try {
    const ext = loadBackgroundWithLoopback(daemon.baseUrl, {
      ...daemonState,
      daemonConnected: true,
      lastSyncedAt: null,
      blockedDate: '2020-01-01',
      blockedTodayCount: 0,
    });

    // 1. Successful push updates daemon and preserves hideSuggested/hideSuggestedPosts parity.
    const pushRes = await ext.sendMessage({
      type: 'APERTO_PUSH_POLICY',
      settings: {
        ...daemonState,
        instagram: { ...daemonState.instagram, hideSuggested: false, hideSuggestedPosts: false },
        blockedDomains: ['tiktok.com', ' reddit.com '],
      },
    });
    assert.equal(pushRes.ok, true);
    assert.equal(pushRes.daemonConnected, true);
    assert.deepEqual([...lastPutPayload.blockedDomains], ['tiktok.com', 'reddit.com']);
    assert.equal(lastPutPayload.instagram.hideSuggested, false);
    assert.equal(lastPutPayload.instagram.hideSuggestedPosts, false);
    assert.deepEqual([...daemonState.blockedDomains], ['tiktok.com', 'reddit.com']);
    assert.equal(ext.getStored().daemonConnected, true);
    assert.ok(ext.getStored().lastSyncedAt);

    // 2. 403 Commitment Lock rejection rolls local storage back to daemon's authoritative locked state.
    daemonState = { ...daemonState, commitmentLocked: true };
    putStatus = 403;
    const lockRes = await ext.sendMessage({
      type: 'APERTO_PUSH_POLICY',
      settings: { ...daemonState, blockedDomains: [] },
    });
    assert.equal(lockRes.ok, false);
    assert.equal(lockRes.status, 403);
    assert.equal(lockRes.locked, true);
    assert.match(lockRes.error, /Commitment Lock/i);
    assert.deepEqual([...ext.getStored().blockedDomains], ['tiktok.com', 'reddit.com']);
    assert.equal(ext.getStored().commitmentLocked, true);

    // 3. Offline push failure preserves local edits and marks daemon disconnected.
    await daemon.close();
    const offlineRes = await ext.sendMessage({
      type: 'APERTO_PUSH_POLICY',
      settings: { ...daemonState, blockedDomains: ['tiktok.com', 'reddit.com', 'x.com'] },
    });
    assert.equal(offlineRes.ok, false);
    assert.equal(offlineRes.offline, true);
    assert.equal(offlineRes.daemonConnected, false);
    assert.equal(ext.getStored().daemonConnected, false);
    assert.deepEqual([...ext.getStored().blockedDomains], ['tiktok.com', 'reddit.com', 'x.com']);
  } finally {
    try { await daemon.close(); } catch { /* already closed */ }
  }
});

test('background.js consumes daily allowance over loopback HTTP, validates bounds, and handles offline mode', async () => {
  let usedMinutes = 10;
  const dailyLimitMinutes = 30;
  let lastPayload = null;

  const daemon = await startMockDaemon({
    policy: () => ({ status: 200, body: { enabled: true, youtube: {}, instagram: {}, blockedDomains: [] } }),
    schedule: () => ({
      status: 200,
      body: {
        activeMode: usedMinutes >= dailyLimitMinutes ? 'focus' : 'recreation',
        restrictionsActive: usedMinutes >= dailyLimitMinutes,
        allowanceRemainingMinutes: Math.max(0, dailyLimitMinutes - usedMinutes),
        dailyLimitMinutes,
        usedMinutes,
      },
    }),
    consumeAllowance: (payload) => {
      lastPayload = payload;
      usedMinutes += payload.minutes;
      const remaining = Math.max(0, dailyLimitMinutes - usedMinutes);
      return {
        status: 200,
        body: { ok: true, usedMinutes, remainingMinutes: remaining, allowanceRemainingMinutes: remaining, dailyLimitMinutes },
      };
    },
  });

  try {
    const ext = loadBackgroundWithLoopback(daemon.baseUrl, {
      enabled: true,
      daemonConnected: true,
      commitmentLocked: false,
      blockedDate: '2020-01-01',
      blockedTodayCount: 0,
      schedule: { activeMode: 'recreation', restrictionsActive: false, allowanceRemainingMinutes: 20, dailyLimitMinutes: 30, usedMinutes: 10 },
    });

    // 1. Invalid minutes rejected before network call.
    const badRes = await ext.sendMessage({ type: 'APERTO_CONSUME_ALLOWANCE', minutes: 0 });
    assert.equal(badRes.ok, false);
    assert.match(badRes.error, /1 and 1440/i);
    assert.equal(lastPayload, null);

    // 2. Valid consume updates daemon and refreshes schedule locally.
    const okRes = await ext.sendMessage({ type: 'APERTO_CONSUME_ALLOWANCE', minutes: 15 });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.daemonConnected, true);
    assert.deepEqual(lastPayload, { minutes: 15 });
    assert.equal(okRes.schedule.usedMinutes, 25);
    assert.equal(okRes.schedule.allowanceRemainingMinutes, 5);
    assert.equal(ext.getStored().schedule.allowanceRemainingMinutes, 5);

    // 3. Reaching 0 switches refreshed schedule mode to focus.
    const depleteRes = await ext.sendMessage({ type: 'APERTO_CONSUME_ALLOWANCE', minutes: 5 });
    assert.equal(depleteRes.ok, true);
    assert.equal(depleteRes.schedule.allowanceRemainingMinutes, 0);
    assert.equal(depleteRes.schedule.activeMode, 'focus');
    assert.equal(depleteRes.schedule.restrictionsActive, true);

    // 4. Offline consume fails cleanly and marks daemon disconnected.
    await daemon.close();
    const offRes = await ext.sendMessage({ type: 'APERTO_CONSUME_ALLOWANCE', minutes: 5 });
    assert.equal(offRes.ok, false);
    assert.equal(offRes.offline, true);
    assert.equal(offRes.daemonConnected, false);
    assert.equal(ext.getStored().daemonConnected, false);
  } finally {
    try { await daemon.close(); } catch { /* already closed */ }
  }
});

test('background.js checks daemon health and routes sync to custom loopback daemonUrl', async () => {
  let healthCalls = 0;
  let policyCalls = 0;
  const daemon = await startMockDaemon({
    health: () => {
      healthCalls += 1;
      return {
        status: 200,
        body: {
          ok: true,
          service: 'aperto-daemon',
          version: '0.9.0',
          os: 'linux',
          arch: 'x86_64',
          enforcementEnabled: true,
          commitmentLocked: true,
        },
      };
    },
    policy: () => {
      policyCalls += 1;
      return {
        status: 200,
        body: {
          enabled: true,
          commitmentLocked: true,
          youtube: { blockShorts: true },
          instagram: { blockReels: true },
          blockedDomains: ['reddit.com'],
        },
      };
    },
    schedule: () => ({
      status: 200,
      body: { activeMode: 'focus', restrictionsActive: true, allowanceRemainingMinutes: 0, dailyLimitMinutes: 30, usedMinutes: 30 },
    }),
  });

  try {
    // Load WITHOUT URL rewriting so routing must honor stored daemonUrl directly.
    let stored = {
      enabled: true,
      daemonUrl: daemon.baseUrl,
      daemonConnected: false,
      commitmentLocked: false,
      youtube: {},
      instagram: {},
      blockedDomains: [],
      blockedDate: '2020-01-01',
      blockedTodayCount: 0,
    };
    let messageListener = null;
    vm.runInNewContext(bgCode, {
      console,
      Date,
      URL,
      AbortController,
      setTimeout,
      clearTimeout,
      fetch: globalThis.fetch,
      chrome: {
        storage: {
          local: {
            get: async () => ({ apertoSettings: stored }),
            set: async (obj) => { stored = obj.apertoSettings; },
          },
        },
        alarms: { create() {}, onAlarm: { addListener() {} } },
        runtime: {
          onInstalled: { addListener() {} },
          onMessage: { addListener(fn) { messageListener = fn; } },
        },
      },
    });
    const sendMessage = (msg) => new Promise((resolve) => {
      messageListener(msg, {}, resolve);
    });

    // 1. Rejects non-loopback endpoint without issuing a request.
    const rejected = await sendMessage({ type: 'APERTO_CHECK_DAEMON_HEALTH', daemonUrl: 'http://example.com:47321' });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.invalidUrl, true);
    assert.equal(healthCalls, 0);

    // 2. Checks /api/v1/health on configured loopback port.
    const health = await sendMessage({ type: 'APERTO_CHECK_DAEMON_HEALTH', daemonUrl: daemon.baseUrl });
    assert.equal(health.ok, true);
    assert.equal(healthCalls, 1);
    assert.equal(health.health.version, '0.9.0');
    assert.equal(health.health.os, 'linux');
    assert.equal(health.health.commitmentLocked, true);
    assert.ok(Number.isFinite(health.latencyMs));

    // 3. Sync routes directly to stored custom daemonUrl and preserves daemonUrl.
    const syncRes = await sendMessage({ type: 'APERTO_SYNC_DAEMON' });
    assert.equal(syncRes.ok, true);
    assert.equal(policyCalls, 1);
    assert.equal(stored.daemonUrl, daemon.baseUrl);
    assert.deepEqual([...stored.blockedDomains], ['reddit.com']);

    // 4. Offline health check reports unreachable cleanly.
    await daemon.close();
    const offHealth = await sendMessage({ type: 'APERTO_CHECK_DAEMON_HEALTH', daemonUrl: daemon.baseUrl });
    assert.equal(offHealth.ok, false);
    assert.equal(offHealth.offline, true);
    assert.match(offHealth.error, /Cannot reach daemon/i);
  } finally {
    try { await daemon.close(); } catch { /* already closed */ }
  }
});
