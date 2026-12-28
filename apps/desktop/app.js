const STORAGE_KEY = 'aperto_desktop_state_v1';
const DAEMON_BASE = 'http://127.0.0.1:47321/api/v1';

let daemonStatus = { connected: false, os: null, arch: null, version: null, autoEnforceIntervalSecs: null, hostsFilePath: null, lastScan: null, hostsPreview: null, analytics: null, mediaScan: null };

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function daemonFetch(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${DAEMON_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, status: 0, error: String(err) };
  }
}

async function probeDaemon() {
  const health = await daemonFetch('/health');
  if (health.ok && health.data?.ok) {
    daemonStatus = {
      ...daemonStatus,
      connected: true,
      os: health.data.os,
      arch: health.data.arch,
      version: health.data.version,
      autoEnforceIntervalSecs: health.data.autoEnforceIntervalSecs ?? null,
      hostsFilePath: health.data.hostsFilePath,
    };
    const cfg = await daemonFetch('/config');
    if (cfg.ok && cfg.data) {
      if (Array.isArray(cfg.data.blockedDomains)) {
        state.blockedWebsites = cfg.data.blockedDomains;
      }
      if (cfg.data.youtube) state.youtube = { ...state.youtube, ...cfg.data.youtube };
      if (cfg.data.instagram) state.instagram = { ...state.instagram, ...cfg.data.instagram };
      if (cfg.data.allowance) {
        state.allowance.usedMinutes = cfg.data.allowance.usedMinutes ?? state.allowance.usedMinutes;
        state.allowance.limitMinutes = cfg.data.allowance.dailyLimitMinutes ?? state.allowance.limitMinutes;
      }
      save();
    }
    const analytics = await daemonFetch('/analytics');
    if (analytics.ok && analytics.data?.ok) {
      daemonStatus.analytics = analytics.data;
    }
  } else {
    daemonStatus.connected = false;
  }
  render();
}

const DEFAULT_STATE = {
  view: 'dashboard',
  streakDays: 14,
  allowance: { usedMinutes: 42, limitMinutes: 120, resetTime: '04:00' },
  goals: [
    {
      id: 'g1',
      title: 'Learn Systems Programming',
      horizon: '2027 Resolution',
      category: 'programming',
      milestones: [
        { id: 'm1', title: 'Complete Rust Ownership & Borrowing', done: true },
        { id: 'm2', title: 'Build local HTTP proxy in Rust', done: false },
      ],
    },
    {
      id: 'g2',
      title: 'Ship Open-Source Project (Aperto)',
      horizon: 'Annual Goal',
      category: 'programming',
      milestones: [
        { id: 'm3', title: 'Publish v0.1.0 core + MV3 extension', done: true },
        { id: 'm4', title: 'Release Windows ARM64 & x64 installers', done: false },
      ],
    },
  ],
  tasks: [
    { id: 't1', goalId: 'g1', title: 'Read Rust Book Chapter 10 (Generics & Traits)', cadence: 'daily', done: false },
    { id: 't2', goalId: 'g2', title: 'Review YouTube Shorts DOM selectors', cadence: 'daily', done: true },
    { id: 't3', goalId: 'g1', title: 'Solve 3 ownership exercises without AI hints', cadence: 'weekly', done: false },
  ],
  youtube: {
    blockShorts: true,
    hideHomeFeed: true,
    hideRecommendations: true,
    disableAutoplay: true,
    allowProgramming: true,
    blockGaming: true,
    allowedChannels: ['MIT OpenCourseWare', '3Blue1Brown', 'Fireship', 'Computerphile'],
  },
  instagram: { blockReels: true, blockExplore: true, hideSuggested: true },
  blockedWebsites: ['twitch.tv', 'netflix.com', 'tiktok.com', 'facebook.com'],
  blockedApps: ['steam.exe (Steam)', 'EpicGamesLauncher.exe (Epic Games)'],
  scheduleMode: 'study',
  commitment: {
    active: true,
    name: '2027 Q1 Focus Sprint',
    preset: '1_month',
    endsAt: '2027-01-27',
    trustedContact: 'mentor@example.com',
    auditLog: ['2026-12-28 19:45 — Commitment activated (1_month)', '2026-12-28 19:45 — Local policy enforcement enabled'],
  },
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_STATE, ...JSON.parse(raw) } : structuredClone(DEFAULT_STATE);
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

