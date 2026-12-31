const DAEMON_POLICY_URL = 'http://127.0.0.1:47321/api/v1/policy';
const DAEMON_SCHEDULE_URL = 'http://127.0.0.1:47321/api/v1/schedule';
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
    const counter = normalizeDailyCounter(existing);
    const remoteYt = remote.youtube && typeof remote.youtube === 'object' ? remote.youtube : {};
    const remoteIg = remote.instagram && typeof remote.instagram === 'object' ? remote.instagram : {};
    const remoteHideSuggested = typeof remoteIg.hideSuggestedPosts === 'boolean'
      ? remoteIg.hideSuggestedPosts
      : (typeof remoteIg.hideSuggested === 'boolean' ? remoteIg.hideSuggested : Boolean(existing.instagram?.hideSuggested ?? existing.instagram?.hideSuggestedPosts));
    const merged = {
      ...existing,
      ...counter,
      enabled: typeof remote.enabled === 'boolean' ? remote.enabled : existing.enabled,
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
      blockedDomains: mergeStringList(remote.blockedDomains, existing.blockedDomains),
      commitmentLocked: Boolean(remote.commitmentLocked),
      schedule,
      daemonConnected: true,
      lastSyncedAt: new Date().toISOString(),
    };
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
  return false;
});
