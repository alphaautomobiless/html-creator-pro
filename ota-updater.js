/* ==========================================================================
   HTML Creator Pro — 1-Click GitHub OTA Updater (Inside ⚙️ Settings)
   • Calls notifyAppReady() on boot to prevent automatic rollback
   • Embeds native dark App Version + Check for Update card inside Settings
   • Shows a green badge dot on the ⚙️ Settings icon when an update is ready
   • Primary GitHub Pages + jsDelivr CDN mirror fallback + SHA-256 checksum
   ========================================================================== */

(function () {
  'use strict';

  const APP_NAME = 'HTML Creator Pro';
  const PAGES_BASE = 'https://alphaautomobiless.github.io/html-creator-pro';
  const CDN_BASE = 'https://cdn.jsdelivr.net/gh/alphaautomobiless/html-creator-pro@gh-pages';
  const FALLBACK_VER = '1.0.0';

  function getPlugins() {
    return (window.Capacitor && window.Capacitor.Plugins) || {};
  }

  function getUpdater() {
    const p = getPlugins();
    return p.CapacitorUpdater || null;
  }

  function isNewer(remoteVer, localVer) {
    const a = String(remoteVer || '0').replace(/^v/i, '').split('.').map(Number);
    const b = String(localVer || '0').replace(/^v/i, '').split('.').map(Number);
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) {
      const av = a[i] || 0;
      const bv = b[i] || 0;
      if (av > bv) return true;
      if (av < bv) return false;
    }
    return false;
  }

  let installedVer = FALLBACK_VER;
  let updateAvailableVer = '';
  let isChecking = false;

  async function detectInstalledVersion() {
    const Updater = getUpdater();
    if (Updater && typeof Updater.current === 'function') {
      try {
        const cur = await Updater.current();
        if (cur && cur.bundle && cur.bundle.id && cur.bundle.id !== 'builtin' && cur.bundle.version) {
          installedVer = String(cur.bundle.version).replace(/^v/i, '');
          refreshUI();
          return installedVer;
        }
      } catch (_) {}
    }
    try {
      const res = await fetch('app-version.json?t=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.version) installedVer = String(data.version).replace(/^v/i, '');
      }
    } catch (_) {}
    refreshUI();
    return installedVer;
  }

  async function fetchRemoteManifest() {
    const urls = [
      `${PAGES_BASE}/ota/version.json?cb=${Date.now()}`,
      `${CDN_BASE}/ota/version.json?cb=${Date.now()}`
    ];
    let lastErr = null;
    for (const u of urls) {
      try {
        const res = await fetch(u, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json && json.version && json.url) return json;
        }
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Could not reach update server');
  }

  function showToast(msg, type) {
    let el = document.getElementById('hcp-ota-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hcp-ota-toast';
      document.body.appendChild(el);
    }
    el.className = 'hcp-ota-toast ' + (type || 'info');
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 3800);
  }

  function setStatusText(msg) {
    const el = document.getElementById('hcp-ota-status');
    if (el) el.textContent = msg;
  }

  function refreshUI() {
    const vEl = document.getElementById('hcp-ota-ver');
    if (vEl) vEl.textContent = 'Installed: v' + installedVer;

    const gearDot = document.getElementById('hcp-ota-gear-dot');
    if (gearDot) gearDot.style.display = updateAvailableVer ? 'block' : 'none';

    const badge = document.getElementById('hcp-ota-badge');
    if (badge) {
      if (updateAvailableVer) {
        badge.textContent = 'v' + updateAvailableVer + ' Ready';
        badge.className = 'hcp-ota-badge ready';
      } else {
        badge.textContent = 'Up to Date';
        badge.className = 'hcp-ota-badge';
      }
    }
  }

  async function checkForUpdate(isManual) {
    if (isChecking) return;
    isChecking = true;
    const btn = document.getElementById('hcp-ota-check-btn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Checking...';
    }

    try {
      await detectInstalledVersion();
      if (isManual) setStatusText('Checking GitHub for latest version...');

      const remote = await fetchRemoteManifest();
      const remoteVer = String(remote.version).replace(/^v/i, '');

      if (!isNewer(remoteVer, installedVer)) {
        updateAvailableVer = '';
        refreshUI();
        setStatusText(`Already up to date (v${installedVer})`);
        if (isManual) showToast(`✅ Already up to date (v${installedVer})`, 'success');
        return;
      }

      updateAvailableVer = remoteVer;
      refreshUI();

      const Updater = getUpdater();
      if (!Updater || typeof Updater.download !== 'function') {
        setStatusText(`New web version v${remoteVer} available`);
        if (isManual) {
          showToast(`🔄 Reloading v${remoteVer}...`, 'info');
          setTimeout(() => window.location.reload(true), 700);
        }
        return;
      }

      if (!isManual) {
        setStatusText(`v${remoteVer} ready — tap Check for Update to install`);
        return;
      }

      setStatusText(`⬇️ Downloading v${remoteVer}...`);
      showToast(`⬇️ Downloading v${remoteVer}...`, 'info');

      const primaryUrl = String(remote.url).split('?')[0];
      const mirrorUrl = String(remote.rawUrl || '').trim() ||
        `${CDN_BASE}/ota/bundle-${remoteVer}.zip`;

      const dlOpts = (u) => {
        const o = { url: u, version: remoteVer };
        if (remote.checksum) o.checksum = String(remote.checksum).trim();
        return o;
      };

      let bundle = null;
      try {
        bundle = await Updater.download(dlOpts(primaryUrl));
      } catch (_) {
        setStatusText(`🔄 Retrying v${remoteVer} via fast CDN mirror...`);
        await new Promise((r) => setTimeout(r, 1000));
        bundle = await Updater.download(dlOpts(mirrorUrl));
      }

      if (!bundle || !bundle.id) throw new Error('Downloaded bundle is invalid');

      setStatusText(`🔄 Installing v${remoteVer}...`);
      showToast(`✅ Installed v${remoteVer}! Reloading...`, 'success');
      await Updater.set({ id: bundle.id });
    } catch (err) {
      const msg = (err && err.message) ? err.message : String(err || 'Update failed');
      setStatusText('❌ ' + msg);
      if (isManual) showToast('❌ Update error: ' + msg, 'error');
    } finally {
      isChecking = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🔄 Check for Update';
      }
    }
  }

  function injectUI() {
    // Clean up any legacy floating button/modal if present
    const oldFab = document.getElementById('hcp-ota-fab');
    if (oldFab) oldFab.remove();
    const oldBackdrop = document.getElementById('hcp-ota-backdrop');
    if (oldBackdrop) oldBackdrop.remove();

    if (!document.getElementById('hcp-ota-styles')) {
      const style = document.createElement('style');
      style.id = 'hcp-ota-styles';
      style.textContent = `
        #btn-open-settings { position: relative; }
        #hcp-ota-gear-dot {
          display: none; position: absolute; top: 5px; right: 5px;
          width: 9px; height: 9px; border-radius: 999px;
          background: #22c55e; border: 2px solid #1b1b22;
          pointer-events: none;
        }
        .hcp-ota-settings-card {
          background: #14141d;
          border: 1px solid #3b3b4a;
          border-radius: 14px;
          padding: 13px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          margin-top: 4px;
        }
        .hcp-ota-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .hcp-ota-title-line {
          display: flex;
          align-items: center;
          gap: 7px;
          flex-wrap: wrap;
        }
        .hcp-ota-title { font-size: 14.5px; font-weight: 800; color: #f2f2f7; }
        .hcp-ota-sub { font-size: 12.5px; color: #a1a1b5; margin-top: 3px; font-weight: 600; }
        .hcp-ota-badge {
          font-size: 10.5px; font-weight: 700; padding: 2px 8px;
          border-radius: 999px; background: #24242e;
          border: 1px solid #3b3b4a; color: #a1a1b5;
        }
        .hcp-ota-badge.ready {
          background: rgba(34, 197, 94, 0.16);
          border-color: rgba(34, 197, 94, 0.45);
          color: #86efac;
        }
        .hcp-ota-btn {
          border: none; background: #2563eb; color: #ffffff;
          border-radius: 10px; padding: 10px 13px; font-size: 12.5px; font-weight: 800;
          cursor: pointer; white-space: nowrap; flex-shrink: 0;
        }
        .hcp-ota-btn:active { transform: scale(0.97); }
        .hcp-ota-btn:disabled { opacity: .65; }
        .hcp-ota-status {
          padding: 8px 10px; border-radius: 9px;
          background: #1b1b22; border: 1px solid #2b2b36;
          color: #a1a1b5; font-size: 12px; font-weight: 600;
        }
        .hcp-ota-toast {
          position: fixed; top: 18px; left: 50%; transform: translateX(-50%);
          z-index: 99999; max-width: 90vw; padding: 10px 16px; border-radius: 12px;
          font-family: system-ui, sans-serif; font-size: 13px; font-weight: 700;
          color: #fff; background: #0f172a; border: 1px solid #3b3b4a;
          box-shadow: 0 10px 25px rgba(0,0,0,.45);
          transition: opacity .25s ease; pointer-events: none; opacity: 0; text-align: center;
        }
        .hcp-ota-toast.success { background: #065f46; border-color: #22c55e; }
        .hcp-ota-toast.error { background: #991b1b; border-color: #ef4444; }
      `;
      document.head.appendChild(style);
    }

    // Add subtle green update indicator dot to the top-right ⚙️ Settings button
    const settingsBtn = document.getElementById('btn-open-settings');
    if (settingsBtn && !document.getElementById('hcp-ota-gear-dot')) {
      const dot = document.createElement('span');
      dot.id = 'hcp-ota-gear-dot';
      settingsBtn.appendChild(dot);
      settingsBtn.addEventListener('click', () => {
        detectInstalledVersion();
      });
    }

    // Embed the App Version + Check for Update card inside ⚙️ Settings modal
    if (!document.getElementById('hcp-ota-settings-card')) {
      const settingsBody =
        document.querySelector('#modal-settings .settings-body') ||
        document.querySelector('#modal-settings .modal-body');

      if (settingsBody) {
        const divider = document.createElement('div');
        divider.className = 'dropdown-divider';
        settingsBody.appendChild(divider);

        const card = document.createElement('div');
        card.id = 'hcp-ota-settings-card';
        card.className = 'hcp-ota-settings-card';
        card.innerHTML = `
          <div class="hcp-ota-row">
            <div style="min-width:0;">
              <div class="hcp-ota-title-line">
                <span class="hcp-ota-title">📱 App Version</span>
                <span id="hcp-ota-badge" class="hcp-ota-badge">Up to Date</span>
              </div>
              <div id="hcp-ota-ver" class="hcp-ota-sub">Installed: v${installedVer}</div>
            </div>
            <button id="hcp-ota-check-btn" type="button" class="hcp-ota-btn">🔄 Check for Update</button>
          </div>
          <div id="hcp-ota-status" class="hcp-ota-status">${APP_NAME} — Pull latest GitHub edits in 1 tap.</div>
        `;
        settingsBody.appendChild(card);

        document.getElementById('hcp-ota-check-btn').addEventListener('click', () => checkForUpdate(true));
      }
    }
  }

  function openInSettings() {
    const modal = document.getElementById('modal-settings');
    if (modal) modal.classList.remove('hidden');
    refreshUI();
    setTimeout(() => {
      const card = document.getElementById('hcp-ota-settings-card');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 80);
  }

  async function boot() {
    const Updater = getUpdater();
    if (Updater && typeof Updater.notifyAppReady === 'function') {
      try { await Updater.notifyAppReady(); } catch (_) {}
    }

    injectUI();
    await detectInstalledVersion();

    const CapApp = getPlugins().App;
    if (CapApp && typeof CapApp.addListener === 'function') {
      CapApp.addListener('backButton', ({ canGoBack }) => {
        const settingsModal = document.getElementById('modal-settings');
        if (settingsModal && !settingsModal.classList.contains('hidden')) {
          settingsModal.classList.add('hidden');
          return;
        }
        if (canGoBack) window.history.back();
        else if (typeof CapApp.minimizeApp === 'function') CapApp.minimizeApp();
      });
    }

    // Quietly check in background 3 seconds after launch (lights green dot on ⚙️ if update exists)
    setTimeout(() => checkForUpdate(false), 3000);
  }

  window.HtmlProUpdater = { check: () => checkForUpdate(true), open: openInSettings };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
