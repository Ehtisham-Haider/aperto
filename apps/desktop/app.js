const STORAGE_KEY = 'aperto_desktop_state_v1';
const DEFAULT_DAEMON_URL = 'http://127.0.0.1:47321';
const DAEMON_BASE = `${DEFAULT_DAEMON_URL}/api/v1`;

function normalizeDaemonUrl(raw) {
  const input = String(raw ?? '').trim();
  if (!input) {
    return { ok: false, error: 'Daemon URL cannot be empty.' };
  }
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, error: 'Enter a valid URL such as http://127.0.0.1:47321.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// loopback URLs are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Daemon URL must not include credentials.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1' && host !== '[::1]') {
    return { ok: false, error: 'Daemon URL must use a loopback host (127.0.0.1, localhost, or [::1]).' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'Daemon URL must not include query parameters or fragments.' };
  }
  const cleanedPath = parsed.pathname.replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
  if (cleanedPath !== '') {
    return { ok: false, error: 'Daemon URL must not include a custom path (only optional /api/v1).' };
  }
  return { ok: true, url: parsed.origin };
}

function getDaemonBaseUrl() {
  const raw = typeof state === 'object' && state ? state.daemonUrl : DEFAULT_DAEMON_URL;
  const check = normalizeDaemonUrl(raw || DEFAULT_DAEMON_URL);
  return check.ok ? check.url : DEFAULT_DAEMON_URL;
}

function getDaemonApiBase() {
  return `${getDaemonBaseUrl()}/api/v1`;
}