async function syncConfigToDaemon() {
  if (!daemonStatus.connected) return;
  const payload = {
    enabled: true,
    goals: state.goals.map((g) => ({
      id: g.id,
      title: g.title,
      horizon: g.horizon,
      category: g.category ?? 'custom',
      milestones: (g.milestones ?? []).map((m) => ({ id: m.id, title: m.title, completed: Boolean(m.done) })),
    })),
    tasks: state.tasks.map((t) => ({
      id: t.id,
      goalId: t.goalId ?? 'g1',
      title: t.title,
      cadence: t.cadence ?? 'daily',
      completed: Boolean(t.done),
    })),
    youtube: {
      blockEntireSite: false,
      blockShorts: Boolean(state.youtube.blockShorts),
      hideHomeFeed: Boolean(state.youtube.hideHomeFeed),
      hideRecommendations: Boolean(state.youtube.hideRecommendations),
      disableAutoplay: Boolean(state.youtube.disableAutoplay),
      blockGaming: Boolean(state.youtube.blockGaming),
      blockEntertainment: true,
      allowEducational: true,
      allowProgramming: Boolean(state.youtube.allowProgramming),
      allowedChannels: state.youtube.allowedChannels ?? [],
      blockedChannels: [],
      allowedKeywords: ['tutorial', 'programming', 'course', 'lecture', 'algorithm', 'rust', 'typescript'],
      blockedKeywords: ['prank', 'reaction', 'drama', 'gameplay', 'stream highlights', 'shorts'],
    },
    instagram: {
      blockEntireSite: false,
      blockReels: Boolean(state.instagram.blockReels),
      blockExplore: Boolean(state.instagram.blockExplore),
      hideSuggestedPosts: Boolean(state.instagram.hideSuggested),
      blockedAccounts: [],
      allowedAccounts: [],
    },
    blockedDomains: state.blockedWebsites ?? [],
    appRules: [
      { id: 'app-steam', name: 'Steam', identifiers: ['steam.exe', 'steam'], category: 'game', decision: 'block' },
      { id: 'app-epic', name: 'Epic Games Launcher', identifiers: ['EpicGamesLauncher.exe'], category: 'game', decision: 'block' },
    ],
    scheduleWindows: [
      {
        id: 'w-focus',
        name: 'Deep Focus Morning',
        mode: state.scheduleMode || 'study',
        daysOfWeek: [1, 2, 3, 4, 5],
        startMinute: 480,
        endMinute: 720,
        allDay: false,
        enabled: true,
      },
    ],
    allowance: {
      dailyLimitMinutes: Number(state.allowance.limitMinutes) || 120,
      usedMinutes: Number(state.allowance.usedMinutes) || 0,
      resetHour: 4,
      resetMinute: 0,
      lastResetKey: new Date().toISOString().slice(0, 10),
    },
    commitment: null,
  };
  await daemonFetch('/config', { method: 'PUT', body: JSON.stringify(payload) });
}

let state = loadState();
function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  syncConfigToDaemon();
}

function renderNav() {
  document.querySelectorAll('#sidebarNav .nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.view);
  });
  const foot = document.getElementById('lockFooter');
  if (foot) {
    foot.innerHTML = state.commitment.active
      ? `<strong>Commitment Lock Active</strong>${state.commitment.name} • Ends ${state.commitment.endsAt}`
      : `<strong style="color:#14B8A6;">Flexible Mode</strong>Local-first • Zero telemetry`;
  }
}

