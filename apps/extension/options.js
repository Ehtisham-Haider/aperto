const LIST_CONFIGS = [
  {
    key: 'ytAllowedChannels',
    section: 'youtube',
    field: 'allowedChannels',
    kind: 'allowlist',
    type: 'channel',
    emptyText: 'No allowed channels configured.',
    formId: 'ytAllowedChannelsForm',
    inputId: 'ytAllowedChannelsInput',
    addId: 'ytAllowedChannelsAdd',
    errorId: 'ytAllowedChannelsError',
    listId: 'ytAllowedChannelsList',
  },
  {
    key: 'ytBlockedChannels',
    section: 'youtube',
    field: 'blockedChannels',
    kind: 'blocklist',
    type: 'channel',
    emptyText: 'No blocked channels configured.',
    formId: 'ytBlockedChannelsForm',
    inputId: 'ytBlockedChannelsInput',
    addId: 'ytBlockedChannelsAdd',
    errorId: 'ytBlockedChannelsError',
    listId: 'ytBlockedChannelsList',
  },
  {
    key: 'ytAllowedKeywords',
    section: 'youtube',
    field: 'allowedKeywords',
    kind: 'allowlist',
    type: 'keyword',
    emptyText: 'No allowed keywords configured.',
    formId: 'ytAllowedKeywordsForm',
    inputId: 'ytAllowedKeywordsInput',
    addId: 'ytAllowedKeywordsAdd',
    errorId: 'ytAllowedKeywordsError',
    listId: 'ytAllowedKeywordsList',
  },
  {
    key: 'ytBlockedKeywords',
    section: 'youtube',
    field: 'blockedKeywords',
    kind: 'blocklist',
    type: 'keyword',
    emptyText: 'No blocked keywords configured.',
    formId: 'ytBlockedKeywordsForm',
    inputId: 'ytBlockedKeywordsInput',
    addId: 'ytBlockedKeywordsAdd',
    errorId: 'ytBlockedKeywordsError',
    listId: 'ytBlockedKeywordsList',
  },
  {
    key: 'igAllowedAccounts',
    section: 'instagram',
    field: 'allowedAccounts',
    kind: 'allowlist',
    type: 'handle',
    emptyText: 'No allowed accounts configured.',
    formId: 'igAllowedAccountsForm',
    inputId: 'igAllowedAccountsInput',
    addId: 'igAllowedAccountsAdd',
    errorId: 'igAllowedAccountsError',
    listId: 'igAllowedAccountsList',
  },
  {
    key: 'igBlockedAccounts',
    section: 'instagram',
    field: 'blockedAccounts',
    kind: 'blocklist',
    type: 'handle',
    emptyText: 'No blocked accounts configured.',
    formId: 'igBlockedAccountsForm',
    inputId: 'igBlockedAccountsInput',
    addId: 'igBlockedAccountsAdd',
    errorId: 'igBlockedAccountsError',
    listId: 'igBlockedAccountsList',
  },
  {
    key: 'blockedDomains',
    section: null,
    field: 'blockedDomains',
    kind: 'blocklist',
    type: 'domain',
    emptyText: 'No blocked websites configured.',
    formId: 'blockedDomainsForm',
    inputId: 'blockedDomainsInput',
    addId: 'blockedDomainsAdd',
    errorId: 'blockedDomainsError',
    listId: 'blockedDomainsList',
  },
];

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
    hideSuggestedPosts: true,
    allowedAccounts: [],
    blockedAccounts: [],
  },
  blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
};

const headerIds = {
  statusDot: document.getElementById('statusDot'),
  daemonBadge: document.getElementById('daemonBadge'),
  lockBadge: document.getElementById('lockBadge'),
  syncBtn: document.getElementById('syncBtn'),
  syncMeta: document.getElementById('syncMeta'),
  lockNotice: document.getElementById('lockNotice'),
};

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

function normalizeEntry(type, raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { value: '', error: 'Enter a non-empty value.' };

  if (type === 'domain') {
    const domain = normalizeDomainRule(trimmed);
    if (!isValidDomainRule(domain)) {
      return { value: '', error: 'Enter a valid domain (e.g. reddit.com).' };
    }
    return { value: domain, error: '' };
  }

  if (type === 'handle') {
    const handle = trimmed.replace(/^@+/, '').toLowerCase();
    if (!handle || /\s/.test(handle)) {
      return { value: '', error: 'Enter a valid handle without spaces (e.g. @nasa).' };
    }
    return { value: handle, error: '' };
  }

  if (type === 'keyword') {
    return { value: trimmed.toLowerCase(), error: '' };
  }

  // channel: preserve display casing or @handle while rejecting bare "@"
  if (trimmed === '@') {
    return { value: '', error: 'Enter a valid channel name or @handle.' };
  }
  return { value: trimmed, error: '' };
}

