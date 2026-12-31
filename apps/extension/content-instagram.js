(() => {
  const OVERLAY_ID = 'aperto-instagram-overlay';
  const STYLE_ID = 'aperto-instagram-rules';
  const RESERVED_PATHS = new Set([
    'direct',
    'explore',
    'reels',
    'reel',
    'stories',
    'accounts',
    'p',
    'tv',
    'settings',
    'about',
    'developer',
    'legal',
    'directory',
    'topics',
    'locations',
    'audio',
    'ar',
    'shop',
    'challenge',
  ]);

  const FALLBACK_SETTINGS = {
    enabled: true,
    instagram: {
      blockEntireSite: false,
      blockReels: true,
      blockExplore: true,
      hideSuggested: true,
      allowedAccounts: [],
      blockedAccounts: [],
    },
  };

  function getSettings() {
    return new Promise((resolve) => {
      if (!globalThis.chrome?.storage?.local) {
        resolve(FALLBACK_SETTINGS);
        return;
      }
      chrome.storage.local.get('apertoSettings', (data) => {
        resolve(data?.apertoSettings ?? FALLBACK_SETTINGS);
      });
    });
  }

  function normalizeHandle(value) {
    return String(value ?? '').trim().replace(/^@+/, '').toLowerCase();
  }

  function applyCss(ig) {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }

    const rules = [];
    if (ig.blockReels) {
      rules.push(`
        a[href="/reels/"],
        a[href^="/reels/"],
        a[href^="/reel/"] { display: none !important; }
      `);
    }
    if (ig.blockExplore) {
      rules.push(`
        a[href="/explore/"],
        a[href^="/explore/"] { display: none !important; }
      `);
    }
    const hideSuggested = Boolean(ig.hideSuggested ?? ig.hideSuggestedPosts);
    if (hideSuggested) {
      rules.push(`
        [aria-label="Suggested for you"],
        [data-pagelet="SuggestedForYou"],
        a[href*="/explore/people/"] { display: none !important; }
      `);
    }
    style.textContent = rules.join('\n');
  }

  function evaluateProfilePage(ig) {
    const segments = String(location.pathname || '').split('/').filter(Boolean);
    if (segments.length === 0) return null;
    const first = normalizeHandle(segments[0]);
    if (!first || RESERVED_PATHS.has(first)) return null;

    if (Array.isArray(ig.blockedAccounts)) {
      const blocked = ig.blockedAccounts.find((a) => normalizeHandle(a) === first);
      if (blocked) {
        const display = `@${normalizeHandle(blocked)}`;
        return {
          heading: 'Account blocked',
          body: `Posts from ${display} are blocked by your active Aperto policy. Direct Messages remain accessible.`,
        };
      }
    }
    return null;
  }

  function showBlock(heading, body, { showDirectLink = true } = {}) {
    if (document.getElementById(OVERLAY_ID)) return;
    const div = document.createElement('div');
    div.id = OVERLAY_ID;
    div.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0F172A;color:#F8FAFC;display:flex;align-items:center;justify-content:center;font-family:Inter,-apple-system,sans-serif;padding:24px;';

    const card = document.createElement('div');
    card.style.cssText = 'max-width:440px;text-align:center;background:#1E293B;border:1px solid #334155;border-radius:18px;padding:36px 32px;';

    const eyebrow = document.createElement('div');
    eyebrow.style.cssText = 'color:#14B8A6;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin-bottom:12px;';
    eyebrow.textContent = 'Aperto Selective Filter';

    const title = document.createElement('h1');
    title.style.cssText = 'font-size:24px;font-weight:700;margin:0 0 10px;';
    title.textContent = heading;

    const desc = document.createElement('p');
    desc.style.cssText = 'color:#CBD5E1;font-size:14px;line-height:1.55;margin:0 0 24px;';
    desc.textContent = body;

    card.append(eyebrow, title, desc);
    if (showDirectLink) {
      const link = document.createElement('a');
      link.href = 'https://www.instagram.com/direct/inbox/';
      link.style.cssText = 'display:inline-block;background:#0D9488;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:10px 20px;border-radius:10px;';
      link.textContent = 'Open Direct Messages';
      card.appendChild(link);
    }
    div.appendChild(card);
    document.documentElement.appendChild(div);
    globalThis.chrome?.runtime?.sendMessage?.({
      type: 'APERTO_INCREMENT_BLOCKED',
      platform: 'instagram',
      domain: location.hostname,
    });
  }

  async function enforce() {
    const settings = await getSettings();
    if (!settings?.enabled) {
      document.getElementById(STYLE_ID)?.remove();
      document.getElementById(OVERLAY_ID)?.remove();
      return;
    }
    const ig = settings.instagram ?? {};
    applyCss(ig);

    if (ig.blockEntireSite) {
      showBlock(
        'Instagram paused',
        'Instagram is paused under your active Aperto policy. Return during your scheduled recreation allowance.',
        { showDirectLink: false }
      );
      return;
    }

    if (ig.blockReels && (location.pathname.startsWith('/reels') || location.pathname.startsWith('/reel/'))) {
      showBlock('Reels blocked', 'Instagram Reels are blocked to protect your focus. Messages and allowed profiles remain open.');
      return;
    }
    if (ig.blockExplore && location.pathname.startsWith('/explore')) {
      showBlock('Explore blocked', 'The Instagram Explore feed is hidden during active focus policies.');
      return;
    }
    const profileBlock = evaluateProfilePage(ig);
    if (profileBlock) {
      showBlock(profileBlock.heading, profileBlock.body);
      return;
    }
    document.getElementById(OVERLAY_ID)?.remove();
  }

  enforce();
  globalThis.chrome?.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === 'local' && changes.apertoSettings) enforce();
  });
  let lastHref = location.href;
  new MutationObserver(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      enforce();
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
