const DEFAULT_SETTINGS = {
  enabled: true,
  youtube: {
    blockShorts: true,
    hideHomeFeed: true,
    hideRecommendations: true,
    disableAutoplay: true,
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

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get('apertoSettings');
  if (!existing.apertoSettings) {
    await chrome.storage.local.set({ apertoSettings: DEFAULT_SETTINGS });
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
  return false;
});
