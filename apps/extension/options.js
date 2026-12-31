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

const DEFAULT_DAEMON_URL = 'http://127.0.0.1:47321';

const DEFAULT_SETTINGS = {
  enabled: true,
  daemonUrl: DEFAULT_DAEMON_URL,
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
  exportPolicyBtn: document.getElementById('exportPolicyBtn'),
  importPolicyInput: document.getElementById('importPolicyInput'),
  policyIoNotice: document.getElementById('policyIoNotice'),
  daemonUrlForm: document.getElementById('daemonUrlForm'),
  daemonUrlInput: document.getElementById('daemonUrlInput'),
  saveDaemonUrlBtn: document.getElementById('saveDaemonUrlBtn'),
  checkDaemonHealthBtn: document.getElementById('checkDaemonHealthBtn'),
  resetDaemonUrlBtn: document.getElementById('resetDaemonUrlBtn'),
  daemonHealthNotice: document.getElementById('daemonHealthNotice'),
};

function normalizeDaemonUrl(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { url: DEFAULT_DAEMON_URL, error: '' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { url: '', error: 'Enter a valid loopback URL (e.g. http://127.0.0.1:47321).' };
  }
  if (parsed.protocol !== 'http:') {
    return { url: '', error: 'Only http://127.0.0.1 loopback URLs are allowed.' };
  }
  if (parsed.hostname !== '127.0.0.1') {
    return { url: '', error: 'Daemon endpoint must use 127.0.0.1 (loopback only).' };
  }
  const portNum = parsed.port ? Number(parsed.port) : 80;
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return { url: '', error: 'Port must be a number between 1 and 65535.' };
  }
  return { url: `http://127.0.0.1:${portNum}`, error: '' };
}

function setDaemonHealthNotice(message, isError = false) {
  if (!headerIds.daemonHealthNotice) return;
  headerIds.daemonHealthNotice.textContent = message;
  headerIds.daemonHealthNotice.style.display = message ? 'block' : 'none';
  headerIds.daemonHealthNotice.style.color = isError ? '#B91C1C' : '#0F766E';
}

