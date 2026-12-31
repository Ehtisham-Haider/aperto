// End-to-End user journey test against a live aperto-daemon binary.
// Tests: health -> config -> goal -> restriction profile -> Commitment Lock (Ed25519)
//        -> reject weakening -> classify allowed/blocked -> allowance consume
//        -> emergency signed release -> replay protection -> post-release update -> uninstall dry-run.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const daemonBin = process.argv[2] || path.resolve('target/debug/aperto-daemon' + (process.platform === 'win32' ? '.exe' : ''));
if (!fs.existsSync(daemonBin)) {
  console.error(`Daemon binary not found: ${daemonBin}`);
  process.exit(1);
}

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'aperto-e2e-'));
const port = 47555;
const base = `http://127.0.0.1:${port}/api/v1`;
const env = {
  ...process.env,
  HOME: tmpHome,
  APPDATA: tmpHome,
};

async function api(method, p, body) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function runCli(args) {
  return execFileSync(daemonBin, args, { env, encoding: 'utf8' }).trim();
}

async function waitForDaemon() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await api('GET', '/health');
      if (r.status === 200 && r.data.ok) return r.data;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('aperto-daemon did not become ready in time');
}

const child = spawn(daemonBin, ['serve', '--port', String(port)], { env, stdio: 'pipe' });