function renderDashboard() {
  const pct = Math.min(100, Math.round((state.allowance.usedMinutes / state.allowance.limitMinutes) * 100));
  const doneTasks = state.tasks.filter((t) => t.done).length;
  return `
    <div class="topbar">
      <div>
        <h1>Focus Dashboard</h1>
        <p>Open to what matters. Closed to the noise.</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <span class="pill ${daemonStatus.connected ? 'pill-teal' : 'pill-danger'}">
          ${daemonStatus.connected ? `● Live Daemon (${escapeHtml(daemonStatus.os)}/${escapeHtml(daemonStatus.arch)})${daemonStatus.autoEnforceIntervalSecs ? ` • Auto ${Number(daemonStatus.autoEnforceIntervalSecs)}s` : ''}` : '○ Standalone Preview (Daemon Offline)'}
        </span>
        <span class="pill ${state.commitment.active ? 'pill-amber' : 'pill-teal'}">
          ${state.commitment.active ? '🔒 Commitment Lock • Active' : 'Open Policy Mode'}
        </span>
      </div>
    </div>
    <div class="grid-3">
      <div class="card">
        <div class="kpi-label">Active Streak</div>
        <div class="kpi-val">${state.streakDays} days</div>
        <div class="kpi-sub">${daemonStatus.analytics ? `${daemonStatus.analytics.blockedToday ?? 0} distractions blocked today (${daemonStatus.analytics.totalBlocked ?? 0} total)` : 'Consistent goal-aligned sessions'}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Today's Tasks</div>
        <div class="kpi-val">${doneTasks} / ${state.tasks.length}</div>
        <div class="kpi-sub">Linked directly to your goals</div>
      </div>
      <div class="card">
        <div class="kpi-label">Recreation Allowance</div>
        <div class="kpi-val">${state.allowance.usedMinutes}m / ${state.allowance.limitMinutes}m</div>
        <div class="bar-track"><div class="bar-fill ${pct > 80 ? 'warn' : ''}" style="width:${pct}%"></div></div>
        <div class="kpi-sub">Resets daily at ${state.allowance.resetTime}</div>
      </div>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>Selective Filters Running</h2>
        <div class="row"><span>YouTube Shorts</span><span class="pill ${state.youtube.blockShorts ? 'pill-danger' : 'pill-teal'}">${state.youtube.blockShorts ? 'Blocked' : 'Allowed'}</span></div>
        <div class="row"><span>YouTube Programming Tutorials</span><span class="pill pill-teal">Allowed</span></div>
        <div class="row"><span>YouTube Recommendations</span><span class="pill ${state.youtube.hideRecommendations ? 'pill-danger' : 'pill-teal'}">${state.youtube.hideRecommendations ? 'Hidden' : 'Visible'}</span></div>
        <div class="row"><span>Instagram Reels</span><span class="pill ${state.instagram.blockReels ? 'pill-danger' : 'pill-teal'}">${state.instagram.blockReels ? 'Blocked' : 'Allowed'}</span></div>
      </div>
      <div class="card">
        <h2>Active Goals</h2>
        ${state.goals.map((g) => {
          const done = g.milestones.filter((m) => m.done).length;
          const p = g.milestones.length ? Math.round((done / g.milestones.length) * 100) : 0;
          return `<div style="margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:600;">
              <span>${escapeHtml(g.title)}</span><span style="color:#0D9488;">${p}%</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${p}%"></div></div>
            <div style="font-size:12px;color:#64748B;">${escapeHtml(g.horizon)} • ${done}/${g.milestones.length} milestones</div>
          </div>`;
        }).join('')}
      </div>
    </div>
    ${daemonStatus.analytics ? `
    <div class="card" style="margin-top:16px;">
      <h2>Local Focus Analytics Breakdown</h2>
      <div class="grid-2" style="margin-top:8px;">
        <div>
          <div style="font-size:12px;font-weight:600;color:#64748B;margin-bottom:8px;">By Platform</div>
          ${Object.entries(daemonStatus.analytics.blockedByPlatform ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
            `<div class="row"><span>${escapeHtml(k)}</span><span class="pill pill-amber">${Number(v)}</span></div>`
          ).join('') || '<div style="font-size:12px;color:#64748B;">No platform blocks recorded yet.</div>'}
        </div>
        <div>
          <div style="font-size:12px;font-weight:600;color:#64748B;margin-bottom:8px;">Top Blocked Domains</div>
          ${Object.entries(daemonStatus.analytics.blockedByDomain ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) =>
            `<div class="row"><span>${escapeHtml(k)}</span><span class="pill pill-danger">${Number(v)}</span></div>`
          ).join('') || '<div style="font-size:12px;color:#64748B;">No domain blocks recorded yet.</div>'}
        </div>
      </div>
    </div>` : ''}
  `;
}

