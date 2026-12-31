(() => {
  const OVERLAY_ID = 'aperto-site-overlay';
  const host = String(location.hostname || '').trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  const FALLBACK_SETTINGS = {
    enabled: true,
    blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'],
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

  function isDomainBlocked(currentHost, blockedDomains) {
    if (!currentHost || !Array.isArray(blockedDomains)) return false;
    return blockedDomains.some((raw) => {
      const rule = normalizeDomainRule(raw);
      return rule.length > 0 && (currentHost === rule || currentHost.endsWith(`.${rule}`));
    });
  }

  function renderBlock() {
    if (document.getElementById(OVERLAY_ID)) return;

    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0F172A;color:#F8FAFC;display:flex;align-items:center;justify-content:center;font-family:Inter,-apple-system,sans-serif;padding:24px;';

    const card = document.createElement('div');
    card.style.cssText = 'max-width:460px;text-align:center;background:#1E293B;border:1px solid #334155;border-radius:18px;padding:40px 32px;';

    const eyebrow = document.createElement('div');
    eyebrow.style.cssText = 'color:#F59E0B;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin-bottom:12px;';
    eyebrow.textContent = 'Aperto Focus Guard';

    const title = document.createElement('h1');
    title.style.cssText = 'font-size:26px;font-weight:700;margin:0 0 10px;';
    title.textContent = `${host} is paused`;

    const desc = document.createElement('p');
    desc.style.cssText = 'color:#CBD5E1;font-size:14px;line-height:1.6;margin:0;';
    desc.textContent = 'Open to what matters. Closed to the noise. Return to this site during your scheduled recreation allowance.';

    card.append(eyebrow, title, desc);
    overlay.appendChild(card);

    document.documentElement.appendChild(overlay);
    globalThis.chrome?.runtime?.sendMessage?.({
      type: 'APERTO_INCREMENT_BLOCKED',
      platform: 'website',
      domain: host,
    });
  }

  async function enforce() {
    const settings = await getSettings();
    if (!settings?.enabled || !isDomainBlocked(host, settings.blockedDomains)) {
      document.getElementById(OVERLAY_ID)?.remove();
      return;
    }
    renderBlock();
  }

  enforce();
  globalThis.chrome?.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === 'local' && changes.apertoSettings) enforce();
  });
})();
