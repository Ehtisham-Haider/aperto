import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');

function createFakeDom(url, settings) {
  const elements = new Map();
  const appended = [];
  const messages = [];
  const storageListeners = [];
  let currentSettings = settings;

  function makeEl(tag) {
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      textContent: '',
      href: '',
      style: { cssText: '' },
      children: [],
      append(...nodes) { this.children.push(...nodes); },
      appendChild(node) {
        this.children.push(node);
        if (node.id) elements.set(node.id, node);
        appended.push(node);
        return node;
      },
      replaceChildren(...nodes) {
        this.children = nodes;
        for (const n of nodes) appended.push(n);
      },
      remove() {
        if (this.id) elements.delete(this.id);
      },
    };
    return el;
  }

  const documentElement = makeEl('html');
  const head = makeEl('head');
  const parsedUrl = new URL(url);

  const sandbox = {
    location: {
      href: parsedUrl.href,
      hostname: parsedUrl.hostname,
      pathname: parsedUrl.pathname,
    },
    HTMLElement: class HTMLElement {},
    MutationObserver: class {
      observe() {}
    },
    document: {
      head,
      documentElement,
      getElementById: (id) => elements.get(id) ?? null,
      createElement: makeEl,
      querySelector: () => null,
    },
    chrome: {
      storage: {
        local: {
          get: (_key, cb) => cb({ apertoSettings: currentSettings }),
        },
        onChanged: {
          addListener: (fn) => storageListeners.push(fn),
        },
      },
      runtime: {
        sendMessage: (msg) => messages.push(msg),
      },
    },
  };

  async function updateSettings(next) {
    const oldValue = currentSettings;
    currentSettings = next;
    for (const fn of storageListeners) {
      fn({ apertoSettings: { oldValue, newValue: next } }, 'local');
    }
    await new Promise((r) => setImmediate(r));
  }

  return { sandbox, elements, appended, messages, updateSettings };
}

test('MV3 manifest references existing scripts and popup with daemon loopback permission', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.host_permissions.includes('http://127.0.0.1/*'));
  assert.ok(manifest.permissions.includes('alarms'));
  assert.ok(fs.existsSync(path.join(root, manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(root, manifest.action.default_popup)));
  assert.ok(manifest.options_ui?.page, 'Expected options_ui.page in manifest');
  assert.ok(fs.existsSync(path.join(root, manifest.options_ui.page)));
  for (const cs of manifest.content_scripts) {
    for (const js of cs.js) {
      assert.ok(fs.existsSync(path.join(root, js)), `Missing content script: ${js}`);
    }
  }
});

test('content scripts avoid unsafe innerHTML assignment', () => {
  for (const file of ['content-youtube.js', 'content-instagram.js', 'content-sites.js']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.equal(src.includes('.innerHTML'), false, `${file} must use safe DOM APIs instead of innerHTML`);
    assert.ok(src.includes('textContent'), `${file} should render dynamic strings with textContent`);
  }
});

test('background worker syncs from local daemon with offline-first fallback', () => {
  const src = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
  assert.ok(src.includes("DEFAULT_DAEMON_URL = 'http://127.0.0.1:47321'"));
  assert.ok(src.includes('/api/v1/policy'));
  assert.ok(src.includes('/api/v1/health'));
  assert.ok(src.includes('/api/v1/analytics/event'));
  assert.ok(src.includes('daemonConnected: false'));
  assert.ok(src.includes('reportBlockedEvent'));
});

test('content-youtube.js injects Shorts/Home CSS and blocks /shorts/ URLs', async () => {
  const code = fs.readFileSync(path.join(root, 'content-youtube.js'), 'utf8');
  const { sandbox, elements, messages } = createFakeDom(
    'https://www.youtube.com/shorts/abc123',
    {
      enabled: true,
      youtube: { blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true },
    }
  );
  vm.runInNewContext(code, sandbox);
  await new Promise((r) => setImmediate(r));
  assert.ok(elements.has('aperto-youtube-rules'), 'Expected CSS rule style element');
  assert.ok(elements.has('aperto-focus-overlay'), 'Expected Shorts block overlay');
  assert.equal(messages[0]?.type, 'APERTO_INCREMENT_BLOCKED');
});

