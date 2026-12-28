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

  getSettings().then((settings) => {
    if (!settings?.enabled) return;
    const blocked = (settings.blockedDomains ?? []).some((d) => host === d || host.endsWith(`.${d}`));
    if (!blocked) return;

    document.documentElement.innerHTML = `
      <body style="margin:0;min-height:100vh;background:#0F172A;color:#F8FAFC;display:flex;align-items:center;justify-content:center;font-family:Inter,-apple-system,sans-serif;padding:24px;">
        <div style="max-width:460px;text-align:center;background:#1E293B;border:1px solid #334155;border-radius:18px;padding:40px 32px;">
          <div style="color:#F59E0B;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin-bottom:12px;">Aperto Focus Guard</div>
          <h1 style="font-size:26px;font-weight:700;margin:0 0 10px;">${host} is paused</h1>
          <p style="color:#CBD5E1;font-size:14px;line-height:1.6;margin:0;">Open to what matters. Closed to the noise. Return to this site during your scheduled recreation allowance.</p>
        </div>
      </body>
    `;
    globalThis.chrome?.runtime?.sendMessage?.({ type: 'APERTO_INCREMENT_BLOCKED' });
  });
})();