function renderGoals() {
  return `
    <div class="topbar">
      <div><h1>Goals &amp; Resolutions</h1><p>Tie every digital restriction to a real outcome.</p></div>
    </div>
    <div class="grid-2">
      ${state.goals.map((g) => `
        <div class="card">
          <div class="pill pill-teal" style="margin-bottom:8px;">${g.horizon}</div>
          <h2>${g.title}</h2>
          ${g.milestones.map((m) => `
            <label class="row">
              <span style="${m.done ? 'text-decoration:line-through;color:#64748B;' : ''}">${m.title}</span>
              <input class="toggle" type="checkbox" data-milestone="${g.id}:${m.id}" ${m.done ? 'checked' : ''} />
            </label>
          `).join('')}
        </div>
      `).join('')}
    </div>
    <div class="card">
      <h2>Add New Goal or 2027 Resolution</h2>
      <form class="inline-form" id="addGoalForm">
        <input type="text" name="title" placeholder="e.g. Read 24 technical books in 2027" required />
        <select name="horizon"><option>2027 Resolution</option><option>Annual Goal</option><option>Short-Term Objective</option></select>
        <button class="btn btn-teal" type="submit">Add Goal</button>
      </form>
    </div>
  `;
}

function renderTasks() {
  return `
    <div class="topbar"><div><h1>Tasks</h1><p>Daily and weekly actions linked to your goals.</p></div></div>
    <div class="card">
      ${state.tasks.map((t) => `
        <label class="row">
          <div>
            <span style="${t.done ? 'text-decoration:line-through;color:#64748B;' : 'font-weight:500;'}">${escapeHtml(t.title)}</span>
            <small>${escapeHtml(t.cadence)}</small>
          </div>
          <input class="toggle" type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''} />
        </label>
      `).join('')}
      <form class="inline-form" id="addTaskForm">
        <input type="text" name="title" placeholder="Add a daily or weekly task…" required />
        <select name="cadence"><option value="daily">Daily</option><option value="weekly">Weekly</option></select>
        <button class="btn btn-teal" type="submit">Add Task</button>
      </form>
    </div>
  `;
}

function renderSocial() {
  return `
    <div class="topbar"><div><h1>Social Media Filters</h1><p>Independent adapters keep educational tools open while stripping algorithmic traps.</p></div></div>
    <div class="grid-2">
      <div class="card">
        <h2>YouTube Adapter</h2>
        <label class="row"><span>Block Shorts<small>Redirect /shorts/ &amp; hide shelves</small></span><input class="toggle" type="checkbox" data-yt="blockShorts" ${state.youtube.blockShorts ? 'checked' : ''} /></label>
        <label class="row"><span>Hide Home Feed<small>Require intentional search or subscriptions</small></span><input class="toggle" type="checkbox" data-yt="hideHomeFeed" ${state.youtube.hideHomeFeed ? 'checked' : ''} /></label>
        <label class="row"><span>Hide Recommendations<small>Remove distraction sidebar</small></span><input class="toggle" type="checkbox" data-yt="hideRecommendations" ${state.youtube.hideRecommendations ? 'checked' : ''} /></label>
        <label class="row"><span>Disable Autoplay</span><input class="toggle" type="checkbox" data-yt="disableAutoplay" ${state.youtube.disableAutoplay ? 'checked' : ''} /></label>
        <label class="row"><span>Allow Programming Tutorials</span><input class="toggle" type="checkbox" data-yt="allowProgramming" ${state.youtube.allowProgramming ? 'checked' : ''} /></label>
        <label class="row"><span>Block Gaming Videos</span><input class="toggle" type="checkbox" data-yt="blockGaming" ${state.youtube.blockGaming ? 'checked' : ''} /></label>
        <div style="margin-top:12px;font-size:12px;color:#64748B;">Allowlisted channels: ${state.youtube.allowedChannels.join(', ')}</div>
      </div>
      <div class="card">
        <h2>Instagram Adapter</h2>
        <label class="row"><span>Block Reels<small>Keep DMs and allowed profiles open</small></span><input class="toggle" type="checkbox" data-ig="blockReels" ${state.instagram.blockReels ? 'checked' : ''} /></label>
        <label class="row"><span>Block Explore Page</span><input class="toggle" type="checkbox" data-ig="blockExplore" ${state.instagram.blockExplore ? 'checked' : ''} /></label>
        <label class="row"><span>Hide Suggested Posts</span><input class="toggle" type="checkbox" data-ig="hideSuggested" ${state.instagram.hideSuggested ? 'checked' : ''} /></label>
      </div>
    </div>
  `;
}