let daemonStatus = {
  connected: false,
  service: null,
  os: null,
  arch: null,
  version: null,
  enforcementEnabled: null,
  commitmentLocked: null,
  autoEnforceIntervalSecs: null,
  hostsFilePath: null,
  configPath: null,
  lastHealthLatencyMs: null,
  lastCheckedAt: null,
  lastHealthError: null,
  lastScan: null,
  hostsPreview: null,
  analytics: null,
  mediaScan: null,
  lastSyncError: null,
  lastActionNotice: null,
};
let daemonConfigCache = null;
let editingScheduleWindowId = null;
let editingAppRuleId = null;
let backupNotice = null;
let analyticsRangeDays = 7;
let analyticsNotice = null;
let goalsNotice = null;
let allowanceNotice = null;
let healthNotice = null;
let mediaScanHistory = [];
let mediaFilterExt = 'all';
let mediaFilterQuery = '';
let mediaSortBy = 'size_desc';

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
    const apiBase = getDaemonApiBase();
    const res = await fetch(`${apiBase}${path}`, {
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
    state.appRules = cfg.appRules.map((r) => normalizeAppRule(r)).filter(Boolean);
    state.blockedApps = state.appRules
      .filter((r) => r.decision === 'block')
      .map((r) => `${r.identifiers.join(', ')} (${r.name})`);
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
      blockedChannels: Array.isArray(cfg.youtube.blockedChannels)
        ? cfg.youtube.blockedChannels
        : state.youtube.blockedChannels,
      allowedKeywords: Array.isArray(cfg.youtube.allowedKeywords)
        ? cfg.youtube.allowedKeywords
        : state.youtube.allowedKeywords,
      blockedKeywords: Array.isArray(cfg.youtube.blockedKeywords)
        ? cfg.youtube.blockedKeywords
        : state.youtube.blockedKeywords,
    };
  }
  if (cfg.instagram) {
    state.instagram = {
      ...state.instagram,
      blockReels: cfg.instagram.blockReels ?? state.instagram.blockReels,
      blockExplore: cfg.instagram.blockExplore ?? state.instagram.blockExplore,
      hideSuggested: cfg.instagram.hideSuggestedPosts ?? cfg.instagram.hideSuggested ?? state.instagram.hideSuggested,
      allowedAccounts: Array.isArray(cfg.instagram.allowedAccounts)
        ? cfg.instagram.allowedAccounts
        : state.instagram.allowedAccounts,
      blockedAccounts: Array.isArray(cfg.instagram.blockedAccounts)
        ? cfg.instagram.blockedAccounts
        : state.instagram.blockedAccounts,
    };
  }
  if (Array.isArray(cfg.scheduleWindows)) {
    state.scheduleWindows = cfg.scheduleWindows.map((w) => normalizeScheduleWindow(w)).filter(Boolean);
    const activeWin = state.scheduleWindows.find((w) => w.enabled) ?? state.scheduleWindows[0];
    if (activeWin?.mode) {
      state.scheduleMode = activeWin.mode;
    }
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
  const startedAt = Date.now();
  const health = await daemonFetch('/health');
  const latencyMs = Math.max(0, Date.now() - startedAt);
  const checkedAt = new Date().toISOString();
  if (health.ok && health.data?.ok) {
    daemonStatus = {
      ...daemonStatus,
      connected: true,
      service: health.data.service ?? 'aperto-daemon',
      os: health.data.os ?? null,
      arch: health.data.arch ?? null,
      version: health.data.version ?? null,
      enforcementEnabled: typeof health.data.enforcementEnabled === 'boolean' ? health.data.enforcementEnabled : null,
      commitmentLocked: typeof health.data.commitmentLocked === 'boolean' ? health.data.commitmentLocked : null,
      autoEnforceIntervalSecs: health.data.autoEnforceIntervalSecs ?? null,
      hostsFilePath: health.data.hostsFilePath ?? null,
      configPath: health.data.configPath ?? null,
      lastHealthLatencyMs: latencyMs,
      lastCheckedAt: checkedAt,
      lastHealthError: null,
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
    daemonStatus = {
      ...daemonStatus,
      connected: false,
      lastHealthLatencyMs: latencyMs,
      lastCheckedAt: checkedAt,
      lastHealthError: health.data?.error || health.error || (health.status ? `HTTP ${health.status}` : 'Unable to reach local daemon.'),
    };
  }
  render();
  return daemonStatus.connected;
}

async function checkDaemonHealth() {
  const connected = await probeDaemon();
  if (connected) {
    const versionText = daemonStatus.version ? ` v${daemonStatus.version}` : '';
    const platformText = daemonStatus.os && daemonStatus.arch ? ` (${daemonStatus.os}/${daemonStatus.arch})` : '';
    healthNotice = {
      isError: false,
      text: `Daemon healthy${versionText}${platformText} — ${daemonStatus.lastHealthLatencyMs}ms.`,
    };
  } else {
    healthNotice = {
      isError: true,
      text: `Health check failed at ${getDaemonBaseUrl()}: ${daemonStatus.lastHealthError || 'offline'}.`,
    };
  }
  render();
}

const DEFAULT_APP_RULES = [
  { id: 'app-steam', name: 'Steam', identifiers: ['steam.exe', 'steam'], category: 'game', decision: 'block' },
  { id: 'app-epic', name: 'Epic Games Launcher', identifiers: ['EpicGamesLauncher.exe'], category: 'game', decision: 'block' },
];

function normalizeAppRule(rule) {
  if (!rule || typeof rule !== 'object') return null;
  const identifiers = Array.isArray(rule.identifiers)
    ? rule.identifiers.map((s) => String(s ?? '').trim()).filter(Boolean)
    : [];
  const name = String(rule.name ?? '').trim();
  if (!name || identifiers.length === 0) return null;
  const decision = ['block', 'allow', 'friction'].includes(rule.decision) ? rule.decision : 'block';
  return {
    id: String(rule.id ?? 'app-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
    name,
    identifiers,
    category: String(rule.category ?? 'game').trim() || 'game',
    decision,
  };
}

function syncLegacyBlockedApps() {
  state.blockedApps = (state.appRules ?? [])
    .filter((r) => r.decision === 'block')
    .map((r) => `${r.identifiers.join(', ')} (${r.name})`);
}

function updateAppRule(id, patch) {
  const list = Array.isArray(state.appRules) ? state.appRules : [];
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) return false;
  const current = list[idx];
  const updated = normalizeAppRule({
    ...current,
    ...patch,
    id: current.id,
  });
  if (!updated) return false;
  const next = list.slice();
  next[idx] = updated;
  state.appRules = next;
  syncLegacyBlockedApps();
  return true;
}

function parseLegacyBlockedApps(list) {
  if (!Array.isArray(list)) return structuredClone(DEFAULT_APP_RULES);
  return list
    .map((entry, idx) => {
      const m = String(entry).match(/^(.+?)\s*\((.+?)\)\s*$/);
      if (m) {
        const ids = m[1].split(',').map((s) => s.trim()).filter(Boolean);
        return normalizeAppRule({ id: `app-legacy-${idx}`, name: m[2].trim(), identifiers: ids, category: 'game', decision: 'block' });
      }
      const id = String(entry).trim();
      return id ? normalizeAppRule({ id: `app-legacy-${idx}`, name: id, identifiers: [id], category: 'other', decision: 'block' }) : null;
    })
    .filter(Boolean);
}

const SCHEDULE_MODES = ['focus', 'study', 'exam', 'work', 'custom', 'recreation'];
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DEFAULT_SCHEDULE_WINDOWS = [
  {
    id: 'w-focus',
    name: 'Deep Focus Morning',
    mode: 'study',
    daysOfWeek: [1, 2, 3, 4, 5],
    startMinute: 480,
    endMinute: 720,
    allDay: false,
    enabled: true,
  },
];

function formatMinutesHHMM(minutes) {
  const m = Math.max(0, Math.min(1439, Math.round(Number(minutes) || 0)));
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseHHMMToMinutes(value, fallback = 480) {
  const m = String(value ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return hh * 60 + mm;
}

function formatScheduleDays(days) {
  const norm = [...new Set((Array.isArray(days) ? days : []).map(Number).filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  if (norm.length === 7) return 'Every day';
  if (norm.length === 5 && norm.every((d, i) => d === i + 1)) return 'Mon–Fri';
  if (norm.length === 2 && norm[0] === 0 && norm[1] === 6) return 'Weekends';
  return norm.map((d) => DAY_LABELS[d]).join(', ') || 'No days';
}

function normalizeScheduleWindow(win) {
  if (!win || typeof win !== 'object') return null;
  const name = String(win.name ?? '').trim();
  if (!name) return null;
  const mode = SCHEDULE_MODES.includes(win.mode) ? win.mode : 'study';
  const rawDays = Array.isArray(win.daysOfWeek) ? win.daysOfWeek : [];
  const daysOfWeek = [...new Set(rawDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  const allDay = Boolean(win.allDay);
  const startMinute = allDay ? 0 : Math.max(0, Math.min(1439, Math.round(Number(win.startMinute ?? 480))));
  const endMinute = allDay ? 1439 : Math.max(0, Math.min(1439, Math.round(Number(win.endMinute ?? 720))));
  return {
    id: String(win.id ?? 'w-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
    name,
    mode,
    daysOfWeek: daysOfWeek.length > 0 ? daysOfWeek : [1, 2, 3, 4, 5],
    startMinute,
    endMinute,
    allDay,
    enabled: typeof win.enabled === 'boolean' ? win.enabled : true,
  };
}

function addScheduleWindow(raw) {
  const win = normalizeScheduleWindow(raw);
  if (!win) return null;
  state.scheduleWindows = [...(Array.isArray(state.scheduleWindows) ? state.scheduleWindows : []), win];
  return win;
}

function toggleScheduleWindow(id) {
  const target = (state.scheduleWindows ?? []).find((w) => w.id === id);
  if (!target) return false;
  target.enabled = !target.enabled;
  return true;
}

function removeScheduleWindow(id) {
  const list = Array.isArray(state.scheduleWindows) ? state.scheduleWindows : [];
  const next = list.filter((w) => w.id !== id);
  if (next.length === list.length) return false;
  state.scheduleWindows = next;
  return true;
}

function updateScheduleWindowMode(id, mode) {
  if (!SCHEDULE_MODES.includes(mode)) return false;
  const target = (state.scheduleWindows ?? []).find((w) => w.id === id);
  if (!target) return false;
  target.mode = mode;
  const firstEnabled = (state.scheduleWindows ?? []).find((w) => w.enabled) ?? state.scheduleWindows[0];
  if (firstEnabled?.id === id) state.scheduleMode = mode;
  return true;
}

function updateScheduleWindow(id, patch) {
  const list = Array.isArray(state.scheduleWindows) ? state.scheduleWindows : [];
  const idx = list.findIndex((w) => w.id === id);
  if (idx === -1) return null;
  const existing = list[idx];
  const candidate = normalizeScheduleWindow({
    ...existing,
    ...patch,
    id: existing.id,
    enabled: typeof patch?.enabled === 'boolean' ? patch.enabled : existing.enabled,
  });
  if (!candidate) return null;
  list[idx] = candidate;
  const firstEnabled = list.find((w) => w.enabled) ?? list[0];
  if (firstEnabled?.id === id) state.scheduleMode = candidate.mode;
  return candidate;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function validateImportedConfig(parsed) {
  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Config root must be a JSON object.' };
  }
  const recognizedKeys = [
    'goals',
    'tasks',
    'youtube',
    'instagram',
    'blockedDomains',
    'blockedWebsites',
    'appRules',
    'blockedApps',
    'scheduleWindows',
    'scheduleMode',
    'allowance',
    'commitment',
    'streakDays',
    'enabled',
    'analytics',
  ];
  const hasRecognized = recognizedKeys.some((k) => Object.prototype.hasOwnProperty.call(parsed, k));
  if (!hasRecognized) {
    return { ok: false, error: 'JSON does not contain any recognized Aperto policy fields.' };
  }
  if ('goals' in parsed) {
    if (!Array.isArray(parsed.goals)) return { ok: false, error: '"goals" must be an array.' };
    for (const g of parsed.goals) {
      if (!isPlainObject(g) || typeof g.title !== 'string' || !g.title.trim()) {
        return { ok: false, error: 'Each goal must be an object with a non-empty string "title".' };
      }
      if ('milestones' in g && g.milestones !== undefined) {
        if (!Array.isArray(g.milestones)) {
          return { ok: false, error: 'Goal "milestones" must be an array.' };
        }
        for (const m of g.milestones) {
          if (!isPlainObject(m) || typeof m.title !== 'string' || !m.title.trim()) {
            return { ok: false, error: 'Each milestone must be an object with a non-empty string "title".' };
          }
        }
      }
    }
  }
  if ('tasks' in parsed) {
    if (!Array.isArray(parsed.tasks)) return { ok: false, error: '"tasks" must be an array.' };
    for (const t of parsed.tasks) {
      if (!isPlainObject(t) || typeof t.title !== 'string' || !t.title.trim()) {
        return { ok: false, error: 'Each task must be an object with a non-empty string "title".' };
      }
    }
  }
  if ('blockedDomains' in parsed && !isStringArray(parsed.blockedDomains)) {
    return { ok: false, error: '"blockedDomains" must be an array of strings.' };
  }
  if ('blockedWebsites' in parsed && !isStringArray(parsed.blockedWebsites)) {
    return { ok: false, error: '"blockedWebsites" must be an array of strings.' };
  }
  if ('blockedApps' in parsed && !isStringArray(parsed.blockedApps)) {
    return { ok: false, error: '"blockedApps" must be an array of strings.' };
  }
  if ('appRules' in parsed) {
    if (!Array.isArray(parsed.appRules)) return { ok: false, error: '"appRules" must be an array.' };
    for (const r of parsed.appRules) {
      if (!normalizeAppRule(r)) {
        return { ok: false, error: 'Each app rule must include a non-empty "name" and "identifiers" array.' };
      }
    }
  }
  if ('scheduleWindows' in parsed) {
    if (!Array.isArray(parsed.scheduleWindows)) {
      return { ok: false, error: '"scheduleWindows" must be an array.' };
    }
    for (const w of parsed.scheduleWindows) {
      if (!normalizeScheduleWindow(w)) {
        return { ok: false, error: 'Each schedule window must be an object with a non-empty "name".' };
      }
    }
  }
  if ('scheduleMode' in parsed && !SCHEDULE_MODES.includes(parsed.scheduleMode)) {
    return { ok: false, error: `"scheduleMode" must be one of: ${SCHEDULE_MODES.join(', ')}.` };
  }
  if ('youtube' in parsed) {
    if (!isPlainObject(parsed.youtube)) return { ok: false, error: '"youtube" must be an object.' };
    const ytBools = ['blockEntireSite', 'blockShorts', 'hideHomeFeed', 'hideRecommendations', 'disableAutoplay', 'allowProgramming', 'allowEducational', 'blockGaming', 'blockEntertainment'];
    for (const key of ytBools) {
      if (key in parsed.youtube && typeof parsed.youtube[key] !== 'boolean') {
        return { ok: false, error: `"youtube.${key}" must be a boolean.` };
      }
    }
    const ytLists = ['allowedChannels', 'blockedChannels', 'allowedKeywords', 'blockedKeywords'];
    for (const key of ytLists) {
      if (key in parsed.youtube && !isStringArray(parsed.youtube[key])) {
        return { ok: false, error: `"youtube.${key}" must be an array of strings.` };
      }
    }
  }
  if ('instagram' in parsed) {
    if (!isPlainObject(parsed.instagram)) return { ok: false, error: '"instagram" must be an object.' };
    const igBools = ['blockEntireSite', 'blockReels', 'blockExplore', 'hideSuggested', 'hideSuggestedPosts'];
    for (const key of igBools) {
      if (key in parsed.instagram && typeof parsed.instagram[key] !== 'boolean') {
        return { ok: false, error: `"instagram.${key}" must be a boolean.` };
      }
    }
    const igLists = ['allowedAccounts', 'blockedAccounts'];
    for (const key of igLists) {
      if (key in parsed.instagram && !isStringArray(parsed.instagram[key])) {
        return { ok: false, error: `"instagram.${key}" must be an array of strings.` };
      }
    }
  }
  if ('allowance' in parsed) {
    if (!isPlainObject(parsed.allowance)) return { ok: false, error: '"allowance" must be an object.' };
    const a = parsed.allowance;
    for (const key of ['limitMinutes', 'dailyLimitMinutes']) {
      if (key in a && (typeof a[key] !== 'number' || !Number.isFinite(a[key]) || a[key] < 0 || a[key] > 1440)) {
        return { ok: false, error: `"allowance.${key}" must be a number between 0 and 1440.` };
      }
    }
    if ('usedMinutes' in a && (typeof a.usedMinutes !== 'number' || !Number.isFinite(a.usedMinutes) || a.usedMinutes < 0)) {
      return { ok: false, error: '"allowance.usedMinutes" must be a non-negative number.' };
    }
    if ('resetHour' in a && (!Number.isInteger(a.resetHour) || a.resetHour < 0 || a.resetHour > 23)) {
      return { ok: false, error: '"allowance.resetHour" must be an integer between 0 and 23.' };
    }
    if ('resetMinute' in a && (!Number.isInteger(a.resetMinute) || a.resetMinute < 0 || a.resetMinute > 59)) {
      return { ok: false, error: '"allowance.resetMinute" must be an integer between 0 and 59.' };
    }
    if ('resetTime' in a && (typeof a.resetTime !== 'string' || !/^\d{1,2}:\d{2}$/.test(a.resetTime.trim()))) {
      return { ok: false, error: '"allowance.resetTime" must be formatted as HH:MM.' };
    }
  }
  if ('streakDays' in parsed && (typeof parsed.streakDays !== 'number' || !Number.isFinite(parsed.streakDays) || parsed.streakDays < 0)) {
    return { ok: false, error: '"streakDays" must be a non-negative number.' };
  }
  if ('commitment' in parsed && parsed.commitment !== null && !isPlainObject(parsed.commitment)) {
    return { ok: false, error: '"commitment" must be an object or null.' };
  }
  return { ok: true };
}

function normalizeImportedState(parsed) {
  const check = validateImportedConfig(parsed);
  if (!check.ok) return check;
  const next = structuredClone(DEFAULT_STATE);
  next.view = state.view;
  if (typeof parsed.streakDays === 'number') next.streakDays = Math.floor(parsed.streakDays);
  if (Array.isArray(parsed.goals)) {
    next.goals = parsed.goals.map((g, gi) => ({
      id: String(g.id ?? `g-import-${gi}`),
      title: g.title.trim(),
      horizon: String(g.horizon ?? 'Annual Goal'),
      category: String(g.category ?? 'custom'),
      milestones: Array.isArray(g.milestones)
        ? g.milestones.map((m, mi) => ({
            id: String(m.id ?? `m-import-${gi}-${mi}`),
            title: m.title.trim(),
            done: Boolean(m.completed ?? m.done),
          }))
        : [],
    }));
  }
  if (Array.isArray(parsed.tasks)) {
    next.tasks = parsed.tasks.map((t, ti) => ({
      id: String(t.id ?? `t-import-${ti}`),
      goalId: String(t.goalId ?? 'g1'),
      title: t.title.trim(),
      cadence: String(t.cadence ?? 'daily'),
      done: Boolean(t.completed ?? t.done),
    }));
  }
  if (Array.isArray(parsed.blockedDomains)) {
    next.blockedWebsites = parsed.blockedDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean);
  } else if (Array.isArray(parsed.blockedWebsites)) {
    next.blockedWebsites = parsed.blockedWebsites.map((d) => String(d).trim().toLowerCase()).filter(Boolean);
  }
  if (Array.isArray(parsed.appRules)) {
    next.appRules = parsed.appRules.map((r) => normalizeAppRule(r)).filter(Boolean);
    next.blockedApps = next.appRules
      .filter((r) => r.decision === 'block')
      .map((r) => `${r.identifiers.join(', ')} (${r.name})`);
  } else if (Array.isArray(parsed.blockedApps)) {
    next.appRules = parseLegacyBlockedApps(parsed.blockedApps);
    next.blockedApps = [...parsed.blockedApps];
  }
  if (isPlainObject(parsed.youtube)) {
    next.youtube = {
      ...next.youtube,
      blockShorts: parsed.youtube.blockShorts ?? next.youtube.blockShorts,
      hideHomeFeed: parsed.youtube.hideHomeFeed ?? next.youtube.hideHomeFeed,
      hideRecommendations: parsed.youtube.hideRecommendations ?? next.youtube.hideRecommendations,
      disableAutoplay: parsed.youtube.disableAutoplay ?? next.youtube.disableAutoplay,
      allowProgramming: parsed.youtube.allowProgramming ?? next.youtube.allowProgramming,
      blockGaming: parsed.youtube.blockGaming ?? next.youtube.blockGaming,
      allowedChannels: Array.isArray(parsed.youtube.allowedChannels)
        ? parsed.youtube.allowedChannels.map((s) => String(s).trim()).filter(Boolean)
        : next.youtube.allowedChannels,
      blockedChannels: Array.isArray(parsed.youtube.blockedChannels)
        ? parsed.youtube.blockedChannels.map((s) => String(s).trim()).filter(Boolean)
        : next.youtube.blockedChannels,
      allowedKeywords: Array.isArray(parsed.youtube.allowedKeywords)
        ? parsed.youtube.allowedKeywords.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
        : next.youtube.allowedKeywords,
      blockedKeywords: Array.isArray(parsed.youtube.blockedKeywords)
        ? parsed.youtube.blockedKeywords.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
        : next.youtube.blockedKeywords,
    };
  }
  if (isPlainObject(parsed.instagram)) {
    next.instagram = {
      ...next.instagram,
      blockReels: parsed.instagram.blockReels ?? next.instagram.blockReels,
      blockExplore: parsed.instagram.blockExplore ?? next.instagram.blockExplore,
      hideSuggested: parsed.instagram.hideSuggestedPosts ?? parsed.instagram.hideSuggested ?? next.instagram.hideSuggested,
      allowedAccounts: Array.isArray(parsed.instagram.allowedAccounts)
        ? parsed.instagram.allowedAccounts.map((s) => normalizeSocialEntry('instagram', 'allowedAccounts', s)).filter(Boolean)
        : next.instagram.allowedAccounts,
      blockedAccounts: Array.isArray(parsed.instagram.blockedAccounts)
        ? parsed.instagram.blockedAccounts.map((s) => normalizeSocialEntry('instagram', 'blockedAccounts', s)).filter(Boolean)
        : next.instagram.blockedAccounts,
    };
  }
  if (Array.isArray(parsed.scheduleWindows)) {
    next.scheduleWindows = parsed.scheduleWindows.map((w) => normalizeScheduleWindow(w)).filter(Boolean);
    const activeWin = next.scheduleWindows.find((w) => w.enabled) ?? next.scheduleWindows[0];
    if (activeWin?.mode) next.scheduleMode = activeWin.mode;
  }
  if (typeof parsed.scheduleMode === 'string' && SCHEDULE_MODES.includes(parsed.scheduleMode)) {
    next.scheduleMode = parsed.scheduleMode;
  }
  if (isPlainObject(parsed.allowance)) {
    const a = parsed.allowance;
    next.allowance = {
      usedMinutes: typeof a.usedMinutes === 'number' ? a.usedMinutes : next.allowance.usedMinutes,
      limitMinutes:
        typeof a.dailyLimitMinutes === 'number'
          ? a.dailyLimitMinutes
          : typeof a.limitMinutes === 'number'
            ? a.limitMinutes
            : next.allowance.limitMinutes,
      resetTime:
        typeof a.resetTime === 'string'
          ? a.resetTime.trim()
          : typeof a.resetHour === 'number' && typeof a.resetMinute === 'number'
            ? `${String(a.resetHour).padStart(2, '0')}:${String(a.resetMinute).padStart(2, '0')}`
            : next.allowance.resetTime,
    };
  }
  return { ok: true, state: next };
}

function applyImportedConfigOffline(parsed) {
  const check = validateImportedConfig(parsed);
  if (!check.ok) return check;
  if (state.commitment?.active) {
    return {
      ok: false,
      error: 'Cannot overwrite configuration offline while a Commitment Lock is active.',
    };
  }
  return normalizeImportedState(parsed);
}

function buildDaemonPayloadFromImport(parsed) {
  const normalized = normalizeImportedState(parsed);
  if (!normalized.ok) return normalized;
  return { ok: true, payload: buildDaemonPayloadFromState(normalized.state, daemonConfigCache) };
}

const DEFAULT_STATE = {
  view: 'dashboard',
  daemonUrl: DEFAULT_DAEMON_URL,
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
    blockedChannels: [],
    allowedKeywords: ['tutorial', 'programming', 'course', 'lecture', 'algorithm', 'rust', 'typescript'],
    blockedKeywords: ['prank', 'reaction', 'drama', 'gameplay', 'stream highlights', 'shorts'],
  },
  instagram: { blockReels: true, blockExplore: true, hideSuggested: true, allowedAccounts: [], blockedAccounts: [] },
  blockedWebsites: ['twitch.tv', 'netflix.com', 'tiktok.com', 'facebook.com'],
  blockedApps: ['steam.exe (Steam)', 'EpicGamesLauncher.exe (Epic Games)'],
  appRules: structuredClone(DEFAULT_APP_RULES),
  scheduleMode: 'study',
  scheduleWindows: structuredClone(DEFAULT_SCHEDULE_WINDOWS),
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
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const merged = { ...structuredClone(DEFAULT_STATE), ...parsed };
    const daemonCheck = normalizeDaemonUrl(parsed.daemonUrl || DEFAULT_DAEMON_URL);
    merged.daemonUrl = daemonCheck.ok ? daemonCheck.url : DEFAULT_DAEMON_URL;
    if (!Array.isArray(parsed.appRules)) {
      merged.appRules = parseLegacyBlockedApps(parsed.blockedApps);
    } else {
      merged.appRules = parsed.appRules.map((r) => normalizeAppRule(r)).filter(Boolean);
    }
    if (!Array.isArray(parsed.scheduleWindows)) {
      merged.scheduleWindows = structuredClone(DEFAULT_SCHEDULE_WINDOWS);
      merged.scheduleWindows[0].mode = SCHEDULE_MODES.includes(parsed.scheduleMode) ? parsed.scheduleMode : 'study';
    } else {
      merged.scheduleWindows = parsed.scheduleWindows.map((w) => normalizeScheduleWindow(w)).filter(Boolean);
    }
    return merged;
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function buildDaemonPayloadFromState(targetState, baseCfg = daemonConfigCache) {
  const base = baseCfg ?? {};
  const baseYt = base.youtube ?? {};
  const baseIg = base.instagram ?? {};
  const baseAllowance = base.allowance ?? {};
  const windowsPayload = Array.isArray(targetState.scheduleWindows)
    ? targetState.scheduleWindows.map((w) => normalizeScheduleWindow(w)).filter(Boolean)
    : [];
  const resetMatch = String(targetState.allowance.resetTime ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
  const resetHour = resetMatch ? Number(resetMatch[1]) : (typeof baseAllowance.resetHour === 'number' ? baseAllowance.resetHour : 4);
  const resetMinute = resetMatch ? Number(resetMatch[2]) : (typeof baseAllowance.resetMinute === 'number' ? baseAllowance.resetMinute : 0);

  return {
    enabled: typeof base.enabled === 'boolean' ? base.enabled : true,
    goals: targetState.goals.map((g) => ({
      id: g.id,
      title: g.title,
      horizon: g.horizon,
      category: g.category ?? 'custom',
      milestones: (g.milestones ?? []).map((m) => ({ id: m.id, title: m.title, completed: Boolean(m.done) })),
    })),
    tasks: targetState.tasks.map((t) => ({
      id: t.id,
      goalId: t.goalId ?? 'g1',
      title: t.title,
      cadence: t.cadence ?? 'daily',
      completed: Boolean(t.done),
    })),
    youtube: {
      blockEntireSite: Boolean(baseYt.blockEntireSite),
      blockShorts: Boolean(targetState.youtube.blockShorts),
      hideHomeFeed: Boolean(targetState.youtube.hideHomeFeed),
      hideRecommendations: Boolean(targetState.youtube.hideRecommendations),
      disableAutoplay: Boolean(targetState.youtube.disableAutoplay),
      blockGaming: Boolean(targetState.youtube.blockGaming),
      blockEntertainment: baseYt.blockEntertainment ?? true,
      allowEducational: baseYt.allowEducational ?? true,
      allowProgramming: Boolean(targetState.youtube.allowProgramming),
      allowedChannels: targetState.youtube.allowedChannels ?? [],
      blockedChannels: targetState.youtube.blockedChannels ?? baseYt.blockedChannels ?? [],
      allowedKeywords: targetState.youtube.allowedKeywords ?? baseYt.allowedKeywords ?? ['tutorial', 'programming', 'course', 'lecture', 'algorithm', 'rust', 'typescript'],
      blockedKeywords: targetState.youtube.blockedKeywords ?? baseYt.blockedKeywords ?? ['prank', 'reaction', 'drama', 'gameplay', 'stream highlights', 'shorts'],
    },
    instagram: {
      blockEntireSite: Boolean(baseIg.blockEntireSite),
      blockReels: Boolean(targetState.instagram.blockReels),
      blockExplore: Boolean(targetState.instagram.blockExplore),
      hideSuggestedPosts: Boolean(targetState.instagram.hideSuggested),
      blockedAccounts: targetState.instagram.blockedAccounts ?? baseIg.blockedAccounts ?? [],
      allowedAccounts: targetState.instagram.allowedAccounts ?? baseIg.allowedAccounts ?? [],
    },
    blockedDomains: targetState.blockedWebsites ?? [],
    appRules: Array.isArray(targetState.appRules)
      ? targetState.appRules.map((r) => normalizeAppRule(r)).filter(Boolean)
      : structuredClone(DEFAULT_APP_RULES),
    scheduleWindows: windowsPayload,
    allowance: {
      dailyLimitMinutes: Number.isFinite(Number(targetState.allowance.limitMinutes)) ? Number(targetState.allowance.limitMinutes) : 120,
      usedMinutes: Number.isFinite(Number(targetState.allowance.usedMinutes)) ? Number(targetState.allowance.usedMinutes) : 0,
      resetHour,
      resetMinute,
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

function buildDaemonPayload() {
  return buildDaemonPayloadFromState(state, daemonConfigCache);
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

async function consumeAllowance(minutes) {
  const safeMinutes = Math.round(Number(minutes));
  if (!Number.isFinite(safeMinutes) || safeMinutes < 1 || safeMinutes > 1440) {
    allowanceNotice = { isError: true, text: 'Minutes must be between 1 and 1440.' };
    render();
    return;
  }

  if (daemonStatus.connected) {
    const res = await daemonFetch('/allowance/consume', {
      method: 'POST',
      body: JSON.stringify({ minutes: safeMinutes }),
    });
    if (!res.ok) {
      allowanceNotice = {
        isError: true,
        text: res.data?.error || 'Unable to log recreation usage with local daemon.',
      };
      render();
      return;
    }
    const nextUsed = Number.isFinite(Number(res.data?.usedMinutes))
      ? Math.max(0, Number(res.data.usedMinutes))
      : Math.max(0, (Number(state.allowance.usedMinutes) || 0) + safeMinutes);
    const nextLimit = Number.isFinite(Number(res.data?.dailyLimitMinutes))
      ? Math.max(0, Number(res.data.dailyLimitMinutes))
      : Math.max(0, Number(state.allowance.limitMinutes) || 0);
    const remaining = Number.isFinite(Number(res.data?.allowanceRemainingMinutes))
      ? Math.max(0, Number(res.data.allowanceRemainingMinutes))
      : Math.max(0, nextLimit - nextUsed);

    state.allowance.usedMinutes = nextUsed;
    state.allowance.limitMinutes = nextLimit;
    if (daemonConfigCache && typeof daemonConfigCache === 'object') {
      daemonConfigCache.allowance = {
        ...(daemonConfigCache.allowance && typeof daemonConfigCache.allowance === 'object' ? daemonConfigCache.allowance : {}),
        usedMinutes: nextUsed,
        dailyLimitMinutes: nextLimit,
      };
    }
    saveLocalOnly();
    allowanceNotice = {
      isError: false,
      text: `Logged +${safeMinutes}m via local daemon (${nextUsed}m / ${nextLimit}m used, ${remaining}m remaining).`,
    };
    render();
    return;
  }

  const limit = Math.max(0, Number(state.allowance.limitMinutes) || 0);
  const currentUsed = Math.max(0, Number(state.allowance.usedMinutes) || 0);
  state.allowance.usedMinutes = limit > 0 ? Math.min(limit, currentUsed + safeMinutes) : currentUsed + safeMinutes;
  const remaining = Math.max(0, limit - state.allowance.usedMinutes);
  saveLocalOnly();
  allowanceNotice = {
    isError: false,
    text: `Logged +${safeMinutes}m locally while offline (${state.allowance.usedMinutes}m / ${limit}m used, ${remaining}m remaining).`,
  };
  render();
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

function buildDailyAnalyticsSeries(dailyCounts, days = 7, referenceDate = new Date()) {
  const safeDays = days === 30 ? 30 : days === 14 ? 14 : 7;
  const counts = dailyCounts && typeof dailyCounts === 'object' ? dailyCounts : {};
  const end = new Date(Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate()));
  const series = [];
  let total = 0;
  let peak = { dateKey: '', label: '—', count: 0 };

  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const d = new Date(end.getTime());
    d.setUTCDate(end.getUTCDate() - offset);
    const dateKey = d.toISOString().slice(0, 10);
    const raw = Number(counts[dateKey]);
    const count = Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
    const label = dateKey.slice(5);
    series.push({ dateKey, label, count });
    total += count;
    if (count > peak.count) {
      peak = { dateKey, label, count };
    }
  }

  return {
    days: safeDays,
    series,
    total,
    peak,
    average: Number((total / safeDays).toFixed(1)),
  };
}

function buildSortedBreakdown(countsMap, limit = 6) {
  if (!countsMap || typeof countsMap !== 'object') return [];
  const entries = Object.entries(countsMap)
    .map(([key, value]) => ({
      key: String(key),
      count: Number.isFinite(Number(value)) && Number(value) > 0 ? Math.round(Number(value)) : 0,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

  const total = entries.reduce((sum, item) => sum + item.count, 0);
  const max = entries[0]?.count ?? 0;
  const sliced = Number.isFinite(limit) && limit > 0 ? entries.slice(0, limit) : entries;
  return sliced.map((item) => ({
    ...item,
    sharePct: total > 0 ? Math.round((item.count / total) * 100) : 0,
    barPct: max > 0 ? Math.max(4, Math.round((item.count / max) * 100)) : 0,
  }));
}

function sanitizeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

function buildAnalyticsCsv(analytics) {
  const safe = analytics && typeof analytics === 'object' ? analytics : {};
  const lines = ['section,key,count'];
  const totalBlocked = Number.isFinite(Number(safe.totalBlocked)) ? Math.max(0, Math.round(Number(safe.totalBlocked))) : 0;
  const blockedToday = Number.isFinite(Number(safe.blockedToday)) ? Math.max(0, Math.round(Number(safe.blockedToday))) : 0;
  lines.push(['summary', 'totalBlocked', totalBlocked].map(sanitizeCsvCell).join(','));
  lines.push(['summary', 'blockedToday', blockedToday].map(sanitizeCsvCell).join(','));

  const daily = safe.dailyCounts && typeof safe.dailyCounts === 'object' ? safe.dailyCounts : {};
  Object.keys(daily)
    .sort()
    .forEach((dateKey) => {
      const count = Number.isFinite(Number(daily[dateKey])) && Number(daily[dateKey]) > 0 ? Math.round(Number(daily[dateKey])) : 0;
      lines.push(['daily', dateKey, count].map(sanitizeCsvCell).join(','));
    });

  buildSortedBreakdown(safe.blockedByPlatform, 0).forEach((item) => {
    lines.push(['platform', item.key, item.count].map(sanitizeCsvCell).join(','));
  });
  buildSortedBreakdown(safe.blockedByDomain, 0).forEach((item) => {
    lines.push(['domain', item.key, item.count].map(sanitizeCsvCell).join(','));
  });

  return lines.join('\n') + '\n';
}

async function refreshAnalytics() {
  if (!daemonStatus.connected) {
    analyticsNotice = { text: 'Daemon is offline. Start aperto-daemon to refresh live analytics.', isError: true };
    render();
    return false;
  }
  const res = await daemonFetch('/analytics');
  if (res.ok && res.data?.ok) {
    daemonStatus.analytics = res.data;
    analyticsNotice = { text: 'Analytics refreshed from aperto-daemon.', isError: false };
    render();
    return true;
  }
  analyticsNotice = { text: res.data?.error ?? `Failed to refresh analytics (HTTP ${res.status}).`, isError: true };
  render();
  return false;
}

function renderAnalyticsBreakdown(items, emptyMessage, fillClass) {
  if (!items.length) {
    return `<div style="font-size:12px;color:#64748B;">${escapeHtml(emptyMessage)}</div>`;
  }
  return items
    .map(
      (item) => `<div class="breakdown-row">
        <div class="breakdown-meta">
          <span>${escapeHtml(item.key)}</span>
          <span class="breakdown-val">${item.count} (${item.sharePct}%)</span>
        </div>
        <div class="bar-track" style="margin:5px 0 0;height:7px;">
          <div class="bar-fill ${fillClass}" style="width:${item.barPct}%"></div>
        </div>
      </div>`
    )
    .join('');
}

function renderAnalyticsCard() {
  if (!daemonStatus.analytics) {
    return daemonStatus.connected
      ? `<div class="card" style="margin-top:16px;">
          <div class="analytics-header">
            <h2>Local Focus Analytics</h2>
            <button type="button" class="btn" id="refreshAnalyticsBtn">Refresh</button>
          </div>
          <p style="font-size:13px;color:#64748B;margin:0;">Analytics data has not been loaded yet. Click <strong>Refresh</strong> to query aperto-daemon.</p>
        </div>`
      : '';
  }

  const analytics = daemonStatus.analytics;
  const trend = buildDailyAnalyticsSeries(analytics.dailyCounts, analyticsRangeDays);
  const maxDayCount = Math.max(1, ...trend.series.map((d) => d.count));
  const platforms = buildSortedBreakdown(analytics.blockedByPlatform, 6);
  const domains = buildSortedBreakdown(analytics.blockedByDomain, 6);
  const hasAnyBlocks =
    Number(analytics.totalBlocked ?? 0) > 0 || trend.total > 0 || platforms.length > 0 || domains.length > 0;

  return `
    <div class="card" style="margin-top:16px;">
      <div class="analytics-header">
        <div>
          <h2 style="margin-bottom:2px;">Local Focus Analytics</h2>
          <span style="font-size:12px;color:#64748B;">Stored locally by aperto-daemon • Zero telemetry</span>
        </div>
        <div class="analytics-actions">
          <button type="button" class="btn ${analyticsRangeDays === 7 ? 'btn-active' : ''}" data-analytics-range="7">7d</button>
          <button type="button" class="btn ${analyticsRangeDays === 14 ? 'btn-active' : ''}" data-analytics-range="14">14d</button>
          <button type="button" class="btn" id="refreshAnalyticsBtn">Refresh</button>
          <button type="button" class="btn" id="exportAnalyticsCsvBtn">Export CSV</button>
        </div>
      </div>
      ${analyticsNotice ? `<div style="font-size:12.5px;margin-bottom:12px;color:${analyticsNotice.isError ? '#DC2626' : '#0F766E'};">${escapeHtml(analyticsNotice.text)}</div>` : ''}
      <div class="analytics-summary">
        <div class="analytics-stat">
          <span class="kpi-label">${trend.days}-Day Blocks</span>
          <strong>${trend.total}</strong>
        </div>
        <div class="analytics-stat">
          <span class="kpi-label">Daily Average</span>
          <strong>${trend.average}</strong>
        </div>
        <div class="analytics-stat">
          <span class="kpi-label">Peak Day</span>
          <strong>${trend.peak.count > 0 ? `${escapeHtml(trend.peak.label)} (${trend.peak.count})` : '—'}</strong>
        </div>
      </div>
      ${hasAnyBlocks ? `
      <div style="margin:14px 0 18px;">
        <div style="font-size:12px;font-weight:600;color:#64748B;margin-bottom:8px;">Daily Distractions Blocked (${trend.days} days)</div>
        <div class="analytics-chart" role="img" aria-label="Daily distractions blocked over the last ${trend.days} days">
          ${trend.series
            .map((day) => {
              const heightPct = day.count > 0 ? Math.max(8, Math.round((day.count / maxDayCount) * 100)) : 2;
              return `<div class="analytics-col" title="${escapeHtml(day.dateKey)}: ${day.count} blocked">
                <span class="analytics-bar-count">${day.count > 0 ? day.count : ''}</span>
                <div class="analytics-bar-wrap">
                  <div class="analytics-bar ${day.count === 0 ? 'empty' : ''}" style="height:${heightPct}%"></div>
                </div>
                <span class="analytics-bar-label">${escapeHtml(day.label)}</span>
              </div>`;
            })
            .join('')}
        </div>
      </div>
      <div class="grid-2" style="margin-bottom:0;">
        <div>
          <div style="font-size:12px;font-weight:600;color:#64748B;margin-bottom:8px;">By Platform</div>
          ${renderAnalyticsBreakdown(platforms, 'No platform blocks recorded yet.', 'amber')}
        </div>
        <div>
          <div style="font-size:12px;font-weight:600;color:#64748B;margin-bottom:8px;">Top Blocked Domains</div>
          ${renderAnalyticsBreakdown(domains, 'No domain blocks recorded yet.', 'danger')}
        </div>
      </div>` : `<div style="font-size:13px;color:#64748B;padding:12px 0;">No distraction blocks recorded yet. Blocks reported by aperto-daemon or the browser extension will appear here automatically.</div>`}
    </div>`;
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
    ${renderAnalyticsCard()}
  `;
}

function buildGoalProgressReview(periodDays = 7, now = new Date()) {
  const safeDays = periodDays === 30 ? 30 : 7;
  const periodLabel = safeDays === 30 ? 'Monthly' : 'Weekly';
  const refDate = now instanceof Date ? now : new Date(now);
  const generatedAt = refDate.toISOString().slice(0, 10);
  const goals = Array.isArray(state.goals) ? state.goals : [];
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];

  let totalMilestones = 0;
  let completedMilestones = 0;
  const goalSummaries = goals.map((g) => {
    const ms = Array.isArray(g.milestones) ? g.milestones : [];
    const doneMs = ms.filter((m) => m.done).length;
    totalMilestones += ms.length;
    completedMilestones += doneMs;
    const linked = tasks.filter((t) => t.goalId === g.id);
    const linkedDone = linked.filter((t) => t.done).length;
    return {
      id: String(g.id ?? ''),
      title: String(g.title ?? ''),
      horizon: String(g.horizon ?? ''),
      completedMilestones: doneMs,
      totalMilestones: ms.length,
      milestonePct: ms.length ? Math.round((doneMs / ms.length) * 100) : 0,
      linkedTasksDone: linkedDone,
      linkedTasksTotal: linked.length,
    };
  });

  const completedTasks = tasks.filter((t) => t.done).length;
  const tasksByCadence = {};
  tasks.forEach((t) => {
    const key = String(t.cadence || 'daily').toLowerCase();
    if (!tasksByCadence[key]) tasksByCadence[key] = { done: 0, total: 0 };
    tasksByCadence[key].total += 1;
    if (t.done) tasksByCadence[key].done += 1;
  });

  let analyticsSummary = null;
  if (daemonStatus.analytics && typeof daemonStatus.analytics === 'object') {
    const trend = buildDailyAnalyticsSeries(daemonStatus.analytics.dailyCounts, safeDays, refDate);
    analyticsSummary = {
      totalBlocked: Number.isFinite(Number(daemonStatus.analytics.totalBlocked))
        ? Math.max(0, Math.round(Number(daemonStatus.analytics.totalBlocked)))
        : 0,
      periodBlocked: trend.total,
      dailyAverage: trend.average,
      peakDay: trend.peak.count > 0 ? trend.peak : null,
      topPlatforms: buildSortedBreakdown(daemonStatus.analytics.blockedByPlatform, 3),
      topDomains: buildSortedBreakdown(daemonStatus.analytics.blockedByDomain, 3),
    };
  }

  return {
    periodDays: safeDays,
    periodLabel,
    generatedAt,
    totalGoals: goals.length,
    completedMilestones,
    totalMilestones,
    milestonePct: totalMilestones ? Math.round((completedMilestones / totalMilestones) * 100) : 0,
    completedTasks,
    totalTasks: tasks.length,
    taskPct: tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0,
    tasksByCadence,
    streakDays: Number(state.streakDays) || 0,
    allowance: {
      usedMinutes: Number(state.allowance?.usedMinutes) || 0,
      limitMinutes: Number(state.allowance?.limitMinutes) || 0,
      resetTime: String(state.allowance?.resetTime ?? '04:00'),
    },
    commitment: {
      active: Boolean(state.commitment?.active),
      name: String(state.commitment?.name ?? ''),
    },
    goalSummaries,
    analytics: analyticsSummary,
  };
}

function formatGoalReviewMarkdown(review) {
  const r = review ?? buildGoalProgressReview(7);
  const lines = [
    `# Aperto ${r.periodLabel} Focus & Goal Review (${r.generatedAt})`,
    '',
    `- **Window:** Last ${r.periodDays} days`,
    `- **Active Streak:** ${r.streakDays} day(s)`,
    `- **Milestones Completed:** ${r.completedMilestones} / ${r.totalMilestones} (${r.milestonePct}%)`,
    `- **Tasks Completed:** ${r.completedTasks} / ${r.totalTasks} (${r.taskPct}%)`,
    `- **Recreation Allowance:** ${r.allowance.usedMinutes}m / ${r.allowance.limitMinutes}m (resets ${r.allowance.resetTime})`,
    `- **Commitment Lock:** ${r.commitment.active ? `Active (${r.commitment.name || 'Unnamed'})` : 'Not active'}`,
    '',
    '## Goals Progress',
    '',
  ];

  if (!r.goalSummaries.length) {
    lines.push('_No goals configured yet._', '');
  } else {
    r.goalSummaries.forEach((g) => {
      lines.push(
        `- **${g.title}** (${g.horizon}) — ${g.completedMilestones}/${g.totalMilestones} milestones (${g.milestonePct}%), ${g.linkedTasksDone}/${g.linkedTasksTotal} linked tasks done`
      );
    });
    lines.push('');
  }

  const cadenceKeys = Object.keys(r.tasksByCadence).sort();
  if (cadenceKeys.length) {
    lines.push('## Tasks by Cadence', '');
    cadenceKeys.forEach((k) => {
      const c = r.tasksByCadence[k];
      lines.push(`- **${k}:** ${c.done}/${c.total} completed`);
    });
    lines.push('');
  }

  if (r.analytics) {
    lines.push(
      `## Local Focus Enforcement (${r.periodDays}d)`,
      '',
      `- **Distractions Blocked (${r.periodDays}d):** ${r.analytics.periodBlocked}`,
      `- **Daily Average:** ${r.analytics.dailyAverage}`,
      `- **All-Time Total Blocked:** ${r.analytics.totalBlocked}`,
      `- **Peak Day:** ${r.analytics.peakDay ? `${r.analytics.peakDay.dateKey} (${r.analytics.peakDay.count})` : 'None'}`
    );
    if (r.analytics.topPlatforms.length) {
      lines.push(
        `- **Top Platforms:** ${r.analytics.topPlatforms.map((p) => `${p.key} (${p.count})`).join(', ')}`
      );
    }
    if (r.analytics.topDomains.length) {
      lines.push(
        `- **Top Domains:** ${r.analytics.topDomains.map((d) => `${d.key} (${d.count})`).join(', ')}`
      );
    }
    lines.push('');
  }

  lines.push('---', '_Generated locally by Aperto. Zero cloud telemetry._', '');
  return lines.join('\n');
}

function renderGoals() {
  const weekly = buildGoalProgressReview(7);
  return `
    <div class="topbar">
      <div><h1>Goals &amp; Resolutions</h1><p>Tie every digital restriction to a real outcome.</p></div>
      <div class="analytics-actions">
        <button type="button" class="btn" data-export-review="7">Export Weekly Review (.md)</button>
        <button type="button" class="btn" data-export-review="30">Export Monthly Review (.md)</button>
      </div>
    </div>
    ${goalsNotice ? `<div class="card" style="margin-bottom:14px;padding:12px 16px;font-size:13px;color:${goalsNotice.isError ? '#DC2626' : '#0F766E'};">${escapeHtml(goalsNotice.text)}</div>` : ''}
    <div class="card" style="margin-bottom:16px;">
      <div class="analytics-summary" style="margin-bottom:0;">
        <div class="analytics-stat">
          <span class="kpi-label">Active Goals</span>
          <strong>${weekly.totalGoals}</strong>
        </div>
        <div class="analytics-stat">
          <span class="kpi-label">Milestones Done</span>
          <strong>${weekly.completedMilestones} / ${weekly.totalMilestones} (${weekly.milestonePct}%)</strong>
        </div>
        <div class="analytics-stat">
          <span class="kpi-label">Linked Tasks Done</span>
          <strong>${weekly.completedTasks} / ${weekly.totalTasks} (${weekly.taskPct}%)</strong>
        </div>
      </div>
    </div>
    <div class="grid-2">
      ${state.goals.map((g) => `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
            <span class="pill pill-teal">${escapeHtml(g.horizon)}</span>
            <button class="btn" data-delete-goal="${escapeHtml(g.id)}" title="Delete goal">Delete</button>
          </div>
          <h2>${escapeHtml(g.title)}</h2>
          ${g.milestones.map((m) => `
            <div class="row">
              <label style="display:flex;align-items:center;gap:10px;flex:1;cursor:pointer;">
                <input class="toggle" type="checkbox" data-milestone="${escapeHtml(g.id)}:${escapeHtml(m.id)}" ${m.done ? 'checked' : ''} />
                <span style="${m.done ? 'text-decoration:line-through;color:#64748B;' : ''}">${escapeHtml(m.title)}</span>
              </label>
              <button class="btn" data-delete-milestone="${escapeHtml(g.id)}:${escapeHtml(m.id)}" title="Remove milestone">Remove</button>
            </div>
          `).join('') || '<div style="font-size:12.5px;color:#64748B;padding:6px 0;">No milestones yet.</div>'}
          <form class="inline-form" data-add-milestone-form="${escapeHtml(g.id)}">
            <input type="text" name="title" placeholder="Add a milestone…" required />
            <button class="btn btn-teal" type="submit">Add</button>
          </form>
        </div>
      `).join('')}
    </div>
    <div class="card">
      <h2>Add New Goal or 2027 Resolution</h2>
      <form class="inline-form" id="addGoalForm">
        <input type="text" name="title" placeholder="e.g. Read 24 technical books in 2027" required />
        <input type="text" name="firstMilestone" placeholder="First milestone (optional)" />
        <select name="horizon"><option>2027 Resolution</option><option>Annual Goal</option><option>Short-Term Objective</option></select>
        <button class="btn btn-teal" type="submit">Add Goal</button>
      </form>
    </div>
  `;
}

function renderTasks() {
  const goalTitleById = new Map(state.goals.map((g) => [g.id, g.title]));
  return `
    <div class="topbar"><div><h1>Tasks</h1><p>Daily and weekly actions linked to your goals.</p></div></div>
    <div class="card">
      ${state.tasks.map((t) => {
        const linkedGoal = goalTitleById.get(t.goalId);
        return `
        <div class="row">
          <label style="display:flex;align-items:center;gap:10px;flex:1;cursor:pointer;">
            <input class="toggle" type="checkbox" data-task="${escapeHtml(t.id)}" ${t.done ? 'checked' : ''} />
            <div>
              <span style="${t.done ? 'text-decoration:line-through;color:#64748B;' : 'font-weight:500;'}">${escapeHtml(t.title)}</span>
              <small>${escapeHtml(t.cadence)}${linkedGoal ? ` • ${escapeHtml(linkedGoal)}` : ''}</small>
            </div>
          </label>
          <button class="btn" data-delete-task="${escapeHtml(t.id)}" title="Delete task">Remove</button>
        </div>`;
      }).join('') || '<div style="font-size:13px;color:#64748B;padding:8px 0;">No tasks yet. Add your first daily or weekly action below.</div>'}
      <form class="inline-form" id="addTaskForm">
        <input type="text" name="title" placeholder="Add a daily or weekly task…" required />
        <select name="goalId">
          ${state.goals.length ? state.goals.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.title)}</option>`).join('') : '<option value="g1">General</option>'}
        </select>
        <select name="cadence"><option value="daily">Daily</option><option value="weekly">Weekly</option></select>
        <button class="btn btn-teal" type="submit">Add Task</button>
      </form>
    </div>
  `;
}

function normalizeSocialEntry(platform, field, rawValue) {
  let value = String(rawValue ?? '').trim();
  if (!value) return '';
  if (platform === 'instagram') {
    value = value.replace(/^@+/, '').trim().toLowerCase();
  } else if (field === 'allowedKeywords' || field === 'blockedKeywords') {
    value = value.toLowerCase();
  }
  return value;
}

function addSocialListItem(platform, field, rawValue) {
  const value = normalizeSocialEntry(platform, field, rawValue);
  if (!value) return false;
  const target = state[platform];
  if (!target) return false;
  const list = Array.isArray(target[field]) ? target[field] : [];
  if (list.some((item) => String(item).toLowerCase() === value.toLowerCase())) return false;
  target[field] = [...list, value];
  return true;
}

function removeSocialListItem(platform, field, rawValue) {
  const target = state[platform];
  if (!target || !Array.isArray(target[field])) return false;
  const needle = String(rawValue ?? '');
  const next = target[field].filter((item) => String(item) !== needle);
  if (next.length === target[field].length) return false;
  target[field] = next;
  return true;
}

function renderSocialListSection(platform, field, title, placeholder, items, pillClass) {
  const list = Array.isArray(items) ? items : [];
  return `
    <div style="margin-top:14px;border-top:1px solid #E2E8F0;padding-top:12px;">
      <div style="font-size:12px;font-weight:600;color:#475569;margin-bottom:8px;">${escapeHtml(title)}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
        ${list.length
          ? list.map((item) => `<span class="pill ${pillClass}" style="display:inline-flex;align-items:center;gap:6px;">
              <span>${escapeHtml(item)}</span>
              <button type="button" data-social-remove="${escapeHtml(platform)}:${escapeHtml(field)}" data-value="${escapeHtml(item)}" aria-label="Remove ${escapeHtml(item)}" style="border:none;background:transparent;color:inherit;cursor:pointer;font-weight:700;padding:0 2px;line-height:1;">×</button>
            </span>`).join('')
          : '<span style="font-size:12px;color:#94A3B8;">None configured.</span>'}
      </div>
      <form class="inline-form" data-social-add-form="${escapeHtml(platform)}:${escapeHtml(field)}" style="margin-top:4px;">
        <input type="text" name="value" placeholder="${escapeHtml(placeholder)}" required />
        <button class="btn" type="submit">Add</button>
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
        ${renderSocialListSection('youtube', 'allowedChannels', 'Allowlisted Channels', 'e.g. Computerphile', state.youtube.allowedChannels, 'pill-teal')}
        ${renderSocialListSection('youtube', 'blockedChannels', 'Blocklisted Channels', 'e.g. Daily Drama Clips', state.youtube.blockedChannels, 'pill-danger')}
        ${renderSocialListSection('youtube', 'allowedKeywords', 'Allowed Keywords', 'e.g. rust', state.youtube.allowedKeywords, 'pill-teal')}
        ${renderSocialListSection('youtube', 'blockedKeywords', 'Blocked Keywords', 'e.g. prank', state.youtube.blockedKeywords, 'pill-danger')}
      </div>
      <div class="card">
        <h2>Instagram Adapter</h2>
        <label class="row"><span>Block Reels<small>Keep DMs and allowed profiles open</small></span><input class="toggle" type="checkbox" data-ig="blockReels" ${state.instagram.blockReels ? 'checked' : ''} /></label>
        <label class="row"><span>Block Explore Page</span><input class="toggle" type="checkbox" data-ig="blockExplore" ${state.instagram.blockExplore ? 'checked' : ''} /></label>
        <label class="row"><span>Hide Suggested Posts</span><input class="toggle" type="checkbox" data-ig="hideSuggested" ${state.instagram.hideSuggested ? 'checked' : ''} /></label>
        ${renderSocialListSection('instagram', 'allowedAccounts', 'Allowlisted Accounts', 'e.g. @nasa', state.instagram.allowedAccounts, 'pill-teal')}
        ${renderSocialListSection('instagram', 'blockedAccounts', 'Blocklisted Accounts', 'e.g. @memes', state.instagram.blockedAccounts, 'pill-danger')}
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
        ${(state.appRules ?? []).map((r) => {
          const isEditing = editingAppRuleId === r.id;
          return `
          <div class="row" style="gap:8px;flex-direction:column;align-items:stretch;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <div>
                <span>${escapeHtml(r.name)}</span>
                <small>${escapeHtml(r.identifiers.join(', '))} • ${escapeHtml(r.category)}</small>
              </div>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                <button class="btn ${r.decision === 'block' ? 'btn-danger' : ''}" data-toggle-app-rule="${escapeHtml(r.id)}" title="Toggle block/allow">
                  ${escapeHtml(r.decision)}
                </button>
                <button class="btn" type="button" data-edit-app-rule="${escapeHtml(r.id)}">${isEditing ? 'Editing…' : 'Edit'}</button>
                <button class="btn" data-remove-app-rule="${escapeHtml(r.id)}" title="Remove app rule">Remove</button>
              </div>
            </div>
            ${isEditing ? `
            <form data-edit-app-rule-form="${escapeHtml(r.id)}" style="padding:10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;display:flex;flex-direction:column;gap:8px;">
              <div class="inline-form" style="flex-wrap:wrap;">
                <input type="text" name="name" value="${escapeHtml(r.name)}" placeholder="App name" required style="min-width:140px;flex:1;" />
                <input type="text" name="identifiers" value="${escapeHtml(r.identifiers.join(', '))}" placeholder="Process name(s), comma-separated" required style="min-width:180px;flex:1;" />
                <select name="category">
                  <option value="game" ${r.category === 'game' ? 'selected' : ''}>Game</option>
                  <option value="social" ${r.category === 'social' ? 'selected' : ''}>Social</option>
                  <option value="media" ${r.category === 'media' ? 'selected' : ''}>Media</option>
                  <option value="other" ${r.category === 'other' ? 'selected' : ''}>Other</option>
                </select>
                <select name="decision">
                  <option value="block" ${r.decision === 'block' ? 'selected' : ''}>Block</option>
                  <option value="friction" ${r.decision === 'friction' ? 'selected' : ''}>Friction</option>
                  <option value="allow" ${r.decision === 'allow' ? 'selected' : ''}>Allow</option>
                </select>
              </div>
              <div style="display:flex;gap:8px;justify-content:flex-end;">
                <button class="btn" type="button" data-cancel-edit-app-rule>Cancel</button>
                <button class="btn btn-teal" type="submit">Save</button>
              </div>
            </form>` : ''}
          </div>`;
        }).join('') || '<div style="font-size:12.5px;color:#64748B;padding:6px 0;">No app rules configured yet.</div>'}
        <form class="inline-form" id="addAppRuleForm">
          <input type="text" name="name" placeholder="App name (e.g. Discord)" required />
          <input type="text" name="identifiers" placeholder="Process name(s), e.g. discord.exe, discord" required />
          <select name="category">
            <option value="game">Game</option>
            <option value="social">Social</option>
            <option value="media">Media</option>
            <option value="other">Other</option>
          </select>
          <select name="decision">
            <option value="block">Block</option>
            <option value="friction">Friction</option>
            <option value="allow">Allow</option>
          </select>
          <button class="btn btn-primary" type="submit">Add Rule</button>
        </form>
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
    ${renderMediaScanCard()}
  `;
}

function filterMediaScanFiles(files, options = {}) {
  const list = Array.isArray(files) ? files : [];
  const ext = String(options.extension ?? 'all').trim().toLowerCase().replace(/^\./, '');
  const query = String(options.query ?? '').trim().toLowerCase();
  const sortBy = String(options.sortBy ?? 'size_desc');

  const filtered = list.filter((f) => {
    const fileExt = String(f?.extension ?? '').trim().toLowerCase().replace(/^\./, '');
    const fileName = String(f?.fileName ?? '').toLowerCase();
    if (ext && ext !== 'all' && fileExt !== ext) return false;
    if (query && !fileName.includes(query)) return false;
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'name_asc') {
      return String(a?.fileName ?? '').localeCompare(String(b?.fileName ?? ''));
    }
    const sizeDiff = (Number(b?.sizeBytes) || 0) - (Number(a?.sizeBytes) || 0);
    if (sizeDiff !== 0) return sizeDiff;
    return String(a?.fileName ?? '').localeCompare(String(b?.fileName ?? ''));
  });
}

function recordMediaScan(report) {
  const files = Array.isArray(report?.matches) ? report.matches : [];
  const entry = {
    id: `scan-${Date.now()}-${mediaScanHistory.length}`,
    scannedPath: String(report?.scannedPath ?? ''),
    filesChecked: Number(report?.filesChecked) || 0,
    matchCount: Number(report?.matchCount) || files.length,
    totalSizeBytes: Number(report?.totalSizeBytes) || 0,
    truncated: Boolean(report?.truncated),
    timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
    summary: `Checked ${Number(report?.filesChecked) || 0} file(s) • ${Number(report?.matchCount) || files.length} media match(es) (${((Number(report?.totalSizeBytes) || 0) / 1048576).toFixed(1)} MB)${report?.truncated ? ' • truncated' : ''}.`,
    files,
  };
  daemonStatus.mediaScan = entry;
  mediaFilterExt = 'all';
  mediaFilterQuery = '';
  mediaScanHistory = [entry, ...mediaScanHistory.filter((item) => item.scannedPath !== entry.scannedPath)].slice(0, 5);
  return entry;
}

function renderMediaScanCard() {
  const active = daemonStatus.mediaScan;
  const allFiles = Array.isArray(active?.files) ? active.files : [];
  const availableExts = [...new Set(allFiles.map((f) => String(f?.extension ?? '').trim().toLowerCase().replace(/^\./, '')).filter(Boolean))].sort();
  const visibleFiles = filterMediaScanFiles(allFiles, {
    extension: mediaFilterExt,
    query: mediaFilterQuery,
    sortBy: mediaSortBy,
  });
  const displayLimit = 25;

  return `
    <div class="card" style="margin-top:16px;">
      <div class="analytics-header">
        <div>
          <h2 style="margin-bottom:2px;">Local Media Scanner (Read-Only)</h2>
          <span style="font-size:12px;color:#64748B;">Inspect a local folder for video files without modifying or uploading anything.</span>
        </div>
        ${mediaScanHistory.length ? `<button type="button" class="btn" id="clearMediaHistoryBtn">Clear History</button>` : ''}
      </div>
      <form class="inline-form" id="scanMediaForm">
        <input type="text" name="mediaPath" placeholder="e.g. C:\\Users\\You\\Videos" required />
        <button class="btn btn-teal" type="submit" ${daemonStatus.connected ? '' : 'disabled'}>Scan Folder</button>
      </form>
      ${active ? `
        <div style="margin-top:10px;font-size:12.5px;color:#475569;">${escapeHtml(active.summary)}</div>
        ${active.scannedPath ? `<div style="font-size:11.5px;color:#64748B;margin-top:2px;font-family:var(--mono);">${escapeHtml(active.scannedPath)}</div>` : ''}
        ${allFiles.length ? `
          <div class="media-toolbar">
            <div class="media-pills">
              <button type="button" class="btn btn-sm ${mediaFilterExt === 'all' ? 'btn-active' : ''}" data-media-ext="all">All (${allFiles.length})</button>
              ${availableExts.map((ext) => `<button type="button" class="btn btn-sm ${mediaFilterExt === ext ? 'btn-active' : ''}" data-media-ext="${escapeHtml(ext)}">.${escapeHtml(ext)}</button>`).join('')}
            </div>
            <div class="media-controls">
              <input type="text" id="mediaFilterQueryInput" value="${escapeHtml(mediaFilterQuery)}" placeholder="Filter filenames…" style="padding:6px 10px;font-size:12.5px;" />
              <select id="mediaSortSelect" style="padding:6px 10px;font-size:12.5px;">
                <option value="size_desc" ${mediaSortBy === 'size_desc' ? 'selected' : ''}>Largest first</option>
                <option value="name_asc" ${mediaSortBy === 'name_asc' ? 'selected' : ''}>Name A–Z</option>
              </select>
            </div>
          </div>
          <div style="margin-top:8px;">
            ${visibleFiles.length ? visibleFiles.slice(0, displayLimit).map((f) => `<div class="row"><span>${escapeHtml(f.fileName)}</span><span class="pill pill-amber">${escapeHtml(f.extension)} • ${(Number(f.sizeBytes) / 1048576).toFixed(1)} MB</span></div>`).join('') : '<div style="font-size:12.5px;color:#64748B;padding:8px 0;">No media files match the current filter.</div>'}
            ${visibleFiles.length > displayLimit ? `<div style="font-size:11.5px;color:#64748B;margin-top:6px;">Showing ${displayLimit} of ${visibleFiles.length} matching file(s).</div>` : ''}
          </div>` : ''}
      ` : ''}
      ${mediaScanHistory.length ? `
        <div style="margin-top:14px;padding-top:12px;border-top:1px solid #E2E8F0;">
          <div style="font-size:12px;font-weight:600;color:#64748B;margin-bottom:6px;">Recent Scans</div>
          ${mediaScanHistory.map((h) => `
            <div class="row" style="padding:7px 0;">
              <div style="min-width:0;">
                <div style="font-size:12.5px;font-family:var(--mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(h.scannedPath)}</div>
                <small>${escapeHtml(h.timestamp)} • ${h.matchCount} match(es) • ${h.filesChecked} checked</small>
              </div>
              <button type="button" class="btn btn-sm" data-select-media-scan="${escapeHtml(h.id)}">View</button>
            </div>
          `).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderSchedule() {
  const windows = Array.isArray(state.scheduleWindows) ? state.scheduleWindows : [];
  const usedMinutes = Math.max(0, Number(state.allowance.usedMinutes) || 0);
  const limitMinutes = Math.max(0, Number(state.allowance.limitMinutes) || 0);
  const remainingMinutes = Math.max(0, limitMinutes - usedMinutes);
  return `
    <div class="topbar"><div><h1>Schedule &amp; Daily Budget</h1><p>Offline-first scheduling with configurable daily recreation allowance.</p></div></div>
    <div class="card">
      <div class="row">
        <div><strong>Active Profile</strong><small>Exam, Study, Work, Focus, Custom, or Recreation</small></div>
        <select id="scheduleModeSelect">
          ${SCHEDULE_MODES.map((m) => `<option value="${m}" ${state.scheduleMode === m ? 'selected' : ''}>${m.toUpperCase()}</option>`).join('')}
        </select>
      </div>
      <div class="row">
        <div><strong>Daily Recreation Allowance (minutes)</strong><small>Once exhausted, configured restrictions activate automatically offline</small></div>
        <input id="limitInput" type="number" min="0" max="720" value="${limitMinutes}" style="width:100px;" />
      </div>
      <div class="row">
        <div><strong>Daily Reset Time</strong><small>Local system time</small></div>
        <input id="resetTimeInput" type="time" value="${escapeHtml(state.allowance.resetTime || '04:00')}" />
      </div>
      <div class="row">
        <div><strong>Today's Usage</strong><small>${usedMinutes}m used of ${limitMinutes}m daily budget</small></div>
        <span class="pill ${remainingMinutes > 0 ? 'pill-teal' : 'pill-danger'}">${remainingMinutes > 0 ? `${remainingMinutes}m left` : 'Exhausted'}</span>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn" type="button" id="addUsage5Btn">Log +5m Recreation Used</button>
        <button class="btn btn-teal" type="button" id="addUsageBtn">Log +15m Recreation Used</button>
      </div>
      ${allowanceNotice ? `<div style="margin-top:10px;font-size:12px;color:${allowanceNotice.isError ? '#991B1B' : '#0F766E'};">${escapeHtml(allowanceNotice.text)}</div>` : ''}
    </div>
    <div class="card" style="margin-top:16px;">
      <h2>Schedule Windows</h2>
      <p style="font-size:13px;color:#475569;margin-top:0;">Define recurring focus blocks by day and time. While a Commitment Lock is active, enabled non-recreation windows cannot be removed, disabled, or downgraded to Recreation.</p>
      ${windows.length === 0 ? '<p style="font-size:13px;color:#64748B;">No schedule windows configured yet.</p>' : windows.map((w) => {
        const isEditing = editingScheduleWindowId === w.id;
        return `
        <div class="row" style="gap:10px;flex-wrap:wrap;flex-direction:column;align-items:stretch;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:10px;min-width:220px;flex:1;">
              <input type="checkbox" data-toggle-window="${escapeHtml(w.id)}" ${w.enabled ? 'checked' : ''} aria-label="Enable ${escapeHtml(w.name)}" />
              <div>
                <strong>${escapeHtml(w.name)}</strong>
                <small>${escapeHtml(formatScheduleDays(w.daysOfWeek))} • ${w.allDay ? 'All day' : `${escapeHtml(formatMinutesHHMM(w.startMinute))}–${escapeHtml(formatMinutesHHMM(w.endMinute))}`}</small>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <select data-window-mode="${escapeHtml(w.id)}">
                ${SCHEDULE_MODES.map((m) => `<option value="${m}" ${w.mode === m ? 'selected' : ''}>${m.toUpperCase()}</option>`).join('')}
              </select>
              <span class="pill ${w.enabled ? (w.mode === 'recreation' ? 'pill-amber' : 'pill-teal') : 'pill-danger'}">${w.enabled ? escapeHtml(w.mode) : 'paused'}</span>
              <button class="btn" type="button" data-edit-window="${escapeHtml(w.id)}">${isEditing ? 'Editing…' : 'Edit'}</button>
              <button class="btn btn-danger" type="button" data-remove-window="${escapeHtml(w.id)}">Remove</button>
            </div>
          </div>
          ${isEditing ? `
          <form data-edit-window-form="${escapeHtml(w.id)}" style="margin-top:8px;padding:12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;display:flex;flex-direction:column;gap:10px;">
            <div class="inline-form" style="flex-wrap:wrap;">
              <input type="text" name="name" value="${escapeHtml(w.name)}" required style="min-width:180px;flex:1;" />
              <select name="mode">
                ${SCHEDULE_MODES.map((m) => `<option value="${m}" ${w.mode === m ? 'selected' : ''}>${m.toUpperCase()}</option>`).join('')}
              </select>
              <input type="time" name="startTime" value="${escapeHtml(formatMinutesHHMM(w.startMinute))}" />
              <input type="time" name="endTime" value="${escapeHtml(formatMinutesHHMM(w.endMinute))}" />
              <label style="display:flex;align-items:center;gap:4px;font-size:12px;color:#475569;"><input type="checkbox" name="allDay" ${w.allDay ? 'checked' : ''} /> All day</label>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:#475569;">
                ${DAY_LABELS.map((label, idx) => `<label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" name="daysOfWeek" value="${idx}" ${w.daysOfWeek.includes(idx) ? 'checked' : ''} /> ${label}</label>`).join('')}
              </div>
              <div style="display:flex;gap:8px;">
                <button class="btn" type="button" data-cancel-edit-window>Cancel</button>
                <button class="btn btn-teal" type="submit">Save</button>
              </div>
            </div>
          </form>` : ''}
        </div>`;
      }).join('')}
      <form id="addScheduleWindowForm" style="margin-top:16px;border-top:1px solid #E2E8F0;padding-top:14px;display:flex;flex-direction:column;gap:10px;">
        <div class="inline-form" style="flex-wrap:wrap;">
          <input type="text" name="name" placeholder="Window name (e.g. Evening Study)" required style="min-width:180px;flex:1;" />
          <select name="mode">
            ${SCHEDULE_MODES.map((m) => `<option value="${m}" ${m === 'study' ? 'selected' : ''}>${m.toUpperCase()}</option>`).join('')}
          </select>
          <input type="time" name="startTime" value="08:00" />
          <input type="time" name="endTime" value="12:00" />
          <label style="display:flex;align-items:center;gap:4px;font-size:12px;color:#475569;"><input type="checkbox" name="allDay" /> All day</label>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:#475569;">
            ${DAY_LABELS.map((label, idx) => `<label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" name="daysOfWeek" value="${idx}" ${idx >= 1 && idx <= 5 ? 'checked' : ''} /> ${label}</label>`).join('')}
          </div>
          <button class="btn btn-primary" type="submit">Add Window</button>
        </div>
      </form>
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
  const currentDaemonUrl = getDaemonBaseUrl();
  const checkedLabel = daemonStatus.lastCheckedAt
    ? escapeHtml(daemonStatus.lastCheckedAt.slice(0, 19).replace('T', ' ') + ' UTC')
    : 'Not checked yet';
  const latencyLabel = Number.isFinite(Number(daemonStatus.lastHealthLatencyMs))
    ? `${escapeHtml(daemonStatus.lastHealthLatencyMs)} ms`
    : '—';
  const enforcementBadge =
    daemonStatus.enforcementEnabled === null
      ? '<span class="pill pill-amber">Unknown</span>'
      : daemonStatus.enforcementEnabled
        ? '<span class="pill pill-teal">Enabled</span>'
        : '<span class="pill pill-amber">Paused</span>';
  const lockBadge =
    daemonStatus.commitmentLocked === null
      ? '<span class="pill pill-amber">Unknown</span>'
      : daemonStatus.commitmentLocked
        ? '<span class="pill pill-danger">Locked</span>'
        : '<span class="pill pill-teal">Unlocked</span>';

  return `
    <div class="topbar"><div><h1>Devices &amp; Privacy</h1><p>Local-first by default. No browsing history leaves this device.</p></div></div>
    <div class="card">
      <div class="row"><span>Local Storage</span><span class="pill pill-teal">Enabled (Zero Telemetry)</span></div>
      <div class="row"><span>Native OS Enforcement Daemon</span><span class="pill ${daemonStatus.connected ? 'pill-teal' : 'pill-amber'}">${daemonStatus.connected ? `Connected (${escapeHtml(daemonStatus.os)}/${escapeHtml(daemonStatus.arch)} v${escapeHtml(daemonStatus.version)})` : 'Offline — Run aperto-daemon serve'}</span></div>
      <div class="row"><span>Cloud Sync</span><span class="pill pill-amber">Optional (Planned)</span></div>
      <div class="row"><span>External AI Classification</span><span class="pill pill-danger">Disabled by Default</span></div>
    </div>
    <div class="card" style="margin-top:16px;">
      <h2>Daemon Connection &amp; Health Diagnostics</h2>
      <p style="font-size:13px;color:#475569;margin-top:0;">Configure the loopback-only <code>aperto-daemon</code> endpoint (<code>127.0.0.1</code>, <code>localhost</code>, or <code>[::1]</code>) and inspect live health metadata.</p>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px;">
        <input id="daemonUrlInput" type="text" value="${escapeHtml(currentDaemonUrl)}" placeholder="http://127.0.0.1:47321" style="flex:1;min-width:220px;" />
        <button class="btn btn-teal" id="saveDaemonUrlBtn">Save Endpoint</button>
        <button class="btn" id="checkDaemonHealthBtn">Test Health</button>
        <button class="btn" id="resetDaemonUrlBtn">Reset Default</button>
      </div>
      ${healthNotice ? `<p id="daemonHealthStatus" style="font-size:12px;margin:8px 0 0;color:${healthNotice.isError ? '#DC2626' : '#0D9488'};">${escapeHtml(healthNotice.text)}</p>` : '<p id="daemonHealthStatus" style="font-size:12px;margin:8px 0 0;color:#64748B;"></p>'}
      <div style="margin-top:12px;">
        <div class="row"><span>Endpoint</span><code style="font-size:12px;">${escapeHtml(currentDaemonUrl)}</code></div>
        <div class="row"><span>Service &amp; Version</span><span>${daemonStatus.connected ? `${escapeHtml(daemonStatus.service ?? 'aperto-daemon')} v${escapeHtml(daemonStatus.version ?? '—')} (${escapeHtml(daemonStatus.os ?? '—')}/${escapeHtml(daemonStatus.arch ?? '—')})` : '—'}</span></div>
        <div class="row"><span>Enforcement State</span>${enforcementBadge}</div>
        <div class="row"><span>Commitment Lock</span>${lockBadge}</div>
        <div class="row"><span>Auto-Enforce Interval</span><span>${Number.isFinite(Number(daemonStatus.autoEnforceIntervalSecs)) ? `${escapeHtml(daemonStatus.autoEnforceIntervalSecs)}s` : '—'}</span></div>
        <div class="row"><span>Last Health Latency</span><span>${latencyLabel}</span></div>
        <div class="row"><span>Last Checked</span><span>${checkedLabel}</span></div>
        <div class="row"><span>Hosts File Path</span><code style="font-size:12px;word-break:break-all;">${daemonStatus.hostsFilePath ? escapeHtml(daemonStatus.hostsFilePath) : '—'}</code></div>
        <div class="row"><span>Config File Path</span><code style="font-size:12px;word-break:break-all;">${daemonStatus.configPath ? escapeHtml(daemonStatus.configPath) : '—'}</code></div>
      </div>
      ${daemonStatus.lastHealthError && !daemonStatus.connected ? `<p style="font-size:12px;color:#DC2626;margin:8px 0 0;">Last error: ${escapeHtml(daemonStatus.lastHealthError)}</p>` : ''}
    </div>
    <div class="card" style="margin-top:16px;">
      <h2>Local Policy Backup</h2>
      <p style="font-size:13px;color:#475569;margin-top:0;">Export or restore your local Aperto configuration as JSON. Active Commitment Locks cannot be bypassed by importing a weaker config.</p>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;">
        <button class="btn btn-teal" id="exportConfigBtn">Export Policy JSON</button>
        <label class="btn" style="cursor:pointer;">Import Policy JSON<input type="file" id="importConfigInput" accept="application/json,.json" style="display:none;" /></label>
        <span id="backupStatus" style="font-size:12px;color:${backupNotice?.isError ? '#DC2626' : '#0D9488'};">${backupNotice ? escapeHtml(backupNotice.text) : ''}</span>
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
  document.querySelectorAll('[data-analytics-range]').forEach((el) => {
    el.addEventListener('click', () => {
      const next = Number(el.dataset.analyticsRange);
      if (next === 7 || next === 14) {
        analyticsRangeDays = next;
        render();
      }
    });
  });
  document.getElementById('refreshAnalyticsBtn')?.addEventListener('click', () => {
    refreshAnalytics();
  });
  document.querySelectorAll('[data-export-review]').forEach((el) => {
    el.addEventListener('click', () => {
      const days = Number(el.dataset.exportReview) === 30 ? 30 : 7;
      const review = buildGoalProgressReview(days);
      const md = formatGoalReviewMarkdown(review);
      const fileName = `aperto-review-${days === 30 ? 'monthly' : 'weekly'}-${review.generatedAt}.md`;
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      goalsNotice = { text: `Exported ${fileName} locally.`, isError: false };
      render();
    });
  });
  document.getElementById('exportAnalyticsCsvBtn')?.addEventListener('click', () => {
    if (!daemonStatus.analytics) return;
    const csv = buildAnalyticsCsv(daemonStatus.analytics);
    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aperto-analytics-${stamp}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    analyticsNotice = { text: `Exported aperto-analytics-${stamp}.csv locally.`, isError: false };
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
  document.querySelectorAll('[data-delete-goal]').forEach((el) => {
    el.addEventListener('click', () => {
      const gid = el.dataset.deleteGoal;
      state.goals = state.goals.filter((g) => g.id !== gid);
      state.tasks = state.tasks.filter((t) => t.goalId !== gid);
      save(); render();
    });
  });
  document.querySelectorAll('[data-delete-milestone]').forEach((el) => {
    el.addEventListener('click', () => {
      const [gid, mid] = el.dataset.deleteMilestone.split(':');
      const goal = state.goals.find((g) => g.id === gid);
      if (goal) goal.milestones = goal.milestones.filter((m) => m.id !== mid);
      save(); render();
    });
  });
  document.querySelectorAll('[data-add-milestone-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const gid = form.dataset.addMilestoneForm;
      const title = String(new FormData(form).get('title') ?? '').trim();
      const goal = state.goals.find((g) => g.id === gid);
      if (goal && title) {
        goal.milestones.push({ id: 'm-' + Date.now(), title, done: false });
        save(); render();
      }
    });
  });
  document.querySelectorAll('[data-task]').forEach((el) => {
    el.addEventListener('change', () => {
      const task = state.tasks.find((t) => t.id === el.dataset.task);
      if (task) task.done = el.checked;
      save(); render();
    });
  });
  document.querySelectorAll('[data-delete-task]').forEach((el) => {
    el.addEventListener('click', () => {
      state.tasks = state.tasks.filter((t) => t.id !== el.dataset.deleteTask);
      save(); render();
    });
  });
  document.querySelectorAll('[data-yt]').forEach((el) => {
    el.addEventListener('change', () => { state.youtube[el.dataset.yt] = el.checked; save(); });
  });
  document.querySelectorAll('[data-ig]').forEach((el) => {
    el.addEventListener('change', () => { state.instagram[el.dataset.ig] = el.checked; save(); });
  });
  document.querySelectorAll('[data-social-add-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const [platform, field] = form.dataset.socialAddForm.split(':');
      const rawValue = new FormData(form).get('value');
      if (addSocialListItem(platform, field, rawValue)) {
        save(); render();
      }
    });
  });
  document.querySelectorAll('[data-social-remove]').forEach((el) => {
    el.addEventListener('click', () => {
      const [platform, field] = el.dataset.socialRemove.split(':');
      if (removeSocialListItem(platform, field, el.dataset.value)) {
        save(); render();
      }
    });
  });
  document.querySelectorAll('[data-remove-site]').forEach((el) => {
    el.addEventListener('click', () => {
      state.blockedWebsites = state.blockedWebsites.filter((d) => d !== el.dataset.removeSite);
      save(); render();
    });
  });
  document.querySelectorAll('[data-toggle-app-rule]').forEach((el) => {
    el.addEventListener('click', () => {
      const rule = (state.appRules ?? []).find((r) => r.id === el.dataset.toggleAppRule);
      if (!rule) return;
      rule.decision = rule.decision === 'block' ? 'allow' : 'block';
      syncLegacyBlockedApps();
      save(); render();
    });
  });
  document.querySelectorAll('[data-edit-app-rule]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.editAppRule;
      editingAppRuleId = editingAppRuleId === id ? null : id;
      render();
    });
  });
  document.querySelectorAll('[data-cancel-edit-app-rule]').forEach((el) => {
    el.addEventListener('click', () => {
      editingAppRuleId = null;
      render();
    });
  });
  document.querySelectorAll('[data-edit-app-rule-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = form.dataset.editAppRuleForm;
      const fd = new FormData(form);
      const name = String(fd.get('name') ?? '').trim();
      const identifiers = String(fd.get('identifiers') ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const category = String(fd.get('category') ?? 'other');
      const decision = String(fd.get('decision') ?? 'block');
      if (updateAppRule(id, { name, identifiers, category, decision })) {
        editingAppRuleId = null;
        save(); render();
      }
    });
  });
  document.querySelectorAll('[data-remove-app-rule]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.removeAppRule;
      if (editingAppRuleId === id) editingAppRuleId = null;
      state.appRules = (state.appRules ?? []).filter((r) => r.id !== id);
      syncLegacyBlockedApps();
      save(); render();
    });
  });
  document.getElementById('addAppRuleForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') ?? '').trim();
    const identifiers = String(fd.get('identifiers') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const category = String(fd.get('category') ?? 'other');
    const decision = String(fd.get('decision') ?? 'block');
    const rule = normalizeAppRule({ id: 'app-' + Date.now(), name, identifiers, category, decision });
    if (rule) {
      state.appRules = [...(state.appRules ?? []), rule];
      state.blockedApps = state.appRules
        .filter((r) => r.decision === 'block')
        .map((r) => `${r.identifiers.join(', ')} (${r.name})`);
      save(); render();
    }
  });
  document.getElementById('addGoalForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const title = String(fd.get('title') ?? '').trim();
    const firstMilestone = String(fd.get('firstMilestone') ?? '').trim();
    if (!title) return;
    state.goals.push({
      id: 'g-' + Date.now(),
      title,
      horizon: String(fd.get('horizon')),
      category: 'custom',
      milestones: firstMilestone ? [{ id: 'm-' + Date.now(), title: firstMilestone, done: false }] : [],
    });
    save(); render();
  });
  document.getElementById('addTaskForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const title = String(fd.get('title') ?? '').trim();
    if (!title) return;
    state.tasks.push({
      id: 't-' + Date.now(),
      goalId: String(fd.get('goalId') ?? state.goals[0]?.id ?? 'g1'),
      title,
      cadence: String(fd.get('cadence')),
      done: false,
    });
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
  document.getElementById('scheduleModeSelect')?.addEventListener('change', (e) => {
    const mode = e.target.value;
    if (!SCHEDULE_MODES.includes(mode)) return;
    state.scheduleMode = mode;
    const activeWin = (state.scheduleWindows ?? []).find((w) => w.enabled) ?? state.scheduleWindows?.[0];
    if (activeWin) activeWin.mode = mode;
    save(); render();
  });
  document.getElementById('limitInput')?.addEventListener('change', (e) => { state.allowance.limitMinutes = Number(e.target.value) || 0; save(); });
  document.getElementById('resetTimeInput')?.addEventListener('change', (e) => {
    const val = String(e.target.value ?? '').trim();
    if (/^\d{2}:\d{2}$/.test(val)) {
      state.allowance.resetTime = val;
      save();
    }
  });
  document.querySelectorAll('[data-toggle-window]').forEach((el) => {
    el.addEventListener('change', () => {
      if (toggleScheduleWindow(el.dataset.toggleWindow)) {
        save(); render();
      }
    });
  });
  document.querySelectorAll('[data-remove-window]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.removeWindow;
      if (editingScheduleWindowId === id) editingScheduleWindowId = null;
      if (removeScheduleWindow(id)) {
        save(); render();
      }
    });
  });
  document.querySelectorAll('[data-edit-window]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.editWindow;
      editingScheduleWindowId = editingScheduleWindowId === id ? null : id;
      render();
    });
  });
  document.querySelectorAll('[data-cancel-edit-window]').forEach((el) => {
    el.addEventListener('click', () => {
      editingScheduleWindowId = null;
      render();
    });
  });
  document.querySelectorAll('[data-edit-window-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = form.dataset.editWindowForm;
      const fd = new FormData(form);
      const days = fd.getAll('daysOfWeek').map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
      const updated = updateScheduleWindow(id, {
        name: String(fd.get('name') ?? '').trim(),
        mode: String(fd.get('mode') ?? 'study'),
        daysOfWeek: days,
        startMinute: parseHHMMToMinutes(fd.get('startTime'), 480),
        endMinute: parseHHMMToMinutes(fd.get('endTime'), 720),
        allDay: fd.get('allDay') === 'on',
      });
      if (updated) {
        editingScheduleWindowId = null;
        save(); render();
      }
    });
  });
  document.querySelectorAll('[data-window-mode]').forEach((el) => {
    el.addEventListener('change', () => {
      if (updateScheduleWindowMode(el.dataset.windowMode, el.value)) {
        save(); render();
      }
    });
  });
  document.getElementById('addScheduleWindowForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const days = fd.getAll('daysOfWeek').map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    const allDay = fd.get('allDay') === 'on';
    const created = addScheduleWindow({
      id: 'w-' + Date.now(),
      name: String(fd.get('name') ?? '').trim(),
      mode: String(fd.get('mode') ?? 'study'),
      daysOfWeek: days,
      startMinute: parseHHMMToMinutes(fd.get('startTime'), 480),
      endMinute: parseHHMMToMinutes(fd.get('endTime'), 720),
      allDay,
      enabled: true,
    });
    if (created) {
      save(); render();
    }
  });
  document.getElementById('addUsage5Btn')?.addEventListener('click', () => {
    void consumeAllowance(5);
  });
  document.getElementById('addUsageBtn')?.addEventListener('click', () => {
    void consumeAllowance(15);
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
      recordMediaScan(res.data.report);
    } else {
      daemonStatus.mediaScan = {
        summary: res.data?.error ?? 'Unable to scan local media directory.',
        scannedPath: mediaPath,
        files: [],
      };
    }
    render();
  });
  document.querySelectorAll('[data-media-ext]').forEach((el) => {
    el.addEventListener('click', () => {
      mediaFilterExt = String(el.dataset.mediaExt ?? 'all').toLowerCase();
      render();
    });
  });
  document.getElementById('mediaFilterQueryInput')?.addEventListener('input', (e) => {
    mediaFilterQuery = String(e.target.value ?? '');
    render();
    const nextInput = document.getElementById('mediaFilterQueryInput');
    if (nextInput && typeof nextInput.focus === 'function') {
      nextInput.focus();
      const len = nextInput.value.length;
      if (typeof nextInput.setSelectionRange === 'function') nextInput.setSelectionRange(len, len);
    }
  });
  document.getElementById('mediaSortSelect')?.addEventListener('change', (e) => {
    mediaSortBy = e.target.value === 'name_asc' ? 'name_asc' : 'size_desc';
    render();
  });
  document.querySelectorAll('[data-select-media-scan]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = mediaScanHistory.find((h) => h.id === el.dataset.selectMediaScan);
      if (target) {
        daemonStatus.mediaScan = target;
        mediaFilterExt = 'all';
        mediaFilterQuery = '';
        render();
      }
    });
  });
  document.getElementById('clearMediaHistoryBtn')?.addEventListener('click', () => {
    mediaScanHistory = [];
    daemonStatus.mediaScan = null;
    mediaFilterExt = 'all';
    mediaFilterQuery = '';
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
  document.getElementById('saveDaemonUrlBtn')?.addEventListener('click', async () => {
    const input = document.getElementById('daemonUrlInput');
    const check = normalizeDaemonUrl(input?.value ?? '');
    if (!check.ok) {
      healthNotice = { isError: true, text: check.error };
      render();
      return;
    }
    state.daemonUrl = check.url;
    saveLocalOnly();
    await checkDaemonHealth();
  });
  document.getElementById('checkDaemonHealthBtn')?.addEventListener('click', async () => {
    await checkDaemonHealth();
  });
  document.getElementById('resetDaemonUrlBtn')?.addEventListener('click', async () => {
    state.daemonUrl = DEFAULT_DAEMON_URL;
    saveLocalOnly();
    await checkDaemonHealth();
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
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const check = validateImportedConfig(parsed);
      if (!check.ok) {
        backupNotice = { text: `Import rejected: ${check.error}`, isError: true };
        render();
        return;
      }
      if (daemonStatus.connected) {
        const prepared = buildDaemonPayloadFromImport(parsed);
        if (!prepared.ok) {
          backupNotice = { text: `Import rejected: ${prepared.error}`, isError: true };
          render();
          return;
        }
        const res = await daemonFetch('/config', { method: 'PUT', body: JSON.stringify(prepared.payload) });
        if (!res.ok) {
          backupNotice = { text: res.data?.error ?? 'Import rejected by aperto-daemon.', isError: true };
          render();
          return;
        }
        backupNotice = { text: 'Config imported and verified by aperto-daemon.', isError: false };
        await probeDaemon();
      } else {
        const applied = applyImportedConfigOffline(parsed);
        if (!applied.ok) {
          backupNotice = { text: `Import rejected: ${applied.error}`, isError: true };
          render();
          return;
        }
        state = applied.state;
        backupNotice = { text: 'Policy JSON validated and imported locally.', isError: false };
        saveLocalOnly();
        render();
      }
    } catch {
      backupNotice = { text: 'Invalid JSON config file.', isError: true };
      render();
    } finally {
      if (e.target) e.target.value = '';
    }
  });
}

document.querySelectorAll('#sidebarNav .nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => { state.view = btn.dataset.view; saveLocalOnly(); render(); });
});

render();
probeDaemon();
