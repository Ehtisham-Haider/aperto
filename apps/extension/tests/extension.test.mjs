import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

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
  assert.ok(src.includes('daemonConnected: false'));
});
