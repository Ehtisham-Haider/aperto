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

async function syncFromDaemon() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(DAEMON_POLICY_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();
    const existing = (await chrome.storage.local.get('apertoSettings')).apertoSettings ?? DEFAULT_SETTINGS;
    let schedule = existing.schedule ?? null;
    try {
      const schedRes = await fetch(DAEMON_SCHEDULE_URL, { signal: AbortSignal.timeout(1000) });
      if (schedRes.ok) schedule = await schedRes.json();
    } catch { /* keep prior schedule state */ }
    const counter = normalizeDailyCounter(existing);
    const merged = {
      ...existing,
      ...counter,
      enabled: typeof remote.enabled === 'boolean' ? remote.enabled : existing.enabled,
      youtube: { ...existing.youtube, ...(remote.youtube ?? {}) },
      instagram: { ...existing.instagram, ...(remote.instagram ?? {}) },
      blockedDomains: Array.isArray(remote.blockedDomains) ? remote.blockedDomains : existing.blockedDomains,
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1000);
    await fetch(DAEMON_ANALYTICS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: platform ?? 'browser', domain: domain ?? '' }),
      signal: controller.signal,
    });
    clearTimeout(timer);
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
