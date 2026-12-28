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
  assert.match(appJs, /<span>\$\{escapeHtml\(a\)\}<\/span>/);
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