function renderWebsites() {
  return `
    <div class="topbar"><div><h1>Websites &amp; Apps</h1><p>Manage custom domain rules and desktop application restrictions.</p></div></div>
    <div class="grid-2">
      <div class="card">
        <h2>Blocked Websites</h2>
        ${state.blockedWebsites.map((d) => `<div class="row"><span>${d}</span><button class="btn" data-remove-site="${d}">Remove</button></div>`).join('')}
        <form class="inline-form" id="addSiteForm">
          <input type="text" name="domain" placeholder="e.g. reddit.com" required />
          <button class="btn btn-primary" type="submit">Block</button>
        </form>
      </div>
      <div class="card">
        <h2>Restricted Applications &amp; Games</h2>
        ${state.blockedApps.map((a) => `<div class="row"><span>${a}</span><span class="pill ${daemonStatus.connected ? 'pill-teal' : 'pill-amber'}">${daemonStatus.connected ? 'Daemon Monitored' : 'Daemon Offline'}</span></div>`).join('')}
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
          <button class="btn btn-teal" id="scanAppsBtn" ${daemonStatus.connected ? '' : 'disabled'}>Scan Running Processes</button>
          <button class="btn" id="previewHostsBtn" ${daemonStatus.connected ? '' : 'disabled'}>Preview Hosts</button>
          <button class="btn btn-primary" id="applyHostsBtn" ${daemonStatus.connected ? '' : 'disabled'}>Apply Hosts</button>
          <button class="btn" id="restoreHostsBtn" ${daemonStatus.connected ? '' : 'disabled'}>Restore Hosts</button>
        </div>
        ${daemonStatus.lastScan ? `<div style="margin-top:10px;font-size:12px;color:#475569;">${escapeHtml(daemonStatus.lastScan)}</div>` : ''}
        ${daemonStatus.hostsPreview ? `<pre style="margin-top:10px;padding:10px;background:#0F172A;color:#E2E8F0;border-radius:8px;font-size:11px;overflow:auto;max-height:180px;">${escapeHtml(daemonStatus.hostsPreview)}</pre>` : ''}
      </div>
    </div>
    <div class="card" style="margin-top:16px;">
      <h2>Local Media Scanner (Read-Only)</h2>
      <p style="font-size:13px;color:#475569;margin-top:0;">Inspect a local folder for video files without modifying or uploading anything.</p>
      <form class="inline-form" id="scanMediaForm">
        <input type="text" name="mediaPath" placeholder="e.g. C:\\Users\\You\\Videos" required />
        <button class="btn btn-teal" type="submit" ${daemonStatus.connected ? '' : 'disabled'}>Scan Folder</button>
      </form>
      ${daemonStatus.mediaScan ? `<div style="margin-top:10px;font-size:12px;color:#475569;">${escapeHtml(daemonStatus.mediaScan.summary)}</div>${daemonStatus.mediaScan.files.length ? `<div style="margin-top:8px;">${daemonStatus.mediaScan.files.map((f) => `<div class="row"><span>${escapeHtml(f.fileName)}</span><span class="pill pill-amber">${escapeHtml(f.extension)} • ${(Number(f.sizeBytes) / 1048576).toFixed(1)} MB</span></div>`).join('')}</div>` : ''}` : ''}
    </div>
  `;
}

function renderSchedule() {
  return `
    <div class="topbar"><div><h1>Schedule &amp; Daily Budget</h1><p>Offline-first scheduling with configurable daily recreation allowance.</p></div></div>
    <div class="card">
      <div class="row">
        <div><strong>Active Profile</strong><small>Exam, Study, Work, Focus, or Recreation</small></div>
        <select id="scheduleModeSelect">
          ${['focus', 'study', 'exam', 'work', 'recreation'].map((m) => `<option value="${m}" ${state.scheduleMode === m ? 'selected' : ''}>${m.toUpperCase()}</option>`).join('')}
        </select>
      </div>
      <div class="row">
        <div><strong>Daily Recreation Allowance (minutes)</strong><small>Once exhausted, configured restrictions activate automatically offline</small></div>
        <input id="limitInput" type="number" min="0" max="720" value="${state.allowance.limitMinutes}" style="width:100px;" />
      </div>
      <div class="row">
        <div><strong>Daily Reset Time</strong><small>Local system time</small></div>
        <span style="font-family:var(--mono);font-size:13px;">${state.allowance.resetTime}</span>
      </div>
      <div style="margin-top:12px;">
        <button class="btn btn-teal" id="addUsageBtn">Log +15m Recreation Used</button>
      </div>
    </div>
  `;
}

