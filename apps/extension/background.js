const DAEMON_POLICY_URL = 'http://127.0.0.1:47321/api/v1/policy';
const SYNC_ALARM = 'aperto-daemon-sync';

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
  },
  blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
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
    const merged = {
      ...existing,
      enabled: typeof remote.enabled === 'boolean' ? remote.enabled : existing.enabled,
      youtube: { ...existing.youtube, ...(remote.youtube ?? {}) },
      instagram: { ...existing.instagram, ...(remote.instagram ?? {}) },
      blockedDomains: Array.isArray(remote.blockedDomains) ? remote.blockedDomains : existing.blockedDomains,
      commitmentLocked: Boolean(remote.commitmentLocked),
      daemonConnected: true,
      lastSyncedAt: new Date().toISOString(),
    };
    await chrome.storage.local.set({ apertoSettings: merged });
    return { ok: true, daemonConnected: true };
  } catch {
    // Offline-first: keep existing local enforcement settings uninterrupted.
    const existing = (await chrome.storage.local.get('apertoSettings')).apertoSettings ?? DEFAULT_SETTINGS;
    await chrome.storage.local.set({ apertoSettings: { ...existing, daemonConnected: false } });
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

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'APERTO_INCREMENT_BLOCKED') {
    chrome.storage.local.get('apertoSettings').then(async (data) => {
      const settings = data.apertoSettings ?? DEFAULT_SETTINGS;
      const updated = { ...settings, blockedTodayCount: (settings.blockedTodayCount ?? 0) + 1 };
      await chrome.storage.local.set({ apertoSettings: updated });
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
