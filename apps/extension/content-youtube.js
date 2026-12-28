(() => {
  const STYLE_ID = 'aperto-youtube-rules';
  const BANNER_ID = 'aperto-focus-overlay';

  function getSettings() {
    return new Promise((resolve) => {
      if (!globalThis.chrome?.storage?.local) {
        resolve({ enabled: true, youtube: { blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true } });
        return;
      }
      chrome.storage.local.get('apertoSettings', (data) => {
        resolve(data?.apertoSettings ?? { enabled: true, youtube: { blockShorts: true, hideHomeFeed: true, hideRecommendations: true, disableAutoplay: true } });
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

  function showShortsBlock(message) {
    if (document.getElementById(BANNER_ID)) return;
    const overlay = document.createElement('div');
    overlay.id = BANNER_ID;
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0F172A;color:#F8FAFC;display:flex;align-items:center;justify-content:center;font-family:Inter,-apple-system,sans-serif;padding:24px;';
    overlay.innerHTML = `
      <div style="max-width:440px;text-align:center;background:#1E293B;border:1px solid #334155;border-radius:18px;padding:36px 32px;">
        <div style="color:#14B8A6;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin-bottom:12px;">Aperto Selective Filter</div>
        <h1 style="font-size:24px;font-weight:700;margin:0 0 10px;">Shorts blocked</h1>
        <p style="color:#CBD5E1;font-size:14px;line-height:1.55;margin:0 0 24px;">${message}</p>
        <a href="https://www.youtube.com/feed/subscriptions" style="display:inline-block;background:#0D9488;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:10px 20px;border-radius:10px;">Go to Subscriptions</a>
      </div>
    `;
    document.documentElement.appendChild(overlay);
    globalThis.chrome?.runtime?.sendMessage?.({ type: 'APERTO_INCREMENT_BLOCKED' });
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

    if (yt.blockShorts && location.pathname.startsWith('/shorts/')) {
      showShortsBlock('YouTube Shorts are blocked while full educational videos remain accessible.');
    } else {
      document.getElementById(BANNER_ID)?.remove();
    }

    if (yt.disableAutoplay) {
      const toggle = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
      if (toggle instanceof HTMLElement) toggle.click();
    }
  }

  enforce();
  let lastHref = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      enforce();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
