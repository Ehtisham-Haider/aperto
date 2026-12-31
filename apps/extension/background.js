const DAEMON_POLICY_URL = 'http://127.0.0.1:47321/api/v1/policy';
const DAEMON_SCHEDULE_URL = 'http://127.0.0.1:47321/api/v1/schedule';
const DAEMON_ALLOWANCE_CONSUME_URL = 'http://127.0.0.1:47321/api/v1/allowance/consume';
const DAEMON_ANALYTICS_URL = 'http://127.0.0.1:47321/api/v1/analytics/event';
const SYNC_ALARM = 'aperto-daemon-sync';

function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDailyCounter(settings, today = todayKey()) {
  if (settings?.blockedDate === today) {
    return {
      blockedDate: today,
      blockedTodayCount: Number.isFinite(settings?.blockedTodayCount) ? Math.max(0, settings.blockedTodayCount) : 0,
    };
  }
  return {
    blockedDate: today,
    blockedTodayCount: 0,
  };
}

const DEFAULT_SETTINGS = {
  enabled: true,
  daemonConnected: false,
  lastSyncedAt: null,
  commitmentLocked: false,
  youtube: {
    blockEntireSite: false,
    blockShorts: true,
    hideHomeFeed: true,
    hideRecommendations: true,
    disableAutoplay: true,
    allowedChannels: ['MIT OpenCourseWare', '3Blue1Brown', 'Fireship', 'Computerphile'],
    blockedChannels: [],
    allowedKeywords: ['tutorial', 'programming', 'course', 'lecture', 'algorithm', 'rust', 'typescript'],
    blockedKeywords: ['prank', 'reaction', 'drama', 'gameplay', 'stream highlights'],
  },
  instagram: {
    blockEntireSite: false,
    blockReels: true,
    blockExplore: true,
    hideSuggested: true,
    allowedAccounts: [],
    blockedAccounts: [],
  },
  blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
  blockedDate: todayKey(),
  blockedTodayCount: 0,
};

