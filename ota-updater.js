/* ==========================================================================
   HTML Creator Pro — 1-Click GitHub OTA Updater (Capacitor 8 + Capgo)
   • Calls notifyAppReady() on boot to prevent automatic rollback
   • Shows exact installed version + 1-click "Check for Update" card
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
    const dot = document.getElementById('hcp-ota-dot');
    if (dot) dot.style.display = updateAvailableVer ? 'block' : 'none';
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
    if (document.getElementById('hcp-ota-styles')) return;
    const style = document.createElement('style');
    style.id = 'hcp-ota-styles';
    style.textContent = `
      #hcp-ota-fab {
        position: fixed; left: 12px; bottom: 56px; z-index: 99990;
        width: 40px; height: 40px; border-radius: 999px;
        border: 1.5px solid rgba(167,139,250,.55);
        background: rgba(15,23,42,.92); color: #e2e8f0;
        font-size: 16px; display: flex; align-items: center; justify-content: center;
        box-shadow: 0 6px 18px rgba(0,0,0,.38); cursor: pointer;
      }
      #hcp-ota-dot {
        display: none; position: absolute; top: 2px; right: 2px;
        width: 10px; height: 10px; border-radius: 999px;
        background: #10b981; border: 2px solid #0f172a;
      }
      #hcp-ota-backdrop {
        position: fixed; inset: 0; z-index: 99995;
        background: rgba(2,6,23,.72); display: none;
        align-items: center; justify-content: center; padding: 16px;
      }
      #hcp-ota-backdrop.open { display: flex; }
      .hcp-ota-card {
        width: 100%; max-width: 390px; background: #ffffff; color: #0f172a;
        border-radius: 18px; padding: 16px; font-family: system-ui, -apple-system, sans-serif;
        box-shadow: 0 20px 45px rgba(0,0,0,.45);
      }
      .hcp-ota-row {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
      }
      .hcp-ota-title { font-size: 16px; font-weight: 800; color: #0f172a; }
      .hcp-ota-sub { font-size: 13px; color: #64748b; margin-top: 3px; font-weight: 600; }
      .hcp-ota-btn {
        border: none; background: #2563eb; color: #ffffff;
        border-radius: 10px; padding: 10px 14px; font-size: 13px; font-weight: 800;
        cursor: pointer; white-space: nowrap;
      }
      .hcp-ota-btn:disabled { opacity: .65; }
      .hcp-ota-status {
        margin-top: 12px; padding: 9px 11px; border-radius: 10px;
        background: #f1f5f9; color: #334155; font-size: 12px; font-weight: 600;
      }
      .hcp-ota-close {
        margin-top: 10px; width: 100%; border: 1.5px solid #cbd5e1;
        background: #fff; color: #334155; border-radius: 10px;
        padding: 9px; font-size: 13px; font-weight: 700; cursor: pointer;
      }
      .hcp-ota-toast {
        position: fixed; top: 18px; left: 50%; transform: translateX(-50%);
        z-index: 99999; max-width: 90vw; padding: 10px 16px; border-radius: 12px;
        font-family: system-ui, sans-serif; font-size: 13px; font-weight: 700;
        color: #fff; background: #0f172a; box-shadow: 0 10px 25px rgba(0,0,0,.35);
        transition: opacity .25s ease; pointer-events: none; opacity: 0; text-align: center;
      }
      .hcp-ota-toast.success { background: #065f46; }
      .hcp-ota-toast.error { background: #991b1b; }
    `;
    document.head.appendChild(style);

    const fab = document.createElement('button');
    fab.id = 'hcp-ota-fab';
    fab.type = 'button';
    fab.title = 'App Version & Updates';
    fab.innerHTML = '🔄<span id="hcp-ota-dot"></span>';
    fab.onclick = openModal;
    document.body.appendChild(fab);

    const backdrop = document.createElement('div');
    backdrop.id = 'hcp-ota-backdrop';
    backdrop.innerHTML = `
      <div class="hcp-ota-card">
        <div class="hcp-ota-row">
          <div>
            <div class="hcp-ota-title">📱 App Version</div>
            <div id="hcp-ota-ver" class="hcp-ota-sub">Installed: v${installedVer}</div>
          </div>
          <button id="hcp-ota-check-btn" type="button" class="hcp-ota-btn">🔄 Check for Update</button>
        </div>
        <div id="hcp-ota-status" class="hcp-ota-status">${APP_NAME} — Tap to pull latest GitHub edits.</div>
        <button id="hcp-ota-close-btn" type="button" class="hcp-ota-close">Close</button>
      </div>
    `;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.body.appendChild(backdrop);

    document.getElementById('hcp-ota-check-btn').onclick = () => checkForUpdate(true);
    document.getElementById('hcp-ota-close-btn').onclick = closeModal;
  }

  function openModal() {
    const el = document.getElementById('hcp-ota-backdrop');
    if (el) el.classList.add('open');
    refreshUI();
  }

  function closeModal() {
    const el = document.getElementById('hcp-ota-backdrop');
    if (el) el.classList.remove('open');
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
        const bd = document.getElementById('hcp-ota-backdrop');
        if (bd && bd.classList.contains('open')) {
          closeModal();
          return;
        }
        if (canGoBack) window.history.back();
        else if (typeof CapApp.minimizeApp === 'function') CapApp.minimizeApp();
      });
    }

    // Quietly check in background 3 seconds after launch (lights green dot if update exists)
    setTimeout(() => checkForUpdate(false), 3000);
  }

  window.HtmlProUpdater = { check: () => checkForUpdate(true), open: openModal, close: closeModal };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
