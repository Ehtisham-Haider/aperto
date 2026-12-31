const ids = {
  enabled: document.getElementById('enabled'),
  dot: document.getElementById('statusDot'),
  blockedCount: document.getElementById('blockedCount'),
  scheduleRow: document.getElementById('scheduleRow'),
  scheduleMode: document.getElementById('scheduleMode'),
  scheduleAllowance: document.getElementById('scheduleAllowance'),
  daemonBadge: document.getElementById('daemonBadge'),
  lockBadge: document.getElementById('lockBadge'),
  syncBtn: document.getElementById('syncBtn'),
  ytBlockSite: document.getElementById('ytBlockSite'),
  ytShorts: document.getElementById('ytShorts'),
  ytHome: document.getElementById('ytHome'),
  ytRecs: document.getElementById('ytRecs'),
  ytAuto: document.getElementById('ytAuto'),
  igBlockSite: document.getElementById('igBlockSite'),
  igReels: document.getElementById('igReels'),
  igExplore: document.getElementById('igExplore'),
  igSuggested: document.getElementById('igSuggested'),
};

function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getBlockedToday(s) {
  if (s?.blockedDate && s.blockedDate !== todayKey()) return 0;
  return Number.isFinite(s?.blockedTodayCount) ? Math.max(0, s.blockedTodayCount) : 0;
}

function lockedFlag(locked, currentValue, requestedValue) {
  return locked && Boolean(currentValue) ? true : Boolean(requestedValue);
}

function render(s) {
  const locked = Boolean(s.commitmentLocked);
  ids.enabled.checked = Boolean(s.enabled);
  ids.enabled.disabled = locked && Boolean(s.enabled);
  ids.dot.classList.toggle('off', !s.enabled);
  ids.blockedCount.textContent = String(getBlockedToday(s));

  if (ids.scheduleRow && ids.scheduleMode && ids.scheduleAllowance) {
    const sched = s.schedule;
    if (sched && typeof sched === 'object') {
      const mode = String(sched.activeMode ?? 'focus');
      const modeLabel = mode.charAt(0).toUpperCase() + mode.slice(1);
      ids.scheduleMode.textContent = `Mode: ${modeLabel}`;
      const rem = sched.allowanceRemainingMinutes;
      const limit = sched.dailyLimitMinutes;
      ids.scheduleAllowance.textContent = (Number.isFinite(rem) && Number.isFinite(limit))
        ? `${rem}/${limit}m left`
        : (sched.restrictionsActive ? 'Active' : 'Open');
      ids.scheduleRow.style.display = 'flex';
    } else {
      ids.scheduleRow.style.display = 'none';
    }
  }

  if (ids.daemonBadge) {
    ids.daemonBadge.textContent = s.daemonConnected ? 'Daemon Connected' : 'Standalone (Offline)';
    ids.daemonBadge.className = `badge ${s.daemonConnected ? 'badge-on' : 'badge-off'}`;
  }
  if (ids.lockBadge) {
    ids.lockBadge.style.display = locked ? 'inline-block' : 'none';
  }

  const yt = s.youtube ?? {};
  const ig = s.instagram ?? {};
  const igSuggestedVal = Boolean(ig.hideSuggested ?? ig.hideSuggestedPosts);
  if (ids.ytBlockSite) {
    ids.ytBlockSite.checked = Boolean(yt.blockEntireSite);
    ids.ytBlockSite.disabled = locked && Boolean(yt.blockEntireSite);
  }
  ids.ytShorts.checked = Boolean(yt.blockShorts);
  ids.ytShorts.disabled = locked && Boolean(yt.blockShorts);
  ids.ytHome.checked = Boolean(yt.hideHomeFeed);
  ids.ytHome.disabled = locked && Boolean(yt.hideHomeFeed);
  ids.ytRecs.checked = Boolean(yt.hideRecommendations);
  ids.ytRecs.disabled = locked && Boolean(yt.hideRecommendations);
  ids.ytAuto.checked = Boolean(yt.disableAutoplay);
  ids.ytAuto.disabled = locked && Boolean(yt.disableAutoplay);

  if (ids.igBlockSite) {
    ids.igBlockSite.checked = Boolean(ig.blockEntireSite);
    ids.igBlockSite.disabled = locked && Boolean(ig.blockEntireSite);
  }
  ids.igReels.checked = Boolean(ig.blockReels);
  ids.igReels.disabled = locked && Boolean(ig.blockReels);
  ids.igExplore.checked = Boolean(ig.blockExplore);
  ids.igExplore.disabled = locked && Boolean(ig.blockExplore);
  if (ids.igSuggested) {
    ids.igSuggested.checked = igSuggestedVal;
    ids.igSuggested.disabled = locked && igSuggestedVal;
  }
}

async function load() {
  const data = await chrome.storage.local.get('apertoSettings');
  let s = data.apertoSettings ?? {
    enabled: true,
    daemonConnected: false,
    commitmentLocked: false,
    youtube: { blockEntireSite: false, blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true },
    instagram: { blockEntireSite: false, blockReels: true, blockExplore: true, hideSuggested: true, hideSuggestedPosts: true, allowedAccounts: [], blockedAccounts: [] },
    blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
    blockedDate: todayKey(),
    blockedTodayCount: 0,
  };
  render(s);

  const save = async () => {
    const locked = Boolean(s.commitmentLocked);
    const yt = s.youtube ?? {};
    const ig = s.instagram ?? {};
    const igSuggestedCurrent = Boolean(ig.hideSuggested ?? ig.hideSuggestedPosts);
    const igSuggestedNext = ids.igSuggested
      ? lockedFlag(locked, igSuggestedCurrent, ids.igSuggested.checked)
      : igSuggestedCurrent;
    const updated = {
      ...s,
      enabled: lockedFlag(locked, s.enabled, ids.enabled.checked),
      youtube: {
        ...yt,
        blockEntireSite: ids.ytBlockSite
          ? lockedFlag(locked, yt.blockEntireSite, ids.ytBlockSite.checked)
          : Boolean(yt.blockEntireSite),
        blockShorts: lockedFlag(locked, yt.blockShorts, ids.ytShorts.checked),
        hideHomeFeed: lockedFlag(locked, yt.hideHomeFeed, ids.ytHome.checked),
        hideRecommendations: lockedFlag(locked, yt.hideRecommendations, ids.ytRecs.checked),
        disableAutoplay: lockedFlag(locked, yt.disableAutoplay, ids.ytAuto.checked),
      },
      instagram: {
        ...ig,
        blockEntireSite: ids.igBlockSite
          ? lockedFlag(locked, ig.blockEntireSite, ids.igBlockSite.checked)
          : Boolean(ig.blockEntireSite),
        blockReels: lockedFlag(locked, ig.blockReels, ids.igReels.checked),
        blockExplore: lockedFlag(locked, ig.blockExplore, ids.igExplore.checked),
        hideSuggested: igSuggestedNext,
        hideSuggestedPosts: igSuggestedNext,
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
