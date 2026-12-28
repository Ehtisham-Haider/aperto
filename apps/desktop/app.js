const STORAGE_KEY = 'aperto_desktop_state_v1';
const DAEMON_BASE = 'http://127.0.0.1:47321/api/v1';

let daemonStatus = {
  connected: false,
  os: null,
  arch: null,
  version: null,
  autoEnforceIntervalSecs: null,
  hostsFilePath: null,
  lastScan: null,
  hostsPreview: null,
  analytics: null,
  mediaScan: null,
  lastSyncError: null,
  lastActionNotice: null,
};
let daemonConfigCache = null;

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

function hydrateStateFromDaemon(cfg, lockedFlag) {
  daemonConfigCache = structuredClone(cfg);
  if (Array.isArray(cfg.goals)) {
    state.goals = cfg.goals.map((g) => ({
      id: String(g.id ?? 'g-' + Date.now()),
      title: String(g.title ?? ''),
      horizon: String(g.horizon ?? 'Annual Goal'),
      category: String(g.category ?? 'custom'),
      milestones: Array.isArray(g.milestones)
        ? g.milestones.map((m) => ({
            id: String(m.id ?? 'm-' + Date.now()),
            title: String(m.title ?? ''),
            done: Boolean(m.completed ?? m.done),
          }))
        : [],
    }));
  }
  if (Array.isArray(cfg.tasks)) {
    state.tasks = cfg.tasks.map((t) => ({
      id: String(t.id ?? 't-' + Date.now()),
      goalId: String(t.goalId ?? 'g1'),
      title: String(t.title ?? ''),
      cadence: String(t.cadence ?? 'daily'),
      done: Boolean(t.completed ?? t.done),
    }));
  }
  if (Array.isArray(cfg.blockedDomains)) {
    state.blockedWebsites = [...cfg.blockedDomains];
  }
  if (Array.isArray(cfg.appRules)) {
    state.blockedApps = cfg.appRules
      .filter((r) => r.decision === 'block')
      .map((r) => `${(r.identifiers ?? []).join(', ')} (${r.name})`);
  }
  if (cfg.youtube) {
    state.youtube = {
      ...state.youtube,
      blockShorts: cfg.youtube.blockShorts ?? state.youtube.blockShorts,
      hideHomeFeed: cfg.youtube.hideHomeFeed ?? state.youtube.hideHomeFeed,
      hideRecommendations: cfg.youtube.hideRecommendations ?? state.youtube.hideRecommendations,
      disableAutoplay: cfg.youtube.disableAutoplay ?? state.youtube.disableAutoplay,
      allowProgramming: cfg.youtube.allowProgramming ?? state.youtube.allowProgramming,
      blockGaming: cfg.youtube.blockGaming ?? state.youtube.blockGaming,
      allowedChannels: Array.isArray(cfg.youtube.allowedChannels)
        ? cfg.youtube.allowedChannels
        : state.youtube.allowedChannels,
    };
  }
  if (cfg.instagram) {
    state.instagram = {
      ...state.instagram,
      blockReels: cfg.instagram.blockReels ?? state.instagram.blockReels,
      blockExplore: cfg.instagram.blockExplore ?? state.instagram.blockExplore,
      hideSuggested: cfg.instagram.hideSuggestedPosts ?? cfg.instagram.hideSuggested ?? state.instagram.hideSuggested,
    };
  }
  if (Array.isArray(cfg.scheduleWindows) && cfg.scheduleWindows.length > 0 && cfg.scheduleWindows[0].mode) {
    state.scheduleMode = cfg.scheduleWindows[0].mode;
  }
  if (cfg.allowance) {
    state.allowance.usedMinutes = cfg.allowance.usedMinutes ?? state.allowance.usedMinutes;
    state.allowance.limitMinutes = cfg.allowance.dailyLimitMinutes ?? state.allowance.limitMinutes;
    if (typeof cfg.allowance.resetHour === 'number' && typeof cfg.allowance.resetMinute === 'number') {
      state.allowance.resetTime = `${String(cfg.allowance.resetHour).padStart(2, '0')}:${String(cfg.allowance.resetMinute).padStart(2, '0')}`;
    }
  }
  if (cfg.commitment) {
    const c = cfg.commitment;
    state.commitment = {
      active: Boolean(lockedFlag),
      id: String(c.id ?? ''),
      name: String(c.name ?? ''),
      preset: String(c.preset ?? '1_month'),
      endsAt: c.endsAt ?? null,
      trustedContact: String(c.trustedContactEmail ?? ''),
      trustedPublicKeyHex: String(c.trustedPublicKeyHex ?? ''),
      auditLog: Array.isArray(c.auditLog)
        ? [...c.auditLog]
            .reverse()
            .map((e) => `${String(e.timestamp ?? '').slice(0, 16).replace('T', ' ')} — ${e.action}: ${e.details}`)
        : [],
    };
  } else {
    state.commitment = {
      active: false,
      id: '',
      name: '',
      preset: '1_month',
      endsAt: null,
      trustedContact: '',
      trustedPublicKeyHex: '',
      auditLog: [],
    };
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
      hydrateStateFromDaemon(cfg.data, health.data.commitmentLocked);
      saveLocalOnly();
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
  streakDays: 0,
  allowance: { usedMinutes: 0, limitMinutes: 120, resetTime: '04:00' },
  goals: [],
  tasks: [],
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
    active: false,
    id: '',
    name: '',
    preset: '1_month',
    endsAt: null,
    trustedContact: '',
    trustedPublicKeyHex: '',
    auditLog: [],
  },
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) } : structuredClone(DEFAULT_STATE);
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function buildDaemonPayload() {
  const base = daemonConfigCache ?? {};
  const baseYt = base.youtube ?? {};
  const baseIg = base.instagram ?? {};
  const baseAllowance = base.allowance ?? {};
  const baseWindows = Array.isArray(base.scheduleWindows) && base.scheduleWindows.length > 0
    ? structuredClone(base.scheduleWindows)
    : [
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
      ];
  baseWindows[0].mode = state.scheduleMode || baseWindows[0].mode || 'study';

  return {
    enabled: typeof base.enabled === 'boolean' ? base.enabled : true,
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
      blockEntireSite: Boolean(baseYt.blockEntireSite),
      blockShorts: Boolean(state.youtube.blockShorts),
      hideHomeFeed: Boolean(state.youtube.hideHomeFeed),
      hideRecommendations: Boolean(state.youtube.hideRecommendations),
      disableAutoplay: Boolean(state.youtube.disableAutoplay),
      blockGaming: Boolean(state.youtube.blockGaming),
      blockEntertainment: baseYt.blockEntertainment ?? true,
      allowEducational: baseYt.allowEducational ?? true,
      allowProgramming: Boolean(state.youtube.allowProgramming),
      allowedChannels: state.youtube.allowedChannels ?? [],
      blockedChannels: baseYt.blockedChannels ?? [],
      allowedKeywords: baseYt.allowedKeywords ?? ['tutorial', 'programming', 'course', 'lecture', 'algorithm', 'rust', 'typescript'],
      blockedKeywords: baseYt.blockedKeywords ?? ['prank', 'reaction', 'drama', 'gameplay', 'stream highlights', 'shorts'],
    },
    instagram: {
      blockEntireSite: Boolean(baseIg.blockEntireSite),
      blockReels: Boolean(state.instagram.blockReels),
      blockExplore: Boolean(state.instagram.blockExplore),
      hideSuggestedPosts: Boolean(state.instagram.hideSuggested),
      blockedAccounts: baseIg.blockedAccounts ?? [],
      allowedAccounts: baseIg.allowedAccounts ?? [],
    },
    blockedDomains: state.blockedWebsites ?? [],
    appRules: Array.isArray(base.appRules) && base.appRules.length > 0
      ? base.appRules
      : [
          { id: 'app-steam', name: 'Steam', identifiers: ['steam.exe', 'steam'], category: 'game', decision: 'block' },
          { id: 'app-epic', name: 'Epic Games Launcher', identifiers: ['EpicGamesLauncher.exe'], category: 'game', decision: 'block' },
        ],
    scheduleWindows: baseWindows,
    allowance: {
      dailyLimitMinutes: Number.isFinite(Number(state.allowance.limitMinutes)) ? Number(state.allowance.limitMinutes) : 120,
      usedMinutes: Number.isFinite(Number(state.allowance.usedMinutes)) ? Number(state.allowance.usedMinutes) : 0,
      resetHour: typeof baseAllowance.resetHour === 'number' ? baseAllowance.resetHour : 4,
      resetMinute: typeof baseAllowance.resetMinute === 'number' ? baseAllowance.resetMinute : 0,
      lastResetKey: baseAllowance.lastResetKey ?? new Date().toISOString().slice(0, 10),
    },
    commitment: base.commitment ?? null,
    analytics: base.analytics ?? {
      totalBlocked: 0,
      blockedByPlatform: {},
      blockedByDomain: {},
      dailyCounts: {},
    },
  };
}

