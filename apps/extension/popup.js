const ids = {
  enabled: document.getElementById('enabled'),
  dot: document.getElementById('statusDot'),
  blockedCount: document.getElementById('blockedCount'),
  ytShorts: document.getElementById('ytShorts'),
  ytHome: document.getElementById('ytHome'),
  ytRecs: document.getElementById('ytRecs'),
  ytAuto: document.getElementById('ytAuto'),
  igReels: document.getElementById('igReels'),
  igExplore: document.getElementById('igExplore'),
};

function render(s) {
  ids.enabled.checked = Boolean(s.enabled);
  ids.dot.classList.toggle('off', !s.enabled);
  ids.blockedCount.textContent = String(s.blockedTodayCount ?? 0);
  ids.ytShorts.checked = Boolean(s.youtube?.blockShorts);
  ids.ytHome.checked = Boolean(s.youtube?.hideHomeFeed);
  ids.ytRecs.checked = Boolean(s.youtube?.hideRecommendations);
  ids.ytAuto.checked = Boolean(s.youtube?.disableAutoplay);
  ids.igReels.checked = Boolean(s.instagram?.blockReels);
  ids.igExplore.checked = Boolean(s.instagram?.blockExplore);
}

async function load() {
  const data = await chrome.storage.local.get('apertoSettings');
  const s = data.apertoSettings ?? {
    enabled: true,
    youtube: { blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true },
    instagram: { blockReels: true, blockExplore: true, hideSuggested: true },
    blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
    blockedTodayCount: 0,
  };
  render(s);

  const save = async () => {
    const updated = {
      ...s,
      enabled: ids.enabled.checked,
      youtube: {
        ...s.youtube,
        blockShorts: ids.ytShorts.checked,
        hideHomeFeed: ids.ytHome.checked,
        hideRecommendations: ids.ytRecs.checked,
        disableAutoplay: ids.ytAuto.checked,
      },
      instagram: {
        ...s.instagram,
        blockReels: ids.igReels.checked,
        blockExplore: ids.igExplore.checked,
      },
    };
    await chrome.storage.local.set({ apertoSettings: updated });
    render(updated);
  };

  Object.values(ids).forEach((el) => {
    if (el instanceof HTMLInputElement) el.addEventListener('change', save);
  });
}

load();
