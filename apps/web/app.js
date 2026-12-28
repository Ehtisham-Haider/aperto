function detectPlatform() {
  const ua = navigator.userAgent.toLowerCase();
  const platform = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  const isArm = ua.includes('arm64') || ua.includes('aarch64') || navigator.userAgentData?.architecture === 'arm';

  if (ua.includes('android')) return { label: 'Android', channel: 'Phase 4 Kotlin Client (use MV3 extension on desktop today)' };
  if (/iphone|ipad|ipod/.test(ua)) return { label: 'iOS', channel: 'Phase 6 Screen Time Client' };
  if (platform.includes('win') || ua.includes('windows')) {
    return {
      label: isArm ? 'Windows ARM64' : 'Windows x64',
      channel: 'Browser Extension (MV3) available now • Native Tauri 2 installer in Phase 3',
    };
  }
  if (platform.includes('mac') || ua.includes('mac os')) {
    return {
      label: isArm ? 'macOS (Apple Silicon)' : 'macOS (Intel)',
      channel: 'Browser Extension (MV3) available now • Native LaunchDaemon agent in Phase 5',
    };
  }
  if (platform.includes('linux') || ua.includes('linux')) {
    return {
      label: isArm ? 'Linux ARM64' : 'Linux x64',
      channel: 'Browser Extension (MV3) available now • Native systemd helper in Phase 5',
    };
  }
  return { label: 'Desktop / Web', channel: 'Browser Extension (MV3) available now' };
}

function classifySample(text) {
  const lower = text.toLowerCase();
  if (lower.includes('/shorts/') || lower.includes('short')) {
    return { decision: 'block', reason: 'YouTube Shorts are blocked while full videos remain controllable', rule: 'youtube.blockShorts', confidence: '100%' };
  }
  if (lower.includes('/reels/') || lower.includes('/reel/')) {
    return { decision: 'block', reason: 'Instagram Reels are blocked while DMs and allowed profiles stay accessible', rule: 'instagram.blockReels', confidence: '100%' };
  }
  if (lower.includes('direct/inbox')) {
    return { decision: 'allow', reason: 'Non-Reels Instagram messaging remains accessible', rule: 'instagram.allowMessages', confidence: '90%' };
  }
  if (lower.includes('twitch.tv') || lower.includes('gameplay') || lower.includes('netflix.com')) {
    return { decision: 'block', reason: 'Matches blocked entertainment/gaming category', rule: 'category.entertainment_gaming', confidence: '95%' };
  }
  if (lower.includes('tutorial') || lower.includes('rust') || lower.includes('course') || lower.includes('lecture') || lower.includes('docs')) {
    return { decision: 'allow', reason: 'Matches goal-aligned programming/education keywords', rule: 'youtube.allowedKeywords', confidence: '92%' };
  }
  return { decision: 'friction', reason: 'Insufficient local metadata — pause prompt applies before opening', rule: 'policy.fallbackDecision', confidence: '45%' };
}

const detected = detectPlatform();
const detectedEl = document.getElementById('detectedPlatformText');
const recEl = document.getElementById('downloadRecommendation');
const dlBtn = document.getElementById('primaryDownloadBtn');
if (detectedEl) detectedEl.innerHTML = `Detected: <strong>${detected.label}</strong> — ${detected.channel}`;
if (recEl) recEl.innerHTML = `Detected <strong>${detected.label}</strong>. ${detected.channel}.`;
if (dlBtn) dlBtn.textContent = `Get Aperto for ${detected.label}`;

const input = document.getElementById('demoInput');
const result = document.getElementById('demoResult');

function renderDemo(val) {
  if (!result) return;
  const res = classifySample(val);
  const badgeClass = res.decision === 'allow' ? 'badge-allow' : res.decision === 'block' ? 'badge-block' : 'badge-friction';
  result.innerHTML = `
    <span class="badge ${badgeClass}">${res.decision}</span>
    <div style="font-weight:600;margin-bottom:4px;">${res.reason}</div>
    <div style="font-size:13px;color:#475569;">Rule: <code>${res.rule}</code> • Confidence: ${res.confidence} • Local heuristic</div>
  `;
}

input?.addEventListener('input', (e) => renderDemo(e.target.value));
document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const sample = chip.getAttribute('data-sample') || '';
    if (input) input.value = sample;
    renderDemo(sample);
  });
});