function formatHealthSummary(res) {
  if (!res?.ok) {
    return res?.error || 'Daemon health check failed.';
  }
  const h = res.health || {};
  const target = [h.os, h.arch].filter(Boolean).join('/');
  const parts = [
    `${h.service || 'aperto-daemon'} v${h.version || 'unknown'}`,
    target || null,
    h.enforcementEnabled ? 'enforcement ON' : 'enforcement OFF',
    h.commitmentLocked ? 'LOCKED' : 'unlocked',
    Number.isFinite(res.latencyMs) ? `${res.latencyMs}ms` : null,
  ].filter(Boolean);
  return `Healthy (${res.daemonUrl}): ${parts.join(' · ')}`;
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

function buildExportPolicy(settings) {
  const yt = settings?.youtube && typeof settings.youtube === 'object' ? settings.youtube : {};
  const ig = settings?.instagram && typeof settings.instagram === 'object' ? settings.instagram : {};
  const hideSuggested = Boolean(ig.hideSuggestedPosts ?? ig.hideSuggested);
  return {
    schema: 'aperto-extension-policy/v1',
    exportedAt: new Date().toISOString(),
    enabled: Boolean(settings?.enabled),
    youtube: {
      blockEntireSite: Boolean(yt.blockEntireSite),
      blockShorts: Boolean(yt.blockShorts),
      hideHomeFeed: Boolean(yt.hideHomeFeed),
      hideRecommendations: Boolean(yt.hideRecommendations),
      disableAutoplay: Boolean(yt.disableAutoplay),
      allowedChannels: normalizeList('channel', yt.allowedChannels),
      blockedChannels: normalizeList('channel', yt.blockedChannels),
      allowedKeywords: normalizeList('keyword', yt.allowedKeywords),
      blockedKeywords: normalizeList('keyword', yt.blockedKeywords),
    },
    instagram: {
      blockEntireSite: Boolean(ig.blockEntireSite),
      blockReels: Boolean(ig.blockReels),
      blockExplore: Boolean(ig.blockExplore),
      hideSuggested,
      hideSuggestedPosts: hideSuggested,
      allowedAccounts: normalizeList('handle', ig.allowedAccounts),
      blockedAccounts: normalizeList('handle', ig.blockedAccounts),
    },
    blockedDomains: normalizeList('domain', settings?.blockedDomains),
  };
}

function findLockWeakeningReason(current, candidate) {
  if (current.enabled && !candidate.enabled) return 'Cannot disable enforcement while Commitment Lock is active.';
  const boolChecks = [
    ['youtube', 'blockEntireSite', 'YouTube full-site block'],
    ['youtube', 'blockShorts', 'YouTube Shorts blocking'],
    ['youtube', 'hideHomeFeed', 'YouTube Home Feed hiding'],
    ['youtube', 'hideRecommendations', 'YouTube recommendations hiding'],
    ['youtube', 'disableAutoplay', 'YouTube autoplay disable'],
    ['instagram', 'blockEntireSite', 'Instagram full-site block'],
    ['instagram', 'blockReels', 'Instagram Reels blocking'],
    ['instagram', 'blockExplore', 'Instagram Explore blocking'],
    ['instagram', 'hideSuggestedPosts', 'Instagram suggested-posts hiding'],
  ];
  for (const [section, field, label] of boolChecks) {
    if (Boolean(current?.[section]?.[field]) && !Boolean(candidate?.[section]?.[field])) {
      return `Cannot weaken ${label} while Commitment Lock is active.`;
    }
  }
  for (const cfg of LIST_CONFIGS) {
    const curKeys = new Set(getList(current, cfg).map((v) => dedupeKey(cfg.type, v)));
    const nextKeys = new Set(getList(candidate, cfg).map((v) => dedupeKey(cfg.type, v)));
    if (cfg.kind === 'blocklist') {
      for (const k of curKeys) {
        if (!nextKeys.has(k)) {
          return `Cannot remove blocked items from ${cfg.field} while Commitment Lock is active.`;
        }
      }
    } else if (cfg.kind === 'allowlist') {
      for (const k of nextKeys) {
        if (!curKeys.has(k)) {
          return `Cannot add allowlisted items to ${cfg.field} while Commitment Lock is active.`;
        }
      }
    }
  }
  return '';
}

function parseAndNormalizeImportedPolicy(rawJson, currentSettings) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawJson ?? ''));
  } catch {
    return { policy: null, error: 'Invalid JSON file.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { policy: null, error: 'Policy JSON must be an object.' };
  }
  const hasAnySection =
    typeof parsed.enabled === 'boolean' ||
    (parsed.youtube && typeof parsed.youtube === 'object') ||
    (parsed.instagram && typeof parsed.instagram === 'object') ||
    Array.isArray(parsed.blockedDomains);
  if (!hasAnySection) {
    return { policy: null, error: 'JSON does not contain recognized Aperto policy fields.' };
  }

  const curYt = currentSettings?.youtube && typeof currentSettings.youtube === 'object' ? currentSettings.youtube : {};
  const curIg = currentSettings?.instagram && typeof currentSettings.instagram === 'object' ? currentSettings.instagram : {};
  const inYt = parsed.youtube && typeof parsed.youtube === 'object' ? parsed.youtube : {};
  const inIg = parsed.instagram && typeof parsed.instagram === 'object' ? parsed.instagram : {};

  if (Array.isArray(parsed.blockedDomains)) {
    for (const rawDomain of parsed.blockedDomains) {
      const check = normalizeEntry('domain', rawDomain);
      if (check.error) {
        return { policy: null, error: `Invalid blocked domain "${rawDomain}": ${check.error}` };
      }
    }
  }

  const hideSuggested = typeof inIg.hideSuggestedPosts === 'boolean'
    ? inIg.hideSuggestedPosts
    : (typeof inIg.hideSuggested === 'boolean'
      ? inIg.hideSuggested
      : Boolean(curIg.hideSuggestedPosts ?? curIg.hideSuggested));

  const candidate = {
    ...currentSettings,
    enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : Boolean(currentSettings?.enabled),
    youtube: {
      ...curYt,
      blockEntireSite: typeof inYt.blockEntireSite === 'boolean' ? inYt.blockEntireSite : Boolean(curYt.blockEntireSite),
      blockShorts: typeof inYt.blockShorts === 'boolean' ? inYt.blockShorts : Boolean(curYt.blockShorts),
      hideHomeFeed: typeof inYt.hideHomeFeed === 'boolean' ? inYt.hideHomeFeed : Boolean(curYt.hideHomeFeed),
      hideRecommendations: typeof inYt.hideRecommendations === 'boolean' ? inYt.hideRecommendations : Boolean(curYt.hideRecommendations),
      disableAutoplay: typeof inYt.disableAutoplay === 'boolean' ? inYt.disableAutoplay : Boolean(curYt.disableAutoplay),
      allowedChannels: Array.isArray(inYt.allowedChannels) ? normalizeList('channel', inYt.allowedChannels) : normalizeList('channel', curYt.allowedChannels),
      blockedChannels: Array.isArray(inYt.blockedChannels) ? normalizeList('channel', inYt.blockedChannels) : normalizeList('channel', curYt.blockedChannels),
      allowedKeywords: Array.isArray(inYt.allowedKeywords) ? normalizeList('keyword', inYt.allowedKeywords) : normalizeList('keyword', curYt.allowedKeywords),
      blockedKeywords: Array.isArray(inYt.blockedKeywords) ? normalizeList('keyword', inYt.blockedKeywords) : normalizeList('keyword', curYt.blockedKeywords),
    },
    instagram: {
      ...curIg,
      blockEntireSite: typeof inIg.blockEntireSite === 'boolean' ? inIg.blockEntireSite : Boolean(curIg.blockEntireSite),
      blockReels: typeof inIg.blockReels === 'boolean' ? inIg.blockReels : Boolean(curIg.blockReels),
      blockExplore: typeof inIg.blockExplore === 'boolean' ? inIg.blockExplore : Boolean(curIg.blockExplore),
      hideSuggested,
      hideSuggestedPosts: hideSuggested,
      allowedAccounts: Array.isArray(inIg.allowedAccounts) ? normalizeList('handle', inIg.allowedAccounts) : normalizeList('handle', curIg.allowedAccounts),
      blockedAccounts: Array.isArray(inIg.blockedAccounts) ? normalizeList('handle', inIg.blockedAccounts) : normalizeList('handle', curIg.blockedAccounts),
    },
    blockedDomains: Array.isArray(parsed.blockedDomains)
      ? normalizeList('domain', parsed.blockedDomains)
      : normalizeList('domain', currentSettings?.blockedDomains),
  };

  if (Boolean(currentSettings?.commitmentLocked)) {
    const reason = findLockWeakeningReason(currentSettings, candidate);
    if (reason) return { policy: null, error: reason };
  }
  return { policy: candidate, error: '' };
}