function dedupeKey(type, value) {
  if (type === 'channel') return String(value ?? '').trim().toLowerCase().replace(/^@+/, '');
  if (type === 'handle') return String(value ?? '').trim().toLowerCase().replace(/^@+/, '');
  return String(value ?? '').trim().toLowerCase();
}

function normalizeList(type, list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const { value } = normalizeEntry(type, item);
    if (!value) continue;
    const key = dedupeKey(type, value);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(value);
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
    return time ? `Connected to local daemon — last synced ${time}` : 'Connected to local daemon';
  }
  return time ? `Offline — last synced ${time}` : 'Offline — using local policy';
}

function getList(settings, cfg) {
  if (cfg.section) return normalizeList(cfg.type, settings?.[cfg.section]?.[cfg.field]);
  return normalizeList(cfg.type, settings?.[cfg.field]);
}

function withUpdatedList(settings, cfg, nextList) {
  if (cfg.section) {
    const prevSection = settings?.[cfg.section] && typeof settings[cfg.section] === 'object' ? settings[cfg.section] : {};
    return {
      ...settings,
      [cfg.section]: {
        ...prevSection,
        [cfg.field]: nextList,
      },
    };
  }
  return {
    ...settings,
    [cfg.field]: nextList,
  };
}

function formatChipLabel(type, value) {
  return type === 'handle' ? `@${value}` : value;
}

function setError(cfg, message = '') {
  const el = document.getElementById(cfg.errorId);
  if (!el) return;
  if (message) {
    el.textContent = message;
    el.style.display = 'block';
  } else {
    el.textContent = '';
    el.style.display = 'none';
  }
}

function renderListCard(settings, cfg, onRemove) {
  const listEl = document.getElementById(cfg.listId);
  const inputEl = document.getElementById(cfg.inputId);
  const addBtn = document.getElementById(cfg.addId);
  const locked = Boolean(settings.commitmentLocked);
  const lockAdd = locked && cfg.kind === 'allowlist';
  const lockRemove = locked && cfg.kind === 'blocklist';

  if (inputEl) {
    inputEl.disabled = lockAdd;
    inputEl.title = lockAdd ? 'Locked by Commitment Lock' : '';
  }
  if (addBtn) {
    addBtn.disabled = lockAdd;
    addBtn.title = lockAdd ? 'Locked by Commitment Lock' : '';
  }

  if (!listEl || !document.createElement) return;
  const items = getList(settings, cfg);
  const nodes = [];

  if (items.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'empty';
    empty.textContent = cfg.emptyText;
    nodes.push(empty);
  } else {
    for (const item of items) {
      const chip = document.createElement('span');
      chip.className = `chip ${cfg.kind === 'blocklist' ? 'block' : 'allow'}`;

      const label = document.createElement('span');
      label.textContent = formatChipLabel(cfg.type, item);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'chip-remove';
      removeBtn.textContent = '×';
      removeBtn.disabled = lockRemove;
      removeBtn.title = lockRemove ? 'Locked by Commitment Lock' : `Remove ${formatChipLabel(cfg.type, item)}`;
      removeBtn.setAttribute?.('aria-label', `Remove ${formatChipLabel(cfg.type, item)}`);
      removeBtn.addEventListener?.('click', () => onRemove?.(cfg, item));

      chip.append(label, removeBtn);
      nodes.push(chip);
    }
  }

  if (typeof listEl.replaceChildren === 'function') {
    listEl.replaceChildren(...nodes);
  } else {
    listEl.children = nodes;
  }
}

function renderAll(settings, { syncFailed = false, onRemove = null } = {}) {
  const locked = Boolean(settings.commitmentLocked);
  if (headerIds.statusDot) {
    headerIds.statusDot.classList?.toggle?.('off', !settings.enabled);
  }
  if (headerIds.daemonBadge) {
    headerIds.daemonBadge.textContent = settings.daemonConnected ? 'Daemon Connected' : 'Standalone (Offline)';
    headerIds.daemonBadge.className = `badge ${settings.daemonConnected ? 'badge-on' : 'badge-off'}`;
  }
  if (headerIds.lockBadge) {
    headerIds.lockBadge.style.display = locked ? 'inline-block' : 'none';
  }
  if (headerIds.lockNotice) {
    headerIds.lockNotice.style.display = locked ? 'block' : 'none';
  }
  if (headerIds.syncMeta) {
    headerIds.syncMeta.textContent = formatSyncMeta(settings, syncFailed);
    headerIds.syncMeta.className = `banner${syncFailed ? ' error' : ''}`;
  }

  for (const cfg of LIST_CONFIGS) {
    renderListCard(settings, cfg, onRemove);
  }
}