async function fetchWithTimeout(url, options = {}, timeoutMs = 1500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function mergeStringList(remoteList, fallbackList) {
  return Array.isArray(remoteList)
    ? remoteList.map((item) => String(item ?? '').trim()).filter(Boolean)
    : (Array.isArray(fallbackList) ? fallbackList : []);
}

function mergeRemotePolicy(existing, remote, schedule) {
  const counter = normalizeDailyCounter(existing);
  const remoteYt = remote?.youtube && typeof remote.youtube === 'object' ? remote.youtube : {};
  const remoteIg = remote?.instagram && typeof remote.instagram === 'object' ? remote.instagram : {};
  const remoteHideSuggested = typeof remoteIg.hideSuggestedPosts === 'boolean'
    ? remoteIg.hideSuggestedPosts
    : (typeof remoteIg.hideSuggested === 'boolean' ? remoteIg.hideSuggested : Boolean(existing.instagram?.hideSuggested ?? existing.instagram?.hideSuggestedPosts));
  return {
    ...existing,
    ...counter,
    enabled: typeof remote?.enabled === 'boolean' ? remote.enabled : existing.enabled,
    youtube: {
      ...existing.youtube,
      ...remoteYt,
      blockEntireSite: typeof remoteYt.blockEntireSite === 'boolean' ? remoteYt.blockEntireSite : Boolean(existing.youtube?.blockEntireSite),
      allowedChannels: mergeStringList(remoteYt.allowedChannels, existing.youtube?.allowedChannels),
      blockedChannels: mergeStringList(remoteYt.blockedChannels, existing.youtube?.blockedChannels),
      allowedKeywords: mergeStringList(remoteYt.allowedKeywords, existing.youtube?.allowedKeywords),
      blockedKeywords: mergeStringList(remoteYt.blockedKeywords, existing.youtube?.blockedKeywords),
    },
    instagram: {
      ...existing.instagram,
      ...remoteIg,
      blockEntireSite: typeof remoteIg.blockEntireSite === 'boolean' ? remoteIg.blockEntireSite : Boolean(existing.instagram?.blockEntireSite),
      hideSuggested: Boolean(remoteHideSuggested),
      hideSuggestedPosts: Boolean(remoteHideSuggested),
      allowedAccounts: mergeStringList(remoteIg.allowedAccounts, existing.instagram?.allowedAccounts),
      blockedAccounts: mergeStringList(remoteIg.blockedAccounts, existing.instagram?.blockedAccounts),
    },
    blockedDomains: mergeStringList(remote?.blockedDomains, existing.blockedDomains),
    commitmentLocked: typeof remote?.commitmentLocked === 'boolean' ? remote.commitmentLocked : Boolean(existing.commitmentLocked),
    schedule,
    daemonConnected: true,
    lastSyncedAt: new Date().toISOString(),
  };
}

function buildPolicyPayload(settings) {
  const yt = settings?.youtube && typeof settings.youtube === 'object' ? settings.youtube : {};
  const ig = settings?.instagram && typeof settings.instagram === 'object' ? settings.instagram : {};
  const hideSuggested = Boolean(ig.hideSuggestedPosts ?? ig.hideSuggested);
  return {
    enabled: Boolean(settings?.enabled),
    youtube: {
      blockEntireSite: Boolean(yt.blockEntireSite),
      blockShorts: Boolean(yt.blockShorts),
      hideHomeFeed: Boolean(yt.hideHomeFeed),
      hideRecommendations: Boolean(yt.hideRecommendations),
      disableAutoplay: Boolean(yt.disableAutoplay),
      allowedChannels: mergeStringList(yt.allowedChannels, []),
      blockedChannels: mergeStringList(yt.blockedChannels, []),
      allowedKeywords: mergeStringList(yt.allowedKeywords, []),
      blockedKeywords: mergeStringList(yt.blockedKeywords, []),
    },
    instagram: {
      blockEntireSite: Boolean(ig.blockEntireSite),
      blockReels: Boolean(ig.blockReels),
      blockExplore: Boolean(ig.blockExplore),
      hideSuggested,
      hideSuggestedPosts: hideSuggested,
      allowedAccounts: mergeStringList(ig.allowedAccounts, []),
      blockedAccounts: mergeStringList(ig.blockedAccounts, []),
    },
    blockedDomains: mergeStringList(settings?.blockedDomains, []),
  };
}

async function syncFromDaemon() {
  try {
    const res = await fetchWithTimeout(DAEMON_POLICY_URL, {}, 1500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();
    const existing = (await chrome.storage.local.get('apertoSettings')).apertoSettings ?? DEFAULT_SETTINGS;
    let schedule = existing.schedule ?? null;
    try {
      const schedRes = await fetchWithTimeout(DAEMON_SCHEDULE_URL, {}, 1000);
      if (schedRes.ok) schedule = await schedRes.json();
    } catch { /* keep prior schedule state */ }
    const merged = mergeRemotePolicy(existing, remote, schedule);
    await chrome.storage.local.set({ apertoSettings: merged });
    return { ok: true, daemonConnected: true };
  } catch {
    // Offline-first: keep existing local enforcement settings uninterrupted.
    const existing = (await chrome.storage.local.get('apertoSettings')).apertoSettings ?? DEFAULT_SETTINGS;
    const counter = normalizeDailyCounter(existing);
    await chrome.storage.local.set({ apertoSettings: { ...existing, ...counter, daemonConnected: false } });
    return { ok: false, daemonConnected: false };
  }
}

async function pushPolicyToDaemon(candidateSettings) {
  const existing = (await chrome.storage.local.get('apertoSettings')).apertoSettings ?? DEFAULT_SETTINGS;
  const source = candidateSettings && typeof candidateSettings === 'object' ? candidateSettings : existing;
  const payload = buildPolicyPayload(source);
  try {
    const res = await fetchWithTimeout(
      DAEMON_POLICY_URL,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      1500
    );
    let body = {};
    try { body = await res.json(); } catch { body = {}; }
    if (res.status === 403) {
      // Authoritative Commitment Lock rejection: roll local storage back to daemon state.
      await syncFromDaemon();
      return {
        ok: false,
        status: 403,
        locked: true,
        daemonConnected: true,
        error: body?.error || 'Commitment Lock is active. Weakening policy requires a release token.',
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        locked: false,
        daemonConnected: true,
        error: body?.error || `HTTP ${res.status}`,
      };
    }
    const merged = mergeRemotePolicy(
      { ...existing, ...source },
      body && typeof body === 'object' && ('enabled' in body || 'youtube' in body || 'instagram' in body || 'blockedDomains' in body)
        ? body
        : payload,
      existing.schedule ?? null
    );
    await chrome.storage.local.set({ apertoSettings: merged });
    return { ok: true, status: res.status, daemonConnected: true };
  } catch {
    const counter = normalizeDailyCounter(existing);
    await chrome.storage.local.set({ apertoSettings: { ...existing, ...source, ...counter, daemonConnected: false } });
    return { ok: false, offline: true, daemonConnected: false };
  }
}

async function consumeAllowance(rawMinutes) {
  const minutes = Number(rawMinutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    return { ok: false, daemonConnected: false, error: 'Minutes must be a whole number between 1 and 1440.' };
  }
  const existing = (await chrome.storage.local.get('apertoSettings')).apertoSettings ?? DEFAULT_SETTINGS;
  try {
    const res = await fetchWithTimeout(
      DAEMON_ALLOWANCE_CONSUME_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minutes }),
      },
      1500
    );
    let body = {};
    try { body = await res.json(); } catch { body = {}; }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        daemonConnected: true,
        error: body?.error || `HTTP ${res.status}`,
      };
    }
    const prevSched = existing.schedule && typeof existing.schedule === 'object' ? existing.schedule : {};
    const remaining = Number.isFinite(body?.remainingMinutes)
      ? body.remainingMinutes
      : (Number.isFinite(body?.allowanceRemainingMinutes) ? body.allowanceRemainingMinutes : prevSched.allowanceRemainingMinutes);
    const used = Number.isFinite(body?.usedMinutes) ? body.usedMinutes : prevSched.usedMinutes;
    const limit = Number.isFinite(body?.dailyLimitMinutes) ? body.dailyLimitMinutes : prevSched.dailyLimitMinutes;
    let nextSchedule = {
      ...prevSched,
      usedMinutes: used,
      allowanceRemainingMinutes: remaining,
      dailyLimitMinutes: limit,
    };
    try {
      const schedRes = await fetchWithTimeout(DAEMON_SCHEDULE_URL, {}, 1000);
      if (schedRes.ok) {
        const freshSched = await schedRes.json();
        if (freshSched && typeof freshSched === 'object') {
          nextSchedule = freshSched;
        }
      }
    } catch { /* keep computed schedule update */ }
    const counter = normalizeDailyCounter(existing);
    await chrome.storage.local.set({
      apertoSettings: {
        ...existing,
        ...counter,
        schedule: nextSchedule,
        daemonConnected: true,
        lastSyncedAt: new Date().toISOString(),
      },
    });
    return { ok: true, daemonConnected: true, schedule: nextSchedule };
  } catch {
    const counter = normalizeDailyCounter(existing);
    await chrome.storage.local.set({ apertoSettings: { ...existing, ...counter, daemonConnected: false } });
    return { ok: false, offline: true, daemonConnected: false, error: 'Daemon offline — cannot consume allowance.' };
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get('apertoSettings');
  if (!existing.apertoSettings) {
    await chrome.storage.local.set({ apertoSettings: DEFAULT_SETTINGS });
  }
  chrome.alarms?.create?.(SYNC_ALARM, { periodInMinutes: 1 });
  await syncFromDaemon();
});

