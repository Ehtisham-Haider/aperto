const ids = {
  enabled: document.getElementById('enabled'),
  dot: document.getElementById('statusDot'),
  blockedCount: document.getElementById('blockedCount'),
  scheduleRow: document.getElementById('scheduleRow'),
  scheduleMode: document.getElementById('scheduleMode'),
  scheduleAllowance: document.getElementById('scheduleAllowance'),
  consume5Btn: document.getElementById('consume5Btn'),
  consume15Btn: document.getElementById('consume15Btn'),
  daemonBadge: document.getElementById('daemonBadge'),
  lockBadge: document.getElementById('lockBadge'),
  syncBtn: document.getElementById('syncBtn'),
  syncMeta: document.getElementById('syncMeta'),
  ytBlockSite: document.getElementById('ytBlockSite'),
  ytShorts: document.getElementById('ytShorts'),
  ytHome: document.getElementById('ytHome'),
  ytRecs: document.getElementById('ytRecs'),
  ytAuto: document.getElementById('ytAuto'),
  igBlockSite: document.getElementById('igBlockSite'),
  igReels: document.getElementById('igReels'),
  igExplore: document.getElementById('igExplore'),
  igSuggested: document.getElementById('igSuggested'),
  domainForm: document.getElementById('domainForm'),
  domainInput: document.getElementById('domainInput'),
  addDomainBtn: document.getElementById('addDomainBtn'),
  domainError: document.getElementById('domainError'),
  domainList: document.getElementById('domainList'),
  optionsBtn: document.getElementById('optionsBtn'),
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

function normalizeDomainRule(raw) {
  let rule = String(raw ?? '').trim().toLowerCase();
  if (!rule) return '';
  rule = rule.replace(/^[a-z]+:\/\//, '');
  rule = rule.split(/[/?#]/)[0];
  rule = rule.replace(/:\d+$/, '');
  rule = rule.replace(/^\*\./, '');
  rule = rule.replace(/^www\./, '');
  rule = rule.replace(/\.$/, '');
  return rule;
}

function isValidDomainRule(rule) {
  return Boolean(rule) && rule.includes('.') && /^[a-z0-9.-]+$/.test(rule) && !rule.includes('..') && !rule.startsWith('.') && !rule.startsWith('-');
}

function normalizeDomainList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const normalized = normalizeDomainRule(item);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

function formatSyncTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

function formatSyncMeta(s, syncFailed = false) {
  if (syncFailed) return 'Sync failed — keeping local policy';
  const time = formatSyncTime(s?.lastSyncedAt);
  if (s?.daemonConnected) {
    return time ? `Last synced: ${time}` : 'Connected to local daemon';
  }
  return time ? `Offline — last synced ${time}` : 'Offline — using local policy';
}

function setDomainError(message = '') {
  if (!ids.domainError) return;
  if (message) {
    ids.domainError.textContent = message;
    ids.domainError.style.display = 'block';
  } else {
    ids.domainError.textContent = '';
    ids.domainError.style.display = 'none';
  }
}

function renderDomains(s, onRemove) {
  if (!ids.domainList || !document.createElement) return;
  const locked = Boolean(s.commitmentLocked);
  const domains = normalizeDomainList(s.blockedDomains);
  const children = [];

  if (domains.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'domain-empty';
    empty.textContent = 'No blocked websites configured.';
    children.push(empty);
  } else {
    for (const domain of domains) {
      const row = document.createElement('div');
      row.className = 'domain-item';

      const name = document.createElement('span');
      name.className = 'domain-name';
      name.textContent = domain;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'domain-remove';
      btn.textContent = '×';
      btn.disabled = locked;
      btn.title = locked ? 'Locked by Commitment Lock' : `Remove ${domain}`;
      btn.setAttribute?.('aria-label', `Remove ${domain}`);
      btn.addEventListener?.('click', () => onRemove?.(domain));

      row.append(name, btn);
      children.push(row);
    }
  }

  if (typeof ids.domainList.replaceChildren === 'function') {
    ids.domainList.replaceChildren(...children);
  } else {
    ids.domainList.children = children;
  }
}

function render(s, { syncFailed = false, onRemoveDomain = null } = {}) {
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
      const canConsume = Boolean(s.daemonConnected) && Number.isFinite(rem) && rem > 0;
      if (ids.consume5Btn) {
        ids.consume5Btn.disabled = !canConsume;
        ids.consume5Btn.title = canConsume ? 'Consume 5 minutes of daily allowance' : (s.daemonConnected ? 'No daily allowance remaining' : 'Daemon offline');
      }
      if (ids.consume15Btn) {
        ids.consume15Btn.disabled = !canConsume;
        ids.consume15Btn.title = canConsume ? 'Consume 15 minutes of daily allowance' : (s.daemonConnected ? 'No daily allowance remaining' : 'Daemon offline');
      }
      ids.scheduleRow.style.display = 'grid';
    } else {
      ids.scheduleRow.style.display = 'none';
    }
  }

  if (ids.daemonBadge) {
    ids.daemonBadge.textContent = s.daemonConnected ? 'Daemon Connected' : 'Standalone (Offline)';
    ids.daemonBadge.className = `badge ${s.daemonConnected ? 'badge-on' : 'badge-off'}`;
  }
  if (ids.syncMeta) {
    ids.syncMeta.textContent = formatSyncMeta(s, syncFailed);
    ids.syncMeta.className = `sync-meta${syncFailed ? ' error' : ''}`;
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
  renderDomains(s, onRemoveDomain);
}

async function load() {
  const data = await chrome.storage.local.get('apertoSettings');
  let s = data.apertoSettings ?? {
    enabled: true,
    daemonConnected: false,
    lastSyncedAt: null,
    commitmentLocked: false,
    youtube: { blockEntireSite: false, blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true },
    instagram: { blockEntireSite: false, blockReels: true, blockExplore: true, hideSuggested: true, hideSuggestedPosts: true, allowedAccounts: [], blockedAccounts: [] },
    blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
    blockedDate: todayKey(),
    blockedTodayCount: 0,
  };

  const pushPolicy = (updated, { showErrorInDomain = false } = {}) => {
    if (!chrome.runtime?.sendMessage) return;
    chrome.runtime.sendMessage({ type: 'APERTO_PUSH_POLICY', settings: updated }, async (res) => {
      if (!res) return;
      const fresh = await chrome.storage.local.get('apertoSettings');
      if (fresh?.apertoSettings) {
        s = fresh.apertoSettings;
      }
      if (res.locked) {
        const msg = res.error || 'Blocked by Commitment Lock.';
        if (showErrorInDomain) setDomainError(msg);
        renderView(true);
        if (ids.syncMeta) {
          ids.syncMeta.textContent = msg;
          ids.syncMeta.className = 'sync-meta error';
        }
        return;
      }
      if (res.ok === true) {
        renderView(false);
        return;
      }
      if (!res.offline && res.ok === false) {
        if (showErrorInDomain && res.error) setDomainError(res.error);
        renderView(true);
      }
    });
  };

  const removeDomain = async (domain) => {
    if (Boolean(s.commitmentLocked)) {
      setDomainError('Cannot remove blocked websites while Commitment Lock is active.');
      return;
    }
    const target = normalizeDomainRule(domain);
    const nextDomains = normalizeDomainList(s.blockedDomains).filter((d) => d !== target);
    const updated = { ...s, blockedDomains: nextDomains };
    s = updated;
    await chrome.storage.local.set({ apertoSettings: updated });
    setDomainError('');
    renderView();
    pushPolicy(updated, { showErrorInDomain: true });
  };

  const renderView = (syncFailed = false) => {
    render(s, { syncFailed, onRemoveDomain: removeDomain });
  };

  const addDomain = async (rawValue) => {
    const normalized = normalizeDomainRule(rawValue);
    if (!isValidDomainRule(normalized)) {
      setDomainError('Enter a valid domain (e.g. reddit.com).');
      return;
    }
    const current = normalizeDomainList(s.blockedDomains);
    if (current.includes(normalized)) {
      setDomainError(`${normalized} is already blocked.`);
      return;
    }
    const updated = { ...s, blockedDomains: [...current, normalized] };
    s = updated;
    await chrome.storage.local.set({ apertoSettings: updated });
    if (ids.domainInput) ids.domainInput.value = '';
    setDomainError('');
    renderView();
    pushPolicy(updated, { showErrorInDomain: true });
  };

  renderView();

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
    renderView();
    pushPolicy(updated);
  };

  Object.values(ids).forEach((el) => {
    if (el instanceof HTMLInputElement && el !== ids.domainInput) {
      el.addEventListener('change', save);
    }
  });

  ids.domainForm?.addEventListener?.('submit', async (ev) => {
    ev?.preventDefault?.();
    await addDomain(ids.domainInput?.value ?? '');
  });

  ids.syncBtn?.addEventListener('click', () => {
    ids.syncBtn.textContent = '…';
    chrome.runtime.sendMessage({ type: 'APERTO_SYNC_DAEMON' }, async (res) => {
      const fresh = await chrome.storage.local.get('apertoSettings');
      if (fresh.apertoSettings) {
        s = fresh.apertoSettings;
      }
      renderView(res?.ok === false);
      ids.syncBtn.textContent = 'Sync';
    });
  });

  const consume = (minutes) => {
    if (!chrome.runtime?.sendMessage) return;
    if (ids.consume5Btn) ids.consume5Btn.disabled = true;
    if (ids.consume15Btn) ids.consume15Btn.disabled = true;
    chrome.runtime.sendMessage({ type: 'APERTO_CONSUME_ALLOWANCE', minutes }, async (res) => {
      const fresh = await chrome.storage.local.get('apertoSettings');
      if (fresh?.apertoSettings) {
        s = fresh.apertoSettings;
      }
      if (res?.ok) {
        renderView(false);
        const rem = res.schedule?.allowanceRemainingMinutes;
        const limit = res.schedule?.dailyLimitMinutes;
        if (ids.syncMeta && Number.isFinite(rem) && Number.isFinite(limit)) {
          ids.syncMeta.textContent = `Logged ${minutes}m — ${rem}/${limit}m left`;
          ids.syncMeta.className = 'sync-meta';
        }
        return;
      }
      renderView(true);
      if (ids.syncMeta && res?.error) {
        ids.syncMeta.textContent = res.error;
        ids.syncMeta.className = 'sync-meta error';
      }
    });
  };

  ids.consume5Btn?.addEventListener?.('click', () => consume(5));
  ids.consume15Btn?.addEventListener?.('click', () => consume(15));

  ids.optionsBtn?.addEventListener?.('click', () => {
    chrome.runtime?.openOptionsPage?.();
  });
}

load();