function setPolicyIoNotice(message = '', isError = true) {
  const el = headerIds.policyIoNotice;
  if (!el) return;
  if (!message) {
    el.textContent = '';
    el.style.display = 'none';
    return;
  }
  el.textContent = message;
  el.style.display = 'block';
  el.style.color = isError ? '#B91C1C' : '#0F766E';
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
  if (headerIds.daemonUrlInput && !headerIds.daemonUrlInput.value) {
    headerIds.daemonUrlInput.value = normalizeDaemonUrl(settings?.daemonUrl).url || DEFAULT_DAEMON_URL;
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

  headerIds.daemonUrlForm?.addEventListener?.('submit', async (ev) => {
    ev?.preventDefault?.();
    const { url, error } = normalizeDaemonUrl(headerIds.daemonUrlInput?.value ?? '');
    if (error || !url) {
      setDaemonHealthNotice(error || 'Invalid daemon endpoint URL.', true);
      return;
    }
    settings = { ...settings, daemonUrl: url };
    if (headerIds.daemonUrlInput) headerIds.daemonUrlInput.value = url;
    await chrome.storage.local.set({ apertoSettings: settings });
    setDaemonHealthNotice(`Saved daemon endpoint: ${url}`, false);
    if (chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: 'APERTO_SYNC_DAEMON' }, async (res) => {
        const fresh = await chrome.storage.local.get('apertoSettings');
        if (fresh?.apertoSettings) settings = fresh.apertoSettings;
        renderView(res?.ok === false);
      });
    }
  });

  headerIds.resetDaemonUrlBtn?.addEventListener?.('click', async () => {
    settings = { ...settings, daemonUrl: DEFAULT_DAEMON_URL };
    if (headerIds.daemonUrlInput) headerIds.daemonUrlInput.value = DEFAULT_DAEMON_URL;
    await chrome.storage.local.set({ apertoSettings: settings });
    setDaemonHealthNotice(`Reset daemon endpoint to ${DEFAULT_DAEMON_URL}.`, false);
  });

  headerIds.checkDaemonHealthBtn?.addEventListener?.('click', () => {
    const candidate = headerIds.daemonUrlInput?.value ?? settings.daemonUrl ?? DEFAULT_DAEMON_URL;
    const { url, error } = normalizeDaemonUrl(candidate);
    if (error || !url) {
      setDaemonHealthNotice(error || 'Invalid daemon endpoint URL.', true);
      return;
    }
    if (headerIds.checkDaemonHealthBtn) {
      headerIds.checkDaemonHealthBtn.textContent = 'Checking…';
      headerIds.checkDaemonHealthBtn.disabled = true;
    }
    chrome.runtime.sendMessage({ type: 'APERTO_CHECK_DAEMON_HEALTH', daemonUrl: url }, (res) => {
      setDaemonHealthNotice(formatHealthSummary(res), res?.ok !== true);
      if (headerIds.checkDaemonHealthBtn) {
        headerIds.checkDaemonHealthBtn.textContent = 'Test Health';
        headerIds.checkDaemonHealthBtn.disabled = false;
      }
    });
  });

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

  headerIds.exportPolicyBtn?.addEventListener?.('click', () => {
    const json = JSON.stringify(buildExportPolicy(settings), null, 2);
    if (typeof Blob !== 'undefined' && typeof URL?.createObjectURL === 'function' && document.createElement) {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'aperto-policy.json';
      a.click?.();
      URL.revokeObjectURL?.(url);
    }
    setPolicyIoNotice('Policy exported to aperto-policy.json.', false);
  });

  headerIds.importPolicyInput?.addEventListener?.('change', async (ev) => {
    const file = ev?.target?.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { policy, error } = parseAndNormalizeImportedPolicy(text, settings);
    if (ev?.target) ev.target.value = '';
    if (error || !policy) {
      setPolicyIoNotice(error || 'Unable to import policy JSON.', true);
      return;
    }
    settings = policy;
    await chrome.storage.local.set({ apertoSettings: settings });
    setPolicyIoNotice('Policy imported and applied.', false);
    renderView();
    pushPolicy(settings, null);
  });

  chrome.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === 'local' && changes?.apertoSettings?.newValue) {
      settings = changes.apertoSettings.newValue;
      renderView();
    }
  });
}

init();
