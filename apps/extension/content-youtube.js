(() => {
  const STYLE_ID = 'aperto-youtube-rules';
  const BANNER_ID = 'aperto-focus-overlay';

  const FALLBACK_SETTINGS = {
    enabled: true,
    youtube: {
      blockEntireSite: false,
      blockShorts: true,
      hideHomeFeed: true,
      hideRecommendations: true,
      disableAutoplay: true,
      allowedChannels: [],
      blockedChannels: [],
      allowedKeywords: [],
      blockedKeywords: [],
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

  function applyCss(yt) {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }

    const rules = [];
    if (yt.blockShorts) {
      rules.push(`
        ytd-reel-shelf-renderer,
        ytd-rich-shelf-renderer[is-shorts],
        ytd-guide-entry-renderer a[title="Shorts"],
        ytd-mini-guide-entry-renderer[aria-label="Shorts"],
        a[href^="/shorts/"] { display: none !important; }
      `);
    }
    if (yt.hideHomeFeed) {
      rules.push(`
        ytd-browse[page-subtype="home"] ytd-rich-grid-renderer { display: none !important; }
        ytd-browse[page-subtype="home"] #primary::before {
          content: "Aperto • Home feed hidden to protect your focus. Use Search or Subscriptions for intentional learning.";
          display: block;
          max-width: 560px;
          margin: 96px auto;
          padding: 28px 32px;
          border: 1px solid #CBD5E1;
          border-radius: 16px;
          background: #F8FAFC;
          color: #0F172A;
          font-family: Inter, -apple-system, 'Segoe UI', sans-serif;
          font-size: 15px;
          line-height: 1.55;
          text-align: center;
        }
      `);
    }
    if (yt.hideRecommendations) {
      rules.push(`#secondary ytd-watch-next-secondary-results-renderer, #related { display: none !important; }`);
    }
    style.textContent = rules.join('\n');
  }

  function showOverlay(heading, message, { showSubscriptionsLink = true } = {}) {
    if (document.getElementById(BANNER_ID)) return;
    const overlay = document.createElement('div');
    overlay.id = BANNER_ID;
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0F172A;color:#F8FAFC;display:flex;align-items:center;justify-content:center;font-family:Inter,-apple-system,sans-serif;padding:24px;';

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
    desc.textContent = message;

    card.append(eyebrow, title, desc);
    if (showSubscriptionsLink) {
      const link = document.createElement('a');
      link.href = 'https://www.youtube.com/feed/subscriptions';
      link.style.cssText = 'display:inline-block;background:#0D9488;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:10px 20px;border-radius:10px;';
      link.textContent = 'Go to Subscriptions';
      card.appendChild(link);
    }
    overlay.appendChild(card);
    document.documentElement.appendChild(overlay);
    globalThis.chrome?.runtime?.sendMessage?.({
      type: 'APERTO_INCREMENT_BLOCKED',
      platform: 'youtube',
      domain: location.hostname,
    });
  }

  function normalizeChannel(value) {
    return String(value ?? '').trim().toLowerCase().replace(/^@/, '');
  }

  function extractChannelHandle(channelEl) {
    const rawHref = channelEl?.getAttribute?.('href') ?? channelEl?.href ?? '';
    const match = String(rawHref).match(/\/@([^/?#]+)/i);
    return match ? normalizeChannel(match[1]) : '';
  }

  function evaluateWatchPage(yt) {
    if (!location.pathname.startsWith('/watch')) return null;
    const titleEl = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1');
    const channelEl = document.querySelector('#channel-name a, ytd-channel-name a');
    const titleText = (titleEl?.textContent || '').trim().toLowerCase();
    const channelText = normalizeChannel(channelEl?.textContent);
    const channelHandle = extractChannelHandle(channelEl);
    const matchesChannel = (entry) => {
      const clean = normalizeChannel(entry);
      return clean.length > 0 && (clean === channelText || (channelHandle && clean === channelHandle));
    };

    if ((channelText || channelHandle) && Array.isArray(yt.blockedChannels)) {
      const blocked = yt.blockedChannels.find(matchesChannel);
      if (blocked) {
        return { heading: 'Channel blocked', message: `Videos from "${blocked}" are blocked by your active Aperto policy.` };
      }
    }
    if ((channelText || channelHandle) && Array.isArray(yt.allowedChannels)) {
      const allowed = yt.allowedChannels.some(matchesChannel);
      if (allowed) return null;
    }
    if (titleText && Array.isArray(yt.blockedKeywords)) {
      const kw = yt.blockedKeywords.find((k) => {
        const clean = String(k).trim().toLowerCase();
        return clean.length > 0 && titleText.includes(clean);
      });
      if (kw) {
        return { heading: 'Video filtered', message: `This video matched blocked keyword "${kw}". Educational content remains accessible.` };
      }
    }
    if (titleText && Array.isArray(yt.allowedKeywords)) {
      const allowedKw = yt.allowedKeywords.find((k) => {
        const clean = String(k).trim().toLowerCase();
        return clean.length > 0 && titleText.includes(clean);
      });
      if (allowedKw) return null;
    }
    return null;
  }

  async function enforce() {
    const settings = await getSettings();
    if (!settings?.enabled) {
      document.getElementById(STYLE_ID)?.remove();
      document.getElementById(BANNER_ID)?.remove();
      return;
    }
    const yt = settings.youtube ?? {};
    applyCss(yt);

    if (yt.blockEntireSite) {
      showOverlay(
        'YouTube paused',
        'YouTube is paused under your active Aperto policy. Return during your scheduled recreation allowance.',
        { showSubscriptionsLink: false }
      );
      return;
    }

    if (yt.blockShorts && location.pathname.startsWith('/shorts/')) {
      showOverlay('Shorts blocked', 'YouTube Shorts are blocked while full educational videos remain accessible.');
      return;
    }

    const watchBlock = evaluateWatchPage(yt);
    if (watchBlock) {
      showOverlay(watchBlock.heading, watchBlock.message);
      return;
    }

    document.getElementById(BANNER_ID)?.remove();

    if (yt.disableAutoplay) {
      const toggle = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
      if (toggle instanceof HTMLElement) toggle.click();
    }
  }

  enforce();
  globalThis.addEventListener?.('yt-navigate-finish', () => setTimeout(enforce, 150));
  globalThis.chrome?.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === 'local' && changes.apertoSettings) enforce();
  });
  let lastHref = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      enforce();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
