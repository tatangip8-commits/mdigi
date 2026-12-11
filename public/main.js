/* ==========================================================================
   mdigi.my.id — main.js
   Controller Utama Aplikasi Multi-App & Multi-Tenant SaaS:
   - Sticky Simulation Top Bar (Pengalih Mode, Pemilih Tenant & Peran, Reset Data)
   - Bagian A: Landing Page Penawaran mdigi.my.id (Hero, 16 Katalog App, Fitur,
     Harga Dinamis per Aplikasi + Toggle Bulanan/Tahunan, Modal Order WA, FAQ)
   - Bagian B: Panel Super Admin Owner (KPI MRR, Manajemen Tenant 1-Klik,
     Modal Tambah Tenant Baru)
   - Workspace Tenant Multi-App (Sidebar, Banner Masa Tenggang <= 5 Hari,
     Layar Kunci Paywall Penuh + QRIS Dinamis Owner mdigi.my.id)
   ========================================================================== */

(function (global) {
  'use strict';

  const STATE = {
    mode: 'landing', // 'landing' | 'platform-login' | 'superadmin' | 'tenant-login' | 'tenant'
    tenantId: 'tenant-sdit-alhikmah',
    requestedSubdomain: '',
    role: 'bendahara',
    activeTab: 'dashboard',
    pricingApp: 'sekolah',
    pricingAnnual: false,
    pricingMode: 'monthly', // 'monthly' | 'annual' | 'buyout'
    openFaqIndex: -1,
    landingCategory: 'all', // 'all' | 'kesehatan' | 'retail' | 'pendidikan'
    landingSearch: '',
    landingBannerIndex: 0,
    superAdminTab: 'overview', // 'overview' | 'tenants' | 'affiliate' | 'catalog' | 'platform' | 'roles' | 'system'
    platformRole: 'owner', // 'owner' | 'admin_ops' | 'finance'
    saRoleScope: 'platform', // 'platform' | 'sekolah' | 'percetakan' | 'toko' | 'laundry' | 'apotek' | 'klinik' | 'bengkel'
    superAdminFilter: 'all',
    superAdminSearch: '',
    inboxSearch: '',
    superAdminMobileNavOpen: false,
    affiliateFilter: 'all', // 'all' | 'active' | 'inactive'
    affiliateSearch: '',
    commissionFilter: 'all', // 'all' | 'pending' | 'paid'
    commissionSourceFilter: 'all', // 'all' | 'subscription' | 'whitelabel'
    activeRefCode: '',
    mobileNavOpen: false,
    landingMobileMenuOpen: false,
  };

  function computeRenewalUniqueCode(tenant) {
    const seed =
      String((tenant && (tenant.id || tenant.subdomain)) || 'tenant') +
      '|' +
      new Date().toISOString().slice(0, 7);
    let h = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 101 + (Math.abs(h >>> 0) % 899);
  }

  function generateFallbackUniqueCode() {
    return 101 + Math.floor(Math.random() * 899);
  }

  let landingBannerTimer = null;
  function clearLandingBannerTimer() {
    if (landingBannerTimer) {
      clearInterval(landingBannerTimer);
      landingBannerTimer = null;
    }
  }

  // In-memory authenticated session state (never stored in localStorage / sessionStorage)
  const SESSION = {
    platformUser: null, // { id, username, name, role }
    tenantUsers: {}, // { [tenantId]: { id, username, name, role, isDemo?: boolean } }
  };

  function getAppBasePath() {
    try {
      const raw = global && typeof global.__MDIGI_APP_BASE__ === 'string' ? global.__MDIGI_APP_BASE__ : '';
      return raw.replace(/\/+$/, '');
    } catch (e) {
      return '';
    }
  }

  function isProductionMode() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('sim') === '1') return false;
      if (params.get('prod') === '1') return true;
      const host = String(window.location.hostname || '').toLowerCase();
      if (
        !host ||
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.endsWith('.run.app')
      ) {
        return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function stripBasePath(pathname) {
    const base = getAppBasePath();
    let p = String(pathname || '/');
    if (base && p.toLowerCase().startsWith(base.toLowerCase())) {
      p = p.slice(base.length) || '/';
    }
    return p;
  }

  function getRealHostSubdomain() {
    try {
      const host = String(window.location.hostname || '').toLowerCase();
      const rootDomain = String((global && global.__MDIGI_ROOT_DOMAIN__) || 'mdigi.my.id').toLowerCase();
      const suffix = '.' + rootDomain;
      if (host.endsWith(suffix)) {
        const prefix = host.slice(0, -suffix.length);
        if (prefix && prefix !== 'www') {
          return AuthUtil.validateSubdomainSlug(prefix);
        }
      }
    } catch (e) {}
    return '';
  }

  function detectSubdomainFromLocation() {
    const hostSub = getRealHostSubdomain();
    if (hostSub) return hostSub;
    try {
      const params = new URLSearchParams(window.location.search);
      const qSub = AuthUtil.validateSubdomainSlug(params.get('subdomain') || params.get('sub') || '');
      if (qSub) return qSub;
      const path = stripBasePath(window.location.pathname).replace(/\/+$/, '');
      const m = path.match(/^\/(?:s|subdomain|tenant)\/([a-z0-9-]+)(?:\/login)?$/i);
      if (m && m[1]) {
        return AuthUtil.validateSubdomainSlug(m[1]);
      }
    } catch (e) {}
    return '';
  }

  function isTenantLoginPath() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('login') === '1' || params.get('page') === 'login') return true;
      const path = stripBasePath(window.location.pathname).replace(/\/+$/, '').toLowerCase();
      return path === '/login' || path.endsWith('/login');
    } catch (e) {
      return false;
    }
  }

  function isTenantPublicPageEnabled(tenant) {
    if (!tenant) return false;
    return !(tenant.settings && tenant.settings.public_page_enabled === false);
  }

  function isAdminPath(pathname) {
    const p = stripBasePath(pathname).replace(/\/+$/, '').toLowerCase();
    return p === '/admin' || p.startsWith('/admin/');
  }

  /* ========================================================================
     STANDALONE WHITE-LABEL RUNTIME & LICENSE VERIFICATION BRIDGE
     ======================================================================== */
  const STANDALONE_ACTIVE_KEY_PREFIX = 'mdigi_standalone_active_key_v1_';
  const STANDALONE_RUNTIME_CACHE = {
    licenseId: '',
    key: '',
    host: '',
    valid: false,
    result: null,
  };

  function getStandaloneConfig() {
    if (global.__MDIGI_STANDALONE__ && global.__MDIGI_STANDALONE__.mode === 'standalone') {
      return global.__MDIGI_STANDALONE__;
    }
    if (global.__MDIGI_STANDALONE_PREVIEW__ && global.__MDIGI_STANDALONE_PREVIEW__.mode === 'standalone') {
      return global.__MDIGI_STANDALONE_PREVIEW__;
    }
    return null;
  }

  function isStandaloneMode() {
    return Boolean(getStandaloneConfig());
  }

  function getStandaloneDisplayHost(cfg) {
    if (!cfg) return '';
    return cfg.simulatedHost || (global.location && global.location.hostname) || cfg.domain || 'localhost';
  }

  function getSavedStandaloneKeyCompat(licenseId) {
    if (global.AppWhiteLabel && typeof global.AppWhiteLabel.getSavedStandaloneKey === 'function') {
      return global.AppWhiteLabel.getSavedStandaloneKey(licenseId);
    }
    try {
      return (global.localStorage && global.localStorage.getItem(STANDALONE_ACTIVE_KEY_PREFIX + licenseId)) || '';
    } catch (e) {
      return '';
    }
  }

  function saveStandaloneKeyCompat(licenseId, keyStr) {
    STANDALONE_RUNTIME_CACHE.licenseId = '';
    STANDALONE_RUNTIME_CACHE.key = '';
    STANDALONE_RUNTIME_CACHE.valid = false;
    STANDALONE_RUNTIME_CACHE.result = null;
    if (global.AppWhiteLabel && typeof global.AppWhiteLabel.saveStandaloneKey === 'function') {
      global.AppWhiteLabel.saveStandaloneKey(licenseId, keyStr);
      return;
    }
    try {
      if (global.localStorage) {
        if (keyStr) global.localStorage.setItem(STANDALONE_ACTIVE_KEY_PREFIX + licenseId, String(keyStr).trim());
        else global.localStorage.removeItem(STANDALONE_ACTIVE_KEY_PREFIX + licenseId);
      }
    } catch (e) {}
  }

  async function verifyStandaloneKeyCompat(keyStr, cfg) {
    const verifyHost = getStandaloneDisplayHost(cfg);
    if (global.AppWhiteLabel && typeof global.AppWhiteLabel.verifyLicenseKey === 'function') {
      return global.AppWhiteLabel.verifyLicenseKey(keyStr, {
        publicKeyJwk: cfg.publicJwk,
        currentHost: verifyHost,
        expectedAppType: cfg.app_type,
        expectedLicenseId: cfg.license_id,
        expectedSerialKey: cfg.serial_key || '',
        standaloneConfig: cfg,
        revokedIds: cfg.revokedIds || [],
        minRevision: cfg.minRevision || 0,
      });
    }
    if (global.StandaloneLicenseVerifier && typeof global.StandaloneLicenseVerifier.verifyKey === 'function') {
      return global.StandaloneLicenseVerifier.verifyKey(keyStr, Object.assign({}, cfg, { currentHost: verifyHost }));
    }
    return { valid: false, code: 'NO_VERIFIER', message: 'Modul verifikasi kriptografi tidak ditemukan.' };
  }

  function ensureStandaloneSeedTenant(cfg) {
    if (!cfg || !cfg.seedTenant) return null;
    const seedT = cfg.seedTenant;
    let existing = API.getTenant(seedT.id);
    if (!existing) {
      const db = API._read();
      if (!Array.isArray(db.tenants)) db.tenants = [];
      const cloned = JSON.parse(JSON.stringify(seedT));
      cloned.name = cfg.brand_name || cloned.name;
      cloned.status = 'active';
      cloned.expired_date = '2099-12-31';
      if (cfg.logo_url) {
        cloned.settings = Object.assign({}, cloned.settings, { logo: sanitizeLogoUrl(cfg.logo_url) });
      }
      db.tenants.unshift(cloned);
      API._write(db);
      existing = API.getTenant(cloned.id);
    } else if (cfg.brand_name && existing.name !== cfg.brand_name && cfg.isPreview) {
      API.updateTenant(existing.id, (t) => {
        t.name = cfg.brand_name;
        t.status = 'active';
        t.expired_date = '2099-12-31';
        if (cfg.logo_url) t.settings = Object.assign({}, t.settings, { logo: sanitizeLogoUrl(cfg.logo_url) });
      });
      existing = API.getTenant(existing.id);
    }
    return existing;
  }

  function renderStandaloneActivationGateCompat(root, cfg, statusResult) {
    const onActivated = () => {
      const t = ensureStandaloneSeedTenant(cfg);
      if (t) {
        STATE.tenantId = t.id;
        STATE.requestedSubdomain = t.subdomain;
        if (!SESSION.tenantUsers[t.id]) {
          const defaultRole = getDefaultRoleForApp(t.app_type);
          SESSION.tenantUsers[t.id] = {
            id: 'wl-owner-' + t.id,
            username: 'admin@' + (cfg.domain || 'standalone'),
            name: cfg.buyer_name || 'Admin ' + (cfg.brand_name || t.name),
            role: defaultRole,
            isDemo: false,
          };
          STATE.role = defaultRole;
        }
        STATE.mode = 'tenant';
        ensureValidRoleAndTab(t);
      }
      renderAll();
    };

    if (global.AppWhiteLabel && typeof global.AppWhiteLabel.renderActivationGate === 'function') {
      global.AppWhiteLabel.renderActivationGate(root, cfg, statusResult, {
        onActivated,
        onExitPreview: exitStandalonePreview,
      });
      return;
    }

    // Self-contained Activation Gate for exported standalone bundles (where app-whitelabel.js is stripped)
    const brandName = String((cfg && cfg.brand_name) || 'Aplikasi Bisnis').trim();
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(String((cfg && cfg.theme_color) || '')) ? cfg.theme_color : '#059669';
    const safeLogo = sanitizeLogoUrl((cfg && cfg.logo_url) || '');
    const meta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[cfg.app_type]) || { short: cfg.app_type };
    const detectedHost = getStandaloneDisplayHost(cfg);
    const errMessage =
      statusResult && statusResult.code && statusResult.code !== 'NOT_ACTIVATED' ? statusResult.message : '';
    const waSupport = normalizePhone((cfg && cfg.support_wa) || '');
    const waHref = waSupport
      ? `https://wa.me/${waSupport}?text=${encodeURIComponent(`Halo Admin, saya ingin mengaktivasi lisensi ${brandName} (ID: ${cfg.license_id}, Domain: ${detectedHost}).`)}`
      : '';

    root.innerHTML = `
      <div class="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
        <div class="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
          <div class="px-6 py-6 border-b border-slate-100 flex items-center gap-4">
            ${
              safeLogo
                ? `<img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(brandName)}" class="w-12 h-12 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0" />`
                : `<div class="w-12 h-12 rounded-xl text-white font-display font-extrabold text-base flex items-center justify-center shrink-0" style="background:${safeColor};">${escapeHtml(brandName.slice(0, 2).toUpperCase())}</div>`
            }
            <div class="min-w-0">
              <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Aktivasi Lisensi Aplikasi</div>
              <h1 class="font-display font-extrabold text-lg sm:text-xl text-slate-900 truncate">${escapeHtml(brandName)}</h1>
              <p class="text-xs text-slate-500 mt-0.5">Edisi Standalone · ${escapeHtml(meta.short)}</p>
            </div>
          </div>
          <div class="p-6 space-y-5">
            <div class="grid grid-cols-2 gap-3 text-xs">
              <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <div class="text-[11px] text-slate-500">ID Lisensi Paket</div>
                <div class="font-mono font-bold text-slate-900 mt-0.5 truncate">${escapeHtml(cfg.license_id || '-')}</div>
              </div>
              <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <div class="text-[11px] text-slate-500">Domain Terdeteksi</div>
                <div class="font-mono font-bold text-emerald-700 mt-0.5 truncate">${escapeHtml(detectedHost)}</div>
              </div>
            </div>
            ${
              errMessage
                ? `<div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"><div class="font-bold">Aktivasi Ditolak / Kedaluwarsa</div><p class="mt-0.5 leading-relaxed">${escapeHtml(errMessage)}</p></div>`
                : `<div class="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 leading-relaxed">Masukkan <strong>Kunci Aktivasi Lisensi (MDIGI1...)</strong> resmi untuk membuka seluruh fitur aplikasi pada domain ini.</div>`
            }
            <form id="wl-activation-form" class="space-y-4">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1.5">Kunci Aktivasi Lisensi</label>
                <textarea id="wl-license-key-input" rows="4" required placeholder="Tempel kunci lisensi di sini (diawali MDIGI1...)" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500">${escapeHtml((statusResult && statusResult.savedKey) || '')}</textarea>
                <div id="wl-activation-feedback" class="text-xs mt-1.5 hidden"></div>
              </div>
              <button type="submit" id="wl-activate-submit-btn" class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-bold shadow-sm transition-opacity hover:opacity-95" style="background:${safeColor};">
                <i data-lucide="key-round" class="w-4 h-4"></i>
                Aktivasi Lisensi Sekarang
              </button>
            </form>
            ${
              waHref
                ? `<div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs"><span class="text-slate-500">Butuh bantuan aktivasi atau pindah domain?</span><a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="font-bold text-emerald-700 hover:text-emerald-800 whitespace-nowrap">Hubungi Support WA</a></div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    const form = document.getElementById('wl-activation-form');
    const keyInput = document.getElementById('wl-license-key-input');
    const feedback = document.getElementById('wl-activation-feedback');
    if (form && keyInput) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const keyStr = keyInput.value.trim();
        if (!keyStr) return;
        const result = await verifyStandaloneKeyCompat(keyStr, cfg);
        if (!result.valid) {
          if (feedback) {
            feedback.className = 'text-xs mt-1.5 font-semibold text-rose-600';
            feedback.textContent = result.message;
          }
          UI.toast(result.message, 'error');
          return;
        }
        saveStandaloneKeyCompat(cfg.license_id, keyStr);
        UI.toast('Lisensi terverifikasi! Membuka ' + brandName + '...', 'success');
        onActivated(result.payload);
      });
    }
    refreshIcons();
  }

  function openStandaloneLicenseInfoModal(cfg) {
    const payload = (STANDALONE_RUNTIME_CACHE.result && STANDALONE_RUNTIME_CACHE.result.payload) || {};
    const tierLabel =
      payload.tier === 'annual'
        ? `Berjangka (s.d. ${formatDateID(payload.exp)})`
        : 'Beli Putus / Lifetime (Aktif Selamanya)';
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Informasi Lisensi Standalone</h3>
            <p class="text-xs text-slate-500 mt-0.5">Terverifikasi kriptografi ECDSA P-256</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-6 space-y-4 text-xs">
          <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-emerald-900 space-y-1">
            <div class="font-bold flex items-center gap-1.5"><i data-lucide="shield-check" class="w-4 h-4"></i> Status Lisensi Aktif &amp; Sah</div>
            <div class="text-[11px]">${escapeHtml(tierLabel)}</div>
          </div>
          <div class="grid grid-cols-2 gap-2.5 font-mono">
            <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80"><div class="font-sans text-[10px] text-slate-500">ID Lisensi</div><div class="font-bold text-slate-900 truncate mt-0.5">${escapeHtml(payload.id || cfg.license_id || '-')}</div></div>
            <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80"><div class="font-sans text-[10px] text-slate-500">Domain Terikat</div><div class="font-bold text-emerald-700 truncate mt-0.5">${escapeHtml(payload.dom || cfg.domain || '-')}</div></div>
          </div>
          <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button type="button" id="wl-deactivate-btn" class="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 font-bold hover:bg-rose-100">Ganti / Lepas Kunci</button>
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800">Tutup</button>
          </div>
        </div>
      </div>
    `);
    const deactBtn = document.getElementById('wl-deactivate-btn');
    if (deactBtn) {
      deactBtn.addEventListener('click', () => {
        saveStandaloneKeyCompat(cfg.license_id, '');
        UI.closeModal();
        UI.toast('Kunci lisensi dilepas. Silakan masukkan kunci baru.', 'info');
        renderAll();
      });
    }
    refreshIcons();
  }

  function startStandalonePreview(lic) {
    if (!lic) return;
    const allLicenses = API.getStandaloneLicenses();
    const revokedIds = allLicenses.filter((l) => l.status === 'revoked').map((l) => l.license_id);
    const sourceTenant =
      (lic.source_tenant_id && API.getTenant(lic.source_tenant_id)) ||
      API.getTenants().find((t) => t.app_type === lic.app_type) ||
      (typeof API.getDemoSandboxTenantByApp === 'function' ? API.getDemoSandboxTenantByApp(lic.app_type) : null) ||
      API.getTenants()[0];
    const previewTenant = sourceTenant ? JSON.parse(JSON.stringify(sourceTenant)) : null;
    if (previewTenant) {
      previewTenant.id = 'wl-preview-' + lic.id;
      previewTenant.name = lic.brand_name || previewTenant.name;
      previewTenant.subdomain = String(lic.domain || 'standalone').split('.')[0] || 'standalone';
      previewTenant.status = 'active';
      previewTenant.expired_date = '2099-12-31';
      if (lic.logo_url) {
        previewTenant.settings = Object.assign({}, previewTenant.settings, { logo: sanitizeLogoUrl(lic.logo_url) });
      }
    }
    global.__MDIGI_STANDALONE_PREVIEW__ = {
      mode: 'standalone',
      isPreview: true,
      license_id: lic.license_id,
      serial_key: lic.serial_key || '',
      key_format: lic.key_format || 'alphanumeric',
      license_tier: lic.license_tier || 'lifetime',
      duration_days: lic.duration_days || null,
      expires_at: lic.expires_at || null,
      app_type: lic.app_type,
      brand_name: lic.brand_name,
      domain: lic.domain,
      simulatedHost: lic.domain,
      buyer_name: lic.buyer_name,
      support_wa: lic.support_wa || API.getPlatformConfig().owner_wa || '',
      theme_color: lic.theme_color || '#059669',
      logo_url: lic.logo_url || '',
      white_label: lic.white_label !== false,
      allow_localhost: Boolean(lic.allow_localhost),
      publicJwk: lic.public_jwk,
      revokedIds,
      minRevision: Number(lic.revision) || 1,
      previewSampleKey: lic.serial_key || lic.license_key || '',
      previewSampleToken: lic.license_key || '',
      disableSuperAdmin: true,
      disableLanding: true,
      seedTenant: previewTenant,
    };
    STANDALONE_RUNTIME_CACHE.licenseId = '';
    STANDALONE_RUNTIME_CACHE.valid = false;
    STATE.mode = 'tenant';
    if (previewTenant) {
      const seeded = ensureStandaloneSeedTenant(global.__MDIGI_STANDALONE_PREVIEW__);
      if (seeded) STATE.tenantId = seeded.id;
    }
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function exitStandalonePreview() {
    delete global.__MDIGI_STANDALONE_PREVIEW__;
    STANDALONE_RUNTIME_CACHE.licenseId = '';
    STANDALONE_RUNTIME_CACHE.valid = false;
    STATE.mode = SESSION.platformUser ? 'superadmin' : 'platform-login';
    STATE.superAdminTab = 'licenses';
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function syncUrlForState(replace) {
    if (isStandaloneMode()) return;
    try {
      if (!window.history || typeof window.history.pushState !== 'function') return;
      const base = getAppBasePath();
      const hostSub = getRealHostSubdomain();
      const curParams = new URLSearchParams(window.location.search);
      const simFlag = curParams.get('sim') === '1' ? 'sim=1' : curParams.get('prod') === '1' ? 'prod=1' : '';
      const appendFlag = (url) => {
        if (!simFlag) return url;
        return url + (url.includes('?') ? '&' : '?') + simFlag;
      };
      let targetUrl = base + '/';
      if (STATE.mode === 'platform-login' || STATE.mode === 'superadmin') {
        targetUrl = base + '/admin';
      } else if (STATE.mode === 'tenant-public' || STATE.mode === 'tenant-login' || STATE.mode === 'tenant') {
        const activeT = API.getTenant(STATE.tenantId);
        const sub = STATE.requestedSubdomain || (activeT && activeT.subdomain) || '';
        if (hostSub) {
          targetUrl = base + (STATE.mode === 'tenant-login' ? '/login' : '/');
        } else if (sub) {
          targetUrl =
            base +
            '/?subdomain=' +
            encodeURIComponent(sub) +
            (STATE.mode === 'tenant-login' ? '&login=1' : '');
        }
      } else {
        targetUrl = STATE.activeRefCode ? base + '/?ref=' + encodeURIComponent(STATE.activeRefCode) : base + '/';
      }
      targetUrl = appendFlag(targetUrl);
      const curUrl = window.location.pathname + window.location.search;
      if (curUrl === targetUrl) return;
      if (replace) {
        window.history.replaceState({ mode: STATE.mode }, '', targetUrl);
      } else {
        window.history.pushState({ mode: STATE.mode }, '', targetUrl);
      }
    } catch (e) {}
  }

  function resolveRouteFromLocation() {
    const standaloneCfg = getStandaloneConfig();
    if (standaloneCfg) {
      const seeded = ensureStandaloneSeedTenant(standaloneCfg);
      if (seeded) {
        STATE.tenantId = seeded.id;
        STATE.requestedSubdomain = seeded.subdomain;
        ensureValidRoleAndTab(seeded);
      }
      // Never allow /admin, superadmin, or multi-app landing in Standalone Mode
      STATE.mode = isTenantLoginPath() ? 'tenant-login' : 'tenant';
      return;
    }

    const sub = detectSubdomainFromLocation();
    if (sub) {
      STATE.requestedSubdomain = sub;
      const matchedTenant = API.getTenantBySubdomain(sub);
      if (matchedTenant) {
        STATE.tenantId = matchedTenant.id;
        // Demo aplikasi tidak pernah menampilkan halaman login atau aktivasi akun
        if (matchedTenant._isDemoSandbox) {
          const demoRole = getDefaultRoleForApp(matchedTenant.app_type);
          SESSION.tenantUsers[matchedTenant.id] = {
            id: 'demo-' + matchedTenant.id,
            username: 'demo@' + matchedTenant.subdomain + '.mdigi.my.id',
            name: 'Pengguna Demo',
            role: demoRole,
            isDemo: true,
          };
          STATE.role = demoRole;
          STATE.mode = 'tenant';
          ensureValidRoleAndTab(matchedTenant);
          return;
        }
        const explicitLogin = isTenantLoginPath();
        const tSession = SESSION.tenantUsers[matchedTenant.id];
        if (explicitLogin) {
          STATE.mode = 'tenant-login';
        } else if (tSession) {
          STATE.role = tSession.role || getDefaultRoleForApp(matchedTenant.app_type);
          STATE.mode = 'tenant';
          ensureValidRoleAndTab(matchedTenant);
        } else if (isTenantPublicPageEnabled(matchedTenant)) {
          STATE.mode = 'tenant-public';
        } else {
          STATE.mode = 'tenant-login';
        }
      } else {
        STATE.mode = 'tenant-login';
      }
      return;
    }

    STATE.requestedSubdomain = '';
    if (isAdminPath(window.location.pathname)) {
      if (SESSION.platformUser) {
        STATE.platformRole = SESSION.platformUser.role || 'owner';
        STATE.mode = 'superadmin';
      } else {
        STATE.mode = 'platform-login';
      }
      return;
    }

    STATE.mode = 'landing';
  }

  function openPlatformAdmin(pushHistory) {
    if (isStandaloneMode()) {
      UI.toast('Panel SuperAdmin dinonaktifkan pada edisi Standalone White-Label.', 'info');
      return;
    }
    STATE.requestedSubdomain = '';
    STATE.mobileNavOpen = false;
    STATE.superAdminMobileNavOpen = false;
    if (SESSION.platformUser) {
      STATE.platformRole = SESSION.platformUser.role || 'owner';
      STATE.mode = 'superadmin';
    } else {
      STATE.mode = 'platform-login';
    }
    if (pushHistory !== false) syncUrlForState(false);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openTenantPublic(subdomainSlug, pushHistory) {
    const cleanSlug = AuthUtil.validateSubdomainSlug(subdomainSlug);
    const matched = cleanSlug ? API.getTenantBySubdomain(cleanSlug) : API.getTenant(STATE.tenantId) || API.getTenants()[0];
    STATE.requestedSubdomain = cleanSlug || (matched ? matched.subdomain : '');
    if (matched) {
      STATE.tenantId = matched.id;
      STATE.mode = isTenantPublicPageEnabled(matched) ? 'tenant-public' : 'tenant-login';
    } else {
      STATE.mode = 'tenant-login';
    }
    STATE.mobileNavOpen = false;
    if (pushHistory !== false) syncUrlForState(false);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function isDemoTenantSession(tenant) {
    if (!tenant) return false;
    if (tenant._isDemoSandbox) return true;
    const sess = SESSION.tenantUsers && SESSION.tenantUsers[tenant.id];
    return Boolean(sess && sess.isDemo);
  }

  function returnToMdigiLanding(tenantIdToClear) {
    if (tenantIdToClear && SESSION.tenantUsers && SESSION.tenantUsers[tenantIdToClear] && SESSION.tenantUsers[tenantIdToClear].isDemo) {
      delete SESSION.tenantUsers[tenantIdToClear];
    }
    STATE.mode = 'landing';
    STATE.requestedSubdomain = '';
    STATE.mobileNavOpen = false;
    syncUrlForState(false);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openTenantLogin(subdomainSlug, pushHistory) {
    const cleanSlug = AuthUtil.validateSubdomainSlug(subdomainSlug);
    const matched = cleanSlug ? API.getTenantBySubdomain(cleanSlug) : API.getTenant(STATE.tenantId) || API.getTenants()[0];
    // Demo aplikasi langsung masuk ke dasbor demo tanpa halaman login/aktivasi akun
    if (matched && matched._isDemoSandbox && !isStandaloneMode()) {
      openTenantDemo(matched.id);
      return;
    }
    STATE.requestedSubdomain = cleanSlug || (matched ? matched.subdomain : '');
    if (matched) {
      STATE.tenantId = matched.id;
    }
    STATE.mode = 'tenant-login';
    STATE.mobileNavOpen = false;
    if (pushHistory !== false) syncUrlForState(false);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openSubdomainFinderModal() {
    const tenants = API.getTenants();
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Buka Subdomain Pelanggan</h3>
            <p class="text-xs text-slate-500 mt-0.5">Kunjungi halaman publik/etalase usaha atau login admin subdomain.</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="subdomain-finder-form" class="p-6 space-y-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1.5">Alamat Subdomain Pelanggan</label>
            <div class="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500">
              <input type="text" name="subdomain" required placeholder="contoh: kopi-nusantara" class="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono focus:outline-none" />
              <span class="px-3 py-2.5 bg-slate-50 border-l border-slate-200 font-mono text-xs text-slate-500 shrink-0">.mdigi.my.id</span>
            </div>
          </div>

          <button type="submit" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
            Buka Halaman Subdomain
            <i data-lucide="arrow-right" class="w-4 h-4"></i>
          </button>

          <div class="pt-3 border-t border-slate-100 space-y-2">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Subdomain Terdaftar (Halaman Publik / Login)</div>
            <div class="space-y-1.5 max-h-56 overflow-y-auto">
              ${
                tenants.length === 0
                  ? `<div class="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">Belum ada subdomain pelanggan yang aktif. Gunakan tombol <strong class="text-slate-700">Coba Demo</strong> di katalog untuk mencoba aplikasi gratis.</div>`
                  : tenants
                      .map((t) => {
                        const meta = BUKAS_CONFIG.appMeta[t.app_type] || BUKAS_CONFIG.appMeta.sekolah;
                        return `
                          <div class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/30 transition-colors">
                            <button type="button" data-pick-subdomain-public="${escapeHtml(t.subdomain)}" class="min-w-0 flex-1 text-left">
                              <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(t.name)}</div>
                              <div class="font-mono text-[11px] text-cyan-700 truncate">${escapeHtml(t.subdomain)}.mdigi.my.id · ${escapeHtml(meta.short)}</div>
                            </button>
                            <div class="flex items-center gap-1 shrink-0">
                              <button type="button" data-pick-subdomain-public="${escapeHtml(t.subdomain)}" class="px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold hover:bg-emerald-100" title="Buka Halaman Publik / Etalase">Publik</button>
                              <button type="button" data-pick-subdomain="${escapeHtml(t.subdomain)}" class="px-2 py-1 rounded-md bg-white text-slate-700 border border-slate-200 text-[11px] font-semibold hover:bg-slate-100" title="Login Admin / Staf">Login</button>
                            </div>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('subdomain-finder-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const slug = AuthUtil.validateSubdomainSlug(fd.get('subdomain'));
        if (!slug) {
          UI.toast('Format subdomain hanya huruf kecil, angka, dan tanda hubung.', 'error');
          return;
        }
        UI.closeModal();
        openTenantPublic(slug);
      });
    }
    document.querySelectorAll('[data-pick-subdomain-public]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slug = btn.getAttribute('data-pick-subdomain-public');
        UI.closeModal();
        openTenantPublic(slug);
      });
    });
    document.querySelectorAll('[data-pick-subdomain]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slug = btn.getAttribute('data-pick-subdomain');
        UI.closeModal();
        openTenantLogin(slug);
      });
    });
  }

  function renderAnnouncementStrip(platform) {
    if (!platform || !platform.announcement_enabled || !String(platform.announcement_text || '').trim()) {
      return '';
    }
    const tone = platform.announcement_tone || 'info';
    const cls =
      tone === 'warning'
        ? 'bg-amber-50 border-b border-amber-200 text-amber-900'
        : tone === 'promo'
        ? 'bg-emerald-50 border-b border-emerald-200 text-emerald-900'
        : 'bg-cyan-50 border-b border-cyan-200 text-cyan-950';
    const icon = tone === 'warning' ? 'alert-triangle' : tone === 'promo' ? 'megaphone' : 'info';
    return `
      <div class="${cls} no-print">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-center gap-2 text-xs font-medium text-center">
          <i data-lucide="${icon}" class="w-3.5 h-3.5 shrink-0"></i>
          <span>${escapeHtml(platform.announcement_text)}</span>
        </div>
      </div>
    `;
  }

  function buildReferralUrl(code) {
    return 'https://mdigi.my.id/?ref=' + encodeURIComponent(String(code || '').toUpperCase());
  }

  function copyTextToClipboard(text, successMsg) {
    const fallbackCopy = () => {
      try {
        const tmp = document.createElement('textarea');
        tmp.value = text;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        tmp.remove();
        UI.toast(successMsg || 'Berhasil disalin ke clipboard.', 'success');
      } catch (e) {
        UI.toast(successMsg || 'Salin manual: ' + text, 'info');
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => UI.toast(successMsg || 'Berhasil disalin ke clipboard.', 'success'))
        .catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  function interpolateSeoTemplate(template, vars) {
    const raw = String(template || '');
    if (!raw) return '';
    return raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
      const val = vars && vars[key] !== undefined && vars[key] !== null ? String(vars[key]).trim() : '';
      return val;
    });
  }

  function trimSeoText(text, maxLen) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!maxLen || clean.length <= maxLen) return clean;
    const sliced = clean.slice(0, maxLen - 1);
    const lastSpace = sliced.lastIndexOf(' ');
    return (lastSpace > Math.floor(maxLen * 0.65) ? sliced.slice(0, lastSpace) : sliced).trim() + '…';
  }

  function resolveSeoOrigin() {
    try {
      if (typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.origin)) {
        return window.location.origin.replace(/\/+$/, '');
      }
    } catch (e) {}
    const seoCfg = (typeof SEO_CONFIG !== 'undefined' && SEO_CONFIG) || (BUKAS_CONFIG && BUKAS_CONFIG.seo) || {};
    return String(seoCfg.defaultOrigin || 'https://mdigi.my.id').replace(/\/+$/, '');
  }

  function resolveAbsoluteSeoImage(imageKeyOrPath) {
    const seoCfg = (typeof SEO_CONFIG !== 'undefined' && SEO_CONFIG) || (BUKAS_CONFIG && BUKAS_CONFIG.seo) || {};
    const imgMap = (BUKAS_CONFIG && BUKAS_CONFIG.images) || {};
    const candidate =
      (imageKeyOrPath && imgMap[imageKeyOrPath]) ||
      imageKeyOrPath ||
      imgMap[seoCfg.defaultImageKey || 'hero'] ||
      '/src/assets/images/hero_mdigi_office_1795852905991.jpg';
    if (/^https?:\/\//i.test(candidate)) return candidate;
    const origin = resolveSeoOrigin();
    const cleanPath = String(candidate).startsWith('/') ? candidate : '/' + candidate;
    return origin + cleanPath;
  }

  function buildCanonicalSeoUrl({ view, tenant, canonicalPath } = {}) {
    const origin = resolveSeoOrigin();
    const base = getAppBasePath();
    const hostSub = getRealHostSubdomain();
    const cleanSub = tenant && tenant.subdomain ? AuthUtil.validateSubdomainSlug(tenant.subdomain) : '';

    if (view === 'tenant' || view === 'tenant-public' || view === 'tenant-login' || view === 'tenant-paywall') {
      if (hostSub) {
        return origin + base + (view === 'tenant-login' ? '/login' : '/');
      }
      if (cleanSub) {
        return origin + base + '/s/' + encodeURIComponent(cleanSub) + (view === 'tenant-login' ? '/login' : '');
      }
    }

    if (canonicalPath) {
      const normalizedPath = canonicalPath.startsWith('/') ? canonicalPath : '/' + canonicalPath;
      return origin + base + normalizedPath;
    }

    if (typeof window !== 'undefined' && window.location && window.location.pathname) {
      return origin + window.location.pathname;
    }
    return origin + base + '/';
  }

  function updateDynamicJsonLd(schemaObj) {
    try {
      if (!document.head) return;
      const scriptId = 'mdigi-dynamic-jsonld';
      let el = document.getElementById(scriptId);
      if (!schemaObj) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('script');
        el.id = scriptId;
        el.type = 'application/ld+json';
        document.head.appendChild(el);
      }
      el.textContent = JSON.stringify(schemaObj);
    } catch (e) {}
  }

  function syncSeoMeta({
    title,
    description,
    keywords,
    canonical,
    robots,
    ogType,
    image,
    imageAlt,
    siteName,
    locale,
    jsonLd,
  } = {}) {
    try {
      const seoCfg = (typeof SEO_CONFIG !== 'undefined' && SEO_CONFIG) || (BUKAS_CONFIG && BUKAS_CONFIG.seo) || {};
      const resolvedSiteName = siteName || seoCfg.siteName || 'mdigi.my.id';
      const resolvedLocale = locale || seoCfg.locale || 'id_ID';
      const resolvedOgType = ogType || 'website';
      const resolvedRobots = robots || seoCfg.defaultRobots || 'index, follow';
      const resolvedTitle = title ? String(title).trim() : '';
      const resolvedDesc = description ? String(description).trim() : '';
      const resolvedUrl = canonical || buildCanonicalSeoUrl({});
      const resolvedImage = resolveAbsoluteSeoImage(image);
      const resolvedImageAlt = imageAlt || resolvedTitle || resolvedSiteName;

      if (resolvedTitle) document.title = resolvedTitle;

      const setMeta = (selector, attrName, attrVal, content) => {
        if (!content || !document.head) return;
        let el = document.querySelector(selector);
        if (!el) {
          el = document.createElement('meta');
          el.setAttribute(attrName, attrVal);
          document.head.appendChild(el);
        }
        el.setAttribute('content', String(content));
      };

      if (resolvedDesc) {
        setMeta('meta[name="description"]', 'name', 'description', resolvedDesc);
      }
      if (keywords) {
        setMeta('meta[name="keywords"]', 'name', 'keywords', keywords);
      }
      if (resolvedRobots) {
        setMeta('meta[name="robots"]', 'name', 'robots', resolvedRobots);
        setMeta('meta[name="googlebot"]', 'name', 'googlebot', resolvedRobots.split(',').slice(0, 2).join(','));
      }

      if (resolvedUrl && document.head) {
        let canonicalEl = document.querySelector('link[rel="canonical"]');
        if (!canonicalEl) {
          canonicalEl = document.createElement('link');
          canonicalEl.setAttribute('rel', 'canonical');
          document.head.appendChild(canonicalEl);
        }
        canonicalEl.setAttribute('href', resolvedUrl);
      }

      // OpenGraph social metadata
      setMeta('meta[property="og:type"]', 'property', 'og:type', resolvedOgType);
      setMeta('meta[property="og:locale"]', 'property', 'og:locale', resolvedLocale);
      setMeta('meta[property="og:site_name"]', 'property', 'og:site_name', resolvedSiteName);
      if (resolvedUrl) setMeta('meta[property="og:url"]', 'property', 'og:url', resolvedUrl);
      if (resolvedTitle) setMeta('meta[property="og:title"]', 'property', 'og:title', resolvedTitle);
      if (resolvedDesc) setMeta('meta[property="og:description"]', 'property', 'og:description', resolvedDesc);
      if (resolvedImage) {
        setMeta('meta[property="og:image"]', 'property', 'og:image', resolvedImage);
        setMeta('meta[property="og:image:secure_url"]', 'property', 'og:image:secure_url', resolvedImage);
        setMeta('meta[property="og:image:alt"]', 'property', 'og:image:alt', resolvedImageAlt);
      }

      // Twitter / X card metadata
      setMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
      if (resolvedUrl) setMeta('meta[name="twitter:url"]', 'name', 'twitter:url', resolvedUrl);
      if (resolvedTitle) setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', resolvedTitle);
      if (resolvedDesc) setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', resolvedDesc);
      if (resolvedImage) {
        setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', resolvedImage);
        setMeta('meta[name="twitter:image:alt"]', 'name', 'twitter:image:alt', resolvedImageAlt);
      }

      updateDynamicJsonLd(jsonLd || null);
    } catch (e) {}
  }

  function updateViewSeoMeta({
    view = 'landing',
    tenant = null,
    appType = '',
    tabId = '',
    tabLabel = '',
    category = 'all',
    requestedSubdomain = '',
  } = {}) {
    const seoCfg = (typeof SEO_CONFIG !== 'undefined' && SEO_CONFIG) || (BUKAS_CONFIG && BUKAS_CONFIG.seo) || {};
    const viewsCfg = seoCfg.views || {};
    const appsCfg = seoCfg.apps || {};
    const siteName = seoCfg.siteName || 'mdigi.my.id';

    if (view === 'landing') {
      const baseView = viewsCfg.landing || {};
      const catView = category && category !== 'all' && viewsCfg.landingCategories ? viewsCfg.landingCategories[category] : null;
      syncSeoMeta({
        title: (catView && catView.title) || baseView.title,
        description: (catView && catView.description) || baseView.description,
        keywords: (catView && catView.keywords) || baseView.keywords,
        canonical: buildCanonicalSeoUrl({ view: 'landing', canonicalPath: baseView.canonicalPath || '/' }),
        robots: baseView.robots || seoCfg.defaultRobots,
        ogType: baseView.ogType || 'website',
        image: (catView && catView.imageKey) || baseView.imageKey || 'hero',
        imageAlt: baseView.imageAlt || (catView && catView.title) || baseView.title,
        siteName,
        jsonLd: null,
      });
      return;
    }

    if (view === 'platform-login') {
      const v = viewsCfg['platform-login'] || {};
      syncSeoMeta({
        title: v.title || `Login Super Admin — ${siteName}`,
        description: v.description,
        keywords: v.keywords,
        canonical: buildCanonicalSeoUrl({ view, canonicalPath: v.canonicalPath || '/admin' }),
        robots: v.robots || seoCfg.privateRobots,
        ogType: v.ogType || 'website',
        image: v.imageKey || 'hero',
        siteName,
        jsonLd: null,
      });
      return;
    }

    if (view === 'superadmin') {
      const v = viewsCfg.superadmin || {};
      const resolvedTabLabel = (v.tabs && tabId && v.tabs[tabId]) || tabLabel || '';
      const title =
        resolvedTabLabel && v.titleWithTabTemplate
          ? interpolateSeoTemplate(v.titleWithTabTemplate, { tabLabel: resolvedTabLabel, siteName })
          : v.title || `Panel Super Admin — ${siteName}`;
      syncSeoMeta({
        title,
        description: v.description,
        keywords: v.keywords,
        canonical: buildCanonicalSeoUrl({ view, canonicalPath: v.canonicalPath || '/admin' }),
        robots: v.robots || seoCfg.privateRobots,
        ogType: v.ogType || 'website',
        image: v.imageKey || 'hero',
        siteName,
        jsonLd: null,
      });
      return;
    }

    if (view === 'tenant-not-found') {
      const v = viewsCfg['tenant-not-found'] || {};
      const slugText = requestedSubdomain ? `${requestedSubdomain}.${seoCfg.rootDomain || 'mdigi.my.id'}` : 'Subdomain';
      syncSeoMeta({
        title: v.title || `Subdomain Tidak Ditemukan — ${siteName}`,
        description: v.description || `${slugText} belum terdaftar di ekosistem ${siteName}.`,
        keywords: v.keywords,
        canonical: buildCanonicalSeoUrl({ view: 'landing', canonicalPath: v.canonicalPath || '/' }),
        robots: v.robots || seoCfg.privateRobots,
        ogType: v.ogType || 'website',
        image: v.imageKey || 'hero',
        siteName,
        jsonLd: null,
      });
      return;
    }

    // Tenant views: 'tenant' | 'tenant-login' | 'tenant-paywall'
    const resolvedAppType = (tenant && tenant.app_type) || appType || 'sekolah';
    const appMeta = (BUKAS_CONFIG && BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[resolvedAppType]) || BUKAS_CONFIG.appMeta.sekolah;
    const appSeo = appsCfg[resolvedAppType] || appsCfg.sekolah || {};
    const viewCfg = viewsCfg[view] || viewsCfg.tenant || {};
    const tenantName = (tenant && tenant.name) || appMeta.label;
    const subdomain = (tenant && tenant.subdomain) || requestedSubdomain || resolvedAppType;
    const vars = {
      tenantName,
      subdomain,
      appLabel: appMeta.label,
      appShort: appMeta.short,
      tagline: appMeta.tagline,
      tabLabel: tabLabel || '',
      siteName,
    };

    const isDefaultTab = !tabId || tabId === 'dashboard' || tabId === 'overview';
    let title = '';
    if (view === 'tenant' && !isDefaultTab && tabLabel && viewCfg.titleWithTabTemplate) {
      title = interpolateSeoTemplate(viewCfg.titleWithTabTemplate, vars);
    } else if (viewCfg.titleTemplate) {
      title = interpolateSeoTemplate(viewCfg.titleTemplate, vars);
    } else {
      title = `${tenantName} — ${appMeta.label}`;
    }

    let description = '';
    if (view === 'tenant-login') {
      description = interpolateSeoTemplate(appSeo.loginDescriptionTemplate || viewCfg.descriptionTemplate, vars);
    } else if (view === 'tenant-paywall') {
      description = interpolateSeoTemplate(viewCfg.descriptionTemplate, vars);
    } else {
      description = interpolateSeoTemplate(appSeo.descriptionTemplate || viewCfg.descriptionTemplate, vars);
    }

    const keywords = interpolateSeoTemplate(appSeo.keywords || '', vars);
    const canonicalUrl = buildCanonicalSeoUrl({ view, tenant });
    const tenantLogoUrl = tenant && tenant.settings && sanitizeLogoUrl(tenant.settings.logo);
    const previewImage =
      tenantLogoUrl && /^https?:\/\//i.test(tenantLogoUrl)
        ? tenantLogoUrl
        : resolveAbsoluteSeoImage(appSeo.imageKey || resolvedAppType || 'hero');

    const dynamicSchema =
      view === 'tenant-public'
        ? resolvedAppType === 'undangan'
          ? {
              '@context': 'https://schema.org',
              '@type': 'Event',
              name: (tenant && tenant.data && tenant.data.event_config && tenant.data.event_config.title) || tenantName,
              url: canonicalUrl,
              description: trimSeoText((tenant && tenant.settings && tenant.settings.public_bio) || description, 160),
              image: previewImage,
              startDate:
                (tenant && tenant.data && tenant.data.event_config && tenant.data.event_config.event_date) || undefined,
              eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
              eventStatus: 'https://schema.org/EventScheduled',
              location: {
                '@type': 'Place',
                name:
                  (tenant && tenant.data && tenant.data.event_config && tenant.data.event_config.venue_name) ||
                  tenantName,
                address:
                  (tenant && tenant.data && tenant.data.event_config && tenant.data.event_config.venue_address) ||
                  (tenant && tenant.settings && tenant.settings.address) ||
                  undefined,
              },
              organizer: {
                '@type': 'Organization',
                name: tenantName,
                url: canonicalUrl,
              },
            }
          : {
              '@context': 'https://schema.org',
              '@type': resolvedAppType === 'tokoonline' ? 'Store' : 'LocalBusiness',
              name: tenantName,
              url: canonicalUrl,
              description: trimSeoText((tenant && tenant.settings && tenant.settings.public_bio) || description, 160),
              image: previewImage,
              telephone: (tenant && tenant.settings && tenant.settings.admin_wa) || undefined,
              address: (tenant && tenant.settings && tenant.settings.address) || undefined,
              openingHours: (tenant && tenant.settings && tenant.settings.operating_hours) || undefined,
            }
        : view === 'tenant' || view === 'tenant-login'
        ? {
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: `${tenantName} — ${appMeta.label}`,
            alternateName: tenantName,
            url: canonicalUrl,
            applicationCategory: appSeo.schemaCategory || 'BusinessApplication',
            operatingSystem: 'Web, Android, iOS',
            inLanguage: 'id-ID',
            description: trimSeoText(description, 160),
            image: previewImage,
            provider: {
              '@type': 'Organization',
              name: siteName,
              url: seoCfg.defaultOrigin || 'https://mdigi.my.id',
            },
          }
        : null;

    syncSeoMeta({
      title: trimSeoText(title, 68),
      description: trimSeoText(description, 160),
      keywords,
      canonical: canonicalUrl,
      robots: viewCfg.robots || seoCfg.defaultRobots,
      ogType: viewCfg.ogType || 'website',
      image: previewImage,
      imageAlt: `${tenantName} — ${appMeta.label}`,
      siteName: `${tenantName} · ${siteName}`,
      jsonLd: dynamicSchema,
    });
  }

  /* ========================================================================
     PWA MULTI-TENANT CONTROLLER (Manifest Dinamis, Prompt Install & Offline)
     ======================================================================== */
  const PWA = (() => {
    const FINANCIAL_REPORT_CACHE_NAME = 'mdigi-financial-reports-cache';
    const FINANCIAL_REPORT_CHANNEL = 'mdigi-financial-reports-updates';
    const FINANCIAL_SYNC_TAG = 'workbox-background-sync:mdigi-financial-reports-sync-queue';
    let deferredPrompt = null;
    let isInstalled = false;
    let isIOS = false;
    let isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    let activeBlobUrl = '';
    let initialized = false;
    let lastFinancialSyncAt = '';

    function detectStandalone() {
      try {
        return (
          (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
          Boolean(window.navigator && window.navigator.standalone === true)
        );
      } catch (e) {
        return false;
      }
    }

    function detectIOS() {
      try {
        const ua = String((window.navigator && window.navigator.userAgent) || '').toLowerCase();
        return /iphone|ipad|ipod/.test(ua);
      } catch (e) {
        return false;
      }
    }

    function makeShortName(name) {
      const clean = String(name || 'mdigi.my.id').trim();
      if (clean.length <= 12) return clean;
      const words = clean.split(/\s+/).filter(Boolean);
      let out = '';
      for (let i = 0; i < words.length; i++) {
        const next = out ? out + ' ' + words[i] : words[i];
        if (next.length <= 12) out = next;
        else break;
      }
      if (out && out.length >= 4) return out;
      return clean.slice(0, 12).trim();
    }

    function getTenantStartUrl(tenant) {
      try {
        const origin =
          window.location && /^https?:/i.test(window.location.origin)
            ? window.location.origin
            : 'https://mdigi.my.id';
        const appBase = String(window.__MDIGI_APP_BASE__ || '').replace(/\/+$/, '');
        if (!tenant || !tenant.subdomain) return origin + (appBase || '') + '/';
        return origin + appBase + '/s/' + encodeURIComponent(tenant.subdomain);
      } catch (e) {
        return '/';
      }
    }

    function ensureManifestLink() {
      if (!document.head) return null;
      let link = document.querySelector('link[rel="manifest"]');
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'manifest');
        document.head.appendChild(link);
      }
      return link;
    }

    function setAppleTitle(title) {
      if (!document.head) return;
      let meta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'apple-mobile-web-app-title');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', title);
    }

    function syncManifestForTenant(tenant) {
      if (!tenant) {
        resetManifestToDefault();
        return;
      }
      try {
        const meta = BUKAS_CONFIG.appMeta[tenant.app_type] || BUKAS_CONFIG.appMeta.sekolah;
        const shortName = makeShortName(tenant.name);
        const startUrl = getTenantStartUrl(tenant);
        const origin =
          window.location && /^https?:/i.test(window.location.origin)
            ? window.location.origin
            : 'https://mdigi.my.id';
        const assetBase = String(window.__MDIGI_ASSET_BASE__ || '').replace(/\/+$/, '');
        const iconPrefix = origin + assetBase;

        const manifestObj = {
          id: '/s/' + tenant.subdomain,
          name: `${tenant.name} — ${meta.label}`,
          short_name: shortName,
          description: `${tenant.name} (${meta.label}) — ${meta.tagline}`,
          start_url: startUrl,
          scope: origin + '/',
          display: 'standalone',
          theme_color: '#059669',
          background_color: '#f8fafc',
          lang: 'id',
          icons: [
            {
              src: iconPrefix + '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: iconPrefix + '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: iconPrefix + '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        };

        if (typeof Blob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          if (activeBlobUrl) {
            try {
              URL.revokeObjectURL(activeBlobUrl);
            } catch (e) {}
          }
          const blob = new Blob([JSON.stringify(manifestObj)], { type: 'application/manifest+json' });
          activeBlobUrl = URL.createObjectURL(blob);
          const link = ensureManifestLink();
          if (link) link.setAttribute('href', activeBlobUrl);
        }
        setAppleTitle(shortName);
      } catch (e) {}
    }

    function resetManifestToDefault() {
      try {
        if (activeBlobUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(activeBlobUrl);
          activeBlobUrl = '';
        }
        const assetBase = String(window.__MDIGI_ASSET_BASE__ || '').replace(/\/+$/, '');
        const link = ensureManifestLink();
        if (link) link.setAttribute('href', assetBase + '/manifest.webmanifest');
        setAppleTitle('mdigi.my.id');
      } catch (e) {}
    }

    function renderOfflineIndicator() {
      const host = document.getElementById('offline-indicator-root');
      if (!host) return;
      if (isOnline) {
        host.innerHTML = '';
        return;
      }
      host.innerHTML = `
        <div class="fixed bottom-20 lg:bottom-4 left-4 z-[70] flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <span class="h-2 w-2 rounded-full bg-white animate-pulse shrink-0"></span>
          <span>Mode Offline — Laporan keuangan tetap tersedia &amp; otomatis sinkron saat online</span>
        </div>
      `;
    }

    async function cacheFinancialReportSnapshot(tenant) {
      if (!tenant || !tenant.id) return false;
      try {
        if (typeof caches === 'undefined' || typeof Response === 'undefined') return false;
        const cashflow = Array.isArray(tenant.cashflow) ? tenant.cashflow : [];
        const totalIn = cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
        const totalOut = cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
        const netProfit =
          global.AppEnterprise && typeof global.AppEnterprise.computeNetProfitReport === 'function'
            ? global.AppEnterprise.computeNetProfitReport(tenant)
            : null;
        const snapshot = {
          tenant_id: tenant.id,
          subdomain: tenant.subdomain,
          name: tenant.name,
          app_type: tenant.app_type,
          cached_at: new Date().toISOString(),
          summary: {
            total_in: totalIn,
            total_out: totalOut,
            balance: totalIn - totalOut,
            entries_count: cashflow.length,
          },
          net_profit: netProfit,
          cashflow,
        };
        const cache = await caches.open(FINANCIAL_REPORT_CACHE_NAME);
        const origin =
          window.location && /^https?:/i.test(window.location.origin) ? window.location.origin : 'https://mdigi.my.id';
        const cacheUrl = `${origin}/api/reports/keuangan/${encodeURIComponent(tenant.id)}.json`;
        await cache.put(
          cacheUrl,
          new Response(JSON.stringify(snapshot), {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'X-Mdigi-Cached-At': snapshot.cached_at,
            },
          })
        );
        lastFinancialSyncAt = snapshot.cached_at;
        return true;
      } catch (e) {
        return false;
      }
    }

    async function readCachedFinancialReport(tenantId) {
      if (!tenantId) return null;
      try {
        if (typeof caches === 'undefined') return null;
        const cache = await caches.open(FINANCIAL_REPORT_CACHE_NAME);
        const origin =
          window.location && /^https?:/i.test(window.location.origin) ? window.location.origin : 'https://mdigi.my.id';
        const cacheUrl = `${origin}/api/reports/keuangan/${encodeURIComponent(tenantId)}.json`;
        const match = await cache.match(cacheUrl);
        if (!match) return null;
        return await match.json();
      } catch (e) {
        return null;
      }
    }

    async function syncFinancialReportsOnReconnect() {
      try {
        // Trigger Workbox Background Sync replay when browser supports SyncManager
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && reg.sync && typeof reg.sync.register === 'function') {
            reg.sync.register(FINANCIAL_SYNC_TAG).catch(() => {});
          }
          if (reg && typeof reg.update === 'function') {
            reg.update().catch(() => {});
          }
        }
        // Refresh cached financial report snapshot for current tenant
        if (STATE.tenantId) {
          const currentTenant = API.getTenant(STATE.tenantId);
          if (currentTenant) {
            await cacheFinancialReportSnapshot(currentTenant);
          }
        }
        // Re-render financial tab cleanly if user is viewing a report screen
        const financialTabs = ['aruskas', 'bku', 'laporan', 'dashboard', 'overview'];
        if ((STATE.mode === 'tenant' || STATE.mode === 'superadmin') && financialTabs.includes(STATE.activeTab)) {
          renderAll();
        }
      } catch (e) {}
    }

    function openInstallGuideModal(tenant) {
      const appName = tenant ? tenant.name : 'mdigi.my.id';
      const appSub = tenant ? `${tenant.subdomain}.mdigi.my.id` : 'mdigi.my.id';
      const appUrl = tenant ? getTenantStartUrl(tenant) : getPublicShareUrl();
      const canNativeInstall = Boolean(deferredPrompt);

      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <i data-lucide="smartphone" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0">
                <h3 class="font-display font-bold text-base text-slate-900 truncate">Pasang Aplikasi ${escapeHtml(appName)}</h3>
                <p class="text-[11px] font-mono text-slate-500 truncate">${escapeHtml(appSub)}</p>
              </div>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="p-6 space-y-4">
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Pasang <strong>${escapeHtml(appName)}</strong> ke layar utama HP atau laptop agar pelanggan &amp; staf bisa membuka aplikasi dalam <strong>1 ketukan</strong> seperti aplikasi native, tampil penuh tanpa address bar, dan tetap cepat walau sinyal lemah.
            </p>

            ${
              canNativeInstall
                ? `
              <button type="button" id="pwa-modal-install-now" class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm">
                <i data-lucide="download" class="w-4 h-4"></i>
                Pasang Sekarang (1-Klik)
              </button>
            `
                : ''
            }

            ${
              isIOS
                ? `
              <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5 text-xs text-slate-700">
                <div class="font-bold text-emerald-900 flex items-center gap-1.5">
                  <i data-lucide="compass" class="w-4 h-4 text-emerald-700"></i>
                  Panduan Pasang di iPhone / iPad (Safari)
                </div>
                <ol class="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah Safari (ikon kotak dengan panah ke atas).</li>
                  <li>Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
                  <li>Ketuk <strong>Tambah (Add)</strong> — ikon <strong>${escapeHtml(makeShortName(appName))}</strong> langsung muncul di layar HP Anda.</li>
                </ol>
              </div>
            `
                : `
              <div class="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5 text-xs text-slate-700">
                <div class="font-bold text-slate-900">Cara Pasang di HP Android &amp; Laptop</div>
                <ol class="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li><strong>Android (Chrome):</strong> Ketuk ikon menu <strong>⋮</strong> di pojok kanan atas, lalu pilih <strong>Pasang aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.</li>
                  <li><strong>iPhone / iPad (Safari):</strong> Ketuk tombol <strong>Bagikan</strong> → pilih <strong>Tambahkan ke Layar Utama</strong>.</li>
                  <li><strong>Laptop (Chrome / Edge):</strong> Klik ikon <strong>Install</strong> di ujung kanan kolom alamat browser.</li>
                </ol>
              </div>
            `
            }

            <div class="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button type="button" id="pwa-copy-tenant-link" class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors">
                <i data-lucide="link-2" class="w-3.5 h-3.5"></i>
                Salin Link Aplikasi
              </button>
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors">
                Mengerti
              </button>
            </div>
          </div>
        </div>
      `);

      const installNowBtn = document.getElementById('pwa-modal-install-now');
      if (installNowBtn) {
        installNowBtn.addEventListener('click', async () => {
          const accepted = await triggerNativePrompt();
          if (accepted) UI.closeModal();
        });
      }

      const copyLinkBtn = document.getElementById('pwa-copy-tenant-link');
      if (copyLinkBtn) {
        copyLinkBtn.addEventListener('click', () => {
          copyTextToClipboard(appUrl, `Link aplikasi ${appName} disalin! Buka di Chrome/Safari untuk memasang.`);
        });
      }
    }

    async function triggerNativePrompt() {
      if (!deferredPrompt) return false;
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          isInstalled = true;
          deferredPrompt = null;
          UI.toast('Aplikasi sedang dipasang ke layar utama perangkat Anda!', 'success');
          if (STATE.mode === 'tenant' || STATE.mode === 'tenant-login') {
            renderAll();
          }
          return true;
        }
      } catch (e) {}
      return false;
    }

    async function promptInstall(tenant) {
      if (isInstalled) {
        UI.toast('Aplikasi sudah terpasang dan berjalan dalam mode aplikasi.', 'info');
        return;
      }
      if (deferredPrompt && !isIOS) {
        const accepted = await triggerNativePrompt();
        if (accepted) return;
      }
      openInstallGuideModal(tenant);
    }

    function init() {
      if (initialized) return;
      initialized = true;
      isInstalled = detectStandalone();
      isIOS = detectIOS();
      isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        if (STATE.mode === 'tenant' || STATE.mode === 'tenant-login') {
          const btnEls = document.querySelectorAll('[data-pwa-badge-ready]');
          btnEls.forEach((el) => {
            el.textContent = '1-Klik';
          });
        }
      });

      window.addEventListener('appinstalled', () => {
        isInstalled = true;
        deferredPrompt = null;
        UI.toast('Aplikasi berhasil dipasang ke layar utama!', 'success');
        if (STATE.mode === 'tenant' || STATE.mode === 'tenant-login') {
          renderAll();
        }
      });

      window.addEventListener('online', () => {
        isOnline = true;
        renderOfflineIndicator();
        syncFinancialReportsOnReconnect();
        UI.toast('Koneksi tersambung — laporan keuangan otomatis disinkronkan.', 'success');
      });

      window.addEventListener('offline', () => {
        isOnline = false;
        renderOfflineIndicator();
      });

      // Listen for Workbox BroadcastUpdate on financial report cache updates
      try {
        if (typeof BroadcastChannel === 'function') {
          const reportChannel = new BroadcastChannel(FINANCIAL_REPORT_CHANNEL);
          reportChannel.addEventListener('message', (event) => {
            if (event && event.data && event.data.type === 'CACHE_UPDATED') {
              lastFinancialSyncAt = new Date().toISOString();
              if (STATE.mode === 'tenant' && ['aruskas', 'bku', 'laporan', 'dashboard'].includes(STATE.activeTab)) {
                renderAll();
              }
            }
          });
        }
      } catch (e) {}

      renderOfflineIndicator();

      // Register SW if not already registered by vite-plugin-pwa registerSW.js
      try {
        if (
          typeof navigator !== 'undefined' &&
          'serviceWorker' in navigator &&
          window.location &&
          (/^https:/i.test(window.location.protocol) || /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname))
        ) {
          window.addEventListener('load', () => {
            // In Vite dev mode, vite-plugin-pwa registers dev-sw.js automatically; avoid fetching missing /sw.js
            if (document.getElementById('vite-plugin-pwa:register-dev-sw')) return;
            navigator.serviceWorker
              .getRegistration()
              .then((reg) => {
                if (reg) return;
                const base = String(window.__MDIGI_ASSET_BASE__ || '').replace(/\/+$/, '');
                const swUrl = base + '/sw.js';
                if (typeof fetch === 'function') {
                  fetch(swUrl, { credentials: 'same-origin', cache: 'no-cache' })
                    .then((res) => {
                      const ct = (res && res.headers && res.headers.get('content-type')) || '';
                      if (res && res.ok && /javascript|ecmascript/i.test(ct)) {
                        navigator.serviceWorker.register(swUrl).catch(() => {});
                      }
                    })
                    .catch(() => {});
                } else {
                  navigator.serviceWorker.register(swUrl).catch(() => {});
                }
              })
              .catch(() => {});
          });

          // Handle click on native PWA / Web Push notification to jump to the target operational tab
          navigator.serviceWorker.addEventListener('message', (event) => {
            try {
              const data = event && event.data;
              if (!data || data.type !== 'MDIGI_NOTIF_CLICK') return;
              if (STATE.mode === 'tenant' && data.tab) {
                if (!data.tenantId || !STATE.tenantId || STATE.tenantId === data.tenantId) {
                  STATE.activeTab = String(data.tab);
                  STATE.mobileNavOpen = false;
                  renderAll();
                }
              }
            } catch (e) {}
          });
        }
      } catch (e) {}
    }

    return {
      init,
      isInstalled: () => isInstalled,
      isInstallable: () => Boolean(deferredPrompt),
      isIOS: () => isIOS,
      isOnline: () => isOnline,
      getLastFinancialSyncAt: () => lastFinancialSyncAt,
      cacheFinancialReportSnapshot,
      readCachedFinancialReport,
      syncFinancialReportsOnReconnect,
      syncManifestForTenant,
      resetManifestToDefault,
      promptInstall,
      openInstallGuideModal,
    };
  })();

  function getPublicShareUrl() {
    let base = 'https://mdigi.my.id/';
    try {
      if (
        typeof window !== 'undefined' &&
        window.location &&
        /^https?:/i.test(window.location.origin) &&
        !/localhost|127\.0\.0\.1/i.test(window.location.hostname || '')
      ) {
        base = window.location.origin + '/';
      }
    } catch (e) {}
    if (STATE.activeRefCode) {
      return base + '?ref=' + encodeURIComponent(STATE.activeRefCode);
    }
    return base;
  }

  function buildSocialSharePresets(platform, shareUrl) {
    const pSekolah = getAppPrice('sekolah', platform);
    const pBimbel = getAppPrice('bimbel', platform);
    const pPesantren = getAppPrice('pesantren', platform);
    const pPaud = getAppPrice('paud', platform);
    const pCuciMobil = getAppPrice('cucimobil', platform);
    const pBarbershop = getAppPrice('barbershop', platform);
    const pServisHp = getAppPrice('servishp', platform);
    const pRental = getAppPrice('rental', platform);
    const pTokoOnline = getAppPrice('tokoonline', platform);
    const pUndangan = getAppPrice('undangan', platform);
    const pHris = getAppPrice('hris', platform);
    const pEoffice = getAppPrice('eoffice', platform);
    const pCafeResto = getAppPrice('caferesto', platform);
    const pKost = getAppPrice('kost', platform);
    const pRtrwnet = getAppPrice('rtrwnet', platform);
    const pOlahraga = getAppPrice('olahraga', platform);
    const pKoperasi = getAppPrice('koperasi', platform);
    const pGym = getAppPrice('gym', platform);
    const pWarga = getAppPrice('warga', platform);
    const pPetshop = getAppPrice('petshop', platform);
    const pUmroh = getAppPrice('umroh', platform);
    const pGereja = getAppPrice('gereja', platform);
    const pToko = getAppPrice('toko', platform);
    const pBengkel = getAppPrice('bengkel', platform);
    const pPercetakan = getAppPrice('percetakan', platform);
    const pLaundry = getAppPrice('laundry', platform);
    const pApotek = getAppPrice('apotek', platform);
    const pKlinik = getAppPrice('klinik', platform);
    const minPrice = Math.min(
      pSekolah,
      pBimbel,
      pPesantren,
      pPaud,
      pCuciMobil,
      pBarbershop,
      pServisHp,
      pRental,
      pTokoOnline,
      pUndangan,
      pHris,
      pEoffice,
      pCafeResto,
      pKost,
      pRtrwnet,
      pOlahraga,
      pKoperasi,
      pGym,
      pWarga,
      pPetshop,
      pUmroh,
      pGereja,
      pToko,
      pBengkel,
      pPercetakan,
      pLaundry,
      pApotek,
      pKlinik
    );
    const shortMin = minPrice >= 1000 && minPrice % 1000 === 0 ? `Rp ${minPrice / 1000}rb` : formatRp(minPrice);

    return [
      {
        id: 'wa',
        label: 'WhatsApp / Status WA',
        badge: 'Paling Ampuh Closing',
        text:
          `Masih catat kasir, surat-menyurat & arsip kantor, absensi & payroll karyawan, atau orderan usaha secara manual? 😅\n\n` +
          `Pakai *mdigi.my.id* aja — 18 Aplikasi E-Office, HRIS Payroll, Undangan Digital, Toko Online, Kasir POS, Jasa, Pendidikan & Pembukuan siap pakai mulai *${shortMin}/bulan*:\n` +
          `✅ E-Office Persuratan & Arsip Digital (Surat Masuk/Keluar, Disposisi, TTE QR Kop Surat, JRA & Notulen)!\n` +
          `✅ HRIS, Absensi GPS/Swafoto & Payroll Otomatis (BPJS + PPh 21 TER + Slip Gaji WA)!\n` +
          `✅ QRIS Dinamis *0% potongan* (uang 100% langsung masuk rekening sendiri)\n` +
          `✅ Cetak struk Bluetooth 58mm, kop surat A4, komisi karyawan, laba rugi & arus kas otomatis\n\n` +
          `Tersedia khusus untuk: *E-Office & Arsip, HRIS & Payroll, Undangan & Event, Toko Online UMKM, Cuci Mobil, Barbershop, Servis HP, Rental, Sekolah, Bimbel, Pesantren, PAUD, Apotek, Klinik/Bidan, Bengkel, Toko, Laundry & Percetakan*.\n\n` +
          `👇 Coba Demo Gratis langsung tanpa daftar & tanpa login:\n${shareUrl}`,
      },
      {
        id: 'fb',
        label: 'Facebook / Grup UMKM',
        badge: 'Cocok Share ke Grup',
        text:
          `[REKOMENDASI 18 APLIKASI E-OFFICE, HRIS PAYROLL, UNDANGAN DIGITAL, TOKO ONLINE, KASIR, JASA & PEMBUKUAN ANTI BONCOS]\n\n` +
          `Punya kantor/PT/CV/Instansi/Yayasan/UMKM, WO/Event, Toko Online, Cuci Mobil, Barbershop, Servis HP, Rental, Bengkel, Laundry, Percetakan, Toko, Apotek, Klinik/Bidan, atau Sekolah/Bimbel/Pesantren/PAUD?\n\n` +
          `Kenalan sama mdigi.my.id — aplikasi berbasis web (ringan di HP/laptop, tidak perlu instal aplikasi berat):\n` +
          `• E-Office Persuratan & Arsip Digital (Surat Masuk/Keluar, Disposisi, TTE QR Kop Surat, Arsip JRA & Notulen): ${formatRp(pEoffice)}/bln\n` +
          `• HRIS, Absensi GPS & Payroll UMKM (Swafoto, Cuti/Lembur, BPJS, PPh 21 TER & Slip Gaji WA): ${formatRp(pHris)}/bln\n` +
          `• Undangan & Event (Pernikahan & Resmi Instansi, Unduh Kartu Gambar PNG Anti-Phishing + QR Check-In): ${formatRp(pUndangan)}/bln\n` +
          `• Toko Online UMKM (Etalase Web, Auto-WebP ≤60 KB, Resi & Checkout WA): ${formatRp(pTokoOnline)}/bln\n` +
          `• Cuci Mobil & Motor (Antrean, Komisi Pencuci & Loyalitas 5x Gratis 1x): ${formatRp(pCuciMobil)}/bln\n` +
          `• Barbershop & Salon (Jasa + Produk, Komisi Capster & Booking): ${formatRp(pBarbershop)}/bln\n` +
          `• Servis HP & Elektronik (Tanda Terima IMEI, Sparepart & Garansi): ${formatRp(pServisHp)}/bln\n` +
          `• Rental & Sewa (Anti Double-Booking, Deposit & Denda Telat): ${formatRp(pRental)}/bln\n` +
          `• Sekolah, Bimbel, Pesantren & PAUD/Daycare: mulai ${formatRp(pSekolah)}/bln\n` +
          `• Toko, Bengkel, Percetakan, Laundry, Apotek & Klinik/Bidan: mulai ${formatRp(pToko)}/bln\n\n` +
          `Keunggulannya:\n` +
          `✔️ QRIS Dinamis 0% potongan — uang langsung masuk rekening Anda sendiri\n` +
          `✔️ Support printer Bluetooth 58mm, Kop Surat A4 + kirim nota/disposisi/slip gaji ke WA\n` +
          `✔️ Bisa langsung tes DEMO GRATIS sekarang tanpa login!\n\n` +
          `Cek & coba demonya di sini:\n${shareUrl}`,
      },
      {
        id: 'ig',
        label: 'Instagram / Threads',
        badge: 'Caption Feed & Reels',
        text:
          `E-Office persuratan & arsip, HRIS payroll, undangan digital, toko online, usaha jasa, retail & pendidikan makin rapi — mulai ${shortMin}/bulan aja! 🚀\n\n` +
          `Satu platform untuk tata naskah & TTE QR, absensi GPS/payroll PPh 21 TER, undangan kartu gambar PNG, toko online, kasir, cetak struk 58mm, sampai QRIS Dinamis 0% potongan.\n\n` +
          `18 pilihan aplikasi siap pakai:\n` +
          `🗂️ E-Office & Arsip · 💼 HRIS & Payroll · 💌 Undangan & Event · 🛍️ Toko Online · 🚗 Cuci Mobil · 💈 Barbershop · 📱 Servis HP · 🔑 Rental · 🎓 Sekolah · 📚 Bimbel · 🕌 Pesantren · 🧸 PAUD · 💊 Apotek · 🩺 Klinik · 🔧 Bengkel · 🛒 Toko · 🧺 Laundry · 🖨️ Percetakan\n\n` +
          `Coba Demo Gratis tanpa login di 👉 ${shareUrl}\n\n` +
          `#eofficeindonesia #arsipdigital #persuratandinas #aplikasihris #payrollumkm #undangandigital #tokoonlineumkm #aplikasikasir #mdigi`,
      },
      {
        id: 'x',
        label: 'X / Telegram',
        badge: 'Ringkas & Padat',
        text:
          `18 aplikasi E-Office persuratan & arsip JRA, HRIS absensi GPS & payroll PPh 21 TER, undangan digital, toko online UMKM, kasir, jasa & pendidikan siap pakai mulai ${shortMin}/bln (QRIS 0%). Coba demo gratis 👉 ${shareUrl}`,
      },
    ];
  }

  function openShareWebModal() {
    const platform = API.getPlatformConfig();
    const shareUrl = getPublicShareUrl();
    const presets = buildSocialSharePresets(platform, shareUrl);
    let activePresetId = presets[0].id;

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Bagikan mdigi.my.id ke Sosmed</h3>
            <p class="text-xs text-slate-500 mt-0.5">Teks promosi siap pakai untuk menarik calon pembeli di WhatsApp, Facebook, IG &amp; X.</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-6 space-y-4">
          <div class="flex flex-wrap gap-1.5" id="share-preset-tabs">
            ${presets
              .map(
                (p, idx) => `
              <button type="button" data-share-preset="${p.id}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                idx === 0
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }">
                ${escapeHtml(p.label)}
              </button>
            `
              )
              .join('')}
          </div>

          <div>
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <label for="share-caption-textarea" class="text-xs font-semibold text-slate-700">Teks Promosi (bisa diedit)</label>
              <span id="share-preset-badge" class="text-[11px] font-semibold text-emerald-700">${escapeHtml(presets[0].badge)}</span>
            </div>
            <textarea
              id="share-caption-textarea"
              rows="8"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            >${escapeHtml(presets[0].text)}</textarea>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="share-copy-text-btn" class="flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors">
              <i data-lucide="copy" class="w-4 h-4"></i>
              Salin Teks + Link
            </button>
            <button type="button" id="share-copy-link-btn" class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors">
              <i data-lucide="link-2" class="w-4 h-4"></i>
              Salin Link
            </button>
            ${
              typeof navigator !== 'undefined' && typeof navigator.share === 'function'
                ? `<button type="button" id="share-native-btn" class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors">
                    <i data-lucide="share-2" class="w-4 h-4"></i>
                    Bagikan
                  </button>`
                : ''
            }
          </div>

          <div class="pt-3 border-t border-slate-100">
            <div class="text-[11px] font-semibold text-slate-500 mb-2">Bagikan langsung ke platform:</div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <a id="share-direct-wa" href="#" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors">
                <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                WhatsApp
              </a>
              <a id="share-direct-fb" href="#" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold hover:bg-blue-100 transition-colors">
                <i data-lucide="facebook" class="w-3.5 h-3.5"></i>
                Facebook
              </a>
              <a id="share-direct-x" href="#" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-200 transition-colors">
                <i data-lucide="send" class="w-3.5 h-3.5"></i>
                X / Twitter
              </a>
              <a id="share-direct-tg" href="#" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-800 text-xs font-bold hover:bg-cyan-100 transition-colors">
                <i data-lucide="send" class="w-3.5 h-3.5"></i>
                Telegram
              </a>
            </div>
          </div>
        </div>
      </div>
    `);

    const ta = document.getElementById('share-caption-textarea');
    const badgeEl = document.getElementById('share-preset-badge');
    const waLink = document.getElementById('share-direct-wa');
    const fbLink = document.getElementById('share-direct-fb');
    const xLink = document.getElementById('share-direct-x');
    const tgLink = document.getElementById('share-direct-tg');

    const updateDirectLinks = () => {
      const currentText = (ta ? ta.value : presets[0].text) || '';
      if (waLink) waLink.href = 'https://wa.me/?text=' + encodeURIComponent(currentText);
      if (fbLink) {
        fbLink.href =
          'https://www.facebook.com/sharer/sharer.php?u=' +
          encodeURIComponent(shareUrl) +
          '&quote=' +
          encodeURIComponent(currentText);
      }
      if (xLink) {
        const shortTweet = currentText.length > 260 ? presets[3].text : currentText;
        xLink.href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shortTweet);
      }
      if (tgLink) {
        tgLink.href =
          'https://t.me/share/url?url=' +
          encodeURIComponent(shareUrl) +
          '&text=' +
          encodeURIComponent(currentText);
      }
    };

    updateDirectLinks();
    if (ta) ta.addEventListener('input', updateDirectLinks);

    document.querySelectorAll('[data-share-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activePresetId = btn.getAttribute('data-share-preset');
        const chosen = presets.find((p) => p.id === activePresetId) || presets[0];
        if (ta) ta.value = chosen.text;
        if (badgeEl) badgeEl.textContent = chosen.badge;
        document.querySelectorAll('[data-share-preset]').forEach((b) => {
          const isAct = b.getAttribute('data-share-preset') === activePresetId;
          b.className = `px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            isAct ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
          }`;
        });
        updateDirectLinks();
      });
    });

    const copyTextBtn = document.getElementById('share-copy-text-btn');
    if (copyTextBtn) {
      copyTextBtn.addEventListener('click', () => {
        copyTextToClipboard(ta ? ta.value : presets[0].text, 'Teks promosi & link berhasil disalin! Siap ditempel ke sosmed.');
      });
    }

    const copyLinkBtn = document.getElementById('share-copy-link-btn');
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener('click', () => {
        copyTextToClipboard(shareUrl, `Link disalin: ${shareUrl}`);
      });
    }

    const nativeBtn = document.getElementById('share-native-btn');
    if (nativeBtn && navigator.share) {
      nativeBtn.addEventListener('click', () => {
        navigator
          .share({
            title: 'Aplikasi Kasir & Pembukuan Mulai Rp 29rb/Bln — mdigi.my.id',
            text: ta ? ta.value : presets[0].text,
            url: shareUrl,
          })
          .catch(() => {});
      });
    }
  }

  const APP_SCRIPT_MAP = {
    sekolah: 'app-sekolah.js',
    bimbel: 'app-bimbel.js',
    pesantren: 'app-pesantren.js',
    paud: 'app-paud.js',
    cucimobil: 'app-cucimobil.js',
    barbershop: 'app-barbershop.js',
    servishp: 'app-servishp.js',
    rental: 'app-rental.js',
    tokoonline: 'app-tokoonline.js',
    undangan: 'app-undangan.js',
    hris: 'app-hris.js',
    eoffice: 'app-eoffice.js',
    caferesto: 'app-caferesto.js',
    kost: 'app-kost.js',
    rtrwnet: 'app-rtrwnet.js',
    olahraga: 'app-olahraga.js',
    koperasi: 'app-koperasi.js',
    gym: 'app-gym.js',
    warga: 'app-warga.js',
    petshop: 'app-petshop.js',
    umroh: 'app-umroh.js',
    gereja: 'app-gereja.js',
    percetakan: 'app-percetakan.js',
    laundry: 'app-laundry.js',
    apotek: 'app-apotek.js',
    klinik: 'app-klinik.js',
    bengkel: 'app-bengkel.js',
    toko: 'app-toko.js',
  };

  const MODULE_GLOBAL_CHECK = {
    'app-enterprise.js': () => Boolean(global.EnterpriseSuite),
    'app-whitelabel.js': () => Boolean(global.AppWhiteLabel),
    'app-sekolah.js': () => Boolean(global.AppSekolah),
    'app-bimbel.js': () => Boolean(global.AppBimbel),
    'app-pesantren.js': () => Boolean(global.AppPesantren),
    'app-paud.js': () => Boolean(global.AppPaud),
    'app-cucimobil.js': () => Boolean(global.AppCuciMobil),
    'app-barbershop.js': () => Boolean(global.AppBarbershop),
    'app-servishp.js': () => Boolean(global.AppServisHp),
    'app-rental.js': () => Boolean(global.AppRental),
    'app-tokoonline.js': () => Boolean(global.AppTokoOnline),
    'app-undangan.js': () => Boolean(global.AppUndangan),
    'app-hris.js': () => Boolean(global.AppHris),
    'app-eoffice.js': () => Boolean(global.AppEoffice),
    'app-caferesto.js': () => Boolean(global.AppCafeResto),
    'app-kost.js': () => Boolean(global.AppKost),
    'app-rtrwnet.js': () => Boolean(global.AppRtrwnet),
    'app-olahraga.js': () => Boolean(global.AppOlahraga),
    'app-koperasi.js': () => Boolean(global.AppKoperasi),
    'app-gym.js': () => Boolean(global.AppGym),
    'app-warga.js': () => Boolean(global.AppWarga),
    'app-petshop.js': () => Boolean(global.AppPetshop),
    'app-umroh.js': () => Boolean(global.AppUmroh),
    'app-gereja.js': () => Boolean(global.AppGereja),
    'app-percetakan.js': () => Boolean(global.AppPercetakan),
    'app-laundry.js': () => Boolean(global.AppLaundry),
    'app-apotek.js': () => Boolean(global.AppApotek),
    'app-klinik.js': () => Boolean(global.AppKlinik),
    'app-bengkel.js': () => Boolean(global.AppBengkel),
    'app-toko.js': () => Boolean(global.AppToko),
  };

  const INFLIGHT_MODULE_LOADS = {};

  function ensureScriptLoaded(fileName) {
    if (!fileName) return Promise.resolve(false);
    const checkFn = MODULE_GLOBAL_CHECK[fileName];
    if (checkFn && checkFn()) return Promise.resolve(true);
    if (INFLIGHT_MODULE_LOADS[fileName]) return INFLIGHT_MODULE_LOADS[fileName];

    const scriptBase = typeof global.__MDIGI_SCRIPT_BASE__ === 'string'
      ? global.__MDIGI_SCRIPT_BASE__
      : (typeof global.__MDIGI_APP_BASE__ === 'string' ? global.__MDIGI_APP_BASE__ : '');
    const rawCandidates = [
      `${scriptBase}/${fileName}`,
      `/${fileName}`,
      `/public/${fileName}`,
    ];
    const urls = [];
    rawCandidates.forEach((u) => {
      const normalized = u.replace(/\/{2,}/g, '/');
      if (/^\/[^/]/.test(normalized) && urls.indexOf(normalized) === -1) {
        urls.push(normalized);
      }
    });

    const p = new Promise((resolve) => {
      function purgeModuleCaches() {
        try {
          if (typeof caches !== 'undefined' && caches) {
            ['mdigi-app-modules-cache', 'mdigi-modules-v2-cache', 'mdigi-financial-exports-cache', 'mdigi-scripts-v2-cache'].forEach((n) => {
              caches.delete(n).catch(() => {});
            });
          }
        } catch (e) {}
      }

      function tryIdx(idx, canRetryBust) {
        if (idx >= urls.length) {
          delete INFLIGHT_MODULE_LOADS[fileName];
          resolve(false);
          return;
        }
        const baseUrl = urls[idx];
        const targetUrl = canRetryBust === false ? `${baseUrl}?_cb=${Date.now()}` : baseUrl;

        if (typeof fetch !== 'function') {
          const s = document.createElement('script');
          s.src = baseUrl;
          s.async = true;
          s.onload = () => {
            if (!checkFn || checkFn()) resolve(true);
            else tryIdx(idx + 1, true);
          };
          s.onerror = () => tryIdx(idx + 1, true);
          document.body.appendChild(s);
          return;
        }

        fetch(targetUrl, {
          credentials: 'same-origin',
          cache: canRetryBust === false ? 'reload' : 'default',
        })
          .then((res) => {
            if (!res || !res.ok) throw new Error('HTTP_' + (res ? res.status : 0));
            const ct = (res.headers && res.headers.get('content-type')) || '';
            return res.text().then((code) => ({ ct, code }));
          })
          .then(({ ct, code }) => {
            const trimmed = String(code || '').replace(/^\uFEFF/, '').trimStart();
            if (/text\/html/i.test(ct) || !trimmed || trimmed.startsWith('<')) {
              if (canRetryBust !== false) {
                purgeModuleCaches();
                tryIdx(idx, false);
                return;
              }
              tryIdx(idx + 1, true);
              return;
            }
            const s = document.createElement('script');
            s.textContent = `${code}\n//# sourceURL=${baseUrl}`;
            document.body.appendChild(s);
            if (!checkFn || checkFn()) {
              resolve(true);
            } else {
              tryIdx(idx + 1, true);
            }
          })
          .catch(() => {
            tryIdx(idx + 1, true);
          });
      }
      tryIdx(0, true);
    });

    INFLIGHT_MODULE_LOADS[fileName] = p;
    return p;
  }

  function ensureScriptsLoaded(fileNames) {
    return Promise.all((fileNames || []).map((f) => ensureScriptLoaded(f)));
  }

  function getAppScriptFile(appType) {
    return APP_SCRIPT_MAP[appType] || 'app-toko.js';
  }

  function getAppModule(appType) {
    if (appType === 'sekolah') return global.AppSekolah;
    if (appType === 'bimbel') return global.AppBimbel;
    if (appType === 'pesantren') return global.AppPesantren;
    if (appType === 'paud') return global.AppPaud;
    if (appType === 'cucimobil') return global.AppCuciMobil;
    if (appType === 'barbershop') return global.AppBarbershop;
    if (appType === 'servishp') return global.AppServisHp;
    if (appType === 'rental') return global.AppRental;
    if (appType === 'tokoonline') return global.AppTokoOnline;
    if (appType === 'undangan') return global.AppUndangan;
    if (appType === 'hris') return global.AppHris;
    if (appType === 'eoffice') return global.AppEoffice;
    if (appType === 'caferesto') return global.AppCafeResto;
    if (appType === 'kost') return global.AppKost;
    if (appType === 'rtrwnet') return global.AppRtrwnet;
    if (appType === 'olahraga') return global.AppOlahraga;
    if (appType === 'koperasi') return global.AppKoperasi;
    if (appType === 'gym') return global.AppGym;
    if (appType === 'warga') return global.AppWarga;
    if (appType === 'petshop') return global.AppPetshop;
    if (appType === 'umroh') return global.AppUmroh;
    if (appType === 'gereja') return global.AppGereja;
    if (appType === 'percetakan') return global.AppPercetakan;
    if (appType === 'laundry') return global.AppLaundry;
    if (appType === 'apotek') return global.AppApotek;
    if (appType === 'klinik') return global.AppKlinik;
    if (appType === 'bengkel') return global.AppBengkel;
    return global.AppToko;
  }

  function getDefaultRoleForApp(appType) {
    const meta = BUKAS_CONFIG.appMeta[appType] || BUKAS_CONFIG.appMeta.sekolah;
    return meta.roles[0].id;
  }

  function ensureValidRoleAndTab(tenant) {
    if (!tenant) return;
    const meta = BUKAS_CONFIG.appMeta[tenant.app_type] || BUKAS_CONFIG.appMeta.sekolah;
    const validRoles = meta.roles.map((r) => r.id);
    if (!validRoles.includes(STATE.role)) {
      STATE.role = validRoles[0];
    }
    const mod = getAppModule(tenant.app_type);
    if (mod && typeof mod.getNavItems === 'function') {
      const navItems = mod.getNavItems(STATE.role, tenant);
      const proIds =
        window.AppPowerTools && typeof window.AppPowerTools.getProNavItems === 'function'
          ? window.AppPowerTools.getProNavItems(tenant).map((n) => n.id)
          : [];
      const legacyProIds = window.AppPowerTools ? ['pro_hub', 'pro_shift', 'pro_debts', 'pro_loyalty', 'pro_tools'] : [];
      const validTabs = [...navItems.map((n) => n.id), ...proIds, ...legacyProIds];
      if (!validTabs.includes(STATE.activeTab)) {
        STATE.activeTab = validTabs[0] || 'dashboard';
      }
    }
  }

  /* ========================================================================
     1. STICKY SIMULATION TOP BAR
     ======================================================================== */
  function openResetDemoModal() {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Kosongkan Semua Data Transaksi?</h3>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-6 space-y-4">
          <p class="text-sm text-slate-600 leading-relaxed">Seluruh data tenant, pesanan masuk, mitra affiliate, komisi, lisensi white-label, dan statistik kunjungan akan dikosongkan menjadi <strong>0 / Rp 0</strong>. Akun Owner Super Admin tetap aktif dan aman.</p>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Batal</button>
            <button type="button" id="confirm-reset-demo-btn" class="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700">Ya, Kosongkan Data</button>
          </div>
        </div>
      </div>
    `);
    const confirmBtn = document.getElementById('confirm-reset-demo-btn');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Mengosongkan...';
        try {
          const isMySql = Boolean(window.CloudSync && typeof window.CloudSync.isMySQLActive === 'function' && window.CloudSync.isMySQLActive());
          if (window.CloudSync && typeof window.CloudSync.resetCleanServer === 'function') {
            const srvRes = await window.CloudSync.resetCleanServer();
            if (srvRes && !srvRes.ok) {
              confirmBtn.disabled = false;
              confirmBtn.textContent = 'Ya, Kosongkan Data';
              UI.toast(srvRes.error || 'Gagal mengosongkan database server.', 'error');
              return;
            }
          }
          API.resetDemo({ skipServerSync: isMySql });
          SESSION.tenantUsers = {};
          STATE.tenantId = '';
          STATE.activeTab = 'dashboard';
          STATE.activeRefCode = '';
          STATE.superAdminSearch = '';
          STATE.affiliateSearch = '';
          STATE.affiliateFilter = 'all';
          STATE.commissionFilter = 'all';
          STATE.commissionSourceFilter = 'all';
          syncUrlForState(true);
          UI.closeModal();
          UI.toast('Seluruh data transaksi, tenant, affiliate & pengunjung berhasil dikosongkan ke 0.', 'success');
          renderAll();
        } catch (err) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Ya, Kosongkan Data';
          UI.toast((err && err.message) || 'Terjadi kesalahan saat mengosongkan data.', 'error');
        }
      });
    }
  }

  function isAuthenticatedPlatformOwner() {
    return Boolean(SESSION.platformUser && SESSION.platformUser.role === 'owner');
  }

  function renderSimControls(bar, opts) {
    if (!bar) return;
    if (!isAuthenticatedPlatformOwner()) {
      bar.innerHTML = '';
      bar.classList.add('hidden');
      return;
    }
    const embedded = Boolean(opts && opts.embedded);
    bar.classList.remove('hidden');

    const tenants = API.getTenants();
    let activeTenant = tenants.find((t) => t.id === STATE.tenantId) || tenants[0];
    if (activeTenant) {
      STATE.tenantId = activeTenant.id;
    }

    const appMeta = activeTenant ? BUKAS_CONFIG.appMeta[activeTenant.app_type] : null;
    const roles = appMeta ? appMeta.roles : [];

    const wrapperCls = embedded
      ? 'bg-white text-slate-800 rounded-2xl border border-slate-200/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs'
      : 'max-w-7xl mx-auto px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs';

    const segWrapCls = embedded
      ? 'inline-flex items-center bg-slate-100 p-0.5 rounded-xl overflow-x-auto max-w-full'
      : 'inline-flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 overflow-x-auto max-w-full';

    const modeBtnCls = (isActive) =>
      embedded
        ? isActive
          ? 'bg-white text-emerald-700 shadow-sm font-bold'
          : 'text-slate-600 hover:text-slate-900 font-medium'
        : isActive
        ? 'bg-emerald-500 text-slate-950 font-semibold'
        : 'text-slate-300 hover:text-white font-semibold';

    const roleBtnCls = (isActive) =>
      embedded
        ? isActive
          ? 'bg-white text-slate-900 shadow-sm font-semibold'
          : 'text-slate-500 hover:text-slate-900 font-medium'
        : isActive
        ? 'bg-white text-slate-900 font-semibold'
        : 'text-slate-300 hover:text-white font-medium';

    const selectCls = embedded
      ? 'bg-slate-50 text-slate-800 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-[230px]'
      : 'bg-slate-800 text-white border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-[230px]';

    const resetBtnCls = embedded
      ? 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 font-medium'
      : 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0';

    bar.innerHTML = `
      <div class="${wrapperCls}">
        <div class="flex flex-wrap items-center gap-2">
          <span class="inline-flex items-center gap-1.5 ${embedded ? 'text-slate-500' : 'text-slate-300'} font-semibold pr-0.5 whitespace-nowrap">
            <i data-lucide="compass" class="w-3.5 h-3.5 text-emerald-600"></i>
            Pratinjau:
          </span>
          <div class="${segWrapCls}">
            <button type="button" data-sim-mode="admin" class="px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${modeBtnCls(STATE.mode === 'superadmin')}">
              Owner Center
            </button>
            <button type="button" data-sim-mode="landing" class="px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${modeBtnCls(STATE.mode === 'landing')}">
              Katalog Publik
            </button>
            <button type="button" data-sim-mode="tenant-login" class="px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${modeBtnCls(STATE.mode === 'tenant-login')}">
              Login Subdomain
            </button>
            <button type="button" data-sim-mode="tenant" class="px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${modeBtnCls(STATE.mode === 'tenant')}">
              Aplikasi Tenant
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          ${
            activeTenant
              ? `
              <label class="sr-only" for="sim-tenant-select">Pilih Subdomain Tenant</label>
              <select id="sim-tenant-select" class="${selectCls}">
                ${tenants
                  .map((t) => {
                    const st = getTenantStatus(t);
                    const statusTag =
                      st.code === 'expired'
                        ? 'Expired'
                        : st.code === 'suspended'
                        ? 'Dikunci'
                        : st.code === 'warning'
                        ? 'Sisa ' + st.days + ' hr'
                        : 'Aktif';
                    return `<option value="${t.id}" ${t.id === activeTenant.id ? 'selected' : ''}>${escapeHtml(t.subdomain)}.mdigi.my.id (${statusTag})</option>`;
                  })
                  .join('')}
              </select>
            `
              : ''
          }
          ${
            STATE.mode === 'superadmin'
              ? `
              <div class="${segWrapCls}">
                ${(BUKAS_CONFIG.platformRoles || [])
                  .map(
                    (r) => `
                  <button type="button" data-sim-platform-role="${r.id}" class="px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 ${roleBtnCls(STATE.platformRole === r.id)}">
                    ${escapeHtml(r.label)}
                  </button>`
                  )
                  .join('')}
              </div>
            `
              : STATE.mode === 'tenant' && activeTenant
              ? `
              <div class="${segWrapCls}">
                ${roles
                  .map(
                    (r) => `
                  <button type="button" data-sim-role="${r.id}" class="px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 ${roleBtnCls(STATE.role === r.id)}">
                    ${escapeHtml(r.label)}
                  </button>`
                  )
                  .join('')}
              </div>
            `
              : ''
          }
          <button type="button" id="sim-reset-btn" title="Kosongkan semua data transaksi, tenant & affiliate ke 0" class="${resetBtnCls}">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span class="hidden md:inline">Kosongkan Data</span>
          </button>
        </div>
      </div>
    `;

    bar.querySelectorAll('[data-sim-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-sim-mode');
        STATE.mobileNavOpen = false;
        if (nextMode === 'admin') {
          openPlatformAdmin();
          return;
        }
        if (nextMode === 'tenant-login') {
          const t = API.getTenant(STATE.tenantId) || API.getTenants()[0];
          if (!t) {
            UI.toast('Belum ada tenant terdaftar. Tambahkan tenant pertama terlebih dahulu.', 'info');
            return;
          }
          openTenantLogin(t.subdomain);
          return;
        }
        if (nextMode === 'tenant') {
          const t = API.getTenant(STATE.tenantId) || API.getTenants()[0];
          if (t) {
            openTenantDemo(t.id);
            return;
          }
          UI.toast('Belum ada tenant terdaftar. Tambahkan tenant pertama melalui tombol Tambah Tenant.', 'info');
          return;
        }
        STATE.requestedSubdomain = '';
        STATE.mode = 'landing';
        syncUrlForState(false);
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    const tenantSel = bar.querySelector('#sim-tenant-select');
    if (tenantSel) {
      tenantSel.addEventListener('change', () => {
        const nextTenant = API.getTenant(tenantSel.value);
        if (!nextTenant) return;
        STATE.tenantId = nextTenant.id;
        STATE.requestedSubdomain = nextTenant.subdomain;
        STATE.role = getDefaultRoleForApp(nextTenant.app_type);
        STATE.activeTab = 'dashboard';
        STATE.mobileNavOpen = false;
        if (STATE.mode === 'tenant') {
          ensureValidRoleAndTab(nextTenant);
        }
        if (STATE.mode !== 'superadmin') {
          syncUrlForState(false);
        }
        renderAll();
      });
    }

    bar.querySelectorAll('[data-sim-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextRole = btn.getAttribute('data-sim-role');
        STATE.role = nextRole;
        const t = API.getTenant(STATE.tenantId);
        ensureValidRoleAndTab(t);
        renderAll();
      });
    });

    bar.querySelectorAll('[data-sim-platform-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!isAuthenticatedPlatformOwner()) return;
        STATE.platformRole = btn.getAttribute('data-sim-platform-role') || 'owner';
        renderAll();
      });
    });

    const resetBtn = bar.querySelector('#sim-reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', openResetDemoModal);
    }
  }

  function renderSimTopbar() {
    const bar = document.getElementById('sim-topbar');
    if (!bar) return;

    const standaloneCfg = getStandaloneConfig();
    if (standaloneCfg) {
      if (standaloneCfg.isPreview) {
        bar.classList.remove('hidden');
        bar.innerHTML = `
          <div class="bg-slate-900 text-white border-b border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
              <span class="font-bold truncate">Preview Standalone White-Label: ${escapeHtml(standaloneCfg.brand_name)}</span>
              <span class="hidden sm:inline font-mono text-[11px] text-cyan-300">(${escapeHtml(getStandaloneDisplayHost(standaloneCfg))})</span>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" id="sim-wl-reset-key" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition-colors">Uji Layar Aktivasi</button>
              <button type="button" id="sim-wl-exit-preview" class="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors">Kembali ke SuperAdmin</button>
            </div>
          </div>
        `;
        const exitBtn = bar.querySelector('#sim-wl-exit-preview');
        if (exitBtn) exitBtn.addEventListener('click', exitStandalonePreview);
        const resetKeyBtn = bar.querySelector('#sim-wl-reset-key');
        if (resetKeyBtn) {
          resetKeyBtn.addEventListener('click', () => {
            saveStandaloneKeyCompat(standaloneCfg.license_id, '');
            renderAll();
          });
        }
        return;
      }
      bar.innerHTML = '';
      bar.classList.add('hidden');
      return;
    }

    // Never show simulation navbar above landing page, login pages, or for non-owner users.
    // Inside Super Admin Dashboard it is mounted inside the dashboard body (#owner-sim-toolbar).
    // Show top return bar ONLY when an authenticated Owner is inspecting a tenant/subdomain view.
    if (
      !isAuthenticatedPlatformOwner() ||
      (STATE.mode !== 'tenant' && STATE.mode !== 'tenant-login' && STATE.mode !== 'tenant-public')
    ) {
      bar.innerHTML = '';
      bar.classList.add('hidden');
      return;
    }

    renderSimControls(bar, { embedded: false });
  }

  /* ========================================================================
     2. BAGIAN A — LANDING PAGE PENAWARAN mdigi.my.id (TEMA TERANG BERSIH)
     ======================================================================== */
  function openLegalModal(initialTab) {
    const platform = API.getPlatformConfig();
    const brandName = platform.brand_name || 'mdigi.my.id';
    const ownerName = platform.owner_name || BUKAS_CONFIG.ownerName;
    const ownerWa = platform.owner_wa || BUKAS_CONFIG.ownerWa;
    const ownerEmail = platform.owner_email || 'halo@mdigi.my.id';
    let activeTab = ['terms', 'privacy', 'abuse'].includes(initialTab) ? initialTab : 'terms';

    const closeLegalOverlay = () => {
      const existing = document.getElementById('mdigi-legal-overlay');
      if (existing) existing.remove();
    };
    closeLegalOverlay();

    const overlay = document.createElement('div');
    overlay.id = 'mdigi-legal-overlay';
    overlay.className = 'fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto';

    const renderContent = () => {
      const termsHtml = `
        <div class="space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
          <div class="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-amber-950">
            <p class="font-bold">Pemberitahuan Mengikat secara Hukum</p>
            <p class="mt-1">Dengan mendaftar, mengakses, berlangganan, atau membeli lisensi aplikasi di <strong>${escapeHtml(brandName)}</strong>, Anda ("Pengguna") menyatakan telah membaca, memahami, dan menyetujui untuk terikat secara sah pada seluruh Syarat &amp; Ketentuan ini berdasarkan hukum Negara Kesatuan Republik Indonesia (Pasal 1320 &amp; 1338 KUHPerdata serta UU ITE).</p>
          </div>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 1 — Kedudukan Pengelola Platform (Safe Harbor)</h4>
            <p><strong>${escapeHtml(brandName)}</strong> ("Pengelola") bertindak semata-mata sebagai <strong>penyedia perangkat lunak dan infrastruktur teknologi informasi</strong> (baik layanan Cloud SaaS maupun paket Standalone White-Label). Pengelola <strong>BUKAN</strong> pihak dalam transaksi jual-beli, pembayaran, pelayanan kesehatan, kegiatan pendidikan, hubungan ketenagakerjaan, penerbitan surat resmi, maupun perikatan hukum apa pun antara Pengguna dengan pelanggan, siswa, santri, pasien, tamu, karyawan, atau pihak ketiga lainnya.</p>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 2 — Dasar Hukum Republik Indonesia</h4>
            <p>Syarat &amp; Ketentuan ini tunduk dan ditafsirkan berdasarkan peraturan perundang-undangan yang berlaku di Republik Indonesia, antara lain:</p>
            <ul class="list-disc pl-5 space-y-1">
              <li>UU No. 11 Tahun 2008 jo. UU No. 19 Tahun 2016 jo. UU No. 1 Tahun 2024 tentang Informasi dan Transaksi Elektronik (UU ITE);</li>
              <li>UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP);</li>
              <li>UU No. 28 Tahun 2014 tentang Hak Cipta;</li>
              <li>PP No. 71 Tahun 2019 tentang Penyelenggaraan Sistem dan Transaksi Elektronik (PP PSTE);</li>
              <li>Kitab Undang-Undang Hukum Perdata (KUHPerdata) dan Kitab Undang-Undang Hukum Pidana (KUHP).</li>
            </ul>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 3 — Larangan Penyalahgunaan &amp; Aktivitas Melanggar Hukum</h4>
            <p>Pengguna <strong>DILARANG KERAS</strong> menggunakan aplikasi, subdomain, etalase publik, undangan digital, pesan WhatsApp, notifikasi Web Push, QRIS, maupun fitur dokumen/surat untuk:</p>
            <ul class="list-disc pl-5 space-y-1">
              <li><strong>Penipuan &amp; Phishing:</strong> Menyebarkan informasi menyesatkan, situs/undangan tiruan, tautan phishing, file berbahaya/APK ilegal, penipuan jual-beli, investasi bodong, atau penggalangan dana ilegal (Pasal 28 ayat (1) UU ITE &amp; KUHP);</li>
              <li><strong>Barang &amp; Usaha Terlarang:</strong> Perjudian online, pencucian uang (TPPU), pinjaman online ilegal, penjualan narkotika, obat keras/terlarang tanpa izin edar BPOM &amp; kewenangan farmasi, senjata ilegal, konten pornografi, SARA, atau ujaran kebencian;</li>
              <li><strong>Pemalsuan Dokumen &amp; Identitas:</strong> Memalsukan surat dinas instansi pemerintah/swasta, memalsukan kop surat, nomor surat, tanda tangan pejabat/TTE QR, slip gaji, atau kwitansi resmi tanpa kewenangan sah;</li>
              <li><strong>Spam &amp; Gangguan Sistem:</strong> Mengirim pesan spam massal via WhatsApp/Web Push tanpa persetujuan penerima, meretas, menyuntikkan skrip berbahaya (XSS/SQLi), atau mengganggu stabilitas server.</li>
            </ul>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 4 — Pembatasan Tanggung Jawab QRIS, Medis, HRIS &amp; E-Office</h4>
            <ul class="list-disc pl-5 space-y-1">
              <li><strong>Pembayaran QRIS 0%:</strong> ${escapeHtml(brandName)} bukan Penyelenggara Jasa Pembayaran (PJP) dan tidak pernah menampung atau memotong dana pelanggan Pengguna. String QRIS diinput sendiri oleh Pengguna dari rekening miliknya; segala sengketa transaksi, kesalahan nominal, atau dugaan penipuan pembayaran sepenuhnya menjadi tanggung jawab Pengguna.</li>
              <li><strong>Klinik, Bidan &amp; Apotek:</strong> Fitur rekam medis ringan, resep, dan stok obat hanyalah alat bantu pencatatan administratif. Kebenaran diagnosa, tindakan medis, perizinan praktik (SIP/SIPA/SIA), dan kepatuhan regulasi Kemenkes/BPOM merupakan tanggung jawab mutlak pemilik fasilitas &amp; tenaga kesehatan.</li>
              <li><strong>HRIS, Payroll &amp; E-Office:</strong> Perhitungan BPJS/PPh 21 TER dan fitur TTE QR internal bersifat alat bantu operasional. Pelaporan pajak resmi ke DJP, kepatuhan hukum ketenagakerjaan, serta penggunaan sertifikat elektronik tersertifikasi (PSrE/BSrE) apabila diwajibkan undang-undang tetap menjadi kewajiban masing-masing perusahaan/instansi.</li>
            </ul>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 5 — Tanggung Jawab Penuh Pengguna &amp; Indemnifikasi</h4>
            <p>Segala konsekuensi hukum—baik <strong>perdata, pidana, maupun sanksi administratif</strong>—yang timbul akibat konten, data, transaksi, dokumen, atau penyalahgunaan aplikasi adalah <strong>tanggung jawab penuh dan tunggal Pengguna</strong>. Pengguna dengan ini <strong>membebaskan, melindungi, dan mengganti rugi (indemnify &amp; hold harmless)</strong> Pengelola, pemilik, pengembang, serta mitra ${escapeHtml(brandName)} dari segala tuntutan, gugatan, somasi, laporan kepolisian, denda, atau kerugian pihak ketiga mana pun.</p>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 6 — Hak Pemblokiran Sepihak &amp; Kerja Sama Penegak Hukum</h4>
            <p>Pengelola berhak <strong>sewaktu-waktu tanpa pemberitahuan sebelumnya dan tanpa kewajiban pengembalian dana (no refund)</strong> untuk menangguhkan, mengunci, mencabut lisensi, atau menghapus permanen akun/subdomain/konten yang terindikasi melanggar hukum atau merugikan masyarakat. Pengelola berhak penuh bekerja sama serta menyerahkan data pendaftaran dan log aktivitas kepada aparat penegak hukum Republik Indonesia (Kepolisian RI, Kejaksaan, Pengadilan, Kementerian Komdigi, OJK, PPATK) berdasarkan permintaan/ketentuan hukum yang sah.</p>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 7 — Hak Cipta &amp; Ketentuan Khusus Lisensi White-Label</h4>
            <ul class="list-disc pl-5 space-y-1">
              <li>Seluruh kode sumber, desain, dan sistem lisensi dilindungi <strong>UU No. 28 Tahun 2014 tentang Hak Cipta</strong>.</li>
              <li>Lisensi <strong>Standalone White-Label</strong> hanya berlaku untuk <strong>1 (satu) domain terikat</strong> sesuai sertifikat lisensi. Pembeli dilarang keras menggandakan ke domain lain tanpa izin, membajak/menghapus proteksi lisensi, melakukan <em>reverse engineering</em>, atau menjual kembali paket kode sumber kepada pihak ketiga.</li>
              <li>Pembeli White-Label yang mengoperasikan aplikasi di hosting dan domain miliknya sendiri bertindak secara <strong>100% mandiri</strong> sebagai Penyelenggara Sistem Elektronik dan Pengendali Data atas seluruh isi dan penggunaan situsnya, sehingga Pengelola terbebas sepenuhnya dari segala tanggung jawab atas operasional situs mandiri tersebut.</li>
            </ul>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 8 — Pembayaran, Non-Refund, Affiliate &amp; Penyelesaian Sengketa</h4>
            <ul class="list-disc pl-5 space-y-1">
              <li>Pembayaran langganan maupun pembelian lisensi White-Label bersifat <strong>final dan tidak dapat dikembalikan (non-refundable)</strong> karena fasilitas Demo Penuh telah disediakan gratis untuk diuji sebelum pembelian.</li>
              <li>Mitra Affiliate dilarang melakukan promosi menyesatkan, klaim palsu, spam, atau mencemarkan nama baik; pelanggaran berakibat pembatalan komisi dan pencabutan status mitra.</li>
              <li>Layanan disediakan sebagaimana adanya (<em>"as is"</em>). Pengelola dibebaskan dari tanggung jawab akibat keadaan kahar (<em>force majeure</em>), gangguan jaringan/WhatsApp/pihak ketiga, maupun kehilangan data karena kelalaian Pengguna tidak melakukan cadangan (Backup JSON/SQL).</li>
              <li>Sengketa diselesaikan terlebih dahulu secara musyawarah mufakat dalam 30 hari kalender; apabila tidak tercapai, diselesaikan menurut hukum Republik Indonesia melalui Pengadilan Negeri sesuai domisili hukum Pengelola.</li>
            </ul>
          </section>
        </div>
      `;

      const privacyHtml = `
        <div class="space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-slate-800">
            <p class="font-bold">Kepatuhan UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP)</p>
            <p class="mt-1">Kebijakan ini menjelaskan pembagian peran Pengendali Data dan Pemroses Data guna melindungi privasi sekaligus memperjelas batas tanggung jawab hukum antara Pengelola dan Pengguna.</p>
          </div>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">1. Pengguna sebagai Pengendali Data Pribadi</h4>
            <p>Untuk seluruh data pelanggan, siswa, santri, pasien, tamu undangan, karyawan (termasuk NIK, GPS absensi, swafoto, dan slip gaji), maupun surat/arsip yang dimasukkan ke dalam aplikasi, <strong>Pengguna (Tenant / Pembeli White-Label) adalah Pengendali Data Pribadi</strong> yang sah menurut UU PDP. Pengguna wajib memastikan telah memperoleh persetujuan sah dari subjek data terkait sebelum mengumpulkan dan mengolah data tersebut.</p>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">2. Data yang Diproses untuk Operasional</h4>
            <ul class="list-disc pl-5 space-y-1">
              <li><strong>Data Pendaftaran Akun/Lisensi:</strong> Nama usaha/instansi, nama PIC, nomor WhatsApp aktif, domain/subdomain, dan riwayat pembayaran langganan/lisensi.</li>
              <li><strong>Notifikasi PWA &amp; Web Push:</strong> Apabila Pengguna mengaktifkan notifikasi perangkat, browser menyimpan izin lokal dan (jika server Web Push dikonfigurasi) token langganan push endpoint untuk mengirim pemberitahuan operasional. Pengguna dapat menonaktifkannya kapan saja dari Pusat Notifikasi atau pengaturan browser.</li>
              <li><strong>Penyimpanan Lokal &amp; Offline Cache:</strong> Fitur offline PWA menyimpan salinan cache aman di perangkat Pengguna agar laporan keuangan tetap dapat diakses saat sinyal terputus.</li>
            </ul>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">3. Kewajiban Keamanan Akun &amp; Backup Mandiri</h4>
            <p>Pengguna bertanggung jawab penuh menjaga kerahasiaan username, kata sandi (PBKDF2-SHA256), kunci lisensi, serta pembatasan hak akses staf (Multi-Role RBAC). Pengguna wajib mengunduh cadangan data berkala (Backup JSON / SQL). Pengelola tidak bertanggung jawab atas kebocoran atau kehilangan data akibat perangkat tidak aman, sandi lemah/dibagikan, atau penghapusan data browser oleh Pengguna.</p>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">4. Pengungkapan Data atas Perintah Hukum</h4>
            <p>Pengelola tidak menjual data Pengguna kepada pihak ketiga. Namun, Pengelola berhak mengungkapkan data identitas pendaftar dan catatan transaksi/lisensi apabila diwajibkan oleh perintah hukum, penetapan pengadilan, atau permintaan resmi aparat penegak hukum Republik Indonesia dalam penanganan dugaan tindak pidana atau penyalahgunaan sistem.</p>
          </section>
        </div>
      `;

      const abuseHtml = `
        <div class="space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
          <div class="rounded-xl bg-rose-50 border border-rose-200 p-4 text-rose-950 space-y-1.5">
            <p class="font-bold">Mekanisme Notice &amp; Takedown (Pelaporan Penyalahgunaan)</p>
            <p>Sesuai prinsip tata kelola Sistem Elektronik (PP No. 71 Tahun 2019 &amp; UU ITE), <strong>${escapeHtml(brandName)}</strong> menindak tegas setiap akun atau subdomain yang disalahgunakan untuk penipuan, phishing, pemalsuan surat/identitas, transaksi ilegal, maupun pelanggaran hak cipta.</p>
          </div>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Cara Melaporkan Pelanggaran</h4>
            <p>Jika Anda menemukan subdomain di <span class="font-mono font-semibold">*.mdigi.my.id</span> yang diduga melanggar hukum atau merugikan pihak lain, harap kirimkan laporan tertulis dilengkapi:</p>
            <ul class="list-disc pl-5 space-y-1">
              <li>Alamat URL / subdomain yang dilaporkan;</li>
              <li>Kronologi singkat dan jenis pelanggaran (penipuan, phishing, konten ilegal, pemalsuan dokumen, dsb.);</li>
              <li>Bukti pendukung (tangkapan layar, bukti transfer, atau nomor laporan polisi jika ada);</li>
              <li>Identitas dan kontak pelapor yang dapat diverifikasi.</li>
            </ul>
          </section>

          <section class="space-y-1.5">
            <h4 class="font-display font-bold text-sm text-slate-900">Tindakan Cepat Pengelola</h4>
            <p>Setelah menerima laporan dengan bukti yang cukup, Pengelola akan melakukan verifikasi dan berhak segera <strong>membekukan/menghapus akses subdomain</strong> terkait serta mendokumentasikan data pelanggar untuk keperluan tindak lanjut aparat penegak hukum.</p>
            <p class="text-slate-500">Kontak Resmi Pengaduan: Email <span class="font-mono text-slate-800">${escapeHtml(ownerEmail)}</span> atau WhatsApp Admin <span class="font-mono text-slate-800">+${escapeHtml(ownerWa)}</span>.</p>
          </section>

          <div class="pt-1">
            <button type="button" id="legal-report-abuse-wa-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs sm:text-sm font-bold hover:bg-rose-700 transition-colors">
              <i data-lucide="flag" class="w-4 h-4"></i>
              Laporkan Penyalahgunaan via WhatsApp
            </button>
          </div>
        </div>
      `;

      overlay.innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-auto flex flex-col max-h-[88vh]">
          <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
            <div>
              <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Perlindungan Hukum · Hukum Republik Indonesia</div>
              <h3 class="font-display font-extrabold text-base sm:text-lg text-slate-900 mt-0.5">Syarat &amp; Ketentuan Layanan ${escapeHtml(brandName)}</h3>
              <p class="text-xs text-slate-500 mt-0.5">Berlaku untuk seluruh Pengguna SaaS, Pembeli Lisensi White-Label &amp; Mitra Affiliate · Pembaruan 2026</p>
            </div>
            <button type="button" id="legal-overlay-close-x" class="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="px-5 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
            ${[
              { id: 'terms', label: 'Syarat & Ketentuan (8 Pasal)' },
              { id: 'privacy', label: 'Kebijakan Privasi (UU PDP)' },
              { id: 'abuse', label: 'Laporkan Penyalahgunaan' },
            ]
              .map(
                (t) => `
              <button type="button" data-legal-tab="${t.id}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }">${t.label}</button>`
              )
              .join('')}
          </div>

          <div class="p-5 sm:p-6 overflow-y-auto flex-1">
            ${activeTab === 'terms' ? termsHtml : activeTab === 'privacy' ? privacyHtml : abuseHtml}
          </div>

          <div class="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span class="text-[11px] text-slate-500">Pengelola: ${escapeHtml(ownerName)} · ${escapeHtml(brandName)}</span>
            <button type="button" id="legal-overlay-close-btn" class="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors">
              Saya Mengerti &amp; Tutup
            </button>
          </div>
        </div>
      `;

      overlay.querySelectorAll('[data-legal-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeTab = btn.getAttribute('data-legal-tab') || 'terms';
          renderContent();
        });
      });

      const closeX = overlay.querySelector('#legal-overlay-close-x');
      if (closeX) closeX.addEventListener('click', closeLegalOverlay);
      const closeBtn = overlay.querySelector('#legal-overlay-close-btn');
      if (closeBtn) closeBtn.addEventListener('click', closeLegalOverlay);

      const abuseBtn = overlay.querySelector('#legal-report-abuse-wa-btn');
      if (abuseBtn) {
        abuseBtn.addEventListener('click', () => {
          closeLegalOverlay();
          UI.openWaModal({
            phone: ownerWa,
            recipientName: ownerName,
            title: 'Laporan Penyalahgunaan (Abuse Report) — ' + brandName,
            message: [
              `Halo Admin *${brandName}*, saya ingin melaporkan dugaan penyalahgunaan layanan (Notice & Takedown):`,
              '',
              '• URL / Subdomain terlapor: ',
              '• Jenis pelanggaran (Penipuan / Phishing / Pemalsuan / Konten Ilegal): ',
              '• Kronologi & bukti singkat: ',
              '• Nama & Kontak Pelapor: ',
              '',
              'Mohon segera ditinjau dan ditindaklanjuti. Terima kasih.',
            ].join('\n'),
          });
        });
      }

      refreshIcons();
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeLegalOverlay();
    });

    document.body.appendChild(overlay);
    renderContent();
  }
  window.openMdigiLegalModal = openLegalModal;

  function openPlanOrderModal(appType, planObj) {
    const platform = API.getPlatformConfig();
    const monthlyPrice = getAppPrice(appType, platform);
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const savedMonths = Math.max(0, 12 - yearlyMonths);
    const appLabel = (BUKAS_CONFIG.appMeta[appType] || {}).label || appType;
    const isAnnual = STATE.pricingAnnual;
    const totalAmount = isAnnual ? monthlyPrice * yearlyMonths : monthlyPrice;
    const unitSuffix = isAnnual ? '/tahun' : '/bulan';
    const periodLabel = isAnnual
      ? `Tahunan (Bayar ${yearlyMonths} bln${savedMonths > 0 ? ', Hemat ' + savedMonths + ' bln' : ''})`
      : 'Bulanan';
    const totalPriceText = formatRp(totalAmount) + unitSuffix;
    const initialRef = STATE.activeRefCode || '';
    const initialAff = initialRef ? API.getAffiliateByCode(initialRef) : null;

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Langganan ${escapeHtml(appLabel)}</h3>
            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(planObj.limit)} · ${escapeHtml(totalPriceText)}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <form id="landing-order-form" class="p-6 space-y-4">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
            <div class="flex justify-between"><span class="text-slate-500">Aplikasi</span><span class="font-semibold text-slate-900">${escapeHtml(appLabel)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Akses Fitur</span><span class="font-semibold text-slate-900">${escapeHtml(planObj.limit)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Periode</span><span class="font-semibold text-slate-900">${escapeHtml(periodLabel)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Kode Unik Identifikasi</span><span class="font-mono font-semibold text-amber-700">Otomatis (+Rp 101–999)</span></div>
            <div class="border-t border-slate-200 pt-2 mt-1.5 flex justify-between items-baseline">
              <span class="text-slate-800 font-bold">Harga Paket</span>
              <span class="font-mono text-base font-extrabold text-orange-600 tabular-nums">${escapeHtml(totalPriceText)}</span>
            </div>
            <div class="text-[11px] text-slate-500 leading-snug">3 digit kode unik ditambahkan otomatis saat pesanan dibuat agar transfer/QRIS Anda langsung dikenali Admin.</div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Usaha / Sekolah / Klinik</label>
            <input type="text" name="business_name" required placeholder="Contoh: SDIT Harapan Bangsa / Toko Maju Jaya" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif Anda</label>
            <input type="tel" name="customer_wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral / Affiliate (Opsional)</label>
            <input type="text" id="order-ref-input" name="ref_code" value="${escapeHtml(initialRef)}" placeholder="Contoh: RIZKYPRO" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-orange-500" />
            <div id="order-ref-hint" class="text-[11px] mt-1 ${initialAff ? 'text-emerald-700 font-medium' : 'text-slate-500'}">
              ${initialAff ? `Mitra terverifikasi: ${escapeHtml(initialAff.name)} (${escapeHtml(initialAff.code)})` : 'Kosongkan jika mendaftar langsung tanpa kode mitra.'}
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Singkat (Opsional)</label>
            <input type="text" name="note" placeholder="Misal: ingin aktif hari ini / tanya migrasi data" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>

          <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input type="checkbox" id="order-agree-terms" name="agree_terms" required class="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500 shrink-0" />
            <span class="text-[11px] text-slate-600 leading-relaxed">
              Saya menyatakan data di atas benar dan menyetujui
              <button type="button" data-open-legal="terms" class="font-semibold text-orange-700 hover:underline">Syarat &amp; Ketentuan</button>
              serta
              <button type="button" data-open-legal="privacy" class="font-semibold text-orange-700 hover:underline">Kebijakan Privasi (UU PDP)</button>,
              termasuk bertanggung jawab penuh atas penggunaan akun sesuai hukum RI.
            </span>
          </label>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button type="button" id="order-pay-qris-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-orange-200 bg-orange-50 text-orange-800 text-xs sm:text-sm font-bold hover:bg-orange-100 transition-colors">
              <i data-lucide="qr-code" class="w-4 h-4 text-orange-600"></i>
              Bayar QRIS
            </button>
            <button type="submit" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors">
              <i data-lucide="message-circle" class="w-4 h-4"></i>
              Order via WhatsApp
            </button>
          </div>
        </form>
      </div>
    `);

    const refInput = document.getElementById('order-ref-input');
    const refHint = document.getElementById('order-ref-hint');
    if (refInput && refHint) {
      refInput.addEventListener('input', () => {
        const val = refInput.value.trim().toUpperCase();
        if (!val) {
          refHint.className = 'text-[11px] mt-1 text-slate-500';
          refHint.textContent = 'Kosongkan jika mendaftar langsung tanpa kode mitra.';
          return;
        }
        const matched = API.getAffiliateByCode(val);
        if (matched && matched.status === 'active') {
          refHint.className = 'text-[11px] mt-1 text-emerald-700 font-medium';
          refHint.textContent = `Mitra terverifikasi: ${matched.name} (${matched.code})`;
        } else {
          refHint.className = 'text-[11px] mt-1 text-amber-600';
          refHint.textContent = 'Kode referral belum terdaftar atau nonaktif.';
        }
      });
    }

    const buildOrderWaMessage = (biz, wa, refCode, note, pricing) => {
      const refAff = refCode ? API.getAffiliateByCode(refCode) : null;
      const uCode = pricing && Number(pricing.uniqueCode) > 0 ? Number(pricing.uniqueCode) : 0;
      const exactTotal = pricing && Number(pricing.finalAmount) > 0 ? Number(pricing.finalAmount) : totalAmount + uCode;
      return [
        'Halo Admin *mdigi.my.id*, saya ingin mendaftar langganan:',
        '',
        biz ? `• Nama Usaha/Sekolah: *${biz}*` : '',
        `• Aplikasi: *${appLabel}* (${planObj.limit})`,
        `• Periode: ${periodLabel}`,
        `• Harga Paket: ${totalPriceText}`,
        uCode > 0 ? `• Kode Unik Pembayaran: *+${uCode}*` : '',
        `• Total Bayar Exact: *${formatRp(exactTotal)}*`,
        wa ? `• No. WA PIC: ${wa}` : '',
        refCode ? `• Kode Affiliate: *${refCode}*${refAff ? ' (' + refAff.name + ')' : ''}` : '',
        note ? `• Catatan: ${note}` : '',
        '• Persetujuan: Menyetujui Syarat & Ketentuan Layanan serta Kebijakan Privasi mdigi.my.id',
        '',
        uCode > 0
          ? `Mohon dibantu aktivasi subdomain mdigi.my.id (nominal transfer/QRIS sesuai kode unik *+${uCode}*). Terima kasih!`
          : 'Mohon dibantu aktivasi subdomain mdigi.my.id. Terima kasih!',
      ]
        .filter(Boolean)
        .join('\n');
    };

    const form = document.getElementById('landing-order-form');
    if (form) {
      form.querySelectorAll('[data-open-legal]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          openLegalModal(btn.getAttribute('data-open-legal') || 'terms');
        });
      });
    }

    const qrisBtn = document.getElementById('order-pay-qris-btn');
    if (qrisBtn && form) {
      qrisBtn.addEventListener('click', async () => {
        if (typeof form.reportValidity === 'function' && !form.reportValidity()) {
          return;
        }
        const agreeBox = document.getElementById('order-agree-terms');
        if (agreeBox && !agreeBox.checked) {
          UI.toast('Harap centang persetujuan Syarat & Ketentuan terlebih dahulu.', 'warning');
          agreeBox.focus();
          return;
        }
        const fd = new FormData(form);
        const biz = String(fd.get('business_name') || '').trim();
        const wa = String(fd.get('customer_wa') || '').trim();
        if (!biz || !wa) {
          UI.toast('Isi nama usaha dan nomor WhatsApp aktif terlebih dahulu sebelum bayar QRIS.', 'warning');
          return;
        }
        const refCode = String(fd.get('ref_code') || '').trim().toUpperCase();
        const note = String(fd.get('note') || '').trim();
        let orderCode = '';
        let uniqueCode = totalAmount > 0 ? generateFallbackUniqueCode() : 0;
        let finalAmount = totalAmount + uniqueCode;
        if (window.CloudSync && typeof window.CloudSync.submitOrder === 'function') {
          const saved = await window.CloudSync.submitOrder({
            order_type: 'subscription',
            app_type: appType,
            plan_period: isAnnual ? 'annual' : 'monthly',
            license_qty: 1,
            base_amount: totalAmount,
            amount: totalAmount,
            business_name: biz,
            customer_name: biz,
            customer_wa: wa,
            ref_code: refCode,
            note,
            payment_method: 'qris',
          });
          if (saved && saved.order_code) orderCode = saved.order_code;
          if (saved && Number(saved.unique_code) > 0) uniqueCode = Number(saved.unique_code);
          if (saved && Number(saved.total_amount) > 0) finalAmount = Number(saved.total_amount);
          else finalAmount = totalAmount + uniqueCode;
        }
        const waMsg = (orderCode ? `Kode Pesanan: *${orderCode}*\n` : '') + buildOrderWaMessage(biz, wa, refCode, note, { uniqueCode, finalAmount });
        UI.closeModal();
        if (orderCode) UI.toast(`Pesanan ${orderCode} tercatat (Kode Unik +${uniqueCode}). Silakan bayar via QRIS.`, 'success');
        UI.openQrisModal({
          title: `QRIS Langganan — ${appLabel}`,
          subtitle: `${orderCode ? orderCode + ' · ' : ''}${periodLabel}${biz ? ' · ' + biz : ''}`,
          merchantName: platform.owner_name || BUKAS_CONFIG.ownerName,
          staticQris: platform.owner_qris_static,
          baseAmount: totalAmount,
          uniqueCode,
          amount: finalAmount,
          taxBreakdown: null,
          waPhone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          waName: platform.owner_name || BUKAS_CONFIG.ownerName,
          waMessage: waMsg,
        });
      });
    }

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const agreeBox = document.getElementById('order-agree-terms');
        if (agreeBox && !agreeBox.checked) {
          UI.toast('Harap centang persetujuan Syarat & Ketentuan terlebih dahulu.', 'warning');
          return;
        }
        const fd = new FormData(form);
        const biz = String(fd.get('business_name') || '').trim();
        const wa = String(fd.get('customer_wa') || '').trim();
        const refCode = String(fd.get('ref_code') || '').trim().toUpperCase();
        const note = String(fd.get('note') || '').trim();
        let orderCode = '';
        let uniqueCode = totalAmount > 0 ? generateFallbackUniqueCode() : 0;
        let finalAmount = totalAmount + uniqueCode;
        if (window.CloudSync && typeof window.CloudSync.submitOrder === 'function' && biz && wa) {
          const saved = await window.CloudSync.submitOrder({
            order_type: 'subscription',
            app_type: appType,
            plan_period: isAnnual ? 'annual' : 'monthly',
            license_qty: 1,
            base_amount: totalAmount,
            amount: totalAmount,
            business_name: biz,
            customer_name: biz,
            customer_wa: wa,
            ref_code: refCode,
            note,
            payment_method: 'wa_manual',
          });
          if (saved && saved.order_code) orderCode = saved.order_code;
          if (saved && Number(saved.unique_code) > 0) uniqueCode = Number(saved.unique_code);
          if (saved && Number(saved.total_amount) > 0) finalAmount = Number(saved.total_amount);
          else finalAmount = totalAmount + uniqueCode;
        }
        const waMsg = (orderCode ? `Kode Pesanan: *${orderCode}*\n` : '') + buildOrderWaMessage(biz, wa, refCode, note, { uniqueCode, finalAmount });
        UI.closeModal();
        if (orderCode) UI.toast(`Pesanan ${orderCode} berhasil dicatat (Kode Unik +${uniqueCode}).`, 'success');
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Konfirmasi Langganan ' + (platform.brand_name || 'mdigi.my.id'),
          message: waMsg,
        });
      });
    }
  }

  function openBuyoutOrderModal(appType) {
    const platform = API.getPlatformConfig();
    const meta = BUKAS_CONFIG.appMeta[appType] || BUKAS_CONFIG.appMeta.sekolah;
    const plan = BUKAS_CONFIG.pricing[appType] || BUKAS_CONFIG.pricing.sekolah;
    const unitPrice = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(appType, platform) : 199000;
    const initialRef = STATE.activeRefCode || '';
    const initialAff = initialRef ? API.getAffiliateByCode(initialRef) : null;

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-orange-600">Beli Aplikasi · Tanpa Langganan</div>
            <h3 class="font-display font-bold text-base text-slate-900 mt-0.5">Lisensi White-Label ${escapeHtml(meta.label)}</h3>
            <p class="text-xs text-slate-600 mt-0.5"><strong class="font-mono text-base font-extrabold text-orange-600 tabular-nums">${formatRp(unitPrice)}</strong> / lisensi domain · Aktif selamanya</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="buyout-order-form" class="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div class="rounded-xl bg-orange-50/70 border border-orange-200 p-3.5 text-xs text-orange-950 space-y-1.5">
            <div class="font-bold flex items-center gap-1.5">
              <i data-lucide="shield-check" class="w-4 h-4 text-orange-600 shrink-0"></i>
              <span>Yang Anda Dapatkan (1x Bayar, Tanpa Biaya Bulanan):</span>
            </div>
            <ul class="space-y-1 text-orange-900/90 pl-5 list-disc">
              <li>Paket Standalone ZIP khusus <strong>${escapeHtml(meta.short)}</strong> siap unggah ke cPanel / Cloudflare Pages.</li>
              <li>100% <strong>White-Label</strong> memakai logo, nama usaha &amp; domain Anda sendiri tanpa branding mdigi.my.id.</li>
              <li>Kunci aktivasi lisensi resmi (tanda tangan digital) berlaku permanen untuk domain pilihan Anda.</li>
            </ul>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Merek / Usaha White-Label</label>
              <input type="text" name="brand_name" required placeholder="Contoh: Kasir Apotek Sehat" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Domain Tujuan Lisensi</label>
              <input type="text" name="target_domain" required placeholder="kasir.usahasaya.com" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-500" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pemesan / PIC</label>
              <input type="text" name="buyer_name" required placeholder="Nama lengkap Anda" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif</label>
              <input type="tel" name="buyer_wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-500" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jumlah Lisensi (Domain)</label>
              <input type="number" id="buyout-qty-input" name="license_qty" min="1" max="50" value="1" required class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral (Opsional)</label>
              <input type="text" name="ref_code" value="${escapeHtml(initialRef)}" placeholder="Misal: RIZKYPRO" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-orange-500" />
              ${initialAff ? `<div class="text-[11px] text-emerald-700 mt-0.5">Mitra: ${escapeHtml(initialAff.name)}</div>` : ''}
            </div>
          </div>

          <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
            <div class="flex items-center justify-between text-slate-600">
              <span>Harga per Lisensi (${escapeHtml(meta.short)})</span>
              <span class="font-mono text-sm font-bold text-slate-900 tabular-nums">${formatRp(unitPrice)}</span>
            </div>
            <div id="buyout-subtotal-row" class="flex items-center justify-between text-slate-600">
              <span>Jumlah (<span id="buyout-qty-label">1</span> lisensi · ${escapeHtml(plan.limit)})</span>
              <span id="buyout-subtotal-val" class="font-mono font-semibold text-slate-900 tabular-nums">${formatRp(unitPrice)}</span>
            </div>
            <div class="flex items-center justify-between text-slate-600">
              <span>Kode Unik Identifikasi</span>
              <span class="font-mono font-semibold text-amber-700">Otomatis (+Rp 101–999)</span>
            </div>
            <div class="pt-2.5 border-t border-slate-200 flex items-baseline justify-between">
              <span class="font-bold text-slate-900 text-sm">Subtotal Lisensi</span>
              <span id="buyout-total-val" class="font-mono text-2xl font-extrabold text-orange-600 tabular-nums">${formatRp(unitPrice)}</span>
            </div>
            <div class="text-[11px] text-slate-500 leading-snug">3 digit kode unik ditambahkan otomatis saat pemesanan agar pembayaran langsung dikenali Admin.</div>
          </div>

          <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input type="checkbox" id="buyout-agree-terms" name="agree_terms" required class="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500 shrink-0" />
            <span class="text-[11px] text-slate-600 leading-relaxed">
              Saya menyetujui
              <button type="button" data-open-legal="terms" class="font-semibold text-orange-700 hover:underline">Syarat &amp; Ketentuan Lisensi White-Label</button>
              (1 lisensi = 1 domain, dilarang membajak/menjual ulang kode, serta bertanggung jawab penuh secara hukum atas operasional domain mandiri saya).
            </span>
          </label>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="button" id="buyout-pay-qris-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-orange-200 bg-orange-50 text-orange-800 text-xs sm:text-sm font-bold hover:bg-orange-100 transition-colors">
              <i data-lucide="qr-code" class="w-4 h-4 text-orange-600"></i>
              Bayar QRIS
            </button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm">
              <i data-lucide="message-circle" class="w-4 h-4"></i>
              Pesan Lisensi via WhatsApp
            </button>
          </div>
        </form>
      </div>
    `);

    const qtyInput = document.getElementById('buyout-qty-input');
    const qtyLabel = document.getElementById('buyout-qty-label');
    const subVal = document.getElementById('buyout-subtotal-val');
    const totVal = document.getElementById('buyout-total-val');

    const updateTotals = () => {
      const q = Math.min(50, Math.max(1, Math.round(Number(qtyInput && qtyInput.value) || 1)));
      const total = unitPrice * q;
      if (qtyLabel) qtyLabel.textContent = String(q);
      if (subVal) subVal.textContent = formatRp(total);
      if (totVal) totVal.textContent = formatRp(total);
    };
    if (qtyInput) qtyInput.addEventListener('input', updateTotals);

    const buildBuyoutWaMessage = (orderCode, brandName, targetDomain, buyerName, buyerWa, qty, baseTotal, refCode, uniqueCode, finalTotal) => {
      const uCode = Number(uniqueCode) > 0 ? Number(uniqueCode) : 0;
      const exactTotal = Number(finalTotal) > 0 ? Number(finalTotal) : baseTotal + uCode;
      return [
        'Halo Admin *mdigi.my.id*, saya ingin memesan *Paket Beli Aplikasi / White-Label (Tanpa Langganan)*:',
        orderCode ? `• Kode Pesanan: *${orderCode}*` : '',
        '',
        `• Aplikasi: *${meta.label}*`,
        `• Tipe Paket: *Standalone White-Label (Beli Aplikasi / Lifetime)*`,
        `• Harga per Lisensi: ${formatRp(unitPrice)} × ${qty} lisensi = ${formatRp(baseTotal)}`,
        uCode > 0 ? `• Kode Unik Pembayaran: *+${uCode}*` : '',
        `• Total Sekali Bayar Exact: *${formatRp(exactTotal)}*`,
        `• Nama Merek / Usaha: *${brandName}*`,
        `• Domain Tujuan: *${targetDomain}*`,
        `• Pemesan: ${buyerName} (${buyerWa})`,
        refCode ? `• Kode Referral: ${refCode}` : '',
        '• Persetujuan: Menyetujui Syarat & Ketentuan Lisensi White-Label mdigi.my.id (Hukum RI)',
        '',
        uCode > 0
          ? `Mohon info pembayaran & penerbitan paket ZIP + kunci lisensi resminya (kode unik transfer/QRIS *+${uCode}*). Terima kasih!`
          : 'Mohon info pembayaran & penerbitan paket ZIP + kunci lisensi resminya. Terima kasih!',
      ]
        .filter(Boolean)
        .join('\n');
    };

    const form = document.getElementById('buyout-order-form');
    if (form) {
      form.querySelectorAll('[data-open-legal]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          openLegalModal(btn.getAttribute('data-open-legal') || 'terms');
        });
      });

      const buyoutQrisBtn = document.getElementById('buyout-pay-qris-btn');
      if (buyoutQrisBtn) {
        buyoutQrisBtn.addEventListener('click', async () => {
          if (typeof form.reportValidity === 'function' && !form.reportValidity()) {
            return;
          }
          const agreeBox = document.getElementById('buyout-agree-terms');
          if (agreeBox && !agreeBox.checked) {
            UI.toast('Harap centang persetujuan Syarat & Ketentuan Lisensi terlebih dahulu.', 'warning');
            agreeBox.focus();
            return;
          }
          const fd = new FormData(form);
          const brandName = String(fd.get('brand_name') || '').trim();
          const targetDomain = String(fd.get('target_domain') || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
          const buyerName = String(fd.get('buyer_name') || '').trim();
          const buyerWa = String(fd.get('buyer_wa') || '').trim();
          if (!brandName || !targetDomain || !buyerWa) {
            UI.toast('Lengkapi nama brand, domain tujuan, dan nomor WhatsApp terlebih dahulu.', 'warning');
            return;
          }
          const qty = Math.min(50, Math.max(1, Math.round(Number(fd.get('license_qty')) || 1)));
          const refCode = String(fd.get('ref_code') || '').trim().toUpperCase();
          const total = unitPrice * qty;

          let orderCode = '';
          let uniqueCode = total > 0 ? generateFallbackUniqueCode() : 0;
          let finalTotal = total + uniqueCode;
          if (window.CloudSync && typeof window.CloudSync.submitOrder === 'function') {
            const saved = await window.CloudSync.submitOrder({
              order_type: 'buyout',
              app_type: appType,
              plan_period: 'lifetime',
              license_qty: qty,
              base_amount: total,
              amount: total,
              business_name: brandName,
              target_domain: targetDomain,
              customer_name: buyerName || brandName,
              customer_wa: buyerWa,
              ref_code: refCode,
              payment_method: 'qris',
            });
            if (saved && saved.order_code) orderCode = saved.order_code;
            if (saved && Number(saved.unique_code) > 0) uniqueCode = Number(saved.unique_code);
            if (saved && Number(saved.total_amount) > 0) finalTotal = Number(saved.total_amount);
            else finalTotal = total + uniqueCode;
          }

          const msg = buildBuyoutWaMessage(orderCode, brandName, targetDomain, buyerName, buyerWa, qty, total, refCode, uniqueCode, finalTotal);
          UI.closeModal();
          if (orderCode) UI.toast(`Pesanan lisensi ${orderCode} tercatat (Kode Unik +${uniqueCode}). Silakan bayar via QRIS.`, 'success');
          UI.openQrisModal({
            title: `QRIS Lisensi White-Label — ${meta.short}`,
            subtitle: `${orderCode ? orderCode + ' · ' : ''}${qty} lisensi · ${targetDomain}`,
            merchantName: platform.owner_name || BUKAS_CONFIG.ownerName,
            staticQris: platform.owner_qris_static,
            baseAmount: total,
            uniqueCode,
            amount: finalTotal,
            taxBreakdown: null,
            waPhone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
            waName: platform.owner_name || BUKAS_CONFIG.ownerName,
            waMessage: msg,
          });
        });
      }

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const agreeBox = document.getElementById('buyout-agree-terms');
        if (agreeBox && !agreeBox.checked) {
          UI.toast('Harap centang persetujuan Syarat & Ketentuan Lisensi terlebih dahulu.', 'warning');
          return;
        }
        const fd = new FormData(form);
        const brandName = String(fd.get('brand_name') || '').trim();
        const targetDomain = String(fd.get('target_domain') || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        const buyerName = String(fd.get('buyer_name') || '').trim();
        const buyerWa = String(fd.get('buyer_wa') || '').trim();
        const qty = Math.min(50, Math.max(1, Math.round(Number(fd.get('license_qty')) || 1)));
        const refCode = String(fd.get('ref_code') || '').trim().toUpperCase();
        const total = unitPrice * qty;

        let orderCode = '';
        let uniqueCode = total > 0 ? generateFallbackUniqueCode() : 0;
        let finalTotal = total + uniqueCode;
        if (window.CloudSync && typeof window.CloudSync.submitOrder === 'function' && brandName && buyerWa) {
          const saved = await window.CloudSync.submitOrder({
            order_type: 'buyout',
            app_type: appType,
            plan_period: 'lifetime',
            license_qty: qty,
            base_amount: total,
            amount: total,
            business_name: brandName,
            target_domain: targetDomain,
            customer_name: buyerName || brandName,
            customer_wa: buyerWa,
            ref_code: refCode,
            payment_method: 'wa_manual',
          });
          if (saved && saved.order_code) orderCode = saved.order_code;
          if (saved && Number(saved.unique_code) > 0) uniqueCode = Number(saved.unique_code);
          if (saved && Number(saved.total_amount) > 0) finalTotal = Number(saved.total_amount);
          else finalTotal = total + uniqueCode;
        }

        const msg = buildBuyoutWaMessage(orderCode, brandName, targetDomain, buyerName, buyerWa, qty, total, refCode, uniqueCode, finalTotal);
        UI.closeModal();
        if (orderCode) UI.toast(`Pesanan lisensi ${orderCode} berhasil dicatat (Kode Unik +${uniqueCode}).`, 'success');
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Pemesanan Lisensi White-Label ' + meta.short,
          message: msg,
        });
      });
    }
    refreshIcons();
  }

  function openJoinAffiliateModal() {
    const platform = API.getPlatformConfig();
    const affSettings = API.getAffiliateSettings();
    const isAffiliateOpen = affSettings.registration_open !== false;

    if (!isAffiliateOpen) {
      const closedNote =
        affSettings.closed_message ||
        'Mohon maaf, pendaftaran Mitra Affiliate baru saat ini sedang ditutup sementara oleh pengelola platform. Mitra aktif yang sudah terdaftar tetap dapat menggunakan link referral seperti biasa.';
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">Pendaftaran Program Affiliate Ditutup</h3>
              <p class="text-xs text-rose-600 font-semibold mt-0.5">Status pendaftaran mitra baru saat ini nonaktif</p>
            </div>
            <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
          <div class="p-6 space-y-4">
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3">
              <div class="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <i data-lucide="lock" class="w-4 h-4"></i>
              </div>
              <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">${escapeHtml(closedNote)}</p>
            </div>
            <div class="flex items-center justify-end gap-2 pt-1">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Tutup</button>
              <button type="button" id="affiliate-closed-wa-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
                <i data-lucide="message-circle" class="w-4 h-4"></i>
                Tanya Jadwal Pembukaan
              </button>
            </div>
          </div>
        </div>
      `);
      const askBtn = document.getElementById('affiliate-closed-wa-btn');
      if (askBtn) {
        askBtn.addEventListener('click', () => {
          UI.closeModal();
          UI.openWaModal({
            phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
            recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
            title: 'Info Pembukaan Program Affiliate ' + (platform.brand_name || 'mdigi.my.id'),
            message:
              'Halo Admin *mdigi.my.id*, saya melihat pendaftaran Program Affiliate saat ini sedang ditutup. Mohon info kapan pendaftaran mitra affiliate dibuka kembali. Terima kasih!',
          });
        });
      }
      return;
    }

    const subEnabled = affSettings.subscription_commission_enabled !== false;
    const subType = affSettings.subscription_commission_type === 'percent' ? 'percent' : 'flat';
    const subFlatComm = Number.isFinite(Number(affSettings.subscription_commission_flat))
      ? Math.max(0, Math.round(Number(affSettings.subscription_commission_flat)))
      : 10000;
    const subPctComm = Number.isFinite(Number(affSettings.default_commission_pct)) && Number(affSettings.default_commission_pct) > 0
      ? Math.round(Number(affSettings.default_commission_pct))
      : 20;
    const wlEnabled = affSettings.whitelabel_commission_enabled !== false;
    const wlType = affSettings.whitelabel_commission_type === 'percent' ? 'percent' : 'flat';
    const wlFlatComm = Number.isFinite(Number(affSettings.whitelabel_commission_flat))
      ? Math.max(0, Math.round(Number(affSettings.whitelabel_commission_flat)))
      : 10000;
    const wlPctComm = Number.isFinite(Number(affSettings.whitelabel_commission_pct)) && Number(affSettings.whitelabel_commission_pct) > 0
      ? Math.round(Number(affSettings.whitelabel_commission_pct))
      : 10;

    const subLabelShort = !subEnabled
      ? 'Nonaktif'
      : subType === 'percent'
        ? `${subPctComm}% / langganan`
        : `${formatRp(subFlatComm)} / transaksi`;
    const wlLabelShort = !wlEnabled
      ? 'Nonaktif'
      : wlType === 'percent'
        ? `${wlPctComm}% / lisensi`
        : `${formatRp(wlFlatComm)} / lisensi`;

    const subtitleCommHtml = `Langganan <strong class="text-cyan-700">${subLabelShort}</strong> · Lisensi White-Label <strong class="text-emerald-700">${wlLabelShort}</strong>`;

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Gabung Mitra Affiliate mdigi.my.id</h3>
            <p class="text-xs text-slate-500 mt-0.5">${subtitleCommHtml}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <form id="join-affiliate-form" class="p-6 space-y-4">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600 leading-relaxed space-y-1.5">
            ${
              subEnabled
                ? `<p><strong class="text-cyan-800">Komisi Langganan Aplikasi:</strong> <span class="font-mono font-bold text-slate-900">${subLabelShort}</span> — ${
                    affSettings.commission_mode === 'recurring'
                      ? 'berlaku pada closing baru sekaligus tiap perpanjangan aktif tenant.'
                      : 'berlaku satu kali saat closing tenant baru.'
                  }</p>`
                : `<p class="text-slate-500"><strong>Komisi Langganan Aplikasi:</strong> sedang tidak aktif saat ini.</p>`
            }
            ${
              wlEnabled
                ? `<p class="font-semibold text-emerald-800">Komisi Jual Lisensi White-Label (Beli Putus): <span class="font-mono font-bold">${wlLabelShort}</span> untuk setiap 1 lisensi aktif terjual!</p>`
                : `<p class="text-slate-500"><strong>Komisi Jual Lisensi White-Label:</strong> sedang tidak aktif saat ini.</p>`
            }
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
            <input type="text" name="name" required placeholder="Contoh: Hendra Wijaya" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif</label>
            <input type="tel" name="wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Rekening Bank / E-Wallet Pencairan</label>
            <input type="text" name="bank" required placeholder="Contoh: BCA 1234567890 a.n. Hendra Wijaya" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Target Promosi (Opsional)</label>
            <input type="text" name="note" placeholder="Misal: Komunitas UMKM / Sekolah Swasta / Grup WA" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>
          <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input type="checkbox" id="affiliate-agree-terms" name="agree_terms" required class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0" />
            <span class="text-[11px] text-slate-600 leading-relaxed">
              Saya menyetujui
              <button type="button" data-open-legal="terms" class="font-semibold text-emerald-700 hover:underline">Syarat &amp; Ketentuan Mitra Affiliate</button>
              dan berkomitmen melakukan promosi secara jujur, bebas spam, serta sesuai hukum RI.
            </span>
          </label>
          <div class="flex items-center justify-end gap-2 pt-1">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              <i data-lucide="message-circle" class="w-4 h-4"></i>
              Ajukan via WhatsApp
            </button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('join-affiliate-form');
    if (form) {
      form.querySelectorAll('[data-open-legal]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          openLegalModal(btn.getAttribute('data-open-legal') || 'terms');
        });
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (API.getAffiliateSettings().registration_open === false) {
          UI.toast('Pendaftaran Program Affiliate sedang ditutup.', 'warning');
          UI.closeModal();
          return;
        }
        const agreeBox = document.getElementById('affiliate-agree-terms');
        if (agreeBox && !agreeBox.checked) {
          UI.toast('Harap centang persetujuan Syarat & Ketentuan Mitra Affiliate terlebih dahulu.', 'warning');
          return;
        }
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        const wa = String(fd.get('wa') || '').trim();
        const bank = String(fd.get('bank') || '').trim();
        const note = String(fd.get('note') || '').trim();

        let registeredCode = '';
        if (window.CloudSync && typeof window.CloudSync.submitAffiliateApplication === 'function') {
          const saved = await window.CloudSync.submitAffiliateApplication({ name, wa, bank, note });
          if (saved && saved.ok && saved.code) {
            registeredCode = saved.code;
          }
        }

        const msg = [
          'Halo Admin *mdigi.my.id*, saya ingin mendaftar menjadi *Mitra Affiliate*:',
          '',
          `• Nama: *${name}*`,
          registeredCode ? `• Kode Referral Diajukan: *${registeredCode}* (menunggu aktivasi Admin)` : '',
          `• No. WA: ${wa}`,
          `• Rekening Pencairan: ${bank}`,
          note ? `• Rencana Promosi: ${note}` : '',
          '• Persetujuan: Menyetujui Syarat & Ketentuan Mitra Affiliate mdigi.my.id',
          '',
          'Mohon dibantu aktivasi kode & link referral affiliate saya. Terima kasih!',
        ]
          .filter(Boolean)
          .join('\n');

        UI.closeModal();
        if (registeredCode) {
          UI.toast(`Pendaftaran Mitra tercatat (Kode ${registeredCode}). Lanjutkan konfirmasi ke WA Admin.`, 'success');
        }
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Pendaftaran Mitra Affiliate ' + (platform.brand_name || 'mdigi.my.id'),
          message: msg,
        });
      });
    }
  }

  function openAppQuickViewModal(appKey) {
    const platform = API.getPlatformConfig();
    const monthlyPrice = getAppPrice(appKey, platform);
    const buyoutPrice = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(appKey, platform) : 199000;
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const annualTotal = monthlyPrice * yearlyMonths;
    const savedMonths = Math.max(0, 12 - yearlyMonths);
    const demoEnabled = platform.demo_public_enabled !== false;
    const meta = BUKAS_CONFIG.appMeta[appKey] || BUKAS_CONFIG.appMeta.sekolah;
    const plan = BUKAS_CONFIG.pricing[appKey] || BUKAS_CONFIG.pricing.sekolah;
    const isBuyoutMode = STATE.pricingMode === 'buyout';
    const isAnnual = STATE.pricingMode === 'annual' || (STATE.pricingMode !== 'buyout' && STATE.pricingAnnual);

    const rolesList = Array.isArray(meta.roles) ? meta.roles : [];
    const platformStandards = [
      { icon: 'smartphone', text: 'Bisa diinstall di HP Android & iPhone (PWA Layar Penuh)' },
      { icon: 'bell-ring', text: 'Notifikasi aktif otomatis meski aplikasi ditutup (Web Push)' },
      { icon: 'wifi-off', text: 'Laporan keuangan tetap bisa dibuka offline & auto-sinkron' },
      { icon: 'qr-code', text: 'QRIS Dinamis 0% potongan & kirim nota/tagihan WA 1-klik' },
      { icon: 'printer', text: 'Cetak struk Thermal 58mm, dokumen A4/A5 PDF & Mode Gelap' },
    ];

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-auto">
        <div class="grid grid-cols-1 sm:grid-cols-12">
          <div class="sm:col-span-5 bg-slate-50 border-b sm:border-b-0 sm:border-r border-slate-200 flex flex-col">
            <div class="aspect-[16/10] sm:aspect-[4/3] bg-slate-100 relative overflow-hidden shrink-0">
              <img
                src="${BUKAS_CONFIG.images[appKey] || BUKAS_CONFIG.images.hero}"
                alt="${escapeHtml(meta.label)}"
                decoding="async"
                referrerpolicy="no-referrer"
                onerror="this.style.display='none'"
                class="w-full h-full object-cover"
              />
            </div>
            <div class="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
              <div>
                <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Sudah Termasuk di Semua Paket</div>
                <ul class="mt-2.5 space-y-2 text-xs text-slate-700">
                  ${platformStandards
                    .map(
                      (st) => `
                    <li class="flex items-start gap-2">
                      <i data-lucide="${st.icon}" class="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5"></i>
                      <span class="leading-snug">${st.text}</span>
                    </li>`
                    )
                    .join('')}
                </ul>
              </div>
              ${
                rolesList.length > 0
                  ? `
                <div class="pt-3 border-t border-slate-200">
                  <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Multi-Role &amp; Hak Akses</div>
                  <div class="mt-1.5 text-xs text-slate-700 font-medium leading-relaxed">
                    ${rolesList.map((r) => escapeHtml(r.label)).join(' · ')}
                  </div>
                </div>
              `
                  : ''
              }
            </div>
          </div>

          <div class="sm:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-start justify-between gap-3">
                <div>
                  <div class="text-xs font-semibold text-orange-600">${escapeHtml(meta.short)} · ${escapeHtml(plan.limit)}</div>
                  <h3 class="font-display font-extrabold text-xl text-slate-900 mt-0.5">${escapeHtml(meta.label)}</h3>
                  <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(plan.audience || '')}</p>
                </div>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0" aria-label="Tutup">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>

              <div class="mt-3 pb-3 border-b border-slate-100 space-y-2.5">
                <div>
                  <div class="flex items-baseline gap-2 flex-wrap">
                    <span class="font-mono ${isBuyoutMode ? 'text-3xl text-orange-600' : 'text-2xl text-orange-600'} font-extrabold tabular-nums">${isBuyoutMode ? formatRp(buyoutPrice) : isAnnual ? formatRp(annualTotal) : formatRp(monthlyPrice)}</span>
                    <span class="text-xs font-semibold text-slate-500">${isBuyoutMode ? '/lisensi (sekali bayar)' : isAnnual ? '/tahun' : '/bulan'}</span>
                    ${
                      !isBuyoutMode && isAnnual && savedMonths > 0
                        ? `<span class="text-xs font-semibold text-emerald-700">· Hemat ${savedMonths} bulan</span>`
                        : ''
                    }
                  </div>
                </div>

                ${
                  !isBuyoutMode
                    ? `
                  <div class="rounded-xl bg-orange-50/70 border border-orange-200 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div class="text-xs font-bold text-orange-900">Beli Aplikasi (Tanpa Langganan)</div>
                      <div class="text-[11px] text-orange-800/80">1x bayar · White-Label domain sendiri · Aktif selamanya</div>
                    </div>
                    <div class="text-right shrink-0">
                      <div class="font-mono text-xl sm:text-2xl font-extrabold text-orange-600 tabular-nums leading-none">${formatRp(buyoutPrice)}</div>
                      <div class="text-[11px] font-semibold text-orange-800/80 mt-0.5">/lisensi</div>
                    </div>
                  </div>
                `
                    : `
                  <div class="rounded-xl bg-slate-50 border border-slate-200/90 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <span class="text-slate-600">Atau opsi langganan cloud:</span>
                    <span class="font-mono font-bold text-slate-900 tabular-nums">${formatRp(monthlyPrice)}/bln</span>
                  </div>
                `
                }
              </div>

              <div class="mt-3.5">
                <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">Fitur Lengkap Aplikasi</div>
                <ul class="space-y-1.5 text-xs sm:text-[13px] text-slate-700">
                  ${(plan.features || [])
                    .map(
                      (f) => `
                    <li class="flex items-start gap-2">
                      <i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                      <span class="leading-snug">${escapeHtml(f)}</span>
                    </li>`
                    )
                    .join('')}
                </ul>
              </div>
            </div>

            <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
              ${
                demoEnabled
                  ? `<button type="button" id="qv-demo-btn" class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-xs sm:text-sm font-bold hover:bg-slate-50 transition-colors whitespace-nowrap">
                      <i data-lucide="play" class="w-3.5 h-3.5"></i>
                      Coba Demo
                    </button>`
                  : ''
              }
              <button type="button" id="qv-buyout-btn" class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-orange-600 bg-orange-50 text-orange-800 text-xs sm:text-sm font-bold hover:bg-orange-100 transition-colors whitespace-nowrap">
                <i data-lucide="key-round" class="w-3.5 h-3.5"></i>
                Beli Putus
              </button>
              <button type="button" id="qv-buy-btn" class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 transition-colors whitespace-nowrap">
                Berlangganan
                <i data-lucide="arrow-right" class="w-4 h-4"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    `);

    const qvDemo = document.getElementById('qv-demo-btn');
    if (qvDemo) {
      qvDemo.addEventListener('click', () => {
        UI.closeModal();
        openTenantDemo(meta.demoTenantId);
      });
    }
    const qvBuyout = document.getElementById('qv-buyout-btn');
    if (qvBuyout) {
      qvBuyout.addEventListener('click', () => {
        STATE.pricingApp = appKey;
        UI.closeModal();
        openBuyoutOrderModal(appKey);
      });
    }
    const qvBuy = document.getElementById('qv-buy-btn');
    if (qvBuy) {
      qvBuy.addEventListener('click', () => {
        STATE.pricingApp = appKey;
        UI.closeModal();
        openPlanOrderModal(appKey, plan);
      });
    }
  }

  function renderLandingPage(root) {
    clearLandingBannerTimer();
    PWA.resetManifestToDefault();
    updateViewSeoMeta({ view: 'landing', category: STATE.landingCategory });

    const platform = API.getPlatformConfig();
    const allAppKeys = ['gereja', 'umroh', 'petshop', 'warga', 'gym', 'koperasi', 'olahraga', 'rtrwnet', 'kost', 'caferesto', 'eoffice', 'hris', 'undangan', 'tokoonline', 'cucimobil', 'barbershop', 'servishp', 'rental', 'sekolah', 'bimbel', 'pesantren', 'paud', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel'];
    const enabledAppsMap = platform.enabled_apps || {
      gereja: true,
      umroh: true,
      petshop: true,
      warga: true,
      gym: true,
      koperasi: true,
      olahraga: true,
      rtrwnet: true,
      kost: true,
      caferesto: true,
      eoffice: true,
      hris: true,
      undangan: true,
      tokoonline: true,
      cucimobil: true,
      barbershop: true,
      servishp: true,
      rental: true,
      sekolah: true,
      bimbel: true,
      pesantren: true,
      paud: true,
      percetakan: true,
      toko: true,
      laundry: true,
      apotek: true,
      klinik: true,
      bengkel: true,
    };
    const enabledKeys = allAppKeys.filter((k) => enabledAppsMap[k] !== false);
    const visibleKeys = enabledKeys.length > 0 ? enabledKeys : ['sekolah'];
    if (!visibleKeys.includes(STATE.pricingApp)) {
      STATE.pricingApp = visibleKeys[0];
    }

    const visiblePrices = visibleKeys.map((k) => getAppPrice(k, platform));
    const minMonthlyPrice = Math.min.apply(null, visiblePrices);
    const maxMonthlyPrice = Math.max.apply(null, visiblePrices);
    const visibleBuyoutPrices = visibleKeys.map((k) =>
      typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(k, platform) : 1200000
    );
    const minBuyoutPrice = Math.min.apply(null, visibleBuyoutPrices);
    const maxBuyoutPrice = Math.max.apply(null, visibleBuyoutPrices);
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const savedMonths = Math.max(0, 12 - yearlyMonths);
    const minAnnualTotal = minMonthlyPrice * yearlyMonths;
    const shortPriceK =
      minMonthlyPrice >= 1000 && minMonthlyPrice % 1000 === 0
        ? `Rp ${minMonthlyPrice / 1000}rb`
        : formatRp(minMonthlyPrice);
    const shortBuyoutK =
      minBuyoutPrice >= 1000000
        ? `Rp ${(minBuyoutPrice / 1000000).toLocaleString('id-ID', { maximumFractionDigits: 2 })}jt`
        : minBuyoutPrice >= 1000 && minBuyoutPrice % 1000 === 0
        ? `Rp ${minBuyoutPrice / 1000}rb`
        : formatRp(minBuyoutPrice);
    const priceLeadLabel = minMonthlyPrice === maxMonthlyPrice ? `Flat ${shortPriceK}/Bln` : `Mulai ${shortPriceK}/Bln`;
    const demoEnabled = platform.demo_public_enabled !== false;
    const faqsList = Array.isArray(platform.faqs) && platform.faqs.length > 0 ? platform.faqs : BUKAS_CONFIG.faqs;
    const activeAppMeta = BUKAS_CONFIG.appMeta[STATE.pricingApp] || BUKAS_CONFIG.appMeta.sekolah;
    const activeRefAff = STATE.activeRefCode ? API.getAffiliateByCode(STATE.activeRefCode) : null;
    const affiliateRegOpen = API.getAffiliateSettings().registration_open !== false;
    const pricingMode = STATE.pricingMode || (STATE.pricingAnnual ? 'annual' : 'monthly');
    const isAnnual = pricingMode === 'annual';
    const isBuyout = pricingMode === 'buyout';

    const allProducts = [
      {
        key: 'gereja',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Gereja, Jemaat & Pelayanan',
        isNew: true,
        title: 'mdigi Manajemen Gereja & Jemaat',
        shortSpec: 'Data jemaat & KK, jadwal ibadah & roster pelayan, persembahan QRIS 0%, warta digital, pokok doa & surat A4',
        demoId: 'tenant-gki-kasihkarunia',
      },
      {
        key: 'umroh',
        categoryGroup: 'jasa',
        categoryLabel: 'Travel Umroh, Haji & Halal Tour',
        isNew: true,
        title: 'mdigi Travel Umroh & Tour',
        shortSpec: 'Paket & kloter Quad/Triple/Double, manifest A4, paspor <7 bln & visa, cicilan QRIS 0%, komisi agen & portal jamaah',
        demoId: 'tenant-alharamain',
      },
      {
        key: 'petshop',
        categoryGroup: 'jasa',
        categoryLabel: 'Pet Shop, Grooming & Pet Hotel',
        isNew: true,
        title: 'mdigi Pet Shop, Grooming & Hotel',
        shortSpec: 'Kasir POS pakan & stok, antrean grooming 4 tahap + komisi, denah Pet Hotel + laporan harian WA & QRIS 0%',
        demoId: 'tenant-pawshouse',
      },
      {
        key: 'warga',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Komunitas, RT/RW & DKM Masjid',
        isNew: true,
        title: 'mdigi Kas RT/RW & DKM Masjid',
        shortSpec: 'Iuran warga (IPL/keamanan/sampah) 1-klik, surat pengantar A4, kas DKM masjid & transparansi QRIS 0%',
        demoId: 'tenant-rt05-harmoni',
      },
      {
        key: 'gym',
        categoryGroup: 'jasa',
        categoryLabel: 'Gym, Fitness, Pilates & Yoga Studio',
        isNew: true,
        title: 'mdigi Gym, Fitness & Studio',
        shortSpec: 'Check-In QR member, Daily Pass, paket Pilates/Yoga, Freeze cuti, jadwal kelas & Personal Trainer',
        demoId: 'tenant-pulse-gym',
      },
      {
        key: 'koperasi',
        categoryGroup: 'jasa',
        categoryLabel: 'Keuangan, Koperasi & Simpan Pinjam',
        isNew: true,
        title: 'mdigi Koperasi Simpan Pinjam',
        shortSpec: 'Simpanan Pokok/Wajib/Sukarela, pinjaman Flat/Anuitas, Akad A4, angsuran QRIS 0% & SHU RAT',
        demoId: 'tenant-ksp-sejahtera',
      },
      {
        key: 'olahraga',
        categoryGroup: 'jasa',
        categoryLabel: 'Olahraga, Padel, Badminton & Futsal',
        isNew: true,
        title: 'mdigi Booking Lapangan',
        shortSpec: 'Matriks jadwal per jam anti-bentrok, tarif Prime-Time, DP QRIS 0%, member kuota & sewa alat',
        demoId: 'tenant-arena-olahraga',
      },
      {
        key: 'rtrwnet',
        categoryGroup: 'jasa',
        categoryLabel: 'ISP Lokal, WiFi & RT-RW Net',
        isNew: true,
        title: 'mdigi Billing WiFi / RT-RW Net',
        shortSpec: 'Pelanggan PPPoE, tagihan massal, auto-isolir + script MikroTik, voucher hotspot & ODP',
        demoId: 'tenant-wifi-nusantara',
      },
      {
        key: 'kost',
        categoryGroup: 'jasa',
        categoryLabel: 'Properti, Kost & Kontrakan',
        isNew: true,
        title: 'mdigi Kost & Kontrakan',
        shortSpec: 'Denah kamar, tagihan bulanan + kWh listrik, denda telat, kontrak A4 & portal penghuni',
        demoId: 'tenant-kost-harmoni',
      },
      {
        key: 'caferesto',
        categoryGroup: 'retail',
        categoryLabel: 'F&B, Cafe & Restoran',
        isNew: true,
        title: 'mdigi Cafe & Resto',
        shortSpec: 'Kasir F&B POS, denah meja & open bill, QR self-order, KDS dapur/bar & stok bahan',
        demoId: 'tenant-kopi-senja',
      },
      {
        key: 'eoffice',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Perkantoran & HR',
        isNew: true,
        title: 'mdigi E-Office & Arsip',
        shortSpec: 'Surat masuk/keluar, disposisi digital, TTE QR kop surat, arsip JRA & notulen',
        demoId: 'tenant-sinergi-office',
      },
      {
        key: 'hris',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Perkantoran & HR',
        isNew: true,
        title: 'mdigi HRIS & Payroll',
        shortSpec: 'Absensi GPS/swafoto, cuti/lembur, BPJS & PPh 21 TER, slip gaji WA',
        demoId: 'tenant-nusantara-corp',
      },
      {
        key: 'undangan',
        categoryGroup: 'jasa',
        categoryLabel: 'Undangan & Event',
        isNew: true,
        title: 'mdigi Undangan & Event',
        shortSpec: 'Pernikahan & resmi instansi, unduh kartu PNG anti-phishing & QR check-in',
        demoId: 'tenant-undangan-raya',
      },
      {
        key: 'tokoonline',
        categoryGroup: 'retail',
        categoryLabel: 'Toko Online & Katalog WA',
        isNew: true,
        title: 'mdigi Toko Online UMKM',
        shortSpec: 'Etalase web, auto-kompres WebP ≤60 KB, CDN 0-EP & checkout WA',
        demoId: 'tenant-kopi-nusantara',
      },
      {
        key: 'cucimobil',
        categoryGroup: 'jasa',
        categoryLabel: 'Cuci Mobil & Doorsmeer',
        isNew: true,
        title: 'mdigi Cuci Mobil & Motor',
        shortSpec: 'Kasir plat nomor, antrean 4 tahap, komisi & 5x gratis 1x',
        demoId: 'tenant-kilat-doorsmeer',
      },
      {
        key: 'barbershop',
        categoryGroup: 'jasa',
        categoryLabel: 'Barbershop & Salon',
        isNew: true,
        title: 'mdigi Barbershop & Salon',
        shortSpec: 'Jasa + produk pomade, komisi capster & booking kursi',
        demoId: 'tenant-barber-raja',
      },
      {
        key: 'servishp',
        categoryGroup: 'jasa',
        categoryLabel: 'Servis HP & Elektronik',
        isNew: true,
        title: 'mdigi Servis HP & Elektronik',
        shortSpec: 'Tanda terima IMEI, ACC biaya WA, sparepart & garansi',
        demoId: 'tenant-dokter-gadget',
      },
      {
        key: 'rental',
        categoryGroup: 'jasa',
        categoryLabel: 'Rental & Sewa',
        isNew: true,
        title: 'mdigi Rental & Sewa',
        shortSpec: 'Anti double-booking, jaminan KTP, deposit & denda telat',
        demoId: 'tenant-nusantara-rental',
      },
      {
        key: 'bimbel',
        categoryGroup: 'pendidikan',
        categoryLabel: 'Bimbel & Kursus',
        isNew: false,
        title: 'mdigi Bimbel & Kursus',
        shortSpec: 'Absensi potong kuota, paket belajar & honor tentor',
        demoId: 'tenant-bimbel-cerdas',
      },
      {
        key: 'pesantren',
        categoryGroup: 'pendidikan',
        categoryLabel: 'Pesantren & Tahfidz',
        isNew: false,
        title: 'mdigi Pesantren & Tahfidz',
        shortSpec: 'Syahriah, mutaba\'ah tahfidz, uang saku & portal wali',
        demoId: 'tenant-pondok-tahfidz',
      },
      {
        key: 'paud',
        categoryGroup: 'pendidikan',
        categoryLabel: 'PAUD & Daycare',
        isNew: false,
        title: 'mdigi PAUD & Daycare',
        shortSpec: 'Buku penghubung WA ortu, antar-jemput & denda telat',
        demoId: 'tenant-paud-ceria',
      },
      {
        key: 'sekolah',
        categoryGroup: 'pendidikan',
        categoryLabel: 'Pendidikan',
        isNew: false,
        title: 'mdigi Sekolah',
        shortSpec: 'SPP, tabungan siswa, gaji guru & BKU',
        demoId: 'tenant-sdit-alhikmah',
      },
      {
        key: 'apotek',
        categoryGroup: 'kesehatan',
        categoryLabel: 'Farmasi & Obat',
        isNew: false,
        title: 'mdigi Apotek',
        shortSpec: 'Kasir OTC & resep, stok batch & ED',
        demoId: 'tenant-apotek-sehat',
      },
      {
        key: 'klinik',
        categoryGroup: 'kesehatan',
        categoryLabel: 'Dokter & Bidan',
        isNew: false,
        title: 'mdigi Klinik & Bidan',
        shortSpec: 'Antrean poli, rekam medis & kontrol WA',
        demoId: 'tenant-klinik-bunda',
      },
      {
        key: 'bengkel',
        categoryGroup: 'retail',
        categoryLabel: 'Otomotif & Servis',
        isNew: false,
        title: 'mdigi Bengkel',
        shortSpec: 'Work Order No. Pol, sparepart & garansi',
        demoId: 'tenant-bengkel-maju',
      },
      {
        key: 'toko',
        categoryGroup: 'retail',
        categoryLabel: 'Retail & UMKM',
        isNew: false,
        title: 'mdigi Toko Umum',
        shortSpec: 'Kasir POS cepat, stok & laba harian',
        demoId: 'tenant-toko-berkah',
      },
      {
        key: 'percetakan',
        categoryGroup: 'retail',
        categoryLabel: 'Digital Printing',
        isNew: false,
        title: 'mdigi Percetakan',
        shortSpec: 'Hitung m², produksi, DP & tagih WA',
        demoId: 'tenant-bintang-printing',
      },
      {
        key: 'laundry',
        categoryGroup: 'retail',
        categoryLabel: 'Laundry & Express',
        isNew: false,
        title: 'mdigi Laundry',
        shortSpec: 'Kiloan/satuan, status cucian & nota WA',
        demoId: 'tenant-bersih-kilat',
      },
    ].filter((card) => visibleKeys.includes(card.key));

    const categoryTabs = [
      { id: 'all', label: 'Semua', count: allProducts.length },
      { id: 'perkantoran', label: 'Perkantoran & HR', count: allProducts.filter((p) => p.categoryGroup === 'perkantoran').length },
      { id: 'jasa', label: 'Jasa & Servis', count: allProducts.filter((p) => p.categoryGroup === 'jasa').length },
      { id: 'kesehatan', label: 'Kesehatan', count: allProducts.filter((p) => p.categoryGroup === 'kesehatan').length },
      { id: 'retail', label: 'Retail & UMKM', count: allProducts.filter((p) => p.categoryGroup === 'retail').length },
      { id: 'pendidikan', label: 'Pendidikan', count: allProducts.filter((p) => p.categoryGroup === 'pendidikan').length },
    ].filter((tab) => tab.id === 'all' || tab.count > 0);

    if (!categoryTabs.some((t) => t.id === STATE.landingCategory)) {
      STATE.landingCategory = 'all';
    }

    const buyoutFlat = minBuyoutPrice === maxBuyoutPrice;
    const slides = [
      {
        image: BUKAS_CONFIG.images.heroShowcase || BUKAS_CONFIG.images.hero,
        kicker: `${allProducts.length} Aplikasi Siap Pakai · Aktif 5 Menit · ${priceLeadLabel}`,
        title: 'Usaha Makin Rapi. Transaksi Lebih Cepat.',
        subtitle: `Langganan mulai ${shortPriceK}/bln atau beli putus pakai merek sendiri.`,
        ctaLabel: 'Pilih Aplikasi Sekarang',
        ctaAction: 'catalog',
        secondaryLabel: 'Lihat Beli Putus',
        secondaryAction: 'whitelabel',
      },
      {
        image: BUKAS_CONFIG.images.heroWhiteLabel || BUKAS_CONFIG.images.bannerBengkelUmkm,
        kicker: `Beli Putus White-Label · ${buyoutFlat ? '' : 'Mulai '}${shortBuyoutK} / Lisensi`,
        title: 'Punya Aplikasi Merek Sendiri. Rp 0/Bulan.',
        subtitle: 'Bayar sekali seumur hidup. Domain, logo & hak pakai penuh di tangan Anda.',
        ctaLabel: 'Beli Lisensi Sekarang',
        ctaAction: 'buyoutMode',
        secondaryLabel: 'Tanya Admin',
        secondaryAction: 'waConsult',
      },
      {
        image: BUKAS_CONFIG.images.heroQrisCheckout || BUKAS_CONFIG.images.hero,
        kicker: savedMonths > 0 ? `Promo Tahunan · Gratis ${savedMonths} Bulan` : 'QRIS 0% Potongan · Langsung ke Rekening Anda',
        title: 'Coba Demo Gratis, Langsung Pakai Hari Ini.',
        subtitle: 'Tanpa potongan transaksi. Siap di HP Android, iPhone & Komputer.',
        ctaLabel: savedMonths > 0 ? 'Ambil Promo Tahunan' : 'Coba Demo Sekarang',
        ctaAction: savedMonths > 0 ? 'annual' : 'catalog',
        secondaryLabel: 'Lihat Katalog',
        secondaryAction: 'catalog',
      },
    ];

    if (STATE.landingBannerIndex >= slides.length || STATE.landingBannerIndex < 0) {
      STATE.landingBannerIndex = 0;
    }

    const renderProductGridHtml = () => {
      const q = String(STATE.landingSearch || '').trim().toLowerCase();
      const filtered = allProducts.filter((item) => {
        if (STATE.landingCategory !== 'all' && item.categoryGroup !== STATE.landingCategory) return false;
        if (!q) return true;
        const customTagline = (platform.app_taglines || {})[item.key] || '';
        const haystack = `${item.title} ${item.categoryLabel} ${item.shortSpec} ${customTagline}`.toLowerCase();
        return haystack.includes(q);
      });

      if (filtered.length === 0) {
        return `
          <div class="col-span-full py-12 text-center border border-slate-200 rounded-2xl bg-slate-50/70">
            <p class="text-sm font-semibold text-slate-700">Aplikasi "${escapeHtml(STATE.landingSearch)}" tidak ditemukan.</p>
            <button type="button" id="catalog-reset-btn" class="mt-3 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors">
              Tampilkan Semua Aplikasi
            </button>
          </div>
        `;
      }

      return filtered
        .map((card) => {
          const cardMonthly = getAppPrice(card.key, platform);
          const cardAnnual = cardMonthly * yearlyMonths;
          const cardRegularAnnual = cardMonthly * 12;
          const cardBuyout = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(card.key, platform) : 199000;
          const displayCardPrice = isBuyout ? formatRp(cardBuyout) : isAnnual ? formatRp(cardAnnual) : formatRp(cardMonthly);
          const displayUnit = isBuyout ? '/lisensi' : isAnnual ? '/thn' : '/bln';

          return `
            <article class="group rounded-xl sm:rounded-2xl border border-slate-200/90 bg-white overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-lg hover:shadow-slate-900/5">
              <button type="button" data-quickview-app="${card.key}" class="relative block w-full aspect-square sm:aspect-[4/3] bg-slate-100 overflow-hidden text-left focus:outline-none">
                <img
                  src="${BUKAS_CONFIG.images[card.key]}"
                  alt="${escapeHtml(card.title)}"
                  loading="lazy"
                  decoding="async"
                  referrerpolicy="no-referrer"
                  onerror="this.style.display='none'"
                  class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
                <div class="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-slate-950/60 via-slate-950/15 to-transparent pointer-events-none"></div>
                <span class="absolute bottom-2 left-2.5 right-2.5 text-[10px] sm:text-[11px] font-medium text-white/95 truncate drop-shadow-sm">${escapeHtml(card.categoryLabel)}</span>
                ${
                  card.isNew
                    ? '<span class="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-orange-600 text-white text-[10px] font-bold tracking-wide leading-none shadow-sm">BARU</span>'
                    : ''
                }
              </button>

              <div class="p-2.5 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 sm:gap-3">
                <div class="min-w-0">
                  <div class="flex items-start justify-between gap-2">
                    <button type="button" data-quickview-app="${card.key}" class="block flex-1 text-left min-w-0">
                      <h3 class="font-display font-bold text-[13px] sm:text-[15px] text-slate-900 group-hover:text-orange-700 transition-colors leading-snug line-clamp-2 min-h-[2.2rem] sm:min-h-[2.5rem]">${escapeHtml(card.title)}</h3>
                    </button>
                    <button type="button" data-quickview-app="${card.key}" class="hidden sm:inline-block text-[11px] text-slate-500 hover:text-orange-700 font-semibold underline underline-offset-2 shrink-0 pt-0.5">Detail</button>
                  </div>

                  ${
                    isBuyout
                      ? `
                    <div class="mt-2 rounded-lg sm:rounded-xl bg-slate-950 px-2.5 py-2 sm:px-3 sm:py-2.5 text-white">
                      <div class="text-[9px] sm:text-[10px] font-semibold text-orange-400 truncate">Beli Putus · Sekali Bayar</div>
                      <div class="mt-0.5 flex items-baseline gap-1 flex-wrap">
                        <span class="font-mono text-[15px] sm:text-xl font-extrabold text-white tabular-nums leading-tight">${displayCardPrice}</span>
                        <span class="text-[10px] sm:text-[11px] text-slate-300">${displayUnit}</span>
                      </div>
                    </div>
                  `
                      : `
                    <div class="mt-2 flex items-baseline gap-1 flex-wrap">
                      <span class="font-mono text-[15px] sm:text-lg font-extrabold text-orange-600 tabular-nums leading-none">${displayCardPrice}</span>
                      <span class="text-[10px] sm:text-xs text-slate-500 font-medium">${displayUnit}</span>
                      ${
                        isAnnual && savedMonths > 0
                          ? `<span class="font-mono text-[10px] sm:text-[11px] text-slate-400 line-through tabular-nums">${formatRp(cardRegularAnnual)}</span>`
                          : ''
                      }
                    </div>
                    <button type="button" data-buyout-app="${card.key}" class="mt-1.5 w-full rounded-lg bg-orange-50/80 border border-orange-200/80 hover:border-orange-400 hover:bg-orange-50 px-2 py-1 sm:px-2.5 sm:py-1.5 flex items-center justify-between gap-1 text-left transition-colors">
                      <span class="text-[9px] sm:text-[11px] font-semibold text-orange-900 truncate">Beli Putus</span>
                      <span class="font-mono text-[11px] sm:text-xs font-extrabold text-orange-700 tabular-nums whitespace-nowrap shrink-0">${formatRp(cardBuyout)}</span>
                    </button>
                  `
                  }
                </div>

                <div class="${demoEnabled ? 'grid grid-cols-2 gap-1.5 sm:gap-2' : ''}">
                  ${
                    demoEnabled
                      ? `
                    <button type="button" data-demo-tenant="${card.demoId}" class="min-h-[36px] sm:min-h-[38px] inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-200 bg-white text-slate-800 text-[11px] sm:text-xs font-bold hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors whitespace-nowrap">
                      Demo
                    </button>
                    <button type="button" ${isBuyout ? `data-buyout-app="${card.key}"` : `data-buy-app="${card.key}"`} class="min-h-[36px] sm:min-h-[38px] inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-orange-600 text-white text-[11px] sm:text-xs font-bold hover:bg-orange-700 shadow-sm shadow-orange-600/20 transition-colors whitespace-nowrap">
                      ${isBuyout ? 'Beli' : 'Langganan'}
                    </button>`
                      : `
                    <button type="button" ${isBuyout ? `data-buyout-app="${card.key}"` : `data-buy-app="${card.key}"`} class="w-full min-h-[36px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-orange-600 text-white text-[11px] sm:text-xs font-bold hover:bg-orange-700 shadow-sm shadow-orange-600/20 transition-colors whitespace-nowrap">
                      ${isBuyout ? 'Beli Lisensi' : 'Langganan'}
                    </button>`
                  }
                </div>
              </div>
            </article>
          `;
        })
        .join('');
    };

    root.innerHTML = `
      <div class="bg-slate-50/60 text-slate-900 flex-1 flex flex-col min-h-screen">
        <!-- NAVBAR 3-ZONA RINGKAS -->
        <div class="sticky top-0 z-40 w-full bg-white/95 backdrop-blur border-b border-slate-200">
          <header class="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between gap-8 py-2.5 sm:py-3">
              <a href="#banner-promo" class="flex items-center shrink-0 whitespace-nowrap">
                ${UI.renderBrandLogo({ dark: false, size: 'md' })}
              </a>

              <nav class="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
                <a href="#pilihan-aplikasi" class="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Katalog</a>
                <a href="#request-aplikasi" class="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Request App</a>
                <a href="#white-label" class="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Paket &amp; Beli Putus</a>
                <a href="#faq" class="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">FAQ</a>
              </nav>

              <div class="hidden md:flex items-center gap-2 shrink-0">
                ${ThemeManager.renderToggleButton({ compact: true })}
                <button type="button" id="nav-share-btn" class="inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors shrink-0" title="Bagikan web" aria-label="Bagikan web">
                  <i data-lucide="share-2" class="w-4 h-4"></i>
                </button>
                <button type="button" id="nav-wa-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                  <i data-lucide="message-circle" class="w-4 h-4"></i>
                  Chat Admin
                </button>
              </div>

              <div class="md:hidden flex items-center gap-1.5 shrink-0">
                ${ThemeManager.renderToggleButton({ compact: true })}
                <button type="button" id="landing-mobile-toggle" class="p-2 -mr-2 rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Buka menu">
                  <i data-lucide="menu" class="w-5 h-5"></i>
                </button>
              </div>
            </div>
          </header>

          <!-- Mobile Nav Panel -->
          <div id="landing-mobile-panel" class="${STATE.landingMobileMenuOpen ? '' : 'hidden'} md:hidden border-t border-slate-200 bg-white">
            <div class="w-full max-w-7xl mx-auto px-4 sm:px-6 py-3 space-y-2.5">
              <div class="flex flex-col gap-1 text-sm font-medium text-slate-700">
                <a href="#pilihan-aplikasi" data-mobile-nav-link class="py-1.5 hover:text-slate-900">Katalog Aplikasi</a>
                <a href="#request-aplikasi" data-mobile-nav-link class="py-1.5 hover:text-slate-900">Request Aplikasi Custom</a>
                <a href="#white-label" data-mobile-nav-link class="py-1.5 font-semibold text-orange-700 hover:text-orange-800">Paket &amp; Beli Putus</a>
                <a href="#faq" data-mobile-nav-link class="py-1.5 hover:text-slate-900">FAQ</a>
              </div>
              <div class="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                <button type="button" id="nav-share-btn-mobile" class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-semibold">
                  <i data-lucide="share-2" class="w-4 h-4"></i>
                  Bagikan
                </button>
                <button type="button" id="nav-wa-btn-mobile" class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-bold">
                  <i data-lucide="message-circle" class="w-4 h-4"></i>
                  Chat Admin
                </button>
              </div>
            </div>
          </div>
        </div>

        ${renderAnnouncementStrip(platform)}

        <!-- REFERRAL ATTRIBUTION STRIP -->
        ${
          activeRefAff
            ? `
          <div class="bg-emerald-50 border-b border-emerald-200 text-emerald-900">
            <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <i data-lucide="link-2" class="w-3.5 h-3.5 text-emerald-700 shrink-0"></i>
                <span class="truncate">Mitra <strong>${escapeHtml(activeRefAff.name)}</strong> · Kode <span class="font-mono font-bold">${escapeHtml(activeRefAff.code)}</span> aktif.</span>
              </div>
              <button type="button" id="clear-ref-banner-btn" class="text-emerald-700 hover:text-emerald-950 font-semibold whitespace-nowrap shrink-0">Hapus</button>
            </div>
          </div>
        `
            : ''
        }

        <!-- SECTION 1: VISUAL HERO CAROUSEL -->
        <section id="banner-promo" class="pt-3 pb-3 sm:pt-5 sm:pb-4">
          <div class="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8">
            <div id="hero-carousel" class="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/80 shadow-md">
              <div id="hero-carousel-track" class="flex transition-transform duration-500 ease-out" style="transform: translateX(-${STATE.landingBannerIndex * 100}%);">
                ${slides
                  .map(
                    (slide, idx) => `
                  <div class="w-full shrink-0 relative aspect-[16/10] sm:aspect-[21/9] lg:aspect-[24/9] min-h-[220px] max-h-[420px] bg-slate-950">
                    <img
                      src="${slide.image}"
                      alt="${escapeHtml(slide.title)}"
                      loading="${idx === 0 ? 'eager' : 'lazy'}"
                      ${idx === 0 ? 'fetchpriority="high"' : ''}
                      decoding="async"
                      referrerpolicy="no-referrer"
                      onerror="this.style.display='none'"
                      class="w-full h-full object-cover object-center"
                    />
                    <div class="absolute inset-0 bg-slate-950/40 sm:bg-transparent"></div>
                    <div class="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/80 to-slate-950/20"></div>
                    <div class="absolute inset-0 flex items-center">
                      <div class="px-5 sm:px-10 lg:px-14 max-w-xl">
                        <div class="text-[11px] sm:text-xs font-bold text-orange-300 tracking-wide drop-shadow-sm">${escapeHtml(slide.kicker)}</div>
                        <h1 class="font-display font-extrabold text-2xl sm:text-4xl lg:text-[42px] text-white leading-[1.12] tracking-tight mt-1.5 text-balance drop-shadow-sm">
                          ${escapeHtml(slide.title)}
                        </h1>
                        <p class="hidden sm:block text-sm sm:text-base text-slate-100 mt-2.5 leading-snug max-w-md drop-shadow-sm">
                          ${escapeHtml(slide.subtitle)}
                        </p>
                        <div class="mt-4 sm:mt-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
                          <button type="button" data-slide-cta="${escapeHtml(slide.ctaAction)}" class="inline-flex items-center gap-2 px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-extrabold hover:bg-orange-500 transition-colors shadow-lg shadow-orange-950/40 whitespace-nowrap">
                            ${escapeHtml(slide.ctaLabel)}
                            <i data-lucide="arrow-right" class="w-4 h-4"></i>
                          </button>
                          ${
                            slide.secondaryLabel
                              ? `<button type="button" data-slide-cta="${escapeHtml(slide.secondaryAction)}" class="hidden sm:inline-flex items-center gap-1.5 px-4 py-2.5 sm:py-3 rounded-xl bg-slate-950/60 backdrop-blur-sm border border-white/30 text-white text-xs sm:text-sm font-semibold hover:bg-slate-900/80 transition-colors whitespace-nowrap">
                                  ${escapeHtml(slide.secondaryLabel)}
                                </button>`
                              : ''
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>

              <!-- Prev / Next Controls -->
              <button type="button" id="carousel-prev" class="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/90 text-slate-900 hover:bg-white shadow-md absolute left-3 top-1/2 -translate-y-1/2 transition-colors" aria-label="Slide sebelumnya">
                <i data-lucide="chevron-left" class="w-5 h-5"></i>
              </button>
              <button type="button" id="carousel-next" class="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/90 text-slate-900 hover:bg-white shadow-md absolute right-3 top-1/2 -translate-y-1/2 transition-colors" aria-label="Slide berikutnya">
                <i data-lucide="chevron-right" class="w-5 h-5"></i>
              </button>

              <!-- Slide Indicators -->
              <div class="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
                ${slides
                  .map(
                    (_, idx) => `
                  <button type="button" data-slide-dot="${idx}" aria-label="Slide ${idx + 1}" class="h-1.5 rounded-full transition-all ${
                    idx === STATE.landingBannerIndex ? 'w-6 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
                  }"></button>
                `
                  )
                  .join('')}
              </div>
            </div>

            <!-- 4-METRIC PROOF STRIP (RINGKAS, TANPA PARAGRAF) -->
            <div class="mt-2.5 sm:mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
              <div class="rounded-xl bg-white border border-slate-200/90 px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3">
                <span class="font-mono text-lg sm:text-2xl font-extrabold text-orange-600 tabular-nums shrink-0">${allProducts.length}</span>
                <span class="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">Aplikasi Bisnis Siap Pakai</span>
              </div>
              <div class="rounded-xl bg-white border border-slate-200/90 px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3">
                <span class="font-mono text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums shrink-0">0%</span>
                <span class="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">Potongan QRIS &amp; Transaksi</span>
              </div>
              <div class="rounded-xl bg-white border border-slate-200/90 px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3">
                <span class="font-mono text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums shrink-0">5 Mnt</span>
                <span class="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">Aktif di HP &amp; Laptop</span>
              </div>
              <div class="rounded-xl bg-white border border-slate-200/90 px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3">
                <span class="font-mono text-lg sm:text-2xl font-extrabold text-orange-600 tabular-nums shrink-0">1x</span>
                <span class="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">Opsi Beli Putus White-Label</span>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 2: KATALOG PRODUK APLIKASI (ETALASE 2-KOLOM MOBILE / 4-KOLOM DESKTOP) -->
        <section id="pilihan-aplikasi" class="pb-12 pt-2 flex-1">
          <div class="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8">
            <!-- Storefront Toolbar: Category Filter + Search + Price Cycle -->
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3.5 mb-4 sm:mb-5">
              <div class="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
                ${categoryTabs
                  .map((tab) => {
                    const active = STATE.landingCategory === tab.id;
                    return `
                      <button type="button" data-cat-tab="${tab.id}" class="px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                      }">
                        ${escapeHtml(tab.label)} <span class="${active ? 'text-slate-300' : 'text-slate-400'} ml-0.5 tabular-nums">${tab.count}</span>
                      </button>
                    `;
                  })
                  .join('')}
              </div>

              <div class="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5">
                <!-- Search Input -->
                <div class="relative w-full sm:w-52">
                  <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                  <input
                    type="search"
                    id="catalog-search-input"
                    value="${escapeHtml(STATE.landingSearch)}"
                    placeholder="Cari aplikasi..."
                    class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  />
                </div>

                <!-- Bulanan / Tahunan / Beli Putus Toggle -->
                <div class="grid grid-cols-3 sm:inline-flex items-center p-1 bg-white border border-slate-200 rounded-lg shrink-0">
                  <button type="button" data-billing-cycle="monthly" class="px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap text-center ${
                    pricingMode === 'monthly' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }">Bulanan</button>
                  <button type="button" data-billing-cycle="annual" class="px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap text-center ${
                    pricingMode === 'annual' ? 'bg-orange-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }">Tahunan${savedMonths > 0 ? '<span class="hidden sm:inline"> · -' + savedMonths + ' Bln</span>' : ''}</button>
                  <button type="button" data-billing-cycle="buyout" class="px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap text-center ${
                    pricingMode === 'buyout' ? 'bg-slate-950 text-orange-400' : 'text-orange-700 hover:bg-orange-50'
                  }">Beli Putus</button>
                </div>
              </div>
            </div>

            <!-- Product Cards Grid (Shopee-style 2-column mobile feed) -->
            <div id="catalog-product-grid" class="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-5">
              ${renderProductGridHtml()}
            </div>
          </div>
        </section>

        <!-- SECTION 2B: REQUEST APLIKASI CUSTOM SESUAI KEBUTUHAN -->
        <section id="request-aplikasi" class="py-10 sm:py-14 bg-slate-50 border-t border-slate-200 scroll-mt-16">
          <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
              <div class="lg:col-span-5 space-y-4">
                <div class="text-xs font-semibold text-orange-600">Request Aplikasi Custom</div>
                <h2 class="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight leading-tight text-balance">
                  Belum Menemukan Aplikasi yang Sesuai Usaha Anda?
                </h2>
                <p class="text-sm text-slate-600 leading-relaxed">
                  Kirim kebutuhan aplikasi impian Anda langsung ke Admin. Kami siap buatkan aplikasi khusus sesuai alur bisnis, instansi, atau komunitas Anda.
                </p>
                <ol class="space-y-2.5 pt-1 text-xs sm:text-sm text-slate-700">
                  <li class="flex items-start gap-2.5">
                    <span class="font-mono font-bold text-orange-600 shrink-0">01.</span>
                    <span>Konsultasi fitur &amp; estimasi pengerjaan gratis via WhatsApp</span>
                  </li>
                  <li class="flex items-start gap-2.5">
                    <span class="font-mono font-bold text-orange-600 shrink-0">02.</span>
                    <span>Bisa pilih skema langganan bulanan atau beli putus domain sendiri</span>
                  </li>
                  <li class="flex items-start gap-2.5">
                    <span class="font-mono font-bold text-orange-600 shrink-0">03.</span>
                    <span>Sudah mendukung QRIS 0%, cetak struk Bluetooth &amp; laporan Excel</span>
                  </li>
                </ol>
              </div>

              <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
                <form id="landing-custom-request-form" class="space-y-3.5">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Anda / Usaha</label>
                      <input type="text" name="requester_name" required placeholder="Contoh: Bpk. Andi · CV Berkah" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Pilihan Skema</label>
                      <select name="plan_pref" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500">
                        <option value="Langganan Bulanan">Langganan Bulanan</option>
                        <option value="Beli Putus (White-Label)">Beli Putus (White-Label)</option>
                        <option value="Konsultasi Dulu">Konsultasi Dulu</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Aplikasi / Jenis Usaha yang Diinginkan</label>
                    <input type="text" name="app_idea" required placeholder="Contoh: Aplikasi Ekspedisi, Klinik Gigi, Catering, Yayasan, dll." class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Fitur Utama yang Dibutuhkan</label>
                    <textarea name="features" rows="2" required placeholder="Misal: Pencatatan order, tagihan WA otomatis, laporan bulanan &amp; cetak nota" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"></textarea>
                  </div>
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <span class="text-xs text-slate-500">
                      Respon cepat Admin WA <strong class="font-mono text-slate-800">${escapeHtml((() => { const raw = String(platform.owner_wa || BUKAS_CONFIG.ownerWa || '').replace(/[^0-9]/g, ''); const local = raw.startsWith('62') ? '0' + raw.slice(2) : raw; return local.length >= 11 ? local.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3') : local; })())}</strong>
                    </span>
                    <button type="submit" class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                      <i data-lucide="message-circle" class="w-4 h-4"></i>
                      Kirim Request ke Admin
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 3: PERBANDINGAN VISUAL LANGGANAN VS BELI PUTUS -->
        <section id="white-label" class="py-10 sm:py-14 bg-white border-t border-slate-200 scroll-mt-16">
          <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div class="text-center max-w-xl mx-auto">
              <div class="text-xs font-semibold text-orange-600">Fleksibel Sesuai Skala Usaha</div>
              <h2 class="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight mt-1 text-balance">
                Langganan Ringan atau Beli Putus Selamanya
              </h2>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-stretch">
              <!-- Opsi 1: Langganan Cloud -->
              <div class="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 sm:p-7 flex flex-col justify-between gap-6">
                <div class="space-y-4">
                  <div class="text-sm font-bold text-slate-600">Langganan Cloud</div>
                  <div class="flex items-baseline gap-1.5">
                    <span class="font-mono text-3xl sm:text-4xl font-extrabold text-orange-600 tabular-nums leading-none">${formatRp(minMonthlyPrice)}</span>
                    <span class="text-xs sm:text-sm text-slate-500 font-medium">/bulan</span>
                  </div>
                  <ul class="space-y-2.5 text-sm text-slate-700 pt-2 border-t border-slate-200/80">
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0"></i> Terima beres tanpa beli hosting</li>
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0"></i> Aktif 5 menit di HP &amp; laptop</li>
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0"></i> Hemat ${savedMonths} bulan untuk paket tahunan</li>
                  </ul>
                </div>
                <button type="button" data-slide-cta="catalog" class="w-full py-3 px-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-bold hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors whitespace-nowrap">
                  Pilih Aplikasi &amp; Langganan
                </button>
              </div>

              <!-- Opsi 2: Beli Putus White-Label (Focal Anchor) -->
              <div class="rounded-2xl bg-slate-950 text-white p-6 sm:p-7 flex flex-col justify-between gap-6 shadow-xl shadow-slate-950/15">
                <div class="space-y-4">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm font-bold text-orange-400">Beli Putus White-Label</span>
                    <span class="text-xs font-semibold text-orange-300">Paling Hemat</span>
                  </div>
                  <div class="flex items-baseline gap-1.5 flex-wrap">
                    <span class="font-mono text-3xl sm:text-4xl font-extrabold text-white tabular-nums leading-none">${formatRp(minBuyoutPrice)}</span>
                    <span class="text-xs sm:text-sm text-slate-300 font-medium">/lisensi · 1x bayar</span>
                  </div>
                  <ul class="space-y-2.5 text-sm text-slate-200 pt-2 border-t border-slate-800">
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-orange-400 shrink-0"></i> Sekali bayar, Rp 0 biaya bulanan</li>
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-orange-400 shrink-0"></i> 100% domain, logo &amp; merek sendiri</li>
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-orange-400 shrink-0"></i> File standalone + installer 1 klik</li>
                  </ul>
                </div>
                <div class="space-y-2">
                  <button type="button" data-slide-cta="buyoutMode" class="w-full py-3 px-4 rounded-xl bg-orange-600 text-white text-sm font-extrabold hover:bg-orange-500 transition-colors shadow-lg shadow-orange-950/40 whitespace-nowrap">
                    Beli Lisensi Sekarang
                  </button>
                  <button type="button" id="wl-consult-wa-btn" class="w-full py-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors">
                    Butuh banyak lisensi? Konsultasi via WA
                  </button>
                </div>
              </div>
            </div>

            <!-- CLOSING VISUAL CTA BANNER -->
            <div class="relative rounded-2xl overflow-hidden bg-slate-950 mt-8">
              <img
                src="${BUKAS_CONFIG.images.heroQrisCheckout || BUKAS_CONFIG.images.hero}"
                alt="Aktifkan aplikasi usaha Anda hari ini"
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
                onerror="this.style.display='none'"
                class="absolute inset-0 w-full h-full object-cover object-center opacity-30"
              />
              <div class="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/80 to-slate-950/60"></div>
              <div class="relative px-6 py-8 sm:px-10 sm:py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div class="max-w-lg">
                  <h3 class="font-display font-extrabold text-xl sm:text-2xl text-white leading-tight text-balance drop-shadow-sm">
                    Siap Pakai Hari Ini? Aktif dalam 5 Menit.
                  </h3>
                  <p class="text-xs sm:text-sm text-slate-100 mt-1">
                    Bingung memilih aplikasi yang pas? Tim kami bantu pilihkan gratis.
                  </p>
                </div>
                <button type="button" id="closing-wa-btn" class="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white text-sm font-extrabold hover:bg-emerald-500 transition-colors shadow-lg whitespace-nowrap shrink-0">
                  <i data-lucide="message-circle" class="w-4 h-4"></i>
                  Chat WhatsApp Sekarang
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 4: FAQ RINGKAS (COLLAPSED BY DEFAULT) -->
        <section id="faq" class="py-10 bg-slate-50/60 border-t border-slate-200">
          <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between gap-4 mb-4">
              <h2 class="font-display font-bold text-lg text-slate-900">Pertanyaan Umum</h2>
              <button type="button" id="faq-wa-btn" class="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap">Butuh bantuan? Chat WA</button>
            </div>

            <div class="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden">
              ${faqsList
                .map((item, idx) => {
                  const isOpen = STATE.openFaqIndex === idx;
                  return `
                    <div>
                      <button type="button" data-faq-toggle="${idx}" class="w-full px-4 py-3 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                        <span class="font-semibold text-sm text-slate-900">${escapeHtml(item.q)}</span>
                        <i data-lucide="${isOpen ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 text-slate-400 shrink-0"></i>
                      </button>
                      ${
                        isOpen
                          ? `<div class="px-4 pb-3.5 text-sm text-slate-600 leading-relaxed">${escapeHtml(item.a)}</div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </section>

        <!-- FOOTER -->
        <footer class="bg-slate-950 text-slate-400">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-4">
            <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div class="space-y-2">
                <div>${UI.renderBrandLogo({ dark: true, size: 'md' })}</div>
                <p class="flex items-start gap-1.5 text-xs text-slate-400 leading-relaxed max-w-md">
                  <i data-lucide="map-pin" class="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5"></i>
                  <span><strong class="text-slate-300 font-semibold">Office:</strong> Jl. Sumberkepuh Ds.Butuh Kec.Kras Kab.Kediri Jawa Timur 64172</span>
                </p>
                <p class="flex items-center gap-1.5 text-xs text-slate-400">
                  <i data-lucide="message-circle" class="w-3.5 h-3.5 text-emerald-400 shrink-0"></i>
                  <button type="button" id="footer-wa-btn" class="inline-flex items-center gap-1.5 hover:text-emerald-300 transition-colors text-left">
                    <strong class="text-slate-300 font-semibold">WhatsApp Admin:</strong>
                    <span class="font-mono text-emerald-400 font-semibold">${escapeHtml((() => { const raw = String(platform.owner_wa || BUKAS_CONFIG.ownerWa || '').replace(/[^0-9]/g, ''); const local = raw.startsWith('62') ? '0' + raw.slice(2) : raw; return local.length >= 11 ? local.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3') : local; })())}</span>
                  </button>
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                <button type="button" id="footer-changelog-btn" class="text-orange-400 hover:text-orange-300 font-semibold transition-colors">Update ${escapeHtml(API.getLatestVersion ? API.getLatestVersion() : 'v2.8.0')}</button>
                <button type="button" id="footer-terms-btn" class="hover:text-white transition-colors">Syarat &amp; Ketentuan</button>
                <button type="button" id="footer-privacy-btn" class="hover:text-white transition-colors">Kebijakan Privasi (UU PDP)</button>
                <button type="button" id="footer-abuse-btn" class="hover:text-rose-300 transition-colors">Laporkan Penyalahgunaan</button>
                <button type="button" id="footer-share-btn" class="hover:text-white transition-colors">Bagikan Web</button>
                <button type="button" id="footer-affiliate-btn" class="${affiliateRegOpen ? 'text-orange-400 hover:text-orange-300 font-semibold' : 'text-slate-500 hover:text-slate-300 font-medium'} transition-colors">${affiliateRegOpen ? 'Program Affiliate' : 'Program Affiliate (Ditutup)'}</button>
              </div>
            </div>
            <div class="pt-4 border-t border-slate-800/80 text-[11px] text-slate-500 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>mdigi.my.id bertindak sebagai penyedia perangkat lunak (SaaS &amp; White-Label). Seluruh konten, transaksi, dokumen, dan operasional pada akun/domain merupakan tanggung jawab penuh masing-masing pengguna sesuai hukum Republik Indonesia.</span>
            </div>
          </div>
        </footer>
      </div>
    `;

    // Helper: bind interactive buttons inside #catalog-product-grid
    const bindCatalogCardActions = (scopeEl) => {
      if (!scopeEl) return;
      scopeEl.querySelectorAll('[data-demo-tenant]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openTenantDemo(btn.getAttribute('data-demo-tenant'));
        });
      });
      scopeEl.querySelectorAll('[data-buy-app]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const appKey = btn.getAttribute('data-buy-app');
          const plan = BUKAS_CONFIG.pricing[appKey] || BUKAS_CONFIG.pricing.sekolah;
          STATE.pricingApp = appKey;
          openPlanOrderModal(appKey, plan);
        });
      });
      scopeEl.querySelectorAll('[data-buyout-app]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const appKey = btn.getAttribute('data-buyout-app');
          STATE.pricingApp = appKey;
          openBuyoutOrderModal(appKey);
        });
      });
      scopeEl.querySelectorAll('[data-quickview-app]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openAppQuickViewModal(btn.getAttribute('data-quickview-app'));
        });
      });
      const resetBtn = scopeEl.querySelector('#catalog-reset-btn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          STATE.landingSearch = '';
          STATE.landingCategory = 'all';
          renderLandingPage(root);
          refreshIcons();
        });
      }
    };

    bindCatalogCardActions(document.getElementById('catalog-product-grid'));
    bindCatalogCardActions(document.getElementById('white-label'));

    const wlConsultBtn = document.getElementById('wl-consult-wa-btn');
    if (wlConsultBtn) {
      wlConsultBtn.addEventListener('click', () => {
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Konsultasi Paket White-Label & Multi-Lisensi',
          message: `Halo *${platform.owner_name || 'Admin mdigi.my.id'}*, saya tertarik dengan Paket Standalone White-Label (Beli Putus / Tanpa Langganan). Mohon info penawaran untuk pembelian lisensi.`,
        });
      });
    }

    const customReqForm = document.getElementById('landing-custom-request-form');
    if (customReqForm) {
      customReqForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(customReqForm);
        const requesterName = String(fd.get('requester_name') || '').trim();
        const appIdea = String(fd.get('app_idea') || '').trim();
        const planPref = String(fd.get('plan_pref') || 'Konsultasi Dulu').trim();
        const features = String(fd.get('features') || '').trim();
        if (!requesterName || !appIdea || !features) {
          UI.toast('Harap lengkapi nama, jenis aplikasi, dan kebutuhan fitur terlebih dahulu.', 'warning');
          return;
        }
        if (window.CloudSync && typeof window.CloudSync.submitCustomRequest === 'function') {
          const saved = await window.CloudSync.submitCustomRequest({
            requester_name: requesterName,
            app_idea: appIdea,
            plan_pref: planPref,
            features,
          });
          if (saved && saved.ok) {
            UI.toast('Request aplikasi custom Anda sudah tersimpan ke Admin.', 'success');
          }
        }
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Request Aplikasi Custom — ' + (platform.brand_name || 'mdigi.my.id'),
          message: [
            `Halo *${platform.owner_name || 'Admin mdigi.my.id'}*, saya ingin request pembuatan aplikasi custom:`,
            '',
            `• Nama / Usaha: *${requesterName}*`,
            `• Jenis Aplikasi: *${appIdea}*`,
            `• Pilihan Skema: ${planPref}`,
            `• Fitur Utama: ${features}`,
            '',
            'Mohon info estimasi pengerjaan dan penawarannya. Terima kasih!',
          ].join('\n'),
        });
      });
    }

    // Slide Banner Carousel Controller (in-place DOM transform, no full re-render)
    const track = document.getElementById('hero-carousel-track');
    const carousel = document.getElementById('hero-carousel');
    const goToSlide = (nextIdx) => {
      const total = slides.length;
      STATE.landingBannerIndex = ((nextIdx % total) + total) % total;
      if (track) {
        track.style.transform = `translateX(-${STATE.landingBannerIndex * 100}%)`;
      }
      root.querySelectorAll('[data-slide-dot]').forEach((dot) => {
        const dIdx = Number(dot.getAttribute('data-slide-dot'));
        if (dIdx === STATE.landingBannerIndex) {
          dot.className = 'h-1.5 w-6 rounded-full bg-white transition-all';
        } else {
          dot.className = 'h-1.5 w-2 rounded-full bg-white/50 hover:bg-white/80 transition-all';
        }
      });
    };

    const prevBtn = document.getElementById('carousel-prev');
    const nextBtn = document.getElementById('carousel-next');
    if (prevBtn) prevBtn.addEventListener('click', () => goToSlide(STATE.landingBannerIndex - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => goToSlide(STATE.landingBannerIndex + 1));

    root.querySelectorAll('[data-slide-dot]').forEach((dot) => {
      dot.addEventListener('click', () => {
        goToSlide(Number(dot.getAttribute('data-slide-dot')));
      });
    });

    // Touch swipe for mobile carousel
    if (carousel) {
      let touchStartX = 0;
      carousel.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches && e.touches[0]) touchStartX = e.touches[0].clientX;
        },
        { passive: true }
      );
      carousel.addEventListener(
        'touchend',
        (e) => {
          if (!e.changedTouches || !e.changedTouches[0]) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          if (Math.abs(dx) > 40) {
            goToSlide(dx < 0 ? STATE.landingBannerIndex + 1 : STATE.landingBannerIndex - 1);
          }
        },
        { passive: true }
      );

      // Autoplay every 5.5s, pause on hover, respect prefers-reduced-motion
      const prefersReduced =
        typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let carouselHovered = false;
      carousel.addEventListener('mouseenter', () => {
        carouselHovered = true;
      });
      carousel.addEventListener('mouseleave', () => {
        carouselHovered = false;
      });
      if (!prefersReduced) {
        landingBannerTimer = setInterval(() => {
          if (STATE.mode !== 'landing') {
            clearLandingBannerTimer();
            return;
          }
          if (!carouselHovered) {
            goToSlide(STATE.landingBannerIndex + 1);
          }
        }, 5500);
      }
    }

    // Slide CTA buttons
    root.querySelectorAll('[data-slide-cta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-slide-cta') || '';
        if (action === 'catalog') {
          const el = document.getElementById('pilihan-aplikasi');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        } else if (action === 'whitelabel') {
          const el = document.getElementById('white-label');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        } else if (action === 'buyoutMode') {
          STATE.pricingMode = 'buyout';
          STATE.pricingAnnual = false;
          renderLandingPage(root);
          refreshIcons();
          const el = document.getElementById('pilihan-aplikasi');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        } else if (action === 'waConsult') {
          const selectedAppPrice = getAppPrice(STATE.pricingApp, platform);
          UI.openWaModal({
            phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
            recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
            title: 'Konsultasi & Pemesanan ' + (platform.brand_name || 'mdigi.my.id'),
            message: `Halo *${platform.owner_name || 'Admin mdigi.my.id'}*, saya ingin tanya & pesan aplikasi ${activeAppMeta.label} (${formatRp(selectedAppPrice)}/bln atau Beli Putus White-Label).`,
          });
        } else if (action === 'annual') {
          STATE.pricingMode = 'annual';
          STATE.pricingAnnual = true;
          renderLandingPage(root);
          refreshIcons();
          const el = document.getElementById('pilihan-aplikasi');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        } else if (action.startsWith('demo:')) {
          openTenantDemo(action.slice(5));
        } else if (action.startsWith('cat:')) {
          STATE.landingCategory = action.slice(4);
          renderLandingPage(root);
          refreshIcons();
          const el = document.getElementById('pilihan-aplikasi');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    // Category filter tabs
    root.querySelectorAll('[data-cat-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.landingCategory = btn.getAttribute('data-cat-tab') || 'all';
        renderLandingPage(root);
        refreshIcons();
      });
    });

    // Live search input (updates product grid in place to preserve cursor focus)
    const searchInput = document.getElementById('catalog-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        STATE.landingSearch = e.target.value || '';
        const gridEl = document.getElementById('catalog-product-grid');
        if (gridEl) {
          gridEl.innerHTML = renderProductGridHtml();
          bindCatalogCardActions(gridEl);
          refreshIcons();
        }
      });
    }

    // Billing cycle switch (Bulanan / Tahunan / Beli Putus)
    root.querySelectorAll('[data-billing-cycle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-billing-cycle') || 'monthly';
        STATE.pricingMode = nextMode;
        STATE.pricingAnnual = nextMode === 'annual';
        renderLandingPage(root);
        refreshIcons();
      });
    });

    // Mobile navbar toggle
    const mobileToggle = document.getElementById('landing-mobile-toggle');
    if (mobileToggle) {
      mobileToggle.addEventListener('click', () => {
        STATE.landingMobileMenuOpen = !STATE.landingMobileMenuOpen;
        const panel = document.getElementById('landing-mobile-panel');
        if (panel) panel.classList.toggle('hidden', !STATE.landingMobileMenuOpen);
      });
    }
    root.querySelectorAll('[data-mobile-nav-link]').forEach((link) => {
      link.addEventListener('click', () => {
        STATE.landingMobileMenuOpen = false;
        const panel = document.getElementById('landing-mobile-panel');
        if (panel) panel.classList.add('hidden');
      });
    });

    // WhatsApp consultation buttons
    const openConsultWa = () => {
      const selectedAppPrice = getAppPrice(STATE.pricingApp, platform);
      UI.openWaModal({
        phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
        recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
        title: 'Berlangganan / Tanya ' + (platform.brand_name || 'mdigi.my.id') + ' via WhatsApp',
        message: `Halo *${platform.owner_name || 'Admin mdigi.my.id'}*, saya ingin tanya & berlangganan aplikasi ${activeAppMeta.label} (${formatRp(selectedAppPrice)}/bln).`,
      });
    };

    const navWa = document.getElementById('nav-wa-btn');
    if (navWa) navWa.addEventListener('click', openConsultWa);
    const navWaMobile = document.getElementById('nav-wa-btn-mobile');
    if (navWaMobile) navWaMobile.addEventListener('click', openConsultWa);
    const faqWa = document.getElementById('faq-wa-btn');
    if (faqWa) faqWa.addEventListener('click', openConsultWa);
    const closingWa = document.getElementById('closing-wa-btn');
    if (closingWa) closingWa.addEventListener('click', openConsultWa);
    const footerWa = document.getElementById('footer-wa-btn');
    if (footerWa) footerWa.addEventListener('click', openConsultWa);
    const footerChangelog = document.getElementById('footer-changelog-btn');
    if (footerChangelog && window.AppPowerTools && typeof window.AppPowerTools.openChangelogModal === 'function') {
      footerChangelog.addEventListener('click', () => {
        window.AppPowerTools.openChangelogModal({ isStandalone: false });
      });
    }

    const clearRefBtn = document.getElementById('clear-ref-banner-btn');
    if (clearRefBtn) {
      clearRefBtn.addEventListener('click', () => {
        STATE.activeRefCode = '';
        renderLandingPage(root);
        refreshIcons();
      });
    }

    const navShare = document.getElementById('nav-share-btn');
    if (navShare) navShare.addEventListener('click', openShareWebModal);
    const navShareMobile = document.getElementById('nav-share-btn-mobile');
    if (navShareMobile) {
      navShareMobile.addEventListener('click', () => {
        STATE.landingMobileMenuOpen = false;
        const panel = document.getElementById('landing-mobile-panel');
        if (panel) panel.classList.add('hidden');
        openShareWebModal();
      });
    }
    const footerTerms = document.getElementById('footer-terms-btn');
    if (footerTerms) footerTerms.addEventListener('click', () => openLegalModal('terms'));
    const footerPrivacy = document.getElementById('footer-privacy-btn');
    if (footerPrivacy) footerPrivacy.addEventListener('click', () => openLegalModal('privacy'));
    const footerAbuse = document.getElementById('footer-abuse-btn');
    if (footerAbuse) footerAbuse.addEventListener('click', () => openLegalModal('abuse'));

    const footerShare = document.getElementById('footer-share-btn');
    if (footerShare) footerShare.addEventListener('click', openShareWebModal);

    const footerAff = document.getElementById('footer-affiliate-btn');
    if (footerAff) {
      footerAff.addEventListener('click', openJoinAffiliateModal);
    }

    // FAQ accordion
    root.querySelectorAll('[data-faq-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-faq-toggle'));
        STATE.openFaqIndex = STATE.openFaqIndex === idx ? -1 : idx;
        renderLandingPage(root);
        refreshIcons();
      });
    });
  }

  /* ========================================================================
     3. BAGIAN B — PANEL SUPER ADMIN OWNER (mdigi.my.id + PROGRAM AFFILIATE)
     ======================================================================== */
  function openCreateTenantModal(prefill) {
    const pre = prefill && typeof prefill === 'object' ? prefill : {};
    const platform = API.getPlatformConfig();
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const pSekolah = getAppPrice('sekolah', platform);
    const pBimbel = getAppPrice('bimbel', platform);
    const pPesantren = getAppPrice('pesantren', platform);
    const pPaud = getAppPrice('paud', platform);
    const pCuciMobil = getAppPrice('cucimobil', platform);
    const pBarbershop = getAppPrice('barbershop', platform);
    const pServisHp = getAppPrice('servishp', platform);
    const pRental = getAppPrice('rental', platform);
    const pTokoOnline = getAppPrice('tokoonline', platform);
    const pUndangan = getAppPrice('undangan', platform);
    const pHris = getAppPrice('hris', platform);
    const pEoffice = getAppPrice('eoffice', platform);
    const pCafeResto = getAppPrice('caferesto', platform);
    const pKost = getAppPrice('kost', platform);
    const pRtrwnet = getAppPrice('rtrwnet', platform);
    const pOlahraga = getAppPrice('olahraga', platform);
    const pKoperasi = getAppPrice('koperasi', platform);
    const pGym = getAppPrice('gym', platform);
    const pWarga = getAppPrice('warga', platform);
    const pPetshop = getAppPrice('petshop', platform);
    const pUmroh = getAppPrice('umroh', platform);
    const pGereja = getAppPrice('gereja', platform);
    const pPercetakan = getAppPrice('percetakan', platform);
    const pToko = getAppPrice('toko', platform);
    const pLaundry = getAppPrice('laundry', platform);
    const pApotek = getAppPrice('apotek', platform);
    const pKlinik = getAppPrice('klinik', platform);
    const pBengkel = getAppPrice('bengkel', platform);
    const activeAffiliates = API.getAffiliates().filter((a) => a.status === 'active');

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Tenant Baru</h3>
            <p class="text-xs text-slate-500 mt-0.5">Tarif bulanan otomatis mengikuti kategori aplikasi yang dipilih.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sa-create-tenant-form" class="p-6 space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Perusahaan / Sekolah / Lembaga / Usaha</label>
              <input type="text" name="name" required placeholder="Contoh: Al-Haramain Travel Umroh / Paws & Whiskers / RT 05 RW 02" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Aplikasi</label>
              <select name="app_type" id="sa-new-app-type" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="gereja">mdigi Manajemen Gereja &amp; Jemaat (${formatRp(pGereja)}/bln)</option>
                <option value="umroh">mdigi Travel Umroh &amp; Tour (${formatRp(pUmroh)}/bln)</option>
                <option value="petshop">mdigi Pet Shop, Grooming &amp; Pet Hotel (${formatRp(pPetshop)}/bln)</option>
                <option value="warga">mdigi Kas RT/RW &amp; DKM Masjid (${formatRp(pWarga)}/bln)</option>
                <option value="gym">mdigi Gym, Fitness &amp; Studio (${formatRp(pGym)}/bln)</option>
                <option value="koperasi">mdigi Koperasi Simpan Pinjam (${formatRp(pKoperasi)}/bln)</option>
                <option value="olahraga">mdigi Booking Lapangan (${formatRp(pOlahraga)}/bln)</option>
                <option value="rtrwnet">mdigi Billing WiFi / RT-RW Net (${formatRp(pRtrwnet)}/bln)</option>
                <option value="kost">mdigi Kost &amp; Kontrakan (${formatRp(pKost)}/bln)</option>
                <option value="caferesto">mdigi Cafe &amp; Resto (${formatRp(pCafeResto)}/bln)</option>
                <option value="eoffice">mdigi E-Office &amp; Arsip (${formatRp(pEoffice)}/bln)</option>
                <option value="hris">mdigi HRIS &amp; Payroll (${formatRp(pHris)}/bln)</option>
                <option value="undangan">mdigi Undangan &amp; Event (${formatRp(pUndangan)}/bln)</option>
                <option value="tokoonline">mdigi Toko Online UMKM (${formatRp(pTokoOnline)}/bln)</option>
                <option value="cucimobil">mdigi Cuci Mobil &amp; Motor (${formatRp(pCuciMobil)}/bln)</option>
                <option value="barbershop">mdigi Barbershop &amp; Salon (${formatRp(pBarbershop)}/bln)</option>
                <option value="servishp">mdigi Servis HP &amp; Elektronik (${formatRp(pServisHp)}/bln)</option>
                <option value="rental">mdigi Rental &amp; Sewa (${formatRp(pRental)}/bln)</option>
                <option value="sekolah" selected>mdigi Sekolah (${formatRp(pSekolah)}/bln)</option>
                <option value="bimbel">mdigi Bimbel &amp; Kursus (${formatRp(pBimbel)}/bln)</option>
                <option value="pesantren">mdigi Pesantren &amp; Tahfidz (${formatRp(pPesantren)}/bln)</option>
                <option value="paud">mdigi PAUD &amp; Daycare (${formatRp(pPaud)}/bln)</option>
                <option value="toko">mdigi Toko Umum (${formatRp(pToko)}/bln)</option>
                <option value="bengkel">mdigi Bengkel (${formatRp(pBengkel)}/bln)</option>
                <option value="percetakan">mdigi Percetakan (${formatRp(pPercetakan)}/bln)</option>
                <option value="laundry">mdigi Laundry (${formatRp(pLaundry)}/bln)</option>
                <option value="apotek">mdigi Apotek (${formatRp(pApotek)}/bln)</option>
                <option value="klinik">mdigi Klinik &amp; Bidan (${formatRp(pKlinik)}/bln)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Masa Aktif Awal</label>
              <select name="duration_days" id="sa-new-duration-days" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="30" selected>30 Hari (${formatRp(pSekolah)})</option>
                <option value="365">365 Hari / 1 Tahun (${formatRp(pSekolah * yearlyMonths)})</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Subdomain</label>
              <div class="flex items-center rounded-lg border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-cyan-500">
                <input type="text" name="subdomain" placeholder="smknusantara" class="w-full px-3 py-2.5 text-sm font-mono focus:outline-none" />
                <span class="px-2.5 py-2.5 bg-slate-50 border-l border-slate-200 text-xs font-mono text-slate-500 shrink-0">.mdigi.my.id</span>
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">No. WA Admin Tenant</label>
              <input type="tel" name="admin_wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Mitra Affiliate / Referral (Opsional)</label>
              <select name="referred_by" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="">— Penjualan Langsung (Tanpa Affiliate) —</option>
                ${activeAffiliates
                  .map((a) => {
                    const subCalc = API.calculateAffiliateCommission('subscription', a, 0);
                    return `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)} · Kode ${escapeHtml(a.code)} (Komisi Langganan: ${escapeHtml(subCalc.label)})</option>`;
                  })
                  .join('')}
              </select>
              <p class="text-[11px] text-slate-500 mt-1">${
                API.getAffiliateSettings().subscription_commission_enabled !== false
                  ? 'Jika dipilih, komisi langganan otomatis masuk ke saldo pending mitra affiliate tersebut.'
                  : 'Catatan: Komisi langganan saat ini sedang dinonaktifkan pada pengaturan affiliate.'
              }</p>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              <i data-lucide="plus-circle" class="w-4 h-4"></i>
              Aktifkan Tenant Baru
            </button>
          </div>
        </form>
      </div>
    `);

    const appSelect = document.getElementById('sa-new-app-type');
    const durSelect = document.getElementById('sa-new-duration-days');
    const syncDurationLabels = () => {
      if (!appSelect || !durSelect) return;
      const chosenPrice = getAppPrice(appSelect.value, platform);
      if (durSelect.options[0]) durSelect.options[0].textContent = `30 Hari (${formatRp(chosenPrice)})`;
      if (durSelect.options[1]) durSelect.options[1].textContent = `365 Hari / 1 Tahun (${formatRp(chosenPrice * yearlyMonths)})`;
    };
    if (appSelect && durSelect) {
      appSelect.addEventListener('change', syncDurationLabels);
    }

    const form = document.getElementById('sa-create-tenant-form');
    if (form) {
      if (pre.name && form.elements.name) form.elements.name.value = String(pre.name);
      if (pre.app_type && appSelect && Array.from(appSelect.options).some((o) => o.value === pre.app_type)) {
        appSelect.value = pre.app_type;
      }
      if (pre.duration_days && durSelect) {
        durSelect.value = Number(pre.duration_days) >= 365 ? '365' : '30';
      }
      if (pre.admin_wa && form.elements.admin_wa) form.elements.admin_wa.value = String(pre.admin_wa);
      if (pre.subdomain && form.elements.subdomain) form.elements.subdomain.value = String(pre.subdomain);
      if (pre.referred_code && form.elements.referred_by) {
        const matchedAff = activeAffiliates.find((a) => String(a.code || '').toUpperCase() === String(pre.referred_code).toUpperCase());
        if (matchedAff) form.elements.referred_by.value = matchedAff.id;
      }
      syncDurationLabels();

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const refId = String(fd.get('referred_by') || '');
        const created = API.createTenant({
          name: String(fd.get('name') || ''),
          subdomain: String(fd.get('subdomain') || ''),
          app_type: String(fd.get('app_type') || 'sekolah'),
          admin_wa: String(fd.get('admin_wa') || ''),
          duration_days: Number(fd.get('duration_days') || 30),
          referred_by: refId,
        });
        if (pre.orderId && window.CloudSync && typeof window.CloudSync.updateOrderStatus === 'function') {
          await window.CloudSync.updateOrderStatus('order', pre.orderId, 'aktif');
        }
        UI.closeModal();
        UI.toast(
          created.referred_code
            ? `Tenant "${created.name}" aktif! Komisi affiliate (${created.referred_code}) otomatis dicatat.`
            : `Tenant "${created.name}" (${created.subdomain}.mdigi.my.id) berhasil dibuat!`,
          'success'
        );
        renderAll();
      });
    }
  }

  function openAffiliateFormModal(existingAff) {
    const isEdit = Boolean(existingAff);
    const settings = API.getAffiliateSettings();
    const fallbackSubType = settings.subscription_commission_type === 'percent' ? 'percent' : 'flat';
    const fallbackSubFlat = Number.isFinite(Number(settings.subscription_commission_flat))
      ? Math.max(0, Math.round(Number(settings.subscription_commission_flat)))
      : 10000;
    const fallbackSubPct = Number.isFinite(Number(settings.default_commission_pct)) && Number(settings.default_commission_pct) > 0
      ? Math.min(80, Math.max(1, Math.round(Number(settings.default_commission_pct))))
      : 20;
    const fallbackWlType = settings.whitelabel_commission_type === 'percent' ? 'percent' : 'flat';
    const fallbackWlFlat = Number.isFinite(Number(settings.whitelabel_commission_flat))
      ? Math.max(0, Math.round(Number(settings.whitelabel_commission_flat)))
      : 10000;
    const fallbackWlPct = Number.isFinite(Number(settings.whitelabel_commission_pct)) && Number(settings.whitelabel_commission_pct) > 0
      ? Math.min(80, Math.max(1, Math.round(Number(settings.whitelabel_commission_pct))))
      : 10;

    const d = existingAff || {
      name: '',
      code: '',
      wa: '',
      bank: '',
      subscription_commission_type: fallbackSubType,
      subscription_commission_flat: fallbackSubFlat,
      commission_pct: fallbackSubPct,
      whitelabel_commission_type: fallbackWlType,
      whitelabel_commission_flat: fallbackWlFlat,
      whitelabel_commission_pct: fallbackWlPct,
      status: 'active',
      note: '',
    };
    const defaultSubType = d.subscription_commission_type === 'percent' ? 'percent' : d.subscription_commission_type === 'flat' ? 'flat' : fallbackSubType;
    const defaultSubFlat = Number.isFinite(Number(d.subscription_commission_flat)) ? Math.max(0, Math.round(Number(d.subscription_commission_flat))) : fallbackSubFlat;
    const defaultSubPct = Number.isFinite(Number(d.commission_pct)) && Number(d.commission_pct) > 0 ? Math.min(80, Math.max(1, Math.round(Number(d.commission_pct)))) : fallbackSubPct;
    const defaultWlType = d.whitelabel_commission_type === 'percent' ? 'percent' : d.whitelabel_commission_type === 'flat' ? 'flat' : fallbackWlType;
    const defaultWlFlat = Number.isFinite(Number(d.whitelabel_commission_flat)) ? Math.max(0, Math.round(Number(d.whitelabel_commission_flat))) : fallbackWlFlat;
    const defaultWlPct = Number.isFinite(Number(d.whitelabel_commission_pct)) && Number(d.whitelabel_commission_pct) > 0 ? Math.min(80, Math.max(1, Math.round(Number(d.whitelabel_commission_pct)))) : fallbackWlPct;

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit Mitra Affiliate' : 'Tambah Mitra Affiliate Baru'}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Atur kode referral serta tarif terpisah untuk komisi langganan dan komisi jual lisensi.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sa-affiliate-form" class="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Mitra / Sales / Reseller</label>
              <input type="text" name="name" required value="${escapeHtml(d.name)}" placeholder="Contoh: Arif Rahman" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral Unik</label>
              <input type="text" name="code" value="${escapeHtml(d.code)}" placeholder="Otomatis jika kosong (cth: ARIF10)" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Mitra</label>
              <input type="tel" name="wa" required value="${escapeHtml(d.wa)}" placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
          </div>

          <!-- Blok Terpisah 1: Komisi Langganan Aplikasi -->
          <div class="rounded-xl border border-cyan-200 bg-cyan-50/40 p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-cyan-900">1. Komisi Langganan Aplikasi (SaaS)</span>
              <span class="text-[11px] font-semibold ${settings.subscription_commission_enabled !== false ? 'text-cyan-700' : 'text-rose-600'}">${settings.subscription_commission_enabled !== false ? 'Global Aktif' : 'Global Nonaktif'}</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-semibold text-slate-700 mb-1">Tipe Komisi Langganan</label>
                <select name="subscription_commission_type" id="sa-aff-modal-sub-type" class="w-full px-3 py-2 rounded-lg border border-cyan-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500">
                  <option value="flat" ${defaultSubType === 'flat' ? 'selected' : ''}>Flat (Rp / Transaksi)</option>
                  <option value="percent" ${defaultSubType === 'percent' ? 'selected' : ''}>Persentase (% dari Tagihan)</option>
                </select>
              </div>
              <div id="sa-aff-modal-sub-flat-wrap" class="${defaultSubType === 'flat' ? '' : 'hidden'}">
                <label class="block text-[11px] font-semibold text-slate-700 mb-1">Nominal Flat (Rp / Transaksi)</label>
                <input type="number" name="subscription_commission_flat" min="0" step="1000" value="${defaultSubFlat}" class="w-full px-3 py-2 rounded-lg border border-cyan-200 bg-white text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
              <div id="sa-aff-modal-sub-pct-wrap" class="${defaultSubType === 'percent' ? '' : 'hidden'}">
                <label class="block text-[11px] font-semibold text-slate-700 mb-1">Persentase Langganan (%)</label>
                <input type="number" name="commission_pct" min="1" max="80" value="${defaultSubPct}" class="w-full px-3 py-2 rounded-lg border border-cyan-200 bg-white text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
            </div>
          </div>

          <!-- Blok Terpisah 2: Komisi Jual Lisensi White-Label -->
          <div class="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-emerald-900">2. Komisi Jual Lisensi White-Label (Beli Putus)</span>
              <span class="text-[11px] font-semibold ${settings.whitelabel_commission_enabled !== false ? 'text-emerald-700' : 'text-rose-600'}">${settings.whitelabel_commission_enabled !== false ? 'Global Aktif' : 'Global Nonaktif'}</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-semibold text-slate-700 mb-1">Tipe Komisi Jual Lisensi</label>
                <select name="whitelabel_commission_type" id="sa-aff-modal-wl-type" class="w-full px-3 py-2 rounded-lg border border-emerald-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500">
                  <option value="flat" ${defaultWlType === 'flat' ? 'selected' : ''}>Flat (Rp / Lisensi)</option>
                  <option value="percent" ${defaultWlType === 'percent' ? 'selected' : ''}>Persentase (% dari Harga Lisensi)</option>
                </select>
              </div>
              <div id="sa-aff-modal-wl-flat-wrap" class="${defaultWlType === 'flat' ? '' : 'hidden'}">
                <label class="block text-[11px] font-semibold text-slate-700 mb-1">Nominal Flat (Rp / Lisensi)</label>
                <input type="number" name="whitelabel_commission_flat" min="0" step="1000" value="${defaultWlFlat}" class="w-full px-3 py-2 rounded-lg border border-emerald-200 bg-white text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div id="sa-aff-modal-wl-pct-wrap" class="${defaultWlType === 'percent' ? '' : 'hidden'}">
                <label class="block text-[11px] font-semibold text-slate-700 mb-1">Persentase Lisensi (%)</label>
                <input type="number" name="whitelabel_commission_pct" min="1" max="80" value="${defaultWlPct}" class="w-full px-3 py-2 rounded-lg border border-emerald-200 bg-white text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Status Mitra</label>
              <select name="status" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="active" ${d.status !== 'inactive' ? 'selected' : ''}>Aktif (Terima Komisi)</option>
                <option value="inactive" ${d.status === 'inactive' ? 'selected' : ''}>Nonaktif</option>
              </select>
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Rekening Bank / E-Wallet Pencairan</label>
              <input type="text" name="bank" required value="${escapeHtml(d.bank)}" placeholder="Contoh: BCA 5210-1122-33 a.n. Arif Rahman / DANA 0812xxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Wilayah / Catatan Channel Promosi (Opsional)</label>
              <input type="text" name="note" value="${escapeHtml(d.note)}" placeholder="Contoh: Komunitas Percetakan & Laundry Surabaya" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              <i data-lucide="check" class="w-4 h-4"></i>
              ${isEdit ? 'Simpan Perubahan' : 'Simpan Mitra Affiliate'}
            </button>
          </div>
        </form>
      </div>
    `);

    const subTypeSel = document.getElementById('sa-aff-modal-sub-type');
    const subFlatWrap = document.getElementById('sa-aff-modal-sub-flat-wrap');
    const subPctWrap = document.getElementById('sa-aff-modal-sub-pct-wrap');
    if (subTypeSel && subFlatWrap && subPctWrap) {
      subTypeSel.addEventListener('change', () => {
        const isPct = subTypeSel.value === 'percent';
        subFlatWrap.classList.toggle('hidden', isPct);
        subPctWrap.classList.toggle('hidden', !isPct);
      });
    }
    const wlTypeSel = document.getElementById('sa-aff-modal-wl-type');
    const wlFlatWrap = document.getElementById('sa-aff-modal-wl-flat-wrap');
    const wlPctWrap = document.getElementById('sa-aff-modal-wl-pct-wrap');
    if (wlTypeSel && wlFlatWrap && wlPctWrap) {
      wlTypeSel.addEventListener('change', () => {
        const isPct = wlTypeSel.value === 'percent';
        wlFlatWrap.classList.toggle('hidden', isPct);
        wlPctWrap.classList.toggle('hidden', !isPct);
      });
    }

    const form = document.getElementById('sa-affiliate-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'affiliate')) {
          UI.toast('Akses ditolak: Anda tidak memiliki izin mengelola mitra affiliate.', 'error');
          return;
        }
        const fd = new FormData(form);
        const rawSubFlat = Number(fd.get('subscription_commission_flat'));
        const rawSubPct = Number(fd.get('commission_pct'));
        const rawWlFlat = Number(fd.get('whitelabel_commission_flat'));
        const rawWlPct = Number(fd.get('whitelabel_commission_pct'));
        const payload = {
          name: String(fd.get('name') || ''),
          code: String(fd.get('code') || ''),
          subscription_commission_type: String(fd.get('subscription_commission_type') || defaultSubType),
          subscription_commission_flat: Number.isFinite(rawSubFlat) && rawSubFlat >= 0 ? Math.round(rawSubFlat) : defaultSubFlat,
          commission_pct: Number.isFinite(rawSubPct) && rawSubPct > 0 ? Math.min(80, Math.max(1, Math.round(rawSubPct))) : defaultSubPct,
          whitelabel_commission_type: String(fd.get('whitelabel_commission_type') || defaultWlType),
          whitelabel_commission_flat: Number.isFinite(rawWlFlat) && rawWlFlat >= 0 ? Math.round(rawWlFlat) : defaultWlFlat,
          whitelabel_commission_pct: Number.isFinite(rawWlPct) && rawWlPct > 0 ? Math.min(80, Math.max(1, Math.round(rawWlPct))) : defaultWlPct,
          wa: String(fd.get('wa') || ''),
          bank: String(fd.get('bank') || ''),
          status: String(fd.get('status') || 'active'),
          note: String(fd.get('note') || ''),
        };
        if (isEdit) {
          API.updateAffiliate(existingAff.id, payload);
          UI.toast(`Data mitra "${payload.name}" diperbarui.`, 'success');
        } else {
          const created = API.createAffiliate(payload);
          UI.toast(`Mitra "${created.name}" (${created.code}) berhasil ditambahkan!`, 'success');
        }
        UI.closeModal();
        renderAll();
      });
    }
  }

  function openAffiliatePayoutModal(aff, pendingTotal, pendingCount) {
    const defaultRef = 'TRF-AFF-' + Date.now().toString().slice(-4);
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Pencairan Komisi Affiliate</h3>
            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(aff.name)} · Kode ${escapeHtml(aff.code)}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sa-payout-form" class="p-6 space-y-4">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
            <div class="flex justify-between">
              <span class="text-slate-500">Rekening Tujuan</span>
              <span class="font-semibold text-slate-900 text-right">${escapeHtml(aff.bank)}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Jumlah Transaksi Pending</span>
              <span class="font-mono font-semibold text-slate-900 tabular-nums">${pendingCount} komisi</span>
            </div>
            <div class="flex justify-between pt-2 border-t border-slate-200">
              <span class="text-slate-700 font-semibold">Total Dicairkan</span>
              <span class="font-mono font-bold text-base text-emerald-700 tabular-nums">${formatRp(pendingTotal)}</span>
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Referensi Transfer</label>
            <input type="text" name="payout_ref" required value="${escapeHtml(defaultRef)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              <i data-lucide="banknote" class="w-4 h-4"></i>
              Konfirmasi &amp; Kabari WA
            </button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('sa-payout-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'affiliate')) {
          UI.toast('Akses ditolak: Anda tidak memiliki izin mencairkan komisi.', 'error');
          return;
        }
        const fd = new FormData(form);
        const ref = String(fd.get('payout_ref') || defaultRef).trim();
        const res = API.payAffiliateCommissions(aff.id, ref);
        UI.closeModal();
        renderAll();
        if (res.count > 0) {
          UI.toast(`Komisi ${formatRp(res.totalPaid)} untuk ${aff.name} ditandai Lunas (${res.ref}).`, 'success');
          UI.openWaModal({
            phone: aff.wa,
            recipientName: aff.name + ' (Affiliate)',
            title: 'Kirim Konfirmasi Pencairan Komisi',
            message: [
              `Halo Kak *${aff.name}*, komisi affiliate *mdigi.my.id* Anda sudah kami cairkan!`,
              '',
              `• Kode Mitra: *${aff.code}*`,
              `• Jumlah Komisi: ${res.count} transaksi`,
              `• Total Transfer: *${formatRp(res.totalPaid)}*`,
              `• Tujuan: ${aff.bank}`,
              `• No. Ref: ${res.ref}`,
              '',
              `Terima kasih sudah ikut mempercepat penjualan mdigi.my.id. Yuk lanjut sebar link Anda: ${buildReferralUrl(aff.code)}`,
            ].join('\n'),
          });
        }
      });
    }
  }

  function openAffiliatePromoKitModal(aff) {
    const platform = API.getPlatformConfig();
    const link = buildReferralUrl(aff.code);
    const pMin = Math.min(
      getAppPrice('sekolah', platform),
      getAppPrice('bimbel', platform),
      getAppPrice('pesantren', platform),
      getAppPrice('paud', platform),
      getAppPrice('cucimobil', platform),
      getAppPrice('barbershop', platform),
      getAppPrice('servishp', platform),
      getAppPrice('rental', platform),
      getAppPrice('tokoonline', platform),
      getAppPrice('undangan', platform),
      getAppPrice('hris', platform),
      getAppPrice('eoffice', platform),
      getAppPrice('caferesto', platform),
      getAppPrice('kost', platform),
      getAppPrice('rtrwnet', platform),
      getAppPrice('olahraga', platform),
      getAppPrice('koperasi', platform),
      getAppPrice('gym', platform),
      getAppPrice('warga', platform),
      getAppPrice('petshop', platform),
      getAppPrice('umroh', platform),
      getAppPrice('gereja', platform),
      getAppPrice('toko', platform),
      getAppPrice('bengkel', platform),
      getAppPrice('percetakan', platform),
      getAppPrice('laundry', platform),
      getAppPrice('apotek', platform),
      getAppPrice('klinik', platform)
    );
    const affSettings = API.getAffiliateSettings();
    const subCalc = API.calculateAffiliateCommission('subscription', aff, 0, affSettings);
    const wlCalc = API.calculateAffiliateCommission('whitelabel', aff, 0, affSettings);
    const wlUnitPrice = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice('toko', platform) : 199000;
    const scripts = {
      semua: [
        `Halo Bapak/Ibu, kelola *Undangan Digital & Event (Anti-Phishing), Toko Online UMKM, Cuci Mobil, Barbershop/Salon, Servis HP/Laptop, Rental/Sewa, Sekolah, Bimbel, Pesantren, PAUD, Percetakan, Toko, Laundry, Apotek, Klinik, atau Bengkel* makin rapi pakai aplikasi web ringan *mdigi.my.id*!`,
        '',
        `• Langganan mulai *${formatRp(pMin)}/bulan* atau *Beli Putus White-Label ${formatRp(wlUnitPrice)}/aplikasi* (domain & brand sendiri)`,
        `• *QRIS Dinamis 0% potongan* (uang 100% langsung masuk rekening Anda)`,
        `• Cetak struk Thermal 58mm/A5 & tagih/lapor 1-klik ke WhatsApp`,
        `• Bisa langsung *Coba Demo Tanpa Login* dulu`,
        '',
        `Cek & coba demo gratis di sini:`,
        link,
        `(Gunakan kode mitra: *${aff.code}*)`,
      ].join('\n'),
      whitelabel: [
        `Halo Bapak/Ibu Pemilik Usaha / Sekolah / Agensi Digital!`,
        `Sekarang Anda bisa *Beli Putus Aplikasi White-Label* (tanpa biaya langganan bulanan) cuma *${formatRp(wlUnitPrice)} / aplikasi*!`,
        '',
        `• 100% memakai *Domain, Logo & Nama Brand Anda sendiri*`,
        `• Lengkap dengan paket ZIP, database SQL & *Web Installer 1-Klik* siap pasang di hosting sendiri`,
        `• Pilihan 16 aplikasi siap pakai (Toko, Toko Online, Percetakan, Sekolah, Laundry, Apotek, Klinik, Bengkel, Undangan, dll)`,
        '',
        `Cek katalog & pesan lewat link berikut:`,
        link,
        `(Masukkan kode referral: *${aff.code}*)`,
      ].join('\n'),
      sekolah: [
        `Assalamu'alaikum Bapak/Ibu Bendahara & Kepala Sekolah,`,
        `Kenalkan *mdigi Sekolah* — aplikasi web ringan untuk SPP, Tabungan Siswa, Penggajian Guru, Portal Wali Murid cek NIS, dan BKU Read-Only.`,
        `• Biaya hanya *${formatRp(getAppPrice('sekolah', platform))}/bulan* (siswa unlimited)`,
        `• Pembayaran SPP via QRIS Dinamis *0% potongan* langsung ke rekening sekolah`,
        '',
        `Coba demo langsung tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      bimbel: [
        `Halo Owner Bimbel, LKP & Kursus Privat!`,
        `Biar absensi siswa otomatis potong kuota pertemuan, honor tentor terhitung rapi per sesi, dan orang tua otomatis dapat info sisa kuota via WA, pakai *mdigi Bimbel & Kursus*:`,
        `• Absensi 1-klik langsung potong kuota & kirim laporan hadir ke WA Ortu`,
        `• Paket bulanan/pertemuan, QRIS Dinamis 0% potongan & hitung honor tentor otomatis`,
        `• Hanya *${formatRp(getAppPrice('bimbel', platform))}/bulan* unlimited siswa & tentor`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      pesantren: [
        `Assalamu'alaikum Pengasuh, Pengurus & Bendahara Pondok Pesantren / Rumah Tahfidz,`,
        `Kenalkan *mdigi Pesantren & Tahfidz* — aplikasi web lengkap untuk Syahriah bulanan, Buku Mutaba'ah Tahfidz, Dompet Uang Saku Cashless Santri, Perizinan Pulang/Sakit & Portal Wali Santri cek NIS:`,
        `• Uang saku santri terpisah dari kas pondok (aman & transparan)`,
        `• Bayar syahriah via QRIS Dinamis *0% potongan* langsung ke rekening yayasan`,
        `• Hanya *${formatRp(getAppPrice('pesantren', platform))}/bulan* unlimited santri`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      paud: [
        `Halo Bunda & Pengelola PAUD, TK, atau Daycare!`,
        `Kirim Buku Penghubung Harian (mood, porsi makan, tidur siang, suhu tubuh & aktivitas anak) ke WA orang tua cukup 1 klik, plus catat serah terima antar-jemput aman & denda telat otomatis pakai *mdigi PAUD & Daycare*:`,
        `• Tagihan SPP/catering/denda + QRIS Dinamis 0% potongan langsung ke rekening lembaga`,
        `• Data alergi & daftar penjemput resmi selalu tampil jelas saat serah terima`,
        `• Hanya *${formatRp(getAppPrice('paud', platform))}/bulan* unlimited anak didik`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      percetakan: [
        `Halo Bos Percetakan & Digital Printing!`,
        `Biar hitung luas banner (P × L), stiker, brosur, DP & antrean produksi nggak berantakan lagi, cobain *mdigi Percetakan*:`,
        `• Kalkulator PxL & lembaran + biaya finishing otomatis`,
        `• Tracking Desain → Cetak → Siap Ambil + WA otomatis ke pelanggan`,
        `• Hanya *${formatRp(getAppPrice('percetakan', platform))}/bulan*, unlimited nota & QRIS 0% potongan`,
        '',
        `Langsung tes demo tanpa daftar di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      toko: [
        `Halo Pemilik Toko & Warung!`,
        `Mau kasir POS cepat di HP yang otomatis potong stok & hitung laba harian? Coba *mdigi Toko Umum*:`,
        `• Cetak struk Thermal Bluetooth 58mm & kirim struk via WA`,
        `• QRIS Dinamis 0% potongan langsung masuk rekening sendiri`,
        `• Hanya *${formatRp(getAppPrice('toko', platform))}/bulan* unlimited produk`,
        '',
        `Coba demo gratis tanpa login:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      laundry: [
        `Halo Owner Laundry Kiloan & Satuan!`,
        `Catat timbangan desimal (kg), satuan (bed cover/sepatu), parfum, sampai kabari WA cucian siap ambil cukup 1 klik pakai *mdigi Laundry*:`,
        `• Tracking 5 tahap cuci + fleksibel Lunas / DP / Bayar Saat Ambil`,
        `• Cetak nota 58mm & QRIS Dinamis 0% potongan`,
        `• Hanya *${formatRp(getAppPrice('laundry', platform))}/bulan* unlimited nota`,
        '',
        `Coba demo langsung di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      apotek: [
        `Halo Pemilik Apotek & Apoteker!`,
        `Kelola kasir obat bebas (OTC), tebus resep dokter, kontrol nomor batch & peringatan obat hampir kedaluwarsa (ED) lebih rapi pakai *mdigi Apotek*:`,
        `• Cetak struk 58mm, salinan resep A5 & kirim aturan pakai via WA`,
        `• QRIS Dinamis 0% potongan langsung masuk rekening apotek`,
        `• Hanya *${formatRp(getAppPrice('apotek', platform))}/bulan* unlimited SKU obat`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      klinik: [
        `Halo Dokter, Bidan & Pemilik Klinik Pratama!`,
        `Rapikan antrean pasien, rekam medis ringan (TTV, diagnosa, terapi), pengingat kontrol via WA, hingga kasir tindakan & obat pakai *mdigi Klinik & Bidan*:`,
        `• Mendukung Poli Umum, KIA/Kehamilan Bidan, KB & Imunisasi`,
        `• Cetak kwitansi 58mm/A5 & QRIS Dinamis 0% potongan`,
        `• Hanya *${formatRp(getAppPrice('klinik', platform))}/bulan* unlimited pasien`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      bengkel: [
        `Halo Pemilik Bengkel Motor & Mobil!`,
        `Catat Work Order (No. Polisi, KM, Mekanik), potong stok oli & sparepart otomatis, sampai kabari WA saat kendaraan selesai pakai *mdigi Bengkel*:`,
        `• Tracking 5 tahap servis + nota garansi Thermal 58mm & A5`,
        `• Fleksibel Lunas / DP / Bayar Saat Ambil + QRIS 0% potongan`,
        `• Hanya *${formatRp(getAppPrice('bengkel', platform))}/bulan* unlimited WO & sparepart`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      cucimobil: [
        `Halo Owner Cuci Mobil, Doorsmeer & Steam Motor!`,
        `Biar antrean mobil rapi, komisi tukang cuci (% atau flat/unit) terhitung otomatis, dan pelanggan balik terus pakai kartu loyalitas 5x gratis 1x, cobain *mdigi Cuci Mobil & Motor*:`,
        `• Kasir cepat berbasis Plat Nomor + papan antrean 4 tahap & WA siap ambil`,
        `• Komisi pencuci otomatis + QRIS Dinamis 0% potongan & struk 58mm`,
        `• Hanya *${formatRp(getAppPrice('cucimobil', platform))}/bulan* unlimited kendaraan`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      barbershop: [
        `Halo Owner Barbershop, Pangkas Rambut & Salon!`,
        `Kelola kasir jasa cukur + produk pomade/serum, hitung komisi capster terpisah (% jasa vs % produk), dan ingatkan pelanggan repeat order via WA pakai *mdigi Barbershop & Salon*:`,
        `• Booking slot kursi per capster & potong stok produk grooming otomatis`,
        `• QRIS Dinamis 0% potongan + struk thermal 58mm & laporan laba harian`,
        `• Hanya *${formatRp(getAppPrice('barbershop', platform))}/bulan* unlimited capster & transaksi`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      servishp: [
        `Halo Owner Konter Servis HP, Laptop & Elektronik!`,
        `Cetak tanda terima servis lengkap dengan IMEI/SN, kirim ACC estimasi biaya ke WA pelanggan, pantau stok LCD/baterai & hitung laba bersih otomatis pakai *mdigi Servis HP & Elektronik*:`,
        `• Papan progres 5 tahap + pelacak masa garansi (7/14/30/90 hari)`,
        `• Komisi teknisi otomatis + QRIS Dinamis 0% potongan`,
        `• Hanya *${formatRp(getAppPrice('servishp', platform))}/bulan* unlimited tiket servis`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      rental: [
        `Halo Owner Rental Mobil, Motor, Kamera, PS & Alat Outdoor!`,
        `Bebas jadwal bentrok dengan sistem Anti Double-Booking, catat jaminan KTP & deposit, plus kalkulator denda telat otomatis pakai *mdigi Rental & Sewa*:`,
        `• Alert unit terlambat + pengingat WA jatuh tempo 1-klik`,
        `• Laporan ROI per unit aset + QRIS Dinamis 0% & nota kontrak 58mm`,
        `• Hanya *${formatRp(getAppPrice('rental', platform))}/bulan* unlimited unit & kontrak`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      tokoonline: [
        `Halo Owner Brand & Toko Online UMKM!`,
        `Punya website etalase toko online sendiri tanpa potongan marketplace, foto produk otomatis dikompres ke WebP ≤60 KB agar super ngebut, dan order langsung masuk WA pakai *mdigi Toko Online UMKM*:`,
        `• Etalase modern, varian produk, keranjang, hitung ongkir & lacak nomor resi`,
        `• QRIS Dinamis 0% potongan, cetak label pengiriman 58mm & mode CDN/Static JSON 0-EP`,
        `• Hanya *${formatRp(getAppPrice('tokoonline', platform))}/bulan* tanpa potongan komisi transaksi`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      undangan: [
        `Halo WO, EO, Panitia Acara Instansi & Calon Pengantin!`,
        `Sekarang banyak tamu takut klik link undangan digital karena marak penipuan (.apk). Pakai *mdigi Undangan & Event* — satu-satunya yang bisa *unduh Kartu Undangan Gambar HD (PNG/JPG) per nama tamu* langsung dikirim ke WA tanpa kirim link!`,
        `• Mendukung 2 Mode: Pernikahan (Akad/Resepsi/Amplop QRIS 0%) & Acara Resmi Instansi (Kop Surat, Nomor Surat, Perihal, Dresscode, Pejabat & NIP)`,
        `• Lengkap dengan QR Check-In Pass di dalam kartu gambar, Pos Check-In & Suvenir Hari-H, serta Halaman Publik Subdomain (?to=Nama+Tamu)`,
        `• Hanya *${formatRp(getAppPrice('undangan', platform))}/bulan* — bebas buat kartu tamu unlimited`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      hris: [
        `Halo HRD, Owner PT/CV & Pengusaha UMKM!`,
        `Masih rekap absensi, cuti, lembur & hitung gaji karyawan pakai spreadsheet manual yang rawan salah hitung BPJS & PPh 21?`,
        `Pakai *mdigi HRIS, Absensi & Payroll* — sistem HR profesional serba otomatis:`,
        `• Absensi Online GPS Geofencing + Swafoto (WFO/WFH/Dinas Luar) & deteksi keterlambatan otomatis`,
        `• Approval Cuti Tahunan (potong kuota live), Izin, Sakit & Lembur PP 35/2021`,
        `• Payroll Otomatis lengkap BPJS Kesehatan, BPJS TK (JHT+JP) & PPh 21 TER (PP 58/2023)`,
        `• Cetak Slip Gaji A4/A5/58mm, kirim slip via WA & catat otomatis ke Buku Kas (BKU)`,
        `• Hanya *${formatRp(getAppPrice('hris', platform))}/bulan* (karyawan unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      eoffice: [
        `Halo Sekretaris, Tata Usaha, Direktur & Pengelola Instansi/Perusahaan!`,
        `Surat masuk/keluar masih dicatat di buku agenda fisik, disposisi sering lupa ditindaklanjuti, dan arsip kontrak susah dicari saat dibutuhkan?`,
        `Pakai *mdigi E-Office, Persuratan & Arsip Digital* — kantor rapi tanpa kertas (paperless):`,
        `• Buku Agenda Surat Masuk & Keluar dengan penomoran surat otomatis (Kode/Unit/Bulan Romawi/Tahun)`,
        `• 6 Template Naskah Resmi + Persetujuan Pimpinan dengan Tanda Tangan Elektronik QR (TTE) & Kop Surat A4`,
        `• Lembar Disposisi Digital, tracking progres tindak lanjut staf & pengingat otomatis via WA`,
        `• Arsip Digital Terklasifikasi (000–600) lengkap Jadwal Retensi Arsip (JRA) & Notulen Rapat (MoM)`,
        `• Hanya *${formatRp(getAppPrice('eoffice', platform))}/bulan* (surat & arsip unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      caferesto: [
        `Halo Owner Coffee Shop, Cafe, Restoran & Kedai Kuliner!`,
        `Orderan ramai sering bikin dapur salah bikin menu, catatan open bill meja berantakan, atau stok kopi/susu mendadak habis?`,
        `Pakai *mdigi Cafe & Resto* — aplikasi kasir F&B modern tanpa potongan QRIS:`,
        `• Kasir POS lengkap varian (Hot/Ice, Level Pedas, Topping), PB1/Service Charge & Split Bill`,
        `• Denah Meja (Indoor/Outdoor/VIP) + Open Bill & Kartu QR Self-Order langsung dari meja`,
        `• Layar Dapur & Barista (KDS) terpisah antara Bar Kopi & Dapur + cetak tiket thermal 58mm`,
        `• Auto-potong Stok Bahan Baku berbasis resep & laporan BKU harian otomatis`,
        `• Hanya *${formatRp(getAppPrice('caferesto', platform))}/bulan* (menu & meja unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      kost: [
        `Halo Bapak/Ibu Pemilik Kost, Kontrakan & Coliving!`,
        `Sering lupa tagih sewa penghuni yang jatuh tempo, ribet hitung meteran listrik kWh, atau catatan uang deposit & kontrak masih manual?`,
        `Pakai *mdigi Kost & Kontrakan* — kelola kamar & keuangan kost jadi serba otomatis:`,
        `• Denah Kamar per lantai (Terisi, Kosong, Perbaikan) + Check-In / Check-Out & hitung deposit`,
        `• Terbitkan tagihan bulanan massal 1-klik + kalkulator kWh listrik, air & denda telat otomatis`,
        `• Kirim pengingat tagihan ke WA penghuni, bayar QRIS 0%, cetak Kwitansi 58mm & Surat Kontrak A4`,
        `• Dilengkapi Tiket Komplain Kerusakan & Portal Penghuni Mandiri`,
        `• Hanya *${formatRp(getAppPrice('kost', platform))}/bulan* (kamar unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      rtrwnet: [
        `Halo Juragan RT-RW Net & Pengusaha WiFi ISP Lokal!`,
        `Ribet rekap tagihan bulanan pelanggan, lupa isolir yang menunggak, atau masih buat kode voucher hotspot manual satu-satu?`,
        `Pakai *mdigi Billing WiFi / RT-RW Net* — kelola pelanggan PPPoE & keuangan jaringan makin rapi:`,
        `• Terbitkan tagihan bulanan massal 1-klik + tombol Auto-Isolir pelanggan telat & Generator Script MikroTik Winbox`,
        `• Bayar Tunai/Transfer/QRIS Dinamis 0% (otomatis buka isolir & langsung tercatat ke Buku Kas)`,
        `• Generator batch Voucher Hotspot (cetak 58mm + script MikroTik), Monitoring Port ODP, Tiket LOS Merah & Portal Pelanggan`,
        `• Hanya *${formatRp(getAppPrice('rtrwnet', platform))}/bulan* (pelanggan unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      olahraga: [
        `Halo Pengelola Lapangan Padel, GOR Badminton, Futsal & Mini Soccer!`,
        `Jadwal booking sering bentrok di chat WA, repot bedakan tarif Reguler vs Prime-Time, atau lupa catat sisa kuota member klub?`,
        `Pakai *mdigi Booking Lapangan* — kelola venue olahraga modern serba otomatis:`,
        `• Matriks jadwal lapangan per jam dengan proteksi Anti Double-Booking & hitung otomatis tarif Reguler vs Prime-Time`,
        `• Terima DP / Pelunasan via QRIS Dinamis 0% tanpa potongan, cetak struk 58mm & pengingat jadwal 1-klik ke WA`,
        `• Member paket kuota jam (otomatis potong jam saat booking), Kasir Sewa Raket/Bola/Kantin & Portal Booking Mandiri Pemain`,
        `• Hanya *${formatRp(getAppPrice('olahraga', platform))}/bulan* (lapangan & booking unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      koperasi: [
        `Halo Pengurus Koperasi Simpan Pinjam (KSP), Koperasi Karyawan & Koperasi Desa!`,
        `Masih catat Simpanan Pokok/Wajib/Sukarela di buku besar manual, ribet hitung cicilan Flat/Menurun & bagi SHU saat RAT tahunan?`,
        `Pakai *mdigi Koperasi Simpan Pinjam (KSP)* — pembukuan koperasi transparan & siap RAT:`,
        `• Buku Simpanan Pokok, Wajib (Batch 1-Klik bulanan) & Sukarela lengkap cetak bukti 58mm/A5`,
        `• Pengajuan Pinjaman + Kalkulator Bunga Flat vs Menurun/Anuitas, biaya provisi & cetak Surat Akad A4`,
        `• Tagihan Angsuran otomatis hitung denda telat, terima bayar QRIS 0%, kirim pengingat WA & Kalkulator Pembagian SHU RAT`,
        `• Dilengkapi Portal Anggota Mandiri (cek saldo, mutasi & estimasi SHU sendiri)`,
        `• Hanya *${formatRp(getAppPrice('koperasi', platform))}/bulan* (anggota unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      gym: [
        `Halo Owner Gym, Reformer Pilates Studio, Yoga Studio & Sanggar Senam!`,
        `Ribet cek masa aktif member satu-satu, kuota kelas Pilates/Yoga sering bentrok, atau repot rekap komisi Personal Trainer?`,
        `Pakai *mdigi Gym, Fitness & Studio* — manajemen studio modern serba otomatis:`,
        `• Pos Check-In cepat validasi status Aktif/Freeze/Expired + potong kuota visit otomatis & Kasir Daily Pass`,
        `• Manajemen paket bulanan & kuota kelas (Pilates 10x, Yoga Unlimited), fitur Freeze Cuti & pengingat WA H-7`,
        `• Jadwal kelas studio anti-overbook, catatan sesi & komisi Personal Trainer (PT), QRIS 0% & Portal Member Digital`,
        `• Hanya *${formatRp(getAppPrice('gym', platform))}/bulan* (member & kelas unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      warga: [
        `Assalamu'alaikum Bapak/Ibu Pengurus RT/RW, Paguyuban Cluster & DKM Masjid!`,
        `Ingin laporan iuran warga (IPL/keamanan/sampah) dan kas masjid transparan tanpa ribet rekap manual di buku atau Excel?`,
        `Pakai *mdigi Kas RT/RW & DKM Masjid* — lingkungan makin tertib & amanah:`,
        `• Terbitkan tagihan iuran bulanan massal 1-klik, tagih via WA & bayar pakai QRIS Dinamis 0% potongan`,
        `• Cetak Surat Pengantar RT/RW (Domisili, KTP/KK, SKTM, Nikah) format A4 otomatis + papan pengumuman`,
        `• Kas DKM Masjid terpisah 4 pos dana (Kotak Jumat, Pembangunan, Yatim & Qurban) + Portal Transparansi Warga`,
        `• Hanya *${formatRp(getAppPrice('warga', platform))}/bulan* (KK & jamaah unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      petshop: [
        `Halo Owner Pet Shop, Salon Grooming & Pet Hotel!`,
        `Ribet kelola stok pakan & pasir, antrean grooming sering lupa kabari pemilik, atau susah update laporan harian anabul yang menginap di Pet Hotel?`,
        `Pakai *mdigi Pet Shop, Grooming & Pet Hotel* — perawatan anabul makin profesional:`,
        `• Kasir POS pakan, pasir, vitamin & aksesoris dengan auto potong stok + peringatan stok menipis`,
        `• Antrean Grooming 4 tahap (Antre → Mandi → Siap Jemput → Selesai) + hitung komisi groomer otomatis & WA siap jemput`,
        `• Denah Suite Pet Hotel + Buku Harian anabul (makan, pup/pipis, mood) kirim WA 1-klik, pengingat jadwal vaksin tahunan & QRIS 0%`,
        `• Hanya *${formatRp(getAppPrice('petshop', platform))}/bulan* (produk & anabul unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      umroh: [
        `Assalamu'alaikum Pimpinan Biro Travel Umroh (PPIU), KBIHU & Halal Tour Organizer!`,
        `Masih rekap manifest jamaah di Excel, sering kecolongan masa berlaku paspor < 7 bulan, atau ribet hitung cicilan tabungan & komisi agen syiar?`,
        `Pakai *mdigi Travel Umroh & Tour Organizer* — operasional kloter makin amanah & profesional:`,
        `• Kelola Paket & Kloter (Quad/Triple/Double), kuota seat, brosur WA 1-klik & Cetak Manifest A4`,
        `• Checklist dokumen 1-klik (KTP/KK/Paspor/Vaksin), alert Paspor < 7 Bulan, tracking Visa & Koper`,
        `• Tabungan Umroh, DP, Cicilan & Pelunasan via QRIS Dinamis 0% potongan + Kwitansi A5/58mm & BKU otomatis`,
        `• Perhitungan komisi Mitra Agen Syiar per pax, Jadwal Manasik & Portal Jamaah Mandiri`,
        `• Hanya *${formatRp(getAppPrice('umroh', platform))}/bulan* (kloter & jamaah unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      gereja: [
        `Shalom Majelis, Gembala Sidang & Sekretariat Gereja!`,
        `Ingin database jemaat & KK lebih rapi, jadwal pelayan ibadah/musik tidak bentrok, warta jemaat hemat kertas, dan persembahan/perpuluhan QRIS 0% transparan?`,
        `Pakai *mdigi Manajemen Gereja & Jemaat (ChMS)* — pelayanan makin tertib & modern:`,
        `• Database Jemaat & Keluarga (KK), wilayah/komsel, status Baptis/Sidi, pengingat ulang tahun & cetak Surat Keterangan A4`,
        `• Jadwal Ibadah Raya & Sekolah Minggu lengkap Roster Pelayan (Pengkhotbah, WL, Musik, Usher, Multimedia) + WA reminder`,
        `• Persembahan, Perpuluhan, Dana Pembangunan & Diakonia via QRIS Dinamis 0% potongan otomatis masuk Buku Kas Umum (BKU)`,
        `• Warta Jemaat Digital, antrean Pokok Doa & Kunjungan Pastoral, serta Portal Jemaat langsung dari HP`,
        `• Hanya *${formatRp(getAppPrice('gereja', platform))}/bulan* (jemaat unlimited) atau Beli Putus White-Label *${formatRp(wlUnitPrice)}*!`,
        '',
        `Coba demo gratis tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
    };

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Kit Promosi Affiliate — ${escapeHtml(aff.name)}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Skrip broadcast WA siap pakai dengan link <span class="font-mono text-cyan-700">${escapeHtml(link)}</span></p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-6 space-y-4">
          <div class="flex flex-wrap items-center gap-1.5" id="promo-kit-tabs">
            ${[
              { id: 'semua', label: 'Semua App' },
              { id: 'whitelabel', label: 'White-Label' },
              { id: 'gereja', label: 'Gereja & Jemaat' },
              { id: 'umroh', label: 'Travel Umroh' },
              { id: 'petshop', label: 'Pet Shop & Hotel' },
              { id: 'warga', label: 'RT/RW & DKM' },
              { id: 'gym', label: 'Gym & Studio' },
              { id: 'koperasi', label: 'Koperasi KSP' },
              { id: 'olahraga', label: 'Booking Lapangan' },
              { id: 'rtrwnet', label: 'Billing WiFi / RT-RW Net' },
              { id: 'kost', label: 'Kost & Kontrakan' },
              { id: 'caferesto', label: 'Cafe & Resto' },
              { id: 'eoffice', label: 'E-Office & Arsip' },
              { id: 'hris', label: 'HRIS & Payroll' },
              { id: 'undangan', label: 'Undangan & Event' },
              { id: 'tokoonline', label: 'Toko Online' },
              { id: 'cucimobil', label: 'Cuci Mobil' },
              { id: 'barbershop', label: 'Barbershop' },
              { id: 'servishp', label: 'Servis HP' },
              { id: 'rental', label: 'Rental' },
              { id: 'sekolah', label: 'Sekolah' },
              { id: 'bimbel', label: 'Bimbel' },
              { id: 'pesantren', label: 'Pesantren' },
              { id: 'paud', label: 'PAUD' },
              { id: 'percetakan', label: 'Percetakan' },
              { id: 'toko', label: 'Toko' },
              { id: 'laundry', label: 'Laundry' },
              { id: 'apotek', label: 'Apotek' },
              { id: 'klinik', label: 'Klinik/Bidan' },
              { id: 'bengkel', label: 'Bengkel' },
            ]
              .map(
                (t, idx) => `
              <button type="button" data-kit-script="${t.id}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                idx === 0 ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }">${t.label}</button>`
              )
              .join('')}
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1.5">Teks Promosi (Bisa diedit sebelum disalin/dikirim)</label>
            <textarea id="promo-kit-textarea" rows="9" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-cyan-500">${escapeHtml(scripts.semua)}</textarea>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button type="button" id="promo-kit-copy-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i>
              Salin Skrip Promo
            </button>
            <button type="button" id="promo-kit-send-wa-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
              Kirim Kit ke WA Mitra
            </button>
          </div>
        </div>
      </div>
    `);

    const ta = document.getElementById('promo-kit-textarea');
    document.querySelectorAll('[data-kit-script]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-kit-script');
        if (ta && scripts[key]) ta.value = scripts[key];
        document.querySelectorAll('[data-kit-script]').forEach((b) => {
          const isAct = b === btn;
          b.className = `px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            isAct ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
          }`;
        });
      });
    });

    const copyBtn = document.getElementById('promo-kit-copy-btn');
    if (copyBtn && ta) {
      copyBtn.addEventListener('click', () => {
        copyTextToClipboard(ta.value, 'Skrip promosi affiliate disalin!');
      });
    }

    const sendWaBtn = document.getElementById('promo-kit-send-wa-btn');
    if (sendWaBtn && ta) {
      sendWaBtn.addEventListener('click', () => {
        const body = ta.value;
        UI.closeModal();
        const commSummaryText = `komisi langganan *${subCalc.label}* & jual lisensi white-label *${wlCalc.label}*`;
        UI.openWaModal({
          phone: aff.wa,
          recipientName: aff.name + ' (Mitra Affiliate)',
          title: 'Kirim Bahan Promosi ke Mitra Affiliate',
          message: `Halo Kak *${aff.name}*, berikut materi promosi & link referral resmi Anda (*${aff.code}*, ${commSummaryText}). Tinggal forward ke grup WA / calon pelanggan:\n\n---\n${body}`,
        });
      });
    }
  }

  function renderSuperAdmin(root) {
    PWA.resetManifestToDefault();
    updateViewSeoMeta({ view: 'superadmin', tabId: STATE.superAdminTab });
    const platform = API.getPlatformConfig();
    const tenants = API.getTenants();
    const enriched = tenants.map((t) => ({ tenant: t, status: getTenantStatus(t) }));
    const affiliates = API.getAffiliates();
    const commissions = API.getCommissions();
    const affSettings = API.getAffiliateSettings();
    const storageStats = API.getStorageStats();

    const allAppKeysSA = ['gereja', 'umroh', 'petshop', 'warga', 'gym', 'koperasi', 'olahraga', 'rtrwnet', 'kost', 'caferesto', 'eoffice', 'hris', 'undangan', 'tokoonline', 'cucimobil', 'barbershop', 'servishp', 'rental', 'sekolah', 'bimbel', 'pesantren', 'paud', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel'];
    const allAppPricesSA = allAppKeysSA.map((k) => getAppPrice(k, platform));
    const minAppPrice = Math.min.apply(null, allAppPricesSA);
    const maxAppPrice = Math.max.apply(null, allAppPricesSA);
    const monthlyPrice = minAppPrice;
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const yearlyTotal = monthlyPrice * yearlyMonths;
    const warningDays = Number(platform.warning_days) || 5;
    const priceRangeShort =
      minAppPrice === maxAppPrice
        ? `${formatRp(minAppPrice)}/bln`
        : `${minAppPrice / 1000}rb–${maxAppPrice / 1000}rb/bln`;
    const priceRangeFull =
      minAppPrice === maxAppPrice ? formatRp(minAppPrice) : `${formatRp(minAppPrice)}–${formatRp(maxAppPrice)}`;
    const enabledApps = platform.enabled_apps || {
      gereja: true,
      umroh: true,
      petshop: true,
      warga: true,
      gym: true,
      koperasi: true,
      olahraga: true,
      rtrwnet: true,
      kost: true,
      caferesto: true,
      eoffice: true,
      hris: true,
      undangan: true,
      tokoonline: true,
      cucimobil: true,
      barbershop: true,
      servishp: true,
      rental: true,
      sekolah: true,
      bimbel: true,
      pesantren: true,
      paud: true,
      percetakan: true,
      toko: true,
      laundry: true,
      apotek: true,
      klinik: true,
      bengkel: true,
    };
    const appTaglines = platform.app_taglines || {};
    const enabledAppCount = allAppKeysSA.filter((k) => enabledApps[k] !== false).length;
    const faqsList = Array.isArray(platform.faqs) ? platform.faqs : [];

    const activeItems = enriched.filter((x) => !x.status.locked);
    const totalMrr = activeItems.reduce((sum, x) => sum + Number(x.tenant.price_monthly || 0), 0);
    const activeGereja = activeItems.filter((x) => x.tenant.app_type === 'gereja').length;
    const activeUmroh = activeItems.filter((x) => x.tenant.app_type === 'umroh').length;
    const activePetshop = activeItems.filter((x) => x.tenant.app_type === 'petshop').length;
    const activeWarga = activeItems.filter((x) => x.tenant.app_type === 'warga').length;
    const activeGym = activeItems.filter((x) => x.tenant.app_type === 'gym').length;
    const activeKoperasi = activeItems.filter((x) => x.tenant.app_type === 'koperasi').length;
    const activeOlahraga = activeItems.filter((x) => x.tenant.app_type === 'olahraga').length;
    const activeRtrwnet = activeItems.filter((x) => x.tenant.app_type === 'rtrwnet').length;
    const activeKost = activeItems.filter((x) => x.tenant.app_type === 'kost').length;
    const activeCafeResto = activeItems.filter((x) => x.tenant.app_type === 'caferesto').length;
    const activeEoffice = activeItems.filter((x) => x.tenant.app_type === 'eoffice').length;
    const activeHris = activeItems.filter((x) => x.tenant.app_type === 'hris').length;
    const activeUndangan = activeItems.filter((x) => x.tenant.app_type === 'undangan').length;
    const activeTokoOnline = activeItems.filter((x) => x.tenant.app_type === 'tokoonline').length;
    const activeCuciMobil = activeItems.filter((x) => x.tenant.app_type === 'cucimobil').length;
    const activeBarbershop = activeItems.filter((x) => x.tenant.app_type === 'barbershop').length;
    const activeServisHp = activeItems.filter((x) => x.tenant.app_type === 'servishp').length;
    const activeRental = activeItems.filter((x) => x.tenant.app_type === 'rental').length;
    const activeSekolah = activeItems.filter((x) => x.tenant.app_type === 'sekolah').length;
    const activeBimbel = activeItems.filter((x) => x.tenant.app_type === 'bimbel').length;
    const activePesantren = activeItems.filter((x) => x.tenant.app_type === 'pesantren').length;
    const activePaud = activeItems.filter((x) => x.tenant.app_type === 'paud').length;
    const activePercetakan = activeItems.filter((x) => x.tenant.app_type === 'percetakan').length;
    const activeToko = activeItems.filter((x) => x.tenant.app_type === 'toko').length;
    const activeLaundry = activeItems.filter((x) => x.tenant.app_type === 'laundry').length;
    const activeApotek = activeItems.filter((x) => x.tenant.app_type === 'apotek').length;
    const activeKlinik = activeItems.filter((x) => x.tenant.app_type === 'klinik').length;
    const activeBengkel = activeItems.filter((x) => x.tenant.app_type === 'bengkel').length;
    const warningCount = enriched.filter((x) => x.status.code === 'warning').length;
    const lockedCount = enriched.filter((x) => x.status.locked).length;
    const attentionList = enriched.filter((x) => x.status.locked || x.status.code === 'warning');

    // Affiliate summary stats
    const activeAffCount = affiliates.filter((a) => a.status === 'active').length;
    const totalClicks = affiliates.reduce((s, a) => s + (Number(a.clicks) || 0), 0);
    const totalAffSales = commissions.reduce((s, c) => s + (Number(c.sale_amount) || 0), 0);
    const pendingCommList = commissions.filter((c) => c.status === 'pending');
    const paidCommList = commissions.filter((c) => c.status === 'paid');
    const totalPendingComm = pendingCommList.reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
    const totalPaidComm = paidCommList.reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
    const partnersAwaitingPayout = new Set(pendingCommList.map((c) => c.affiliate_id)).size;

    const affById = {};
    affiliates.forEach((a) => {
      affById[a.id] = a;
    });

    const tenantSearchQ = (STATE.superAdminSearch || '').trim().toLowerCase();
    const tenantSearchDigits = tenantSearchQ.replace(/[^0-9]/g, '');
    const filteredTenants = enriched.filter((x) => {
      if (STATE.superAdminFilter !== 'all' && x.tenant.app_type !== STATE.superAdminFilter) return false;
      if (tenantSearchQ) {
        const renewCode = String(computeRenewalUniqueCode(x.tenant));
        const hay = `${x.tenant.name} ${x.tenant.subdomain} ${x.tenant.referred_code || ''} +${renewCode} ${renewCode}`.toLowerCase();
        if (!hay.includes(tenantSearchQ) && !(tenantSearchDigits && renewCode === tenantSearchDigits)) return false;
      }
      return true;
    });

    const searchQ = (STATE.affiliateSearch || '').trim().toLowerCase();
    const filteredAffiliates = affiliates.filter((a) => {
      if (STATE.affiliateFilter !== 'all' && a.status !== STATE.affiliateFilter) return false;
      if (searchQ) {
        const hay = `${a.name} ${a.code} ${a.bank} ${a.note}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    const getCommissionSource = (c) =>
      c && (c.commission_source === 'whitelabel' || Boolean(c.license_id)) ? 'whitelabel' : 'subscription';
    const subCommCount = commissions.filter((c) => getCommissionSource(c) === 'subscription').length;
    const wlCommCount = commissions.filter((c) => getCommissionSource(c) === 'whitelabel').length;
    const filteredCommissions = commissions.filter((c) => {
      if (STATE.commissionFilter !== 'all' && c.status !== STATE.commissionFilter) return false;
      if (STATE.commissionSourceFilter !== 'all' && getCommissionSource(c) !== STATE.commissionSourceFilter) return false;
      return true;
    });

    const standaloneLicenses = typeof API.getStandaloneLicenses === 'function' ? API.getStandaloneLicenses() : [];
    const webAnalytics = typeof API.getWebAnalytics === 'function' ? API.getWebAnalytics() : null;
    const waDaily = (webAnalytics && Array.isArray(webAnalytics.daily) ? webAnalytics.daily : []);
    const waToday = waDaily[waDaily.length - 1] || { visitors: 0, pageviews: 0, demo_clicks: 0, sessions: 0, bounces: 0, sources: {}, devices: {} };
    const wa7 = waDaily.slice(-7);
    const waPrev7 = waDaily.slice(-14, -7);
    const wa7Visitors = wa7.reduce((s, d) => s + (Number(d.visitors) || 0), 0);
    const waPrev7Visitors = waPrev7.reduce((s, d) => s + (Number(d.visitors) || 0), 0);
    const wa7Pageviews = wa7.reduce((s, d) => s + (Number(d.pageviews) || 0), 0);
    const wa7Demos = wa7.reduce((s, d) => s + (Number(d.demo_clicks) || 0), 0);
    const wa7Sessions = wa7.reduce((s, d) => s + (Number(d.sessions) || 0), 0);
    const wa7Bounces = wa7.reduce((s, d) => s + (Number(d.bounces) || 0), 0);
    const wa7BounceRate = wa7Sessions > 0 ? (wa7Bounces / wa7Sessions) * 100 : 0;
    const wa7GrowthPct = waPrev7Visitors > 0 ? ((wa7Visitors - waPrev7Visitors) / waPrev7Visitors) * 100 : 0;
    const wa7Mobile = wa7.reduce((s, d) => s + (Number((d.devices || {}).mobile) || 0), 0);
    const wa7MobilePct = wa7Visitors > 0 ? Math.round((wa7Mobile / wa7Visitors) * 100) : 0;

    const rawNavGroups = [
      {
        label: 'Operasional',
        items: [
          { id: 'overview', label: 'Beranda Owner', shortLabel: 'Beranda', icon: 'layout-dashboard', count: '', countTone: '' },
          {
            id: 'visitors',
            label: 'Visitor Web',
            shortLabel: 'Visitor',
            icon: 'bar-chart-3',
            count: String(Number(waToday.visitors) || 0),
            countTone: 'text-cyan-700 font-bold',
          },
          {
            id: 'tenants',
            label: 'Kelola Tenant',
            shortLabel: 'Tenant',
            icon: 'building-2',
            count: attentionList.length > 0 ? String(attentionList.length) : String(tenants.length),
            countTone: attentionList.length > 0 ? 'text-amber-600 font-bold' : '',
          },
          {
            id: 'licenses',
            label: 'Lisensi & White-Label',
            shortLabel: 'Lisensi',
            icon: 'key-round',
            count: String(standaloneLicenses.length),
            countTone: standaloneLicenses.length > 0 ? 'text-emerald-700 font-bold' : '',
          },
          {
            id: 'affiliate',
            label: 'Mitra Affiliate',
            shortLabel: 'Affiliate',
            icon: 'share-2',
            count: pendingCommList.length > 0 ? String(pendingCommList.length) : String(affiliates.length),
            countTone: pendingCommList.length > 0 ? 'text-amber-600 font-bold' : '',
          },
        ],
      },
      {
        label: 'Pengaturan Platform',
        items: [
          { id: 'catalog', label: 'Harga & Katalog', shortLabel: 'Katalog', icon: 'tags', count: `${enabledAppCount}/${Object.keys(BUKAS_CONFIG.appMeta || {}).length || 28}`, countTone: '' },
          { id: 'platform', label: 'QRIS & Identitas', shortLabel: 'QRIS', icon: 'sliders-horizontal', count: '', countTone: '' },
          { id: 'roles', label: 'Role & Hak Akses', shortLabel: 'Akses', icon: 'shield-check', count: String((Object.keys(BUKAS_CONFIG.appMeta || {}).length || 28) + 1), countTone: '' },
          { id: 'system', label: 'Backup, FAQ & Reset', shortLabel: 'Sistem', icon: 'database', count: '', countTone: '' },
        ],
      },
    ];

    const activePlatformRole = STATE.platformRole || 'owner';
    const activePlatformRoleObj =
      (BUKAS_CONFIG.platformRoles || []).find((r) => r.id === activePlatformRole) || { id: 'owner', label: 'Owner Platform' };

    const navGroups = rawNavGroups
      .map((grp) => ({
        label: grp.label,
        items: grp.items.filter((item) => API.hasPermission('platform', activePlatformRole, item.id)),
      }))
      .filter((grp) => grp.items.length > 0);

    const flatAllowedNav = navGroups.flatMap((g) => g.items);
    const allowedTabs = flatAllowedNav.map((i) => i.id);
    if (allowedTabs.length === 0) {
      allowedTabs.push('overview');
    }
    const tab = allowedTabs.includes(STATE.superAdminTab) ? STATE.superAdminTab : allowedTabs[0];
    STATE.superAdminTab = tab;

    const totalVerticalApps = Object.keys(BUKAS_CONFIG.appMeta || {}).length || 28;
    const pageHeaderMeta = {
      overview: {
        title: 'Beranda Owner',
        desc: `Ringkasan performa ${tenants.length} tenant aktif, trafik web & prioritas harian`,
      },
      visitors: {
        title: 'Analitik Visitor Web',
        desc: 'Pantau pengunjung unik, pageviews, sumber trafik, perangkat & konversi demo secara real-time',
      },
      tenants: {
        title: 'Kelola Tenant',
        desc: 'Perpanjang langganan 1-klik, kirim pengingat WA, atau kelola paywall',
      },
      licenses: {
        title: 'Lisensi & Paket Standalone White-Label',
        desc: 'Terbitkan kunci lisensi ECDSA P-256 terikat domain & unduh paket beli-putus 1-aplikasi',
      },
      affiliate: {
        title: 'Mitra Affiliate',
        desc: 'Atur komisi referral, bagikan kit WA, dan cairkan saldo mitra',
      },
      catalog: {
        title: 'Harga & Katalog',
        desc: `Atur harga bulanan/tahunan serta visibilitas ${totalVerticalApps} aplikasi vertikal`,
      },
      platform: {
        title: 'QRIS & Identitas',
        desc: 'Kontak WhatsApp Owner, rekening transfer, QRIS Dinamis & broadcast',
      },
      roles: {
        title: 'Role & Hak Akses',
        desc: `Atur izin menu tim platform (/admin) serta default ${totalVerticalApps} aplikasi tenant`,
      },
      system: {
        title: 'Backup, FAQ & Sistem',
        desc: 'Cadangan JSON, daftar FAQ halaman depan, dan reset data demo',
      },
    }[tab];

    const canManageTenants = API.hasPermission('platform', activePlatformRole, 'tenants');
    const canManageLicenses = API.hasPermission('platform', activePlatformRole, 'licenses');
    const canManageAff = API.hasPermission('platform', activePlatformRole, 'affiliate');

    const renderSidebarNav = () =>
      navGroups
        .map(
          (grp) => `
        <div class="pt-3 first:pt-1">
          <div class="px-3 pb-1.5 text-[11px] font-semibold text-slate-400">${escapeHtml(grp.label)}</div>
          <div class="space-y-0.5">
            ${grp.items
              .map((item) => {
                const isAct = tab === item.id;
                return `
                  <button type="button" data-sa-tab="${item.id}" class="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm transition-colors text-left ${
                    isAct
                      ? 'bg-emerald-50 text-emerald-700 font-bold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                  }">
                    <span class="flex items-center gap-2.5 min-w-0">
                      <i data-lucide="${item.icon}" class="w-4 h-4 shrink-0 ${isAct ? 'text-emerald-600' : 'text-slate-400'}"></i>
                      <span class="truncate">${escapeHtml(item.label)}</span>
                    </span>
                    ${
                      item.count
                        ? `<span class="font-mono text-[11px] tabular-nums shrink-0 ${isAct ? 'text-emerald-700 font-bold' : item.countTone || 'text-slate-400'}">${escapeHtml(item.count)}</span>`
                        : ''
                    }
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `
        )
        .join('');

    const loggedInPlatformUser = SESSION.platformUser;
    const sidebarFooterHtml = `
      <div class="space-y-2.5 text-xs">
        ${
          loggedInPlatformUser
            ? `
          <div class="flex items-center gap-2.5 px-1">
            <div class="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 font-display font-bold text-xs flex items-center justify-center shrink-0">
              ${escapeHtml(String(loggedInPlatformUser.name || 'O').slice(0, 1).toUpperCase())}
            </div>
            <div class="min-w-0">
              <div class="font-bold text-slate-900 truncate">${escapeHtml(loggedInPlatformUser.name)}</div>
              <div class="font-mono text-[11px] text-slate-400 truncate">${escapeHtml(loggedInPlatformUser.username)}</div>
            </div>
          </div>
        `
            : ''
        }
        <div class="flex items-center justify-between px-1 pt-2 border-t border-slate-100 text-[11px]">
          <span class="text-slate-500">Rentang Tarif</span>
          <span class="font-mono font-bold text-slate-800 tabular-nums">Rp ${escapeHtml(priceRangeShort.replace(/^Rp\s*/, ''))}</span>
        </div>
        <div class="grid grid-cols-2 gap-1.5 pt-1">
          <button type="button" data-sa-goto-landing class="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap">
            <i data-lucide="store" class="w-3.5 h-3.5 text-emerald-600"></i>
            Katalog
          </button>
          <button type="button" data-sa-logout class="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-rose-600 text-[11px] font-semibold hover:bg-rose-50 transition-colors whitespace-nowrap">
            <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
            Keluar
          </button>
        </div>
      </div>
    `;

    // Build main viewport content per active menu
    let mainContentHtml = '';
    const appDist = [
      { key: 'gereja', label: 'Gereja & Jemaat', fullLabel: 'mdigi Manajemen Gereja & Jemaat (ChMS)', active: activeGereja, total: enriched.filter((x) => x.tenant.app_type === 'gereja').length },
      { key: 'umroh', label: 'Travel Umroh', fullLabel: 'mdigi Travel Umroh & Tour Organizer', active: activeUmroh, total: enriched.filter((x) => x.tenant.app_type === 'umroh').length },
      { key: 'petshop', label: 'Pet Shop', fullLabel: 'mdigi Pet Shop, Grooming & Pet Hotel', active: activePetshop, total: enriched.filter((x) => x.tenant.app_type === 'petshop').length },
      { key: 'warga', label: 'RT/RW & DKM', fullLabel: 'mdigi Kas RT/RW & DKM Masjid', active: activeWarga, total: enriched.filter((x) => x.tenant.app_type === 'warga').length },
      { key: 'gym', label: 'Gym & Studio', fullLabel: 'mdigi Gym, Fitness & Studio', active: activeGym, total: enriched.filter((x) => x.tenant.app_type === 'gym').length },
      { key: 'koperasi', label: 'Koperasi KSP', fullLabel: 'mdigi Koperasi Simpan Pinjam', active: activeKoperasi, total: enriched.filter((x) => x.tenant.app_type === 'koperasi').length },
      { key: 'olahraga', label: 'Booking Lapangan', fullLabel: 'mdigi Booking Lapangan', active: activeOlahraga, total: enriched.filter((x) => x.tenant.app_type === 'olahraga').length },
      { key: 'rtrwnet', label: 'Billing WiFi', fullLabel: 'mdigi Billing WiFi / RT-RW Net', active: activeRtrwnet, total: enriched.filter((x) => x.tenant.app_type === 'rtrwnet').length },
      { key: 'kost', label: 'Kost & Kontrakan', fullLabel: 'mdigi Kost & Kontrakan', active: activeKost, total: enriched.filter((x) => x.tenant.app_type === 'kost').length },
      { key: 'caferesto', label: 'Cafe & Resto', fullLabel: 'mdigi Cafe & Resto', active: activeCafeResto, total: enriched.filter((x) => x.tenant.app_type === 'caferesto').length },
      { key: 'eoffice', label: 'E-Office', fullLabel: 'mdigi E-Office & Arsip', active: activeEoffice, total: enriched.filter((x) => x.tenant.app_type === 'eoffice').length },
      { key: 'hris', label: 'HRIS & Payroll', fullLabel: 'mdigi HRIS & Payroll', active: activeHris, total: enriched.filter((x) => x.tenant.app_type === 'hris').length },
      { key: 'undangan', label: 'Undangan', fullLabel: 'mdigi Undangan & Event', active: activeUndangan, total: enriched.filter((x) => x.tenant.app_type === 'undangan').length },
      { key: 'tokoonline', label: 'Toko Online', fullLabel: 'mdigi Toko Online UMKM', active: activeTokoOnline, total: enriched.filter((x) => x.tenant.app_type === 'tokoonline').length },
      { key: 'cucimobil', label: 'Cuci Mobil', fullLabel: 'mdigi Cuci Mobil & Motor', active: activeCuciMobil, total: enriched.filter((x) => x.tenant.app_type === 'cucimobil').length },
      { key: 'barbershop', label: 'Barbershop', fullLabel: 'mdigi Barbershop & Salon', active: activeBarbershop, total: enriched.filter((x) => x.tenant.app_type === 'barbershop').length },
      { key: 'servishp', label: 'Servis HP', fullLabel: 'mdigi Servis HP & Elektronik', active: activeServisHp, total: enriched.filter((x) => x.tenant.app_type === 'servishp').length },
      { key: 'rental', label: 'Rental', fullLabel: 'mdigi Rental & Sewa', active: activeRental, total: enriched.filter((x) => x.tenant.app_type === 'rental').length },
      { key: 'sekolah', label: 'Sekolah', fullLabel: 'mdigi Sekolah', active: activeSekolah, total: enriched.filter((x) => x.tenant.app_type === 'sekolah').length },
      { key: 'bimbel', label: 'Bimbel', fullLabel: 'mdigi Bimbel & Kursus', active: activeBimbel, total: enriched.filter((x) => x.tenant.app_type === 'bimbel').length },
      { key: 'pesantren', label: 'Pesantren', fullLabel: 'mdigi Pesantren & Tahfidz', active: activePesantren, total: enriched.filter((x) => x.tenant.app_type === 'pesantren').length },
      { key: 'paud', label: 'PAUD', fullLabel: 'mdigi PAUD & Daycare', active: activePaud, total: enriched.filter((x) => x.tenant.app_type === 'paud').length },
      { key: 'percetakan', label: 'Percetakan', fullLabel: 'mdigi Percetakan', active: activePercetakan, total: enriched.filter((x) => x.tenant.app_type === 'percetakan').length },
      { key: 'toko', label: 'Toko', fullLabel: 'mdigi Toko Umum', active: activeToko, total: enriched.filter((x) => x.tenant.app_type === 'toko').length },
      { key: 'laundry', label: 'Laundry', fullLabel: 'mdigi Laundry', active: activeLaundry, total: enriched.filter((x) => x.tenant.app_type === 'laundry').length },
      { key: 'apotek', label: 'Apotek', fullLabel: 'mdigi Apotek', active: activeApotek, total: enriched.filter((x) => x.tenant.app_type === 'apotek').length },
      { key: 'klinik', label: 'Klinik', fullLabel: 'mdigi Klinik & Bidan', active: activeKlinik, total: enriched.filter((x) => x.tenant.app_type === 'klinik').length },
      { key: 'bengkel', label: 'Bengkel', fullLabel: 'mdigi Bengkel', active: activeBengkel, total: enriched.filter((x) => x.tenant.app_type === 'bengkel').length },
    ].map((d) => ({
      ...d,
      mrr: activeItems.filter((x) => x.tenant.app_type === d.key).reduce((s, x) => s + Number(x.tenant.price_monthly || 0), 0),
      enabled: enabledApps[d.key] !== false,
    }));

    if (tab === 'overview') {
      const activeRatioPct = tenants.length > 0 ? Math.round((activeItems.length / tenants.length) * 100) : 0;

      mainContentHtml = `
        <!-- 1. YANG PERLU DITANGANI HARI INI (Seller Center Action Strip) -->
        <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <h2 class="font-display font-bold text-sm text-slate-900">Yang Perlu Ditangani</h2>
            <span class="text-[11px] text-slate-400">Klik item untuk langsung proses</span>
          </div>
          <div class="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100">
            <button type="button" data-sa-tab="tenants" class="p-4 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group">
              <div class="font-mono text-2xl font-extrabold tabular-nums ${warningCount > 0 ? 'text-amber-600' : 'text-slate-900'} group-hover:translate-x-0.5 transition-transform">${warningCount}</div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1">
                <span class="truncate">Hampir Habis (≤${warningDays} hr)</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0"></i>
              </div>
              <div class="text-[11px] text-slate-400 mt-0.5 truncate">Follow-up perpanjangan WA</div>
            </button>

            <button type="button" data-sa-tab="tenants" class="p-4 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group">
              <div class="font-mono text-2xl font-extrabold tabular-nums ${lockedCount > 0 ? 'text-rose-600' : 'text-slate-900'} group-hover:translate-x-0.5 transition-transform">${lockedCount}</div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1">
                <span class="truncate">Terkunci Paywall</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0"></i>
              </div>
              <div class="text-[11px] text-slate-400 mt-0.5 truncate">Aktifkan kembali 1-klik</div>
            </button>

            <button type="button" data-sa-tab="affiliate" class="p-4 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group">
              <div class="font-mono text-2xl font-extrabold tabular-nums ${pendingCommList.length > 0 ? 'text-amber-600' : 'text-slate-900'} group-hover:translate-x-0.5 transition-transform">${pendingCommList.length}</div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1">
                <span class="truncate">Komisi Siap Cair</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0"></i>
              </div>
              <div class="text-[11px] text-slate-400 mt-0.5 truncate">${formatRp(totalPendingComm)} · ${partnersAwaitingPayout} mitra</div>
            </button>

            <button type="button" data-sa-tab="tenants" class="p-4 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group">
              <div class="font-mono text-2xl font-extrabold tabular-nums text-emerald-600 group-hover:translate-x-0.5 transition-transform">${activeItems.length}</div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1">
                <span class="truncate">Tenant Aktif</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0"></i>
              </div>
              <div class="text-[11px] text-slate-400 mt-0.5 truncate">Dari ${tenants.length} akun terdaftar</div>
            </button>
          </div>
        </section>

        <!-- 1B. PESANAN PENGUNJUNG & REQUEST APLIKASI CUSTOM (TERHUBUNG MYSQL) -->
        ${(() => {
          const inbox = window.CloudSync && typeof window.CloudSync.getInboxCache === 'function'
            ? window.CloudSync.getInboxCache()
            : { orders: [], custom_requests: [] };
          const incomingOrders = Array.isArray(inbox.orders) ? inbox.orders : [];
          const incomingCustom = Array.isArray(inbox.custom_requests) ? inbox.custom_requests : [];
          const newOrderCount = incomingOrders.filter((o) => o.status === 'baru' || o.status === 'menunggu_bayar').length;
          const inboxQuery = String(STATE.inboxSearch || '').trim().toLowerCase();
          const cleanQueryDigits = inboxQuery.replace(/[^0-9]/g, '');
          const filteredOrders = inboxQuery
            ? incomingOrders.filter((ord) => {
                const uCode = String(ord.unique_code || '');
                const amtStr = String(ord.amount || '');
                const hay = [
                  ord.order_code,
                  ord.business_name,
                  ord.customer_name,
                  ord.customer_wa,
                  ord.target_domain,
                  ord.app_type,
                  uCode ? '+' + uCode : '',
                  uCode,
                  amtStr,
                ]
                  .filter(Boolean)
                  .join(' ')
                  .toLowerCase();
                return hay.includes(inboxQuery) || (cleanQueryDigits && (uCode === cleanQueryDigits || amtStr.includes(cleanQueryDigits)));
              })
            : incomingOrders;
          return `
            <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 class="font-display font-bold text-sm text-slate-900">Pesanan Pengunjung &amp; Request Aplikasi Custom</h2>
                  <p class="text-[11px] text-slate-500 mt-0.5">${incomingOrders.length} pesanan masuk (${newOrderCount} perlu diproses) · ${incomingCustom.length} request custom</p>
                </div>
                <button type="button" id="sa-refresh-inbox-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                  Muat Ulang
                </button>
              </div>
              <div class="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
                <div class="p-4 sm:p-5 space-y-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="text-xs font-bold text-slate-700">Pesanan Langganan &amp; Beli Putus</div>
                    <div class="relative w-full sm:w-56">
                      <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                      <input type="text" id="sa-inbox-search" value="${escapeHtml(STATE.inboxSearch || '')}" placeholder="Cari kode unik / nominal / usaha..." class="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-orange-500" />
                    </div>
                  </div>
                  ${
                    filteredOrders.length === 0
                      ? `<div class="text-xs text-slate-400 py-4">${inboxQuery ? 'Tidak ada pesanan yang cocok dengan pencarian "' + escapeHtml(STATE.inboxSearch) + '".' : 'Belum ada pesanan pengunjung yang tercatat.'}</div>`
                      : filteredOrders
                          .slice(0, 10)
                          .map((ord) => {
                            const appName = (BUKAS_CONFIG.appMeta[ord.app_type] && BUKAS_CONFIG.appMeta[ord.app_type].short) || ord.app_type || '-';
                            const typeLabel = ord.order_type === 'buyout' ? 'Beli Putus' : ord.plan_period === 'annual' ? 'Tahunan' : 'Bulanan';
                            const uCode = Math.max(0, Math.round(Number(ord.unique_code) || 0));
                            const totalAmt = Number(ord.amount) || 0;
                            const baseAmt = Number(ord.base_amount) > 0 ? Number(ord.base_amount) : Math.max(0, totalAmt - uCode);
                            return `
                              <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
                                <div class="min-w-0">
                                  <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="font-mono text-[11px] font-bold text-orange-600">${escapeHtml(ord.order_code || ord.id)}</span>
                                    ${
                                      uCode > 0
                                        ? `<span class="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 font-mono text-[10px] font-extrabold text-amber-900" title="Kode unik identifikasi mutasi pembayaran">Kode +${escapeHtml(String(uCode))}</span>`
                                        : ''
                                    }
                                    <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml(ord.business_name || '-')}</span>
                                  </div>
                                  <div class="text-[11px] text-slate-500 mt-0.5">
                                    ${escapeHtml(appName)} · ${escapeHtml(typeLabel)} · <span class="font-mono font-bold text-slate-900">${formatRp(totalAmt)}</span>${uCode > 0 ? ` <span class="text-[10px] text-slate-400">(${formatRp(baseAmt)} + ${uCode})</span>` : ''} · WA ${escapeHtml(ord.customer_wa || '-')}
                                  </div>
                                </div>
                                <div class="flex items-center gap-1.5 flex-wrap">
                                  ${
                                    ord.order_type !== 'buyout' && ord.status !== 'aktif' && ord.status !== 'batal' && canManageTenants
                                      ? `<button type="button" data-sa-activate-order="${escapeHtml(ord.id)}" class="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 transition-colors">Aktifkan</button>`
                                      : ''
                                  }
                                  ${
                                    ord.order_type === 'buyout' && ord.status !== 'aktif' && ord.status !== 'batal' && canManageLicenses
                                      ? `<button type="button" data-sa-activate-buyout="${escapeHtml(ord.id)}" class="px-2 py-1 rounded-lg bg-orange-600 text-white text-[11px] font-bold hover:bg-orange-700 transition-colors">Lisensi</button>`
                                      : ''
                                  }
                                  ${
                                    ord.customer_wa
                                      ? `<button type="button" data-sa-wa-order="${escapeHtml(ord.id)}" class="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100 transition-colors">WA</button>`
                                      : ''
                                  }
                                  <select data-sa-order-status="${escapeHtml(ord.id)}" data-sa-order-kind="order" class="text-[11px] font-semibold rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-700">
                                    ${['baru', 'menunggu_bayar', 'lunas', 'aktif', 'batal']
                                      .map((st) => `<option value="${st}" ${ord.status === st ? 'selected' : ''}>${st.replace('_', ' ')}</option>`)
                                      .join('')}
                                  </select>
                                </div>
                              </div>
                            `;
                          })
                          .join('')
                  }
                </div>
                <div class="p-4 sm:p-5 space-y-2.5">
                  <div class="text-xs font-bold text-slate-700">Request Aplikasi Custom</div>
                  ${
                    incomingCustom.length === 0
                      ? '<div class="text-xs text-slate-400 py-4">Belum ada request aplikasi custom dari landing page.</div>'
                      : incomingCustom
                          .slice(0, 8)
                          .map((req) => `
                            <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50/50 flex flex-wrap items-start justify-between gap-2">
                              <div class="min-w-0 flex-1">
                                <div class="text-xs font-bold text-slate-900">${escapeHtml(req.app_idea || '-')}</div>
                                <div class="text-[11px] text-slate-600 mt-0.5">${escapeHtml(req.requester_name || '-')} · ${escapeHtml(req.plan_pref || '')}</div>
                                <div class="text-[11px] text-slate-500 mt-1 line-clamp-2">${escapeHtml(req.features || '')}</div>
                              </div>
                              <div class="flex items-center gap-1.5 shrink-0">
                                ${
                                  req.requester_wa
                                    ? `<button type="button" data-sa-wa-custom="${escapeHtml(req.id)}" class="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100 transition-colors">WA</button>`
                                    : ''
                                }
                                <select data-sa-order-status="${escapeHtml(req.id)}" data-sa-order-kind="custom_request" class="text-[11px] font-semibold rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-700 shrink-0">
                                  ${['baru', 'dihubungi', 'diproses', 'selesai']
                                    .map((st) => `<option value="${st}" ${req.status === st ? 'selected' : ''}>${st}</option>`)
                                    .join('')}
                                </select>
                              </div>
                            </div>
                          `)
                          .join('')
                  }
                </div>
              </div>
            </section>
          `;
        })()}

        <!-- 2. MENU CEPAT OWNER -->
        <section class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          ${
            canManageTenants
              ? `
            <button type="button" data-sa-quick-add-tenant class="flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
              <div class="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <i data-lucide="plus" class="w-4 h-4"></i>
              </div>
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 truncate">Tambah Tenant</div>
                <div class="text-[11px] text-slate-400 truncate">Buat subdomain baru</div>
              </div>
            </button>`
              : `
            <button type="button" data-sa-tab="tenants" class="flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
              <div class="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <i data-lucide="building-2" class="w-4 h-4"></i>
              </div>
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 truncate">Daftar Tenant</div>
                <div class="text-[11px] text-slate-400 truncate">${tenants.length} akun terdaftar</div>
              </div>
            </button>`
          }
          <button type="button" data-sa-tab="affiliate" class="flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
            <div class="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <i data-lucide="wallet" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 truncate">Komisi Affiliate</div>
              <div class="text-[11px] text-slate-400 truncate">${activeAffCount} mitra aktif</div>
            </div>
          </button>
          <button type="button" data-sa-tab="catalog" class="flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
            <div class="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <i data-lucide="tags" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 truncate">Harga &amp; Katalog</div>
              <div class="text-[11px] text-slate-400 truncate">${escapeHtml(priceRangeShort)} · ${enabledAppCount}/18 app</div>
            </div>
          </button>
          <button type="button" data-sa-tab="platform" class="flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
            <div class="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <i data-lucide="qr-code" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 truncate">QRIS &amp; Broadcast</div>
              <div class="text-[11px] text-slate-400 truncate">Pembayaran &amp; info global</div>
            </div>
          </button>
        </section>

        <!-- 3. RINGKASAN PERFORMA BISNIS (Tabular KPI Cards) -->
        <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total MRR Aktif</span>
              <span class="font-mono font-semibold text-emerald-700">${escapeHtml(priceRangeShort)}</span>
            </div>
            <div class="font-mono text-2xl font-extrabold text-emerald-600 tabular-nums mt-2">${formatRp(totalMrr)}</div>
            <div class="text-xs text-slate-500 mt-1.5 truncate">Dari ${activeItems.length} langganan aktif berjalan</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Rasio Tenant Aktif</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${activeRatioPct}%</span>
            </div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${activeItems.length} <span class="text-sm font-sans font-medium text-slate-400">/ ${tenants.length}</span></div>
            <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5"><div class="h-full bg-emerald-500 rounded-full" style="width:${activeRatioPct}%"></div></div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Omzet Affiliate</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${commissions.length} trx</span>
            </div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${formatRp(totalAffSales)}</div>
            <div class="text-xs text-slate-500 mt-1.5 truncate">Cair ${formatRp(totalPaidComm)} · Pending ${formatRp(totalPendingComm)}</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Katalog &amp; Penyimpanan</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${storageStats.kb} KB</span>
            </div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${enabledAppCount} / 18 <span class="text-sm font-sans font-medium text-slate-400">app</span></div>
            <div class="text-xs text-slate-500 mt-1.5 truncate">Demo publik: ${platform.demo_public_enabled !== false ? 'Aktif' : 'Nonaktif'} · ${faqsList.length} FAQ</div>
          </div>
        </section>

        <!-- 3B. RINGKASAN VISITOR WEB MODERN (Single-Elevation Executive Strip) -->
        <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display font-bold text-sm text-slate-900">Ringkasan Visitor Web</h2>
              <p class="text-xs text-slate-500 mt-0.5">Trafik 7 hari terakhir · ${wa7MobilePct}% akses Mobile · Pelacakan sesi otomatis aktif</p>
            </div>
            <button type="button" data-sa-tab="visitors" class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0">
              Detail Analitik Visitor →
            </button>
          </div>
          <div class="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100">
            <div class="p-4 sm:px-5">
              <div class="text-xs font-medium text-slate-500">Visitor Hari Ini</div>
              <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-1">${Number(waToday.visitors || 0).toLocaleString('id-ID')}</div>
              <div class="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">${Number(waToday.pageviews || 0).toLocaleString('id-ID')} pageviews hari ini</div>
            </div>
            <div class="p-4 sm:px-5">
              <div class="text-xs font-medium text-slate-500">Visitor Unik (7 Hari)</div>
              <div class="font-mono text-2xl font-extrabold text-emerald-600 tabular-nums mt-1">${wa7Visitors.toLocaleString('id-ID')}</div>
              <div class="text-[11px] mt-1 font-mono tabular-nums ${wa7GrowthPct >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}">${wa7GrowthPct >= 0 ? '+' : ''}${wa7GrowthPct.toFixed(1)}% <span class="font-sans font-normal text-slate-400">vs 7 hr lalu</span></div>
            </div>
            <div class="p-4 sm:px-5">
              <div class="text-xs font-medium text-slate-500">Total Pageviews (7 Hari)</div>
              <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-1">${wa7Pageviews.toLocaleString('id-ID')}</div>
              <div class="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">Bounce rate ${wa7BounceRate.toFixed(1)}%</div>
            </div>
            <div class="p-4 sm:px-5">
              <div class="text-xs font-medium text-slate-500">Klik Coba Demo (7 Hari)</div>
              <div class="font-mono text-2xl font-extrabold text-cyan-700 tabular-nums mt-1">${wa7Demos.toLocaleString('id-ID')}</div>
              <div class="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">${wa7Visitors > 0 ? ((wa7Demos / wa7Visitors) * 100).toFixed(1) : '0.0'}% rasio coba demo</div>
            </div>
          </div>
        </section>

        <!-- 4. GRAFIK MRR PER APLIKASI + TINDAK LANJUT PERPANJANGAN -->
        <section class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col">
            <div class="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 class="font-display font-bold text-sm text-slate-900">Performa MRR per Aplikasi</h2>
                <p class="text-xs text-slate-500 mt-0.5">Kontribusi pendapatan bulanan &amp; status tayang 18 modul vertikal</p>
              </div>
              <button type="button" data-sa-tab="catalog" class="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0">Atur Katalog →</button>
            </div>
            <div class="h-56 relative w-full">
              <canvas id="sa-app-mrr-chart"></canvas>
            </div>
            <div class="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5 text-xs">
              ${appDist
                .map(
                  (d) => `
                <div class="flex items-center justify-between gap-1.5 min-w-0">
                  <span class="truncate font-medium ${d.enabled ? 'text-slate-700' : 'text-slate-400 line-through'}">${escapeHtml(d.label)}</span>
                  <span class="font-mono font-bold text-slate-900 tabular-nums shrink-0">${d.active}/${d.total}</span>
                </div>`
                )
                .join('')}
            </div>
          </div>

          <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 overflow-hidden flex flex-col">
            <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <h2 class="font-display font-bold text-sm text-slate-900 truncate">Tindak Lanjut Perpanjangan</h2>
                <p class="text-xs text-slate-500 mt-0.5 truncate">Masa aktif ≤ ${warningDays} hari atau terkunci paywall</p>
              </div>
              <button type="button" data-sa-tab="tenants" class="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0">Semua →</button>
            </div>
            ${
              attentionList.length === 0
                ? `<div class="p-8 text-center text-xs sm:text-sm text-slate-500 flex-1 flex items-center justify-center">Semua tenant dalam status aktif sehat (masa aktif &gt; ${warningDays} hari).</div>`
                : `
              <div class="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-80">
                ${attentionList
                  .map(({ tenant: t, status: st }) => {
                    const isLocked = st.locked;
                    return `
                      <div class="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                        <div class="min-w-0">
                          <div class="font-semibold text-sm text-slate-900 truncate">${escapeHtml(t.name)}</div>
                          <div class="text-xs mt-0.5 ${isLocked ? 'text-rose-600 font-semibold' : 'text-amber-700 font-semibold'}">
                            ${escapeHtml(st.label)} · ${formatDateID(t.expired_date)}
                          </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <button type="button" data-sa-wa-followup="${t.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0">
                            <i data-lucide="message-circle" class="w-3.5 h-3.5 text-emerald-600"></i>
                            WA
                          </button>
                          <button type="button" data-sa-extend30="${t.id}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap shrink-0">
                            +30 Hr
                          </button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            }
          </div>
        </section>

        ${isAuthenticatedPlatformOwner() ? '<div id="sa-owner-visual-analytics-root"></div>' : ''}

        ${
          canManageLicenses
            ? (() => {
                const wlActive = standaloneLicenses.filter((l) => l.status === 'active').length;
                const wlPending = standaloneLicenses.filter((l) => l.status === 'pending').length;
                const wlTotalRev = standaloneLicenses
                  .filter((l) => l.status !== 'revoked')
                  .reduce((s, l) => s + Number(l.buyout_price || 0), 0);
                return `
        <!-- 4B. RINGKASAN LISENSI STANDALONE WHITE-LABEL -->
        <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Lisensi Standalone White-Label</h2>
              <p class="text-xs text-slate-500 mt-0.5">
                <strong class="font-mono text-emerald-700 tabular-nums">${wlActive}</strong> aktif ·
                <strong class="font-mono ${wlPending > 0 ? 'text-amber-600' : 'text-slate-700'} tabular-nums">${wlPending}</strong> pending ·
                Nilai total <strong class="font-mono text-slate-900 tabular-nums">${formatRp(wlTotalRev)}</strong>
              </p>
            </div>
            <button type="button" data-sa-tab="licenses" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
              <i data-lucide="key-round" class="w-3.5 h-3.5"></i>
              Kelola &amp; Generate Kunci
            </button>
          </div>
          ${
            standaloneLicenses.length === 0
              ? `<div class="p-6 text-center text-xs text-slate-500">Belum ada lisensi standalone white-label terbit.</div>`
              : `
            <div class="divide-y divide-slate-100">
              ${standaloneLicenses
                .slice(0, 4)
                .map((lic) => {
                  const meta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[lic.app_type]) || { short: lic.app_type };
                  const isRevoked = lic.status === 'revoked';
                  const isPending = lic.status === 'pending';
                  const stCls = isRevoked ? 'text-rose-700' : isPending ? 'text-amber-700' : 'text-emerald-700';
                  const stLabel = isRevoked ? 'Ditangguhkan' : isPending ? 'Menunggu Aktivasi' : 'Aktif';
                  return `
                    <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/70">
                      <div class="min-w-0">
                        <div class="font-semibold text-sm text-slate-900 truncate">${escapeHtml(lic.brand_name)}</div>
                        <div class="text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span>${escapeHtml(meta.short)}</span>
                          <span aria-hidden="true">·</span>
                          <span class="font-mono text-emerald-700 font-semibold">${escapeHtml(lic.domain)}</span>
                          <span aria-hidden="true">·</span>
                          <span class="font-mono text-slate-400">${escapeHtml(lic.license_id)}</span>
                        </div>
                      </div>
                      <div class="flex items-center gap-4 shrink-0">
                        <span class="font-semibold ${stCls}">${stLabel}</span>
                        <span class="font-mono font-bold text-slate-900 tabular-nums">${formatRp(lic.buyout_price || 0)}</span>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `
          }
        </section>
                `;
              })()
            : ''
        }

        <!-- 5. RINGKASAN PENGATURAN PLATFORM (Flat Single Card, Hairline Dividers) -->
        <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <h2 class="font-display font-bold text-sm text-slate-900">Ringkasan Pengaturan Global</h2>
            <span class="text-[11px] text-slate-400">Berlaku otomatis untuk seluruh tenant &amp; katalog</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 text-xs">
            <div class="p-5 space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="font-display font-bold text-sm text-slate-900">Harga &amp; Kebijakan</span>
                <button type="button" data-sa-tab="catalog" class="text-emerald-700 font-semibold hover:text-emerald-800">Ubah →</button>
              </div>
              <div class="text-slate-600">Tarif Bulanan <span class="font-mono font-semibold text-slate-900">${escapeHtml(priceRangeFull)}</span></div>
              <div class="text-slate-500">${
                calculateTax(minAppPrice, platform).enabled
                  ? `PPN ${escapeHtml(String(calculateTax(minAppPrice, platform).rate))}% aktif`
                  : 'PPN nonaktif'
              } · Tahunan ${yearlyMonths} bln · Tenggang ${warningDays} hr</div>
            </div>

            <div class="p-5 space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="font-display font-bold text-sm text-slate-900">Pembayaran &amp; WA</span>
                <button type="button" data-sa-tab="platform" class="text-emerald-700 font-semibold hover:text-emerald-800">Ubah →</button>
              </div>
              <div class="text-slate-600 truncate">WA Owner: <span class="font-mono font-semibold text-slate-900">${escapeHtml(platform.owner_wa || '-')}</span></div>
              <div class="text-slate-500 truncate">${escapeHtml(platform.owner_bank || '-')}</div>
            </div>

            <div class="p-5 space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="font-display font-bold text-sm text-slate-900">Database &amp; FAQ</span>
                <button type="button" data-sa-tab="system" class="text-emerald-700 font-semibold hover:text-emerald-800">Kelola →</button>
              </div>
              <div class="text-slate-600">Penyimpanan <span class="font-mono font-semibold text-slate-900">${storageStats.kb} KB</span> (${storageStats.totalRecords} data)</div>
              <div class="text-slate-500">${faqsList.length} pertanyaan FAQ aktif di halaman depan</div>
            </div>
          </div>
        </section>
      `;
    } else if (tab === 'visitors') {
      mainContentHtml = `<div id="sa-web-visitors-root"></div>`;
    } else if (tab === 'tenants') {
      mainContentHtml = `
        <div class="grid grid-cols-2 xl:grid-cols-4 gap-4">
          <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div class="text-xs font-medium text-slate-500">Total MRR Aktif</div>
            <div class="font-mono text-2xl font-extrabold text-emerald-600 tabular-nums mt-2">${formatRp(totalMrr)}</div>
            <div class="text-xs text-slate-500 mt-1.5">${activeItems.length} tenant berstatus aktif</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div class="text-xs font-medium text-slate-500">Total Tenant</div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${activeItems.length} <span class="text-sm font-sans font-medium text-slate-400">/ ${tenants.length}</span></div>
            <div class="text-xs text-slate-500 mt-1.5 truncate">18 kategori perkantoran E-Office/HRIS, usaha, jasa &amp; pendidikan</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div class="text-xs font-medium text-slate-500">Hampir Habis (≤ ${warningDays} hr)</div>
            <div class="font-mono text-2xl font-extrabold ${warningCount > 0 ? 'text-amber-600' : 'text-slate-900'} tabular-nums mt-2">${warningCount}</div>
            <div class="text-xs text-slate-500 mt-1.5">Perlu follow-up WA</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div class="text-xs font-medium text-slate-500">Terkunci Paywall</div>
            <div class="font-mono text-2xl font-extrabold ${lockedCount > 0 ? 'text-rose-600' : 'text-slate-900'} tabular-nums mt-2">${lockedCount}</div>
            <div class="text-xs text-slate-500 mt-1.5">Akses terkunci sementara</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Daftar Tenant Terdaftar</h2>
              <p class="text-xs text-slate-500 mt-0.5">Klik <strong>+30 Hari</strong> atau <strong>+1 Thn</strong> untuk memperpanjang sekaligus mencatat komisi affiliate.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <div class="relative">
                <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                <input type="text" id="sa-tenant-search" value="${escapeHtml(STATE.superAdminSearch)}" placeholder="Cari tenant / kode unik..." class="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-44 sm:w-52 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div class="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-xl text-xs">
                ${[
                  { id: 'all', label: 'Semua (' + tenants.length + ')' },
                  { id: 'gereja', label: 'Gereja & Jemaat' },
                  { id: 'umroh', label: 'Travel Umroh' },
                  { id: 'petshop', label: 'Pet Shop' },
                  { id: 'warga', label: 'RT/RW & DKM' },
                  { id: 'gym', label: 'Gym & Studio' },
                  { id: 'koperasi', label: 'Koperasi KSP' },
                  { id: 'olahraga', label: 'Booking Lapangan' },
                  { id: 'rtrwnet', label: 'Billing WiFi / RT-RW Net' },
                  { id: 'kost', label: 'Kost & Kontrakan' },
                  { id: 'caferesto', label: 'Cafe & Resto' },
                  { id: 'eoffice', label: 'E-Office & Arsip' },
                  { id: 'hris', label: 'HRIS & Payroll' },
                  { id: 'undangan', label: 'Undangan & Event' },
                  { id: 'tokoonline', label: 'Toko Online' },
                  { id: 'cucimobil', label: 'Cuci Mobil' },
                  { id: 'barbershop', label: 'Barbershop' },
                  { id: 'servishp', label: 'Servis HP' },
                  { id: 'rental', label: 'Rental' },
                  { id: 'sekolah', label: 'Sekolah' },
                  { id: 'bimbel', label: 'Bimbel' },
                  { id: 'pesantren', label: 'Pesantren' },
                  { id: 'paud', label: 'PAUD' },
                  { id: 'percetakan', label: 'Percetakan' },
                  { id: 'toko', label: 'Toko' },
                  { id: 'laundry', label: 'Laundry' },
                  { id: 'apotek', label: 'Apotek' },
                  { id: 'klinik', label: 'Klinik/Bidan' },
                  { id: 'bengkel', label: 'Bengkel' },
                ]
                  .map(
                    (f) => `
                  <button type="button" data-sa-filter="${f.id}" class="px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    STATE.superAdminFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">
                    ${f.label}
                  </button>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          ${
            filteredTenants.length === 0
              ? `<div class="p-10 text-center text-sm text-slate-500">Tidak ada tenant yang sesuai dengan pencarian atau filter ini.</div>`
              : `
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th class="py-3.5 px-5">Nama Tenant &amp; Subdomain</th>
                    <th class="py-3.5 px-4">Aplikasi</th>
                    <th class="py-3.5 px-4">Langganan</th>
                    <th class="py-3.5 px-4">Tgl Expired</th>
                    <th class="py-3.5 px-4">Status</th>
                    <th class="py-3.5 px-5 text-right">Aksi 1-Klik</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${filteredTenants
                    .map(({ tenant: t, status: st }) => {
                      const meta = BUKAS_CONFIG.appMeta[t.app_type] || BUKAS_CONFIG.appMeta.sekolah;
                      const refAff = t.referred_by ? affById[t.referred_by] : null;
                      const statusTextCls =
                        st.code === 'active'
                          ? 'text-emerald-700'
                          : st.code === 'warning'
                          ? 'text-amber-700'
                          : 'text-rose-700';
                      const statusIcon =
                        st.code === 'active' ? 'check-circle-2' : st.code === 'warning' ? 'alert-triangle' : 'lock';

                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-4 px-5">
                            <div class="font-display font-bold text-slate-900">${escapeHtml(t.name)}</div>
                            <div class="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span class="font-mono text-cyan-700">${escapeHtml(t.subdomain)}.mdigi.my.id</span>
                              ${
                                t.referred_code
                                  ? `<span>·</span><span class="text-emerald-700 font-medium">Ref: <span class="font-mono">${escapeHtml(t.referred_code)}</span>${refAff ? ' (' + escapeHtml(refAff.name) + ')' : ''}</span>`
                                  : ''
                              }
                            </div>
                          </td>
                          <td class="py-4 px-4 whitespace-nowrap">
                            <span class="text-xs font-semibold ${meta.colorText}">${escapeHtml(meta.label)}</span>
                          </td>
                          <td class="py-4 px-4 whitespace-nowrap">
                            <div class="font-semibold text-slate-900 text-xs">${escapeHtml(t.plan)}</div>
                            <div class="font-mono text-xs text-slate-500 tabular-nums">${formatRp(t.price_monthly)}/bln</div>
                            <div class="text-[10px] font-mono font-bold text-amber-800 mt-0.5" title="Kode unik perpanjangan bulan ini untuk identifikasi mutasi">Kode Unik +${escapeHtml(String(computeRenewalUniqueCode(t)))}</div>
                          </td>
                          <td class="py-4 px-4 whitespace-nowrap">
                            <div class="font-mono text-xs font-medium text-slate-800">${formatDateID(t.expired_date)}</div>
                            <div class="text-[11px] ${st.days < 0 ? 'text-rose-600 font-semibold' : st.days <= warningDays ? 'text-amber-600 font-semibold' : 'text-slate-500'}">
                              ${st.days < 0 ? 'Lewat ' + Math.abs(st.days) + ' hari' : 'Sisa ' + st.days + ' hari'}
                            </div>
                          </td>
                          <td class="py-4 px-4 whitespace-nowrap">
                            <span class="inline-flex items-center gap-1.5 text-xs font-semibold ${statusTextCls}">
                              <i data-lucide="${statusIcon}" class="w-3.5 h-3.5"></i>
                              ${escapeHtml(st.label)}
                            </span>
                          </td>
                          <td class="py-4 px-5 text-right whitespace-nowrap">
                            <div class="inline-flex items-center justify-end gap-1.5">
                              <button type="button" data-sa-extend30="${t.id}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors" title="Perpanjang 30 hari & aktifkan">
                                +30 Hari
                              </button>
                              <button type="button" data-sa-extend365="${t.id}" class="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors" title="Perpanjang 1 tahun">
                                +1 Thn
                              </button>
                              <button type="button" data-sa-wa-followup="${t.id}" class="p-1.5 rounded-lg border border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 transition-colors" title="Kirim pengingat perpanjangan WA">
                                <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                              </button>
                              <button type="button" data-sa-suspend="${t.id}" class="px-2.5 py-1.5 rounded-lg border ${
                                t.suspended
                                  ? 'border-cyan-200 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              } text-xs font-semibold transition-colors">
                                ${t.suspended ? 'Buka' : 'Kunci'}
                              </button>
                              <button type="button" data-sa-open="${t.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors" title="Masuk dashboard tenant">
                                <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                              </button>
                              <button type="button" data-sa-delete-tenant="${t.id}" class="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200 transition-colors" title="Hapus tenant">
                                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          }
        </div>
      `;
    } else if (tab === 'affiliate') {
      mainContentHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Mitra Affiliate Aktif</span>
              <i data-lucide="users" class="w-4 h-4 text-cyan-600"></i>
            </div>
            <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${activeAffCount} <span class="text-sm font-sans font-medium text-slate-500">/ ${affiliates.length} mitra</span></div>
            <div class="text-xs text-slate-500 mt-1.5">Total <span class="font-mono font-semibold text-slate-700 tabular-nums">${totalClicks}</span> klik link referral</div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Omzet dari Affiliate</span>
              <i data-lucide="trending-up" class="w-4 h-4 text-emerald-600"></i>
            </div>
            <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${formatRp(totalAffSales)}</div>
            <div class="text-xs text-slate-500 mt-1.5">Dari <span class="font-mono font-semibold text-slate-700 tabular-nums">${commissions.length}</span> transaksi closing &amp; perpanjangan</div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Komisi Siap Cair (Pending)</span>
              <i data-lucide="wallet" class="w-4 h-4 text-amber-500"></i>
            </div>
            <div class="font-mono text-2xl font-bold ${totalPendingComm > 0 ? 'text-amber-600' : 'text-slate-900'} tabular-nums mt-2">${formatRp(totalPendingComm)}</div>
            <div class="text-xs text-slate-500 mt-1.5">${partnersAwaitingPayout} mitra menunggu pencairan transfer</div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Komisi Dibayarkan</span>
              <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600"></i>
            </div>
            <div class="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-2">${formatRp(totalPaidComm)}</div>
            <div class="text-xs text-slate-500 mt-1.5">${paidCommList.length} pencairan selesai tercatat</div>
          </div>
        </div>

        <!-- Kontrol ON/OFF Pendaftaran Program Affiliate -->
        <div class="bg-white rounded-2xl border ${affSettings.registration_open !== false ? 'border-emerald-200' : 'border-rose-200'} p-5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-start gap-3.5">
              <div class="w-10 h-10 rounded-xl ${affSettings.registration_open !== false ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-600 border border-rose-200'} flex items-center justify-center shrink-0">
                <i data-lucide="${affSettings.registration_open !== false ? 'user-check' : 'lock'}" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Status Pendaftaran Program Affiliate</h2>
                  <span class="text-xs font-bold ${affSettings.registration_open !== false ? 'text-emerald-700' : 'text-rose-600'}">· ${affSettings.registration_open !== false ? 'ON (Dibuka)' : 'OFF (Ditutup)'}</span>
                </div>
                <p class="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  ${
                    affSettings.registration_open !== false
                      ? 'Pengunjung di Landing Page dapat mengajukan pendaftaran sebagai Mitra Affiliate baru. Matikan tombol ini saat kuota pendaftaran sudah ditutup.'
                      : 'Pendaftaran Mitra Affiliate baru di Landing Page saat ini DITUTUP. Link referral milik mitra aktif yang sudah terdaftar tetap berjalan normal.'
                  }
                </p>
              </div>
            </div>
            <button
              type="button"
              id="sa-toggle-affiliate-reg-btn"
              role="switch"
              aria-checked="${affSettings.registration_open !== false ? 'true' : 'false'}"
              class="inline-flex items-center gap-3 px-3.5 py-2 rounded-xl border ${affSettings.registration_open !== false ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100/70' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'} transition-colors shrink-0 self-start sm:self-center"
            >
              <span class="text-xs font-bold whitespace-nowrap">${affSettings.registration_open !== false ? 'ON · Buka' : 'OFF · Tutup'}</span>
              <span class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${affSettings.registration_open !== false ? 'bg-emerald-600' : 'bg-slate-300'}">
                <span class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${affSettings.registration_open !== false ? 'translate-x-6' : 'translate-x-1'}"></span>
              </span>
            </button>
          </div>
        </div>

        <!-- Pengaturan Terpisah: Komisi Langganan (SaaS) vs Komisi Jual Lisensi White-Label -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <!-- KARTU 1: Pengaturan Komisi Langganan Aplikasi (SaaS) -->
          <form id="sa-aff-sub-settings-form" class="bg-white rounded-2xl border border-cyan-200/90 p-5 flex flex-col justify-between gap-4">
            <div class="space-y-4">
              <div class="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div class="flex items-start gap-2.5">
                  <div class="w-9 h-9 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center shrink-0">
                    <i data-lucide="repeat" class="w-4 h-4"></i>
                  </div>
                  <div>
                    <h2 class="font-display font-bold text-sm text-slate-900">Komisi Langganan Aplikasi (SaaS)</h2>
                    <p class="text-[11px] text-slate-500 mt-0.5">Berlaku saat mitra mendatangkan pelanggan langganan bulanan / tahunan.</p>
                  </div>
                </div>
                <label class="inline-flex items-center gap-2 text-xs font-bold cursor-pointer shrink-0 ${affSettings.subscription_commission_enabled !== false ? 'text-cyan-800' : 'text-slate-400'}">
                  <input type="checkbox" name="subscription_commission_enabled" ${affSettings.subscription_commission_enabled !== false ? 'checked' : ''} class="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500" />
                  <span>${affSettings.subscription_commission_enabled !== false ? 'Aktif' : 'Nonaktif'}</span>
                </label>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Perhitungan</label>
                  <select name="subscription_commission_type" id="sa-sub-comm-type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                    <option value="flat" ${affSettings.subscription_commission_type !== 'percent' ? 'selected' : ''}>Flat (Rp / Transaksi)</option>
                    <option value="percent" ${affSettings.subscription_commission_type === 'percent' ? 'selected' : ''}>Persentase (% dari Tagihan)</option>
                  </select>
                </div>
                <div id="sa-sub-flat-field" class="${affSettings.subscription_commission_type === 'percent' ? 'hidden' : ''}">
                  <label class="block text-xs font-semibold text-cyan-900 mb-1">Nominal Flat Langganan (Rp)</label>
                  <input type="number" name="subscription_commission_flat" min="0" step="1000" required value="${Number.isFinite(Number(affSettings.subscription_commission_flat)) ? Math.round(Number(affSettings.subscription_commission_flat)) : 10000}" class="w-full px-3 py-2 rounded-lg border border-cyan-200 bg-cyan-50/40 text-sm font-mono font-bold text-cyan-950 tabular-nums focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                </div>
                <div id="sa-sub-pct-field" class="${affSettings.subscription_commission_type === 'percent' ? '' : 'hidden'}">
                  <label class="block text-xs font-semibold text-cyan-900 mb-1">Persentase Langganan (%)</label>
                  <input type="number" name="default_commission_pct" min="1" max="80" required value="${Number(affSettings.default_commission_pct) || 20}" class="w-full px-3 py-2 rounded-lg border border-cyan-200 bg-cyan-50/40 text-sm font-mono font-bold text-cyan-950 tabular-nums focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                </div>
                <div class="sm:col-span-2">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Skema Perpanjangan Langganan</label>
                  <select name="commission_mode" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                    <option value="recurring" ${affSettings.commission_mode === 'recurring' ? 'selected' : ''}>Recurring (Closing Baru + Tiap Perpanjangan)</option>
                    <option value="first_only" ${affSettings.commission_mode === 'first_only' ? 'selected' : ''}>Sekali Bayar (Closing Pertama Saja)</option>
                  </select>
                </div>
              </div>
            </div>

            <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
              <label class="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input type="checkbox" name="sync_all_sub" class="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500" />
                <span>Terapkan ke semua mitra</span>
              </label>
              <button type="submit" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-700 text-white text-xs font-semibold hover:bg-cyan-800 transition-colors whitespace-nowrap">
                <i data-lucide="save" class="w-3.5 h-3.5"></i>
                Simpan Komisi Langganan
              </button>
            </div>
          </form>

          <!-- KARTU 2: Pengaturan Komisi Jual Lisensi White-Label -->
          <form id="sa-aff-wl-settings-form" class="bg-white rounded-2xl border border-emerald-200/90 p-5 flex flex-col justify-between gap-4">
            <div class="space-y-4">
              <div class="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div class="flex items-start gap-2.5">
                  <div class="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <i data-lucide="key-round" class="w-4 h-4"></i>
                  </div>
                  <div>
                    <h2 class="font-display font-bold text-sm text-slate-900">Komisi Jual Lisensi White-Label</h2>
                    <p class="text-[11px] text-slate-500 mt-0.5">Berlaku terpisah saat mitra menjual lisensi standalone / beli putus.</p>
                  </div>
                </div>
                <label class="inline-flex items-center gap-2 text-xs font-bold cursor-pointer shrink-0 ${affSettings.whitelabel_commission_enabled !== false ? 'text-emerald-800' : 'text-slate-400'}">
                  <input type="checkbox" name="whitelabel_commission_enabled" ${affSettings.whitelabel_commission_enabled !== false ? 'checked' : ''} class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                  <span>${affSettings.whitelabel_commission_enabled !== false ? 'Aktif' : 'Nonaktif'}</span>
                </label>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Perhitungan</label>
                  <select name="whitelabel_commission_type" id="sa-wl-comm-type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    <option value="flat" ${affSettings.whitelabel_commission_type !== 'percent' ? 'selected' : ''}>Flat (Rp / Lisensi)</option>
                    <option value="percent" ${affSettings.whitelabel_commission_type === 'percent' ? 'selected' : ''}>Persentase (% Harga Lisensi)</option>
                  </select>
                </div>
                <div id="sa-wl-flat-field" class="${affSettings.whitelabel_commission_type === 'percent' ? 'hidden' : ''}">
                  <label class="block text-xs font-semibold text-emerald-900 mb-1">Nominal Flat Lisensi (Rp)</label>
                  <input type="number" name="whitelabel_commission_flat" min="0" step="1000" required value="${Number.isFinite(Number(affSettings.whitelabel_commission_flat)) ? Math.round(Number(affSettings.whitelabel_commission_flat)) : 10000}" class="w-full px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50/40 text-sm font-mono font-bold text-emerald-950 tabular-nums focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div id="sa-wl-pct-field" class="${affSettings.whitelabel_commission_type === 'percent' ? '' : 'hidden'}">
                  <label class="block text-xs font-semibold text-emerald-900 mb-1">Persentase Harga Lisensi (%)</label>
                  <input type="number" name="whitelabel_commission_pct" min="1" max="80" required value="${Number(affSettings.whitelabel_commission_pct) || 10}" class="w-full px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50/40 text-sm font-mono font-bold text-emerald-950 tabular-nums focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div class="sm:col-span-2 rounded-lg bg-emerald-50/60 border border-emerald-100 px-3 py-2 text-[11px] text-emerald-900 leading-relaxed">
                  Komisi dicatat otomatis <strong>1 kali</strong> ketika lisensi White-Label diterbitkan atau diubah statusnya menjadi <strong>Aktif</strong>, tanpa terpengaruh aturan langganan.
                </div>
              </div>
            </div>

            <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
              <label class="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input type="checkbox" name="sync_all_wl" class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                <span>Terapkan ke semua mitra</span>
              </label>
              <button type="submit" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap">
                <i data-lucide="save" class="w-3.5 h-3.5"></i>
                Simpan Komisi Lisensi
              </button>
            </div>
          </form>
        </div>

        <!-- Pengaturan Umum Pencairan & Pesan Penutupan -->
        <form id="sa-aff-general-settings-form" class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="flex flex-wrap items-end justify-between gap-4">
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 flex-1 min-w-[260px]">
              <div class="sm:col-span-4 lg:col-span-3">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Minimal Pencairan Saldo (Rp)</label>
                <input type="number" name="min_payout" min="0" step="5000" required value="${Number(affSettings.min_payout) || 50000}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
              <div class="sm:col-span-8 lg:col-span-9">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Pesan Keterangan Saat Pendaftaran Ditutup (Opsional)</label>
                <input type="text" name="closed_message" maxlength="240" value="${escapeHtml(affSettings.closed_message || '')}" placeholder="Contoh: Kuota pendaftaran Mitra Affiliate periode ini telah penuh. Nantikan pembukaan gelombang berikutnya." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
            </div>
            <button type="submit" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0">
              <i data-lucide="save" class="w-4 h-4"></i>
              Simpan Pengaturan Umum
            </button>
          </div>
        </form>

        <!-- Tabel Daftar Mitra Affiliate -->
        <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Daftar Mitra Affiliate &amp; Link Referral</h2>
              <p class="text-xs text-slate-500 mt-0.5">Bagikan <strong>Kit WA</strong> ke mitra atau klik <strong>Uji Link</strong> untuk mensimulasikan kunjungan pelanggan via referral.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <div class="relative">
                <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                <input type="text" id="sa-aff-search" value="${escapeHtml(STATE.affiliateSearch)}" placeholder="Cari mitra / kode..." class="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-44 sm:w-52 focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
              <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                ${[
                  { id: 'all', label: 'Semua' },
                  { id: 'active', label: 'Aktif' },
                  { id: 'inactive', label: 'Nonaktif' },
                ]
                  .map(
                    (f) => `
                  <button type="button" data-aff-filter="${f.id}" class="px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    STATE.affiliateFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${f.label}</button>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          ${
            filteredAffiliates.length === 0
              ? `
            <div class="p-10 text-center space-y-3">
              <p class="text-sm text-slate-500">Belum ada mitra affiliate yang sesuai filter saat ini.</p>
              <button type="button" id="sa-empty-add-aff-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                <i data-lucide="user-plus" class="w-4 h-4"></i>
                Tambah Mitra Affiliate
              </button>
            </div>
          `
              : `
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th class="py-3.5 px-5">Mitra &amp; Rekening</th>
                    <th class="py-3.5 px-4">Kode &amp; Link Referral</th>
                    <th class="py-3.5 px-4 text-right">Komisi</th>
                    <th class="py-3.5 px-4 text-right">Performa</th>
                    <th class="py-3.5 px-4 text-right">Saldo Komisi</th>
                    <th class="py-3.5 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${filteredAffiliates
                    .map((a) => {
                      const myComms = commissions.filter((c) => c.affiliate_id === a.id);
                      const myPendingList = myComms.filter((c) => c.status === 'pending');
                      const myPending = myPendingList.reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
                      const myPaid = myComms
                        .filter((c) => c.status === 'paid')
                        .reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
                      const myTenantsCount = tenants.filter((t) => t.referred_by === a.id).length;
                      const myWlCount = standaloneLicenses.filter((l) => l.referred_by === a.id).length;
                      const mySubCalc = API.calculateAffiliateCommission('subscription', a, 0, affSettings);
                      const myWlCalc = API.calculateAffiliateCommission('whitelabel', a, 0, affSettings);
                      const refUrl = buildReferralUrl(a.code);

                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-4 px-5">
                            <div class="flex items-center gap-2">
                              <span class="font-display font-bold text-slate-900">${escapeHtml(a.name)}</span>
                              <span class="text-[11px] font-semibold ${a.status === 'active' ? 'text-emerald-700' : 'text-slate-400'}">· ${
                                a.status === 'active' ? 'Aktif' : 'Nonaktif'
                              }</span>
                            </div>
                            <div class="text-xs text-slate-600 mt-0.5">${escapeHtml(a.bank)}</div>
                            <div class="text-[11px] text-slate-400 mt-0.5 font-mono">${escapeHtml(a.wa)}${a.note ? ' · ' + escapeHtml(a.note) : ''}</div>
                          </td>
                          <td class="py-4 px-4 whitespace-nowrap">
                            <div class="font-mono text-xs font-bold text-slate-900">${escapeHtml(a.code)}</div>
                            <div class="font-mono text-[11px] text-cyan-700 mt-0.5">mdigi.my.id/?ref=${escapeHtml(a.code)}</div>
                            <div class="flex items-center gap-2 mt-1.5">
                              <button type="button" data-aff-copy="${escapeHtml(refUrl)}" class="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-2">Salin Link</button>
                              <span class="text-slate-300">·</span>
                              <button type="button" data-aff-test="${escapeHtml(a.code)}" class="text-[11px] font-semibold text-cyan-700 hover:text-cyan-900 underline underline-offset-2">Uji Link</button>
                            </div>
                          </td>
                          <td class="py-4 px-4 text-right whitespace-nowrap">
                            <div class="font-mono text-xs font-bold tabular-nums ${mySubCalc.enabled ? 'text-cyan-800' : 'text-slate-400 line-through'}">
                              <span class="font-sans text-[11px] font-medium text-slate-500">Langganan:</span> ${escapeHtml(mySubCalc.label)}
                            </div>
                            <div class="font-mono text-xs font-bold tabular-nums mt-0.5 ${myWlCalc.enabled ? 'text-emerald-700' : 'text-slate-400 line-through'}">
                              <span class="font-sans text-[11px] font-medium text-slate-500">Lisensi WL:</span> ${escapeHtml(myWlCalc.label)}
                            </div>
                          </td>
                          <td class="py-4 px-4 text-right whitespace-nowrap">
                            <div class="font-mono text-xs font-semibold text-slate-900 tabular-nums">${myTenantsCount} tenant · ${myWlCount} WL · ${myComms.length} trx</div>
                            <div class="font-mono text-[11px] text-slate-500 tabular-nums">${Number(a.clicks) || 0} klik link</div>
                          </td>
                          <td class="py-4 px-4 text-right whitespace-nowrap">
                            <div class="font-mono text-sm font-bold tabular-nums ${myPending > 0 ? 'text-amber-600' : 'text-slate-400'}">${formatRp(myPending)}</div>
                            <div class="font-mono text-[11px] text-emerald-700 tabular-nums">Cair: ${formatRp(myPaid)}</div>
                          </td>
                          <td class="py-4 px-5 text-right whitespace-nowrap">
                            <div class="inline-flex items-center justify-end gap-1.5">
                              <button type="button" data-aff-payout="${a.id}" ${
                                myPending <= 0 ? 'disabled' : ''
                              } class="px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                myPending > 0
                                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                              }">
                                Cairkan
                              </button>
                              <button type="button" data-aff-kit="${a.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs font-semibold hover:bg-cyan-100 transition-colors whitespace-nowrap shrink-0">
                                <i data-lucide="megaphone" class="w-3.5 h-3.5"></i>
                                Kit WA
                              </button>
                              <button type="button" data-aff-edit="${a.id}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
                                Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          }
        </div>

        <!-- Tabel Riwayat Mutasi Komisi & Pencairan -->
        <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Riwayat Mutasi Komisi &amp; Pencairan</h2>
              <p class="text-xs text-slate-500 mt-0.5">Tercatat otomatis setiap kali tenant referral didaftarkan, diperpanjang, atau lisensi white-label diaktifkan.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                ${[
                  { id: 'all', label: 'Semua Sumber' },
                  { id: 'subscription', label: 'Langganan (' + subCommCount + ')' },
                  { id: 'whitelabel', label: 'Lisensi WL (' + wlCommCount + ')' },
                ]
                  .map(
                    (f) => `
                  <button type="button" data-comm-source-filter="${f.id}" class="px-2.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    STATE.commissionSourceFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${f.label}</button>`
                  )
                  .join('')}
              </div>
              <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                ${[
                  { id: 'all', label: 'Semua (' + commissions.length + ')' },
                  { id: 'pending', label: 'Pending (' + pendingCommList.length + ')' },
                  { id: 'paid', label: 'Lunas (' + paidCommList.length + ')' },
                ]
                  .map(
                    (f) => `
                  <button type="button" data-comm-filter="${f.id}" class="px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    STATE.commissionFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${f.label}</button>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          ${
            filteredCommissions.length === 0
              ? `<div class="p-8 text-center text-sm text-slate-500">Belum ada mutasi komisi pada filter ini.</div>`
              : `
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th class="py-3 px-5">Tanggal</th>
                    <th class="py-3 px-4">Mitra Affiliate</th>
                    <th class="py-3 px-4">Tenant / Lisensi &amp; Jenis</th>
                    <th class="py-3 px-4 text-right">Nilai Transaksi</th>
                    <th class="py-3 px-4 text-right">Komisi</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${filteredCommissions
                    .map((c) => {
                      const aff = affById[c.affiliate_id];
                      const appShort = (BUKAS_CONFIG.appMeta[c.app_type] || {}).short || c.app_type;
                      const isPaid = c.status === 'paid';
                      const isWl = getCommissionSource(c) === 'whitelabel';
                      const isFlat = c.commission_type === 'flat' || (!Number(c.commission_pct) && Number(c.commission_amount) > 0);
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-3.5 px-5 font-mono text-xs text-slate-600 whitespace-nowrap">${formatDateID(c.created_at)}</td>
                          <td class="py-3.5 px-4 whitespace-nowrap">
                            <div class="font-semibold text-xs text-slate-900">${escapeHtml(aff ? aff.name : 'Mitra')}</div>
                            <div class="font-mono text-[11px] text-slate-500">${escapeHtml(aff ? aff.code : '-')}</div>
                          </td>
                          <td class="py-3.5 px-4">
                            <div class="font-semibold text-xs text-slate-900">${escapeHtml(c.tenant_name)}</div>
                            <div class="text-[11px] text-slate-500 mt-0.5">
                              <span class="font-semibold ${isWl ? 'text-emerald-700' : 'text-cyan-700'}">${isWl ? 'Lisensi WL' : 'Langganan'}</span> · ${escapeHtml(appShort)} · ${escapeHtml(c.event_type)}
                            </div>
                          </td>
                          <td class="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">${formatRp(c.sale_amount)}</td>
                          <td class="py-3.5 px-4 text-right whitespace-nowrap">
                            <div class="font-mono text-xs font-bold text-slate-900 tabular-nums">${formatRp(c.commission_amount)}</div>
                            <div class="font-mono text-[11px] ${isWl ? 'text-emerald-700 font-semibold' : 'text-cyan-700 font-semibold'} tabular-nums">${isFlat ? (isWl ? 'Flat / Lisensi' : 'Flat / Transaksi') : c.commission_pct + '%'}</div>
                          </td>
                          <td class="py-3.5 px-4 whitespace-nowrap">
                            <div class="text-xs font-semibold ${isPaid ? 'text-emerald-700' : 'text-amber-600'}">
                              ${isPaid ? 'Lunas Dicairkan' : 'Pending Cair'}
                            </div>
                            ${
                              isPaid && c.payout_ref
                                ? `<div class="font-mono text-[11px] text-slate-400">${escapeHtml(c.payout_ref)}</div>`
                                : ''
                            }
                          </td>
                          <td class="py-3.5 px-5 text-right whitespace-nowrap">
                            ${
                              isPaid
                                ? `<span class="text-xs text-slate-400 font-mono">${formatDateID(c.paid_at)}</span>`
                                : `<button type="button" data-comm-pay-one="${c.id}" class="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors">Tandai Cair</button>`
                            }
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          }
        </div>
      `;
    } else if (tab === 'catalog') {
      const appItems = [
        { key: 'gereja', label: 'mdigi Manajemen Gereja & Jemaat (ChMS)', desc: 'Database Jemaat & KK, Jadwal Ibadah & Roster Pelayan (Musik/WL/Usher), Persembahan & Perpuluhan QRIS 0%, Warta Digital, Pokok Doa/Pastoral & Surat Gereja A4' },
        { key: 'umroh', label: 'mdigi Travel Umroh & Tour Organizer', desc: 'Paket & Kloter Keberangkatan (Quad/Triple/Double), Manifest Jamaah A4, Checklist Paspor <7 Bln & Visa, Tabungan Cicilan QRIS 0%, Komisi Agen Syiar & Portal Jamaah' },
        { key: 'petshop', label: 'mdigi Pet Shop, Grooming & Pet Hotel', desc: 'Kasir POS Pakan & Stok, Antrean Grooming 4 Tahap + Komisi Groomer, Denah Suite Pet Hotel + Laporan Harian WA, Jadwal Vaksin Anabul, QRIS 0% & Portal Pemilik' },
        { key: 'warga', label: 'mdigi Kas RT/RW & DKM Masjid', desc: 'Iuran Warga (IPL/Keamanan/Sampah) Batch 1-Klik, Data KK, Surat Pengantar A4, Kas DKM Masjid (4 Pos Dana), QRIS 0% & Portal Transparansi' },
        { key: 'gym', label: 'mdigi Gym, Fitness & Studio', desc: 'Check-In QR Member, Daily Pass, Paket Pilates/Yoga, Freeze Cuti, Jadwal Kelas Anti-Overbook, Personal Trainer & Portal Member' },
        { key: 'koperasi', label: 'mdigi Koperasi Simpan Pinjam', desc: 'Simpanan Pokok/Wajib/Sukarela, Pinjaman Flat & Menurun, Akad A4, Tagihan Angsuran QRIS 0%, Kalkulator SHU RAT & Portal Anggota' },
        { key: 'olahraga', label: 'mdigi Booking Lapangan', desc: 'Matriks Jadwal Padel/Badminton/Futsal Anti Double-Booking, Tarif Prime-Time, Member Kuota, Sewa Alat & Portal Pemain' },
        { key: 'rtrwnet', label: 'mdigi Billing WiFi / RT-RW Net', desc: 'Pelanggan PPPoE, Tagihan Massal, Auto-Isolir + Script MikroTik, Voucher Hotspot, ODP & Portal Pelanggan' },
        { key: 'kost', label: 'mdigi Kost & Kontrakan', desc: 'Denah Kamar, Tagihan Bulanan + Meteran kWh, Denda Telat, Deposit, Kontrak A4 & Portal Penghuni' },
        { key: 'caferesto', label: 'mdigi Cafe & Resto', desc: 'Kasir F&B POS, Denah Meja & Open Bill, QR Self-Order, Layar Dapur/Bar (KDS) & Stok Bahan Baku' },
        { key: 'eoffice', label: 'mdigi E-Office & Arsip', desc: 'Surat Masuk/Keluar, Penomoran Otomatis, Disposisi Digital, TTE QR Kop Surat, Arsip JRA & Notulen' },
        { key: 'hris', label: 'mdigi HRIS & Payroll', desc: 'Absensi Online GPS/Swafoto, Cuti & Lembur, Payroll BPJS & PPh 21 TER, Slip Gaji WA' },
        { key: 'undangan', label: 'mdigi Undangan & Event', desc: 'Undangan Pernikahan & Resmi Instansi (Kop Surat), Unduh Kartu PNG Anti-Phishing & QR Check-In' },
        { key: 'tokoonline', label: 'mdigi Toko Online UMKM', desc: 'Etalase Web + Keranjang WA, Auto-Kompres WebP ≤60 KB, Mode CDN R2 & 0-EP JSON' },
        { key: 'cucimobil', label: 'mdigi Cuci Mobil & Motor', desc: 'Kasir Plat Nomor, Antrean 4 Tahap, Komisi Pencuci & Loyalitas 5x Gratis 1x' },
        { key: 'barbershop', label: 'mdigi Barbershop & Salon', desc: 'Kasir Jasa + Produk Retail, Komisi Capster Terpisah & Booking Kursi' },
        { key: 'servishp', label: 'mdigi Servis HP & Elektronik', desc: 'Tanda Terima IMEI, ACC Biaya WA, Stok Sparepart, Garansi & Laba Bersih' },
        { key: 'rental', label: 'mdigi Rental & Sewa', desc: 'Anti Double-Booking, Jaminan KTP & Deposit, Denda Telat & ROI Unit' },
        { key: 'sekolah', label: 'mdigi Sekolah', desc: 'SPP, Tabungan Siswa, Penggajian Guru & BKU' },
        { key: 'bimbel', label: 'mdigi Bimbel & Kursus', desc: 'Absensi Potong Kuota, Paket Kursus & Honor Tentor' },
        { key: 'pesantren', label: 'mdigi Pesantren & Tahfidz', desc: 'Syahriah, Mutaba\'ah Tahfidz, Uang Saku & Portal Wali' },
        { key: 'paud', label: 'mdigi PAUD & Daycare', desc: 'Buku Penghubung WA Ortu, Antar-Jemput Aman & SPP' },
        { key: 'percetakan', label: 'mdigi Percetakan', desc: 'Kalkulator Luas PxL, Tracking Produksi & Pelunasan DP' },
        { key: 'toko', label: 'mdigi Toko Umum', desc: 'Kasir POS Cepat, Stok Barang & Laba Kotor' },
        { key: 'laundry', label: 'mdigi Laundry', desc: 'Kasir Timbang Kiloan/Satuan, Parfum & Tracking Cucian' },
        { key: 'apotek', label: 'mdigi Apotek', desc: 'Kasir Obat OTC & Resep Dokter, Batch & Peringatan ED' },
        { key: 'klinik', label: 'mdigi Klinik & Bidan', desc: 'Antrean Pasien, Rekam Medis Ringan, Kontrol WA & Kasir' },
        { key: 'bengkel', label: 'mdigi Bengkel', desc: 'Work Order No. Pol, Stok Sparepart, Mekanik & Garansi' },
      ];
      const savedMonths = Math.max(0, 12 - yearlyMonths);
      const currentTaxRate = platform.tax_rate === undefined || platform.tax_rate === null ? 11 : Number(platform.tax_rate);
      const taxActiveNow = platform.tax_enabled !== false && currentTaxRate > 0;

      mainContentHtml = `
        <!-- Form 1: Kebijakan PPN, Paket Tahunan & Akses Demo -->
        <form id="sa-pricing-policy-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Kebijakan PPN, Paket Tahunan &amp; Akses Demo</h2>
              <p class="text-xs text-slate-500 mt-0.5">Aturan pajak &amp; diskon tahunan berlaku otomatis di Landing Page, Modal Order, QRIS Dinamis, dan Paywall.</p>
            </div>
            <div class="text-right font-mono text-xs text-slate-600 tabular-nums space-y-0.5">
              <div>Rentang: <strong class="text-emerald-700">${escapeHtml(priceRangeFull)}/bln</strong></div>
              <div>${taxActiveNow ? `PPN ${escapeHtml(String(currentTaxRate))}% Aktif` : 'PPN Nonaktif'}${savedMonths > 0 ? ` · Tahunan Hemat ${savedMonths} bln` : ''}</div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Hitungan Paket Tahunan</label>
              <select name="yearly_months" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                ${[8, 9, 10, 11, 12]
                  .map(
                    (m) =>
                      `<option value="${m}" ${yearlyMonths === m ? 'selected' : ''}>Bayar ${m} Bulan (${m < 12 ? 'Hemat ' + (12 - m) + ' Bulan' : 'Tanpa Diskon'})</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Pajak PPN (%)</label>
              <input type="number" name="tax_rate" min="0" max="30" step="0.5" required value="${currentTaxRate}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              <p class="text-[11px] text-slate-500 mt-1">Default PPN Indonesia 11%.</p>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Batas Masa Tenggang (Hari)</label>
              <input type="number" name="warning_days" min="1" max="30" required value="${warningDays}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              <p class="text-[11px] text-slate-500 mt-1">Banner muncul saat sisa ≤ hari ini.</p>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label class="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input type="checkbox" name="tax_enabled" ${platform.tax_enabled !== false ? 'checked' : ''} class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-cyan-500" />
              <div class="text-xs">
                <div class="font-semibold text-slate-900">Terapkan PPN ${escapeHtml(String(currentTaxRate))}% pada Semua Pembayaran</div>
                <div class="text-slate-500 mt-0.5">Otomatis ditambahkan ke checkout langganan, QRIS Dinamis, paywall perpanjangan &amp; pesan WA.</div>
              </div>
            </label>

            <label class="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input type="checkbox" name="demo_public_enabled" ${platform.demo_public_enabled !== false ? 'checked' : ''} class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-cyan-500" />
              <div class="text-xs">
                <div class="font-semibold text-slate-900">Aktifkan Tombol Demo Publik di Landing Page</div>
                <div class="text-slate-500 mt-0.5">Jika nonaktif, pengunjung langsung diarahkan ke pendaftaran langganan tanpa demo publik.</div>
              </div>
            </label>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" id="sa-sync-price-tenants-btn" class="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors">
              <i data-lucide="refresh-cw" class="w-4 h-4 shrink-0"></i>
              <span>Sinkronkan ke ${tenants.length} Tenant</span>
            </button>
            <button type="submit" class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors">
              <i data-lucide="save" class="w-4 h-4 shrink-0"></i>
              <span>Simpan Kebijakan</span>
            </button>
          </div>
        </form>

        <!-- Form 2: Harga, Aktivasi & Tagline 27 Modul Vertikal -->
        <form id="sa-catalog-apps-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="border-b border-slate-100 pb-4">
            <h2 class="font-display font-bold text-base text-slate-900">Harga &amp; Katalog 27 Aplikasi Vertikal</h2>
            <p class="text-xs text-slate-500 mt-0.5">Atur harga langganan bulanan, harga beli putus per lisensi (White-Label), visibilitas di Landing Page, serta tagline singkat masing-masing aplikasi.</p>
          </div>

          <div class="divide-y divide-slate-100">
            ${appItems
              .map((item) => {
                const isOn = enabledApps[item.key] !== false;
                const currentTag = appTaglines[item.key] || item.desc;
                const appPrice = getAppPrice(item.key, platform);
                const appBuyout = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(item.key, platform) : 199000;
                const appTax = calculateTax(appPrice, platform);
                const countT = tenants.filter((t) => t.app_type === item.key).length;
                return `
                  <div class="py-4 first:pt-0 last:pb-0 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
                    <div class="lg:col-span-3 flex items-start gap-3">
                      <input type="checkbox" name="enabled_${item.key}" ${isOn ? 'checked' : ''} class="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-cyan-500" />
                      <div class="min-w-0">
                        <div class="font-display font-bold text-sm text-slate-900">${escapeHtml(item.label)}</div>
                        <div class="text-xs text-slate-500 mt-0.5">${countT} tenant · <strong class="${isOn ? 'text-emerald-700' : 'text-slate-400'}">${isOn ? 'Tampil' : 'Tersembunyi'}</strong></div>
                      </div>
                    </div>
                    <div class="lg:col-span-2">
                      <label class="block text-[11px] font-semibold text-slate-500 mb-1">Langganan / Bln (Rp)</label>
                      <input type="number" name="price_${item.key}" min="1000" step="1000" required value="${appPrice}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                      ${appTax.enabled ? `<div class="text-[10px] font-mono text-slate-500 mt-1 tabular-nums">+PPN = ${formatRp(appTax.total)}</div>` : ''}
                    </div>
                    <div class="lg:col-span-3">
                      <label class="block text-[11px] font-semibold text-emerald-700 mb-1">Beli Putus / Lisensi (Rp)</label>
                      <input type="number" name="buyout_${item.key}" min="1000" step="1000" required value="${appBuyout}" class="w-full px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50/30 text-xs sm:text-sm font-mono font-bold text-emerald-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                    <div class="lg:col-span-4">
                      <label class="block text-[11px] font-semibold text-slate-500 mb-1">Tagline Singkat pada Kartu Katalog</label>
                      <input type="text" name="tagline_${item.key}" value="${escapeHtml(currentTag)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="flex justify-end pt-3 border-t border-slate-100">
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors">
              <i data-lucide="check-circle-2" class="w-4 h-4"></i>
              Simpan Harga &amp; Katalog Aplikasi
            </button>
          </div>
        </form>
      `;
    } else if (tab === 'platform') {
      mainContentHtml = `
        <!-- Form 1: Identitas Brand, Kontak Owner & QRIS Statis -->
        <form id="sa-platform-identity-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="border-b border-slate-100 pb-4">
            <h2 class="font-display font-bold text-base text-slate-900">Identitas Platform, Kontak Owner &amp; Pembayaran</h2>
            <p class="text-xs text-slate-500 mt-0.5">Digunakan sebagai tujuan order WhatsApp, pendaftaran mitra affiliate, rekening bank, dan QRIS Dinamis perpanjangan tenant.</p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Brand / Domain Platform</label>
              <input type="text" name="brand_name" required value="${escapeHtml(platform.brand_name || 'mdigi.my.id')}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Admin / CS Owner</label>
              <input type="text" name="owner_name" required value="${escapeHtml(platform.owner_name || BUKAS_CONFIG.ownerName)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Owner (Tujuan Order &amp; CS)</label>
              <input type="tel" name="owner_wa" required value="${escapeHtml(platform.owner_wa || BUKAS_CONFIG.ownerWa)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Email Support Platform</label>
              <input type="email" name="owner_email" value="${escapeHtml(platform.owner_email || 'halo@mdigi.my.id')}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Rekening Bank Transfer Owner (Untuk Paywall &amp; Perpanjangan)</label>
              <input type="text" name="owner_bank" required value="${escapeHtml(platform.owner_bank || BUKAS_CONFIG.ownerBank)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label class="block text-xs font-semibold text-slate-700">String QRIS Statis Owner (Standar EMVCo)</label>
                <p class="text-[11px] text-slate-500">Unggah foto QRIS atau tempel string mentah untuk otomatis menghasilkan QRIS Dinamis saat tenant memperpanjang langganan.</p>
              </div>
              <div class="flex items-center gap-2">
                <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0">
                  <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                  Ekstrak dari Gambar QRIS
                  <input type="file" id="sa-owner-qris-file" accept="image/*" class="hidden" />
                </label>
                <button type="button" id="sa-test-owner-qris-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs font-semibold hover:bg-cyan-100 whitespace-nowrap shrink-0">
                  <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
                  Uji QRIS Dinamis
                </button>
              </div>
            </div>
            <textarea name="owner_qris_static" id="sa-owner-qris-input" rows="3" required class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500">${escapeHtml(platform.owner_qris_static || BUKAS_CONFIG.ownerQrisStatic)}</textarea>
          </div>

          <div class="flex justify-end pt-2 border-t border-slate-100">
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors">
              <i data-lucide="save" class="w-4 h-4"></i>
              Simpan Identitas &amp; Pembayaran
            </button>
          </div>
        </form>

        <!-- Form 2: Pengumuman Global (Broadcast Banner) -->
        <form id="sa-announcement-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div class="border-b border-slate-100 pb-4">
            <h2 class="font-display font-bold text-base text-slate-900">Pengumuman Global (Broadcast Banner)</h2>
            <p class="text-xs text-slate-500 mt-0.5">Tampilkan pita pengumuman resmi di bagian atas Landing Page dan seluruh Dashboard Tenant.</p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
            <div class="sm:col-span-4 space-y-3">
              <label class="flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer">
                <input type="checkbox" name="announcement_enabled" ${platform.announcement_enabled ? 'checked' : ''} class="rounded border-slate-300 text-emerald-600 focus:ring-cyan-500" />
                Tampilkan Pengumuman Global
              </label>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Gaya Warna Pita</label>
                <select name="announcement_tone" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                  <option value="info" ${(platform.announcement_tone || 'info') === 'info' ? 'selected' : ''}>Informasi (Biru Cyan)</option>
                  <option value="promo" ${platform.announcement_tone === 'promo' ? 'selected' : ''}>Promo / Kabar Baik (Hijau Emerald)</option>
                  <option value="warning" ${platform.announcement_tone === 'warning' ? 'selected' : ''}>Peringatan / Pemeliharaan (Kuning Amber)</option>
                </select>
              </div>
            </div>
            <div class="sm:col-span-8">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Isi Pesan Pengumuman</label>
              <textarea name="announcement_text" rows="3" placeholder="Contoh: Promo Paket Tahunan Hemat 2 Bulan berlaku untuk seluruh sekolah &amp; UMKM bulan ini!" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500">${escapeHtml(platform.announcement_text || '')}</textarea>
            </div>
          </div>

          <div class="flex justify-end pt-2 border-t border-slate-100">
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors">
              <i data-lucide="megaphone" class="w-4 h-4"></i>
              Simpan Pengumuman
            </button>
          </div>
        </form>

        <!-- Form 3: Sakelar ON/OFF Pendaftaran Program Affiliate -->
        <div class="bg-white rounded-2xl border ${affSettings.registration_open !== false ? 'border-slate-200' : 'border-rose-200'} p-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="font-display font-bold text-base text-slate-900">Pendaftaran Program Affiliate Publik</h2>
                <span class="text-xs font-bold ${affSettings.registration_open !== false ? 'text-emerald-700' : 'text-rose-600'}">· ${affSettings.registration_open !== false ? 'ON (Dibuka)' : 'OFF (Ditutup)'}</span>
              </div>
              <p class="text-xs text-slate-500 leading-relaxed">
                Matikan sakelar ini untuk menutup pendaftaran mitra affiliate baru di Landing Page saat kuota telah ditutup. Link referral mitra yang sudah aktif tetap berfungsi normal.
              </p>
            </div>
            <button
              type="button"
              id="sa-platform-toggle-affiliate-btn"
              role="switch"
              aria-checked="${affSettings.registration_open !== false ? 'true' : 'false'}"
              class="inline-flex items-center gap-3 px-4 py-2.5 rounded-xl border ${affSettings.registration_open !== false ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100/70' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'} transition-colors shrink-0 self-start sm:self-center"
            >
              <span class="text-xs font-bold whitespace-nowrap">${affSettings.registration_open !== false ? 'ON · Dibuka' : 'OFF · Ditutup'}</span>
              <span class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${affSettings.registration_open !== false ? 'bg-emerald-600' : 'bg-slate-300'}">
                <span class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${affSettings.registration_open !== false ? 'translate-x-6' : 'translate-x-1'}"></span>
              </span>
            </button>
          </div>
        </div>

        <!-- Form 4: Kelola Rilis & Update Bulanan (Semua 28 Aplikasi) -->
        <div class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Catatan Rilis &amp; Update Bulanan (Versi, Fitur Baru &amp; Bug)</h2>
              <p class="text-xs text-slate-500 mt-0.5">
                Tampil otomatis di semua 28 aplikasi untuk member langganan. Pemilik lisensi Standalone tetap di versi pembelian tanpa update bulanan.
              </p>
            </div>
            <span class="font-mono text-xs font-bold text-emerald-700">Versi Aktif: ${escapeHtml(API.getLatestVersion ? API.getLatestVersion() : 'v2.8.0')}</span>
          </div>

          <form id="sa-release-note-form" class="space-y-3.5 pt-4 border-t border-slate-100">
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div class="sm:col-span-3">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Versi</label>
                <input type="text" name="version" required placeholder="v2.9.0" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div class="sm:col-span-3">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Rilis</label>
                <input type="date" name="date" required value="${todayISO()}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div class="sm:col-span-6">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Judul Rilis Bulanan</label>
                <input type="text" name="title" required placeholder="Contoh: Rilis Bulanan Januari 2027 — Pembaruan Laporan &amp; Kasir" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Cakupan Aplikasi</label>
              <input type="text" name="scope" value="Semua 28 Aplikasi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Daftar Fitur Baru (1 fitur per baris)</label>
                <textarea name="new_features" rows="4" placeholder="Laporan laba bersih per cabang&#10;Integrasi cetak label harga barcode" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"></textarea>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Perbaikan Bug &amp; Stabilitas (1 poin per baris)</label>
                <textarea name="bug_fixes" rows="4" placeholder="Perbaikan cetak struk 80mm di Safari&#10;Peningkatan kecepatan muat tabel transaksi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"></textarea>
              </div>
            </div>
            <div class="flex justify-end">
              <button type="submit" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors">
                <i data-lucide="rocket" class="w-3.5 h-3.5"></i>
                Publikasikan Update Baru
              </button>
            </div>
          </form>

          <div class="pt-4 border-t border-slate-100 space-y-2.5">
            <div class="text-xs font-bold text-slate-800">Riwayat Rilis Terpublikasi (${(API.getReleaseNotes ? API.getReleaseNotes() : []).length})</div>
            ${(API.getReleaseNotes ? API.getReleaseNotes() : [])
              .map(
                (rel) => `
              <div class="rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0 space-y-1">
                  <div class="flex flex-wrap items-center gap-2 text-xs">
                    <span class="font-mono font-extrabold text-slate-900">${escapeHtml(rel.version)}</span>
                    <span class="text-slate-300">·</span>
                    <span class="text-slate-500">${escapeHtml(formatDateID(rel.date))}</span>
                    <span class="text-slate-300">·</span>
                    <span class="text-emerald-700 font-semibold">${(rel.new_features || []).length} fitur baru</span>
                    <span class="text-slate-300">·</span>
                    <span class="text-amber-700 font-semibold">${(rel.bug_fixes || []).length} perbaikan bug</span>
                  </div>
                  <div class="text-xs font-semibold text-slate-800">${escapeHtml(rel.title)}</div>
                </div>
                <button type="button" data-sa-del-release="${escapeHtml(rel.id)}" class="px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 shrink-0">Hapus</button>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (tab === 'roles') {
      const roleScopes = [
        { id: 'platform', label: 'Platform (Super Admin)', icon: 'shield' },
        { id: 'gereja', label: 'mdigi Manajemen Gereja & Jemaat (ChMS)', icon: 'church' },
        { id: 'umroh', label: 'mdigi Travel Umroh & Tour Organizer', icon: 'plane' },
        { id: 'petshop', label: 'mdigi Pet Shop, Grooming & Pet Hotel', icon: 'paw-print' },
        { id: 'warga', label: 'mdigi Kas RT/RW & DKM Masjid', icon: 'building-2' },
        { id: 'gym', label: 'mdigi Gym, Fitness & Studio', icon: 'dumbbell' },
        { id: 'koperasi', label: 'mdigi Koperasi Simpan Pinjam', icon: 'landmark' },
        { id: 'olahraga', label: 'mdigi Booking Lapangan', icon: 'trophy' },
        { id: 'rtrwnet', label: 'mdigi Billing WiFi / RT-RW Net', icon: 'wifi' },
        { id: 'kost', label: 'mdigi Kost & Kontrakan', icon: 'home' },
        { id: 'caferesto', label: 'mdigi Cafe & Resto', icon: 'coffee' },
        { id: 'eoffice', label: 'mdigi E-Office & Arsip', icon: 'file-text' },
        { id: 'hris', label: 'mdigi HRIS & Payroll', icon: 'briefcase' },
        { id: 'undangan', label: 'mdigi Undangan & Event', icon: 'mail-open' },
        { id: 'tokoonline', label: 'mdigi Toko Online UMKM', icon: 'shopping-bag' },
        { id: 'cucimobil', label: 'mdigi Cuci Mobil & Motor', icon: 'car' },
        { id: 'barbershop', label: 'mdigi Barbershop & Salon', icon: 'scissors' },
        { id: 'servishp', label: 'mdigi Servis HP & Elektronik', icon: 'smartphone' },
        { id: 'rental', label: 'mdigi Rental & Sewa', icon: 'key-round' },
        { id: 'sekolah', label: 'mdigi Sekolah', icon: 'graduation-cap' },
        { id: 'bimbel', label: 'mdigi Bimbel & Kursus', icon: 'book-open-check' },
        { id: 'pesantren', label: 'mdigi Pesantren & Tahfidz', icon: 'book-marked' },
        { id: 'paud', label: 'mdigi PAUD & Daycare', icon: 'smile' },
        { id: 'percetakan', label: 'mdigi Percetakan', icon: 'printer' },
        { id: 'toko', label: 'mdigi Toko Umum', icon: 'store' },
        { id: 'laundry', label: 'mdigi Laundry', icon: 'washing-machine' },
        { id: 'apotek', label: 'mdigi Apotek', icon: 'pill' },
        { id: 'klinik', label: 'mdigi Klinik & Bidan', icon: 'stethoscope' },
        { id: 'bengkel', label: 'mdigi Bengkel', icon: 'wrench' },
      ];
      const activeScope = roleScopes.some((s) => s.id === STATE.saRoleScope) ? STATE.saRoleScope : 'platform';
      STATE.saRoleScope = activeScope;
      const activeSchema = BUKAS_CONFIG.roleSchemas[activeScope];
      const activeMatrix = API.getRolePermissions(activeScope);

      mainContentHtml = `
        <!-- Pemilih Lingkup: Platform + 4 Aplikasi -->
        <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-5">
          <div class="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-4">
            ${roleScopes
              .map((sc) => {
                const isAct = sc.id === activeScope;
                const scSchema = BUKAS_CONFIG.roleSchemas[sc.id];
                const roleCount = scSchema ? scSchema.roles.length : 0;
                return `
                  <button type="button" data-sa-role-scope="${sc.id}" class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                    isAct
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }">
                    <i data-lucide="${sc.icon}" class="w-4 h-4 ${isAct ? 'text-emerald-100' : 'text-slate-500'}"></i>
                    <span>${escapeHtml(sc.label)}</span>
                    <span class="font-mono text-[11px] ${isAct ? 'text-emerald-100' : 'text-slate-400'}">${roleCount} role</span>
                  </button>
                `;
              })
              .join('')}
          </div>

          <form id="sa-roles-form" class="space-y-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">Matriks Hak Akses: ${escapeHtml(activeSchema.label)}</h2>
                <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(activeSchema.desc)}</p>
              </div>
              <button type="button" id="sa-roles-reset-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0">
                <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                Reset Default ${escapeHtml(activeSchema.label)}
              </button>
            </div>

            ${UI.renderRolePermissionMatrix({
              scope: activeScope,
              matrix: activeMatrix,
              inputPrefix: 'saperm',
              readOnly: false,
            })}

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div class="text-xs text-slate-500 flex items-start gap-2">
                <i data-lucide="info" class="w-4 h-4 text-cyan-600 shrink-0 mt-0.5"></i>
                <span>${
                  activeScope === 'platform'
                    ? 'Centang di atas langsung mengatur menu Panel Super Admin (/admin) untuk tiap peran. Uji langsung dengan pengalih peran di bilah atas.'
                    : 'Pengaturan ini menjadi standar default seluruh tenant ' +
                      escapeHtml(activeSchema.label) +
                      '. Masing-masing tenant juga dapat menyesuaikannya di menu Pengaturan.'
                }</span>
              </div>
              <button type="submit" class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="save" class="w-4 h-4"></i>
                Simpan Hak Akses
              </button>
            </div>
          </form>
        </div>

        ${
          activeScope === 'platform'
            ? (() => {
                const pAuth = API.getPlatformAuth();
                const pRoles = BUKAS_CONFIG.platformRoles || [];
                return `
                  <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 class="font-display font-bold text-base text-slate-900">Akun Login Tim Platform (<span class="font-mono text-cyan-700">/admin</span>)</h3>
                        <p class="text-xs text-slate-500 mt-0.5">Tambahkan akun login untuk Admin Operasional atau Staff Keuangan. Kata sandi disimpan dalam hash PBKDF2.</p>
                      </div>
                      <span class="font-mono text-xs font-semibold text-slate-500">${pAuth.users.length} akun terdaftar</span>
                    </div>

                    ${
                      pAuth.users.length > 0
                        ? `
                      <div class="overflow-x-auto rounded-xl border border-slate-200">
                        <table class="w-full text-xs sm:text-sm">
                          <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              <th class="px-4 py-2.5">Nama</th>
                              <th class="px-4 py-2.5">Username / Email</th>
                              <th class="px-4 py-2.5">Peran</th>
                              <th class="px-4 py-2.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-slate-100">
                            ${pAuth.users
                              .map((u) => {
                                const rObj = pRoles.find((r) => r.id === u.role);
                                return `
                                  <tr>
                                    <td class="px-4 py-2.5 font-semibold text-slate-900">${escapeHtml(u.name)}</td>
                                    <td class="px-4 py-2.5 font-mono text-xs text-slate-600">${escapeHtml(u.username)}</td>
                                    <td class="px-4 py-2.5 text-xs font-semibold text-cyan-800">${escapeHtml(rObj ? rObj.label : u.role)}</td>
                                    <td class="px-4 py-2.5 text-right">
                                      <button type="button" data-del-platform-user="${escapeHtml(u.id)}" class="text-xs font-semibold text-rose-600 hover:text-rose-800">Hapus</button>
                                    </td>
                                  </tr>
                                `;
                              })
                              .join('')}
                          </tbody>
                        </table>
                      </div>
                    `
                        : ''
                    }

                    <form id="sa-add-platform-user-form" class="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-100 items-end">
                      <div class="sm:col-span-3">
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Nama Pengguna</label>
                        <input type="text" name="pu_name" required placeholder="Contoh: Budi Ops" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm" />
                      </div>
                      <div class="sm:col-span-3">
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Username / Email</label>
                        <input type="text" name="pu_username" required placeholder="ops@mdigi.my.id" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-mono" />
                      </div>
                      <div class="sm:col-span-2">
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Peran</label>
                        <select name="pu_role" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white">
                          ${pRoles.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`).join('')}
                        </select>
                      </div>
                      <div class="sm:col-span-2">
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Kata Sandi</label>
                        <input type="password" name="pu_password" required minlength="6" placeholder="Min. 6 karakter" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm" />
                      </div>
                      <div class="sm:col-span-2">
                        <button type="submit" class="w-full px-3 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors">
                          + Tambah Akun
                        </button>
                      </div>
                    </form>
                  </div>
                `;
              })()
            : ''
        }
      `;
    } else if (tab === 'system') {
      mainContentHtml = `
        <!-- Backup & Restore Database JSON -->
        <div class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="border-b border-slate-100 pb-4">
            <h2 class="font-display font-bold text-base text-slate-900">Cadangan &amp; Pemulihan Database (JSON)</h2>
            <p class="text-xs text-slate-500 mt-0.5">Ekspor seluruh data tenant, transaksi BKU, pengaturan platform, dan affiliate ke file JSON atau pulihkan kapan saja.</p>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-slate-100 border-y border-slate-100 text-xs -mx-6">
            <div class="px-6 py-3.5">
              <div class="text-slate-500">Ukuran Penyimpanan</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums mt-1">${storageStats.kb} KB</div>
            </div>
            <div class="px-6 py-3.5">
              <div class="text-slate-500">Total Tenant</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums mt-1">${storageStats.tenants}</div>
            </div>
            <div class="px-6 py-3.5">
              <div class="text-slate-500">Entri Kas BKU</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums mt-1">${storageStats.totalCashflow}</div>
            </div>
            <div class="px-6 py-3.5">
              <div class="text-slate-500">Data Operasional</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums mt-1">${storageStats.totalRecords}</div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <button type="button" id="sa-export-json-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm">
              <i data-lucide="download" class="w-4 h-4"></i>
              Unduh Backup JSON
            </button>
            <label class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer">
              <i data-lucide="upload" class="w-4 h-4 text-emerald-600"></i>
              Pulihkan dari File JSON
              <input type="file" id="sa-import-json-input" accept="application/json,.json" class="hidden" />
            </label>
          </div>
        </div>

        <!-- Manajemen FAQ Landing Page -->
        <div class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="border-b border-slate-100 pb-4">
            <h2 class="font-display font-bold text-base text-slate-900">Manajemen FAQ Landing Page (${faqsList.length})</h2>
            <p class="text-xs text-slate-500 mt-0.5">Daftar pertanyaan umum yang tampil di halaman depan publik mdigi.my.id.</p>
          </div>

          <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            ${
              faqsList.length === 0
                ? `<div class="p-6 text-center text-xs text-slate-500">Belum ada FAQ tersimpan. Tambahkan pertanyaan baru di bawah ini.</div>`
                : faqsList
                    .map(
                      (item, idx) => `
                  <div class="p-4 flex items-start justify-between gap-4 bg-white hover:bg-slate-50/60">
                    <div class="space-y-1 min-w-0">
                      <div class="font-display font-bold text-sm text-slate-900">${escapeHtml(item.q)}</div>
                      <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(item.a)}</p>
                    </div>
                    <button type="button" data-sa-delete-faq="${idx}" class="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 shrink-0" title="Hapus FAQ">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    </button>
                  </div>
                `
                    )
                    .join('')
            }
          </div>

          <form id="sa-add-faq-form" class="grid grid-cols-1 gap-3 pt-2 border-t border-slate-100">
            <div class="text-xs font-bold text-slate-700">Tambah Pertanyaan FAQ Baru</div>
            <input type="text" name="faq_q" required placeholder="Pertanyaan (Contoh: Apakah data bisa diekspor ke Excel/JSON?)" class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            <textarea name="faq_a" rows="2" required placeholder="Jawaban singkat dan jelas untuk calon pelanggan..." class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"></textarea>
            <div class="flex justify-end">
              <button type="submit" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors">
                <i data-lucide="plus" class="w-4 h-4"></i>
                Tambah ke FAQ Publik
              </button>
            </div>
          </form>
        </div>

        <!-- Zona Kosongkan Data -->
        <div class="bg-white rounded-2xl border border-rose-200 p-6 flex flex-wrap items-center justify-between gap-4">
          <div class="space-y-1 max-w-2xl">
            <h2 class="font-display font-bold text-base text-rose-800">Kosongkan Semua Data Transaksi</h2>
            <p class="text-xs text-slate-600 leading-relaxed">
              Mengosongkan seluruh daftar tenant, pesanan masuk, mitra affiliate, komisi, lisensi white-label, dan statistik kunjungan menjadi 0 / Rp 0. Akun Owner &amp; pengaturan platform tetap aman.
            </p>
          </div>
          <button type="button" id="sa-system-reset-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 text-white text-xs sm:text-sm font-semibold hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
            Kosongkan Data ke 0
          </button>
        </div>
      `;
    } else if (tab === 'licenses') {
      mainContentHtml = '<div id="sa-whitelabel-licenses-root"></div>';
    }

    // Header right primary action button (contextual per active menu & platform role permission)
    const headerPrimaryAction =
      tab === 'licenses' && canManageLicenses
        ? `
          <button type="button" id="sa-add-license-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0">
            <i data-lucide="key-round" class="w-4 h-4"></i>
            Terbitkan Lisensi
          </button>`
        : tab === 'affiliate' && canManageAff
        ? `
          <button type="button" id="sa-add-affiliate-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0">
            <i data-lucide="user-plus" class="w-4 h-4"></i>
            Tambah Mitra
          </button>`
        : (tab === 'overview' || tab === 'tenants') && canManageTenants
        ? `
          <button type="button" id="sa-add-tenant-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0">
            <i data-lucide="plus" class="w-4 h-4"></i>
            Tambah Tenant
          </button>`
        : `
          <button type="button" data-sa-goto-landing class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
            <i data-lucide="store" class="w-4 h-4 text-emerald-600"></i>
            Lihat Katalog
          </button>`;

    const sidebarPrimaryCta = canManageTenants
      ? `<button type="button" data-sa-quick-add-tenant class="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors shadow-sm">
          <i data-lucide="plus" class="w-4 h-4"></i>
          Tambah Tenant Baru
        </button>`
      : canManageAff
      ? `<button type="button" data-sa-tab="affiliate" class="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors shadow-sm">
          <i data-lucide="wallet" class="w-4 h-4"></i>
          Kelola Affiliate
        </button>`
      : '';

    const mobileBottomItems = flatAllowedNav.slice(0, 4);

    root.innerHTML = `
      <div class="flex-1 flex bg-[#F5F6F8] min-h-screen">
        <!-- DESKTOP OWNER CENTER SIDEBAR (Seller Center Style) -->
        <aside class="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen w-64 bg-white border-r border-slate-200/90 shrink-0 no-print">
          <div class="p-4 border-b border-slate-100 space-y-1">
            ${UI.renderBrandLogo({ dark: false, size: 'sm' })}
            <div class="text-[11px] font-semibold text-emerald-700 pt-0.5">Owner Center · ${escapeHtml(activePlatformRoleObj.label)}</div>
          </div>

          ${sidebarPrimaryCta ? `<div class="px-3 pt-3 pb-1">${sidebarPrimaryCta}</div>` : ''}

          <nav class="flex-1 px-3 py-2 overflow-y-auto space-y-1">
            ${renderSidebarNav()}
          </nav>

          <div class="p-3 border-t border-slate-100">
            ${sidebarFooterHtml}
          </div>
        </aside>

        <!-- MOBILE OWNER DRAWER -->
        ${
          STATE.superAdminMobileNavOpen
            ? `
          <div class="fixed inset-0 z-50 lg:hidden flex no-print">
            <div class="fixed inset-0 bg-slate-900/45" id="sa-mobile-drawer-backdrop"></div>
            <div class="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
              <div class="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <div>
                  ${UI.renderBrandLogo({ dark: false, size: 'sm' })}
                  <div class="text-[11px] font-semibold text-emerald-700 mt-0.5">Owner Center</div>
                </div>
                <button type="button" id="sa-mobile-drawer-close" class="p-2 rounded-xl text-slate-400 hover:bg-slate-100">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
              ${sidebarPrimaryCta ? `<div class="px-3 pt-3 pb-1">${sidebarPrimaryCta}</div>` : ''}
              <nav class="flex-1 px-3 py-2 overflow-y-auto space-y-1">
                ${renderSidebarNav()}
              </nav>
              <div class="p-3 border-t border-slate-100">
                ${sidebarFooterHtml}
              </div>
            </div>
          </div>
        `
            : ''
        }

        <!-- MAIN OWNER WORKSPACE -->
        <div class="flex-1 min-w-0 flex flex-col">
          <!-- Sticky Contextual Breadcrumb Header -->
          <header class="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200/90 px-4 sm:px-6 h-14 flex items-center justify-between gap-3 no-print">
            <div class="flex items-center gap-2.5 min-w-0">
              <button type="button" id="sa-mobile-nav-open" class="lg:hidden p-2 -ml-1 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50" aria-label="Buka menu Owner">
                <i data-lucide="menu" class="w-4 h-4"></i>
              </button>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 text-xs sm:text-sm truncate">
                  <span class="text-slate-400 font-medium hidden sm:inline">Owner Center</span>
                  <span class="text-slate-300 hidden sm:inline">/</span>
                  <span class="font-display font-bold text-slate-900 truncate">${escapeHtml(pageHeaderMeta.title)}</span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              ${ThemeManager.renderToggleButton({ showLabel: true })}
              ${headerPrimaryAction}
            </div>
          </header>

          <main class="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1360px] w-full mx-auto space-y-5">
            ${isAuthenticatedPlatformOwner() ? '<div id="owner-sim-toolbar" class="no-print"></div>' : ''}
            ${mainContentHtml}
          </main>
        </div>

        <!-- MOBILE BOTTOM NAVIGATION BAR -->
        <nav class="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white border-t border-slate-200/90 flex items-center justify-around px-1 no-print" aria-label="Navigasi Owner">
          ${mobileBottomItems
            .map((item) => {
              const isAct = tab === item.id;
              return `
                <button type="button" data-sa-tab="${item.id}" class="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 min-w-0 ${
                  isAct ? 'text-emerald-600 font-bold' : 'text-slate-500 font-medium'
                }">
                  <i data-lucide="${item.icon}" class="w-5 h-5"></i>
                  <span class="text-[10px] truncate max-w-[68px]">${escapeHtml(item.shortLabel || item.label)}</span>
                </button>`;
            })
            .join('')}
          <button type="button" id="sa-mobile-bottom-more" class="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 text-slate-500 font-medium">
            <i data-lucide="layout-grid" class="w-5 h-5"></i>
            <span class="text-[10px]">Lainnya</span>
          </button>
        </nav>
      </div>
    `;

    const ownerSimToolbar = document.getElementById('owner-sim-toolbar');
    if (ownerSimToolbar) {
      renderSimControls(ownerSimToolbar, { embedded: true });
    }

    // Overview MRR Chart + Platform Owner Visual Analytics (Chart.js)
    if (tab === 'overview') {
      const mrrCanvas = document.getElementById('sa-app-mrr-chart');
      if (mrrCanvas) {
        ChartRegistry.register('sa-app-mrr-chart', {
          type: 'bar',
          data: {
            labels: appDist.map((d) => d.label),
            datasets: [
              {
                label: 'MRR Aktif (Rp)',
                data: appDist.map((d) => d.mrr),
                backgroundColor: '#059669',
                borderRadius: 6,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              y: {
                beginAtZero: true,
                ticks: { callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID') },
              },
            },
          },
        });
      }
      const saOwnerAnalyticsEl = document.getElementById('sa-owner-visual-analytics-root');
      if (saOwnerAnalyticsEl && isAuthenticatedPlatformOwner()) {
        if (window.EnterpriseSuite && typeof window.EnterpriseSuite.renderPlatformOwnerAnalyticsDashboard === 'function') {
          window.EnterpriseSuite.renderPlatformOwnerAnalyticsDashboard(saOwnerAnalyticsEl, tenants, commissions);
        } else {
          saOwnerAnalyticsEl.innerHTML = UI.renderBrandLoader('Memuat Analitik Platform...', 'Menyiapkan grafik MRR & performa tenant', { compact: true });
          ensureScriptLoaded('app-enterprise.js').then((ok) => {
            if (ok && STATE.mode === 'superadmin' && STATE.superAdminTab === 'overview') {
              const mount = document.getElementById('sa-owner-visual-analytics-root');
              if (mount && window.EnterpriseSuite && typeof window.EnterpriseSuite.renderPlatformOwnerAnalyticsDashboard === 'function') {
                window.EnterpriseSuite.renderPlatformOwnerAnalyticsDashboard(mount, API.getTenants(), API.getCommissions());
                refreshIcons();
              }
            }
          });
        }
      }
      const inboxSearchInput = document.getElementById('sa-inbox-search');
      if (inboxSearchInput) {
        inboxSearchInput.addEventListener('input', () => {
          const caret = inboxSearchInput.selectionStart;
          STATE.inboxSearch = inboxSearchInput.value;
          renderSuperAdmin(root);
          refreshIcons();
          const nextEl = document.getElementById('sa-inbox-search');
          if (nextEl) {
            nextEl.focus();
            if (typeof caret === 'number') {
              try {
                nextEl.setSelectionRange(caret, caret);
              } catch (e) {}
            }
          }
        });
      }
      const refreshInboxBtn = document.getElementById('sa-refresh-inbox-btn');
      if (refreshInboxBtn) {
        refreshInboxBtn.addEventListener('click', async () => {
          if (window.CloudSync && typeof window.CloudSync.fetchAdminInbox === 'function') {
            await window.CloudSync.fetchAdminInbox();
          }
          UI.toast('Daftar pesanan & request diperbarui.', 'info');
          renderSuperAdmin(root);
        });
      }
      root.querySelectorAll('[data-sa-order-status]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          const id = sel.getAttribute('data-sa-order-status');
          const kind = sel.getAttribute('data-sa-order-kind') || 'order';
          const status = sel.value;
          if (window.CloudSync && typeof window.CloudSync.updateOrderStatus === 'function') {
            const r = await window.CloudSync.updateOrderStatus(kind, id, status);
            if (r && r.ok) {
              UI.toast('Status berhasil diperbarui.', 'success');
              renderSuperAdmin(root);
            } else {
              UI.toast((r && r.error) || 'Gagal memperbarui status.', 'error');
            }
          }
        });
      });

      const cachedInbox = window.CloudSync && typeof window.CloudSync.getInboxCache === 'function'
        ? window.CloudSync.getInboxCache()
        : { orders: [], custom_requests: [] };
      root.querySelectorAll('[data-sa-activate-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ordId = btn.getAttribute('data-sa-activate-order');
          const ord = (cachedInbox.orders || []).find((o) => o.id === ordId);
          if (!ord) return;
          const slugSuggestion = String(ord.business_name || '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 32);
          openCreateTenantModal({
            name: ord.business_name || '',
            subdomain: slugSuggestion,
            app_type: ord.app_type || 'sekolah',
            admin_wa: ord.customer_wa || '',
            duration_days: ord.plan_period === 'annual' ? 365 : 30,
            referred_code: ord.ref_code || '',
            orderId: ord.id,
          });
        });
      });
      root.querySelectorAll('[data-sa-activate-buyout]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ordId = btn.getAttribute('data-sa-activate-buyout');
          const ord = (cachedInbox.orders || []).find((o) => o.id === ordId);
          STATE.superAdminTab = 'licenses';
          renderSuperAdmin(root);
          refreshIcons();
          if (!global.AppWhiteLabel) {
            await ensureScriptLoaded('app-whitelabel.js');
          }
          if (ord && global.AppWhiteLabel && typeof global.AppWhiteLabel.openLicenseEditorModal === 'function') {
            const matchedAff = ord.ref_code
              ? API.getAffiliates().find((a) => a.status === 'active' && String(a.code || '').toUpperCase() === String(ord.ref_code).toUpperCase())
              : null;
            const uCode = Math.max(0, Math.round(Number(ord.unique_code) || 0));
            const cleanBasePrice = Number(ord.base_amount) > 0 ? Number(ord.base_amount) : Math.max(0, (Number(ord.amount) || 0) - uCode);
            global.AppWhiteLabel.openLicenseEditorModal(null, {
              prefill: {
                app_type: ord.app_type || 'toko',
                brand_name: ord.business_name || '',
                domain: ord.target_domain || '',
                buyer_name: ord.customer_name || ord.business_name || '',
                buyer_wa: ord.customer_wa || '',
                buyout_price: cleanBasePrice || undefined,
                referred_by: matchedAff ? matchedAff.id : null,
                license_tier: 'lifetime',
                status: 'active',
              },
              onSaved: async () => {
                if (window.CloudSync && typeof window.CloudSync.updateOrderStatus === 'function') {
                  await window.CloudSync.updateOrderStatus('order', ord.id, 'aktif');
                }
                renderSuperAdmin(root);
                refreshIcons();
              },
            });
          } else {
            UI.toast('Silakan terbitkan lisensi White-Label pada tab Lisensi di bawah.', 'info');
          }
        });
      });
      root.querySelectorAll('[data-sa-wa-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ordId = btn.getAttribute('data-sa-wa-order');
          const ord = (cachedInbox.orders || []).find((o) => o.id === ordId);
          if (!ord) return;
          const appName = (BUKAS_CONFIG.appMeta[ord.app_type] && BUKAS_CONFIG.appMeta[ord.app_type].label) || ord.app_type || 'mdigi';
          const uCode = Math.max(0, Math.round(Number(ord.unique_code) || 0));
          UI.openWaModal({
            phone: ord.customer_wa,
            recipientName: ord.business_name || ord.customer_name || 'Calon Pelanggan',
            title: 'Follow-Up Pesanan ' + (ord.order_code || ''),
            message: [
              `Halo Kak *${ord.business_name || ord.customer_name || ''}*,`,
              '',
              `Terima kasih sudah memesan *${appName}* di *${platform.brand_name || 'mdigi.my.id'}* (Kode: *${ord.order_code || ord.id}*).`,
              `Nominal Bayar Exact: *${formatRp(Number(ord.amount) || 0)}*${uCode > 0 ? ` (termasuk kode unik *+${uCode}*)` : ''}.`,
              '',
              'Apakah ada yang bisa kami bantu untuk proses pembayaran atau aktivasi layanan Anda?',
            ].join('\n'),
          });
        });
      });
      root.querySelectorAll('[data-sa-wa-custom]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const reqId = btn.getAttribute('data-sa-wa-custom');
          const req = (cachedInbox.custom_requests || []).find((r) => r.id === reqId);
          if (!req) return;
          UI.openWaModal({
            phone: req.requester_wa,
            recipientName: req.requester_name || 'Pemohon Custom',
            title: 'Follow-Up Request Aplikasi Custom',
            message: [
              `Halo Kak *${req.requester_name || ''}*,`,
              '',
              `Kami dari tim *${platform.brand_name || 'mdigi.my.id'}* menindaklanjuti permintaan aplikasi custom Anda: *${req.app_idea || ''}*.`,
              '',
              'Mari kita diskusikan detail alur fitur dan estimasi waktunya. Kapan waktu yang nyaman untuk berdiskusi?',
            ].join('\n'),
          });
        });
      });
    }

    if (tab === 'visitors') {
      const visMount = document.getElementById('sa-web-visitors-root');
      if (visMount) {
        if (window.EnterpriseSuite && typeof window.EnterpriseSuite.renderPlatformVisitorAnalytics === 'function') {
          window.EnterpriseSuite.renderPlatformVisitorAnalytics(visMount);
        } else {
          visMount.innerHTML = UI.renderBrandLoader('Memuat Analitik Visitor Web...', 'Menyiapkan grafik trafik, perangkat & sumber pengunjung', { inline: true });
          ensureScriptLoaded('app-enterprise.js').then((ok) => {
            if (ok && STATE.mode === 'superadmin' && STATE.superAdminTab === 'visitors') {
              const mount = document.getElementById('sa-web-visitors-root');
              if (mount && window.EnterpriseSuite && typeof window.EnterpriseSuite.renderPlatformVisitorAnalytics === 'function') {
                window.EnterpriseSuite.renderPlatformVisitorAnalytics(mount);
                refreshIcons();
              }
            }
          });
        }
      }
    }

    // Sidebar & Quick Tab Navigation
    root.querySelectorAll('[data-sa-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.superAdminTab = btn.getAttribute('data-sa-tab');
        STATE.superAdminMobileNavOpen = false;
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    root.querySelectorAll('[data-sa-quick-add-tenant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.superAdminMobileNavOpen = false;
        openCreateTenantModal();
      });
    });

    root.querySelectorAll('[data-sa-goto-landing]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.mode = 'landing';
        STATE.requestedSubdomain = '';
        STATE.superAdminMobileNavOpen = false;
        syncUrlForState(false);
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    root.querySelectorAll('[data-sa-logout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        SESSION.platformUser = null;
        if (window.CloudSync && typeof window.CloudSync.logoutPlatform === 'function') {
          window.CloudSync.logoutPlatform();
        }
        STATE.mode = 'platform-login';
        STATE.superAdminMobileNavOpen = false;
        syncUrlForState(false);
        UI.toast('Anda telah keluar dari Panel Platform /admin.', 'info');
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    // Mobile drawer controls
    const saOpenDrawer = document.getElementById('sa-mobile-nav-open');
    if (saOpenDrawer) {
      saOpenDrawer.addEventListener('click', () => {
        STATE.superAdminMobileNavOpen = true;
        renderSuperAdmin(root);
        refreshIcons();
      });
    }
    const saBottomMore = document.getElementById('sa-mobile-bottom-more');
    if (saBottomMore) {
      saBottomMore.addEventListener('click', () => {
        STATE.superAdminMobileNavOpen = true;
        renderSuperAdmin(root);
        refreshIcons();
      });
    }
    const saCloseDrawer = document.getElementById('sa-mobile-drawer-close');
    if (saCloseDrawer) {
      saCloseDrawer.addEventListener('click', () => {
        STATE.superAdminMobileNavOpen = false;
        renderSuperAdmin(root);
        refreshIcons();
      });
    }
    const saBackdrop = document.getElementById('sa-mobile-drawer-backdrop');
    if (saBackdrop) {
      saBackdrop.addEventListener('click', () => {
        STATE.superAdminMobileNavOpen = false;
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    // Bindings: Overview, Tenants & Standalone Licenses
    const addBtn = document.getElementById('sa-add-tenant-btn');
    if (addBtn) addBtn.addEventListener('click', openCreateTenantModal);

    if (tab === 'licenses') {
      const wlMount = document.getElementById('sa-whitelabel-licenses-root');
      if (global.AppWhiteLabel) {
        if (wlMount) {
          global.AppWhiteLabel.renderSuperAdminLicensesTab(wlMount, {
            onMutate: () => {
              renderSuperAdmin(root);
              refreshIcons();
            },
            onPreviewStandalone: (lic) => {
              startStandalonePreview(lic);
            },
          });
        }
        const addLicBtn = document.getElementById('sa-add-license-btn');
        if (addLicBtn) {
          addLicBtn.addEventListener('click', () => {
            if (!requirePlatformAccess('licenses')) return;
            global.AppWhiteLabel.openLicenseEditorModal(null, {
              onSaved: () => {
                renderSuperAdmin(root);
                refreshIcons();
              },
            });
          });
        }
      } else {
        if (wlMount) {
          wlMount.innerHTML = UI.renderBrandLoader('Memuat Modul White-Label...', 'Menyiapkan generator lisensi kriptografi & ZIP', { compact: true });
        }
        ensureScriptLoaded('app-whitelabel.js').then((ok) => {
          if (ok && STATE.mode === 'superadmin' && STATE.superAdminTab === 'licenses') {
            renderSuperAdmin(root);
            refreshIcons();
          }
        });
      }
    }

    const tenantSearchInput = document.getElementById('sa-tenant-search');
    if (tenantSearchInput) {
      tenantSearchInput.addEventListener('input', () => {
        STATE.superAdminSearch = tenantSearchInput.value;
        const caret = tenantSearchInput.selectionStart;
        renderSuperAdmin(root);
        refreshIcons();
        const nextEl = document.getElementById('sa-tenant-search');
        if (nextEl) {
          nextEl.focus();
          if (typeof caret === 'number') nextEl.setSelectionRange(caret, caret);
        }
      });
    }

    root.querySelectorAll('[data-sa-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.superAdminFilter = btn.getAttribute('data-sa-filter');
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    const requirePlatformAccess = (permId, opts) => {
      const ownerOnly = Boolean(opts && opts.ownerOnly);
      const user = SESSION.platformUser;
      if (!user || !API.hasPermission('platform', STATE.platformRole, permId)) {
        UI.toast('Akses ditolak: Anda tidak memiliki izin untuk aksi ini.', 'error');
        return false;
      }
      if (ownerOnly && (user.role !== 'owner' || STATE.platformRole !== 'owner')) {
        UI.toast('Hanya Owner / Super Admin yang berhak melakukan aksi ini.', 'error');
        return false;
      }
      return true;
    };

    root.querySelectorAll('[data-sa-extend30]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('tenants')) return;
        const id = btn.getAttribute('data-sa-extend30');
        const updated = API.extendSubscription(id, 30);
        if (updated) {
          const hasRec = updated.referred_code && API.getAffiliateSettings().commission_mode === 'recurring';
          UI.toast(
            `${updated.name} diperpanjang +30 hari (aktif s.d. ${formatDateID(updated.expired_date)})${hasRec ? ' + komisi affiliate dicatat.' : '.'}`,
            'success'
          );
          renderAll();
        }
      });
    });

    root.querySelectorAll('[data-sa-extend365]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('tenants')) return;
        const id = btn.getAttribute('data-sa-extend365');
        const updated = API.extendSubscription(id, 365);
        if (updated) {
          const hasRec = updated.referred_code && API.getAffiliateSettings().commission_mode === 'recurring';
          UI.toast(
            `${updated.name} diperpanjang +1 Tahun (aktif s.d. ${formatDateID(updated.expired_date)})${hasRec ? ' + komisi affiliate dicatat.' : '.'}`,
            'success'
          );
          renderAll();
        }
      });
    });

    root.querySelectorAll('[data-sa-wa-followup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = API.getTenant(btn.getAttribute('data-sa-wa-followup'));
        if (!t) return;
        const st = getTenantStatus(t);
        const appLabel = (BUKAS_CONFIG.appMeta[t.app_type] || {}).label || t.app_type;
        const nom = Number(t.price_monthly) || getAppPrice(t.app_type, platform);
        const nomMonthTax = calculateTax(nom, platform);
        const nomYearTax = calculateTax(nom * yearlyMonths, platform);
        UI.openWaModal({
          phone: (t.settings && t.settings.admin_wa) || platform.owner_wa,
          recipientName: t.name,
          title: 'Pengingat Perpanjangan Langganan Tenant',
          message: [
            `Halo Admin *${t.name}*,`,
            '',
            `Kami dari *${platform.owner_name || 'mdigi.my.id'}* menginformasikan bahwa masa aktif aplikasi *${appLabel}* (${t.subdomain}.mdigi.my.id) saat ini berstatus *${st.label}* (berakhir ${formatDateID(t.expired_date)}).`,
            '',
            nomMonthTax.enabled
              ? `• Perpanjangan Bulanan: ${formatRp(nomMonthTax.subtotal)} + PPN ${nomMonthTax.rate}% (${formatRp(nomMonthTax.taxAmount)}) = *${formatRp(nomMonthTax.total)}*`
              : `• Perpanjangan Bulanan: *${formatRp(nomMonthTax.total)}*`,
            nomYearTax.enabled
              ? `• Paket Tahunan: ${formatRp(nomYearTax.subtotal)} + PPN ${nomYearTax.rate}% (${formatRp(nomYearTax.taxAmount)}) = *${formatRp(nomYearTax.total)}*`
              : `• Paket Tahunan: *${formatRp(nomYearTax.total)}*`,
            `• Transfer ke: ${platform.owner_bank || BUKAS_CONFIG.ownerBank}`,
            '',
            'Balas pesan ini jika sudah melakukan transfer atau butuh QRIS Dinamis agar masa aktif langsung kami perpanjang. Terima kasih!',
          ].join('\n'),
        });
      });
    });

    root.querySelectorAll('[data-sa-suspend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('tenants')) return;
        const id = btn.getAttribute('data-sa-suspend');
        const updated = API.toggleSuspend(id);
        if (updated) {
          UI.toast(
            updated.suspended
              ? `${updated.name} dikunci (Paywall aktif).`
              : `Kunci suspend pada ${updated.name} dibuka.`,
            updated.suspended ? 'warning' : 'success'
          );
          renderAll();
        }
      });
    });

    root.querySelectorAll('[data-sa-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openTenantDemo(btn.getAttribute('data-sa-open'));
      });
    });

    root.querySelectorAll('[data-sa-delete-tenant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('tenants')) return;
        const tid = btn.getAttribute('data-sa-delete-tenant');
        const target = API.getTenant(tid);
        if (!target) return;
        UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Hapus Tenant?</h3>
              <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <div class="p-6 space-y-4">
              <p class="text-sm text-slate-600 leading-relaxed">Anda yakin ingin menghapus <strong>${escapeHtml(target.name)}</strong> (<span class="font-mono text-xs">${escapeHtml(target.subdomain)}.mdigi.my.id</span>) beserta seluruh data operasionalnya?</p>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Batal</button>
                <button type="button" id="sa-confirm-delete-tenant-btn" class="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700">Ya, Hapus Tenant</button>
              </div>
            </div>
          </div>
        `);
        const confirmDel = document.getElementById('sa-confirm-delete-tenant-btn');
        if (confirmDel) {
          confirmDel.addEventListener('click', () => {
            if (!requirePlatformAccess('tenants')) return;
            const res = API.deleteTenant(tid);
            UI.closeModal();
            if (res.error) {
              UI.toast(res.error, 'error');
              return;
            }
            if (STATE.tenantId === tid) {
              const first = API.getTenants()[0];
              if (first) STATE.tenantId = first.id;
            }
            UI.toast(`Tenant ${res.removed.name} telah dihapus.`, 'warning');
            renderAll();
          });
        }
      });
    });

    // Bindings: Affiliate Tab
    const addAffBtn = document.getElementById('sa-add-affiliate-btn');
    if (addAffBtn) {
      addAffBtn.addEventListener('click', () => {
        if (!requirePlatformAccess('affiliate')) return;
        openAffiliateFormModal(null);
      });
    }
    const emptyAddAffBtn = document.getElementById('sa-empty-add-aff-btn');
    if (emptyAddAffBtn) {
      emptyAddAffBtn.addEventListener('click', () => {
        if (!requirePlatformAccess('affiliate')) return;
        openAffiliateFormModal(null);
      });
    }

    const handleAffiliateRegToggle = (permId) => {
      if (!requirePlatformAccess(permId)) return;
      const curOpen = API.getAffiliateSettings().registration_open !== false;
      const updated = API.updateAffiliateSettings({ registration_open: !curOpen });
      UI.toast(
        updated.registration_open
          ? 'Pendaftaran Program Affiliate DIBUKA (ON) di Landing Page.'
          : 'Pendaftaran Program Affiliate DITUTUP (OFF) di Landing Page.',
        updated.registration_open ? 'success' : 'warning'
      );
      renderSuperAdmin(root);
      refreshIcons();
    };

    const toggleAffRegBtn = document.getElementById('sa-toggle-affiliate-reg-btn');
    if (toggleAffRegBtn) {
      toggleAffRegBtn.addEventListener('click', () => handleAffiliateRegToggle('affiliate'));
    }

    const platformToggleAffBtn = document.getElementById('sa-platform-toggle-affiliate-btn');
    if (platformToggleAffBtn) {
      platformToggleAffBtn.addEventListener('click', () => handleAffiliateRegToggle('platform'));
    }

    const subTypeSelect = document.getElementById('sa-sub-comm-type');
    const subFlatField = document.getElementById('sa-sub-flat-field');
    const subPctField = document.getElementById('sa-sub-pct-field');
    if (subTypeSelect && subFlatField && subPctField) {
      subTypeSelect.addEventListener('change', () => {
        const isPct = subTypeSelect.value === 'percent';
        subFlatField.classList.toggle('hidden', isPct);
        subPctField.classList.toggle('hidden', !isPct);
      });
    }

    const wlTypeSelect = document.getElementById('sa-wl-comm-type');
    const wlFlatField = document.getElementById('sa-wl-flat-field');
    const wlPctField = document.getElementById('sa-wl-pct-field');
    if (wlTypeSelect && wlFlatField && wlPctField) {
      wlTypeSelect.addEventListener('change', () => {
        const isPct = wlTypeSelect.value === 'percent';
        wlFlatField.classList.toggle('hidden', isPct);
        wlPctField.classList.toggle('hidden', !isPct);
      });
    }

    const subSettingsForm = document.getElementById('sa-aff-sub-settings-form');
    if (subSettingsForm) {
      subSettingsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('affiliate')) return;
        const fd = new FormData(subSettingsForm);
        const rawSubFlat = Number(fd.get('subscription_commission_flat'));
        const rawSubPct = Number(fd.get('default_commission_pct'));
        const syncAll = fd.get('sync_all_sub') === 'on';
        API.updateAffiliateSettings({
          subscription_commission_enabled: fd.get('subscription_commission_enabled') === 'on',
          subscription_commission_type: String(fd.get('subscription_commission_type') || 'flat'),
          subscription_commission_flat: Number.isFinite(rawSubFlat) && rawSubFlat >= 0 ? Math.round(rawSubFlat) : 10000,
          default_commission_pct: Number.isFinite(rawSubPct) && rawSubPct > 0 ? Math.min(80, Math.max(1, Math.round(rawSubPct))) : 20,
          commission_mode: String(fd.get('commission_mode') || 'recurring'),
          sync_scope: syncAll ? 'subscription' : undefined,
        });
        UI.toast(
          syncAll
            ? 'Pengaturan komisi langganan disimpan & diterapkan ke seluruh mitra.'
            : 'Pengaturan komisi langganan berhasil diperbarui.',
          'success'
        );
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const wlSettingsForm = document.getElementById('sa-aff-wl-settings-form');
    if (wlSettingsForm) {
      wlSettingsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('affiliate')) return;
        const fd = new FormData(wlSettingsForm);
        const rawWlFlat = Number(fd.get('whitelabel_commission_flat'));
        const rawWlPct = Number(fd.get('whitelabel_commission_pct'));
        const syncAll = fd.get('sync_all_wl') === 'on';
        API.updateAffiliateSettings({
          whitelabel_commission_enabled: fd.get('whitelabel_commission_enabled') === 'on',
          whitelabel_commission_type: String(fd.get('whitelabel_commission_type') || 'flat'),
          whitelabel_commission_flat: Number.isFinite(rawWlFlat) && rawWlFlat >= 0 ? Math.round(rawWlFlat) : 10000,
          whitelabel_commission_pct: Number.isFinite(rawWlPct) && rawWlPct > 0 ? Math.min(80, Math.max(1, Math.round(rawWlPct))) : 10,
          sync_scope: syncAll ? 'whitelabel' : undefined,
        });
        UI.toast(
          syncAll
            ? 'Pengaturan komisi jual lisensi disimpan & diterapkan ke seluruh mitra.'
            : 'Pengaturan komisi jual lisensi White-Label berhasil diperbarui.',
          'success'
        );
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const generalAffForm = document.getElementById('sa-aff-general-settings-form');
    if (generalAffForm) {
      generalAffForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('affiliate')) return;
        const fd = new FormData(generalAffForm);
        API.updateAffiliateSettings({
          min_payout: Math.max(0, Number(fd.get('min_payout')) || 0),
          closed_message: String(fd.get('closed_message') || '').trim(),
        });
        UI.toast('Pengaturan umum pencairan & pendaftaran affiliate diperbarui.', 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const affSearchInput = document.getElementById('sa-aff-search');
    if (affSearchInput) {
      affSearchInput.addEventListener('input', () => {
        STATE.affiliateSearch = affSearchInput.value;
        const caret = affSearchInput.selectionStart;
        renderSuperAdmin(root);
        refreshIcons();
        const nextInput = document.getElementById('sa-aff-search');
        if (nextInput) {
          nextInput.focus();
          if (typeof caret === 'number') nextInput.setSelectionRange(caret, caret);
        }
      });
    }

    root.querySelectorAll('[data-aff-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.affiliateFilter = btn.getAttribute('data-aff-filter');
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    root.querySelectorAll('[data-comm-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.commissionFilter = btn.getAttribute('data-comm-filter');
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    root.querySelectorAll('[data-comm-source-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.commissionSourceFilter = btn.getAttribute('data-comm-source-filter');
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    root.querySelectorAll('[data-aff-copy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const url = btn.getAttribute('data-aff-copy');
        copyTextToClipboard(url, `Link referral disalin: ${url}`);
      });
    });

    root.querySelectorAll('[data-aff-test]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.getAttribute('data-aff-test');
        const tracked = API.trackAffiliateClick(code);
        STATE.activeRefCode = code;
        STATE.mode = 'landing';
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        UI.toast(
          tracked
            ? `Simulasi link ?ref=${code} aktif (+1 klik tercatat untuk ${tracked.name}).`
            : `Kode referral ${code} diaktifkan di Landing Page.`,
          'success'
        );
      });
    });

    root.querySelectorAll('[data-aff-payout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('affiliate')) return;
        const affId = btn.getAttribute('data-aff-payout');
        const aff = API.getAffiliate(affId);
        if (!aff) return;
        const pList = API.getCommissions().filter((c) => c.affiliate_id === affId && c.status === 'pending');
        const pTotal = pList.reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
        if (pTotal <= 0) return;
        openAffiliatePayoutModal(aff, pTotal, pList.length);
      });
    });

    root.querySelectorAll('[data-aff-kit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const aff = API.getAffiliate(btn.getAttribute('data-aff-kit'));
        if (aff) openAffiliatePromoKitModal(aff);
      });
    });

    root.querySelectorAll('[data-aff-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('affiliate')) return;
        const aff = API.getAffiliate(btn.getAttribute('data-aff-edit'));
        if (aff) openAffiliateFormModal(aff);
      });
    });

    root.querySelectorAll('[data-comm-pay-one]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('affiliate')) return;
        const updated = API.paySingleCommission(btn.getAttribute('data-comm-pay-one'));
        if (updated) {
          UI.toast(`Komisi ${formatRp(updated.commission_amount)} ditandai Lunas (${updated.payout_ref}).`, 'success');
          renderSuperAdmin(root);
          refreshIcons();
        }
      });
    });

    // Bindings: Catalog & Pricing Policy Tab
    const pricingForm = document.getElementById('sa-pricing-policy-form');
    if (pricingForm) {
      pricingForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('catalog')) return;
        const fd = new FormData(pricingForm);
        API.updatePlatformConfig({
          yearly_months: Number(fd.get('yearly_months')) || 10,
          tax_rate: fd.get('tax_rate') !== null ? Number(fd.get('tax_rate')) : 11,
          tax_enabled: fd.get('tax_enabled') === 'on',
          warning_days: Number(fd.get('warning_days')) || 5,
          demo_public_enabled: fd.get('demo_public_enabled') === 'on',
        });
        UI.toast('Kebijakan PPN, paket tahunan & mode demo berhasil disimpan.', 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const syncPriceBtn = document.getElementById('sa-sync-price-tenants-btn');
    if (syncPriceBtn) {
      syncPriceBtn.addEventListener('click', () => {
        if (!requirePlatformAccess('catalog')) return;
        const res = API.syncAllTenantsPrice();
        UI.toast(`Harga per kategori aplikasi berhasil disinkronkan ke ${res.count} tenant.`, 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const catalogForm = document.getElementById('sa-catalog-apps-form');
    if (catalogForm) {
      catalogForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('catalog')) return;
        const fd = new FormData(catalogForm);
        const nextEnabled = {
          gereja: fd.get('enabled_gereja') === 'on',
          umroh: fd.get('enabled_umroh') === 'on',
          petshop: fd.get('enabled_petshop') === 'on',
          warga: fd.get('enabled_warga') === 'on',
          gym: fd.get('enabled_gym') === 'on',
          koperasi: fd.get('enabled_koperasi') === 'on',
          olahraga: fd.get('enabled_olahraga') === 'on',
          rtrwnet: fd.get('enabled_rtrwnet') === 'on',
          kost: fd.get('enabled_kost') === 'on',
          caferesto: fd.get('enabled_caferesto') === 'on',
          eoffice: fd.get('enabled_eoffice') === 'on',
          hris: fd.get('enabled_hris') === 'on',
          undangan: fd.get('enabled_undangan') === 'on',
          tokoonline: fd.get('enabled_tokoonline') === 'on',
          cucimobil: fd.get('enabled_cucimobil') === 'on',
          barbershop: fd.get('enabled_barbershop') === 'on',
          servishp: fd.get('enabled_servishp') === 'on',
          rental: fd.get('enabled_rental') === 'on',
          sekolah: fd.get('enabled_sekolah') === 'on',
          bimbel: fd.get('enabled_bimbel') === 'on',
          pesantren: fd.get('enabled_pesantren') === 'on',
          paud: fd.get('enabled_paud') === 'on',
          percetakan: fd.get('enabled_percetakan') === 'on',
          toko: fd.get('enabled_toko') === 'on',
          laundry: fd.get('enabled_laundry') === 'on',
          apotek: fd.get('enabled_apotek') === 'on',
          klinik: fd.get('enabled_klinik') === 'on',
          bengkel: fd.get('enabled_bengkel') === 'on',
        };
        if (!Object.values(nextEnabled).some(Boolean)) {
          UI.toast('Minimal 1 aplikasi vertikal harus tetap aktif.', 'error');
          return;
        }
        const nextPrices = {
          gereja: Number(fd.get('price_gereja')) || 29000,
          umroh: Number(fd.get('price_umroh')) || 69000,
          petshop: Number(fd.get('price_petshop')) || 49000,
          warga: Number(fd.get('price_warga')) || 29000,
          gym: Number(fd.get('price_gym')) || 49000,
          koperasi: Number(fd.get('price_koperasi')) || 59000,
          olahraga: Number(fd.get('price_olahraga')) || 49000,
          rtrwnet: Number(fd.get('price_rtrwnet')) || 49000,
          kost: Number(fd.get('price_kost')) || 49000,
          caferesto: Number(fd.get('price_caferesto')) || 49000,
          eoffice: Number(fd.get('price_eoffice')) || 59000,
          hris: Number(fd.get('price_hris')) || 69000,
          undangan: Number(fd.get('price_undangan')) || 39000,
          tokoonline: Number(fd.get('price_tokoonline')) || 49000,
          cucimobil: Number(fd.get('price_cucimobil')) || 49000,
          barbershop: Number(fd.get('price_barbershop')) || 49000,
          servishp: Number(fd.get('price_servishp')) || 49000,
          rental: Number(fd.get('price_rental')) || 59000,
          sekolah: Number(fd.get('price_sekolah')) || 29000,
          bimbel: Number(fd.get('price_bimbel')) || 49000,
          pesantren: Number(fd.get('price_pesantren')) || 69000,
          paud: Number(fd.get('price_paud')) || 69000,
          percetakan: Number(fd.get('price_percetakan')) || 49000,
          toko: Number(fd.get('price_toko')) || 39000,
          laundry: Number(fd.get('price_laundry')) || 49000,
          apotek: Number(fd.get('price_apotek')) || 69000,
          klinik: Number(fd.get('price_klinik')) || 69000,
          bengkel: Number(fd.get('price_bengkel')) || 39000,
        };
        const nextBuyoutPrices = {
          gereja: Number(fd.get('buyout_gereja')) || 199000,
          umroh: Number(fd.get('buyout_umroh')) || 199000,
          petshop: Number(fd.get('buyout_petshop')) || 199000,
          warga: Number(fd.get('buyout_warga')) || 199000,
          gym: Number(fd.get('buyout_gym')) || 199000,
          koperasi: Number(fd.get('buyout_koperasi')) || 199000,
          olahraga: Number(fd.get('buyout_olahraga')) || 199000,
          rtrwnet: Number(fd.get('buyout_rtrwnet')) || 199000,
          kost: Number(fd.get('buyout_kost')) || 199000,
          caferesto: Number(fd.get('buyout_caferesto')) || 199000,
          eoffice: Number(fd.get('buyout_eoffice')) || 199000,
          hris: Number(fd.get('buyout_hris')) || 199000,
          undangan: Number(fd.get('buyout_undangan')) || 199000,
          tokoonline: Number(fd.get('buyout_tokoonline')) || 199000,
          cucimobil: Number(fd.get('buyout_cucimobil')) || 199000,
          barbershop: Number(fd.get('buyout_barbershop')) || 199000,
          servishp: Number(fd.get('buyout_servishp')) || 199000,
          rental: Number(fd.get('buyout_rental')) || 199000,
          sekolah: Number(fd.get('buyout_sekolah')) || 199000,
          bimbel: Number(fd.get('buyout_bimbel')) || 199000,
          pesantren: Number(fd.get('buyout_pesantren')) || 199000,
          paud: Number(fd.get('buyout_paud')) || 199000,
          percetakan: Number(fd.get('buyout_percetakan')) || 199000,
          toko: Number(fd.get('buyout_toko')) || 199000,
          laundry: Number(fd.get('buyout_laundry')) || 199000,
          apotek: Number(fd.get('buyout_apotek')) || 199000,
          klinik: Number(fd.get('buyout_klinik')) || 199000,
          bengkel: Number(fd.get('buyout_bengkel')) || 199000,
        };
        const nextTaglines = {
          gereja: String(fd.get('tagline_gereja') || '').trim(),
          umroh: String(fd.get('tagline_umroh') || '').trim(),
          petshop: String(fd.get('tagline_petshop') || '').trim(),
          warga: String(fd.get('tagline_warga') || '').trim(),
          gym: String(fd.get('tagline_gym') || '').trim(),
          koperasi: String(fd.get('tagline_koperasi') || '').trim(),
          olahraga: String(fd.get('tagline_olahraga') || '').trim(),
          rtrwnet: String(fd.get('tagline_rtrwnet') || '').trim(),
          kost: String(fd.get('tagline_kost') || '').trim(),
          caferesto: String(fd.get('tagline_caferesto') || '').trim(),
          eoffice: String(fd.get('tagline_eoffice') || '').trim(),
          hris: String(fd.get('tagline_hris') || '').trim(),
          undangan: String(fd.get('tagline_undangan') || '').trim(),
          tokoonline: String(fd.get('tagline_tokoonline') || '').trim(),
          cucimobil: String(fd.get('tagline_cucimobil') || '').trim(),
          barbershop: String(fd.get('tagline_barbershop') || '').trim(),
          servishp: String(fd.get('tagline_servishp') || '').trim(),
          rental: String(fd.get('tagline_rental') || '').trim(),
          sekolah: String(fd.get('tagline_sekolah') || '').trim(),
          bimbel: String(fd.get('tagline_bimbel') || '').trim(),
          pesantren: String(fd.get('tagline_pesantren') || '').trim(),
          paud: String(fd.get('tagline_paud') || '').trim(),
          percetakan: String(fd.get('tagline_percetakan') || '').trim(),
          toko: String(fd.get('tagline_toko') || '').trim(),
          laundry: String(fd.get('tagline_laundry') || '').trim(),
          apotek: String(fd.get('tagline_apotek') || '').trim(),
          klinik: String(fd.get('tagline_klinik') || '').trim(),
          bengkel: String(fd.get('tagline_bengkel') || '').trim(),
        };
        API.updatePlatformConfig({
          app_prices: nextPrices,
          app_buyout_prices: nextBuyoutPrices,
          enabled_apps: nextEnabled,
          app_taglines: nextTaglines,
        });
        UI.toast('Harga langganan, harga beli putus & katalog 20 aplikasi berhasil diperbarui.', 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    // Bindings: Platform Identity, Payment, QRIS & Announcement Tab
    const identityForm = document.getElementById('sa-platform-identity-form');
    if (identityForm) {
      identityForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('platform')) return;
        const fd = new FormData(identityForm);
        const qrisRaw = String(fd.get('owner_qris_static') || '').trim();
        const testRes = QRISUtil.generateDynamicQRIS(qrisRaw, monthlyPrice);
        if (testRes.error) {
          UI.toast('String QRIS Owner tidak valid: ' + testRes.error, 'error');
          return;
        }
        API.updatePlatformConfig({
          brand_name: String(fd.get('brand_name') || 'mdigi.my.id').trim(),
          owner_name: String(fd.get('owner_name') || BUKAS_CONFIG.ownerName).trim(),
          owner_wa: String(fd.get('owner_wa') || BUKAS_CONFIG.ownerWa).trim(),
          owner_email: String(fd.get('owner_email') || '').trim(),
          owner_bank: String(fd.get('owner_bank') || '').trim(),
          owner_qris_static: qrisRaw,
        });
        UI.toast('Identitas platform, kontak WA, rekening & QRIS Owner tersimpan.', 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const qrisFileInput = document.getElementById('sa-owner-qris-file');
    if (qrisFileInput) {
      qrisFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        QRISUtil.decodeQRISFromFile(file)
          .then((decoded) => {
            const ta = document.getElementById('sa-owner-qris-input');
            if (ta) ta.value = decoded;
            UI.toast('String QRIS Owner berhasil diekstrak! Klik Simpan untuk menerapkan.', 'success');
          })
          .catch((err) => {
            UI.toast(err.message || 'Gagal membaca QRIS dari gambar.', 'error');
          });
      });
    }

    const testQrisBtn = document.getElementById('sa-test-owner-qris-btn');
    if (testQrisBtn) {
      testQrisBtn.addEventListener('click', () => {
        const ta = document.getElementById('sa-owner-qris-input');
        const qrisStr = ta ? ta.value.trim() : platform.owner_qris_static;
        const testTax = calculateTax(monthlyPrice, platform);
        UI.openQrisModal({
          title: 'Uji QRIS Dinamis Owner',
          subtitle: testTax.enabled
            ? `Simulasi bulanan ${formatRp(testTax.subtotal)} + PPN ${testTax.rate}%`
            : `Simulasi tagihan langganan bulanan (${formatRp(testTax.total)})`,
          amount: testTax.total,
          taxBreakdown: testTax,
          staticQris: qrisStr,
          merchantName: platform.owner_name || BUKAS_CONFIG.ownerName,
          bankAccount: platform.owner_bank || BUKAS_CONFIG.ownerBank,
        });
      });
    }

    const annForm = document.getElementById('sa-announcement-form');
    if (annForm) {
      annForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('platform')) return;
        const fd = new FormData(annForm);
        const enabled = fd.get('announcement_enabled') === 'on';
        const text = String(fd.get('announcement_text') || '').trim();
        if (enabled && !text) {
          UI.toast('Tulis isi pengumuman terlebih dahulu sebelum mengaktifkan banner.', 'warning');
          return;
        }
        API.updatePlatformConfig({
          announcement_enabled: enabled,
          announcement_tone: String(fd.get('announcement_tone') || 'info'),
          announcement_text: text,
        });
        UI.toast(
          enabled ? 'Pengumuman global diaktifkan di Landing Page & Dashboard Tenant.' : 'Pengumuman global dinonaktifkan.',
          'success'
        );
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const releaseForm = root.querySelector('#sa-release-note-form');
    if (releaseForm) {
      releaseForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('platform')) return;
        const fd = new FormData(releaseForm);
        const version = String(fd.get('version') || '').trim();
        const date = String(fd.get('date') || todayISO()).trim();
        const title = String(fd.get('title') || '').trim();
        const scope = String(fd.get('scope') || 'Semua 28 Aplikasi').trim();
        const newFeatures = String(fd.get('new_features') || '')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        const bugFixes = String(fd.get('bug_fixes') || '')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (!version || !title || (newFeatures.length === 0 && bugFixes.length === 0)) {
          UI.toast('Isi nomor versi, judul rilis, dan minimal 1 poin fitur baru atau perbaikan bug.', 'warning');
          return;
        }
        const curNotes = API.getReleaseNotes ? API.getReleaseNotes().slice() : [];
        curNotes.unshift({
          id: 'rel-' + Date.now().toString(36),
          version,
          date,
          title,
          scope,
          new_features: newFeatures,
          bug_fixes: bugFixes,
        });
        API.updatePlatformConfig({
          app_version: version,
          release_notes: curNotes,
        });
        UI.toast(`Rilis ${version} berhasil dipublikasikan ke seluruh 28 aplikasi!`, 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    root.querySelectorAll('[data-sa-del-release]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('platform')) return;
        const relId = btn.getAttribute('data-sa-del-release');
        const curNotes = API.getReleaseNotes ? API.getReleaseNotes().filter((r) => r.id !== relId) : [];
        API.updatePlatformConfig({
          app_version: curNotes[0] ? curNotes[0].version : BUKAS_CONFIG.appVersion,
          release_notes: curNotes,
        });
        UI.toast('Catatan rilis dihapus.', 'info');
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    // Bindings: User Role & Hak Akses Tab (Platform + 7 Aplikasi)
    root.querySelectorAll('[data-sa-role-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.saRoleScope = btn.getAttribute('data-sa-role-scope') || 'platform';
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    root.querySelectorAll('[data-role-col-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetRole = btn.getAttribute('data-role-col-toggle');
        const boxes = Array.from(
          root.querySelectorAll(`input[data-perm-checkbox="1"][data-perm-role="${targetRole}"]:not(:disabled)`)
        );
        if (boxes.length === 0) return;
        const allChecked = boxes.every((b) => b.checked);
        boxes.forEach((b) => {
          b.checked = !allChecked;
        });
      });
    });

    const rolesResetBtn = document.getElementById('sa-roles-reset-btn');
    if (rolesResetBtn) {
      rolesResetBtn.addEventListener('click', () => {
        if (!requirePlatformAccess('roles')) return;
        const sc = STATE.saRoleScope || 'platform';
        const schema = BUKAS_CONFIG.roleSchemas[sc];
        API.resetPlatformRolePermissions(sc);
        UI.toast(`Hak akses ${schema ? schema.label : sc} dikembalikan ke default.`, 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const rolesForm = document.getElementById('sa-roles-form');
    if (rolesForm) {
      rolesForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('roles')) return;
        const sc = STATE.saRoleScope || 'platform';
        const schema = BUKAS_CONFIG.roleSchemas[sc];
        if (!schema) return;
        const nextMatrix = {};
        schema.roles.forEach((r) => {
          nextMatrix[r.id] = {};
          schema.permissions.forEach((p) => {
            const cb = rolesForm.querySelector(`input[name="saperm__${r.id}__${p.id}"]`);
            nextMatrix[r.id][p.id] = cb ? cb.checked : false;
          });
        });
        API.updatePlatformRolePermissions(sc, nextMatrix);
        UI.toast(`Pengaturan user role untuk ${schema.label} berhasil disimpan.`, 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const addPlatUserForm = document.getElementById('sa-add-platform-user-form');
    if (addPlatUserForm) {
      addPlatUserForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('roles', { ownerOnly: true })) return;
        const fd = new FormData(addPlatUserForm);
        const res = await API.createPlatformUser({
          name: fd.get('pu_name'),
          username: fd.get('pu_username'),
          role: fd.get('pu_role'),
          password: fd.get('pu_password'),
        });
        if (res.error) {
          UI.toast(res.error, 'error');
          return;
        }
        UI.toast(`Akun platform "${res.user.username}" berhasil ditambahkan.`, 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    root.querySelectorAll('[data-del-platform-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!requirePlatformAccess('roles', { ownerOnly: true })) return;
        const uid = btn.getAttribute('data-del-platform-user');
        const res = await API.deletePlatformUser(uid);
        if (res && res.error) {
          UI.toast(res.error, 'error');
          return;
        }
        UI.toast('Akun login platform dihapus.', 'warning');
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    // Bindings: System, Backup JSON, FAQ & Factory Reset Tab
    const exportBtn = document.getElementById('sa-export-json-btn');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'system')) {
          UI.toast('Akses ditolak: Anda tidak memiliki izin backup sistem.', 'error');
          return;
        }
        try {
          const jsonStr = API.exportDatabaseJSON();
          const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `mdigi-backup-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          UI.toast('File backup database JSON berhasil diunduh (tanpa kata sandi).', 'success');
        } catch (err) {
          UI.toast('Gagal mengunduh backup JSON.', 'error');
        }
      });
    }

    const importInput = document.getElementById('sa-import-json-input');
    if (importInput) {
      importInput.addEventListener('change', (e) => {
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'system')) {
          UI.toast('Akses ditolak: Anda tidak memiliki izin pulihkan database.', 'error');
          return;
        }
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const res = API.importDatabaseJSON(ev.target.result);
          if (res.error) {
            UI.toast(res.error, 'error');
            return;
          }
          UI.toast(`Database berhasil dipulihkan (${res.tenantCount} tenant dimuat).`, 'success');
          renderAll();
        };
        reader.onerror = () => UI.toast('Gagal membaca file backup JSON.', 'error');
        reader.readAsText(file);
      });
    }

    root.querySelectorAll('[data-sa-delete-faq]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'system')) {
          UI.toast('Akses ditolak: izin edit FAQ diperlukan.', 'error');
          return;
        }
        const idx = Number(btn.getAttribute('data-sa-delete-faq'));
        const curFaqs = Array.isArray(API.getPlatformConfig().faqs) ? API.getPlatformConfig().faqs.slice() : [];
        if (idx >= 0 && idx < curFaqs.length) {
          curFaqs.splice(idx, 1);
          API.updatePlatformConfig({ faqs: curFaqs });
          UI.toast('Item FAQ dihapus dari Landing Page.', 'warning');
          renderSuperAdmin(root);
          refreshIcons();
        }
      });
    });

    const addFaqForm = document.getElementById('sa-add-faq-form');
    if (addFaqForm) {
      addFaqForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'system')) {
          UI.toast('Akses ditolak: izin edit FAQ diperlukan.', 'error');
          return;
        }
        const fd = new FormData(addFaqForm);
        const q = String(fd.get('faq_q') || '').trim();
        const a = String(fd.get('faq_a') || '').trim();
        if (!q || !a) return;
        const curFaqs = Array.isArray(API.getPlatformConfig().faqs) ? API.getPlatformConfig().faqs.slice() : [];
        curFaqs.push({ q, a });
        API.updatePlatformConfig({ faqs: curFaqs });
        UI.toast('Pertanyaan FAQ baru ditambahkan ke Landing Page.', 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const sysResetBtn = document.getElementById('sa-system-reset-btn');
    if (sysResetBtn) {
      sysResetBtn.addEventListener('click', () => {
        if (!isAuthenticatedPlatformOwner() && (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'system'))) {
          UI.toast('Akses ditolak: izin sistem diperlukan untuk mengosongkan data.', 'error');
          return;
        }
        openResetDemoModal();
      });
    }
  }

  /* ========================================================================
     4. WORKSPACE TENANT + BANNER MASA TENGGANG + LAYAR KUNCI PAYWALL
     ======================================================================== */
  function openTenantRenewalModal(tenant) {
    const platform = API.getPlatformConfig();
    const renewalNominal = Number(tenant.price_monthly) > 0 ? Number(tenant.price_monthly) : getAppPrice(tenant.app_type, platform);
    const taxInfo = calculateTax(renewalNominal, platform);
    const uniqueCode = computeRenewalUniqueCode(tenant);
    const exactTotal = taxInfo.total + uniqueCode;
    const appLabel = (BUKAS_CONFIG.appMeta[tenant.app_type] || {}).label || tenant.app_type;

    UI.openQrisModal({
      title: `Perpanjangan Langganan — ${tenant.name}`,
      subtitle: `${appLabel} · Langganan Penuh (+30 Hari)`,
      merchantName: 'mdigi.my.id Subscription',
      staticQris: platform.owner_qris_static,
      baseAmount: taxInfo.total,
      uniqueCode,
      amount: exactTotal,
      taxBreakdown: taxInfo,
      waPhone: platform.owner_wa,
      waName: platform.owner_name,
      waMessage: [
        `Halo *${platform.owner_name}*, saya ingin konfirmasi perpanjangan langganan:`,
        '',
        `• Tenant: *${tenant.name}* (${tenant.subdomain}.mdigi.my.id)`,
        `• Aplikasi: ${appLabel} (Langganan Penuh)`,
        `• Subtotal (+30 Hari): ${formatRp(taxInfo.subtotal)}`,
        taxInfo.enabled ? `• PPN (${taxInfo.rate}%): ${formatRp(taxInfo.taxAmount)}` : '',
        `• Kode Unik Pembayaran: *+${uniqueCode}*`,
        `• Total Transfer/QRIS Exact: *${formatRp(exactTotal)}*`,
        '',
        'Mohon segera diperpanjang masa aktifnya. Terima kasih!',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  function renderPaywallLock(root, tenant, status) {
    PWA.syncManifestForTenant(tenant);
    updateViewSeoMeta({ view: 'tenant-paywall', tenant });
    const platform = API.getPlatformConfig();
    const renewalNominal = Number(tenant.price_monthly) > 0 ? Number(tenant.price_monthly) : getAppPrice(tenant.app_type, platform);
    const taxInfo = calculateTax(renewalNominal, platform);
    const uniqueCode = computeRenewalUniqueCode(tenant);
    const exactTotal = taxInfo.total + uniqueCode;
    const appLabel = (BUKAS_CONFIG.appMeta[tenant.app_type] || {}).label || tenant.app_type;
    const qrisRes = QRISUtil.generateDynamicQRIS(platform.owner_qris_static, exactTotal);

    root.innerHTML = `
      <div class="flex-1 bg-slate-100 flex items-center justify-center p-4 sm:p-8">
        <div class="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
          <div class="bg-slate-900 text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                <i data-lucide="lock" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="text-xs font-semibold uppercase tracking-wider text-rose-400">
                  ${status.code === 'suspended' ? 'Akun Dikunci Sementara (Suspend)' : 'Masa Langganan Telah Berakhir'}
                </div>
                <h1 class="font-display font-bold text-lg text-white mt-0.5">${escapeHtml(tenant.name)}</h1>
              </div>
            </div>
            <div class="flex items-center gap-3">
              <div class="text-right">
                <div class="font-mono text-xs text-slate-300">${escapeHtml(tenant.subdomain)}.mdigi.my.id</div>
                <div class="text-xs text-slate-400 mt-0.5">${escapeHtml(appLabel)} · Langganan Penuh</div>
              </div>
              ${ThemeManager.renderToggleButton({ compact: true, onDark: true })}
            </div>
          </div>

          <div class="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div class="md:col-span-6 space-y-4">
              <div class="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-800 leading-relaxed">
                ${
                  status.code === 'suspended'
                    ? 'Akses aplikasi sedang dikunci oleh Super Admin mdigi.my.id. Seluruh data keuangan, siswa, order, dan stok Anda tetap tersimpan aman.'
                    : `Masa aktif langganan berakhir pada <strong>${formatDateID(tenant.expired_date)}</strong> (${Math.abs(status.days)} hari lalu). Seluruh data Anda aman dan akan langsung terbuka kembali setelah perpanjangan dikonfirmasi.`
                }
              </div>

              <div class="space-y-1.5 text-sm">
                <div class="flex justify-between py-1.5 border-b border-slate-100">
                  <span class="text-slate-500">Biaya Perpanjangan (+30 Hr)</span>
                  <span class="font-mono font-semibold text-slate-800 tabular-nums">${formatRp(taxInfo.subtotal)}</span>
                </div>
                ${
                  taxInfo.enabled
                    ? `
                <div class="flex justify-between py-1.5 border-b border-slate-100">
                  <span class="text-slate-500">PPN (${escapeHtml(String(taxInfo.rate))}%)</span>
                  <span class="font-mono font-semibold text-slate-800 tabular-nums">${formatRp(taxInfo.taxAmount)}</span>
                </div>`
                    : ''
                }
                <div class="flex justify-between py-1.5 border-b border-slate-100">
                  <span class="text-amber-800 font-medium">Kode Unik Identifikasi</span>
                  <span class="font-mono font-bold text-orange-600 tabular-nums">+${formatRp(uniqueCode)}</span>
                </div>
                <div class="flex justify-between py-2 border-b border-slate-200">
                  <span class="font-bold text-slate-900">Total Bayar Exact</span>
                  <span class="font-mono font-extrabold text-emerald-700 tabular-nums">${formatRp(exactTotal)}</span>
                </div>
                <div class="py-2 border-b border-slate-100">
                  <div class="text-xs text-slate-500">Transfer Bank Owner mdigi.my.id</div>
                  <div class="font-mono text-xs font-semibold text-slate-900 mt-1">${escapeHtml(platform.owner_bank)}</div>
                </div>
              </div>

              <div class="space-y-2.5 pt-1">
                <button type="button" id="paywall-wa-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                  <i data-lucide="message-circle" class="w-4 h-4 shrink-0"></i>
                  <span>Konfirmasi via WhatsApp</span>
                </button>
                <button type="button" id="paywall-goto-sa-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors">
                  <i data-lucide="shield" class="w-3.5 h-3.5 text-cyan-600 shrink-0"></i>
                  <span>Simulasi Perpanjang (+30 Hr)</span>
                </button>
              </div>
            </div>

            <div class="md:col-span-6 flex flex-col items-center text-center bg-slate-50 border border-slate-200 rounded-xl p-5">
              <div class="text-xs font-bold uppercase tracking-wider text-slate-500">QRIS Dinamis Perpanjangan</div>
              <div class="font-mono text-xl font-extrabold text-slate-900 tabular-nums mt-1">${formatRp(exactTotal)}</div>
              <div class="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-100 border border-amber-200 text-[11px] font-bold text-amber-900">
                <span>Kode Unik:</span>
                <span class="font-mono text-orange-700">+${escapeHtml(String(uniqueCode))}</span>
              </div>
              ${taxInfo.enabled ? `<div class="text-[11px] font-semibold text-emerald-700 mt-0.5">Termasuk PPN ${escapeHtml(String(taxInfo.rate))}% (${formatRp(taxInfo.taxAmount)})</div>` : ''}
              <div id="paywall-qris-box" class="mt-3 p-3 bg-white rounded-xl border border-slate-200 inline-block"></div>
              ${
                !qrisRes.error
                  ? `<div class="mt-3 text-[11px] text-slate-500 leading-snug">
                      Scan via BCA, Mandiri, BRI, GoPay, OVO, DANA, atau ShopeePay.<br />
                      Pastikan nominal sesuai 3 digit terakhir (<span class="font-mono font-bold text-orange-700">+${escapeHtml(String(uniqueCode))}</span>).<br />
                      Checksum CRC16: <span class="font-mono font-bold text-emerald-700">${escapeHtml(qrisRes.checksum)}</span>
                    </div>`
                  : `<div class="mt-3 text-xs text-rose-600">${escapeHtml(qrisRes.error)}</div>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    refreshIcons();

    if (!qrisRes.error) {
      QRISUtil.renderToElement(document.getElementById('paywall-qris-box'), qrisRes.payload, 196);
    }

    const waBtn = document.getElementById('paywall-wa-btn');
    if (waBtn) {
      waBtn.addEventListener('click', () => {
        UI.openWaModal({
          phone: platform.owner_wa,
          recipientName: platform.owner_name,
          title: 'Konfirmasi Perpanjangan Akun Terkunci',
          message: [
            `Halo *${platform.owner_name}*, akun kami sedang terkunci / expired dan ingin perpanjang langganan:`,
            '',
            `• Tenant: *${tenant.name}* (${tenant.subdomain}.mdigi.my.id)`,
            `• Aplikasi: ${appLabel} (Langganan Penuh)`,
            `• Subtotal (+30 Hari): ${formatRp(taxInfo.subtotal)}`,
            taxInfo.enabled ? `• PPN (${taxInfo.rate}%): ${formatRp(taxInfo.taxAmount)}` : '',
            `• Kode Unik Pembayaran: *+${uniqueCode}*`,
            `• Total Pembayaran Exact: *${formatRp(exactTotal)}*`,
            '',
            'Saya sudah melakukan transfer / scan QRIS Dinamis. Mohon dibantu buka akses aplikasi. Terima kasih!',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      });
    }

    const saBtn = document.getElementById('paywall-goto-sa-btn');
    if (saBtn) {
      saBtn.addEventListener('click', () => {
        STATE.mode = 'superadmin';
        renderAll();
      });
    }
  }

  function getTenantNavMeta(tenant) {
    const app = tenant.app_type;
    const d = tenant.data || {};
    const today = todayISO();
    const counts = {};
    let primaryTab = null;
    let primaryLabel = '+ Transaksi Baru';
    let primaryIcon = 'plus';

    if (app === 'sekolah') {
      primaryTab = 'spp';
      primaryLabel = 'Loket SPP';
      primaryIcon = 'receipt';
      counts.spp = (d.bills || []).filter((b) => b.status !== 'lunas').length;
    } else if (app === 'percetakan') {
      primaryTab = 'kalkulator';
      primaryLabel = 'Order Cetak';
      primaryIcon = 'plus';
      counts.tracking = (d.orders || []).filter((o) => o.status !== 'Selesai').length;
    } else if (app === 'toko') {
      primaryTab = 'pos';
      primaryLabel = 'Kasir POS';
      primaryIcon = 'shopping-cart';
      counts.produk = (d.products || []).filter((p) => Number(p.stock || 0) < 5).length;
    } else if (app === 'laundry') {
      primaryTab = 'kasir';
      primaryLabel = 'Terima Cucian';
      primaryIcon = 'plus';
      counts.tracking = (d.orders || []).filter((o) => o.status !== 'Selesai / Diambil').length;
    } else if (app === 'apotek') {
      primaryTab = 'kasir';
      primaryLabel = 'Kasir & Resep';
      primaryIcon = 'shopping-bag';
      const lowOrEd = (d.medicines || []).filter((m) => {
        if (Number(m.stock || 0) <= 10) return true;
        if (m.exp_date) {
          const diff = Math.ceil((new Date(m.exp_date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
          if (diff <= 90) return true;
        }
        return false;
      }).length;
      counts.obat = lowOrEd;
    } else if (app === 'klinik') {
      primaryTab = 'antrean';
      primaryLabel = 'Antrean Baru';
      primaryIcon = 'user-plus';
      counts.antrean = (d.visits || []).filter((v) => v.status === 'Menunggu' || v.status === 'Diperiksa').length;
    } else if (app === 'bengkel') {
      primaryTab = 'wo';
      primaryLabel = 'Work Order';
      primaryIcon = 'wrench';
      counts.tracking = (d.orders || []).filter((o) => o.status !== 'Selesai / Diambil').length;
      counts.stok = (d.parts || []).filter((p) => Number(p.stock || 0) <= 5).length;
    } else if (app === 'bimbel') {
      primaryTab = 'absensi';
      primaryLabel = 'Catat Absensi';
      primaryIcon = 'clipboard-check';
      counts.siswa = (d.students || []).filter((s) => Number(s.remaining_sessions || 0) <= 2).length;
    } else if (app === 'pesantren') {
      primaryTab = 'syahriah';
      primaryLabel = 'Loket Syahriah';
      primaryIcon = 'receipt';
      counts.syahriah = (d.bills || []).filter((b) => b.status !== 'lunas').length;
      counts.izin = (d.permissions || []).filter((p) => p.status === 'Di Luar Pondok').length;
    } else if (app === 'paud') {
      primaryTab = 'penghubung';
      primaryLabel = 'Buku Penghubung';
      primaryIcon = 'heart-handshake';
      counts.tagihan = (d.bills || []).filter((b) => b.status !== 'lunas').length;
    } else if (app === 'cucimobil') {
      primaryTab = 'kasir';
      primaryLabel = 'Cuci Masuk';
      primaryIcon = 'car';
      counts.antrean = (d.orders || []).filter((o) => !o.voided && o.stage !== 'Selesai').length;
    } else if (app === 'barbershop') {
      primaryTab = 'kasir';
      primaryLabel = 'Kasir Barber';
      primaryIcon = 'scissors';
      counts.antrean = (d.bookings || []).filter((b) => b.status !== 'Selesai' && b.status !== 'Batal').length;
    } else if (app === 'servishp') {
      primaryTab = 'terima';
      primaryLabel = 'Terima Servis';
      primaryIcon = 'smartphone';
      counts.progres = (d.tickets || []).filter((tk) => !tk.voided && tk.stage !== 'Selesai').length;
      counts.sparepart = (d.parts || []).filter((p) => Number(p.stock || 0) <= 3).length;
    } else if (app === 'rental') {
      primaryTab = 'sewa';
      primaryLabel = 'Sewa Baru';
      primaryIcon = 'key-round';
      counts.transaksi = (d.rentals || []).filter((r) => r.status === 'Disewa' || r.status === 'Booking').length;
    } else if (app === 'tokoonline') {
      primaryTab = 'etalase';
      primaryLabel = 'Etalase Toko';
      primaryIcon = 'shopping-bag';
      counts.pesanan = (d.orders || []).filter((o) => o.status === 'Menunggu Bayar' || o.status === 'Diproses').length;
      counts.produk = (d.products || []).filter((p) => Number(p.stock || 0) <= 5).length;
    } else if (app === 'undangan') {
      primaryTab = 'kartu';
      primaryLabel = 'Kartu Gambar';
      primaryIcon = 'image-down';
      counts.tamu = (d.guests || []).filter((g) => g.rsvp === 'Belum Konfirmasi').length;
      counts.checkin = (d.guests || []).filter((g) => g.rsvp === 'Hadir' && !g.checked_in).length;
    } else if (app === 'hris') {
      primaryTab = 'absensi';
      primaryLabel = 'Absensi GPS';
      primaryIcon = 'map-pin';
      counts.cuti = (d.hris_leaves || []).filter((l) => l.status === 'Menunggu').length;
      counts.payroll = (d.hris_payrolls || []).filter((p) => p.status !== 'Dibayar').length;
    } else if (app === 'eoffice') {
      primaryTab = 'keluar';
      primaryLabel = 'Buat Surat';
      primaryIcon = 'send';
      counts.disposisi = (d.eoffice_dispositions || []).filter((dp) => dp.status !== 'Selesai').length;
      counts.keluar = (d.eoffice_outgoing || []).filter((o) => o.status === 'Menunggu TTE').length;
    } else if (app === 'caferesto') {
      primaryTab = 'pos';
      primaryLabel = 'Kasir F&B';
      primaryIcon = 'coffee';
      counts.kds = (d.cafe_orders || []).filter((o) => o.kitchen_status === 'Menunggu' || o.kitchen_status === 'Dimasak').length;
      counts.meja = (d.cafe_tables || []).filter((tb) => tb.status === 'Terisi').length;
    } else if (app === 'kost') {
      primaryTab = 'tagihan';
      primaryLabel = 'Tagihan Sewa';
      primaryIcon = 'receipt';
      counts.tagihan = (d.kost_invoices || []).filter((i) => i.status !== 'Lunas').length;
      counts.komplain = (d.kost_complaints || []).filter((c) => c.status !== 'Selesai').length;
    } else if (app === 'rtrwnet') {
      primaryTab = 'tagihan';
      primaryLabel = 'Tagihan WiFi';
      primaryIcon = 'receipt';
      counts.tagihan = (d.wifi_invoices || []).filter((i) => i.status !== 'Lunas').length;
      counts.gangguan = (d.wifi_tickets || []).filter((tk) => tk.status !== 'Selesai').length;
    } else if (app === 'olahraga') {
      primaryTab = 'jadwal';
      primaryLabel = 'Jadwal Lapangan';
      primaryIcon = 'calendar-clock';
      counts.booking = (d.sport_bookings || []).filter((b) => b.status === 'Menunggu DP' || b.status === 'DP Masuk').length;
      counts.member = (d.sport_members || []).filter((m) => m.status === 'Aktif' && Math.max(0, Number(m.quota_hours || 0) - Number(m.used_hours || 0)) <= 2).length;
    } else if (app === 'koperasi') {
      primaryTab = 'angsuran';
      primaryLabel = 'Tagihan Angsuran';
      primaryIcon = 'calendar-check-2';
      counts.angsuran = (d.ksp_installments || []).filter((i) => i.status !== 'Lunas').length;
      counts.pinjaman = (d.ksp_loans || []).filter((l) => l.status === 'Menunggu').length;
    } else if (app === 'gym') {
      primaryTab = 'checkin';
      primaryLabel = 'Check-In Member';
      primaryIcon = 'qr-code';
      const todayStr = todayISO();
      const remindDays = Number((d.gym_config && d.gym_config.remind_before_days) || 7);
      counts.member = (d.gym_members || []).filter((m) => {
        if (m.status === 'Freeze') return false;
        if (m.status === 'Expired') return true;
        if (!m.expires_at) return false;
        const diff = Math.round((new Date(m.expires_at + 'T00:00:00') - new Date(todayStr + 'T00:00:00')) / 86400000);
        return diff <= remindDays;
      }).length;
      counts.kelas = (d.gym_classes || []).filter((c) => c.status === 'Terjadwal' && c.schedule_date === todayStr).length;
    } else if (app === 'warga') {
      primaryTab = 'iuran';
      primaryLabel = 'Iuran Warga';
      primaryIcon = 'receipt';
      counts.iuran = (d.warga_dues || []).filter((b) => b.status !== 'Lunas').length;
      counts.surat = (d.warga_letters || []).filter((l) => l.status === 'Menunggu').length;
    } else if (app === 'petshop') {
      primaryTab = 'kasir';
      primaryLabel = 'Kasir POS';
      primaryIcon = 'shopping-bag';
      counts.grooming = (d.pet_groomings || []).filter((g) => g.stage !== 'Selesai').length;
      counts.hotel = (d.pet_hotel_stays || []).filter((s) => s.status === 'Menginap').length;
    } else if (app === 'umroh') {
      primaryTab = 'jamaah';
      primaryLabel = 'Data Jamaah';
      primaryIcon = 'users';
      counts.jamaah = (d.umroh_pilgrims || []).filter((p) => p.doc_visa !== 'Terbit').length;
      counts.pembayaran = (d.umroh_pilgrims || []).filter((p) => Number(p.paid_amount || 0) < Number(p.package_price || 0)).length;
    } else if (app === 'gereja') {
      primaryTab = 'jemaat';
      primaryLabel = 'Data Jemaat';
      primaryIcon = 'users';
      counts.pastoral = (d.gereja_pastoral || []).filter((p) => p.status !== 'Selesai').length;
      counts.ibadah = (d.gereja_services || []).filter((s) => s.status !== 'Selesai').length;
    }
    return { counts, primaryTab, primaryLabel, primaryIcon };
  }

  function renderTenantWorkspace(root) {
    const tenant = API.getTenant(STATE.tenantId) || API.getTenants()[0];
    if (!tenant) {
      root.innerHTML = '<div class="p-8 text-center text-slate-500">Tenant tidak ditemukan.</div>';
      return;
    }

    STATE.tenantId = tenant.id;
    ensureValidRoleAndTab(tenant);

    const standaloneCfg = getStandaloneConfig();
    const isWhiteLabelStandalone = Boolean(standaloneCfg);
    const displayHostLabel = isWhiteLabelStandalone
      ? getStandaloneDisplayHost(standaloneCfg)
      : `${tenant.subdomain}.mdigi.my.id`;

    const status = getTenantStatus(tenant);
    if (!isWhiteLabelStandalone && status.locked) {
      renderPaywallLock(root, tenant, status);
      return;
    }

    const mod = getAppModule(tenant.app_type);
    const meta = BUKAS_CONFIG.appMeta[tenant.app_type] || BUKAS_CONFIG.appMeta.sekolah;
    if (!mod) {
      root.innerHTML = UI.renderBrandLoader(
        `Memuat ${meta.label}...`,
        `Menyiapkan ruang kerja ${tenant.name}`
      );
      const targetTenantId = tenant.id;
      const appFile = getAppScriptFile(tenant.app_type);
      ensureScriptsLoaded([appFile, 'app-enterprise.js']).then(() => {
        if (STATE.mode === 'tenant' && STATE.tenantId === targetTenantId && getAppModule(tenant.app_type)) {
          renderTenantWorkspace(root);
          refreshIcons();
        } else if (STATE.mode === 'tenant' && STATE.tenantId === targetTenantId) {
          root.innerHTML = `
            <div class="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center gap-3">
              <div class="text-sm font-bold text-slate-900">Modul ${escapeHtml(meta.label)} gagal dimuat.</div>
              <button type="button" onclick="window.location.reload()" class="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Muat Ulang</button>
            </div>
          `;
        }
      });
      return;
    }
    PWA.syncManifestForTenant(tenant);
    PWA.cacheFinancialReportSnapshot(tenant);
    const navItems = mod && typeof mod.getNavItems === 'function' ? mod.getNavItems(STATE.role, tenant) : [];
    const proNavItems = window.AppPowerTools && typeof window.AppPowerTools.getProNavItems === 'function' ? window.AppPowerTools.getProNavItems(tenant) : [];
    const allNavItems = [...navItems, ...proNavItems];
    const domainProfile =
      window.EnterpriseSuite && typeof window.EnterpriseSuite.getDomainProfile === 'function'
        ? window.EnterpriseSuite.getDomainProfile(tenant.app_type)
        : { showQuickScan: true, powerHubLabel: 'Alat & Ekspor' };
    const isActiveProTab = Boolean(window.AppPowerTools && typeof window.AppPowerTools.isProTab === 'function' && window.AppPowerTools.isProTab(STATE.activeTab));
    const activeRoleObj = meta.roles.find((r) => r.id === STATE.role) || meta.roles[0];
    const activeNavItem =
      allNavItems.find((n) => n.id === STATE.activeTab) ||
      (isActiveProTab && proNavItems[0]) ||
      navItems[0] ||
      { id: 'dashboard', label: 'Beranda' };
    if (isWhiteLabelStandalone) {
      document.title = `${activeNavItem.label} — ${standaloneCfg.brand_name || tenant.name}`;
    } else {
      updateViewSeoMeta({
        view: 'tenant',
        tenant,
        tabId: activeNavItem.id,
        tabLabel: activeNavItem.label,
      });
    }
    const isReadOnlyRole =
      !API.hasPermission(tenant.app_type, STATE.role, 'can_edit', tenant) &&
      !((tenant.app_type === 'sekolah' || tenant.app_type === 'pesantren') && STATE.role === 'wali');

    const navMeta = getTenantNavMeta(tenant);
    const canQuickPrimary = !isReadOnlyRole && navMeta.primaryTab && navItems.some((n) => n.id === navMeta.primaryTab);

    const safeWorkspaceLogo = sanitizeLogoUrl(
      (isWhiteLabelStandalone && standaloneCfg.logo_url) || (tenant.settings && tenant.settings.logo)
    );
    const wlAccent =
      isWhiteLabelStandalone && /^#[0-9a-fA-F]{6}$/.test(String(standaloneCfg.theme_color || ''))
        ? standaloneCfg.theme_color
        : '';
    const logoBlock = safeWorkspaceLogo
      ? `<img src="${escapeHtml(safeWorkspaceLogo)}" alt="${escapeHtml(tenant.name)}" class="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shrink-0" />`
      : `<div class="w-9 h-9 rounded-xl bg-orange-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0"${
          wlAccent ? ` style="background:${wlAccent};"` : ''
        }>${escapeHtml(tenant.name.slice(0, 2).toUpperCase())}</div>`;

    const wlPayload = (STANDALONE_RUNTIME_CACHE.result && STANDALONE_RUNTIME_CACHE.result.payload) || {};
    const latestVerStr = API.getLatestVersion ? API.getLatestVersion() : (BUKAS_CONFIG.appVersion || 'v2.8.0');
    const hasUnreadUpdate = Boolean(
      !isWhiteLabelStandalone &&
      window.AppPowerTools &&
      typeof window.AppPowerTools.hasUnreadRelease === 'function' &&
      window.AppPowerTools.hasUnreadRelease()
    );

    const isDemoWorkspace = !isWhiteLabelStandalone && isDemoTenantSession(tenant);

    const sidebarFooterHtml = `
      <div class="space-y-2">
        ${
          isDemoWorkspace
            ? `<button type="button" data-demo-back-home class="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors">
                <i data-lucide="arrow-left" class="w-3.5 h-3.5 shrink-0"></i>
                <span>Kembali ke mdigi.my.id</span>
              </button>`
            : ''
        }
        ${
          PWA.isInstalled()
            ? ''
            : `<button type="button" data-pwa-install class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-orange-200 bg-orange-50/70 hover:bg-orange-100/70 text-left transition-colors">
                <span class="flex items-center gap-2 min-w-0">
                  <i data-lucide="smartphone" class="w-3.5 h-3.5 text-orange-600 shrink-0"></i>
                  <span class="text-xs font-bold text-orange-900 truncate">Pasang App (PWA)</span>
                </span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-orange-700 shrink-0"></i>
              </button>`
        }
        ${
          isWhiteLabelStandalone
            ? `<div class="rounded-xl border border-emerald-200/90 bg-emerald-50/70 px-3 py-2.5 space-y-1">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-semibold text-emerald-900">Lisensi Standalone</span>
                  <span class="font-mono font-bold text-emerald-700">${wlPayload.tier === 'annual' ? 'Tahunan' : 'Lifetime'}</span>
                </div>
                <div class="flex items-center justify-between gap-2 pt-0.5">
                  <button type="button" data-open-wl-license class="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 inline-flex items-center gap-1">
                    Detail Lisensi <i data-lucide="key-round" class="w-3 h-3"></i>
                  </button>
                  <button type="button" data-open-changelog class="font-mono text-[11px] font-semibold text-slate-600 hover:text-slate-900">${escapeHtml(latestVerStr)}</button>
                </div>
              </div>`
            : isDemoWorkspace
              ? `<div class="rounded-xl border border-slate-200/90 bg-slate-50/70 px-3 py-2.5 space-y-1">
                  <div class="flex items-center justify-between text-xs">
                    <span class="font-semibold text-slate-700">Mode Demo Interaktif</span>
                    <button type="button" data-open-changelog class="font-mono text-[11px] font-bold text-slate-600 hover:text-orange-600">${escapeHtml(latestVerStr)}${hasUnreadUpdate ? ' •' : ''}</button>
                  </div>
                  <div class="text-[11px] text-slate-500 leading-snug">Coba seluruh menu tanpa login.</div>
                </div>`
            : status.code === 'warning'
              ? `<div class="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 space-y-2">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="font-bold text-amber-800">Masa Tenggang</span>
                    <span class="font-mono font-bold text-amber-800 tabular-nums">Sisa ${status.days} hr</span>
                  </div>
                  <button type="button" data-open-renew class="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors">
                    <i data-lucide="zap" class="w-3.5 h-3.5"></i> Perpanjang
                  </button>
                </div>`
              : `<div class="rounded-xl border border-slate-200/90 bg-slate-50/70 px-3 py-2.5 space-y-1">
                  <div class="flex items-center justify-between text-xs">
                    <span class="font-semibold text-slate-700">Aktif · Sisa ${status.days} hr</span>
                    <button type="button" data-open-changelog class="font-mono text-[11px] font-bold text-slate-600 hover:text-orange-600">${escapeHtml(latestVerStr)}${hasUnreadUpdate ? ' •' : ''}</button>
                  </div>
                  <div class="flex items-center justify-between gap-2 text-[11px]">
                    <span class="text-slate-500 truncate">s.d. ${formatDateID(tenant.expired_date)}</span>
                    <button type="button" data-open-renew class="font-semibold text-orange-700 hover:text-orange-800 shrink-0 inline-flex items-center gap-0.5">
                      Perpanjang <i data-lucide="arrow-up-right" class="w-3 h-3"></i>
                    </button>
                  </div>
                </div>`
        }
      </div>
    `;

    const renderNavButton = (item) => {
      const isActive = item.id === STATE.activeTab || (item.id === 'pro_hub' && isActiveProTab);
      const cnt = navMeta.counts[item.id] || 0;
      return `
            <button type="button" data-tenant-tab="${item.id}" class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors text-left ${
              isActive
                ? 'bg-orange-50 text-orange-800 font-semibold'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
            }">
              <span class="flex items-center gap-2.5 min-w-0">
                <i data-lucide="${item.icon}" class="w-4 h-4 shrink-0 ${isActive ? 'text-orange-600' : 'text-slate-400'}"></i>
                <span class="truncate">${escapeHtml(item.label)}</span>
              </span>
              ${
                cnt > 0
                  ? `<span class="font-mono text-[11px] font-bold tabular-nums shrink-0 ${isActive ? 'text-orange-700' : 'text-amber-600'}">${cnt}</span>`
                  : ''
              }
            </button>
          `;
    };

    const adminTabIds = new Set(['bku', 'aruskas', 'keuangan', 'kas', 'laporan', 'portal', 'pengaturan', 'settings', 'toko_pub', 'katalog_pub', 'publik']);
    const renderNavList = () => {
      if (navItems.length < 6) {
        return (
          `<div class="space-y-0.5">${navItems.map(renderNavButton).join('')}</div>` +
          (proNavItems.length > 0
            ? `<div class="pt-2.5 mt-2.5 border-t border-slate-100 space-y-0.5">${proNavItems.map(renderNavButton).join('')}</div>`
            : '')
        );
      }
      const primaryItems = navItems.filter((n) => !adminTabIds.has(n.id));
      const secondaryItems = [...navItems.filter((n) => adminTabIds.has(n.id)), ...proNavItems];
      return `
        <div>
          <div class="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Menu Utama</div>
          <div class="space-y-0.5">${primaryItems.map(renderNavButton).join('')}</div>
        </div>
        ${
          secondaryItems.length > 0
            ? `<div class="pt-3 mt-3 border-t border-slate-100">
                <div class="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Keuangan &amp; Pengaturan</div>
                <div class="space-y-0.5">${secondaryItems.map(renderNavButton).join('')}</div>
              </div>`
            : ''
        }
      `;
    };

    // Mobile bottom bar items (up to 4 primary tabs + "Lainnya" drawer button)
    const hasMoreMobileItems = allNavItems.length > 5;
    const mobileBarItems = navItems.slice(0, hasMoreMobileItems ? 4 : 5);
    const shortNavLabel = (label) => {
      const cleaned = String(label || '').split(/[\s&/]+/)[0];
      return cleaned.length > 10 ? cleaned.slice(0, 9) + '.' : cleaned;
    };

    root.innerHTML = `
      <div class="flex-1 flex bg-[#F5F6F8] min-h-screen">
        <!-- DESKTOP SIDEBAR (Sticky Full-Height) -->
        <aside class="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen w-64 bg-white border-r border-slate-200/90 shrink-0 no-print">
          <div class="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
            ${logoBlock}
            <div class="min-w-0">
              <div class="font-display font-bold text-sm text-slate-900 truncate">${escapeHtml(tenant.name)}</div>
              <div class="text-[11px] text-slate-500 truncate">${escapeHtml(meta.label)}</div>
            </div>
          </div>

          ${
            canQuickPrimary
              ? `
            <div class="px-3 pt-3 pb-1">
              <button type="button" data-tenant-tab="${navMeta.primaryTab}" class="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 transition-colors shadow-sm whitespace-nowrap">
                <i data-lucide="${navMeta.primaryIcon}" class="w-3.5 h-3.5"></i>
                ${escapeHtml(navMeta.primaryLabel)}
              </button>
            </div>
          `
              : ''
          }

          <nav class="flex-1 px-3 py-2.5 overflow-y-auto">
            ${renderNavList()}
          </nav>

          <div class="p-3 border-t border-slate-100">
            ${sidebarFooterHtml}
          </div>
        </aside>

        <!-- MOBILE SIDEBAR DRAWER -->
        ${
          STATE.mobileNavOpen
            ? `
          <div class="fixed inset-0 z-50 lg:hidden flex no-print">
            <div class="fixed inset-0 bg-slate-900/50" id="mobile-drawer-backdrop"></div>
            <div class="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
              <div class="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  ${logoBlock}
                  <div class="min-w-0">
                    <div class="font-display font-bold text-sm text-slate-900 truncate">${escapeHtml(tenant.name)}</div>
                    <div class="font-mono text-[11px] text-slate-500 truncate">${escapeHtml(displayHostLabel)}</div>
                  </div>
                </div>
                <button type="button" id="mobile-drawer-close" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100 shrink-0" aria-label="Tutup menu">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
              <nav class="flex-1 px-3 py-3 overflow-y-auto">
                ${renderNavList()}
              </nav>
              <div class="p-3 border-t border-slate-100">
                ${sidebarFooterHtml}
              </div>
            </div>
          </div>
        `
            : ''
        }

        <!-- MAIN WORKSPACE COLUMN -->
        <div class="flex-1 min-w-0 flex flex-col">
          <!-- Sticky Contextual Header (Compact, Uncluttered) -->
          <header class="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200/90 px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3 no-print">
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
              <button type="button" id="mobile-nav-open-btn" class="lg:hidden p-2 -ml-1 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0" aria-label="Buka navigasi">
                <i data-lucide="menu" class="w-4 h-4"></i>
              </button>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
                  <span class="font-display font-bold text-slate-900 truncate hidden sm:inline">${escapeHtml(tenant.name)}</span>
                  <span class="text-slate-300 shrink-0 hidden sm:inline">/</span>
                  <span class="font-display sm:font-sans font-bold sm:font-semibold text-orange-700 truncate">${escapeHtml(activeNavItem.label)}</span>
                </div>
                <div class="text-[11px] text-slate-500 truncate">
                  ${
                    SESSION.tenantUsers[tenant.id] && !SESSION.tenantUsers[tenant.id].isDemo
                      ? `${escapeHtml(SESSION.tenantUsers[tenant.id].name)} · `
                      : ''
                  }${escapeHtml(activeRoleObj.label)}
                </div>
              </div>
            </div>

            <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
              ${
                canQuickPrimary && STATE.activeTab !== navMeta.primaryTab
                  ? `<button type="button" data-tenant-tab="${navMeta.primaryTab}" class="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0">
                      <i data-lucide="${navMeta.primaryIcon}" class="w-3.5 h-3.5"></i>
                      ${escapeHtml(navMeta.primaryLabel)}
                    </button>`
                  : ''
              }
              ${
                isTenantPublicPageEnabled(tenant)
                  ? `<button type="button" id="tenant-open-public-btn" class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-orange-50 hover:text-orange-700 hover:border-orange-200 transition-colors whitespace-nowrap shrink-0" title="Pratinjau halaman publik ${escapeHtml(displayHostLabel)}">
                      <i data-lucide="globe" class="w-3.5 h-3.5 text-orange-600"></i>
                      <span class="hidden md:inline">Halaman Publik</span>
                    </button>`
                  : ''
              }
              ${
                window.AppPowerTools && domainProfile.showQuickScan !== false
                  ? `<button type="button" id="tenant-quick-scan-btn" class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0" title="Scan Barcode &amp; QR via Kamera HP atau Scanner USB">
                      <i data-lucide="scan-line" class="w-3.5 h-3.5 text-orange-600"></i>
                      <span class="hidden md:inline">Scan</span>
                    </button>`
                  : ''
              }
              ${window.AppNotifications ? window.AppNotifications.renderBellButton(tenant) : ''}
              ${ThemeManager.renderToggleButton()}
              ${
                isDemoWorkspace
                  ? `<button type="button" id="tenant-back-home-btn" class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0" title="Kembali ke mdigi.my.id">
                      <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
                      <span class="sm:hidden">mdigi</span>
                      <span class="hidden sm:inline">Kembali ke mdigi.my.id</span>
                    </button>`
                  : `<button type="button" id="tenant-logout-btn" class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50 hover:text-rose-700 transition-colors whitespace-nowrap shrink-0" title="Keluar akun">
                      <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
                      <span class="hidden sm:inline">Keluar</span>
                    </button>`
              }
            </div>
          </header>

          ${isWhiteLabelStandalone && standaloneCfg.white_label !== false ? '' : renderAnnouncementStrip(API.getPlatformConfig())}

          <!-- Banner Peringatan Masa Tenggang -->
          ${
            !isWhiteLabelStandalone && status.code === 'warning'
              ? `
            <div class="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 no-print">
              <div class="flex items-center gap-2 text-xs text-amber-900">
                <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-600 shrink-0"></i>
                <span>
                  <strong>Masa aktif tersisa ${status.days} hari</strong> (berakhir ${formatDateID(tenant.expired_date)}). Perpanjang agar akses tidak terkunci.
                </span>
              </div>
              <button type="button" data-open-renew class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors whitespace-nowrap shrink-0">
                Perpanjang via QRIS / WA
              </button>
            </div>
          `
              : ''
          }

          <!-- Banner Khusus Mode Read-Only -->
          ${
            isReadOnlyRole
              ? `
            <div class="bg-cyan-50 border-b border-cyan-200 px-4 sm:px-6 py-2 flex items-center gap-2 text-xs text-cyan-900 no-print">
              <i data-lucide="eye" class="w-3.5 h-3.5 text-cyan-700 shrink-0"></i>
              <span><strong>Mode Pantau (${escapeHtml(activeRoleObj.label)}):</strong> Anda dapat melihat seluruh data, grafik, dan cetak laporan PDF.</span>
            </div>
          `
              : ''
          }

          <!-- Active Module Content Container -->
          <main id="tenant-module-content" class="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1400px] w-full mx-auto"></main>
        </div>

        <!-- MOBILE BOTTOM TAB BAR (Familiar Indonesian Online Shop App UX) -->
        <nav class="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white/95 backdrop-blur border-t border-slate-200 px-1 flex items-center justify-around no-print" aria-label="Navigasi Utama">
          ${mobileBarItems
            .map((item) => {
              const isActive = item.id === STATE.activeTab;
              return `
                <button type="button" data-tenant-tab="${item.id}" class="flex-1 flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg transition-colors min-w-0 ${
                  isActive ? 'text-orange-600' : 'text-slate-500'
                }">
                  <i data-lucide="${item.icon}" class="w-5 h-5 shrink-0"></i>
                  <span class="text-[10px] font-semibold truncate max-w-[64px]">${escapeHtml(shortNavLabel(item.label))}</span>
                </button>
              `;
            })
            .join('')}
          ${
            hasMoreMobileItems
              ? `
            <button type="button" id="mobile-bottom-more-btn" class="flex-1 flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg text-slate-500 min-w-0">
              <i data-lucide="grid-2x2" class="w-5 h-5 shrink-0"></i>
              <span class="text-[10px] font-semibold">Lainnya</span>
            </button>`
              : ''
          }
        </nav>
      </div>
    `;

    // Bind navigation & renewal triggers
    root.querySelectorAll('[data-tenant-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.activeTab = btn.getAttribute('data-tenant-tab');
        STATE.mobileNavOpen = false;
        renderTenantWorkspace(root);
      });
    });

    root.querySelectorAll('[data-open-renew]').forEach((btn) => {
      btn.addEventListener('click', () => openTenantRenewalModal(tenant));
    });

    root.querySelectorAll('[data-open-wl-license]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (standaloneCfg) openStandaloneLicenseInfoModal(standaloneCfg);
      });
    });

    root.querySelectorAll('[data-open-changelog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.mobileNavOpen = false;
        if (window.AppPowerTools && typeof window.AppPowerTools.openChangelogModal === 'function') {
          window.AppPowerTools.openChangelogModal({
            isStandalone: isWhiteLabelStandalone,
            tenant,
            onAfterOpen: () => {
              // Refresh sidebar unread label quietly once read
              root.querySelectorAll('[data-open-changelog] .text-emerald-700').forEach((el) => el.remove());
            },
          });
        }
      });
    });

    root.querySelectorAll('[data-pwa-install]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.mobileNavOpen = false;
        PWA.promptInstall(tenant);
      });
    });

    const tenantOpenPublicBtn = document.getElementById('tenant-open-public-btn');
    if (tenantOpenPublicBtn) {
      tenantOpenPublicBtn.addEventListener('click', () => {
        openTenantPublic(tenant.subdomain);
      });
    }

    const tenantQuickScanBtn = document.getElementById('tenant-quick-scan-btn');
    if (tenantQuickScanBtn && window.AppPowerTools) {
      tenantQuickScanBtn.addEventListener('click', () => {
        window.AppPowerTools.openScannerModal(tenant, {
          onNavigate: (nextTab) => {
            if (nextTab) {
              STATE.activeTab = nextTab;
              STATE.mobileNavOpen = false;
              renderTenantWorkspace(root);
            }
          },
        });
      });
    }

    const tenantNotifBellBtn = document.getElementById('tenant-notif-bell-btn');
    if (tenantNotifBellBtn && window.AppNotifications) {
      tenantNotifBellBtn.addEventListener('click', () => {
        window.AppNotifications.openCenterModal(tenant, {
          onNavigate: (nextTab) => {
            if (nextTab) {
              STATE.activeTab = nextTab;
              STATE.mobileNavOpen = false;
              renderTenantWorkspace(root);
            }
          },
        });
      });
    }
    if (window.AppNotifications && typeof window.AppNotifications.syncTenant === 'function') {
      window.AppNotifications.syncTenant(tenant);
    }

    root.querySelectorAll('[data-demo-back-home], #tenant-back-home-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        returnToMdigiLanding(tenant.id);
      });
    });

    const tenantLogoutBtn = document.getElementById('tenant-logout-btn');
    if (tenantLogoutBtn) {
      tenantLogoutBtn.addEventListener('click', () => {
        if (isDemoWorkspace) {
          returnToMdigiLanding(tenant.id);
          return;
        }
        delete SESSION.tenantUsers[tenant.id];
        if (window.CloudSync && typeof window.CloudSync.logoutTenant === 'function') {
          window.CloudSync.logoutTenant(tenant.id);
        }
        UI.toast(`Anda keluar dari ${tenant.subdomain}.mdigi.my.id.`, 'info');
        openTenantLogin(tenant.subdomain);
      });
    }

    const openDrawerHandler = () => {
      STATE.mobileNavOpen = true;
      renderTenantWorkspace(root);
    };
    const openDrawer = document.getElementById('mobile-nav-open-btn');
    if (openDrawer) openDrawer.addEventListener('click', openDrawerHandler);
    const mobileMoreBtn = document.getElementById('mobile-bottom-more-btn');
    if (mobileMoreBtn) mobileMoreBtn.addEventListener('click', openDrawerHandler);

    const closeDrawer = document.getElementById('mobile-drawer-close');
    if (closeDrawer) {
      closeDrawer.addEventListener('click', () => {
        STATE.mobileNavOpen = false;
        renderTenantWorkspace(root);
      });
    }
    const drawerBackdrop = document.getElementById('mobile-drawer-backdrop');
    if (drawerBackdrop) {
      drawerBackdrop.addEventListener('click', () => {
        STATE.mobileNavOpen = false;
        renderTenantWorkspace(root);
      });
    }

    // Mount vertical module cleanly (supports both onMutate/onNavigate & onRefresh)
    const contentEl = document.getElementById('tenant-module-content');
    if (contentEl && mod && typeof mod.render === 'function') {
      ChartRegistry.destroyAll();
      const refreshFn = () => {
        renderAll();
      };
      const navigateFn = (nextTab) => {
        STATE.activeTab = nextTab;
        renderTenantWorkspace(root);
      };

      if (window.AppPowerTools && typeof window.AppPowerTools.isProTab === 'function' && window.AppPowerTools.isProTab(STATE.activeTab)) {
        window.AppPowerTools.renderProView(contentEl, tenant, {
          activeTab: STATE.activeTab,
          role: STATE.role,
          readOnly: isReadOnlyRole,
          onMutate: refreshFn,
          onRefresh: refreshFn,
          onNavigate: navigateFn,
        });
      } else {
        mod.render(contentEl, tenant, {
          activeTab: STATE.activeTab,
          role: STATE.role,
          onMutate: refreshFn,
          onRefresh: refreshFn,
          onNavigate: navigateFn,
        });
      }

      // Owner-Exclusive Visual Analytics Dashboard (Chart.js: Tren Penjualan Harian, Produk Terlaris, Proyeksi Bulanan)
      if (STATE.activeTab === 'dashboard') {
        const mountOwnerAnalytics = () => {
          if (
            window.EnterpriseSuite &&
            typeof window.EnterpriseSuite.isTenantOwnerRole === 'function' &&
            window.EnterpriseSuite.isTenantOwnerRole(tenant.app_type, STATE.role)
          ) {
            let ownerAnalyticsHost = document.getElementById('owner-visual-analytics-root');
            if (!ownerAnalyticsHost) {
              ownerAnalyticsHost = document.createElement('div');
              ownerAnalyticsHost.id = 'owner-visual-analytics-root';
              ownerAnalyticsHost.className = 'mt-6';
              contentEl.appendChild(ownerAnalyticsHost);
            }
            window.EnterpriseSuite.renderOwnerAnalyticsDashboard(ownerAnalyticsHost, tenant);
          }
        };
        if (window.EnterpriseSuite) {
          mountOwnerAnalytics();
        } else {
          const targetId = tenant.id;
          const targetTab = STATE.activeTab;
          ensureScriptLoaded('app-enterprise.js').then((ok) => {
            if (ok && STATE.mode === 'tenant' && STATE.tenantId === targetId && STATE.activeTab === targetTab && document.contains(contentEl)) {
              mountOwnerAnalytics();
              refreshIcons();
            }
          });
        }
      }
    }

    refreshIcons();
  }

  /* ========================================================================
     4B. HALAMAN LOGIN PLATFORM (/admin) & LOGIN PELANGGAN PER SUBDOMAIN
     ======================================================================== */
  function renderPlatformLogin(root) {
    PWA.resetManifestToDefault();
    updateViewSeoMeta({ view: 'platform-login' });
    const platform = API.getPlatformConfig();
    const pAuth = API.getPlatformAuth();
    const isSetup = !pAuth.initialized;

    root.innerHTML = `
      <div class="flex-1 bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
        <div class="w-full max-w-md space-y-6">
          <div class="flex items-center justify-between gap-2">
            <a href="/" id="pl-back-home" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors">
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              Kembali ke mdigi.my.id
            </a>
            <div class="flex items-center gap-2 shrink-0">
              ${ThemeManager.renderToggleButton({ compact: true })}
              <span class="font-mono text-xs font-bold text-cyan-800 bg-cyan-50 border border-cyan-200 px-2.5 py-1 rounded-md">/admin</span>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-900/5 overflow-hidden">
            <div class="p-6 sm:p-8 border-b border-slate-100 space-y-3">
              <div>${UI.renderBrandLogo({ dark: false, size: 'md' })}</div>
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900 tracking-tight">
                  ${isSetup ? 'Aktivasi Akun Owner Platform' : 'Login Platform Super Admin'}
                </h1>
                <p class="text-xs sm:text-sm text-slate-500 mt-1">
                  ${
                    isSetup
                      ? 'Pengaturan pertama kali: buat kredensial Owner untuk mengamankan akses Panel Super Admin di jalur /admin.'
                      : 'Masuk menggunakan akun Owner, Admin Operasional, atau Staff Keuangan yang terdaftar.'
                  }
                </p>
              </div>
            </div>

            <form id="platform-auth-form" class="p-6 sm:p-8 space-y-4">
              <div id="platform-auth-error" class="hidden rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"></div>

              ${
                isSetup
                  ? `
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Owner / Admin</label>
                  <input type="text" name="name" required value="${escapeHtml(platform.owner_name || 'Owner mdigi.my.id')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                </div>
              `
                  : ''
              }

              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Email / Username</label>
                <input
                  type="text"
                  name="username"
                  required
                  autocomplete="username"
                  value="${isSetup ? escapeHtml(platform.owner_email || 'admin@mdigi.my.id') : ''}"
                  placeholder="admin@mdigi.my.id"
                  class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">${isSetup ? 'Buat Kata Sandi Baru' : 'Kata Sandi'}</label>
                <div class="relative">
                  <input
                    type="password"
                    id="pl-password-input"
                    name="password"
                    required
                    minlength="6"
                    autocomplete="${isSetup ? 'new-password' : 'current-password'}"
                    placeholder="Minimal 6 karakter"
                    class="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                  <button type="button" id="pl-toggle-pw" class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700" aria-label="Tampilkan kata sandi">
                    <i data-lucide="eye" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>

              ${
                isSetup
                  ? `
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Konfirmasi Kata Sandi</label>
                  <input type="password" name="password_confirm" required minlength="6" autocomplete="new-password" placeholder="Ulangi kata sandi" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                </div>
              `
                  : ''
              }

              <button type="submit" class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 transition-colors">
                <i data-lucide="${isSetup ? 'shield-check' : 'log-in'}" class="w-4 h-4 text-cyan-400"></i>
                ${isSetup ? 'Aktifkan & Masuk Panel /admin' : 'Masuk ke Panel /admin'}
              </button>

              <div class="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Pelanggan aplikasi?</span>
                <button type="button" id="pl-goto-subdomain-btn" class="font-semibold text-emerald-700 hover:text-emerald-900">Login via Subdomain →</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `;

    const backHome = document.getElementById('pl-back-home');
    if (backHome) {
      backHome.addEventListener('click', (e) => {
        e.preventDefault();
        STATE.mode = 'landing';
        STATE.requestedSubdomain = '';
        syncUrlForState(false);
        renderAll();
      });
    }

    const gotoSub = document.getElementById('pl-goto-subdomain-btn');
    if (gotoSub) {
      gotoSub.addEventListener('click', openSubdomainFinderModal);
    }

    const togglePw = document.getElementById('pl-toggle-pw');
    const pwInput = document.getElementById('pl-password-input');
    if (togglePw && pwInput) {
      togglePw.addEventListener('click', () => {
        pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
      });
    }

    const form = document.getElementById('platform-auth-form');
    const errBox = document.getElementById('platform-auth-error');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errBox) {
          errBox.classList.add('hidden');
          errBox.textContent = '';
        }
        const fd = new FormData(form);
        const username = String(fd.get('username') || '').trim();
        const password = String(fd.get('password') || '');

        let res;
        if (isSetup) {
          const confirmPw = String(fd.get('password_confirm') || '');
          if (password !== confirmPw) {
            if (errBox) {
              errBox.textContent = 'Konfirmasi kata sandi tidak sama.';
              errBox.classList.remove('hidden');
            }
            return;
          }
          res = await API.claimPlatformOwner({
            name: fd.get('name'),
            username,
            password,
          });
        } else {
          res = await API.authenticatePlatform(username, password);
        }

        if (res.error) {
          if (res.alreadyInitialized) {
            UI.toast(res.error, 'info');
            renderAll();
            return;
          }
          if (errBox) {
            errBox.textContent = res.error;
            errBox.classList.remove('hidden');
          }
          return;
        }

        SESSION.platformUser = res.user;
        STATE.platformRole = res.user.role || 'owner';
        STATE.mode = 'superadmin';
        syncUrlForState(true);
        UI.toast(`Selamat datang, ${res.user.name}.`, 'success');
        renderAll();
      });
    }
  }

  function renderTenantLogin(root) {
    const platform = API.getPlatformConfig();
    const demoEnabled = platform.demo_public_enabled !== false;
    const allTenants = API.getTenants();
    const requestedSlug = STATE.requestedSubdomain || '';
    const tenant = requestedSlug ? API.getTenantBySubdomain(requestedSlug) : API.getTenant(STATE.tenantId) || allTenants[0];

    // Graceful view when unknown subdomain is entered
    if (!tenant) {
      PWA.resetManifestToDefault();
      updateViewSeoMeta({ view: 'tenant-not-found', requestedSubdomain: requestedSlug });
      root.innerHTML = `
        <div class="flex-1 bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
          <div class="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-lg p-6 sm:p-8 space-y-5 text-center">
            <div class="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <i data-lucide="globe" class="w-6 h-6"></i>
            </div>
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Subdomain Tidak Ditemukan</h1>
              <p class="text-sm text-slate-600 mt-1">
                Alamat <span class="font-mono font-bold text-slate-900">${escapeHtml(requestedSlug || '-')}.mdigi.my.id</span> belum terdaftar di ekosistem mdigi.my.id.
              </p>
            </div>
            <div class="space-y-2 text-left pt-2 border-t border-slate-100">
              <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Pilih Subdomain Terdaftar</div>
              ${
                allTenants.length === 0
                  ? `<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3.5 py-4 text-center text-xs text-slate-500">Belum ada subdomain pelanggan yang terdaftar saat ini.</div>`
                  : allTenants
                      .map(
                        (t) => `
                      <button type="button" data-switch-sub-login="${escapeHtml(t.subdomain)}" class="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-left transition-colors">
                        <div class="min-w-0">
                          <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(t.name)}</div>
                          <div class="font-mono text-[11px] text-cyan-700 truncate">${escapeHtml(t.subdomain)}.mdigi.my.id</div>
                        </div>
                        <i data-lucide="arrow-right" class="w-4 h-4 text-slate-400 shrink-0"></i>
                      </button>`
                      )
                      .join('')
              }
            </div>
            <button type="button" id="tl-notfound-home" class="w-full px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 transition-colors">
              Kembali ke Landing Page mdigi.my.id
            </button>
          </div>
        </div>
      `;
      root.querySelectorAll('[data-switch-sub-login]').forEach((btn) => {
        btn.addEventListener('click', () => openTenantLogin(btn.getAttribute('data-switch-sub-login')));
      });
      const homeBtn = document.getElementById('tl-notfound-home');
      if (homeBtn) {
        homeBtn.addEventListener('click', () => {
          STATE.mode = 'landing';
          STATE.requestedSubdomain = '';
          syncUrlForState(false);
          renderAll();
        });
      }
      return;
    }

    // Demo aplikasi tidak boleh menampilkan halaman login atau aktivasi akun
    if (tenant && tenant._isDemoSandbox && !getStandaloneConfig()) {
      openTenantDemo(tenant.id);
      return;
    }

    STATE.tenantId = tenant.id;
    STATE.requestedSubdomain = tenant.subdomain;
    const meta = BUKAS_CONFIG.appMeta[tenant.app_type] || BUKAS_CONFIG.appMeta.sekolah;
    PWA.syncManifestForTenant(tenant);
    updateViewSeoMeta({ view: 'tenant-login', tenant });
    const primaryRole = meta.roles[0];
    const tAuth = API.getTenantAuth(tenant.id);
    const isSetup = !tAuth.initialized;
    const status = getTenantStatus(tenant);

    const safeLoginLogo = sanitizeLogoUrl(tenant.settings && tenant.settings.logo);
    const logoBlock = safeLoginLogo
      ? `<img src="${escapeHtml(safeLoginLogo)}" alt="${escapeHtml(tenant.name)}" class="w-12 h-12 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0" />`
      : `<div class="w-12 h-12 rounded-xl bg-slate-900 text-cyan-400 font-display font-extrabold text-base flex items-center justify-center shrink-0">${escapeHtml(
          tenant.name.slice(0, 2).toUpperCase()
        )}</div>`;

    const standaloneCfg = getStandaloneConfig();
    const loginHostDisplay = standaloneCfg ? getStandaloneDisplayHost(standaloneCfg) : `${tenant.subdomain}.mdigi.my.id`;
    const defaultLoginEmail = standaloneCfg ? `admin@${loginHostDisplay}` : `admin@${tenant.subdomain}.mdigi.my.id`;

    root.innerHTML = `
      <div class="flex-1 bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
        <div class="w-full max-w-md space-y-5">
          <!-- Subdomain Address Strip -->
          <div class="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <i data-lucide="lock" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
              <span class="font-mono font-semibold text-slate-700 truncate">https://${escapeHtml(loginHostDisplay)}/login</span>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              ${ThemeManager.renderToggleButton({ compact: true })}
              ${standaloneCfg ? '' : '<button type="button" id="tl-switch-subdomain-btn" class="text-cyan-700 hover:text-cyan-900 font-semibold whitespace-nowrap shrink-0">Ganti</button>'}
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-900/5 overflow-hidden">
            <!-- Tenant Brand Header -->
            <div class="p-6 sm:p-8 border-b border-slate-100 space-y-4">
              <div class="flex items-center gap-3.5">
                ${logoBlock}
                <div class="min-w-0">
                  <div class="text-[11px] font-bold uppercase tracking-wider ${meta.colorText}">${escapeHtml(standaloneCfg && standaloneCfg.white_label !== false ? meta.short : meta.label)}</div>
                  <h1 class="font-display font-extrabold text-lg sm:text-xl text-slate-900 leading-tight truncate">${escapeHtml(tenant.name)}</h1>
                </div>
              </div>
              <p class="text-xs sm:text-sm text-slate-500 leading-relaxed">
                ${
                  isSetup
                    ? `Aktivasi login <strong>${escapeHtml(loginHostDisplay)}</strong>: buat akun utama <strong>${escapeHtml(primaryRole.label)}</strong> Anda.`
                    : `Masuk ke ruang kerja <strong>${escapeHtml(tenant.name)}</strong> menggunakan akun yang terdaftar pada domain ini.`
                }
              </p>
              ${
                !standaloneCfg && status.locked
                  ? `<div class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium">Status langganan: <strong>${status.code === 'suspended' ? 'Dikunci' : 'Masa Aktif Habis'}</strong>. Setelah masuk, Anda dapat langsung memperpanjang via QRIS / WA.</div>`
                  : ''
              }
            </div>

            <form id="tenant-auth-form" class="p-6 sm:p-8 space-y-4">
              <div id="tenant-auth-error" class="hidden rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"></div>

              ${
                isSetup
                  ? `
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama ${escapeHtml(primaryRole.label)}</label>
                  <input type="text" name="name" required value="${escapeHtml(primaryRole.label + ' ' + tenant.name)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              `
                  : ''
              }

              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Username / Email</label>
                <input
                  type="text"
                  name="username"
                  required
                  autocomplete="username"
                  value="${isSetup ? escapeHtml(defaultLoginEmail) : ''}"
                  placeholder="${escapeHtml(defaultLoginEmail)}"
                  class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">${isSetup ? 'Buat Kata Sandi Baru' : 'Kata Sandi'}</label>
                <div class="relative">
                  <input
                    type="password"
                    id="tl-password-input"
                    name="password"
                    required
                    minlength="6"
                    autocomplete="${isSetup ? 'new-password' : 'current-password'}"
                    placeholder="Minimal 6 karakter"
                    class="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button type="button" id="tl-toggle-pw" class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700" aria-label="Tampilkan kata sandi">
                    <i data-lucide="eye" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>

              ${
                isSetup
                  ? `
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Konfirmasi Kata Sandi</label>
                  <input type="password" name="password_confirm" required minlength="6" autocomplete="new-password" placeholder="Ulangi kata sandi" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              `
                  : ''
              }

              <button type="submit" class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                <i data-lucide="${isSetup ? 'shield-check' : 'log-in'}" class="w-4 h-4"></i>
                ${isSetup ? 'Aktifkan & Masuk Aplikasi' : 'Masuk ke ' + escapeHtml(standaloneCfg && standaloneCfg.white_label !== false ? tenant.name : meta.label)}
              </button>

              ${
                tenant.app_type === 'sekolah' || tenant.app_type === 'pesantren'
                  ? `
                <button type="button" id="tl-wali-portal-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-cyan-200 bg-cyan-50/70 text-cyan-900 text-xs font-bold hover:bg-cyan-100/70 transition-colors">
                  <i data-lucide="${tenant.app_type === 'pesantren' ? 'book-marked' : 'graduation-cap'}" class="w-4 h-4 text-cyan-700"></i>
                  ${tenant.app_type === 'pesantren' ? 'Wali Santri? Cek Syahriah, Tahfidz &amp; Saku via NIS →' : 'Wali Murid? Cek Tagihan SPP via NIS →'}
                </button>
              `
                  : ''
              }

              ${
                !PWA.isInstalled()
                  ? `
                <button type="button" data-pwa-install class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-xs font-bold hover:bg-emerald-100/70 transition-colors">
                  <i data-lucide="smartphone" class="w-4 h-4 text-emerald-700"></i>
                  Pasang Aplikasi ${escapeHtml(tenant.name)} ke Layar HP
                </button>
              `
                  : ''
              }

              <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div class="flex flex-wrap items-center gap-3">
                  ${
                    isTenantPublicPageEnabled(tenant)
                      ? `<button type="button" id="tl-open-public-btn" class="font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"><i data-lucide="globe" class="w-3.5 h-3.5"></i> Halaman Publik</button>`
                      : ''
                  }
                  ${
                    demoEnabled && !standaloneCfg
                      ? `<button type="button" id="tl-demo-bypass-btn" class="font-semibold text-slate-700 hover:text-emerald-700 underline underline-offset-2">Mode Demo</button>`
                      : ''
                  }
                </div>
                ${standaloneCfg ? '' : '<button type="button" id="tl-back-home" class="font-semibold text-slate-500 hover:text-slate-900">← mdigi.my.id</button>'}
              </div>
            </form>
          </div>
        </div>
      </div>
    `;

    const switchBtn = document.getElementById('tl-switch-subdomain-btn');
    if (switchBtn) switchBtn.addEventListener('click', openSubdomainFinderModal);

    const openPublicBtn = document.getElementById('tl-open-public-btn');
    if (openPublicBtn) {
      openPublicBtn.addEventListener('click', () => openTenantPublic(tenant.subdomain));
    }

    const backHome = document.getElementById('tl-back-home');
    if (backHome) {
      backHome.addEventListener('click', () => {
        STATE.mode = 'landing';
        STATE.requestedSubdomain = '';
        syncUrlForState(false);
        renderAll();
      });
    }

    const demoBypass = document.getElementById('tl-demo-bypass-btn');
    if (demoBypass) {
      demoBypass.addEventListener('click', () => {
        openTenantDemo(tenant.id);
      });
    }

    const waliBtn = document.getElementById('tl-wali-portal-btn');
    if (waliBtn) {
      waliBtn.addEventListener('click', () => {
        openTenantDemo(tenant.id, 'wali', 'wali');
      });
    }

    root.querySelectorAll('[data-pwa-install]').forEach((btn) => {
      btn.addEventListener('click', () => PWA.promptInstall(tenant));
    });

    const togglePw = document.getElementById('tl-toggle-pw');
    const pwInput = document.getElementById('tl-password-input');
    if (togglePw && pwInput) {
      togglePw.addEventListener('click', () => {
        pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
      });
    }

    const form = document.getElementById('tenant-auth-form');
    const errBox = document.getElementById('tenant-auth-error');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errBox) {
          errBox.classList.add('hidden');
          errBox.textContent = '';
        }
        const fd = new FormData(form);
        const username = String(fd.get('username') || '').trim();
        const password = String(fd.get('password') || '');

        let res;
        if (isSetup) {
          const confirmPw = String(fd.get('password_confirm') || '');
          if (password !== confirmPw) {
            if (errBox) {
              errBox.textContent = 'Konfirmasi kata sandi tidak sama.';
              errBox.classList.remove('hidden');
            }
            return;
          }
          res = await API.claimTenantAdmin(tenant.id, {
            name: fd.get('name'),
            username,
            password,
          });
        } else {
          res = await API.authenticateTenant(tenant.id, username, password);
        }

        if (res.error) {
          if (errBox) {
            errBox.textContent = res.error;
            errBox.classList.remove('hidden');
          }
          return;
        }

        SESSION.tenantUsers[tenant.id] = res.user;
        if (window.CloudSync && typeof window.CloudSync.setActiveTenant === 'function') {
          window.CloudSync.setActiveTenant(tenant.id);
        }
        STATE.tenantId = tenant.id;
        STATE.role = res.user.role || getDefaultRoleForApp(tenant.app_type);
        STATE.activeTab = 'dashboard';
        STATE.mode = 'tenant';
        ensureValidRoleAndTab(tenant);
        syncUrlForState(true);
        UI.toast(`Berhasil masuk ke ${tenant.name} sebagai ${res.user.name}.`, 'success');
        renderAll();
      });
    }
  }

  /* ========================================================================
     4C. HALAMAN PUBLIK SUBDOMAIN TENANT (ETALASE TOKO ONLINE & PROFIL USAHA)
     ======================================================================== */
  function extractPublicCatalogForTenant(tenant) {
    const d = (tenant && tenant.data) || {};
    const appType = (tenant && tenant.app_type) || 'sekolah';
    let sectionTitle = 'Daftar Layanan & Harga';
    let ctaVerb = 'Pesan via WA';
    const items = [];
    const highlights = [];

    if (appType === 'cucimobil') {
      sectionTitle = 'Paket Cuci Mobil, Motor & Detailing';
      ctaVerb = 'Booking Cuci';
      (d.services || []).forEach((s) => {
        items.push({
          name: s.name,
          sub: s.is_addon ? 'Layanan Tambahan' : `Ukuran ${s.size || 'Standar'}`,
          price: Number(s.price) || 0,
          unit: '',
        });
      });
    } else if (appType === 'barbershop') {
      sectionTitle = 'Daftar Layanan Grooming & Potong Rambut';
      ctaVerb = 'Booking Slot';
      (d.services || []).forEach((s) => {
        items.push({
          name: s.name,
          sub: [s.category, s.duration ? `${s.duration} mnt` : ''].filter(Boolean).join(' · '),
          price: Number(s.price) || 0,
          unit: '',
        });
      });
      (d.capsters || []).forEach((c) => {
        highlights.push(`${c.name}${c.specialty ? ' (' + c.specialty + ')' : ''}`);
      });
    } else if (appType === 'laundry') {
      sectionTitle = 'Daftar Tarif Laundry Kiloan & Satuan';
      ctaVerb = 'Order Jemput';
      (d.services || []).forEach((s) => {
        items.push({
          name: s.name,
          sub: s.est_label ? `Estimasi ${s.est_label}` : 'Proses rapi & wangi',
          price: Number(s.price) || 0,
          unit: s.unit ? `/${s.unit}` : '',
        });
      });
    } else if (appType === 'servishp') {
      sectionTitle = 'Estimasi Servis & Suku Cadang Populer';
      ctaVerb = 'Tanya Kerusakan';
      (d.parts || []).forEach((p) => {
        items.push({
          name: p.name,
          sub: p.sku ? `Kode ${p.sku}` : 'Sparepart bergaransi',
          price: Number(p.price) || 0,
          unit: '',
        });
      });
      (d.technicians || []).forEach((tc) => {
        highlights.push(`${tc.name}${tc.specialty ? ' — ' + tc.specialty : ''}`);
      });
    } else if (appType === 'rental') {
      sectionTitle = 'Katalog Unit Sewa & Tarif Harian';
      ctaVerb = 'Booking Unit';
      (d.units || []).forEach((u) => {
        items.push({
          name: u.name,
          sub: [u.category, u.status === 'Tersedia' ? 'Tersedia' : u.status || ''].filter(Boolean).join(' · '),
          price: Number(u.daily_rate) || 0,
          unit: '/hari',
        });
      });
    } else if (appType === 'percetakan') {
      sectionTitle = 'Daftar Harga Bahan Cetak & Finishing';
      ctaVerb = 'Order Cetak';
      (d.materials || []).forEach((m) => {
        items.push({
          name: m.name,
          sub: m.mode === 'area' ? 'Hitung per m² (Outdoor/Indoor)' : 'Cetak satuan/lembar',
          price: Number(m.price) || 0,
          unit: m.unit ? `/${m.unit}` : '',
        });
      });
      (d.finishings || []).forEach((f) => {
        highlights.push(`Finishing: ${f.name} (${formatRp(f.price)})`);
      });
    } else if (appType === 'bengkel') {
      sectionTitle = 'Daftar Jasa Servis & Suku Cadang';
      ctaVerb = 'Booking Servis';
      (d.services || []).forEach((s) => {
        items.push({
          name: s.name,
          sub: 'Jasa Mekanik Profesional',
          price: Number(s.price) || 0,
          unit: '',
        });
      });
      (d.parts || []).slice(0, 6).forEach((p) => {
        items.push({
          name: p.name,
          sub: 'Suku Cadang Resmi',
          price: Number(p.price) || 0,
          unit: '',
        });
      });
    } else if (appType === 'klinik') {
      sectionTitle = 'Layanan Medis, Pemeriksaan & Tindakan';
      ctaVerb = 'Daftar Kunjungan';
      (d.services || []).forEach((s) => {
        items.push({
          name: s.name,
          sub: s.category || 'Pelayanan Kesehatan',
          price: Number(s.price) || 0,
          unit: '',
        });
      });
      (d.practitioners || []).forEach((pr) => {
        highlights.push(typeof pr === 'string' ? pr : pr.name || '');
      });
    } else if (appType === 'apotek') {
      sectionTitle = 'Katalog Obat & Produk Kesehatan';
      ctaVerb = 'Tanya Apoteker';
      (d.medicines || []).slice(0, 12).forEach((m) => {
        items.push({
          name: m.name,
          sub: [m.category, m.stock > 0 ? 'Stok Tersedia' : 'Hubungi Apotek'].filter(Boolean).join(' · '),
          price: Number(m.price) || 0,
          unit: m.unit ? `/${m.unit}` : '',
        });
      });
    } else if (appType === 'toko') {
      sectionTitle = 'Katalog Produk Unggulan Toko';
      ctaVerb = 'Pesan via WA';
      (d.products || []).slice(0, 12).forEach((p) => {
        items.push({
          name: p.name,
          sub: [p.category, p.stock > 0 ? 'Tersedia' : 'Tanya Stok'].filter(Boolean).join(' · '),
          price: Number(p.price) || 0,
          unit: p.unit ? `/${p.unit}` : '',
        });
      });
    } else if (appType === 'bimbel') {
      sectionTitle = 'Program Belajar & Paket Kursus';
      ctaVerb = 'Daftar Kelas';
      (d.packages || []).forEach((pk) => {
        items.push({
          name: pk.name,
          sub: `${pk.program || 'Bimbingan Belajar'} · ${pk.sessions || 0} pertemuan`,
          price: Number(pk.price) || 0,
          unit: '/paket',
        });
      });
    } else if (appType === 'sekolah' || appType === 'pesantren' || appType === 'paud') {
      sectionTitle = appType === 'pesantren' ? 'Informasi Layanan Pondok Pesantren' : appType === 'paud' ? 'Program PAUD & Daycare' : 'Layanan Administrasi & Informasi Sekolah';
      ctaVerb = 'Hubungi Admin';
      if (appType === 'paud' && d.pickup_cutoff) {
        highlights.push(`Batas Penjemputan Normal: ${d.pickup_cutoff} WIB`);
      }
    } else if (appType === 'hris') {
      sectionTitle = 'Struktur Divisi & Jam Kerja Perusahaan';
      ctaVerb = 'Hubungi HRD';
      (d.hris_shifts || []).forEach((sh) => {
        highlights.push(`${sh.name}: ${sh.start_time} – ${sh.end_time} WIB`);
      });
      const divs = Array.from(new Set((d.hris_employees || []).filter((e) => e.status === 'Aktif').map((e) => e.division || 'Umum')));
      divs.forEach((dv) => {
        const cnt = (d.hris_employees || []).filter((e) => e.status === 'Aktif' && (e.division || 'Umum') === dv).length;
        items.push({
          name: `Divisi ${dv}`,
          sub: `${cnt} personel aktif · Terintegrasi Absensi GPS & Payroll`,
          price: 0,
          unit: '',
        });
      });
    } else if (appType === 'eoffice') {
      sectionTitle = 'Layanan Sekretariat, Persuratan & Klasifikasi Arsip';
      ctaVerb = 'Hubungi Sekretariat';
      const cfg = d.eoffice_config || {};
      if (cfg.org_code) highlights.push(`Kode Tata Naskah: ${cfg.org_code}`);
      if (cfg.signer_title) highlights.push(`Pejabat Penandatangan TTE: ${cfg.signer_title}`);
      (d.eoffice_classifications || []).slice(0, 6).forEach((cls) => {
        items.push({
          name: `${cls.code} — ${cls.name}`,
          sub: `Jadwal Retensi Arsip (JRA) ${cls.retention_years || 5} tahun`,
          price: 0,
          unit: '',
        });
      });
    } else if (appType === 'caferesto') {
      sectionTitle = 'Menu Favorit & Rekomendasi Cafe / Resto';
      ctaVerb = 'Reservasi Meja / Pesan';
      const cfg = d.cafe_config || {};
      const tableCount = (d.cafe_tables || []).length;
      if (tableCount > 0) highlights.push(`${tableCount} Meja Dine-In (Indoor / Outdoor)`);
      if (cfg.wifi_name) highlights.push(`Free WiFi: ${cfg.wifi_name}`);
      highlights.push('QR Self-Order di Meja & Pembayaran QRIS 0%');
      (d.cafe_menus || [])
        .filter((m) => m.available !== false)
        .slice(0, 8)
        .forEach((m) => {
          items.push({
            name: m.name,
            sub: `${m.category || 'Menu'}${m.station ? ` · ${m.station}` : ''}`,
            price: Number(m.price || 0),
            unit: 'porsi',
          });
        });
    } else if (appType === 'kost') {
      sectionTitle = 'Kamar & Unit Kontrakan Tersedia';
      ctaVerb = 'Tanya Kamar / Booking';
      const emptyRooms = (d.kost_rooms || []).filter((r) => r.status === 'Kosong');
      highlights.push(`${emptyRooms.length} Kamar Kosong Siap Huni dari ${(d.kost_rooms || []).length} Unit`);
      highlights.push('Pembayaran QRIS 0% · Kontrak Resmi & Portal Penghuni');
      (d.kost_rooms || []).slice(0, 8).forEach((rm) => {
        items.push({
          name: `Kamar ${rm.code} — ${rm.type}`,
          sub: `${rm.floor || 'Lantai 1'} · ${rm.status} · ${rm.facilities || ''}`,
          price: Number(rm.monthly_rate || 0),
          unit: 'bulan',
        });
      });
    } else if (appType === 'rtrwnet') {
      sectionTitle = 'Paket Internet Rumahan & Coverage ODP';
      ctaVerb = 'Daftar Pasang Baru (PSB)';
      const odps = d.wifi_odps || [];
      highlights.push(`${odps.length} Titik ODP Aktif Siap Pasang · Unlimited Tanpa FUP`);
      highlights.push('Pembayaran QRIS 0% · Cek Tagihan & Lapor Gangguan Mandiri');
      (d.wifi_packages || []).slice(0, 8).forEach((pkg) => {
        items.push({
          name: `${pkg.name}`,
          sub: `Kecepatan ${pkg.speed_label || ''} · Unlimited tanpa FUP · Teknisi lokal`,
          price: Number(pkg.monthly_price || 0),
          unit: 'bulan',
        });
      });
    } else if (appType === 'olahraga') {
      sectionTitle = 'Daftar Lapangan & Tarif Sewa per Jam';
      ctaVerb = 'Booking Lapangan via WA';
      const courts = (d.sport_courts || []).filter((c) => c.status === 'Aktif');
      const cfg = d.sport_config || {};
      highlights.push(`${courts.length} Lapangan Aktif Siap Main · Jam Buka ${String(cfg.open_hour || 7).padStart(2, '0')}:00–${String(cfg.close_hour || 23).padStart(2, '0')}:00`);
      highlights.push('Booking Anti-Bentrok · Pembayaran DP/Lunas via QRIS 0%');
      courts.slice(0, 8).forEach((c) => {
        items.push({
          name: `${c.name} (${c.code})`,
          sub: `${c.sport_type} · ${c.surface || 'Standar Arena'} · Prime-Time ${formatRp(c.rate_prime || c.rate_regular)}/jam`,
          price: Number(c.rate_regular || 0),
          unit: 'jam',
        });
      });
    } else if (appType === 'koperasi') {
      sectionTitle = 'Layanan Simpanan & Pinjaman Anggota';
      ctaVerb = 'Daftar Anggota / Ajukan via WA';
      const cfg = d.ksp_config || {};
      const activeMembers = (d.ksp_members || []).filter((m) => m.status === 'Aktif').length;
      highlights.push(`${activeMembers} Anggota Aktif · Suku Bunga Pinjaman ${cfg.interest_rate_pct || 1.5}%/bln (${cfg.interest_type || 'Flat'})`);
      highlights.push(`Pembagian SHU Transparan: Jasa Modal ${cfg.shu_modal_pct || 40}% & Jasa Usaha ${cfg.shu_usaha_pct || 40}%`);
      items.push(
        {
          name: 'Simpanan Pokok Keanggotaan',
          sub: 'Dibayar sekali saat pendaftaran anggota koperasi · Masuk perhitungan SHU Jasa Modal',
          price: Number(cfg.simpanan_pokok || 100000),
          unit: 'sekali',
        },
        {
          name: 'Simpanan Wajib Bulanan',
          sub: 'Iuran rutin bulanan anggota aktif · Setor mudah via Tunai, Transfer atau QRIS 0%',
          price: Number(cfg.simpanan_wajib || 50000),
          unit: 'bulan',
        },
        {
          name: 'Simpanan Sukarela Fleksibel',
          sub: 'Bebas setor & tarik kapan saja tanpa biaya admin · Tercatat di buku tabungan digital',
          price: 0,
          unit: 'bebas',
        },
        {
          name: 'Pinjaman Modal Usaha & Multiguna',
          sub: `Jasa ${cfg.interest_rate_pct || 1.5}%/bln (${cfg.interest_type || 'Flat'}) · Provisi ${cfg.admin_fee_pct || 1}% · Tenor fleksibel 3–24 bln`,
          price: 0,
          unit: 'akad',
        }
      );
    } else if (appType === 'gym') {
      sectionTitle = 'Paket Membership, Kelas Pilates/Yoga & Personal Trainer';
      ctaVerb = 'Daftar Member / Trial via WA';
      const cfg = d.gym_config || {};
      const activePlans = (d.gym_plans || []).filter((p) => p.is_active !== false);
      const activeTrainers = (d.gym_trainers || []).filter((tr) => tr.status === 'Aktif').length;
      highlights.push(`Jam Operasional ${cfg.open_hours || '06:00 – 22:00 WIB'} · Daily Pass ${formatRp(cfg.daily_pass_price || 75000)}/visit`);
      highlights.push(`${activeTrainers} Coach & Instruktur Bersertifikat · Pembayaran QRIS 0% tanpa potongan`);
      activePlans.forEach((p) => {
        items.push({
          name: p.name,
          sub: `${p.category || 'Membership'} · Aktif ${p.duration_days || 30} hari${Number(p.visit_quota || 0) > 0 ? ` · Kuota ${p.visit_quota}x sesi` : ' · Akses Unlimited'}`,
          price: Number(p.price || 0),
          unit: 'paket',
        });
      });
    } else if (appType === 'warga') {
      sectionTitle = 'Iuran Lingkungan & Layanan Warga / DKM Masjid';
      ctaVerb = 'Hubungi Pengurus / Konfirmasi via WA';
      const cfg = d.warga_config || {};
      const activeHh = (d.warga_households || []).filter((h) => h.is_active !== false && h.occupancy_status !== 'Kosong').length;
      const totalIpl = Number(cfg.security_fee || 75000) + Number(cfg.trash_fee || 35000) + Number(cfg.kas_fee || 40000);
      highlights.push(`${activeHh} KK / Rumah Aktif · ${cfg.rt_rw_label || 'RT/RW'} · DKM ${cfg.mosque_name || 'Masjid'}`);
      highlights.push(`Pembayaran Iuran & Kotak Infaq Masjid via QRIS 0% tanpa potongan`);
      items.push(
        {
          name: 'Iuran Bulanan Warga (IPL Lengkap)',
          sub: `Keamanan ${formatRp(cfg.security_fee || 75000)} + Sampah ${formatRp(cfg.trash_fee || 35000)} + Kas RT ${formatRp(cfg.kas_fee || 40000)}`,
          price: totalIpl,
          unit: 'bulan',
        },
        {
          name: 'Surat Pengantar RT/RW Resmi',
          sub: 'Domisili, KTP/KK, SKTM, Nikah N1-N4, Izin Keramaian & SKU · Cetak A4 resmi',
          price: 0,
          unit: 'layanan',
        },
        {
          name: `Infaq & Wakaf DKM ${cfg.mosque_name || 'Masjid'}`,
          sub: 'Operasional Masjid, Pembangunan, Santunan Yatim & Tabungan Qurban via QRIS 0%',
          price: 0,
          unit: 'ikhlas',
        }
      );
    } else if (appType === 'petshop') {
      sectionTitle = 'Layanan Grooming, Pet Hotel & Produk Pet Shop';
      ctaVerb = 'Booking Grooming / Hotel via WA';
      const cfg = d.pet_config || {};
      const kennels = d.pet_kennels || [];
      const availKennels = kennels.filter((k) => k.status === 'Tersedia').length;
      highlights.push(`Grooming Profesional · Pet Hotel (${availKennels}/${kennels.length} suite tersedia) · Pakan & Vitamin`);
      highlights.push(`Laporan harian foto & aktivitas anabul via WA · Pembayaran QRIS 0%`);
      items.push(
        {
          name: 'Grooming Lengkap (Basic & Anti Kutu/Jamur)',
          sub: 'Mandi shampoo premium, potong kuku, bersih telinga, blow dry & parfum anabul',
          price: 65000,
          unit: 'sesi',
        },
        {
          name: 'Pet Hotel Suite AC + Laporan Harian WA',
          sub: `Check-out standar ${cfg.hotel_checkout_time || '12:00'} · Cat Suite & Dog VIP Suite ber-AC & CCTV`,
          price: 85000,
          unit: 'malam',
        }
      );
      (d.pet_products || []).slice(0, 4).forEach((p) => {
        items.push({
          name: p.name,
          sub: `${p.category || 'Pet Shop'} · Stok ${Number(p.stock || 0)} ${p.unit || 'pcs'}`,
          price: Number(p.sell_price || 0),
          unit: p.unit || 'pcs',
        });
      });
    } else if (appType === 'umroh') {
      sectionTitle = 'Paket Umroh & Halal Tour Terdekat';
      ctaVerb = 'Daftar / Konsultasi via WA';
      const cfg = d.umroh_config || {};
      const pkgs = (d.umroh_packages || []).filter((k) => k.status !== 'Selesai');
      highlights.push(`${cfg.ppiu_license || 'Penyelenggara Umroh Resmi'} · Pembayaran DP & Cicilan QRIS 0%`);
      highlights.push(`Portal Jamaah mandiri untuk pantau status paspor, visa, jadwal manasik & kwitansi`);
      pkgs.slice(0, 6).forEach((k) => {
        const sisaSeat = Math.max(0, Number(k.quota || 0) - Number(k.booked_count || 0));
        items.push({
          name: `${k.name} (${k.code})`,
          sub: `${k.airline || 'Maskapai Langsung'} · Berangkat ${formatDateID(k.departure_date)} · Sisa ${sisaSeat} seat`,
          price: Number(k.price_quad || 0),
          unit: 'pax (Quad)',
        });
      });
    } else if (appType === 'gereja') {
      sectionTitle = 'Jadwal Ibadah & Warta Jemaat';
      ctaVerb = 'Hubungi Sekretariat / Doa via WA';
      const cfg = d.gereja_config || {};
      const svcs = (d.gereja_services || []).filter((s) => s.status !== 'Selesai');
      highlights.push(`${cfg.denomination || 'Gereja Kristen'} · ${cfg.sunday_schedule || 'Ibadah Raya & Sekolah Minggu'}`);
      highlights.push(`Portal Jemaat Digital: baca Warta Jemaat, kirim Pokok Doa & Persembahan QRIS 0%`);
      svcs.slice(0, 6).forEach((s) => {
        items.push({
          name: `${s.title}`,
          sub: `${formatDateID(s.service_date)} · ${s.service_time || ''} · Firman: ${s.preacher || '-'} · Tema: "${s.theme || '-'}"`,
          price: 0,
          unit: s.location || 'Gedung Gereja',
        });
      });
    }

    return {
      sectionTitle,
      ctaVerb,
      items,
      highlights: highlights.filter(Boolean),
    };
  }

  function renderTenantPublic(root) {
    const requestedSlug = STATE.requestedSubdomain || '';
    const tenant = requestedSlug ? API.getTenantBySubdomain(requestedSlug) : API.getTenant(STATE.tenantId) || API.getTenants()[0];
    if (!tenant) {
      STATE.mode = 'tenant-login';
      renderTenantLogin(root);
      return;
    }

    STATE.tenantId = tenant.id;
    STATE.requestedSubdomain = tenant.subdomain;

    const meta = BUKAS_CONFIG.appMeta[tenant.app_type] || BUKAS_CONFIG.appMeta.sekolah;
    const status = getTenantStatus(tenant);
    const s = tenant.settings || {};
    const hasActiveSession = Boolean(SESSION.tenantUsers[tenant.id]);
    const waPhone = normalizePhone(s.admin_wa || '');
    const waLink = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(`Halo ${tenant.name}, saya melihat halaman resmi ${tenant.subdomain}.mdigi.my.id dan ingin bertanya mengenai layanan/produk Anda.`)}`
      : '';

    PWA.syncManifestForTenant(tenant);
    updateViewSeoMeta({
      view: status.locked ? 'tenant-paywall' : 'tenant-public',
      tenant,
      requestedSubdomain: tenant.subdomain,
    });

    const standaloneCfg = getStandaloneConfig();
    const isWlStandalone = Boolean(standaloneCfg);
    const hidePlatformBrand = Boolean(standaloneCfg && standaloneCfg.white_label !== false);
    const publicHostDisplay = isWlStandalone ? getStandaloneDisplayHost(standaloneCfg) : `${tenant.subdomain}.mdigi.my.id`;

    const safeLogo = sanitizeLogoUrl((isWlStandalone && standaloneCfg.logo_url) || s.logo);
    const logoHtml = safeLogo
      ? `<img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(tenant.name)}" class="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shrink-0" />`
      : `<div class="w-10 h-10 rounded-xl bg-emerald-600 text-white font-display font-extrabold text-sm flex items-center justify-center shrink-0">${escapeHtml(
          tenant.name.slice(0, 2).toUpperCase()
        )}</div>`;

    const isDemoPublic = !isWlStandalone && isDemoTenantSession(tenant);

    const publicHeaderHtml = `
      <header class="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/90">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div class="flex items-center gap-3 min-w-0">
            ${logoHtml}
            <div class="min-w-0">
              <div class="font-display font-extrabold text-sm sm:text-base text-slate-900 truncate">${escapeHtml(tenant.name)}</div>
              <div class="font-mono text-[11px] text-emerald-700 truncate">${escapeHtml(publicHostDisplay)}</div>
            </div>
          </div>

          <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
            ${
              isDemoPublic
                ? `<button type="button" id="tp-back-mdigi-btn" class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap">
                    <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
                    <span class="sm:hidden">mdigi</span>
                    <span class="hidden sm:inline">Kembali ke mdigi.my.id</span>
                  </button>`
                : waLink && !status.locked
                  ? `<a href="${escapeHtml(waLink)}" target="_blank" rel="noopener noreferrer" class="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors whitespace-nowrap">
                      <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                      WhatsApp
                    </a>`
                  : ''
            }
            ${ThemeManager.renderToggleButton()}
            <button type="button" id="tp-admin-auth-btn" class="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors whitespace-nowrap">
              <i data-lucide="${isDemoPublic || hasActiveSession ? 'layout-dashboard' : 'log-in'}" class="w-3.5 h-3.5"></i>
              <span>${isDemoPublic ? 'Dasbor Demo' : hasActiveSession ? 'Masuk Dasbor' : 'Login Admin'}</span>
            </button>
          </div>
        </div>
      </header>
    `;

    const publicFooterHtml = `
      <footer class="border-t border-slate-200 bg-white mt-auto">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div class="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span class="font-semibold text-slate-800">${escapeHtml(tenant.name)}</span>
            <span>·</span>
            <span class="font-mono">${escapeHtml(publicHostDisplay)}</span>
            ${s.operating_hours ? `<span>·</span><span>${escapeHtml(s.operating_hours)}</span>` : ''}
          </div>
          <div class="flex flex-wrap items-center justify-center gap-4">
            ${
              isDemoPublic
                ? `<button type="button" id="tp-footer-login-btn" class="font-semibold text-slate-700 hover:text-emerald-700">Buka Dasbor Demo</button>
                   <button type="button" id="tp-footer-mdigi-btn" class="font-semibold text-orange-700 hover:text-orange-800">Kembali ke mdigi.my.id</button>`
                : `<button type="button" id="tp-footer-login-btn" class="font-semibold text-slate-700 hover:text-emerald-700">Login Staf / Owner (/login)</button>
                   ${hidePlatformBrand ? '' : '<button type="button" id="tp-footer-mdigi-btn" class="text-slate-400 hover:text-slate-700">Ditenagai <strong>mdigi.my.id</strong></button>'}`
            }
          </div>
        </div>
      </footer>
    `;

    // Locked / suspended paywall view for public visitors
    if (status.locked) {
      root.innerHTML = `
        <div class="min-h-screen flex flex-col bg-slate-50">
          ${publicHeaderHtml}
          <main class="flex-1 flex items-center justify-center px-4 py-16">
            <div class="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
              <div class="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                <i data-lucide="clock" class="w-6 h-6"></i>
              </div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Halaman Sementara Tidak Aktif</h1>
              <p class="text-sm text-slate-600 leading-relaxed">
                Layanan halaman publik untuk <strong>${escapeHtml(tenant.name)}</strong> sedang dalam masa pemeliharaan atau menunggu perpanjangan langganan.
              </p>
              <div class="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                <button type="button" id="tp-locked-login-btn" class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                  Login Owner untuk Perpanjang
                </button>
                ${
                  waLink
                    ? `<a href="${escapeHtml(waLink)}" target="_blank" rel="noopener noreferrer" class="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">Hubungi Usaha via WA</a>`
                    : ''
                }
              </div>
            </div>
          </main>
          ${publicFooterHtml}
        </div>
      `;
    } else if (tenant.app_type === 'tokoonline') {
      // Full interactive e-commerce storefront directly on subdomain!
      if (!global.AppTokoOnline) {
        root.innerHTML = UI.renderBrandLoader(`Memuat Etalase ${tenant.name}...`, 'Menyiapkan katalog produk & keranjang belanja');
        const targetId = tenant.id;
        ensureScriptLoaded('app-tokoonline.js').then((ok) => {
          if (ok && STATE.mode === 'tenant-public' && STATE.tenantId === targetId) {
            renderTenantPublic(root);
            refreshIcons();
          }
        });
        return;
      }
      root.innerHTML = `
        <div class="min-h-screen flex flex-col bg-slate-50">
          ${publicHeaderHtml}
          <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
            <div id="tp-tokoonline-storefront"></div>
          </main>
          ${publicFooterHtml}
        </div>
      `;
      const storeMount = document.getElementById('tp-tokoonline-storefront');
      if (storeMount) {
        global.AppTokoOnline.renderEtalaseView(storeMount, tenant, {
          role: 'pembeli',
          onMutate: () => renderTenantPublic(root),
        });
      }
    } else if (tenant.app_type === 'undangan') {
      // Full interactive Wedding / Institutional Digital Invitation directly on subdomain (?to=Nama+Tamu)!
      if (!global.AppUndangan) {
        root.innerHTML = UI.renderBrandLoader(`Memuat Undangan ${tenant.name}...`, 'Menyiapkan halaman undangan digital & RSVP');
        const targetId = tenant.id;
        ensureScriptLoaded('app-undangan.js').then((ok) => {
          if (ok && STATE.mode === 'tenant-public' && STATE.tenantId === targetId) {
            renderTenantPublic(root);
            refreshIcons();
          }
        });
        return;
      }
      root.innerHTML = `
        <div class="min-h-screen flex flex-col bg-slate-50">
          ${publicHeaderHtml}
          <main class="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
            <div id="tp-undangan-public"></div>
          </main>
          ${publicFooterHtml}
        </div>
      `;
      const undanganMount = document.getElementById('tp-undangan-public');
      if (undanganMount) {
        global.AppUndangan.renderPublicInvitation(undanganMount, tenant, {
          onMutate: () => renderTenantPublic(root),
        });
      }
    } else {
      // Clean Public Business Profile + Live Catalog / Service Price List for all other 14 vertical apps
      const catalog = extractPublicCatalogForTenant(tenant);
      const heroImg = (BUKAS_CONFIG.images && (BUKAS_CONFIG.images[tenant.app_type] || BUKAS_CONFIG.images.hero)) || '';
      const publicBio =
        (s.public_bio && s.public_bio.trim()) ||
        `${tenant.name} melayani kebutuhan ${meta.short.toLowerCase()} Anda secara profesional dengan pencatatan transparan dan pembayaran QRIS 0%.`;
      const isEducationPortal = tenant.app_type === 'sekolah' || tenant.app_type === 'pesantren';

      root.innerHTML = `
        <div class="min-h-screen flex flex-col bg-slate-50">
          ${publicHeaderHtml}
          <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8">
            <!-- Hero Profil Usaha -->
            <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
              <div class="grid grid-cols-1 lg:grid-cols-12">
                <div class="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-between gap-6">
                  <div class="space-y-4">
                    <div class="inline-flex items-center gap-2 text-xs font-bold text-emerald-700">
                      <i data-lucide="${escapeHtml(meta.icon || 'store')}" class="w-4 h-4"></i>
                      <span>${escapeHtml(meta.label)} · Halaman Resmi</span>
                    </div>
                    <h1 class="font-display font-extrabold text-2xl sm:text-4xl text-slate-900 tracking-tight leading-tight">
                      ${escapeHtml(tenant.name)}
                    </h1>
                    <p class="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                      ${escapeHtml(publicBio)}
                    </p>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs text-slate-600">
                      ${
                        s.address
                          ? `<div class="flex items-start gap-2"><i data-lucide="map-pin" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i><span>${escapeHtml(s.address)}</span></div>`
                          : ''
                      }
                      <div class="flex items-start gap-2">
                        <i data-lucide="clock" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                        <span>${escapeHtml(s.operating_hours || 'Buka Setiap Hari · Hubungi WA untuk jadwal')}</span>
                      </div>
                      ${
                        s.admin_wa
                          ? `<div class="flex items-start gap-2"><i data-lucide="phone" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i><span class="font-mono">${escapeHtml(s.admin_wa)}</span></div>`
                          : ''
                      }
                      <div class="flex items-start gap-2">
                        <i data-lucide="qr-code" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                        <span>Menerima QRIS Dinamis 0%, Transfer Bank &amp; Tunai</span>
                      </div>
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-3 pt-2">
                    ${
                      waLink
                        ? `<a href="${escapeHtml(waLink)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                            <i data-lucide="message-circle" class="w-4 h-4"></i>
                            ${escapeHtml(catalog.ctaVerb)}
                          </a>`
                        : ''
                    }
                    ${
                      isEducationPortal
                        ? `<button type="button" id="tp-wali-portal-btn" class="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-900 text-sm font-bold hover:bg-cyan-100 transition-colors">
                            <i data-lucide="${tenant.app_type === 'pesantren' ? 'book-marked' : 'graduation-cap'}" class="w-4 h-4 text-cyan-700"></i>
                            ${tenant.app_type === 'pesantren' ? 'Portal Wali Santri (Cek NIS)' : 'Portal Wali Murid (Cek SPP)'}
                          </button>`
                        : ''
                    }
                    ${
                      !PWA.isInstalled()
                        ? `<button type="button" data-pwa-install class="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors">
                            <i data-lucide="smartphone" class="w-4 h-4 text-emerald-600"></i>
                            Pasang di HP
                          </button>`
                        : ''
                    }
                  </div>
                </div>

                <div class="lg:col-span-5 bg-slate-100 relative min-h-[220px] lg:min-h-[320px]">
                  ${
                    heroImg
                      ? `<img src="${escapeHtml(heroImg)}" alt="${escapeHtml(tenant.name)}" decoding="async" fetchpriority="high" class="w-full h-full object-cover" />`
                      : `<div class="w-full h-full flex items-center justify-center text-slate-400"><i data-lucide="${escapeHtml(meta.icon || 'store')}" class="w-16 h-16"></i></div>`
                  }
                </div>
              </div>
            </section>

            ${
              catalog.items.length > 0
                ? `
              <!-- Daftar Layanan / Katalog Harga Publik -->
              <section class="space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h2 class="font-display font-extrabold text-xl text-slate-900">${escapeHtml(catalog.sectionTitle)}</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Harga transparan langsung dari sistem resmi ${escapeHtml(tenant.name)}. Klik layanan untuk langsung pesan via WhatsApp.</p>
                  </div>
                  ${
                    catalog.items.length >= 6
                      ? `<div class="relative w-full sm:w-64">
                          <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                          <input type="search" id="tp-catalog-search" placeholder="Cari layanan atau produk..." class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                        </div>`
                      : ''
                  }
                </div>

                <div id="tp-catalog-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  ${catalog.items
                    .map((item) => {
                      const itemWaText = `Halo ${tenant.name}, saya tertarik dengan *${item.name}* (${formatRp(item.price)}${item.unit}) yang tertera di ${tenant.subdomain}.mdigi.my.id. Mohon infonya ya.`;
                      const itemWaHref = waPhone ? `https://wa.me/${waPhone}?text=${encodeURIComponent(itemWaText)}` : '';
                      return `
                        <div data-tp-item="${escapeHtml((item.name + ' ' + item.sub).toLowerCase())}" class="bg-white rounded-xl border border-slate-200/90 p-5 flex flex-col justify-between gap-4 hover:border-emerald-300 transition-colors">
                          <div>
                            <div class="font-display font-bold text-base text-slate-900 leading-snug">${escapeHtml(item.name)}</div>
                            ${item.sub ? `<div class="text-xs text-slate-500 mt-1">${escapeHtml(item.sub)}</div>` : ''}
                          </div>
                          <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                            <div class="font-mono font-extrabold text-base text-emerald-700 tabular-nums">
                              ${formatRp(item.price)}<span class="text-xs font-sans font-medium text-slate-400">${escapeHtml(item.unit)}</span>
                            </div>
                            ${
                              itemWaHref
                                ? `<a href="${escapeHtml(itemWaHref)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors whitespace-nowrap">
                                    <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                                    ${escapeHtml(catalog.ctaVerb)}
                                  </a>`
                                : ''
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </section>
            `
                : ''
            }

            ${
              catalog.highlights.length > 0
                ? `
              <section class="bg-white rounded-2xl border border-slate-200/90 p-6 space-y-3">
                <h3 class="font-display font-bold text-base text-slate-900">Tim, Fasilitas &amp; Informasi Tambahan</h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs text-slate-700">
                  ${catalog.highlights
                    .map(
                      (h) => `
                    <div class="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0"></i>
                      <span class="font-medium truncate">${escapeHtml(h)}</span>
                    </div>`
                    )
                    .join('')}
                </div>
              </section>
            `
                : ''
            }
          </main>
          ${publicFooterHtml}
        </div>
      `;

      const searchEl = document.getElementById('tp-catalog-search');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          const q = searchEl.value.trim().toLowerCase();
          root.querySelectorAll('[data-tp-item]').forEach((card) => {
            const hay = card.getAttribute('data-tp-item') || '';
            card.classList.toggle('hidden', Boolean(q && !hay.includes(q)));
          });
        });
      }

      const waliBtn = document.getElementById('tp-wali-portal-btn');
      if (waliBtn) {
        waliBtn.addEventListener('click', () => {
          openTenantDemo(tenant.id, 'wali', 'wali');
        });
      }

      root.querySelectorAll('[data-pwa-install]').forEach((btn) => {
        btn.addEventListener('click', () => PWA.promptInstall(tenant));
      });
    }

    // Bind header & footer navigation buttons
    const backMdigiBtn = document.getElementById('tp-back-mdigi-btn');
    if (backMdigiBtn) {
      backMdigiBtn.addEventListener('click', () => returnToMdigiLanding(tenant.id));
    }
    const adminBtn = document.getElementById('tp-admin-auth-btn');
    if (adminBtn) {
      adminBtn.addEventListener('click', () => {
        if (isDemoPublic) {
          openTenantDemo(tenant.id);
        } else if (hasActiveSession) {
          STATE.mode = 'tenant';
          STATE.tenantId = tenant.id;
          STATE.role = SESSION.tenantUsers[tenant.id].role || getDefaultRoleForApp(tenant.app_type);
          ensureValidRoleAndTab(tenant);
          syncUrlForState(false);
          renderAll();
        } else {
          openTenantLogin(tenant.subdomain);
        }
      });
    }
    const lockedLoginBtn = document.getElementById('tp-locked-login-btn');
    if (lockedLoginBtn) {
      lockedLoginBtn.addEventListener('click', () => {
        if (isDemoPublic) openTenantDemo(tenant.id);
        else openTenantLogin(tenant.subdomain);
      });
    }
    const footerLoginBtn = document.getElementById('tp-footer-login-btn');
    if (footerLoginBtn) {
      footerLoginBtn.addEventListener('click', () => {
        if (isDemoPublic) openTenantDemo(tenant.id);
        else openTenantLogin(tenant.subdomain);
      });
    }
    const footerMdigiBtn = document.getElementById('tp-footer-mdigi-btn');
    if (footerMdigiBtn) {
      footerMdigiBtn.addEventListener('click', () => returnToMdigiLanding(tenant.id));
    }
  }

  /* ========================================================================
     5. GLOBAL CONTROLLER & BOOTSTRAP
     ======================================================================== */
  function openTenantDemo(tenantId, optionalRole, optionalTab) {
    const t = API.getTenant(tenantId);
    if (!t) return;
    STATE.mode = 'tenant';
    STATE.tenantId = t.id;
    STATE.requestedSubdomain = t.subdomain;
    STATE.role = optionalRole || getDefaultRoleForApp(t.app_type);
    STATE.activeTab = optionalTab || 'dashboard';
    STATE.mobileNavOpen = false;
    SESSION.tenantUsers[t.id] = {
      id: 'demo-' + t.id,
      username: 'demo@' + t.subdomain + '.mdigi.my.id',
      name: 'Pengguna Demo',
      role: STATE.role,
      isDemo: true,
    };
    ensureValidRoleAndTab(t);
    syncUrlForState(false);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setActiveTab(tabId) {
    STATE.activeTab = tabId;
    STATE.mobileNavOpen = false;
    if (STATE.mode === 'tenant') {
      const root = document.getElementById('app-root');
      if (root) renderTenantWorkspace(root);
    }
  }

  function renderAll() {
    clearLandingBannerTimer();
    ChartRegistry.destroyAll();
    renderSimTopbar();
    const root = document.getElementById('app-root');
    if (!root) return;

    const standaloneCfg = getStandaloneConfig();
    if (standaloneCfg) {
      const seededTenant = ensureStandaloneSeedTenant(standaloneCfg);
      if (seededTenant) {
        STATE.tenantId = seededTenant.id;
        STATE.requestedSubdomain = seededTenant.subdomain;
      }
      if (STATE.mode === 'landing' || STATE.mode === 'superadmin' || STATE.mode === 'platform-login') {
        STATE.mode = 'tenant';
      }

      const savedKey = getSavedStandaloneKeyCompat(standaloneCfg.license_id);
      const activeHost = getStandaloneDisplayHost(standaloneCfg);

      if (!savedKey) {
        renderStandaloneActivationGateCompat(root, standaloneCfg, {
          valid: false,
          code: 'NOT_ACTIVATED',
          message: 'Aplikasi standalone ini belum diaktivasi.',
          savedKey: '',
        });
        return;
      }

      const cacheValid =
        STANDALONE_RUNTIME_CACHE.valid &&
        STANDALONE_RUNTIME_CACHE.licenseId === standaloneCfg.license_id &&
        STANDALONE_RUNTIME_CACHE.key === savedKey &&
        STANDALONE_RUNTIME_CACHE.host === activeHost;

      if (!cacheValid) {
        root.innerHTML = UI.renderBrandLoader(
          `Memverifikasi Lisensi ${standaloneCfg.brand_name || ''}...`,
          'Memeriksa tanda tangan kriptografi ECDSA P-256'
        );
        const ensureWl =
          standaloneCfg.isPreview && !global.AppWhiteLabel
            ? ensureScriptLoaded('app-whitelabel.js')
            : Promise.resolve(true);
        ensureWl.then(() => verifyStandaloneKeyCompat(savedKey, standaloneCfg)).then((res) => {
          if (res && res.valid) {
            STANDALONE_RUNTIME_CACHE.licenseId = standaloneCfg.license_id;
            STANDALONE_RUNTIME_CACHE.key = savedKey;
            STANDALONE_RUNTIME_CACHE.host = activeHost;
            STANDALONE_RUNTIME_CACHE.valid = true;
            STANDALONE_RUNTIME_CACHE.result = res;
            renderAll();
          } else {
            STANDALONE_RUNTIME_CACHE.valid = false;
            STANDALONE_RUNTIME_CACHE.result = res;
            renderStandaloneActivationGateCompat(root, standaloneCfg, Object.assign({ savedKey }, res || {}));
          }
        });
        return;
      }

      if (STATE.mode === 'tenant-public') {
        renderTenantPublic(root);
      } else if (STATE.mode === 'tenant-login') {
        renderTenantLogin(root);
      } else {
        renderTenantWorkspace(root);
      }
      refreshIcons();
      return;
    }

    if (STATE.mode === 'landing') {
      trackLiveVisitOnce('landing:/', { path: '/', title: 'Landing Page Utama mdigi.my.id', isDemo: false });
      renderLandingPage(root);
    } else if (STATE.mode === 'platform-login') {
      renderPlatformLogin(root);
    } else if (STATE.mode === 'superadmin') {
      if (!SESSION.platformUser) {
        STATE.mode = 'platform-login';
        renderPlatformLogin(root);
      } else {
        renderSuperAdmin(root);
      }
    } else if (STATE.mode === 'tenant-public') {
      const pubT = API.getTenant(STATE.tenantId);
      if (pubT) {
        trackLiveVisitOnce('pub:' + pubT.id, {
          path: '/s/' + (pubT.subdomain || pubT.app_type),
          title: 'Halaman Publik ' + pubT.name,
          isDemo: false,
        });
      }
      renderTenantPublic(root);
    } else if (STATE.mode === 'tenant-login') {
      renderTenantLogin(root);
    } else {
      const platformCfg = API.getPlatformConfig();
      const activeTenantSession = SESSION.tenantUsers[STATE.tenantId];
      if (!activeTenantSession && platformCfg.demo_public_enabled === false) {
        STATE.mode = 'tenant-login';
        renderTenantLogin(root);
      } else {
        const demoT = API.getTenant(STATE.tenantId);
        if (demoT) {
          const demoMeta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[demoT.app_type]) || {};
          trackLiveVisitOnce('demo:' + demoT.id, {
            path: '/s/' + (demoT.app_type || demoT.subdomain || 'demo'),
            title: 'Demo ' + (demoMeta.label || demoT.name),
            isDemo: true,
          });
        }
        renderTenantWorkspace(root);
      }
    }
    refreshIcons();
  }

  let LAST_TRACKED_VISIT_KEY = '';
  function trackLiveVisitOnce(key, payload) {
    if (!key || LAST_TRACKED_VISIT_KEY === key) return;
    LAST_TRACKED_VISIT_KEY = key;
    if (API && typeof API.trackPageVisit === 'function') {
      API.trackPageVisit(payload);
    }
  }

  global.BukasApp = {
    state: STATE,
    pwa: PWA,
    renderAll,
    openTenantDemo,
    openTenantPublic,
    openTenantLogin,
    returnToLanding: returnToMdigiLanding,
    openPlatformAdmin,
    setActiveTab,
    getActiveActor() {
      const tu = STATE.tenantId && SESSION.tenantUsers ? SESSION.tenantUsers[STATE.tenantId] : null;
      return {
        name: (tu && tu.name) || (SESSION.platformAdmin ? 'Super Admin' : 'Admin'),
        role: (tu && tu.role) || STATE.role || 'admin',
      };
    },
    updateSeoMeta: updateViewSeoMeta,
    syncSeoMeta,
    startStandalonePreview,
    exitStandalonePreview,
    openSuperAdmin() {
      openPlatformAdmin();
    },
    openLanding() {
      if (isStandaloneMode()) return;
      STATE.mode = 'landing';
      STATE.requestedSubdomain = '';
      syncUrlForState(false);
      renderAll();
    },
  };

  window.addEventListener('popstate', () => {
    resolveRouteFromLocation();
    renderAll();
  });

  function renderFatalFallback(err) {
    const root = document.getElementById('app-root');
    if (!root) return;
    const msg = escapeHtml((err && err.message) || 'Terjadi kendala saat memuat tampilan.');
    root.innerHTML = `
      <div class="min-h-screen flex items-center justify-center p-6 bg-slate-50">
        <div class="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-7 text-center space-y-4">
          <h1 class="font-display font-extrabold text-lg text-slate-900">Gagal Memuat Halaman</h1>
          <p class="text-xs text-slate-600 leading-relaxed">${msg}</p>
          <div class="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button type="button" id="fatal-reload-btn" class="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">Muat Ulang</button>
            <button type="button" id="fatal-reset-btn" class="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50">Reset Data Lokal</button>
          </div>
        </div>
      </div>
    `;
    const reloadBtn = document.getElementById('fatal-reload-btn');
    if (reloadBtn) reloadBtn.addEventListener('click', () => window.location.reload());
    const resetBtn = document.getElementById('fatal-reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        try {
          API.resetDemo();
        } catch (e) {}
        window.location.reload();
      });
    }
  }

  let HAS_BOOTSTRAPPED = false;
  async function bootstrapApp() {
    if (HAS_BOOTSTRAPPED) return;
    HAS_BOOTSTRAPPED = true;
    try {
      API.init();
      PWA.init();
      try {
        const params = new URLSearchParams(window.location.search);
        const refParam = (params.get('ref') || '').trim().toUpperCase();
        if (refParam) {
          const matched = API.trackAffiliateClick(refParam);
          if (matched) {
            STATE.activeRefCode = matched.code;
          }
        }
        const qParam = (params.get('q') || '').trim();
        if (qParam) STATE.landingSearch = qParam;
        const catParam = (params.get('cat') || '').trim().toLowerCase();
        if (['all', 'perkantoran', 'jasa', 'kesehatan', 'retail', 'pendidikan'].includes(catParam)) {
          STATE.landingCategory = catParam;
        }
        const modeParam = (params.get('mode') || '').trim().toLowerCase();
        if (modeParam === 'buyout' || modeParam === 'annual' || modeParam === 'monthly') {
          STATE.pricingMode = modeParam;
          STATE.pricingAnnual = modeParam === 'annual';
        }
      } catch (e) {}

      const currentPath = String(window.location.pathname || '/').toLowerCase();
      const currentSearch = String(window.location.search || '').toLowerCase();
      const isAuthPortalRoute =
        /^\/(admin|login)(\/|$)/.test(currentPath) ||
        /^\/s\/[^/]+/.test(currentPath) ||
        /[?&](view=(admin|superadmin|login)|s=)/.test(currentSearch);

      if (isAuthPortalRoute && window.CloudSync && typeof window.CloudSync.bootstrap === 'function') {
        const root = document.getElementById('app-root');
        if (root) {
          root.innerHTML = `
            <div class="min-h-screen flex items-center justify-center bg-slate-50 px-4">
              <div class="flex flex-col items-center gap-3 text-slate-600">
                <div class="w-8 h-8 rounded-full border-2 border-slate-200 border-t-cyan-600 animate-spin"></div>
                <p class="text-xs font-semibold">Memeriksa status akun di server...</p>
              </div>
            </div>
          `;
        }
        await Promise.race([
          window.CloudSync.bootstrap(),
          new Promise((resolve) => setTimeout(() => resolve({ mode: 'timeout' }), 3000)),
        ]);
        resolveRouteFromLocation();
        renderAll();
      } else {
        resolveRouteFromLocation();
        renderAll();
        // Hydrate dari MySQL cPanel secara non-blocking agar landing page tetap instan
        if (window.CloudSync && typeof window.CloudSync.bootstrap === 'function') {
          window.CloudSync.bootstrap().then((info) => {
            if (info && info.mode === 'mysql') {
              resolveRouteFromLocation();
              renderAll();
            }
          });
        }
      }

      // Gently pre-warm shared analytics suite during browser idle time without blocking first paint
      if (STATE.mode === 'landing' && !window.EnterpriseSuite) {
        const prewarm = () => {
          ensureScriptLoaded('app-enterprise.js');
        };
        if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(prewarm, { timeout: 3000 });
        } else {
          setTimeout(prewarm, 2500);
        }
      }
    } catch (err) {
      console.error('mdigi bootstrap error:', err);
      renderFatalFallback(err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapApp);
  } else {
    bootstrapApp();
  }
})(window);