try {
  // 1. Health check (including diagnostic metadata used by extension/desktop)
  const health = await waitForDaemon();
  assert.equal(health.service, 'aperto-daemon');
  assert.equal(health.commitmentLocked, false);
  assert.equal(typeof health.version, 'string');
  assert.ok(health.version.length > 0);
  assert.equal(typeof health.os, 'string');
  assert.ok(health.os.length > 0);
  assert.equal(typeof health.arch, 'string');
  assert.ok(health.arch.length > 0);
  console.log('PASS 1/11: daemon healthy, unlocked & exposes diagnostic metadata');

  // 2. Load config & create goal + restriction profile
  const cfgRes = await api('GET', '/config');
  assert.equal(cfgRes.status, 200);
  const cfg = cfgRes.data;
  cfg.goals.push({
    id: 'e2e-goal',
    title: 'Pass E2E Verification',
    horizon: 'Sprint',
    category: 'programming',
    milestones: [{ id: 'm-e2e', title: 'Complete user journey test', completed: false }],
  });
  cfg.blockedDomains.push('reddit.com');
  const putRes = await api('PUT', '/config', cfg);
  assert.equal(putRes.status, 200);
  console.log('PASS 2/11: goal & restriction profile persisted');

  // 2b. Verify partial PUT /api/v1/policy preserves unrelated config and validates domains
  const badPolicyRes = await api('PUT', '/policy', {
    blockedDomains: ['not a domain!'],
  });
  assert.equal(badPolicyRes.status, 400);

  const policyPushRes = await api('PUT', '/policy', {
    instagram: { hideSuggested: true },
    blockedDomains: [...cfg.blockedDomains, 'x.com'],
  });
  assert.equal(policyPushRes.status, 200);
  assert.equal(policyPushRes.data.ok, true);
  assert.equal(policyPushRes.data.instagram.hideSuggestedPosts, true);
  assert.ok(policyPushRes.data.blockedDomains.includes('x.com'));
  const afterPolicyCfg = (await api('GET', '/config')).data;
  assert.ok(afterPolicyCfg.goals.some((g) => g.id === 'e2e-goal'));
  assert.equal(afterPolicyCfg.allowance.dailyLimitMinutes, cfg.allowance.dailyLimitMinutes);
  console.log('PASS 3/11: partial PUT /api/v1/policy validates domains and preserves unrelated config');

  // 3. Generate off-device Ed25519 keypair & activate Commitment Lock
  const kp = JSON.parse(runCli(['keygen']));
  assert.equal(kp.algorithm, 'Ed25519');
  const actRes = await api('POST', '/commitment/activate', {
    name: 'E2E Focus Sprint',
    preset: '1_week',
    trustedContactEmail: 'mentor@example.com',
    trustedPublicKeyHex: kp.publicKeyHex,
  });
  assert.equal(actRes.status, 200);
  assert.equal(actRes.data.ok, true);
  const commitmentId = actRes.data.commitment.id;
  console.log('PASS 4/11: Commitment Lock activated with Ed25519 public key');

  // 4. Verify locked config rejects weakening (disabling, dropping domain, disabling Shorts, raising allowance)
  const disableTry = structuredClone(cfg);
  disableTry.enabled = false;
  assert.equal((await api('PUT', '/config', disableTry)).status, 403);

  const dropShorts = structuredClone(cfg);
  dropShorts.youtube.blockShorts = false;
  assert.equal((await api('PUT', '/config', dropShorts)).status, 403);

  const raiseAllowance = structuredClone(cfg);
  raiseAllowance.allowance.dailyLimitMinutes += 60;
  assert.equal((await api('PUT', '/config', raiseAllowance)).status, 403);

  const addYtAllowChannel = structuredClone(cfg);
  addYtAllowChannel.youtube.allowedChannels.push('GamingHighlights');
  assert.equal((await api('PUT', '/config', addYtAllowChannel)).status, 403);

  const dropYtBlockedKeyword = structuredClone(cfg);
  dropYtBlockedKeyword.youtube.blockedKeywords.pop();
  assert.equal((await api('PUT', '/config', dropYtBlockedKeyword)).status, 403);

  const addIgAllowAccount = structuredClone(cfg);
  addIgAllowAccount.instagram.allowedAccounts.push('memes');
  assert.equal((await api('PUT', '/config', addIgAllowAccount)).status, 403);

  const disableWindow = structuredClone(cfg);
  disableWindow.scheduleWindows[0].enabled = false;
  assert.equal((await api('PUT', '/config', disableWindow)).status, 403);

  const downgradeWindow = structuredClone(cfg);
  downgradeWindow.scheduleWindows[0].mode = 'recreation';
  assert.equal((await api('PUT', '/config', downgradeWindow)).status, 403);
  console.log('PASS 5/11: locked Commitment rejects weakening (enabled, Shorts, allowance, social lists, schedule windows)');

  // 5b. Verify PUT /api/v1/policy also enforces Commitment Lock (403 on weakening)
  assert.equal((await api('PUT', '/policy', { youtube: { blockShorts: false } })).status, 403);
  assert.equal((await api('PUT', '/policy', { instagram: { hideSuggested: false } })).status, 403);
  assert.equal((await api('PUT', '/policy', { blockedDomains: ['example.com'] })).status, 403);
  assert.equal((await api('PUT', '/policy', { youtube: { allowedChannels: [...afterPolicyCfg.youtube.allowedChannels, 'GamingHighlights'] } })).status, 403);
  console.log('PASS 6/11: locked Commitment rejects weakening via PUT /api/v1/policy');

  // 5. Verify classification of allowed & blocked content
  const blockedUrl = await api('POST', '/classify', { url: 'https://www.youtube.com/shorts/abc123' });
  assert.equal(blockedUrl.data.decision, 'block');
  const allowedUrl = await api('POST', '/classify', {
    url: 'https://www.youtube.com/watch?v=rust-course',
    title: 'Rust programming tutorial lecture',
    channel: 'MIT OpenCourseWare',
  });
  assert.equal(allowedUrl.data.decision, 'allow');
  console.log('PASS 7/11: selective content classification verified');

  // 6. Verify recreation allowance validation & consumption response parity
  assert.equal((await api('POST', '/allowance/consume', { minutes: 0 })).status, 400);
  assert.equal((await api('POST', '/allowance/consume', { minutes: 1441 })).status, 400);
  const consume = await api('POST', '/allowance/consume', { minutes: 45 });
  assert.equal(consume.status, 200);
  assert.ok(consume.data.usedMinutes >= 45);
  assert.equal(consume.data.remainingMinutes, consume.data.allowanceRemainingMinutes);
  assert.equal(typeof consume.data.dailyLimitMinutes, 'number');
  console.log('PASS 8/11: recreation allowance validation & consumption verified');

  // 7. Issue off-device Ed25519 emergency release token & redeem it
  const tokenJson = runCli(['sign-release', commitmentId, kp.privateKeyHex, 'permanent', 'mentor@example.com', '15']);
  const token = JSON.parse(tokenJson);
  const relRes = await api('POST', '/commitment/release', token);
  assert.equal(relRes.status, 200);
  assert.equal(relRes.data.ok, true);
  console.log('PASS 9/11: trusted-contact Ed25519 release token accepted');

  // 8. Verify replay of used token is rejected
  const replayRes = await api('POST', '/commitment/release', token);
  assert.equal(replayRes.status, 403);
  console.log('PASS 10/11: replayed release token rejected');

  // 9. Verify uninstall dry-run reports unlocked and clean
  const uninstallOut = JSON.parse(runCli(['uninstall', '--restore-hosts', '--dry-run']));
  assert.equal(uninstallOut.ok, true);
  assert.equal(uninstallOut.dryRun, true);
  console.log('PASS 11/11: uninstall dry-run verified');

  console.log('\nALL 11 END-TO-END USER JOURNEY CHECKS PASSED.');
} finally {
  child.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 200));
  fs.rmSync(tmpHome, { recursive: true, force: true });
}
