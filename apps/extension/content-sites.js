(() => {
  const host = location.hostname.replace(/^www\./, '').toLowerCase();

  function getSettings() {
    return new Promise((resolve) => {
      if (!globalThis.chrome?.storage?.local) {
        resolve({ enabled: true, blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'] });
        return;
      }
      chrome.storage.local.get('apertoSettings', (data) => {
        resolve(data?.apertoSettings ?? { enabled: true, blockedDomains: ['tiktok.com', 'twitch.tv', 'netflix.com', 'facebook.com'] });
      });
    });
  }

  function renderBlock() {
    const body = document.createElement('body');
    body.style.cssText = 'margin:0;min-height:100vh;background:#0F172A;color:#F8FAFC;display:flex;align-items:center;justify-content:center;font-family:Inter,-apple-system,sans-serif;padding:24px;';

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
    body.appendChild(card);

    document.documentElement.replaceChildren(body);
    globalThis.chrome?.runtime?.sendMessage?.({
      type: 'APERTO_INCREMENT_BLOCKED',
      platform: 'website',
      domain: host,
    });
  }

  getSettings().then((settings) => {
    if (!settings?.enabled) return;
    const blocked = (settings.blockedDomains ?? []).some((d) => host === d || host.endsWith(`.${d}`));
    if (!blocked) return;
    renderBlock();
  });
})();