async function init() {
  const data = await chrome.storage.local.get('apertoSettings');
  let settings = data?.apertoSettings ?? DEFAULT_SETTINGS;

  const pushPolicy = (updated, cfg) => {
    if (!chrome.runtime?.sendMessage) return;
    chrome.runtime.sendMessage({ type: 'APERTO_PUSH_POLICY', settings: updated }, async (res) => {
      if (!res) return;
      const fresh = await chrome.storage.local.get('apertoSettings');
      if (fresh?.apertoSettings) {
        settings = fresh.apertoSettings;
      }
      if (res.locked) {
        const msg = res.error || 'Blocked by Commitment Lock.';
        if (cfg) setError(cfg, msg);
        renderView(true);
        if (headerIds.syncMeta) {
          headerIds.syncMeta.textContent = msg;
          headerIds.syncMeta.className = 'banner error';
        }
        return;
      }
      if (res.ok === true) {
        renderView(false);
        return;
      }
      if (!res.offline && res.ok === false) {
        if (cfg && res.error) setError(cfg, res.error);
        renderView(true);
      }
    });
  };

  const removeItem = async (cfg, targetValue) => {
    if (Boolean(settings.commitmentLocked) && cfg.kind === 'blocklist') {
      setError(cfg, 'Cannot remove blocked items while Commitment Lock is active.');
      return;
    }
    const targetKey = dedupeKey(cfg.type, targetValue);
    const nextList = getList(settings, cfg).filter((item) => dedupeKey(cfg.type, item) !== targetKey);
    settings = withUpdatedList(settings, cfg, nextList);
    await chrome.storage.local.set({ apertoSettings: settings });
    setError(cfg, '');
    renderView();
    pushPolicy(settings, cfg);
  };

  const renderView = (syncFailed = false) => {
    renderAll(settings, { syncFailed, onRemove: removeItem });
  };

  const addItem = async (cfg, rawValue) => {
    if (Boolean(settings.commitmentLocked) && cfg.kind === 'allowlist') {
      setError(cfg, 'Cannot add allowlisted items while Commitment Lock is active.');
      return;
    }
    const { value, error } = normalizeEntry(cfg.type, rawValue);
    if (error) {
      setError(cfg, error);
      return;
    }
    const current = getList(settings, cfg);
    const nextKey = dedupeKey(cfg.type, value);
    if (current.some((item) => dedupeKey(cfg.type, item) === nextKey)) {
      setError(cfg, `${formatChipLabel(cfg.type, value)} is already in this list.`);
      return;
    }
    settings = withUpdatedList(settings, cfg, [...current, value]);
    await chrome.storage.local.set({ apertoSettings: settings });
    const inputEl = document.getElementById(cfg.inputId);
    if (inputEl) inputEl.value = '';
    setError(cfg, '');
    renderView();
    pushPolicy(settings, cfg);
  };

  renderView();

  for (const cfg of LIST_CONFIGS) {
    const formEl = document.getElementById(cfg.formId);
    formEl?.addEventListener?.('submit', async (ev) => {
      ev?.preventDefault?.();
      const inputEl = document.getElementById(cfg.inputId);
      await addItem(cfg, inputEl?.value ?? '');
    });
  }

  headerIds.syncBtn?.addEventListener?.('click', () => {
    headerIds.syncBtn.textContent = 'Syncing…';
    headerIds.syncBtn.disabled = true;
    chrome.runtime.sendMessage({ type: 'APERTO_SYNC_DAEMON' }, async (res) => {
      const fresh = await chrome.storage.local.get('apertoSettings');
      if (fresh?.apertoSettings) {
        settings = fresh.apertoSettings;
      }
      renderView(res?.ok === false);
      headerIds.syncBtn.textContent = 'Sync Daemon';
      headerIds.syncBtn.disabled = false;
    });
  });

  chrome.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === 'local' && changes?.apertoSettings?.newValue) {
      settings = changes.apertoSettings.newValue;
      renderView();
    }
  });
}

init();