function renderCommitment() {
  return `
    <div class="topbar">
      <div><h1>Commitment Lock</h1><p>Accountability with trusted-contact signed single-use release tokens. Never irreversible.</p></div>
      <span class="pill ${state.commitment.active ? 'pill-amber' : 'pill-teal'}">${state.commitment.active ? 'Active' : 'Inactive'}</span>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>Current Commitment</h2>
        <div class="row"><span>Name</span><strong>${state.commitment.name}</strong></div>
        <div class="row"><span>Ends</span><strong>${state.commitment.endsAt}</strong></div>
        <div class="row"><span>Trusted Contact</span><strong>${state.commitment.trustedContact}</strong></div>
        <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap;">
          <button class="btn btn-teal" id="requestReleaseBtn">${state.commitment.active ? 'Log Release Request' : 'Reactivate Commitment'}</button>
        </div>
        <div style="margin-top:16px;border-top:1px solid #E2E8F0;padding-top:14px;">
          <label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:6px;">Apply Ed25519 Signed Release Token (JSON)</label>
          <textarea id="releaseTokenInput" rows="4" placeholder='{"payload":{...},"signatureHex":"..."}' style="width:100%;font-family:var(--mono);font-size:11px;padding:8px;border:1px solid #CBD5E1;border-radius:8px;box-sizing:border-box;"></textarea>
          <div style="display:flex;align-items:center;gap:10px;margin-top:8px;">
            <button class="btn btn-primary" id="submitReleaseTokenBtn" ${daemonStatus.connected ? '' : 'disabled'}>Verify &amp; Apply via Daemon</button>
            <span id="releaseTokenStatus" style="font-size:12px;color:#475569;">${daemonStatus.connected ? '' : 'Start aperto-daemon to verify cryptographic release tokens.'}</span>
          </div>
        </div>
      </div>
      <div class="card">
        <h2>Audit Log</h2>
        ${state.commitment.auditLog.map((e) => `<div class="audit-item">${escapeHtml(e)}</div>`).join('')}
      </div>
    </div>
  `;
}

function renderPrivacy() {
  return `
    <div class="topbar"><div><h1>Devices &amp; Privacy</h1><p>Local-first by default. No browsing history leaves this device.</p></div></div>
    <div class="card">
      <div class="row"><span>Local Storage</span><span class="pill pill-teal">Enabled (Zero Telemetry)</span></div>
      <div class="row"><span>Native OS Enforcement Daemon</span><span class="pill ${daemonStatus.connected ? 'pill-teal' : 'pill-amber'}">${daemonStatus.connected ? `Connected (${escapeHtml(daemonStatus.os)}/${escapeHtml(daemonStatus.arch)} v${escapeHtml(daemonStatus.version)})` : 'Offline — Run aperto-daemon serve'}</span></div>
      <div class="row"><span>Cloud Sync</span><span class="pill pill-amber">Optional (Planned)</span></div>
      <div class="row"><span>External AI Classification</span><span class="pill pill-danger">Disabled by Default</span></div>
    </div>
    <div class="card" style="margin-top:16px;">
      <h2>Local Policy Backup</h2>
      <p style="font-size:13px;color:#475569;margin-top:0;">Export or restore your local Aperto configuration as JSON. Active Commitment Locks cannot be bypassed by importing a weaker config.</p>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;">
        <button class="btn btn-teal" id="exportConfigBtn">Export Policy JSON</button>
        <label class="btn" style="cursor:pointer;">Import Policy JSON<input type="file" id="importConfigInput" accept="application/json,.json" style="display:none;" /></label>
        <span id="backupStatus" style="font-size:12px;color:#475569;"></span>
      </div>
    </div>
  `;
}

function render() {
  renderNav();
  const ws = document.getElementById('workspace');
  if (!ws) return;
  const views = {
    dashboard: renderDashboard,
    goals: renderGoals,
    tasks: renderTasks,
    social: renderSocial,
    websites: renderWebsites,
    schedule: renderSchedule,
    commitment: renderCommitment,
    privacy: renderPrivacy,
  };
  ws.innerHTML = (views[state.view] ?? renderDashboard)();
  bindEvents();
}

