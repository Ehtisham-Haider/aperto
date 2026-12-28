const ids = {
  enabled: document.getElementById('enabled'),
  dot: document.getElementById('statusDot'),
  blockedCount: document.getElementById('blockedCount'),
  daemonBadge: document.getElementById('daemonBadge'),
  lockBadge: document.getElementById('lockBadge'),
  syncBtn: document.getElementById('syncBtn'),
  ytShorts: document.getElementById('ytShorts'),
  ytHome: document.getElementById('ytHome'),
  ytRecs: document.getElementById('ytRecs'),
  ytAuto: document.getElementById('ytAuto'),
  igReels: document.getElementById('igReels'),
  igExplore: document.getElementById('igExplore'),
};

function render(s) {
  ids.enabled.checked = Boolean(s.enabled);
  ids.enabled.disabled = Boolean(s.commitmentLocked);
  ids.dot.classList.toggle('off', !s.enabled);
  ids.blockedCount.textContent = String(s.blockedTodayCount ?? 0);
  if (ids.daemonBadge) {
    ids.daemonBadge.textContent = s.daemonConnected ? 'Daemon Connected' : 'Standalone (Offline)';
    ids.daemonBadge.className = `badge ${s.daemonConnected ? 'badge-on' : 'badge-off'}`;
  }
  if (ids.lockBadge) {
    ids.lockBadge.style.display = s.commitmentLocked ? 'inline-block' : 'none';
  }
  ids.ytShorts.checked = Boolean(s.youtube?.blockShorts);
  ids.ytHome.checked = Boolean(s.youtube?.hideHomeFeed);
  ids.ytRecs.checked = Boolean(s.youtube?.hideRecommendations);
  ids.ytAuto.checked = Boolean(s.youtube?.disableAutoplay);
  ids.igReels.checked = Boolean(s.instagram?.blockReels);
  ids.igExplore.checked = Boolean(s.instagram?.blockExplore);
}

async function load() {
  const data = await chrome.storage.local.get('apertoSettings');
  let s = data.apertoSettings ?? {
    enabled: true,
    daemonConnected: false,
    commitmentLocked: false,
    youtube: { blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true },
    instagram: { blockReels: true, blockExplore: true, hideSuggested: true },
    blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
    blockedTodayCount: 0,
  };
  render(s);

  const save = async () => {
    const updated = {
      ...s,
      enabled: s.commitmentLocked ? true : ids.enabled.checked,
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
    s = updated;
    await chrome.storage.local.set({ apertoSettings: updated });
    render(updated);
  };

  Object.values(ids).forEach((el) => {
    if (el instanceof HTMLInputElement) el.addEventListener('change', save);
  });

  ids.syncBtn?.addEventListener('click', () => {
    ids.syncBtn.textContent = '…';
    chrome.runtime.sendMessage({ type: 'APERTO_SYNC_DAEMON' }, async () => {
      const fresh = await chrome.storage.local.get('apertoSettings');
      if (fresh.apertoSettings) {
        s = fresh.apertoSettings;
        render(s);
      }
      ids.syncBtn.textContent = 'Sync';
    });
  });
}

load();
