(() => {
  const OVERLAY_ID = 'aperto-instagram-overlay';

  function getSettings() {
    return new Promise((resolve) => {
      if (!globalThis.chrome?.storage?.local) {
        resolve({ enabled: true, instagram: { blockReels: true, blockExplore: true, hideSuggested: true } });
        return;
      }
      chrome.storage.local.get('apertoSettings', (data) => {
        resolve(data?.apertoSettings ?? { enabled: true, instagram: { blockReels: true, blockExplore: true, hideSuggested: true } });
      });
    });
  }

  function showBlock(heading, body) {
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

    const link = document.createElement('a');
    link.href = 'https://www.instagram.com/direct/inbox/';
    link.style.cssText = 'display:inline-block;background:#0D9488;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:10px 20px;border-radius:10px;';
    link.textContent = 'Open Direct Messages';

    card.append(eyebrow, title, desc, link);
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
      document.getElementById(OVERLAY_ID)?.remove();
      return;
    }
    const ig = settings.instagram ?? {};
    if (ig.blockReels && (location.pathname.startsWith('/reels') || location.pathname.startsWith('/reel/'))) {
      showBlock('Reels blocked', 'Instagram Reels are blocked to protect your focus. Messages and allowed profiles remain open.');
      return;
    }
    if (ig.blockExplore && location.pathname.startsWith('/explore')) {
      showBlock('Explore blocked', 'The Instagram Explore feed is hidden during active focus policies.');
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