chrome.alarms?.onAlarm?.addListener((alarm) => {
  if (alarm?.name === SYNC_ALARM) {
    syncFromDaemon();
  }
});

async function reportBlockedEvent(platform, domain) {
  try {
    await fetchWithTimeout(
      DAEMON_ANALYTICS_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: platform ?? 'browser', domain: domain ?? '' }),
      },
      1000
    );
  } catch {
    // Offline-first: local storage count is already incremented.
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'APERTO_INCREMENT_BLOCKED') {
    chrome.storage.local.get('apertoSettings').then(async (data) => {
      const settings = data.apertoSettings ?? DEFAULT_SETTINGS;
      const counter = normalizeDailyCounter(settings);
      const updated = {
        ...settings,
        blockedDate: counter.blockedDate,
        blockedTodayCount: counter.blockedTodayCount + 1,
      };
      await chrome.storage.local.set({ apertoSettings: updated });
      const rawUrl = sender?.tab?.url ?? message?.url ?? '';
      let domain = message?.domain ?? '';
      if (!domain && rawUrl) {
        try { domain = new URL(rawUrl).hostname; } catch { /* ignore */ }
      }
      reportBlockedEvent(message?.platform ?? 'browser', domain);
      sendResponse({ ok: true, count: updated.blockedTodayCount });
    });
    return true;
  }
  if (message?.type === 'APERTO_SYNC_DAEMON') {
    syncFromDaemon().then(sendResponse);
    return true;
  }
  if (message?.type === 'APERTO_PUSH_POLICY') {
    pushPolicyToDaemon(message?.settings).then(sendResponse);
    return true;
  }
  if (message?.type === 'APERTO_CONSUME_ALLOWANCE') {
    consumeAllowance(message?.minutes).then(sendResponse);
    return true;
  }
  return false;
});