async function syncConfigToDaemon() {
  if (!daemonStatus.connected) return;
  const payload = buildDaemonPayload();
  const res = await daemonFetch('/config', { method: 'PUT', body: JSON.stringify(payload) });
  if (!res.ok) {
    daemonStatus.lastSyncError = res.data?.error ?? `Daemon rejected update (HTTP ${res.status}).`;
    const cfg = await daemonFetch('/config');
    const health = await daemonFetch('/health');
    if (cfg.ok && cfg.data) {
      hydrateStateFromDaemon(cfg.data, health.ok ? health.data?.commitmentLocked : state.commitment.active);
      saveLocalOnly();
    }
    render();
    return;
  }
  daemonStatus.lastSyncError = null;
  daemonConfigCache = payload;
}

let state = loadState();
function saveLocalOnly() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function save() {
  saveLocalOnly();
  syncConfigToDaemon();
}

function renderSyncBanner() {
  if (!daemonStatus.lastSyncError) return '';
  return `<div class="card" style="border-left:4px solid #DC2626;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;">
    <span style="font-size:13px;color:#991B1B;">${escapeHtml(daemonStatus.lastSyncError)}</span>
    <button class="btn" id="dismissSyncErrorBtn">Dismiss</button>
  </div>`;
}

function renderNav() {
  document.querySelectorAll('#sidebarNav .nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.view);
  });
  const foot = document.getElementById('lockFooter');
  if (foot) {
    foot.innerHTML = state.commitment.active
      ? `<strong>Commitment Lock Active</strong>${escapeHtml(state.commitment.name)} • Ends ${escapeHtml(String(state.commitment.endsAt ?? '').slice(0, 10))}`
      : `<strong style="color:#14B8A6;">Flexible Mode</strong>Local-first • Zero telemetry`;
  }
}

