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
          get: (_key, cb) => cb({ apertoSettings: settings }),
        },
        onChanged: {
          addListener: () => {},
        },
      },
      runtime: {
        sendMessage: (msg) => messages.push(msg),
      },
    },
  };

  return { sandbox, elements, appended, messages };
}

test('MV3 manifest references existing scripts and popup with daemon loopback permission', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.host_permissions.includes('http://127.0.0.1/*'));
  assert.ok(manifest.permissions.includes('alarms'));
  assert.ok(fs.existsSync(path.join(root, manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(root, manifest.action.default_popup)));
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
  assert.ok(src.includes('127.0.0.1:47321/api/v1/policy'));
  assert.ok(src.includes('127.0.0.1:47321/api/v1/analytics/event'));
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