function bindEvents() {
  document.querySelectorAll('[data-milestone]').forEach((el) => {
    el.addEventListener('change', () => {
      const [gid, mid] = el.dataset.milestone.split(':');
      const goal = state.goals.find((g) => g.id === gid);
      const ms = goal?.milestones.find((m) => m.id === mid);
      if (ms) ms.done = el.checked;
      save(); render();
    });
  });
  document.querySelectorAll('[data-task]').forEach((el) => {
    el.addEventListener('change', () => {
      const task = state.tasks.find((t) => t.id === el.dataset.task);
      if (task) task.done = el.checked;
      save(); render();
    });
  });
  document.querySelectorAll('[data-yt]').forEach((el) => {
    el.addEventListener('change', () => { state.youtube[el.dataset.yt] = el.checked; save(); });
  });
  document.querySelectorAll('[data-ig]').forEach((el) => {
    el.addEventListener('change', () => { state.instagram[el.dataset.ig] = el.checked; save(); });
  });
  document.querySelectorAll('[data-remove-site]').forEach((el) => {
    el.addEventListener('click', () => {
      state.blockedWebsites = state.blockedWebsites.filter((d) => d !== el.dataset.removeSite);
      save(); render();
    });
  });
  document.getElementById('addGoalForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.goals.push({
      id: 'g-' + Date.now(),
      title: String(fd.get('title')),
      horizon: String(fd.get('horizon')),
      category: 'custom',
      milestones: [{ id: 'm-' + Date.now(), title: 'First milestone', done: false }],
    });
    save(); render();
  });
  document.getElementById('addTaskForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.tasks.push({ id: 't-' + Date.now(), goalId: state.goals[0]?.id ?? 'g1', title: String(fd.get('title')), cadence: String(fd.get('cadence')), done: false });
    save(); render();
  });
  document.getElementById('addSiteForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const domain = String(fd.get('domain')).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
    if (domain && !state.blockedWebsites.includes(domain)) state.blockedWebsites.push(domain);
    save(); render();
  });
  document.getElementById('scheduleModeSelect')?.addEventListener('change', (e) => { state.scheduleMode = e.target.value; save(); });
  document.getElementById('limitInput')?.addEventListener('change', (e) => { state.allowance.limitMinutes = Number(e.target.value) || 0; save(); });
  document.getElementById('addUsageBtn')?.addEventListener('click', () => {
    state.allowance.usedMinutes = Math.min(state.allowance.limitMinutes, state.allowance.usedMinutes + 15);
    save(); render();
  });
  document.getElementById('scanAppsBtn')?.addEventListener('click', async () => {
    const res = await daemonFetch('/apps/scan');
    if (res.ok) {
      const hits = res.data.blockedMatches ?? [];
      daemonStatus.lastScan = `Scanned ${res.data.runningCount} running processes • ${hits.length} blocked match(es)${hits.length ? ': ' + hits.map((h) => h.processName).join(', ') : ''}.`;
    } else {
      daemonStatus.lastScan = 'Unable to reach aperto-daemon for process scan.';
    }
    render();
  });
  document.getElementById('previewHostsBtn')?.addEventListener('click', async () => {
    const res = await daemonFetch('/hosts/preview', { method: 'POST' });
    if (res.ok) {
      daemonStatus.hostsPreview = res.data.preview ?? '';
    } else {
      daemonStatus.hostsPreview = res.data?.error ?? 'Unable to preview hosts file.';
    }
    render();
  });
  document.getElementById('applyHostsBtn')?.addEventListener('click', async () => {
    const res = await daemonFetch('/hosts/apply', { method: 'POST', body: JSON.stringify({ dryRun: false }) });
    if (res.ok && res.data?.ok) {
      daemonStatus.lastScan = `Hosts file updated at ${res.data.hostsFilePath}.`;
      daemonStatus.hostsPreview = res.data.content ?? '';
    } else {
      daemonStatus.lastScan = res.data?.error ?? 'Failed to apply hosts file (run daemon as Administrator).';
    }
    render();
  });
  document.getElementById('restoreHostsBtn')?.addEventListener('click', async () => {
    const res = await daemonFetch('/hosts/restore', { method: 'POST', body: JSON.stringify({ dryRun: false }) });
    if (res.ok && res.data?.ok) {
      daemonStatus.lastScan = `Hosts file restored at ${res.data.hostsFilePath}.`;
      daemonStatus.hostsPreview = res.data.content ?? '';
    } else {
      daemonStatus.lastScan = res.data?.error ?? 'Failed to restore hosts file.';
    }
    render();
  });
  document.getElementById('scanMediaForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mediaPath = String(new FormData(e.target).get('mediaPath') ?? '').trim();
    if (!mediaPath) return;
    const res = await daemonFetch('/media/scan', { method: 'POST', body: JSON.stringify({ path: mediaPath, max_depth: 3 }) });
    if (res.ok && res.data?.ok && res.data?.report) {
      const r = res.data.report;
      daemonStatus.mediaScan = {
        summary: `Checked ${r.filesChecked} file(s) • ${r.matchCount} media match(es) (${(Number(r.totalSizeBytes) / 1048576).toFixed(1)} MB)${r.truncated ? ' • truncated' : ''}.`,
        files: (r.matches ?? []).slice(0, 12),
      };
    } else {
      daemonStatus.mediaScan = { summary: res.data?.error ?? 'Unable to scan local media directory.', files: [] };
    }
    render();
  });
  document.getElementById('submitReleaseTokenBtn')?.addEventListener('click', async () => {
    const input = document.getElementById('releaseTokenInput');
    const status = document.getElementById('releaseTokenStatus');
    if (!input || !status) return;
    let token;
    try {
      token = JSON.parse(input.value);
    } catch {
      status.textContent = 'Invalid JSON format.';
      status.style.color = '#DC2626';
      return;
    }
    const res = await daemonFetch('/commitment/release', {
      method: 'POST',
      body: JSON.stringify(token),
    });
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    if (res.ok && res.data?.ok) {
      state.commitment.active = false;
      state.commitment.auditLog.unshift(`${stamp} — Ed25519 release token verified: ${res.data.message}`);
      status.textContent = res.data.message;
      status.style.color = '#0D9488';
      save(); render();
    } else {
      const err = res.data?.error ?? 'Token rejected by aperto-daemon.';
      state.commitment.auditLog.unshift(`${stamp} — Release token rejected: ${err}`);
      status.textContent = err;
      status.style.color = '#DC2626';
      save();
    }
  });
  document.getElementById('requestReleaseBtn')?.addEventListener('click', () => {
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    if (state.commitment.active) {
      state.commitment.auditLog.unshift(`${stamp} — Release request logged for ${state.commitment.trustedContact} (requires Ed25519 signed token via daemon)`);
    } else {
      state.commitment.active = true;
      state.commitment.auditLog.unshift(`${stamp} — Commitment reactivated`);
    }
    save(); render();
  });
  document.getElementById('exportConfigBtn')?.addEventListener('click', async () => {
    const status = document.getElementById('backupStatus');
    let content = JSON.stringify(state, null, 2);
    if (daemonStatus.connected) {
      const res = await daemonFetch('/config/export');
      if (res.ok && res.data) content = JSON.stringify(res.data, null, 2);
    }
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aperto-config.json';
    a.click();
    URL.revokeObjectURL(url);
    if (status) status.textContent = 'Exported aperto-config.json locally.';
  });
  document.getElementById('importConfigInput')?.addEventListener('change', async (e) => {
    const status = document.getElementById('backupStatus');
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (daemonStatus.connected) {
        const res = await daemonFetch('/config', { method: 'PUT', body: JSON.stringify(parsed) });
        if (!res.ok) {
          if (status) {
            status.textContent = res.data?.error ?? 'Import rejected by aperto-daemon.';
            status.style.color = '#DC2626';
          }
          return;
        }
        await probeDaemon();
        if (status) {
          status.textContent = 'Config imported and verified by aperto-daemon.';
          status.style.color = '#0D9488';
        }
      } else {
        state = { ...DEFAULT_STATE, ...parsed };
        save(); render();
      }
    } catch {
      if (status) {
        status.textContent = 'Invalid JSON config file.';
        status.style.color = '#DC2626';
      }
    }
  });
}

document.querySelectorAll('#sidebarNav .nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => { state.view = btn.dataset.view; save(); render(); });
});

render();
probeDaemon();