test('content-instagram.js blocks /reels/ but leaves /direct/inbox/ open', async () => {
  const code = fs.readFileSync(path.join(root, 'content-instagram.js'), 'utf8');
  const reels = createFakeDom('https://www.instagram.com/reels/xyz/', {
    enabled: true,
    instagram: { blockReels: true, blockExplore: true },
  });
  vm.runInNewContext(code, reels.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.ok(reels.elements.has('aperto-instagram-overlay'), 'Expected Reels overlay');

  const dms = createFakeDom('https://www.instagram.com/direct/inbox/', {
    enabled: true,
    instagram: { blockReels: true, blockExplore: true },
  });
  vm.runInNewContext(code, dms.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.equal(dms.elements.has('aperto-instagram-overlay'), false, 'DMs must stay accessible');
});

test('content-sites.js blocks configured domains and allows others', async () => {
  const code = fs.readFileSync(path.join(root, 'content-sites.js'), 'utf8');
  const blocked = createFakeDom('https://www.tiktok.com/@someone', {
    enabled: true,
    blockedDomains: ['tiktok.com'],
  });
  vm.runInNewContext(code, blocked.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.equal(blocked.messages[0]?.type, 'APERTO_INCREMENT_BLOCKED');

  const allowed = createFakeDom('https://github.com/Ehtisham-Haider/aperto', {
    enabled: true,
    blockedDomains: ['tiktok.com'],
  });
  vm.runInNewContext(code, allowed.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.equal(allowed.messages.length, 0);
});

test('content-instagram.js injects hideSuggested CSS, blocks blockedAccounts profiles, and leaves Stories/DMs open', async () => {
  const code = fs.readFileSync(path.join(root, 'content-instagram.js'), 'utf8');

  const blockedProfile = createFakeDom('https://www.instagram.com/distracting_account/', {
    enabled: true,
    instagram: {
      blockReels: true,
      blockExplore: true,
      hideSuggested: true,
      blockedAccounts: ['@Distracting_Account'],
      allowedAccounts: [],
    },
  });
  vm.runInNewContext(code, blockedProfile.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.ok(blockedProfile.elements.has('aperto-instagram-rules'), 'Expected CSS style element');
  assert.ok(blockedProfile.elements.get('aperto-instagram-rules').textContent.includes('Suggested for you'));
  assert.ok(blockedProfile.elements.has('aperto-instagram-overlay'), 'Expected blocked account overlay');
  assert.equal(blockedProfile.messages[0]?.type, 'APERTO_INCREMENT_BLOCKED');

  const stories = createFakeDom('https://www.instagram.com/stories/distracting_account/12345/', {
    enabled: true,
    instagram: {
      blockReels: true,
      blockExplore: true,
      hideSuggested: true,
      blockedAccounts: ['distracting_account'],
    },
  });
  vm.runInNewContext(code, stories.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.equal(stories.elements.has('aperto-instagram-overlay'), false, 'Stories route must stay reserved/open');

  const allowedProfile = createFakeDom('https://www.instagram.com/nasa/', {
    enabled: true,
    instagram: {
      blockReels: true,
      blockExplore: true,
      hideSuggested: true,
      blockedAccounts: ['distracting_account'],
      allowedAccounts: ['nasa'],
    },
  });
  vm.runInNewContext(code, allowedProfile.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.equal(allowedProfile.elements.has('aperto-instagram-overlay'), false, 'Unblocked profile must remain open');
});

test('popup.js locks active toggles under Commitment Lock, shows schedule status, and prevents weakening on save', async () => {
  const code = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
  assert.ok(html.includes('id="ytBlockSite"'));
  assert.ok(html.includes('id="igBlockSite"'));
  assert.ok(html.includes('id="igSuggested"'));
  assert.ok(html.includes('id="scheduleRow"'));

  const nodes = new Map();
  const makeNode = (id, isInput = false) => ({
    id,
    checked: false,
    disabled: false,
    textContent: '',
    className: '',
    style: { display: '' },
    listeners: {},
    classList: { toggle() {} },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    _isInput: isInput,
  });

  class FakeHTMLInputElement {}
  const inputIds = ['enabled', 'ytBlockSite', 'ytShorts', 'ytHome', 'ytRecs', 'ytAuto', 'igBlockSite', 'igReels', 'igExplore', 'igSuggested'];
  for (const id of inputIds) {
    const n = new FakeHTMLInputElement();
    Object.assign(n, makeNode(id, true));
    nodes.set(id, n);
  }
  for (const id of ['statusDot', 'blockedCount', 'scheduleRow', 'scheduleMode', 'scheduleAllowance', 'daemonBadge', 'lockBadge', 'syncBtn']) {
    nodes.set(id, makeNode(id, false));
  }

  let stored = {
    enabled: true,
    daemonConnected: true,
    commitmentLocked: true,
    blockedDate: '2020-01-01',
    blockedTodayCount: 42,
    schedule: { activeMode: 'focus', restrictionsActive: true, allowanceRemainingMinutes: 20, dailyLimitMinutes: 30 },
    youtube: { blockEntireSite: true, blockShorts: true, hideHomeFeed: true, hideRecommendations: false, disableAutoplay: true },
    instagram: { blockEntireSite: false, blockReels: true, blockExplore: true, hideSuggestedPosts: true },
  };

  const sandbox = {
    HTMLInputElement: FakeHTMLInputElement,
    document: { getElementById: (id) => nodes.get(id) ?? null },
    chrome: {
      storage: {
        local: {
          get: async () => ({ apertoSettings: stored }),
          set: async (obj) => { stored = obj.apertoSettings; },
        },
      },
      runtime: { sendMessage: (_msg, cb) => cb?.({ ok: true }) },
    },
  };

  vm.runInNewContext(code, sandbox);
  await new Promise((r) => setImmediate(r));

  assert.equal(nodes.get('blockedCount').textContent, '0', 'Stale blockedDate should display 0');
  assert.equal(nodes.get('scheduleRow').style.display, 'grid');
  assert.equal(nodes.get('scheduleMode').textContent, 'Mode: Focus');
  assert.equal(nodes.get('scheduleAllowance').textContent, '20/30m left');
  assert.equal(nodes.get('lockBadge').style.display, 'inline-block');

  assert.equal(nodes.get('enabled').disabled, true);
  assert.equal(nodes.get('ytBlockSite').disabled, true);
  assert.equal(nodes.get('ytShorts').disabled, true);
  assert.equal(nodes.get('ytHome').disabled, true);
  assert.equal(nodes.get('ytRecs').disabled, false, 'Unchecked filter can still be turned ON while locked');
  assert.equal(nodes.get('igBlockSite').disabled, false, 'Unchecked blockEntireSite can still be turned ON while locked');
  assert.equal(nodes.get('igReels').disabled, true);
  assert.equal(nodes.get('igSuggested').checked, true, 'Should read hideSuggestedPosts fallback');
  assert.equal(nodes.get('igSuggested').disabled, true);

  // Attempt to bypass disabled state and turn off active locked filters.
  nodes.get('enabled').checked = false;
  nodes.get('ytBlockSite').checked = false;
  nodes.get('ytShorts').checked = false;
  nodes.get('igSuggested').checked = false;
  nodes.get('ytRecs').checked = true;
  nodes.get('igBlockSite').checked = true;
  await nodes.get('ytRecs').listeners.change();

  assert.equal(stored.enabled, true, 'Commitment Lock must prevent disabling enabled');
  assert.equal(stored.youtube.blockEntireSite, true, 'Commitment Lock must prevent weakening YouTube blockEntireSite');
  assert.equal(stored.youtube.blockShorts, true, 'Commitment Lock must prevent weakening blockShorts');
  assert.equal(stored.instagram.hideSuggested, true, 'Commitment Lock must prevent weakening hideSuggested');
  assert.equal(stored.instagram.hideSuggestedPosts, true, 'Commitment Lock must preserve hideSuggestedPosts parity');
  assert.equal(stored.instagram.blockEntireSite, true, 'Commitment Lock allows tightening Instagram blockEntireSite');
  assert.equal(stored.youtube.hideRecommendations, true, 'Commitment Lock allows tightening hideRecommendations');
  assert.equal(nodes.get('ytRecs').disabled, true, 'Newly enabled locked toggle becomes disabled');
  assert.equal(nodes.get('igBlockSite').disabled, true, 'Newly enabled blockEntireSite toggle becomes disabled');
});

test('background.js resets blockedTodayCount on calendar day rollover', async () => {
  const code = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
  let messageListener = null;
  let stored = {
    enabled: true,
    blockedDate: '2020-01-01',
    blockedTodayCount: 15,
    youtube: {},
    instagram: {},
    blockedDomains: [],
  };

  const sandbox = {
    console,
    Date,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async () => { throw new Error('offline'); },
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
        onMessage: { addListener: (fn) => { messageListener = fn; } },
      },
    },
  };

  vm.runInNewContext(code, sandbox);
  assert.equal(typeof messageListener, 'function');

  const response = await new Promise((resolve) => {
    messageListener(
      { type: 'APERTO_INCREMENT_BLOCKED', platform: 'instagram', domain: 'www.instagram.com' },
      { tab: { url: 'https://www.instagram.com/reels/abc/' } },
      resolve
    );
  });

  assert.equal(response.ok, true);
  assert.equal(response.count, 1, 'Expected counter to reset from 15 to 0 then increment to 1');
  assert.equal(stored.blockedTodayCount, 1);
  assert.match(stored.blockedDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(stored.blockedDate, '2020-01-01');
});

test('content-youtube.js watch-page filtering enforces @handle blocklists, allowlist overrides, and allowedKeywords', async () => {
  const code = fs.readFileSync(path.join(root, 'content-youtube.js'), 'utf8');

  async function runWatchCase({ title, channelName, channelHref = '', youtube }) {
    const { sandbox, elements, messages } = createFakeDom('https://www.youtube.com/watch?v=test123', {
      enabled: true,
      youtube,
    });
    sandbox.document.querySelector = (sel) => {
      if (sel.includes('h1')) return { textContent: title };
      if (sel.includes('channel-name')) {
        return {
          textContent: channelName,
          href: channelHref,
          getAttribute: (attr) => (attr === 'href' ? channelHref : null),
        };
      }
      return null;
    };
    vm.runInNewContext(code, sandbox);
    await new Promise((r) => setImmediate(r));
    return {
      blocked: elements.has('aperto-focus-overlay'),
      overlayHeading: elements.get('aperto-focus-overlay')?.children?.[0]?.children?.[1]?.textContent ?? null,
      messages,
    };
  }

  const basePolicy = {
    blockShorts: true,
    hideHomeFeed: true,
    hideRecommendations: true,
    disableAutoplay: false,
    blockedChannels: ['@distractiontv'],
    allowedChannels: ['MIT OpenCourseWare'],
    blockedKeywords: ['prank', 'drama'],
    allowedKeywords: ['rust', 'tutorial'],
  };

  const blockedByHandle = await runWatchCase({
    title: 'Rust Tutorial for Beginners',
    channelName: 'Distraction TV',
    channelHref: 'https://www.youtube.com/@DistractionTV',
    youtube: basePolicy,
  });
  assert.equal(blockedByHandle.blocked, true, 'Blocked @handle must override allowedKeywords');
  assert.equal(blockedByHandle.overlayHeading, 'Channel blocked');
  assert.equal(blockedByHandle.messages[0]?.type, 'APERTO_INCREMENT_BLOCKED');

  const allowedChannelOverride = await runWatchCase({
    title: 'Lecture: Memory safety drama explained',
    channelName: 'MIT OpenCourseWare',
    channelHref: '/@mitocw',
    youtube: basePolicy,
  });
  assert.equal(allowedChannelOverride.blocked, false, 'Allowlisted channel overrides blockedKeywords');

  const blockedKeyword = await runWatchCase({
    title: 'Epic Office Prank Compilation',
    channelName: 'Random Channel',
    channelHref: '/@random',
    youtube: basePolicy,
  });
  assert.equal(blockedKeyword.blocked, true, 'Blocked keyword must filter watch page');
  assert.equal(blockedKeyword.overlayHeading, 'Video filtered');

  const allowedKeyword = await runWatchCase({
    title: 'Deep Dive into Async Rust',
    channelName: 'New Creator',
    channelHref: '/@newcreator',
    youtube: basePolicy,
  });
  assert.equal(allowedKeyword.blocked, false, 'Allowed keyword keeps watch page accessible');

  const neutralVideo = await runWatchCase({
    title: 'Documentary on Deep Ocean Acoustics',
    channelName: 'Science Archive',
    channelHref: '/@sciencearchive',
    youtube: basePolicy,
  });
  assert.equal(neutralVideo.blocked, false, 'Unmatched regular watch page must stay open');
});

test('content-sites.js normalizes domain rules, uses reversible overlay, and reacts to storage.onChanged', async () => {
  const code = fs.readFileSync(path.join(root, 'content-sites.js'), 'utf8');

  const subdomain = createFakeDom('https://m.tiktok.com/@creator', {
    enabled: true,
    blockedDomains: [' HTTPS://WWW.TikTok.com/explore ', '*.reddit.com'],
  });
  vm.runInNewContext(code, subdomain.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.ok(subdomain.elements.has('aperto-site-overlay'), 'Normalized domain rule should block subdomain');
  assert.equal(subdomain.messages.length, 1);

  // Re-triggering with the site still blocked must not emit duplicate telemetry events.
  await subdomain.updateSettings({
    enabled: true,
    blockedDomains: ['tiktok.com'],
  });
  assert.ok(subdomain.elements.has('aperto-site-overlay'));
  assert.equal(subdomain.messages.length, 1, 'Duplicate block event must not be emitted while overlay is present');

  // Disabling enforcement removes the overlay without wiping the page.
  await subdomain.updateSettings({
    enabled: false,
    blockedDomains: ['tiktok.com'],
  });
  assert.equal(subdomain.elements.has('aperto-site-overlay'), false, 'Overlay should be removed when disabled');

  // Re-enabling or removing the domain dynamically toggles the overlay.
  await subdomain.updateSettings({
    enabled: true,
    blockedDomains: ['example.com'],
  });
  assert.equal(subdomain.elements.has('aperto-site-overlay'), false, 'Removed domain should stay accessible');

  const falsePositive = createFakeDom('https://nottiktok.com/', {
    enabled: true,
    blockedDomains: ['tiktok.com'],
  });
  vm.runInNewContext(code, falsePositive.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.equal(falsePositive.elements.has('aperto-site-overlay'), false, 'Domain suffix must respect dot boundary');
  assert.equal(falsePositive.messages.length, 0);
});

test('content-youtube.js and content-instagram.js enforce blockEntireSite when enabled', async () => {
  const ytCode = fs.readFileSync(path.join(root, 'content-youtube.js'), 'utf8');
  const ytBlocked = createFakeDom('https://www.youtube.com/watch?v=lecture1', {
    enabled: true,
    youtube: {
      blockEntireSite: true,
      blockShorts: false,
      hideHomeFeed: false,
      hideRecommendations: false,
      disableAutoplay: false,
      allowedChannels: ['MIT OpenCourseWare'],
    },
  });
  vm.runInNewContext(ytCode, ytBlocked.sandbox);
  await new Promise((r) => setImmediate(r));
  const ytOverlay = ytBlocked.elements.get('aperto-focus-overlay');
  assert.ok(ytOverlay, 'Expected full-site block overlay on YouTube');
  const ytCardChildren = ytOverlay.children[0].children;
  assert.equal(ytCardChildren[1].textContent, 'YouTube paused');
  assert.equal(ytCardChildren.some((c) => c.tagName === 'A'), false, 'Should hide Subscriptions link when entire site is blocked');

  const igCode = fs.readFileSync(path.join(root, 'content-instagram.js'), 'utf8');
  const igBlocked = createFakeDom('https://www.instagram.com/direct/inbox/', {
    enabled: true,
    instagram: {
      blockEntireSite: true,
      blockReels: false,
      blockExplore: false,
    },
  });
  vm.runInNewContext(igCode, igBlocked.sandbox);
  await new Promise((r) => setImmediate(r));
  const igOverlay = igBlocked.elements.get('aperto-instagram-overlay');
  assert.ok(igOverlay, 'Expected full-site block overlay on Instagram including DMs');
  const igCardChildren = igOverlay.children[0].children;
  assert.equal(igCardChildren[1].textContent, 'Instagram paused');
  assert.equal(igCardChildren.some((c) => c.tagName === 'A'), false, 'Should hide DMs link when entire site is blocked');
});

test('content-instagram.js respects hideSuggestedPosts fallback parity directly', async () => {
  const code = fs.readFileSync(path.join(root, 'content-instagram.js'), 'utf8');

  const enabledViaAlias = createFakeDom('https://www.instagram.com/', {
    enabled: true,
    instagram: { blockReels: false, blockExplore: false, hideSuggestedPosts: true },
  });
  vm.runInNewContext(code, enabledViaAlias.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.ok(
    enabledViaAlias.elements.get('aperto-instagram-rules')?.textContent.includes('Suggested for you'),
    'hideSuggestedPosts: true should inject suggested-post CSS even when hideSuggested is omitted'
  );

  const disabledViaAlias = createFakeDom('https://www.instagram.com/', {
    enabled: true,
    instagram: { blockReels: false, blockExplore: false, hideSuggestedPosts: false },
  });
  vm.runInNewContext(code, disabledViaAlias.sandbox);
  await new Promise((r) => setImmediate(r));
  assert.equal(
    disabledViaAlias.elements.get('aperto-instagram-rules')?.textContent.includes('Suggested for you'),
    false,
    'hideSuggestedPosts: false should not inject suggested-post CSS'
  );
});

test('popup.js supports blockedDomains quick-add/remove with normalization, Commitment Lock guard, and sync diagnostics', async () => {
  const code = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
  assert.equal(code.includes('.innerHTML'), false, 'popup.js must avoid innerHTML');
  assert.ok(html.includes('id="syncMeta"'));
  assert.ok(html.includes('id="domainForm"'));
  assert.ok(html.includes('id="domainInput"'));
  assert.ok(html.includes('id="domainList"'));
  assert.ok(html.includes('id="domainError"'));

  class FakeHTMLInputElement {}
  const makeNode = (id, tag = 'div', isInput = false) => {
    const base = isInput ? new FakeHTMLInputElement() : {};
    return Object.assign(base, {
      id,
      tagName: tag.toUpperCase(),
      checked: false,
      disabled: false,
      value: '',
      title: '',
      textContent: '',
      className: '',
      style: { display: '' },
      children: [],
      attributes: {},
      listeners: {},
      classList: { toggle() {} },
      setAttribute(k, v) { this.attributes[k] = v; },
      append(...els) { this.children.push(...els); },
      replaceChildren(...els) { this.children = els; },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
    });
  };

  const nodes = new Map();
  for (const id of ['enabled', 'ytBlockSite', 'ytShorts', 'ytHome', 'ytRecs', 'ytAuto', 'igBlockSite', 'igReels', 'igExplore', 'igSuggested', 'domainInput']) {
    nodes.set(id, makeNode(id, 'input', true));
  }
  for (const id of ['statusDot', 'blockedCount', 'scheduleRow', 'scheduleMode', 'scheduleAllowance', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'domainForm', 'addDomainBtn', 'domainError', 'domainList']) {
    nodes.set(id, makeNode(id));
  }

  let stored = {
    enabled: true,
    daemonConnected: true,
    lastSyncedAt: '2026-12-31T16:30:00.000Z',
    commitmentLocked: false,
    blockedDomains: ['tiktok.com'],
    youtube: {},
    instagram: {},
  };
  let nextSyncResult = { ok: false, daemonConnected: false };

  const sandbox = {
    HTMLInputElement: FakeHTMLInputElement,
    Date,
    document: {
      getElementById: (id) => nodes.get(id) ?? null,
      createElement: (tag) => makeNode('', tag, false),
    },
    chrome: {
      storage: {
        local: {
          get: async () => ({ apertoSettings: stored }),
          set: async (obj) => { stored = obj.apertoSettings; },
        },
      },
      runtime: {
        sendMessage: (_msg, cb) => cb?.(nextSyncResult),
      },
    },
  };

  vm.runInNewContext(code, sandbox);
  await new Promise((r) => setImmediate(r));

  assert.ok(nodes.get('syncMeta').textContent.startsWith('Last synced:'), 'Connected daemon should show last synced time');
  assert.equal(nodes.get('domainList').children.length, 1);
  assert.equal(nodes.get('domainList').children[0].children[0].textContent, 'tiktok.com');
  assert.equal(nodes.get('domainList').children[0].children[1].disabled, false);

  // Invalid domain is rejected cleanly.
  nodes.get('domainInput').value = 'not a domain';
  await nodes.get('domainForm').listeners.submit({ preventDefault() {} });
  assert.equal(stored.blockedDomains.length, 1);
  assert.equal(nodes.get('domainError').style.display, 'block');

  // Valid URL/wildcard is normalized and appended.
  nodes.get('domainInput').value = 'HTTPS://WWW.Reddit.com/r/all';
  await nodes.get('domainForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.blockedDomains], ['tiktok.com', 'reddit.com']);
  assert.equal(nodes.get('domainInput').value, '');
  assert.equal(nodes.get('domainError').style.display, 'none');

  // Duplicate domain is rejected.
  nodes.get('domainInput').value = '*.tiktok.com';
  await nodes.get('domainForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.blockedDomains], ['tiktok.com', 'reddit.com']);
  assert.ok(nodes.get('domainError').textContent.includes('already blocked'));

  // Remove works while unlocked.
  await nodes.get('domainList').children[0].children[1].listeners.click();
  assert.deepEqual([...stored.blockedDomains], ['reddit.com']);

  // Under Commitment Lock, remove is disabled & guarded while adding is still permitted.
  stored = { ...stored, commitmentLocked: true };
  nextSyncResult = { ok: false, daemonConnected: false };
  await nodes.get('syncBtn').listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.equal(nodes.get('syncMeta').textContent, 'Sync failed — keeping local policy');
  assert.ok(nodes.get('syncMeta').className.includes('error'));

  const removeBtn = nodes.get('domainList').children[0].children[1];
  assert.equal(removeBtn.disabled, true);
  await removeBtn.listeners.click();
  assert.deepEqual([...stored.blockedDomains], ['reddit.com'], 'Locked policy must reject domain removal');
  assert.ok(nodes.get('domainError').textContent.includes('Commitment Lock'));

  nodes.get('domainInput').value = 'twitch.tv';
  await nodes.get('domainForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.blockedDomains], ['reddit.com', 'twitch.tv'], 'Locked policy still allows adding domains');
});

test('popup.js opens options page from Manage Filter Lists button', async () => {
  const code = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
  assert.ok(html.includes('id="optionsBtn"'));

  let opened = 0;
  class FakeHTMLInputElement {}
  const makeNode = (id, isInput = false) => Object.assign(isInput ? new FakeHTMLInputElement() : {}, {
    id,
    checked: false,
    disabled: false,
    value: '',
    title: '',
    textContent: '',
    className: '',
    style: { display: '' },
    children: [],
    listeners: {},
    classList: { toggle() {} },
    setAttribute() {},
    append(...els) { this.children.push(...els); },
    replaceChildren(...els) { this.children = els; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
  });
  const nodes = new Map();
  for (const id of ['enabled', 'ytBlockSite', 'ytShorts', 'ytHome', 'ytRecs', 'ytAuto', 'igBlockSite', 'igReels', 'igExplore', 'igSuggested', 'domainInput']) {
    nodes.set(id, makeNode(id, true));
  }
  for (const id of ['statusDot', 'blockedCount', 'scheduleRow', 'scheduleMode', 'scheduleAllowance', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'domainForm', 'addDomainBtn', 'domainError', 'domainList', 'optionsBtn']) {
    nodes.set(id, makeNode(id, false));
  }

  vm.runInNewContext(code, {
    HTMLInputElement: FakeHTMLInputElement,
    Date,
    document: { getElementById: (id) => nodes.get(id) ?? null, createElement: () => makeNode('') },
    chrome: {
      storage: { local: { get: async () => ({ apertoSettings: { enabled: true, youtube: {}, instagram: {}, blockedDomains: [] } }), set: async () => {} } },
      runtime: { sendMessage: (_m, cb) => cb?.({ ok: true }), openOptionsPage: () => { opened += 1; } },
    },
  });
  await new Promise((r) => setImmediate(r));
  nodes.get('optionsBtn').listeners.click();
  assert.equal(opened, 1);
});

test('options.js manages YouTube/Instagram/domain filter lists with normalization, Commitment Lock guards, and storage.onChanged', async () => {
  const code = fs.readFileSync(path.join(root, 'options.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'options.html'), 'utf8');
  assert.equal(code.includes('.innerHTML'), false, 'options.js must avoid innerHTML');
  assert.ok(code.includes('textContent'));

  const makeNode = (id = '') => ({
    id,
    disabled: false,
    value: '',
    title: '',
    textContent: '',
    className: '',
    style: { display: '' },
    children: [],
    listeners: {},
    classList: { toggle() {} },
    setAttribute() {},
    append(...els) { this.children.push(...els); },
    replaceChildren(...els) { this.children = els; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
  });

  const nodes = new Map();
  const listPrefixes = [
    'ytAllowedChannels',
    'ytBlockedChannels',
    'ytAllowedKeywords',
    'ytBlockedKeywords',
    'igAllowedAccounts',
    'igBlockedAccounts',
    'blockedDomains',
  ];
  for (const id of ['statusDot', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'lockNotice']) {
    assert.ok(html.includes(`id="${id}"`), `Missing #${id} in options.html`);
    nodes.set(id, makeNode(id));
  }
  for (const prefix of listPrefixes) {
    for (const suffix of ['Form', 'Input', 'Add', 'Error', 'List']) {
      const id = `${prefix}${suffix}`;
      assert.ok(html.includes(`id="${id}"`), `Missing #${id} in options.html`);
      nodes.set(id, makeNode(id));
    }
  }

  let stored = {
    enabled: true,
    daemonConnected: false,
    lastSyncedAt: null,
    commitmentLocked: false,
    youtube: {
      allowedChannels: ['MIT OpenCourseWare'],
      blockedChannels: ['DramaChannel'],
      allowedKeywords: ['tutorial'],
      blockedKeywords: ['prank'],
    },
    instagram: {
      allowedAccounts: ['nasa'],
      blockedAccounts: ['spam_acct'],
    },
    blockedDomains: ['tiktok.com'],
  };
  const storageListeners = [];
  const sentMessages = [];

  vm.runInNewContext(code, {
    Date,
    document: {
      getElementById: (id) => nodes.get(id) ?? null,
      createElement: () => makeNode(''),
    },
    chrome: {
      storage: {
        local: {
          get: async () => ({ apertoSettings: stored }),
          set: async (obj) => { stored = obj.apertoSettings; },
        },
        onChanged: {
          addListener: (fn) => storageListeners.push(fn),
        },
      },
      runtime: {
        sendMessage: (msg, cb) => {
          sentMessages.push(msg?.type);
          stored = { ...stored, daemonConnected: true, lastSyncedAt: '2026-12-31T18:00:00.000Z' };
          cb?.({ ok: true, daemonConnected: true });
        },
      },
    },
  });
  await new Promise((r) => setImmediate(r));

  // Add normalized Instagram handle & reject duplicate with different casing/@.
  nodes.get('igBlockedAccountsInput').value = '@@Noisy_User';
  await nodes.get('igBlockedAccountsForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.instagram.blockedAccounts], ['spam_acct', 'noisy_user']);

  nodes.get('igBlockedAccountsInput').value = 'NOISY_USER';
  await nodes.get('igBlockedAccountsForm').listeners.submit({ preventDefault() {} });
  assert.equal(stored.instagram.blockedAccounts.length, 2);
  assert.ok(nodes.get('igBlockedAccountsError').textContent.includes('already in this list'));

  // Add YouTube channel @handle and reject duplicate without @.
  nodes.get('ytAllowedChannelsInput').value = '@3Blue1Brown';
  await nodes.get('ytAllowedChannelsForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.youtube.allowedChannels], ['MIT OpenCourseWare', '@3Blue1Brown']);

  nodes.get('ytAllowedChannelsInput').value = '3blue1brown';
  await nodes.get('ytAllowedChannelsForm').listeners.submit({ preventDefault() {} });
  assert.equal(stored.youtube.allowedChannels.length, 2);

  // Keyword lowercasing & dedupe.
  nodes.get('ytBlockedKeywordsInput').value = '  Stream Highlights ';
  await nodes.get('ytBlockedKeywordsForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.youtube.blockedKeywords], ['prank', 'stream highlights']);

  // Domain normalization.
  nodes.get('blockedDomainsInput').value = 'https://www.reddit.com/r/all';
  await nodes.get('blockedDomainsForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.blockedDomains], ['tiktok.com', 'reddit.com']);

  // Apply Commitment Lock via storage.onChanged: allowlist additions & blocklist removals must be blocked,
  // while tightening (blocklist additions & allowlist removals) remains allowed.
  const lockedSettings = { ...stored, commitmentLocked: true };
  stored = lockedSettings;
  for (const fn of storageListeners) {
    fn({ apertoSettings: { newValue: lockedSettings } }, 'local');
  }
  await new Promise((r) => setImmediate(r));

  assert.equal(nodes.get('lockBadge').style.display, 'inline-block');
  assert.equal(nodes.get('lockNotice').style.display, 'block');
  assert.equal(nodes.get('ytAllowedChannelsInput').disabled, true);
  assert.equal(nodes.get('ytAllowedChannelsAdd').disabled, true);
  assert.equal(nodes.get('igAllowedAccountsInput').disabled, true);
  assert.equal(nodes.get('ytBlockedChannelsList').children[0].children[1].disabled, true);
  assert.equal(nodes.get('blockedDomainsList').children[0].children[1].disabled, true);

  // Programmatic guard rejects adding to allowlist under lock.
  nodes.get('ytAllowedKeywordsInput').value = 'music';
  await nodes.get('ytAllowedKeywordsForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.youtube.allowedKeywords], ['tutorial']);
  assert.ok(nodes.get('ytAllowedKeywordsError').textContent.includes('Commitment Lock'));

  // Programmatic guard rejects removing from blocklist under lock.
  await nodes.get('ytBlockedChannelsList').children[0].children[1].listeners.click();
  assert.deepEqual([...stored.youtube.blockedChannels], ['DramaChannel']);
  assert.ok(nodes.get('ytBlockedChannelsError').textContent.includes('Commitment Lock'));

  // Tightening under lock IS allowed: remove from allowlist + add to blocklist.
  await nodes.get('igAllowedAccountsList').children[0].children[1].listeners.click();
  assert.deepEqual([...stored.instagram.allowedAccounts], []);

  nodes.get('ytBlockedChannelsInput').value = '@more_noise';
  await nodes.get('ytBlockedChannelsForm').listeners.submit({ preventDefault() {} });
  assert.deepEqual([...stored.youtube.blockedChannels], ['DramaChannel', '@more_noise']);

  // Daemon sync button updates header status.
  assert.ok(sentMessages.includes('APERTO_PUSH_POLICY'), 'List edits should push policy to daemon');
  nodes.get('syncBtn').listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.equal(nodes.get('daemonBadge').textContent, 'Daemon Connected');
  assert.ok(nodes.get('syncMeta').textContent.includes('Connected to local daemon'));
});

test('popup.js and options.js surface daemon 403 Commitment Lock rejections and reload rolled-back state', async () => {
  // Popup 403 rollback test
  {
    const code = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
    class FakeHTMLInputElement {}
    const makeNode = (id, isInput = false) => Object.assign(isInput ? new FakeHTMLInputElement() : {}, {
      id, checked: false, disabled: false, value: '', title: '', textContent: '', className: '',
      style: { display: '' }, children: [], listeners: {},
      classList: { toggle() {} }, setAttribute() {},
      append(...els) { this.children.push(...els); },
      replaceChildren(...els) { this.children = els; },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
    });
    const nodes = new Map();
    for (const id of ['enabled', 'ytBlockSite', 'ytShorts', 'ytHome', 'ytRecs', 'ytAuto', 'igBlockSite', 'igReels', 'igExplore', 'igSuggested', 'domainInput']) {
      nodes.set(id, makeNode(id, true));
    }
    for (const id of ['statusDot', 'blockedCount', 'scheduleRow', 'scheduleMode', 'scheduleAllowance', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'domainForm', 'addDomainBtn', 'domainError', 'domainList', 'optionsBtn']) {
      nodes.set(id, makeNode(id, false));
    }
    const authoritative = {
      enabled: true, daemonConnected: true, lastSyncedAt: '2026-12-31T18:00:00.000Z',
      commitmentLocked: true, youtube: { blockShorts: true }, instagram: { blockReels: true },
      blockedDomains: ['tiktok.com'],
    };
    let stored = { ...authoritative, commitmentLocked: false };
    vm.runInNewContext(code, {
      HTMLInputElement: FakeHTMLInputElement,
      Date,
      document: { getElementById: (id) => nodes.get(id) ?? null, createElement: () => makeNode('') },
      chrome: {
        storage: {
          local: {
            get: async () => ({ apertoSettings: stored }),
            set: async (obj) => { stored = obj.apertoSettings; },
          },
        },
        runtime: {
          sendMessage: (msg, cb) => {
            if (msg?.type === 'APERTO_PUSH_POLICY') {
              stored = authoritative; // simulate background rollback via syncFromDaemon
              cb?.({ ok: false, status: 403, locked: true, error: 'Commitment Lock is active on daemon.' });
            }
          },
        },
      },
    });
    await new Promise((r) => setImmediate(r));
    await nodes.get('domainList').children[0].children[1].listeners.click();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual([...stored.blockedDomains], ['tiktok.com']);
    assert.equal(stored.commitmentLocked, true);
    assert.ok(nodes.get('domainError').textContent.includes('Commitment Lock'));
    assert.ok(nodes.get('syncMeta').textContent.includes('Commitment Lock'));
  }

  // Options 403 rollback test
  {
    const code = fs.readFileSync(path.join(root, 'options.js'), 'utf8');
    const makeNode = (id = '') => ({
      id, disabled: false, value: '', title: '', textContent: '', className: '',
      style: { display: '' }, children: [], listeners: {},
      classList: { toggle() {} }, setAttribute() {},
      append(...els) { this.children.push(...els); },
      replaceChildren(...els) { this.children = els; },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
    });
    const nodes = new Map();
    for (const id of ['statusDot', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'lockNotice']) {
      nodes.set(id, makeNode(id));
    }
    for (const prefix of ['ytAllowedChannels', 'ytBlockedChannels', 'ytAllowedKeywords', 'ytBlockedKeywords', 'igAllowedAccounts', 'igBlockedAccounts', 'blockedDomains']) {
      for (const suffix of ['Form', 'Input', 'Add', 'Error', 'List']) {
        nodes.set(`${prefix}${suffix}`, makeNode(`${prefix}${suffix}`));
      }
    }
    const authoritative = {
      enabled: true, daemonConnected: true, lastSyncedAt: '2026-12-31T18:00:00.000Z',
      commitmentLocked: true,
      youtube: { allowedChannels: [], blockedChannels: ['Drama'], allowedKeywords: [], blockedKeywords: [] },
      instagram: { allowedAccounts: [], blockedAccounts: [] },
      blockedDomains: ['tiktok.com'],
    };
    let stored = { ...authoritative, commitmentLocked: false };
    vm.runInNewContext(code, {
      Date,
      document: { getElementById: (id) => nodes.get(id) ?? null, createElement: () => makeNode('') },
      chrome: {
        storage: {
          local: {
            get: async () => ({ apertoSettings: stored }),
            set: async (obj) => { stored = obj.apertoSettings; },
          },
          onChanged: { addListener() {} },
        },
        runtime: {
          sendMessage: (msg, cb) => {
            if (msg?.type === 'APERTO_PUSH_POLICY') {
              stored = authoritative;
              cb?.({ ok: false, status: 403, locked: true, error: 'Commitment Lock is active on daemon.' });
            }
          },
        },
      },
    });
    await new Promise((r) => setImmediate(r));
    await nodes.get('ytBlockedChannelsList').children[0].children[1].listeners.click();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual([...stored.youtube.blockedChannels], ['Drama']);
    assert.equal(stored.commitmentLocked, true);
    assert.ok(nodes.get('ytBlockedChannelsError').textContent.includes('Commitment Lock'));
    assert.ok(nodes.get('syncMeta').textContent.includes('Commitment Lock'));
  }
});

test('popup.js wires +5m/+15m allowance consume buttons and disables them when offline or exhausted', async () => {
  const code = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
  class FakeHTMLInputElement {}
  const makeNode = (id, isInput = false) => Object.assign(isInput ? new FakeHTMLInputElement() : {}, {
    id, checked: false, disabled: false, value: '', title: '', textContent: '', className: '',
    style: { display: '' }, children: [], listeners: {},
    classList: { toggle() {} }, setAttribute() {},
    append(...els) { this.children.push(...els); },
    replaceChildren(...els) { this.children = els; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
  });
  const nodes = new Map();
  for (const id of ['enabled', 'ytBlockSite', 'ytShorts', 'ytHome', 'ytRecs', 'ytAuto', 'igBlockSite', 'igReels', 'igExplore', 'igSuggested', 'domainInput']) {
    nodes.set(id, makeNode(id, true));
  }
  for (const id of ['statusDot', 'blockedCount', 'scheduleRow', 'scheduleMode', 'scheduleAllowance', 'consume5Btn', 'consume15Btn', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'domainForm', 'addDomainBtn', 'domainError', 'domainList', 'optionsBtn']) {
    nodes.set(id, makeNode(id, false));
  }
  let stored = {
    enabled: true,
    daemonConnected: true,
    lastSyncedAt: '2026-12-31T18:00:00.000Z',
    commitmentLocked: false,
    youtube: { blockShorts: true },
    instagram: { blockReels: true },
    blockedDomains: ['tiktok.com'],
    schedule: { activeMode: 'recreation', restrictionsActive: false, allowanceRemainingMinutes: 5, dailyLimitMinutes: 30, usedMinutes: 25 },
  };
  const messages = [];
  vm.runInNewContext(code, {
    HTMLInputElement: FakeHTMLInputElement,
    Date,
    document: { getElementById: (id) => nodes.get(id) ?? null, createElement: () => makeNode('') },
    chrome: {
      storage: {
        local: {
          get: async () => ({ apertoSettings: stored }),
          set: async (obj) => { stored = obj.apertoSettings; },
        },
      },
      runtime: {
        sendMessage: (msg, cb) => {
          messages.push(msg);
          if (msg?.type === 'APERTO_CONSUME_ALLOWANCE') {
            const nextRem = Math.max(0, stored.schedule.allowanceRemainingMinutes - msg.minutes);
            stored = {
              ...stored,
              schedule: { ...stored.schedule, activeMode: nextRem === 0 ? 'focus' : 'recreation', restrictionsActive: nextRem === 0, allowanceRemainingMinutes: nextRem, usedMinutes: stored.schedule.usedMinutes + msg.minutes },
            };
            cb?.({ ok: true, daemonConnected: true, schedule: stored.schedule });
          }
        },
      },
    },
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(nodes.get('consume5Btn').disabled, false);
  assert.equal(nodes.get('consume15Btn').disabled, false);
  assert.equal(nodes.get('scheduleRow').style.display, 'grid');

  nodes.get('consume5Btn').listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual({ ...messages[0] }, { type: 'APERTO_CONSUME_ALLOWANCE', minutes: 5 });
  assert.equal(nodes.get('scheduleAllowance').textContent, '0/30m left');
  assert.equal(nodes.get('scheduleMode').textContent, 'Mode: Focus');
  assert.equal(nodes.get('consume5Btn').disabled, true, 'Buttons must disable once allowance reaches 0');
  assert.equal(nodes.get('consume15Btn').disabled, true);
  assert.match(nodes.get('syncMeta').textContent, /Logged 5m — 0\/30m left/);
});

test('options.js exports policy JSON, normalizes daemon-format imports, and blocks weakening imports under Commitment Lock', async () => {
  const code = fs.readFileSync(path.join(root, 'options.js'), 'utf8');
  const makeNode = (id = '') => ({
    id, disabled: false, value: '', title: '', textContent: '', className: '',
    href: '', download: '',
    style: { display: '', color: '' }, children: [], listeners: {},
    classList: { toggle() {} }, setAttribute() {}, click() { this.clicked = true; },
    append(...els) { this.children.push(...els); },
    replaceChildren(...els) { this.children = els; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
  });
  const nodes = new Map();
  for (const id of ['statusDot', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'lockNotice', 'exportPolicyBtn', 'importPolicyInput', 'policyIoNotice']) {
    nodes.set(id, makeNode(id));
  }
  for (const prefix of ['ytAllowedChannels', 'ytBlockedChannels', 'ytAllowedKeywords', 'ytBlockedKeywords', 'igAllowedAccounts', 'igBlockedAccounts', 'blockedDomains']) {
    for (const suffix of ['Form', 'Input', 'Add', 'Error', 'List']) {
      nodes.set(`${prefix}${suffix}`, makeNode(`${prefix}${suffix}`));
    }
  }
  let stored = {
    enabled: true, daemonConnected: true, lastSyncedAt: null, commitmentLocked: false,
    youtube: { blockEntireSite: false, blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true, allowedChannels: ['3Blue1Brown'], blockedChannels: ['Drama'], allowedKeywords: ['tutorial'], blockedKeywords: ['prank'] },
    instagram: { blockEntireSite: false, blockReels: true, blockExplore: true, hideSuggested: true, hideSuggestedPosts: true, allowedAccounts: ['nasa'], blockedAccounts: ['spam'] },
    blockedDomains: ['tiktok.com'],
  };
  let pushed = null;
  let exportedText = '';
  class FakeBlob {
    constructor(parts) { exportedText = parts.join(''); }
  }
  vm.runInNewContext(code, {
    Date,
    Blob: FakeBlob,
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
    document: { getElementById: (id) => nodes.get(id) ?? null, createElement: () => makeNode('') },
    chrome: {
      storage: {
        local: {
          get: async () => ({ apertoSettings: stored }),
          set: async (obj) => { stored = obj.apertoSettings; },
        },
        onChanged: { addListener() {} },
      },
      runtime: {
        sendMessage: (msg, cb) => {
          if (msg?.type === 'APERTO_PUSH_POLICY') {
            pushed = msg.settings;
            cb?.({ ok: true, daemonConnected: true });
          }
        },
      },
    },
  });
  await new Promise((r) => setImmediate(r));

  // 1. Export produces normalized schema with hideSuggestedPosts parity.
  nodes.get('exportPolicyBtn').listeners.click();
  const exported = JSON.parse(exportedText);
  assert.equal(exported.schema, 'aperto-extension-policy/v1');
  assert.equal(exported.instagram.hideSuggested, true);
  assert.equal(exported.instagram.hideSuggestedPosts, true);
  assert.deepEqual([...exported.blockedDomains], ['tiktok.com']);
  assert.match(nodes.get('policyIoNotice').textContent, /exported/i);

  // 2. Invalid JSON rejected cleanly without mutating state.
  await nodes.get('importPolicyInput').listeners.change({ target: { value: 'x', files: [{ text: async () => '{bad' }] } });
  assert.match(nodes.get('policyIoNotice').textContent, /Invalid JSON/i);
  assert.deepEqual([...stored.blockedDomains], ['tiktok.com']);

  // 3. Valid daemon-format import normalizes domains/handles and pushes to daemon.
  const importPayload = JSON.stringify({
    enabled: true,
    youtube: { blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true, blockedChannels: ['Drama', ' Noise '] },
    instagram: { blockReels: true, blockExplore: true, hideSuggestedPosts: false, blockedAccounts: ['@Spam', 'BadGuy'] },
    blockedDomains: ['https://www.tiktok.com/', '*.Reddit.com'],
  });
  await nodes.get('importPolicyInput').listeners.change({ target: { value: 'x', files: [{ text: async () => importPayload }] } });
  assert.deepEqual([...stored.blockedDomains], ['tiktok.com', 'reddit.com']);
  assert.deepEqual([...stored.instagram.blockedAccounts], ['spam', 'badguy']);
  assert.equal(stored.instagram.hideSuggested, false);
  assert.equal(stored.instagram.hideSuggestedPosts, false);
  assert.ok(pushed);

  // 4. Under Commitment Lock, weakening import is rejected locally.
  stored = { ...stored, commitmentLocked: true };
  const lockedNodes = new Map();
  for (const id of ['statusDot', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'lockNotice', 'exportPolicyBtn', 'importPolicyInput', 'policyIoNotice']) {
    lockedNodes.set(id, makeNode(id));
  }
  for (const prefix of ['ytAllowedChannels', 'ytBlockedChannels', 'ytAllowedKeywords', 'ytBlockedKeywords', 'igAllowedAccounts', 'igBlockedAccounts', 'blockedDomains']) {
    for (const suffix of ['Form', 'Input', 'Add', 'Error', 'List']) {
      lockedNodes.set(`${prefix}${suffix}`, makeNode(`${prefix}${suffix}`));
    }
  }
  vm.runInNewContext(code, {
    Date,
    Blob: FakeBlob,
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
    document: { getElementById: (id) => lockedNodes.get(id) ?? null, createElement: () => makeNode('') },
    chrome: {
      storage: {
        local: {
          get: async () => ({ apertoSettings: stored }),
          set: async (obj) => { stored = obj.apertoSettings; },
        },
        onChanged: { addListener() {} },
      },
      runtime: { sendMessage() {} },
    },
  });
  await new Promise((r) => setImmediate(r));
  await lockedNodes.get('importPolicyInput').listeners.change({
    target: { value: 'x', files: [{ text: async () => JSON.stringify({ enabled: true, blockedDomains: ['tiktok.com'] }) }] },
  });
  assert.match(lockedNodes.get('policyIoNotice').textContent, /Commitment Lock/i);
  assert.deepEqual([...stored.blockedDomains], ['tiktok.com', 'reddit.com']);
});

test('manifest.json injects content-sites.js across all declared distracting host_permissions', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const siteScript = manifest.content_scripts.find((cs) => cs.js?.includes('content-sites.js'));
  assert.ok(siteScript, 'content-sites.js content_scripts entry must exist');
  for (const domain of ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com', 'reddit.com', 'x.com', 'twitter.com']) {
    const pattern = `*://*.${domain}/*`;
    assert.ok(manifest.host_permissions.includes(pattern), `host_permissions missing ${pattern}`);
    assert.ok(siteScript.matches.includes(pattern), `content-sites.js matches missing ${pattern}`);
  }
});

test('options.js validates loopback daemon URL, saves/resets endpoint, and renders health diagnostics', async () => {
  const code = fs.readFileSync(path.join(root, 'options.js'), 'utf8');
  const makeNode = (id = '') => ({
    id, disabled: false, value: '', title: '', textContent: '', className: '',
    style: { display: '', color: '' }, children: [], listeners: {},
    classList: { toggle() {} }, setAttribute() {},
    append(...els) { this.children.push(...els); },
    replaceChildren(...els) { this.children = els; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
  });
  const nodes = new Map();
  for (const id of [
    'statusDot', 'daemonBadge', 'lockBadge', 'syncBtn', 'syncMeta', 'lockNotice',
    'exportPolicyBtn', 'importPolicyInput', 'policyIoNotice',
    'daemonUrlForm', 'daemonUrlInput', 'saveDaemonUrlBtn', 'checkDaemonHealthBtn',
    'resetDaemonUrlBtn', 'daemonHealthNotice',
  ]) {
    nodes.set(id, makeNode(id));
  }
  for (const prefix of ['ytAllowedChannels', 'ytBlockedChannels', 'ytAllowedKeywords', 'ytBlockedKeywords', 'igAllowedAccounts', 'igBlockedAccounts', 'blockedDomains']) {
    for (const suffix of ['Form', 'Input', 'Add', 'Error', 'List']) {
      nodes.set(`${prefix}${suffix}`, makeNode(`${prefix}${suffix}`));
    }
  }
  let stored = {
    enabled: true,
    daemonUrl: 'http://127.0.0.1:47321',
    daemonConnected: false,
    commitmentLocked: false,
    youtube: { allowedChannels: [], blockedChannels: [], allowedKeywords: [], blockedKeywords: [] },
    instagram: { allowedAccounts: [], blockedAccounts: [] },
    blockedDomains: [],
  };
  const sent = [];
  vm.runInNewContext(code, {
    Date,
    URL,
    document: { getElementById: (id) => nodes.get(id) ?? null, createElement: () => makeNode('') },
    chrome: {
      storage: {
        local: {
          get: async () => ({ apertoSettings: stored }),
          set: async (obj) => { stored = obj.apertoSettings; },
        },
        onChanged: { addListener() {} },
      },
      runtime: {
        sendMessage: (msg, cb) => {
          sent.push(msg);
          if (msg?.type === 'APERTO_SYNC_DAEMON') {
            stored = { ...stored, daemonConnected: true, lastSyncedAt: '2027-01-01T00:00:00.000Z' };
            cb?.({ ok: true, daemonConnected: true });
          } else if (msg?.type === 'APERTO_CHECK_DAEMON_HEALTH') {
            cb?.({
              ok: true,
              daemonUrl: msg.daemonUrl,
              latencyMs: 4,
              health: {
                service: 'aperto-daemon',
                version: '0.9.0',
                os: 'windows',
                arch: 'aarch64',
                enforcementEnabled: true,
                commitmentLocked: false,
              },
            });
          }
        },
      },
    },
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(nodes.get('daemonUrlInput').value, 'http://127.0.0.1:47321');

  // 1. Reject non-loopback URL.
  nodes.get('daemonUrlInput').value = 'https://evil.example.com:47321';
  await nodes.get('daemonUrlForm').listeners.submit({ preventDefault() {} });
  assert.match(nodes.get('daemonHealthNotice').textContent, /127\.0\.0\.1|http:/i);
  assert.equal(stored.daemonUrl, 'http://127.0.0.1:47321');

  // 2. Accept custom loopback port, normalize trailing slash, persist, and trigger sync.
  nodes.get('daemonUrlInput').value = 'http://127.0.0.1:47999/ignored';
  await nodes.get('daemonUrlForm').listeners.submit({ preventDefault() {} });
  await new Promise((r) => setImmediate(r));
  assert.equal(stored.daemonUrl, 'http://127.0.0.1:47999');
  assert.equal(nodes.get('daemonUrlInput').value, 'http://127.0.0.1:47999');
  assert.ok(sent.some((m) => m.type === 'APERTO_SYNC_DAEMON'));
  assert.equal(nodes.get('daemonBadge').textContent, 'Daemon Connected');

  // 3. Test Health button renders daemon metadata safely.
  nodes.get('checkDaemonHealthBtn').listeners.click();
  await new Promise((r) => setImmediate(r));
  const notice = nodes.get('daemonHealthNotice').textContent;
  assert.match(notice, /Healthy \(http:\/\/127\.0\.0\.1:47999\)/);
  assert.match(notice, /v0\.9\.0/);
  assert.match(notice, /windows\/aarch64/);
  assert.match(notice, /4ms/);

  // 4. Reset Default restores port 47321.
  await nodes.get('resetDaemonUrlBtn').listeners.click();
  assert.equal(stored.daemonUrl, 'http://127.0.0.1:47321');
  assert.equal(nodes.get('daemonUrlInput').value, 'http://127.0.0.1:47321');
});