function renderDashboard() {
  const limit = Number(state.allowance.limitMinutes) || 0;
  const used = Number(state.allowance.usedMinutes) || 0;
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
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
          ${state.commitment.active ? 'Commitment Lock • Active' : 'Open Policy Mode'}
        </span>
      </div>
    </div>
    <div class="grid-3">
      <div class="card">
        <div class="kpi-label">Active Streak</div>
        <div class="kpi-val">${Number(state.streakDays) || 0} days</div>
        <div class="kpi-sub">${daemonStatus.analytics ? `${Number(daemonStatus.analytics.blockedToday ?? 0)} distractions blocked today (${Number(daemonStatus.analytics.totalBlocked ?? 0)} total)` : 'Consistent goal-aligned sessions'}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Today's Tasks</div>
        <div class="kpi-val">${doneTasks} / ${state.tasks.length}</div>
        <div class="kpi-sub">Linked directly to your goals</div>
      </div>
      <div class="card">
        <div class="kpi-label">Recreation Allowance</div>
        <div class="kpi-val">${used}m / ${limit}m</div>
        <div class="bar-track"><div class="bar-fill ${pct > 80 ? 'warn' : ''}" style="width:${pct}%"></div></div>
        <div class="kpi-sub">Resets daily at ${escapeHtml(state.allowance.resetTime)}</div>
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
        ${state.goals.length ? state.goals.map((g) => {
          const done = g.milestones.filter((m) => m.done).length;
          const p = g.milestones.length ? Math.round((done / g.milestones.length) * 100) : 0;
          return `<div style="margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:600;">
              <span>${escapeHtml(g.title)}</span><span style="color:#0D9488;">${p}%</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${p}%"></div></div>
            <div style="font-size:12px;color:#64748B;">${escapeHtml(g.horizon)} • ${done}/${g.milestones.length} milestones</div>
          </div>`;
        }).join('') : `<p style="font-size:13px;color:#64748B;margin:8px 0;">No goals yet. Open <strong>Goals &amp; Resolutions</strong> to create your first goal.</p>`}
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
          <div class="pill pill-teal" style="margin-bottom:8px;">${escapeHtml(g.horizon)}</div>
          <h2>${escapeHtml(g.title)}</h2>
          ${g.milestones.map((m) => `
            <label class="row">
              <span style="${m.done ? 'text-decoration:line-through;color:#64748B;' : ''}">${escapeHtml(m.title)}</span>
              <input class="toggle" type="checkbox" data-milestone="${escapeHtml(g.id)}:${escapeHtml(m.id)}" ${m.done ? 'checked' : ''} />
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
          <input class="toggle" type="checkbox" data-task="${escapeHtml(t.id)}" ${t.done ? 'checked' : ''} />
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
        <div style="margin-top:12px;font-size:12px;color:#64748B;">Allowlisted channels: ${(state.youtube.allowedChannels ?? []).map(escapeHtml).join(', ')}</div>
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
        ${state.blockedWebsites.map((d) => `<div class="row"><span>${escapeHtml(d)}</span><button class="btn" data-remove-site="${escapeHtml(d)}">Remove</button></div>`).join('')}
        <form class="inline-form" id="addSiteForm">
          <input type="text" name="domain" placeholder="e.g. reddit.com" required />
          <button class="btn btn-primary" type="submit">Block</button>
        </form>
      </div>
      <div class="card">
        <h2>Restricted Applications &amp; Games</h2>
        ${state.blockedApps.map((a) => `<div class="row"><span>${escapeHtml(a)}</span><span class="pill ${daemonStatus.connected ? 'pill-teal' : 'pill-amber'}">${daemonStatus.connected ? 'Daemon Monitored' : 'Daemon Offline'}</span></div>`).join('')}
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
        <input id="limitInput" type="number" min="0" max="720" value="${Number(state.allowance.limitMinutes) || 0}" style="width:100px;" />
      </div>
      <div class="row">
        <div><strong>Daily Reset Time</strong><small>Local system time</small></div>
        <span style="font-family:var(--mono);font-size:13px;">${escapeHtml(state.allowance.resetTime)}</span>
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
      <div><h1>Commitment Lock</h1><p>Accountability with trusted-contact signed single-use Ed25519 release tokens. Never irreversible.</p></div>
      <span class="pill ${state.commitment.active ? 'pill-amber' : 'pill-teal'}">${state.commitment.active ? 'Active' : 'Inactive'}</span>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>${state.commitment.active ? 'Active Commitment' : 'Activate Commitment Lock'}</h2>
        ${state.commitment.active ? `
          <div class="row"><span>Commitment ID</span><strong style="font-family:var(--mono);font-size:12px;">${escapeHtml(state.commitment.id)}</strong></div>
          <div class="row"><span>Name</span><strong>${escapeHtml(state.commitment.name)}</strong></div>
          <div class="row"><span>Ends</span><strong>${escapeHtml(state.commitment.endsAt ?? '')}</strong></div>
          <div class="row"><span>Trusted Contact</span><strong>${escapeHtml(state.commitment.trustedContact || 'None')}</strong></div>
          <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap;">
            <button class="btn btn-teal" id="requestReleaseBtn">Log Release Request</button>
          </div>
          <div style="margin-top:16px;border-top:1px solid #E2E8F0;padding-top:14px;">
            <label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:6px;">Apply Ed25519 Signed Release Token (JSON)</label>
            <textarea id="releaseTokenInput" rows="4" placeholder='{"payload":{...},"signatureHex":"..."}' style="width:100%;font-family:var(--mono);font-size:11px;padding:8px;border:1px solid #CBD5E1;border-radius:8px;box-sizing:border-box;"></textarea>
            <div style="display:flex;align-items:center;gap:10px;margin-top:8px;">
              <button class="btn btn-primary" id="submitReleaseTokenBtn" ${daemonStatus.connected ? '' : 'disabled'}>Verify &amp; Apply via Daemon</button>
              <span id="releaseTokenStatus" style="font-size:12px;color:#475569;">${daemonStatus.connected ? '' : 'Start aperto-daemon to verify cryptographic release tokens.'}</span>
            </div>
          </div>
        ` : `
          <p style="font-size:13px;color:#475569;margin-top:0;">Enforce your current rules until the end date. Generate an off-device keypair with <code>aperto-daemon keygen</code> and give the private key only to your trusted contact.</p>
          <form id="activateCommitmentForm" style="display:flex;flex-direction:column;gap:10px;">
            <input type="text" name="name" placeholder="Commitment name (e.g. Exam Sprint)" required />
            <select name="preset">
              <option value="1_week">1 Week (7 days)</option>
              <option value="exam">Exam Mode (14 days)</option>
              <option value="1_month">1 Month (30 days)</option>
              <option value="6_months">6 Months (180 days)</option>
              <option value="1_year">1 Year (365 days)</option>
            </select>
            <input type="email" name="trustedContactEmail" placeholder="Trusted contact email (optional)" />
            <input type="text" name="trustedPublicKeyHex" placeholder="Trusted contact Ed25519 public key (64 hex chars)" style="font-family:var(--mono);font-size:12px;" />
            <button class="btn btn-primary" type="submit" ${daemonStatus.connected ? '' : 'disabled'}>Activate Enforced Lock via Daemon</button>
            <span id="activateCommitmentStatus" style="font-size:12px;color:#475569;">${daemonStatus.connected ? (daemonStatus.lastActionNotice ? escapeHtml(daemonStatus.lastActionNotice) : '') : 'Start aperto-daemon to activate an enforced Ed25519 Commitment Lock.'}</span>
          </form>
        `}
      </div>
      <div class="card">
        <h2>Audit Log</h2>
        ${state.commitment.auditLog.length ? state.commitment.auditLog.map((e) => `<div class="audit-item">${escapeHtml(e)}</div>`).join('') : '<div style="font-size:13px;color:#64748B;">No commitment events recorded yet.</div>'}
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
  ws.innerHTML = renderSyncBanner() + (views[state.view] ?? renderDashboard)();
  bindEvents();
}

function bindEvents() {
  document.getElementById('dismissSyncErrorBtn')?.addEventListener('click', () => {
    daemonStatus.lastSyncError = null;
    render();
  });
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
    const domain = String(fd.get('domain')).trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
    if (domain && domain.includes('.') && !/\s/.test(domain) && !state.blockedWebsites.includes(domain)) {
      state.blockedWebsites.push(domain);
    }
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
  document.getElementById('activateCommitmentForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = document.getElementById('activateCommitmentStatus');
    const fd = new FormData(e.target);
    const name = String(fd.get('name') ?? '').trim();
    const preset = String(fd.get('preset') ?? '1_week');
    const trustedContactEmail = String(fd.get('trustedContactEmail') ?? '').trim() || null;
    const trustedPublicKeyHex = String(fd.get('trustedPublicKeyHex') ?? '').trim() || null;
    if (trustedPublicKeyHex && !/^[0-9a-fA-F]{64}$/.test(trustedPublicKeyHex)) {
      if (status) {
        status.textContent = 'Ed25519 public key must be 64 hexadecimal characters.';
        status.style.color = '#DC2626';
      }
      return;
    }
    const res = await daemonFetch('/commitment/activate', {
      method: 'POST',
      body: JSON.stringify({ name, preset, trustedContactEmail, trustedPublicKeyHex }),
    });
    if (res.ok && res.data?.ok) {
      daemonStatus.lastActionNotice = `Activated commitment ${res.data.commitment?.id ?? ''}.`;
      daemonStatus.lastSyncError = null;
      await probeDaemon();
    } else if (status) {
      status.textContent = res.data?.error ?? 'Failed to activate commitment lock.';
      status.style.color = '#DC2626';
    }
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
      daemonStatus.lastActionNotice = res.data.message;
      await probeDaemon();
    } else {
      const err = res.data?.error ?? 'Token rejected by aperto-daemon.';
      state.commitment.auditLog.unshift(`${stamp} — Release token rejected: ${err}`);
      status.textContent = err;
      status.style.color = '#DC2626';
      saveLocalOnly();
    }
  });
  document.getElementById('requestReleaseBtn')?.addEventListener('click', () => {
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    state.commitment.auditLog.unshift(`${stamp} — Release request logged for ${state.commitment.trustedContact || 'trusted contact'} (requires Ed25519 signed token via daemon)`);
    saveLocalOnly();
    render();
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
        state = { ...structuredClone(DEFAULT_STATE), ...parsed };
        saveLocalOnly(); render();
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
  btn.addEventListener('click', () => { state.view = btn.dataset.view; saveLocalOnly(); render(); });
});

render();
probeDaemon();
