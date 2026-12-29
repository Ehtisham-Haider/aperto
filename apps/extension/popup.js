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
  ytShorts: document.getElementById('ytShorts'),
  ytHome: document.getElementById('ytHome'),
  ytRecs: document.getElementById('ytRecs'),
  ytAuto: document.getElementById('ytAuto'),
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
  ids.ytShorts.checked = Boolean(yt.blockShorts);
  ids.ytShorts.disabled = locked && Boolean(yt.blockShorts);
  ids.ytHome.checked = Boolean(yt.hideHomeFeed);
  ids.ytHome.disabled = locked && Boolean(yt.hideHomeFeed);
  ids.ytRecs.checked = Boolean(yt.hideRecommendations);
  ids.ytRecs.disabled = locked && Boolean(yt.hideRecommendations);
  ids.ytAuto.checked = Boolean(yt.disableAutoplay);
  ids.ytAuto.disabled = locked && Boolean(yt.disableAutoplay);

  ids.igReels.checked = Boolean(ig.blockReels);
  ids.igReels.disabled = locked && Boolean(ig.blockReels);
  ids.igExplore.checked = Boolean(ig.blockExplore);
  ids.igExplore.disabled = locked && Boolean(ig.blockExplore);
  if (ids.igSuggested) {
    ids.igSuggested.checked = Boolean(ig.hideSuggested);
    ids.igSuggested.disabled = locked && Boolean(ig.hideSuggested);
  }
}

async function load() {
  const data = await chrome.storage.local.get('apertoSettings');
  let s = data.apertoSettings ?? {
    enabled: true,
    daemonConnected: false,
    commitmentLocked: false,
    youtube: { blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true },
    instagram: { blockReels: true, blockExplore: true, hideSuggested: true, allowedAccounts: [], blockedAccounts: [] },
    blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
    blockedDate: todayKey(),
    blockedTodayCount: 0,
  };
  render(s);

  const save = async () => {
    const locked = Boolean(s.commitmentLocked);
    const yt = s.youtube ?? {};
    const ig = s.instagram ?? {};
    const updated = {
      ...s,
      enabled: lockedFlag(locked, s.enabled, ids.enabled.checked),
      youtube: {
        ...yt,
        blockShorts: lockedFlag(locked, yt.blockShorts, ids.ytShorts.checked),
        hideHomeFeed: lockedFlag(locked, yt.hideHomeFeed, ids.ytHome.checked),
        hideRecommendations: lockedFlag(locked, yt.hideRecommendations, ids.ytRecs.checked),
        disableAutoplay: lockedFlag(locked, yt.disableAutoplay, ids.ytAuto.checked),
      },
      instagram: {
        ...ig,
        blockReels: lockedFlag(locked, ig.blockReels, ids.igReels.checked),
        blockExplore: lockedFlag(locked, ig.blockExplore, ids.igExplore.checked),
        hideSuggested: ids.igSuggested
          ? lockedFlag(locked, ig.hideSuggested, ids.igSuggested.checked)
          : Boolean(ig.hideSuggested),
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
