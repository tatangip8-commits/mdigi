/* ==========================================================================
   mdigi.my.id — main.js
   Controller Utama Aplikasi Multi-App & Multi-Tenant SaaS:
   - Sticky Simulation Top Bar (Pengalih Mode, Pemilih Tenant & Peran, Reset Data)
   - Bagian A: Landing Page Pengabdian Masyarakat mdigi.my.id (Hero, 28 Katalog App,
     Kontribusi Sukarela 1 Bulan & Beli Putus White-Label, Modal Order WA, FAQ)
   - Bagian B: Panel Super Admin Owner (Manajemen Tenant 1-Klik, Lisensi,
     Modal Tambah Tenant Baru)
   - Workspace Tenant Multi-App (Sidebar, Banner Masa Tenggang <= 5 Hari,
     Layar Kunci Perpanjangan Sukarela + QRIS Dinamis Owner mdigi.my.id)
   ========================================================================== */

(function (global) {
  'use strict';

  const STATE = {
    mode: 'landing', // 'landing' | 'article' | 'platform-login' | 'superadmin' | 'tenant-login' | 'tenant'
    tenantId: 'tenant-sdit-alhikmah',
    requestedSubdomain: '',
    articleSlug: '',
    role: 'bendahara',
    activeTab: 'dashboard',
    pricingApp: 'sekolah',
    pricingAnnual: false,
    pricingMode: 'monthly', // 'monthly' (sukarela 1 bulan) | 'buyout'
    openFaqIndex: -1,
    landingCategory: 'all', // 'all' | 'kesehatan' | 'retail' | 'pendidikan'
    landingArticleCat: 'all',
    landingArticlesExpanded: false,
    landingSearch: '',
    landingBannerIndex: 0,
    superAdminTab: 'overview', // 'overview' | 'visitors' | 'tenants' | 'licenses' | 'articles' | 'catalog' | 'platform' | 'roles' | 'system'
    platformRole: 'owner', // 'owner' | 'admin_ops' | 'finance'
    saRoleScope: 'platform',
    superAdminFilter: 'all',
    superAdminSearch: '',
    saArticleSearch: '',
    inboxSearch: '',
    superAdminMobileNavOpen: false,
    mobileNavOpen: false,
    landingMobileMenuOpen: false,
    affiliateTab: 'register', // 'register' | 'login'
    affiliateDashTab: 'overview', // 'overview' | 'commissions' | 'orders' | 'profile'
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
    affiliateUser: null, // { id, name, username, code, status, ... } (in-memory only)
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
      const qSub = AuthUtil.validateSubdomainSlug(params.get('subdomain') || params.get('sub') || params.get('s') || '');
      if (qSub) return qSub;
      const path = stripBasePath(window.location.pathname).replace(/\/+$/, '');
      const m = path.match(/^\/(?:s|subdomain|tenant)\/([a-z0-9-]+)(?:\/login)?$/i);
      if (m && m[1]) {
        return AuthUtil.validateSubdomainSlug(m[1]);
      }
    } catch (e) {}
    return '';
  }

  function detectDemoAppFromLocation() {
    try {
      const params = new URLSearchParams(window.location.search);
      const qDemo = String(params.get('demo') || '').trim().toLowerCase();
      if (qDemo && BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[qDemo]) {
        return qDemo;
      }
      const path = stripBasePath(window.location.pathname).replace(/\/+$/, '');
      const m = path.match(/^\/demo\/([a-z0-9_-]+)$/i);
      if (m && m[1]) {
        const slug = String(m[1]).trim().toLowerCase();
        if (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[slug]) {
          return slug;
        }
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
              <h1 class="font-display font-extrabold text-lg sm:text-xl text-slate-900 break-words leading-snug">${escapeHtml(brandName)}</h1>
              <p class="text-xs text-slate-500 mt-0.5">Edisi Standalone · ${escapeHtml(meta.short)}</p>
            </div>
          </div>
          <div class="p-6 space-y-5">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <div class="text-[11px] text-slate-500">ID Lisensi Paket</div>
                <div class="font-mono font-bold text-slate-900 mt-0.5 break-all">${escapeHtml(cfg.license_id || '-')}</div>
              </div>
              <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <div class="text-[11px] text-slate-500">Domain Terdeteksi</div>
                <div class="font-mono font-bold text-emerald-700 mt-0.5 break-all">${escapeHtml(detectedHost)}</div>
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
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono">
            <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80"><div class="font-sans text-[10px] text-slate-500">ID Lisensi</div><div class="font-bold text-slate-900 break-all mt-0.5">${escapeHtml(payload.id || cfg.license_id || '-')}</div></div>
            <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80"><div class="font-sans text-[10px] text-slate-500">Domain Terikat</div><div class="font-bold text-emerald-700 break-all mt-0.5">${escapeHtml(payload.dom || cfg.domain || '-')}</div></div>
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
      } else if (STATE.mode === 'affiliate') {
        targetUrl = base + '/affiliate';
      } else if (STATE.mode === 'article' && STATE.articleSlug) {
        targetUrl = base + '/?artikel=' + encodeURIComponent(STATE.articleSlug);
      } else if (STATE.mode === 'tenant-public' || STATE.mode === 'tenant-login' || STATE.mode === 'tenant') {
        const activeT = API.getTenant(STATE.tenantId);
        const sub = STATE.requestedSubdomain || (activeT && activeT.subdomain) || '';
        if (hostSub) {
          targetUrl = base + (STATE.mode === 'tenant-login' ? '/login' : '/');
        } else if (STATE.mode === 'tenant' && activeT && activeT._isDemoSandbox && activeT.app_type) {
          targetUrl = base + '/?demo=' + encodeURIComponent(activeT.app_type);
        } else if (sub) {
          targetUrl =
            base +
            '/?subdomain=' +
            encodeURIComponent(sub) +
            (STATE.mode === 'tenant-login' ? '&login=1' : '');
        }
      } else {
        targetUrl = base + '/';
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

    const demoAppKey = detectDemoAppFromLocation();
    if (demoAppKey) {
      const platform = API.getPlatformConfig();
      if (platform.demo_public_enabled !== false) {
        const demoTenant = API.getDemoSandboxTenantByApp(demoAppKey);
        if (demoTenant) {
          const demoRole = getDefaultRoleForApp(demoTenant.app_type);
          STATE.tenantId = demoTenant.id;
          STATE.requestedSubdomain = demoTenant.subdomain;
          SESSION.tenantUsers[demoTenant.id] = {
            id: 'demo-' + demoTenant.id,
            username: 'demo@' + demoTenant.subdomain + '.mdigi.my.id',
            name: 'Pengguna Demo',
            role: demoRole,
            isDemo: true,
          };
          STATE.role = demoRole;
          STATE.mode = 'tenant';
          ensureValidRoleAndTab(demoTenant);
          return;
        }
      }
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

    if (isAffiliatePathFromLocation()) {
      STATE.mode = 'affiliate';
      return;
    }

    const detectedSlug = detectArticleSlugFromLocation();
    if (detectedSlug) {
      STATE.articleSlug = detectedSlug;
      STATE.mode = 'article';
      return;
    }

    STATE.articleSlug = '';
    STATE.mode = 'landing';
  }

  function isAffiliatePathFromLocation() {
    try {
      const cleanPath = stripBasePath(window.location.pathname).replace(/\/+$/, '').toLowerCase();
      if (/^\/(affiliate|mitra)(\/|$)/.test(cleanPath)) return true;
      const params = new URLSearchParams(window.location.search);
      if (params.get('affiliate') === '1') return true;
      const pageParam = String(params.get('page') || params.get('mode') || '').trim().toLowerCase();
      if (pageParam === 'affiliate' || pageParam === 'mitra') return true;
    } catch (e) {}
    return false;
  }

  function openAffiliatePortal(tab) {
    if (isStandaloneMode()) return;
    if (tab === 'login' || tab === 'register') STATE.affiliateTab = tab;
    STATE.mode = 'affiliate';
    syncUrlForState(false);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function detectArticleSlugFromLocation() {
    try {
      const params = new URLSearchParams(window.location.search);
      const qSlug = String(params.get('artikel') || params.get('article') || '').trim().toLowerCase();
      if (qSlug) return qSlug;
      const cleanPath = stripBasePath(window.location.pathname).replace(/\/+$/, '');
      const match = cleanPath.match(/^\/artikel\/([a-z0-9-]+)$/i);
      if (match && match[1]) return match[1].toLowerCase();
    } catch (e) {}
    return '';
  }

  function openArticlePage(slug, pushHistory) {
    if (isStandaloneMode()) return;
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) return;
    STATE.articleSlug = cleanSlug;
    STATE.requestedSubdomain = '';
    STATE.mode = 'article';
    STATE.mobileNavOpen = false;
    STATE.landingMobileMenuOpen = false;
    if (pushHistory !== false) syncUrlForState(false);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    article = null,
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

    if (view === 'article' && article) {
      const origin = seoCfg.defaultOrigin || 'https://mdigi.my.id';
      const articleUrl = `${origin}/?artikel=${encodeURIComponent(article.slug)}`;
      const coverKey = article.related_app && BUKAS_CONFIG.images && BUKAS_CONFIG.images[article.related_app] ? article.related_app : 'heroShowcase';
      const coverAbs =
        article.cover_image && /^https?:\/\//i.test(article.cover_image)
          ? article.cover_image
          : resolveAbsoluteSeoImage(coverKey);
      const isTechGuide = article.category === 'troubleshooting';
      const plainWords = String(article.content || '').replace(/```[\s\S]*?```/g, ' ').replace(/[#*`_\-\n]+/g, ' ').trim();
      const wordCount = plainWords ? plainWords.split(/\s+/).filter(Boolean).length : 0;
      const catLabelForSchema = getArticleCategoryLabel(article.category);
      const articleSchema = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': isTechGuide ? 'TechArticle' : 'Article',
            headline: article.title,
            description: trimSeoText(article.excerpt || article.title, 160),
            articleSection: catLabelForSchema,
            image: [coverAbs],
            datePublished: article.published_at || new Date().toISOString().slice(0, 10),
            dateModified: (article.updated_at && String(article.updated_at).slice(0, 10)) || article.published_at || new Date().toISOString().slice(0, 10),
            inLanguage: 'id-ID',
            wordCount: wordCount > 0 ? wordCount : undefined,
            keywords: article.seo_keywords || undefined,
            author: {
              '@type': 'Organization',
              name: article.author_name || 'Tim Teknis mdigi.my.id',
              url: origin,
            },
            publisher: {
              '@type': 'Organization',
              name: siteName,
              url: origin,
              logo: {
                '@type': 'ImageObject',
                url: `${origin}/pwa-512x512.png`,
              },
            },
            mainEntityOfPage: {
              '@type': 'WebPage',
              '@id': articleUrl,
            },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'Beranda',
                item: `${origin}/`,
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Artikel & Panduan',
                item: `${origin}/#artikel-panduan`,
              },
              {
                '@type': 'ListItem',
                position: 3,
                name: catLabelForSchema,
                item: `${origin}/#artikel-panduan`,
              },
              {
                '@type': 'ListItem',
                position: 4,
                name: article.title,
                item: articleUrl,
              },
            ],
          },
        ],
      };
      syncSeoMeta({
        title: `${article.title} — ${siteName}`,
        description: article.excerpt || article.title,
        keywords: article.seo_keywords || (viewsCfg.landing && viewsCfg.landing.keywords) || '',
        canonical: articleUrl,
        robots: seoCfg.defaultRobots,
        ogType: 'article',
        image: coverAbs,
        imageAlt: article.title,
        siteName,
        jsonLd: articleSchema,
      });
      return;
    }

    if (view === 'landing') {
      const baseView = viewsCfg.landing || {};
      let requestedAppKey = '';
      try {
        const sp = new URLSearchParams(window.location.search || '');
        const candidate = String(sp.get('app') || '').trim().toLowerCase();
        if (candidate && BUKAS_CONFIG && BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[candidate]) {
          requestedAppKey = candidate;
        }
      } catch (_e) {
        requestedAppKey = '';
      }
      if (requestedAppKey) {
        const appMeta = BUKAS_CONFIG.appMeta[requestedAppKey];
        const appSeo = appsCfg[requestedAppKey] || {};
        const origin = resolveSeoOrigin();
        const appCanonical = `${origin}${getAppBasePath()}/?app=${encodeURIComponent(requestedAppKey)}`;
        syncSeoMeta({
          title: appSeo.defaultTitle || `${appMeta.label} Gratis Coba — ${siteName}`,
          description: trimSeoText(`Demo GRATIS & fitur lengkap ${appMeta.label}. ${appMeta.tagline || ''}`, 160),
          keywords: appSeo.keywords || baseView.keywords,
          canonical: appCanonical,
          robots: baseView.robots || seoCfg.defaultRobots,
          ogType: 'website',
          image: appSeo.imageKey || requestedAppKey,
          imageAlt: `${appMeta.label} — Demo Gratis di ${siteName}`,
          siteName,
          jsonLd: null,
        });
        return;
      }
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
    const pZiswaf = getAppPrice('ziswaf', platform);
    const pPamsimas = getAppPrice('pamsimas', platform);
    const pBrilink = getAppPrice('brilink', platform);
    const pBanksampah = getAppPrice('banksampah', platform);
    const pCatering = getAppPrice('catering', platform);
    const pKontraktor = getAppPrice('kontraktor', platform);
    const pGalongas = getAppPrice('galongas', platform);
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
      pZiswaf,
      pPamsimas,
      pBrilink,
      pBanksampah,
      pCatering,
      pKontraktor,
      pGalongas,
      pToko,
      pBengkel,
      pPercetakan,
      pLaundry,
      pApotek,
      pKlinik
    );
    return [
      {
        id: 'wa',
        label: 'WhatsApp / Status WA',
        badge: 'Berbagi Kebaikan',
        text:
          `Masih catat kasir, pembukuan UMKM, PAMSIMAS air desa, Agen BRILink, Bank Sampah, Catering PO, Kontraktor RAB, Depot Galon/Gas, sekolah, pesantren, ZISWAF/LAZ, masjid, gereja, klinik, atau kost secara manual? 😊\n\n` +
          `Ada *mdigi.my.id* — 36 aplikasi siap pakai yang dibangun dengan niat *pengabdian masyarakat*.\n` +
          `✅ Biaya berlangganan aplikasi *sukarela / seikhlasnya* tiap 1 bulan (murni patungan perawatan website & server)\n` +
          `✅ QRIS Dinamis *0% potongan* (uang 100% langsung masuk rekening usaha/lembaga sendiri)\n` +
          `✅ Cetak struk Bluetooth 58mm, laporan A4, kirim nota & tagihan langsung via WA\n` +
          `✅ Tersedia juga opsi Beli Putus White-Label (domain & merek sendiri)\n\n` +
          `👇 Coba Demo Gratis 36 aplikasi langsung tanpa login:\n${shareUrl}`,
      },
      {
        id: 'fb',
        label: 'Facebook / Grup UMKM',
        badge: 'Cocok Share ke Grup',
        text:
          `[INFO BERMANFAAT: 36 APLIKASI UMKM, WEB PROFIL PERUSAHAAN, PAMSIMAS, BRILINK, BANK SAMPAH, CATERING, KONTRAKTOR, GALON/GAS, ZISWAF/LAZ & SEKOLAH — KONTRIBUSI SUKARELA]\n\n` +
          `Untuk rekan-rekan pelaku UMKM, agen BRILink, pengurus PAMSIMAS/HIPPAM, Bank Sampah, usaha catering, kontraktor, depot galon/gas, amil ZISWAF/LAZ, pengurus RT/RW, DKM masjid, gereja, sekolah, pesantren, klinik, atau kost yang ingin pembukuannya makin rapi tanpa terbebani biaya aplikasi mahal:\n\n` +
          `mdigi.my.id menyediakan 36 aplikasi web siap pakai (ringan di HP Android/iPhone & laptop) dengan niat pengabdian masyarakat:\n` +
          `• Biaya berlangganan aplikasi: Sukarela / Seikhlasnya tiap 1 bulan sekali untuk perawatan server & website\n` +
          `• Opsi Beli Putus White-Label: 1x bayar lisensi tetap untuk domain & merek sendiri\n` +
          `• QRIS Dinamis 0% potongan — uang langsung masuk rekening sendiri\n` +
          `• Support printer Bluetooth 58mm, cetak A4 & kirim nota/tagihan ke WhatsApp\n` +
          `• Bisa langsung tes DEMO GRATIS sekarang tanpa login!\n\n` +
          `Cek & coba demonya di sini:\n${shareUrl}`,
      },
      {
        id: 'ig',
        label: 'Instagram / Threads',
        badge: 'Caption Feed & Reels',
        text:
          `36 aplikasi UMKM, Web Profil Perusahaan, PAMSIMAS, Agen BRILink, Bank Sampah, Catering PO, Kontraktor RAB, Depot Galon/Gas, ZISWAF & LAZ, sekolah, pesantren, klinik & kost — kontribusi sukarela / seikhlasnya tiap 1 bulan untuk perawatan server! 🌱\n\n` +
          `Dibangun dari niat pengabdian masyarakat agar usaha kecil dan lembaga makin rapi tanpa terbebani biaya langganan mahal. Sudah QRIS 0% potongan & bisa cetak struk Bluetooth.\n\n` +
          `Coba Demo Gratis tanpa login di 👉 ${shareUrl}\n\n` +
          `#pengabdianmasyarakat #aplikasikasir #umkmindonesia #aplikasiumkm #mdigi`,
      },
      {
        id: 'x',
        label: 'X / Telegram',
        badge: 'Ringkas & Padat',
        text:
          `36 aplikasi kasir POS, Web Profil Perusahaan, PAMSIMAS, BRILink, Bank Sampah, Catering PO, Kontraktor RAB, Depot Galon/Gas, ZISWAF/LAZ, sekolah, klinik & kost dengan skema kontribusi sukarela/seikhlasnya tiap 1 bulan (QRIS 0%). Coba demo gratis 👉 ${shareUrl}`,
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
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <a id="share-direct-wa" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors whitespace-nowrap">
                <i data-lucide="message-circle" class="w-3.5 h-3.5 shrink-0"></i>
                <span>WhatsApp</span>
              </a>
              <a id="share-direct-fb" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold hover:bg-blue-100 transition-colors whitespace-nowrap">
                <i data-lucide="facebook" class="w-3.5 h-3.5 shrink-0"></i>
                <span>Facebook</span>
              </a>
              <a id="share-direct-tg" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-800 text-xs font-bold hover:bg-cyan-100 transition-colors whitespace-nowrap">
                <i data-lucide="send" class="w-3.5 h-3.5 shrink-0"></i>
                <span>Telegram</span>
              </a>
              <a id="share-direct-x" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-200 transition-colors whitespace-nowrap">
                <i data-lucide="at-sign" class="w-3.5 h-3.5 shrink-0"></i>
                <span>X / Twitter</span>
              </a>
              <a id="share-direct-threads" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs font-bold hover:bg-slate-800 transition-colors whitespace-nowrap">
                <i data-lucide="hash" class="w-3.5 h-3.5 shrink-0"></i>
                <span>Threads</span>
              </a>
              <a id="share-direct-li" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold hover:bg-sky-100 transition-colors whitespace-nowrap">
                <i data-lucide="linkedin" class="w-3.5 h-3.5 shrink-0"></i>
                <span>LinkedIn</span>
              </a>
            </div>
          </div>

          <button type="button" onclick="UI.closeModal()" class="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 text-xs sm:text-sm font-semibold hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap">
            <i data-lucide="x" class="w-4 h-4 shrink-0"></i>
            <span>Tutup</span>
          </button>
        </div>
      </div>
    `);

    const ta = document.getElementById('share-caption-textarea');
    const badgeEl = document.getElementById('share-preset-badge');
    const waLink = document.getElementById('share-direct-wa');
    const fbLink = document.getElementById('share-direct-fb');
    const xLink = document.getElementById('share-direct-x');
    const tgLink = document.getElementById('share-direct-tg');
    const threadsLink = document.getElementById('share-direct-threads');
    const liLink = document.getElementById('share-direct-li');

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
      if (threadsLink) {
        const threadsText = currentText.length > 480 ? presets[3].text : currentText;
        threadsLink.href = 'https://www.threads.net/intent/post?text=' + encodeURIComponent(threadsText);
      }
      if (liLink) {
        liLink.href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(shareUrl);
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
            title: '36 Aplikasi UMKM, Web Profil Perusahaan & Lembaga (Demo Gratis & Sukarela) — mdigi.my.id',
            text: ta ? ta.value : presets[0].text,
            url: shareUrl,
          })
          .catch(() => {});
      });
    }
    refreshIcons();
  }

  function getAppShareUrl(appKey, tenant, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const standaloneCfg = getStandaloneConfig();
    if (standaloneCfg) {
      try {
        if (typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.origin)) {
          return window.location.origin + '/';
        }
      } catch (e) {}
      return 'https://' + getStandaloneDisplayHost(standaloneCfg) + '/';
    }

    const base = getPublicShareUrl();
    if (tenant && opts.shareTenantPublic && !isDemoTenantSession(tenant) && tenant.subdomain) {
      return `${base}?subdomain=${encodeURIComponent(tenant.subdomain)}`;
    }
    const safeKey = String(appKey || (tenant && tenant.app_type) || 'sekolah');
    const platform = API.getPlatformConfig();
    const demoEnabled = platform.demo_public_enabled !== false;
    if (opts.shareMode === 'detail' || !demoEnabled) {
      return `${base}?app=${encodeURIComponent(safeKey)}`;
    }
    return `${base}?demo=${encodeURIComponent(safeKey)}`;
  }

  function buildAppSharePresets(appKey, tenant, shareUrl, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const standaloneCfg = getStandaloneConfig();
    const isWl = Boolean(standaloneCfg);
    const meta = BUKAS_CONFIG.appMeta[appKey] || BUKAS_CONFIG.appMeta.sekolah;
    const plan = BUKAS_CONFIG.pricing[appKey] || BUKAS_CONFIG.pricing.sekolah;
    const topFeatures = (plan && Array.isArray(plan.features) ? plan.features : []).slice(0, 4);
    const featureBullets = topFeatures.map((f) => `✅ ${f}`).join('\n');
    const featureDots = topFeatures.map((f) => `• ${f}`).join('\n');
    const cleanTag = String(appKey || 'aplikasi').replace(/[^a-z0-9]/gi, '').toLowerCase();

    // Mode 1: White-Label Standalone atau Halaman Bisnis Pelanggan Aktif
    if (isWl || (tenant && opts.shareTenantPublic && !isDemoTenantSession(tenant))) {
      const brandName = (isWl && standaloneCfg.brand_name) || (tenant && tenant.name) || meta.label;
      const s = (tenant && tenant.settings) || {};
      const bio =
        (s.public_bio && s.public_bio.trim()) ||
        `${brandName} melayani kebutuhan ${String(meta.short || 'layanan').toLowerCase()} secara profesional, transparan, dan mendukung pembayaran QRIS 0%.`;
      const extraLines = [
        s.address ? `📍 Alamat: ${s.address}` : '',
        s.operating_hours ? `🕒 Jam Layanan: ${s.operating_hours}` : '',
        s.admin_wa ? `📞 WhatsApp: ${s.admin_wa}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      return [
        {
          id: 'wa',
          label: 'WhatsApp / Status WA',
          badge: 'Siap Kirim ke Pelanggan',
          text:
            `*${brandName}*\n${bio}\n\n` +
            (extraLines ? `${extraLines}\n\n` : '') +
            `👉 Kunjungi portal & layanan kami di sini:\n${shareUrl}`,
        },
        {
          id: 'fb',
          label: 'Facebook / Grup',
          badge: 'Cocok untuk Postingan',
          text:
            `${brandName} — ${meta.short}\n\n${bio}\n\n` +
            (extraLines ? `${extraLines}\n\n` : '') +
            `Informasi lengkap & layanan online:\n${shareUrl}`,
        },
        {
          id: 'ig',
          label: 'Instagram / Threads',
          badge: 'Caption Feed & Story',
          text:
            `${brandName} ✨\n${bio}\n\n` +
            `Cek layanan & info lengkap di 👉 ${shareUrl}\n\n` +
            `#${cleanTag} #layanandigital #umkmindonesia`,
        },
        {
          id: 'x',
          label: 'X / Telegram',
          badge: 'Ringkas & Padat',
          text: `${brandName} — ${bio.slice(0, 140)} 👉 ${shareUrl}`,
        },
      ];
    }

    // Mode 2: Berbagi Aplikasi Spesifik (Langsung ke Demo Aplikasi atau Detail Fitur)
    const appTitle = String(meta.label || 'Aplikasi UMKM').replace(/^mdigi\s+/i, 'Aplikasi ');
    const audience = (plan && plan.audience) || `Untuk ${meta.short}`;
    const shortSummary = topFeatures[0] || meta.short || 'Aplikasi kasir & pembukuan siap pakai';
    const isDirectDemo = opts.shareMode !== 'detail';
    const ctaWa = isDirectDemo
      ? `👉 Buka langsung *${appTitle}* (Demo Gratis tanpa login):\n${shareUrl}`
      : `👉 Lihat detail lengkap fitur *${appTitle}* di sini:\n${shareUrl}`;
    const ctaFb = isDirectDemo
      ? `Buka langsung aplikasi & coba demo gratis tanpa login:\n${shareUrl}`
      : `Cek detail fitur & harga aplikasi ini:\n${shareUrl}`;
    const ctaIg = isDirectDemo
      ? `Buka langsung demo gratis 👉 ${shareUrl}`
      : `Cek detail fitur lengkap 👉 ${shareUrl}`;

    return [
      {
        id: 'wa',
        label: 'WhatsApp / Status WA',
        badge: 'Rekomendasi WA & Grup',
        text:
          `Rekomendasi *${appTitle}* (${audience}) 👇\n\n` +
          `${featureBullets}\n\n` +
          `🌱 Program pengabdian masyarakat: berlangganan aplikasi dengan *kontribusi sukarela / seikhlasnya* per 1 bulan untuk perawatan server, atau opsi *Beli Putus White-Label* domain sendiri.\n\n` +
          ctaWa,
      },
      {
        id: 'fb',
        label: 'Facebook / Grup',
        badge: 'Cocok Share ke Grup',
        text:
          `[REKOMENDASI APLIKASI: ${appTitle.toUpperCase()}]\n` +
          `${audience}\n\n` +
          `Fitur unggulan yang sudah siap pakai di HP & laptop:\n${featureDots}\n\n` +
          `• Berlangganan aplikasi: Kontribusi Sukarela / Seikhlasnya tiap 1 bulan (pengabdian masyarakat untuk perawatan server)\n` +
          `• Opsi Beli Putus White-Label: 1x bayar untuk domain & merek sendiri\n` +
          `• QRIS Dinamis 0% potongan & cetak struk Bluetooth 58mm / A4\n\n` +
          ctaFb,
      },
      {
        id: 'ig',
        label: 'Instagram / Threads',
        badge: 'Caption Feed & Reels',
        text:
          `Butuh ${appTitle}? Sekarang makin mudah & ringan di HP! ✨\n\n` +
          `${featureBullets}\n\n` +
          `Dibangun dari niat pengabdian masyarakat — kontribusi sukarela tiap 1 bulan untuk perawatan server, atau beli putus white-label.\n\n` +
          `${ctaIg}\n\n` +
          `#${cleanTag} #aplikasiumkm #mdigi #pengabdianmasyarakat #qris`,
      },
      {
        id: 'x',
        label: 'X / Telegram',
        badge: 'Ringkas & Padat',
        text: `${appTitle}: ${shortSummary.slice(0, 120)}. Kontribusi sukarela / 1 bln & QRIS 0%. Buka langsung 👉 ${shareUrl}`,
      },
    ];
  }

  function openShareAppModal(appKey, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const tenant = opts.tenant || null;
    const resolvedKey = appKey || (tenant && tenant.app_type) || 'sekolah';
    const meta = BUKAS_CONFIG.appMeta[resolvedKey] || BUKAS_CONFIG.appMeta.sekolah;
    const standaloneCfg = getStandaloneConfig();
    const isWl = Boolean(standaloneCfg);
    const isCustomerTenant = Boolean(tenant && !isDemoTenantSession(tenant));
    const platform = API.getPlatformConfig();
    const demoEnabled = platform.demo_public_enabled !== false;

    let shareTargetMode =
      opts.defaultTarget ||
      (isWl || (isCustomerTenant && opts.fromPublic) ? 'tenant' : demoEnabled ? 'demo' : 'detail');

    const renderShareDialog = () => {
      const shareTenantPublic = isWl || (isCustomerTenant && shareTargetMode === 'tenant');
      const shareMode = shareTargetMode === 'detail' || !demoEnabled ? 'detail' : 'demo';
      const shareUrl = getAppShareUrl(resolvedKey, tenant, { shareTenantPublic, shareMode });
      const presets = buildAppSharePresets(resolvedKey, tenant, shareUrl, { shareTenantPublic, shareMode });
      let activePresetId = presets[0].id;
      const modalTitle = isWl
        ? `Bagikan ${standaloneCfg.brand_name || (tenant && tenant.name) || meta.label}`
        : shareTenantPublic && tenant
          ? `Bagikan ${tenant.name}`
          : `Bagikan ${meta.label}`;
      const modalSubtitle = isWl || shareTenantPublic
        ? 'Bagikan link halaman resmi & informasi layanan ke WhatsApp atau media sosial.'
        : shareMode === 'demo'
          ? `Link langsung membuka aplikasi ${meta.label} (Demo Gratis tanpa login) — siap kirim ke WhatsApp & sosmed.`
          : `Link langsung menuju detail fitur & harga khusus ${meta.label}.`;

      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
          <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                <i data-lucide="share-2" class="w-3.5 h-3.5 shrink-0"></i>
                <span>Bagikan ke WhatsApp &amp; Media Sosial</span>
              </div>
              <h3 class="font-display font-bold text-base text-slate-900 mt-0.5 truncate">${escapeHtml(modalTitle)}</h3>
              <p class="text-xs text-slate-500 mt-0.5 leading-snug">${escapeHtml(modalSubtitle)}</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100 shrink-0" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="p-5 sm:p-6 space-y-4">
            ${
              !isWl && isCustomerTenant
                ? `
              <div class="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1">
                <button type="button" data-share-target="tenant" class="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  shareTargetMode === 'tenant' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">Halaman ${escapeHtml(tenant.name.slice(0, 18))}</button>
                <button type="button" data-share-target="${demoEnabled ? 'demo' : 'detail'}" class="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  shareTargetMode !== 'tenant' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">Link ${escapeHtml(meta.label.slice(0, 18))}</button>
              </div>
            `
                : !isWl && demoEnabled
                  ? `
              <div class="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1">
                <button type="button" data-share-target="demo" class="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  shareMode === 'demo' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">Langsung ke Aplikasi</button>
                <button type="button" data-share-target="detail" class="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  shareMode === 'detail' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">Detail Fitur &amp; Harga</button>
              </div>
            `
                  : ''
            }

            <div class="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <i data-lucide="link-2" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
              <span class="font-mono text-[11px] text-slate-700 truncate flex-1">${escapeHtml(shareUrl)}</span>
              <button type="button" id="app-share-copy-url-mini" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0">
                Salin
              </button>
            </div>

            <div class="flex flex-wrap gap-1.5" id="app-share-preset-tabs">
              ${presets
                .map(
                  (p, idx) => `
                <button type="button" data-app-share-preset="${p.id}" class="min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
                <label for="app-share-caption" class="text-xs font-semibold text-slate-700">Pesan Bagikan (bisa diedit)</label>
                <span id="app-share-badge" class="text-[11px] font-semibold text-emerald-700">${escapeHtml(presets[0].badge)}</span>
              </div>
              <textarea
                id="app-share-caption"
                rows="7"
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              >${escapeHtml(presets[0].text)}</textarea>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="app-share-copy-text-btn" class="flex-1 min-w-[160px] min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
                <i data-lucide="copy" class="w-4 h-4 shrink-0"></i>
                <span>Salin Teks + Link</span>
              </button>
              ${
                typeof navigator !== 'undefined' && typeof navigator.share === 'function'
                  ? `<button type="button" id="app-share-native-btn" class="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap">
                      <i data-lucide="share-2" class="w-4 h-4 shrink-0"></i>
                      <span>Bagikan (HP)</span>
                    </button>`
                  : ''
              }
            </div>

            <div class="pt-3 border-t border-slate-100">
              <div class="text-[11px] font-semibold text-slate-500 mb-2">Kirim langsung ke WhatsApp &amp; Sosial Media:</div>
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <a id="app-share-wa" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors whitespace-nowrap">
                  <i data-lucide="message-circle" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>WhatsApp</span>
                </a>
                <a id="app-share-fb" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold hover:bg-blue-100 transition-colors whitespace-nowrap">
                  <i data-lucide="facebook" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>Facebook</span>
                </a>
                <a id="app-share-tg" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-800 text-xs font-bold hover:bg-cyan-100 transition-colors whitespace-nowrap">
                  <i data-lucide="send" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>Telegram</span>
                </a>
                <a id="app-share-x" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-200 transition-colors whitespace-nowrap">
                  <i data-lucide="at-sign" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>X / Twitter</span>
                </a>
                <a id="app-share-threads" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs font-bold hover:bg-slate-800 transition-colors whitespace-nowrap">
                  <i data-lucide="hash" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>Threads</span>
                </a>
                <a id="app-share-li" href="#" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold hover:bg-sky-100 transition-colors whitespace-nowrap">
                  <i data-lucide="linkedin" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>LinkedIn</span>
                </a>
              </div>
            </div>

            <button type="button" onclick="UI.closeModal()" class="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 text-xs sm:text-sm font-semibold hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap">
              <i data-lucide="x" class="w-4 h-4 shrink-0"></i>
              <span>Tutup</span>
            </button>
          </div>
        </div>
      `);

      const ta = document.getElementById('app-share-caption');
      const badgeEl = document.getElementById('app-share-badge');
      const waEl = document.getElementById('app-share-wa');
      const fbEl = document.getElementById('app-share-fb');
      const tgEl = document.getElementById('app-share-tg');
      const xEl = document.getElementById('app-share-x');
      const threadsEl = document.getElementById('app-share-threads');
      const liEl = document.getElementById('app-share-li');

      const updateLinks = () => {
        const currentText = (ta ? ta.value : presets[0].text) || '';
        if (waEl) waEl.href = 'https://wa.me/?text=' + encodeURIComponent(currentText);
        if (fbEl) {
          fbEl.href =
            'https://www.facebook.com/sharer/sharer.php?u=' +
            encodeURIComponent(shareUrl) +
            '&quote=' +
            encodeURIComponent(currentText);
        }
        if (tgEl) {
          tgEl.href =
            'https://t.me/share/url?url=' +
            encodeURIComponent(shareUrl) +
            '&text=' +
            encodeURIComponent(currentText);
        }
        if (xEl) {
          const shortTweet = currentText.length > 260 ? presets[3].text : currentText;
          xEl.href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shortTweet);
        }
        if (threadsEl) {
          const threadsText = currentText.length > 480 ? presets[3].text : currentText;
          threadsEl.href = 'https://www.threads.net/intent/post?text=' + encodeURIComponent(threadsText);
        }
        if (liEl) {
          liEl.href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(shareUrl);
        }
      };

      updateLinks();
      if (ta) ta.addEventListener('input', updateLinks);

      document.querySelectorAll('[data-share-target]').forEach((btn) => {
        btn.addEventListener('click', () => {
          shareTargetMode = btn.getAttribute('data-share-target') || 'app';
          renderShareDialog();
        });
      });

      document.querySelectorAll('[data-app-share-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activePresetId = btn.getAttribute('data-app-share-preset');
          const chosen = presets.find((p) => p.id === activePresetId) || presets[0];
          if (ta) ta.value = chosen.text;
          if (badgeEl) badgeEl.textContent = chosen.badge;
          document.querySelectorAll('[data-app-share-preset]').forEach((b) => {
            const isAct = b.getAttribute('data-app-share-preset') === activePresetId;
            b.className = `min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              isAct ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`;
          });
          updateLinks();
        });
      });

      const copyMini = document.getElementById('app-share-copy-url-mini');
      if (copyMini) {
        copyMini.addEventListener('click', () => {
          copyTextToClipboard(shareUrl, `Link disalin: ${shareUrl}`);
        });
      }

      const copyTextBtn = document.getElementById('app-share-copy-text-btn');
      if (copyTextBtn) {
        copyTextBtn.addEventListener('click', () => {
          copyTextToClipboard(ta ? ta.value : presets[0].text, 'Pesan & link berhasil disalin! Siap ditempel ke WhatsApp atau sosmed.');
        });
      }

      const nativeBtn = document.getElementById('app-share-native-btn');
      if (nativeBtn && navigator.share) {
        nativeBtn.addEventListener('click', () => {
          navigator
            .share({
              title: modalTitle,
              text: ta ? ta.value : presets[0].text,
              url: shareUrl,
            })
            .catch(() => {});
        });
      }
      refreshIcons();
    };

    renderShareDialog();
  }
  UI.openShareAppModal = openShareAppModal;

  function getArticleCategoryLabel(catId) {
    const found = (BUKAS_CONFIG.articleCategories || []).find((c) => c.id === catId);
    return found ? found.label : 'Panduan UMKM';
  }

  function resolveArticleCoverImage(article) {
    if (article && article.cover_image && /^(https?:\/\/|\/)/i.test(String(article.cover_image).trim())) {
      return String(article.cover_image).trim();
    }
    const appKey = article && article.related_app;
    if (appKey && BUKAS_CONFIG.images && BUKAS_CONFIG.images[appKey]) {
      return BUKAS_CONFIG.images[appKey];
    }
    return (BUKAS_CONFIG.images && (BUKAS_CONFIG.images.heroShowcase || BUKAS_CONFIG.images.hero)) || '';
  }

  function getArticleShareUrl(slug) {
    try {
      const origin = window.location.origin && /^https?:\/\//i.test(window.location.origin) ? window.location.origin : 'https://mdigi.my.id';
      const base = getAppBasePath();
      return `${origin}${base}/?artikel=${encodeURIComponent(String(slug || ''))}`;
    } catch (e) {
      return `https://mdigi.my.id/?artikel=${encodeURIComponent(String(slug || ''))}`;
    }
  }

  function formatInlineArticleText(escapedStr) {
    return String(escapedStr || '')
      .replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/80 font-mono text-[13px] text-emerald-800 break-words">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-slate-900">$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em class="italic">$1</em>');
  }

  function renderArticleContentHtml(rawContent) {
    const lines = String(rawContent || '').split(/\r?\n/);
    const chunks = [];
    let listType = null; // 'ul' | 'ol'
    let listItems = [];
    let inCodeBlock = false;
    let codeLang = '';
    let codeLines = [];

    const flushList = () => {
      if (!listType || listItems.length === 0) return;
      if (listType === 'ul') {
        chunks.push(
          `<ul class="my-4 space-y-2 pl-5 list-disc text-[15px] sm:text-base text-slate-700 leading-relaxed marker:text-emerald-600">${listItems.join('')}</ul>`
        );
      } else {
        chunks.push(
          `<ol class="my-4 space-y-2 pl-5 list-decimal text-[15px] sm:text-base text-slate-700 leading-relaxed marker:font-bold marker:text-emerald-700">${listItems.join('')}</ol>`
        );
      }
      listType = null;
      listItems = [];
    };

    const flushCodeBlock = () => {
      const langBadge = codeLang ? `<div class="px-4 py-1.5 border-b border-slate-800 bg-slate-900/95 text-[11px] font-mono uppercase tracking-wider text-slate-400">${escapeHtml(codeLang)}</div>` : '';
      chunks.push(
        `<div class="my-5 rounded-xl overflow-hidden border border-slate-800 bg-slate-950">${langBadge}<pre class="p-4 overflow-x-auto text-xs sm:text-[13px] leading-relaxed font-mono text-emerald-200"><code>${escapeHtml(codeLines.join('\n'))}</code></pre></div>`
      );
      inCodeBlock = false;
      codeLang = '';
      codeLines = [];
    };

    lines.forEach((rawLine) => {
      const trimmed = rawLine.trim();
      if (trimmed.startsWith('```')) {
        flushList();
        if (inCodeBlock) {
          flushCodeBlock();
        } else {
          inCodeBlock = true;
          codeLang = trimmed.slice(3).trim().slice(0, 24);
          codeLines = [];
        }
        return;
      }
      if (inCodeBlock) {
        codeLines.push(rawLine);
        return;
      }
      if (!trimmed) {
        flushList();
        return;
      }
      if (trimmed.startsWith('### ')) {
        flushList();
        chunks.push(
          `<h3 class="font-display font-bold text-lg text-slate-900 mt-6 mb-2 leading-snug">${formatInlineArticleText(escapeHtml(trimmed.slice(4)))}</h3>`
        );
        return;
      }
      if (trimmed.startsWith('## ')) {
        flushList();
        chunks.push(
          `<h2 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900 mt-8 mb-3 leading-snug tracking-tight">${formatInlineArticleText(escapeHtml(trimmed.slice(3)))}</h2>`
        );
        return;
      }
      const ulMatch = trimmed.match(/^[-•*]\s+(.+)$/);
      if (ulMatch) {
        if (listType !== 'ul') {
          flushList();
          listType = 'ul';
        }
        listItems.push(`<li>${formatInlineArticleText(escapeHtml(ulMatch[1]))}</li>`);
        return;
      }
      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (listType !== 'ol') {
          flushList();
          listType = 'ol';
        }
        listItems.push(`<li>${formatInlineArticleText(escapeHtml(olMatch[1]))}</li>`);
        return;
      }
      flushList();
      chunks.push(
        `<p class="my-3.5 text-[15px] sm:text-base text-slate-700 leading-relaxed">${formatInlineArticleText(escapeHtml(trimmed))}</p>`
      );
    });
    if (inCodeBlock) flushCodeBlock();
    flushList();
    return chunks.join('');
  }

  function openShareArticleModal(article) {
    if (!article) return;
    const shareUrl = getArticleShareUrl(article.slug);
    const defaultText = [
      `📖 *${article.title}*`,
      '',
      article.excerpt || '',
      '',
      `Baca panduan lengkap & coba demo aplikasinya gratis di sini:`,
      `👉 ${shareUrl}`,
    ].join('\n');

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
              <i data-lucide="share-2" class="w-3.5 h-3.5 shrink-0"></i>
              <span>Bagikan Artikel Panduan</span>
            </div>
            <h3 class="font-display font-bold text-base text-slate-900 mt-0.5 line-clamp-1">${escapeHtml(article.title)}</h3>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100 shrink-0" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-5 sm:p-6 space-y-4">
          <div class="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <i data-lucide="link-2" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
            <span class="font-mono text-[11px] text-slate-700 truncate flex-1">${escapeHtml(shareUrl)}</span>
            <button type="button" id="art-share-copy-url" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0">Salin</button>
          </div>

          <div>
            <label for="art-share-caption" class="block text-xs font-semibold text-slate-700 mb-1.5">Pesan Bagikan (bisa diedit)</label>
            <textarea id="art-share-caption" rows="5" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500">${escapeHtml(defaultText)}</textarea>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="art-share-copy-text" class="flex-1 min-w-[150px] min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
              <i data-lucide="copy" class="w-4 h-4 shrink-0"></i>
              <span>Salin Teks + Link</span>
            </button>
            ${
              typeof navigator !== 'undefined' && typeof navigator.share === 'function'
                ? `<button type="button" id="art-share-native" class="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap">
                    <i data-lucide="share" class="w-4 h-4 shrink-0"></i>
                    <span>Bagikan HP</span>
                  </button>`
                : ''
            }
          </div>

          <div class="pt-3 border-t border-slate-100">
            <div class="text-[11px] font-semibold text-slate-500 mb-2">Kirim Langsung ke Media Sosial</div>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button type="button" data-art-social="wa" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100 whitespace-nowrap">
                <i data-lucide="message-circle" class="w-3.5 h-3.5 shrink-0"></i>
                <span>WhatsApp</span>
              </button>
              <button type="button" data-art-social="fb" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold hover:bg-blue-100 whitespace-nowrap">
                <i data-lucide="globe" class="w-3.5 h-3.5 shrink-0"></i>
                <span>Facebook</span>
              </button>
              <button type="button" data-art-social="tg" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold hover:bg-sky-100 whitespace-nowrap">
                <i data-lucide="send" class="w-3.5 h-3.5 shrink-0"></i>
                <span>Telegram</span>
              </button>
              <button type="button" data-art-social="x" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-200 whitespace-nowrap">
                <i data-lucide="at-sign" class="w-3.5 h-3.5 shrink-0"></i>
                <span>X / Twitter</span>
              </button>
              <button type="button" data-art-social="threads" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-200 whitespace-nowrap">
                <i data-lucide="hash" class="w-3.5 h-3.5 shrink-0"></i>
                <span>Threads</span>
              </button>
              <button type="button" data-art-social="linkedin" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-bold hover:bg-indigo-100 whitespace-nowrap">
                <i data-lucide="briefcase" class="w-3.5 h-3.5 shrink-0"></i>
                <span>LinkedIn</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `);

    const ta = document.getElementById('art-share-caption');
    const copyUrlBtn = document.getElementById('art-share-copy-url');
    if (copyUrlBtn) {
      copyUrlBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(() => UI.toast('Link artikel disalin!', 'success')).catch(() => UI.toast('Salin manual dari kotak link.', 'info'));
        }
      });
    }
    const copyTextBtn = document.getElementById('art-share-copy-text');
    if (copyTextBtn) {
      copyTextBtn.addEventListener('click', () => {
        const txt = ta ? ta.value : defaultText;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(() => UI.toast('Teks & link artikel disalin!', 'success')).catch(() => {});
        }
      });
    }
    const nativeBtn = document.getElementById('art-share-native');
    if (nativeBtn && navigator.share) {
      nativeBtn.addEventListener('click', () => {
        navigator.share({ title: article.title, text: ta ? ta.value : defaultText, url: shareUrl }).catch(() => {});
      });
    }
    document.querySelectorAll('[data-art-social]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const net = btn.getAttribute('data-art-social');
        const msg = ta ? ta.value : defaultText;
        let url = '';
        if (net === 'wa') url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
        else if (net === 'fb') url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(article.title)}`;
        else if (net === 'tg') url = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(article.title)}`;
        else if (net === 'x') url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(article.title)}&url=${encodeURIComponent(shareUrl)}`;
        else if (net === 'threads') url = `https://www.threads.net/intent/post?text=${encodeURIComponent(article.title + ' ' + shareUrl)}`;
        else if (net === 'linkedin') url = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
        if (url) {
          const a = document.createElement('a');
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.click();
        }
      });
    });
    refreshIcons();
  }

  function renderArticlePage(root) {
    clearLandingBannerTimer();
    const platform = API.getPlatformConfig();
    const publishedArticles = API.getArticles ? API.getArticles(false) : [];
    const includeDrafts = Boolean(SESSION.platformUser);
    const article =
      (API.getArticleBySlug && API.getArticleBySlug(STATE.articleSlug, includeDrafts)) ||
      publishedArticles[0] ||
      null;

    if (!article) {
      STATE.mode = 'landing';
      STATE.articleSlug = '';
      renderLandingPage(root);
      return;
    }

    updateViewSeoMeta({ view: 'article', article });

    const coverImg = resolveArticleCoverImage(article);
    const catLabel = getArticleCategoryLabel(article.category);
    const relAppKey = article.related_app && BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[article.related_app] ? article.related_app : 'toko';
    const relMeta = BUKAS_CONFIG.appMeta[relAppKey] || BUKAS_CONFIG.appMeta.toko;
    const relImg = (BUKAS_CONFIG.images && BUKAS_CONFIG.images[relAppKey]) || coverImg;
    const otherArticles = publishedArticles.filter((a) => a.slug !== article.slug).slice(0, 3);
    const formattedDate = article.published_at ? formatDateID(article.published_at) : '';
    const isDraftPreview = article.is_published === false;

    root.innerHTML = `
      <div class="flex-1 flex flex-col bg-white text-slate-900">
        <!-- STICKY TOP NAVBAR -->
        <div class="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200/80">
          <header class="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between gap-4 py-2.5 sm:py-3">
              <button type="button" id="art-back-home-logo" class="flex items-center shrink-0 whitespace-nowrap text-left">
                ${UI.renderBrandLogo({ dark: false, size: 'md' })}
              </button>

              <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
                <button type="button" data-art-go-home="top" class="hover:text-slate-900 transition-colors whitespace-nowrap">Beranda</button>
                <button type="button" data-art-go-home="pilihan-aplikasi" class="hover:text-slate-900 transition-colors whitespace-nowrap">Katalog 36 Aplikasi</button>
                <button type="button" data-art-go-home="artikel-panduan" class="text-slate-900 font-semibold whitespace-nowrap">Semua Artikel</button>
                <button type="button" data-art-go-home="white-label" class="hover:text-slate-900 transition-colors whitespace-nowrap">Paket &amp; Lisensi</button>
              </nav>

              <div class="flex items-center gap-2 shrink-0">
                ${ThemeManager.renderToggleButton({ compact: true })}
                <button type="button" id="art-top-share-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap">
                  <i data-lucide="share-2" class="w-4 h-4 shrink-0"></i>
                  <span class="hidden sm:inline">Bagikan</span>
                </button>
                <button type="button" id="art-top-wa-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
                  <i data-lucide="message-circle" class="w-4 h-4 shrink-0"></i>
                  <span class="hidden sm:inline">Chat Admin</span>
                </button>
              </div>
            </div>
          </header>
        </div>

        <article class="flex-1 py-8 sm:py-12">
          <div class="max-w-3xl mx-auto px-4 sm:px-6">
            ${
              isDraftPreview
                ? `
              <div class="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800 flex items-center justify-between gap-3">
                <span>Mode Pratinjau Draft — Artikel ini belum tayang untuk pengunjung publik.</span>
                <button type="button" id="art-back-sa-btn" class="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 whitespace-nowrap">Kembali ke Admin</button>
              </div>
            `
                : ''
            }

            <!-- Breadcrumb -->
            <nav aria-label="Breadcrumb" class="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 mb-4">
              <button type="button" data-art-go-home="top" class="hover:text-slate-900 transition-colors">Beranda</button>
              <span>/</span>
              <button type="button" data-art-go-home="artikel-panduan" class="hover:text-slate-900 transition-colors">Artikel &amp; Panduan</button>
              <span>/</span>
              <span class="text-emerald-700 font-semibold">${escapeHtml(catLabel)}</span>
            </nav>

            <!-- Article Header -->
            <header class="space-y-4">
              <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-slate-500">
                <span class="text-emerald-700 font-bold">${escapeHtml(catLabel)}</span>
                <span aria-hidden="true">·</span>
                <span>${escapeHtml(article.read_time || '5 mnt baca')}</span>
                ${formattedDate ? `<span aria-hidden="true">·</span><time datetime="${escapeHtml(article.published_at)}">${escapeHtml(formattedDate)}</time>` : ''}
                <span aria-hidden="true">·</span>
                <span>${escapeHtml(article.author_name || 'Tim Redaksi mdigi.my.id')}</span>
              </div>

              <h1 class="font-display font-extrabold text-2xl sm:text-4xl text-slate-900 leading-[1.18] tracking-tight text-balance">
                ${escapeHtml(article.title)}
              </h1>

              <p class="text-base sm:text-lg text-slate-600 leading-relaxed">
                ${escapeHtml(article.excerpt || '')}
              </p>

              <div class="flex flex-wrap items-center gap-2.5 pt-1">
                <button type="button" id="art-demo-inline-btn" class="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
                  <i data-lucide="play" class="w-4 h-4 shrink-0"></i>
                  <span>Coba Demo Gratis ${escapeHtml(relMeta.short || relMeta.label)}</span>
                </button>
                <button type="button" id="art-inline-share-btn" class="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap">
                  <i data-lucide="share-2" class="w-4 h-4 shrink-0"></i>
                  <span>Bagikan Artikel</span>
                </button>
              </div>
            </header>

            <!-- Cover Visual -->
            <figure class="my-7 rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100 aspect-[16/9]">
              <img
                src="${escapeHtml(coverImg)}"
                alt="${escapeHtml(article.title)}"
                loading="eager"
                decoding="async"
                referrerpolicy="no-referrer"
                onerror="this.style.display='none'"
                class="w-full h-full object-cover object-center"
              />
            </figure>

            <!-- Article Prose Body -->
            <div class="prose-article">
              ${renderArticleContentHtml(article.content)}
            </div>

            <!-- Related App Conversion Card -->
            <section class="mt-10 rounded-2xl border border-slate-200 bg-slate-50/80 p-5 sm:p-6">
              <div class="flex flex-col sm:flex-row items-start gap-5">
                <div class="w-full sm:w-44 aspect-[16/10] rounded-xl overflow-hidden bg-slate-200 shrink-0 border border-slate-200/80">
                  <img
                    src="${escapeHtml(relImg)}"
                    alt="${escapeHtml(relMeta.label)}"
                    loading="lazy"
                    referrerpolicy="no-referrer"
                    onerror="this.style.display='none'"
                    class="w-full h-full object-cover object-center"
                  />
                </div>
                <div class="flex-1 min-w-0 space-y-2.5">
                  <div class="text-xs font-bold text-emerald-700">Aplikasi Terkait Panduan Ini</div>
                  <h2 class="font-display font-extrabold text-lg sm:text-xl text-slate-900 leading-snug">${escapeHtml(relMeta.label)}</h2>
                  <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">${escapeHtml(relMeta.tagline || '')}</p>
                  <div class="flex flex-wrap items-center gap-2 pt-1.5">
                    <button type="button" id="art-cta-demo-btn" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
                      <i data-lucide="play" class="w-4 h-4 shrink-0"></i>
                      <span>Coba Demo Gratis</span>
                    </button>
                    <button type="button" id="art-cta-detail-btn" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap">
                      <i data-lucide="list-checks" class="w-4 h-4 shrink-0 text-emerald-600"></i>
                      <span>Fitur Aplikasi</span>
                    </button>
                    <button type="button" id="art-cta-order-btn" class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-500 transition-colors whitespace-nowrap">
                      <span>Pakai Sukarela</span>
                      <i data-lucide="arrow-right" class="w-4 h-4 shrink-0"></i>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <!-- Back & Share Footer Bar -->
            <div class="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <button type="button" data-art-go-home="artikel-panduan" class="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap">
                <i data-lucide="arrow-left" class="w-4 h-4 shrink-0"></i>
                <span>Kembali ke Beranda</span>
              </button>
              <button type="button" id="art-bottom-share-btn" class="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs sm:text-sm font-bold hover:bg-emerald-100 transition-colors whitespace-nowrap">
                <i data-lucide="share-2" class="w-4 h-4 shrink-0"></i>
                <span>Bagikan ke WA / Sosmed</span>
              </button>
            </div>
          </div>

          <!-- Artikel Lainnya -->
          ${
            otherArticles.length > 0
              ? `
            <section class="mt-12 pt-10 border-t border-slate-200 bg-slate-50/50">
              <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
                <div class="flex items-center justify-between gap-4 mb-5">
                  <h2 class="font-display font-extrabold text-lg sm:text-xl text-slate-900">Artikel &amp; Panduan Lainnya</h2>
                  <button type="button" data-art-go-home="artikel-panduan" class="text-xs font-bold text-emerald-700 hover:text-emerald-800 whitespace-nowrap">Lihat Semua →</button>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
                  ${otherArticles
                    .map((item) => {
                      const img = resolveArticleCoverImage(item);
                      return `
                        <article class="group bg-white rounded-2xl border border-slate-200 overflow-hidden hover:border-slate-300 hover:shadow-md transition-all flex flex-col">
                          <a href="/?artikel=${encodeURIComponent(item.slug)}" data-open-article="${escapeHtml(item.slug)}" class="block aspect-[16/9] bg-slate-100 overflow-hidden">
                            <img src="${escapeHtml(img)}" alt="${escapeHtml(item.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" class="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300" />
                          </a>
                          <div class="p-4 flex-1 flex flex-col justify-between gap-3">
                            <div class="space-y-1.5">
                              <div class="text-[11px] font-semibold text-slate-500">
                                <span class="text-emerald-700 font-bold">${escapeHtml(getArticleCategoryLabel(item.category))}</span>
                                <span> · ${escapeHtml(item.read_time || '5 mnt baca')}</span>
                              </div>
                              <a href="/?artikel=${encodeURIComponent(item.slug)}" data-open-article="${escapeHtml(item.slug)}" class="block font-display font-bold text-sm text-slate-900 group-hover:text-emerald-700 transition-colors leading-snug line-clamp-2">
                                ${escapeHtml(item.title)}
                              </a>
                            </div>
                            <a href="/?artikel=${encodeURIComponent(item.slug)}" data-open-article="${escapeHtml(item.slug)}" class="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800">
                              <span>Baca Panduan</span>
                              <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                            </a>
                          </div>
                        </article>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            </section>
          `
              : ''
          }
        </article>
      </div>
    `;

    const goHomeSection = (sectionId) => {
      STATE.mode = 'landing';
      STATE.articleSlug = '';
      syncUrlForState(false);
      renderAll();
      if (sectionId && sectionId !== 'top') {
        setTimeout(() => {
          const el = document.getElementById(sectionId);
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }, 80);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    const homeLogo = document.getElementById('art-back-home-logo');
    if (homeLogo) homeLogo.addEventListener('click', () => goHomeSection('top'));
    root.querySelectorAll('[data-art-go-home]').forEach((btn) => {
      btn.addEventListener('click', () => goHomeSection(btn.getAttribute('data-art-go-home')));
    });

    const backSaBtn = document.getElementById('art-back-sa-btn');
    if (backSaBtn) {
      backSaBtn.addEventListener('click', () => {
        STATE.superAdminTab = 'articles';
        openPlatformAdmin();
      });
    }

    const triggerShare = () => openShareArticleModal(article);
    ['art-top-share-btn', 'art-inline-share-btn', 'art-bottom-share-btn'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', triggerShare);
    });

    const waBtn = document.getElementById('art-top-wa-btn');
    if (waBtn) {
      waBtn.addEventListener('click', () => {
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Tanya Admin — ' + relMeta.label,
          message: `Halo *${platform.owner_name || 'Admin mdigi.my.id'}*, saya baru membaca artikel "${article.title}" di mdigi.my.id dan ingin konsultasi tentang *${relMeta.label}*.`,
        });
      });
    }

    const triggerDemo = () => {
      if (relMeta.demoTenantId) openTenantDemo(relMeta.demoTenantId);
      else openTenantDemo(relAppKey);
    };
    const inlineDemo = document.getElementById('art-demo-inline-btn');
    if (inlineDemo) inlineDemo.addEventListener('click', triggerDemo);
    const ctaDemo = document.getElementById('art-cta-demo-btn');
    if (ctaDemo) ctaDemo.addEventListener('click', triggerDemo);

    const ctaDetail = document.getElementById('art-cta-detail-btn');
    if (ctaDetail) {
      ctaDetail.addEventListener('click', () => openAppQuickViewModal(relAppKey));
    }
    const ctaOrder = document.getElementById('art-cta-order-btn');
    if (ctaOrder) {
      ctaOrder.addEventListener('click', () => {
        const plan = BUKAS_CONFIG.pricing[relAppKey] || BUKAS_CONFIG.pricing.sekolah;
        STATE.pricingApp = relAppKey;
        openPlanOrderModal(relAppKey, plan);
      });
    }

    root.querySelectorAll('[data-open-article]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        openArticlePage(el.getAttribute('data-open-article'));
      });
    });

    ThemeManager.bindToggleButtons(root);
    refreshIcons();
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
    ziswaf: 'app-ziswaf.js',
    pamsimas: 'app-pamsimas.js',
    brilink: 'app-brilink.js',
    banksampah: 'app-banksampah.js',
    catering: 'app-catering.js',
    kontraktor: 'app-kontraktor.js',
    galongas: 'app-galongas.js',
    companyprofile: 'app-companyprofile.js',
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
    'app-affiliate.js': () => Boolean(global.AppAffiliate),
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
    'app-ziswaf.js': () => Boolean(global.AppZiswaf),
    'app-pamsimas.js': () => Boolean(global.AppPamsimas),
    'app-brilink.js': () => Boolean(global.AppBrilink),
    'app-banksampah.js': () => Boolean(global.AppBanksampah),
    'app-catering.js': () => Boolean(global.AppCatering),
    'app-kontraktor.js': () => Boolean(global.AppKontraktor),
    'app-galongas.js': () => Boolean(global.AppGalongas),
    'app-companyprofile.js': () => Boolean(global.AppCompanyProfile),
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
    if (appType === 'ziswaf') return global.AppZiswaf;
    if (appType === 'pamsimas') return global.AppPamsimas;
    if (appType === 'brilink') return global.AppBrilink;
    if (appType === 'banksampah') return global.AppBanksampah;
    if (appType === 'catering') return global.AppCatering;
    if (appType === 'kontraktor') return global.AppKontraktor;
    if (appType === 'galongas') return global.AppGalongas;
    if (appType === 'companyprofile') return global.AppCompanyProfile;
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
          <p class="text-sm text-slate-600 leading-relaxed">Seluruh data tenant, pesanan masuk, lisensi white-label, dan statistik kunjungan akan dikosongkan menjadi <strong>0 / Rp 0</strong>. Akun Owner Super Admin tetap aktif dan aman.</p>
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
          STATE.superAdminSearch = '';
          syncUrlForState(true);
          UI.closeModal();
          UI.toast('Seluruh data transaksi, tenant & pengunjung berhasil dikosongkan ke 0.', 'success');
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
          <button type="button" id="sim-reset-btn" title="Kosongkan semua data transaksi & tenant ke 0" class="${resetBtnCls}">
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
            <h4 class="font-display font-bold text-sm text-slate-900">Pasal 8 — Kontribusi Sukarela, Lisensi Non-Refund &amp; Penyelesaian Sengketa</h4>
            <ul class="list-disc pl-5 space-y-1">
              <li>Kontribusi sukarela bulanan untuk perawatan website &amp; server berlaku untuk masa aktif <strong>1 bulan (30 hari)</strong> dan diperbarui setiap sebulan sekali. Kontribusi maupun pembelian lisensi White-Label bersifat <strong>final dan tidak dapat dikembalikan (non-refundable)</strong> karena fasilitas Demo Penuh telah disediakan gratis untuk diuji terlebih dahulu.</li>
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
              <p class="text-xs text-slate-500 mt-0.5">Berlaku untuk seluruh Pengguna Layanan Cloud &amp; Pembeli Lisensi White-Label · Pembaruan 2026</p>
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
    const appLabel = String((BUKAS_CONFIG.appMeta[appType] || {}).label || appType).replace(/^mdigi\s+/i, 'Aplikasi ');
    const periodLabel = '1 Bulan (30 Hari) · Perawatan Website & Server';
    const presets = [
      { amount: 10000, label: 'Rp 10rb' },
      { amount: 20000, label: 'Rp 20rb' },
      { amount: 30000, label: 'Rp 30rb' },
      { amount: 50000, label: 'Rp 50rb' },
      { amount: 100000, label: 'Rp 100rb' },
    ];

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Berlangganan Aplikasi · 1 Bulan</div>
            <h3 class="font-display font-bold text-base text-slate-900 mt-0.5">Aktifkan ${escapeHtml(appLabel)}</h3>
            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(planObj.limit)} · Kontribusi Sukarela / Seikhlasnya</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <form id="landing-order-form" class="p-6 space-y-4 max-h-[84vh] overflow-y-auto">
          <div class="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 text-xs text-emerald-950 leading-relaxed space-y-1">
            <p class="font-bold">Kontribusi Sukarela untuk Perawatan Website &amp; Server</p>
            <p class="text-emerald-900/90">Silakan isi nominal seikhlasnya sesuai kemampuan dan keikhlasan Anda untuk patungan perawatan website &amp; server. Masa aktif berlaku <strong>1 bulan (30 hari)</strong> dan diperbarui sebulan sekali.</p>
          </div>

          <div class="space-y-2">
            <label for="order-voluntary-input" class="block text-xs font-semibold text-slate-700">Nominal Kontribusi Sukarela (1 Bulan)</label>
            <div class="grid grid-cols-5 gap-1.5">
              ${presets
                .map(
                  (p) => `
                <button type="button" data-voluntary-preset="${p.amount}" class="px-2 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                    p.amount === 20000
                      ? 'border-orange-500 bg-orange-50 text-orange-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:bg-orange-50/50'
                  }">${p.label}</button>`
                )
                .join('')}
            </div>
            <div class="relative">
              <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">Rp</span>
              <input
                type="number"
                id="order-voluntary-input"
                name="voluntary_amount"
                min="10000"
                max="100000000"
                step="1000"
                value="20000"
                placeholder="Minimal Rp 10.000 (seikhlasnya)"
                required
                class="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <p id="order-voluntary-hint" class="text-[11px] text-slate-500 leading-snug">
              Terima kasih atas kepeduliannya. 3 digit kode unik ditambahkan otomatis agar kontribusi Anda langsung dikenali Admin.
            </p>
          </div>

          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
            <div class="flex justify-between"><span class="text-slate-500">Aplikasi</span><span class="font-semibold text-slate-900">${escapeHtml(appLabel)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Periode Aktif</span><span class="font-semibold text-slate-900">1 Bulan (30 Hari)</span></div>
            <div class="flex justify-between" id="order-ucode-row"><span class="text-slate-500">Kode Unik Identifikasi</span><span class="font-mono font-semibold text-amber-700">Otomatis (+Rp 101–999)</span></div>
            <div class="border-t border-slate-200 pt-2 mt-1.5 flex justify-between items-baseline">
              <span class="text-slate-800 font-bold">Kontribusi Bulan Ini</span>
              <span id="order-summary-nominal" class="font-mono text-base font-extrabold text-orange-600 tabular-nums">Rp 20.000</span>
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Usaha / Sekolah / Lembaga / Masjid</label>
            <input type="text" name="business_name" required placeholder="Contoh: SDIT Harapan Bangsa / Toko Maju Jaya" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif Anda</label>
            <input type="tel" name="customer_wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Singkat (Opsional)</label>
            <input type="text" name="note" placeholder="Misal: ingin aktif hari ini / doa & pesan untuk pengelola" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>

          <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input type="checkbox" id="order-agree-terms" name="agree_terms" required class="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500 shrink-0" />
            <span class="text-[11px] text-slate-600 leading-relaxed">
              Saya menyatakan data di atas benar dan menyetujui
              <button type="button" data-open-legal="terms" class="font-semibold text-orange-700 hover:underline">Syarat &amp; Ketentuan</button>
              serta
              <button type="button" data-open-legal="privacy" class="font-semibold text-orange-700 hover:underline">Kebijakan Privasi (UU PDP)</button>,
              serta memahami bahwa masa aktif berlaku 1 bulan (30 hari).
            </span>
          </label>

          <div class="grid grid-cols-1 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
            <button type="button" id="order-pay-qris-btn" class="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-orange-200 bg-orange-50 text-orange-800 text-xs sm:text-sm font-bold hover:bg-orange-100 transition-colors whitespace-nowrap">
              <i data-lucide="qr-code" class="w-4 h-4 text-orange-600 shrink-0"></i>
              <span>Bayar QRIS</span>
            </button>
            <button type="submit" id="order-submit-wa-btn" class="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap">
              <i data-lucide="message-circle" class="w-4 h-4 shrink-0"></i>
              <span>Konfirmasi via WA</span>
            </button>
          </div>
        </form>
      </div>
    `);

    const volInput = document.getElementById('order-voluntary-input');
    const summaryNom = document.getElementById('order-summary-nominal');
    const qrisBtn = document.getElementById('order-pay-qris-btn');

    const getVoluntaryAmount = () => {
      const raw = Number(volInput ? volInput.value : 0);
      if (!Number.isFinite(raw) || raw < 0) return 0;
      return Math.min(100000000, Math.round(raw));
    };

    const syncVoluntaryUI = () => {
      const amt = getVoluntaryAmount();
      if (summaryNom) {
        summaryNom.textContent = formatRp(amt);
      }
      document.querySelectorAll('[data-voluntary-preset]').forEach((btn) => {
        const val = Number(btn.getAttribute('data-voluntary-preset'));
        const isActive = val === amt;
        btn.className = `px-2 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
          isActive
            ? 'border-orange-500 bg-orange-50 text-orange-800'
            : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:bg-orange-50/50'
        }`;
      });
    };

    document.querySelectorAll('[data-voluntary-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (volInput) volInput.value = String(Number(btn.getAttribute('data-voluntary-preset')) || 20000);
        syncVoluntaryUI();
      });
    });
    if (volInput) volInput.addEventListener('input', syncVoluntaryUI);
    syncVoluntaryUI();

    const buildOrderWaMessage = (biz, wa, note, baseAmt, pricing) => {
      const uCode = pricing && Number(pricing.uniqueCode) > 0 ? Number(pricing.uniqueCode) : 0;
      const exactTotal = pricing && Number(pricing.finalAmount) > 0 ? Number(pricing.finalAmount) : baseAmt + uCode;
      return [
        'Halo Admin *mdigi.my.id*, saya ingin mengaktifkan aplikasi (Program Pengabdian Masyarakat):',
        '',
        biz ? `• Nama Usaha/Lembaga: *${biz}*` : '',
        `• Aplikasi: *${appLabel}* (${planObj.limit})`,
        `• Periode: ${periodLabel}`,
        `• Kontribusi Sukarela Bulan Ini: ${formatRp(baseAmt)}`,
        uCode > 0 ? `• Kode Unik Pembayaran: *+${uCode}*` : '',
        `• Total Transfer/QRIS Exact: *${formatRp(exactTotal)}*`,
        wa ? `• No. WA PIC: ${wa}` : '',
        note ? `• Catatan: ${note}` : '',
        '• Persetujuan: Menyetujui Syarat & Ketentuan Layanan serta Kebijakan Privasi mdigi.my.id',
        '',
        uCode > 0
          ? `Mohon dibantu aktivasi subdomain mdigi.my.id untuk masa aktif 1 bulan (30 hari) dengan kontribusi perawatan server (kode unik *+${uCode}*). Terima kasih!`
          : 'Mohon dibantu aktivasi subdomain mdigi.my.id untuk masa aktif 1 bulan (30 hari). Terima kasih!',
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
        const baseAmt = getVoluntaryAmount();
        if (baseAmt < 10000) {
          UI.toast('Silakan pilih atau isi nominal kontribusi minimal Rp 10.000.', 'warning');
          if (volInput) volInput.focus();
          return;
        }
        const fd = new FormData(form);
        const biz = String(fd.get('business_name') || '').trim();
        const wa = String(fd.get('customer_wa') || '').trim();
        if (!biz || !wa) {
          UI.toast('Isi nama usaha/lembaga dan nomor WhatsApp aktif terlebih dahulu.', 'warning');
          return;
        }
        const note = String(fd.get('note') || '').trim();
        let orderCode = '';
        let uniqueCode = generateFallbackUniqueCode();
        let finalAmount = baseAmt + uniqueCode;
        if (window.CloudSync && typeof window.CloudSync.submitOrder === 'function') {
          const saved = await window.CloudSync.submitOrder({
            order_type: 'subscription',
            app_type: appType,
            plan_period: 'monthly',
            is_voluntary: true,
            license_qty: 1,
            base_amount: baseAmt,
            amount: baseAmt,
            business_name: biz,
            customer_name: biz,
            customer_wa: wa,
            note,
            payment_method: 'qris',
          });
          if (saved && saved.order_code) orderCode = saved.order_code;
          if (saved && Number(saved.unique_code) > 0) uniqueCode = Number(saved.unique_code);
          if (saved && Number(saved.total_amount) > 0) finalAmount = Number(saved.total_amount);
          else finalAmount = baseAmt + uniqueCode;
        }
        const waMsg = (orderCode ? `Kode Pesanan: *${orderCode}*\n` : '') + buildOrderWaMessage(biz, wa, note, baseAmt, { uniqueCode, finalAmount });
        UI.closeModal();
        if (orderCode) UI.toast(`Kontribusi ${orderCode} tercatat (Kode Unik +${uniqueCode}). Silakan scan QRIS.`, 'success');
        UI.openQrisModal({
          title: `QRIS Kontribusi Sukarela — ${appLabel}`,
          subtitle: `${orderCode ? orderCode + ' · ' : ''}1 Bulan (30 Hari)${biz ? ' · ' + biz : ''}`,
          merchantName: platform.owner_name || BUKAS_CONFIG.ownerName,
          staticQris: platform.owner_qris_static,
          baseAmount: baseAmt,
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
        const baseAmt = getVoluntaryAmount();
        if (baseAmt < 10000) {
          UI.toast('Silakan pilih atau isi nominal kontribusi minimal Rp 10.000.', 'warning');
          if (volInput) volInput.focus();
          return;
        }
        const fd = new FormData(form);
        const biz = String(fd.get('business_name') || '').trim();
        const wa = String(fd.get('customer_wa') || '').trim();
        const note = String(fd.get('note') || '').trim();
        let orderCode = '';
        let uniqueCode = generateFallbackUniqueCode();
        let finalAmount = baseAmt + uniqueCode;
        if (window.CloudSync && typeof window.CloudSync.submitOrder === 'function' && biz && wa) {
          const saved = await window.CloudSync.submitOrder({
            order_type: 'subscription',
            app_type: appType,
            plan_period: 'monthly',
            is_voluntary: true,
            license_qty: 1,
            base_amount: baseAmt,
            amount: baseAmt,
            business_name: biz,
            customer_name: biz,
            customer_wa: wa,
            note,
            payment_method: 'wa_manual',
          });
          if (saved && saved.order_code) orderCode = saved.order_code;
          if (saved && Number(saved.unique_code) > 0) uniqueCode = Number(saved.unique_code);
          if (saved && Number(saved.total_amount) > 0) finalAmount = Number(saved.total_amount);
          else finalAmount = baseAmt + uniqueCode;
        }
        const waMsg = (orderCode ? `Kode Pesanan: *${orderCode}*\n` : '') + buildOrderWaMessage(biz, wa, note, baseAmt, { uniqueCode, finalAmount });
        UI.closeModal();
        if (orderCode) {
          UI.toast(`Kontribusi ${orderCode} berhasil dicatat (Kode Unik +${uniqueCode}).`, 'success');
        }
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Konfirmasi Aktivasi 1 Bulan — ' + (platform.brand_name || 'mdigi.my.id'),
          message: waMsg,
        });
      });
    }
    refreshIcons();
  }

  function openBuyoutOrderModal(appType) {
    const platform = API.getPlatformConfig();
    const meta = BUKAS_CONFIG.appMeta[appType] || BUKAS_CONFIG.appMeta.sekolah;
    const plan = BUKAS_CONFIG.pricing[appType] || BUKAS_CONFIG.pricing.sekolah;
    const unitPrice = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(appType, platform) : 199000;
    const discInfo =
      typeof getAppDiscountInfo === 'function'
        ? getAppDiscountInfo(appType, platform)
        : { price: unitPrice, comparePrice: 1490000, savings: Math.max(0, 1490000 - unitPrice), discountPct: 87, hasDiscount: true };

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-rose-600">Promo Beli Putus · Diskon ${discInfo.discountPct}% · Tanpa Langganan</div>
            <h3 class="font-display font-bold text-base text-slate-900 mt-0.5">Beli Putus ${escapeHtml(String(meta.label || '').replace(/^mdigi\s+/i, 'Aplikasi '))}</h3>
            <p class="text-xs text-slate-600 mt-1 flex items-baseline gap-2 flex-wrap">
              ${discInfo.hasDiscount ? `<del class="font-mono text-xs text-slate-400 line-through tabular-nums">${formatRp(discInfo.comparePrice)}</del>` : ''}
              <strong class="font-mono text-lg font-extrabold text-orange-600 tabular-nums">${formatRp(unitPrice)}</strong>
              <span>/ lisensi domain · Aktif selamanya</span>
            </p>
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
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral Affiliate <span class="font-normal text-slate-400">(opsional)</span></label>
              <input type="text" name="referred_code" id="buyout-ref-input" maxlength="20" value="${escapeHtml(typeof API.getPendingRefCode === 'function' ? API.getPendingRefCode() : '')}" placeholder="Kosongkan jika tidak ada" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono font-bold uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
            ${
              discInfo.hasDiscount
                ? `
              <div class="flex items-center justify-between text-slate-500">
                <span>Harga Normal (<span id="buyout-compare-qty-label">1</span> lisensi)</span>
                <del id="buyout-compare-val" class="font-mono text-xs text-slate-400 line-through tabular-nums">${formatRp(discInfo.comparePrice)}</del>
              </div>
              <div class="flex items-center justify-between text-rose-700 font-semibold">
                <span>Potongan Promo Besar (-${discInfo.discountPct}%)</span>
                <span id="buyout-savings-val" class="font-mono font-bold tabular-nums">-${formatRp(discInfo.savings)}</span>
              </div>
            `
                : ''
            }
            <div class="flex items-center justify-between text-slate-600">
              <span>Harga Promo per Lisensi (${escapeHtml(meta.short)})</span>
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

          <div class="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
            <button type="button" onclick="UI.closeModal()" class="min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap">Batal</button>
            <button type="button" id="buyout-pay-qris-btn" class="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-orange-200 bg-orange-50 text-orange-800 text-xs sm:text-sm font-bold hover:bg-orange-100 transition-colors whitespace-nowrap">
              <i data-lucide="qr-code" class="w-4 h-4 text-orange-600 shrink-0"></i>
              <span>Bayar QRIS</span>
            </button>
            <button type="submit" class="col-span-2 sm:col-span-1 min-h-[46px] sm:min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap">
              <i data-lucide="message-circle" class="w-4 h-4 shrink-0"></i>
              <span>Pesan Lisensi via WA</span>
            </button>
          </div>
        </form>
      </div>
    `);

    const qtyInput = document.getElementById('buyout-qty-input');
    const qtyLabel = document.getElementById('buyout-qty-label');
    const compareQtyLabel = document.getElementById('buyout-compare-qty-label');
    const compareVal = document.getElementById('buyout-compare-val');
    const savingsVal = document.getElementById('buyout-savings-val');
    const subVal = document.getElementById('buyout-subtotal-val');
    const totVal = document.getElementById('buyout-total-val');

    const updateTotals = () => {
      const q = Math.min(50, Math.max(1, Math.round(Number(qtyInput && qtyInput.value) || 1)));
      const total = unitPrice * q;
      if (qtyLabel) qtyLabel.textContent = String(q);
      if (compareQtyLabel) compareQtyLabel.textContent = String(q);
      if (compareVal) compareVal.textContent = formatRp(discInfo.comparePrice * q);
      if (savingsVal) savingsVal.textContent = '-' + formatRp(discInfo.savings * q);
      if (subVal) subVal.textContent = formatRp(total);
      if (totVal) totVal.textContent = formatRp(total);
    };
    if (qtyInput) qtyInput.addEventListener('input', updateTotals);

    const buildBuyoutWaMessage = (orderCode, brandName, targetDomain, buyerName, buyerWa, qty, baseTotal, uniqueCode, finalTotal, refCode) => {
      const uCode = Number(uniqueCode) > 0 ? Number(uniqueCode) : 0;
      const exactTotal = Number(finalTotal) > 0 ? Number(finalTotal) : baseTotal + uCode;
      const cleanRef = String(refCode || '').trim().toUpperCase();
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
        cleanRef ? `• Kode Referral Affiliate: *${cleanRef}*` : '',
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
          const refCode = String(fd.get('referred_code') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20);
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
              referred_code: refCode,
              payment_method: 'qris',
            });
            if (saved && saved.order_code) orderCode = saved.order_code;
            if (saved && Number(saved.unique_code) > 0) uniqueCode = Number(saved.unique_code);
            if (saved && Number(saved.total_amount) > 0) finalTotal = Number(saved.total_amount);
            else finalTotal = total + uniqueCode;
          }

          const msg = buildBuyoutWaMessage(orderCode, brandName, targetDomain, buyerName, buyerWa, qty, total, uniqueCode, finalTotal, refCode);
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
        const refCode = String(fd.get('referred_code') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20);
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
            referred_code: refCode,
            payment_method: 'wa_manual',
          });
          if (saved && saved.order_code) orderCode = saved.order_code;
          if (saved && Number(saved.unique_code) > 0) uniqueCode = Number(saved.unique_code);
          if (saved && Number(saved.total_amount) > 0) finalTotal = Number(saved.total_amount);
          else finalTotal = total + uniqueCode;
        }

        const msg = buildBuyoutWaMessage(orderCode, brandName, targetDomain, buyerName, buyerWa, qty, total, uniqueCode, finalTotal, refCode);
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

  function openAppQuickViewModal(appKey) {
    const platform = API.getPlatformConfig();
    const buyoutPrice = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(appKey, platform) : 199000;
    const discInfo =
      typeof getAppDiscountInfo === 'function'
        ? getAppDiscountInfo(appKey, platform)
        : { price: buyoutPrice, comparePrice: 1490000, savings: Math.max(0, 1490000 - buyoutPrice), discountPct: 87, hasDiscount: true };
    const demoEnabled = platform.demo_public_enabled !== false;
    const meta = BUKAS_CONFIG.appMeta[appKey] || BUKAS_CONFIG.appMeta.sekolah;
    const plan = BUKAS_CONFIG.pricing[appKey] || BUKAS_CONFIG.pricing.sekolah;
    const isBuyoutMode = STATE.pricingMode === 'buyout';

    const rolesList = Array.isArray(meta.roles) ? meta.roles : [];
    const platformStandards = [
      { icon: 'smartphone', text: 'Install di HP Android & iPhone (PWA Layar Penuh) + Mode Gelap' },
      { icon: 'printer', text: 'Cetak Bluetooth Thermal 58mm/80mm & Dokumen A4/A5 PDF' },
      { icon: 'qr-code', text: 'QRIS Dinamis 0% potongan & kirim nota/tagihan WA 1-klik' },
      { icon: 'file-spreadsheet', text: 'Export Excel (.xls)/CSV, Import Massal & Audit Trail Staf' },
      { icon: 'wifi-off', text: 'Notifikasi Web Push aktif di HP & Laporan Keuangan akses offline' },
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
              ${
                discInfo.hasDiscount
                  ? `<span class="absolute top-2.5 right-2.5 px-2 py-1 rounded bg-rose-600 text-white font-mono text-[11px] font-extrabold tracking-tight leading-none shadow-sm tabular-nums">DISKON ${discInfo.discountPct}%</span>`
                  : ''
              }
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
                  <h3 class="font-display font-extrabold text-xl text-slate-900 mt-0.5">${escapeHtml(String(meta.label || '').replace(/^mdigi\s+/i, 'Aplikasi '))}</h3>
                  <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(plan.audience || '')}</p>
                </div>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0" aria-label="Tutup">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>

              <div class="mt-3 pb-3 border-b border-slate-100 space-y-2.5">
                <div>
                  ${
                    isBuyoutMode
                      ? `<div class="space-y-1">
                          ${
                            discInfo.hasDiscount
                              ? `<div class="flex items-center gap-2 flex-wrap text-xs">
                                  <del class="font-mono text-sm font-bold text-slate-500 line-through decoration-rose-600 decoration-2 tabular-nums">${formatRp(discInfo.comparePrice)}</del>
                                  <span class="font-mono font-extrabold text-rose-600 tabular-nums">Diskon ${discInfo.discountPct}% · Hemat ${formatRp(discInfo.savings)}</span>
                                </div>`
                              : ''
                          }
                          <div class="flex items-baseline gap-2 flex-wrap">
                            <span class="font-mono text-3xl text-rose-600 font-black tabular-nums">${formatRp(buyoutPrice)}</span>
                            <span class="text-xs font-semibold text-slate-500">/lisensi (1x bayar · aktif selamanya)</span>
                          </div>
                        </div>`
                      : `<div class="flex items-baseline gap-2 flex-wrap">
                          <span class="font-display text-2xl font-extrabold text-emerald-700">Seikhlasnya</span>
                          <span class="text-xs font-semibold text-slate-500">berlangganan aplikasi / 1 bulan</span>
                        </div>`
                  }
                </div>

                ${
                  !isBuyoutMode
                    ? `
                  <div class="rounded-xl bg-rose-50/70 border border-rose-200 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <div class="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span>Beli Putus (Milik Sendiri)</span>
                        ${discInfo.hasDiscount ? `<span class="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[10px] font-extrabold tabular-nums">DISKON ${discInfo.discountPct}%</span>` : ''}
                      </div>
                      <div class="text-[11px] text-slate-600 mt-0.5">1x bayar · domain &amp; merek sendiri · hemat ${formatRp(discInfo.savings)}</div>
                    </div>
                    <div class="text-right shrink-0">
                      ${discInfo.hasDiscount ? `<del class="block font-mono text-xs font-bold text-slate-500 line-through decoration-rose-600 decoration-2 tabular-nums leading-tight">${formatRp(discInfo.comparePrice)}</del>` : ''}
                      <div class="font-mono text-xl sm:text-2xl font-black text-rose-600 tabular-nums leading-none mt-0.5">${formatRp(buyoutPrice)}</div>
                      <div class="text-[10px] font-semibold text-slate-600 mt-0.5">/1x bayar</div>
                    </div>
                  </div>
                `
                    : `
                  <div class="rounded-xl bg-emerald-50/70 border border-emerald-200/90 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <span class="text-emerald-900">Atau berlangganan aplikasi (sukarela):</span>
                    <span class="font-bold text-emerald-700 whitespace-nowrap">Seikhlasnya / 1 Bln</span>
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

            <div class="pt-4 border-t border-slate-100 space-y-2.5">
              <div class="${demoEnabled ? 'grid grid-cols-2 sm:flex sm:items-center gap-2.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'}">
                ${
                  demoEnabled
                    ? `<button type="button" id="qv-demo-btn" class="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-bold hover:bg-slate-50 active:scale-[0.99] transition-all whitespace-nowrap shrink-0">
                        <i data-lucide="play" class="w-3.5 h-3.5 shrink-0"></i>
                        <span>Coba Demo</span>
                      </button>`
                    : ''
                }
                <button type="button" id="qv-buyout-btn" class="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 text-xs sm:text-sm font-bold hover:bg-orange-100 active:scale-[0.99] transition-all whitespace-nowrap shrink-0">
                  <i data-lucide="key-round" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>Beli Putus</span>
                </button>
                <button type="button" id="qv-buy-btn" class="${demoEnabled ? 'col-span-2 sm:flex-1' : ''} min-h-[46px] sm:min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 active:scale-[0.99] shadow-sm shadow-emerald-600/20 transition-all whitespace-nowrap shrink-0">
                  <span>Pakai Sukarela</span>
                  <i data-lucide="arrow-right" class="w-4 h-4 shrink-0"></i>
                </button>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <button type="button" id="qv-share-btn" class="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs sm:text-sm font-bold hover:bg-emerald-100 active:scale-[0.99] transition-all whitespace-nowrap">
                  <i data-lucide="share-2" class="w-4 h-4 shrink-0"></i>
                  <span>Bagikan</span>
                </button>
                <button type="button" onclick="UI.closeModal()" class="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 text-xs sm:text-sm font-semibold hover:bg-slate-100 hover:text-slate-900 active:scale-[0.99] transition-all whitespace-nowrap">
                  <i data-lucide="x" class="w-4 h-4 shrink-0"></i>
                  <span>Tutup</span>
                </button>
              </div>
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
    const qvShare = document.getElementById('qv-share-btn');
    if (qvShare) {
      qvShare.addEventListener('click', () => {
        openShareAppModal(appKey);
      });
    }
    refreshIcons();
  }

  function renderLandingPage(root) {
    clearLandingBannerTimer();
    PWA.resetManifestToDefault();
    updateViewSeoMeta({ view: 'landing', category: STATE.landingCategory });

    const platform = API.getPlatformConfig();
    const allAppKeys = ['companyprofile', 'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'ziswaf', 'gereja', 'umroh', 'petshop', 'warga', 'gym', 'koperasi', 'olahraga', 'rtrwnet', 'kost', 'caferesto', 'eoffice', 'hris', 'undangan', 'tokoonline', 'cucimobil', 'barbershop', 'servishp', 'rental', 'sekolah', 'bimbel', 'pesantren', 'paud', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel'];
    const enabledAppsMap = platform.enabled_apps || {
      companyprofile: true,
      pamsimas: true,
      brilink: true,
      banksampah: true,
      catering: true,
      kontraktor: true,
      galongas: true,
      ziswaf: true,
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

    const visibleBuyoutPrices = visibleKeys.map((k) =>
      typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(k, platform) : 199000
    );
    const visibleComparePrices = visibleKeys.map((k) =>
      typeof getAppBuyoutComparePrice === 'function' ? getAppBuyoutComparePrice(k, platform) : 1490000
    );
    const visibleDiscountPcts = visibleKeys.map((k) =>
      typeof getAppDiscountInfo === 'function' ? getAppDiscountInfo(k, platform).discountPct : 87
    );
    const minBuyoutPrice = Math.min.apply(null, visibleBuyoutPrices);
    const maxBuyoutPrice = Math.max.apply(null, visibleBuyoutPrices);
    const minComparePrice = Math.min.apply(null, visibleComparePrices);
    const maxComparePrice = Math.max.apply(null, visibleComparePrices);
    const maxDiscountPct = Math.max.apply(null, visibleDiscountPcts);
    const shortBuyoutK =
      minBuyoutPrice >= 1000000
        ? `Rp ${(minBuyoutPrice / 1000000).toLocaleString('id-ID', { maximumFractionDigits: 2 })}jt`
        : minBuyoutPrice >= 1000 && minBuyoutPrice % 1000 === 0
        ? `Rp ${minBuyoutPrice / 1000}rb`
        : formatRp(minBuyoutPrice);
    const demoEnabled = platform.demo_public_enabled !== false;
    const faqsList = Array.isArray(platform.faqs) && platform.faqs.length > 0 ? platform.faqs : BUKAS_CONFIG.faqs;
    const activeAppMeta = BUKAS_CONFIG.appMeta[STATE.pricingApp] || BUKAS_CONFIG.appMeta.sekolah;
    const pricingMode = STATE.pricingMode === 'buyout' ? 'buyout' : 'monthly';
    const isBuyout = pricingMode === 'buyout';

    const allProducts = [
      {
        key: 'companyprofile',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Website Profil Perusahaan & B2B',
        isNew: true,
        title: 'Aplikasi Web Profil Perusahaan',
        shortSpec: '5 template modern responsive, editor layanan & portofolio WebP, kotak prospek RFQ + WA & ekspor HTML statis',
        demoId: 'tenant-companyprofile-nusantara',
      },
      {
        key: 'pamsimas',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Air Desa, PAMSIMAS & HIPPAM',
        isNew: true,
        title: 'Aplikasi PAMSIMAS & Air Desa',
        shortSpec: 'Catat meteran air m³ di HP, tarif progresif 3 blok otomatis, tagihan WA 1-klik, struk Bluetooth 58mm & QRIS 0%',
        demoId: 'tenant-pamsimas-tirta-mandiri',
      },
      {
        key: 'brilink',
        categoryGroup: 'jasa',
        categoryLabel: 'Agen BRILink, PPOB & Konter Pulsa',
        isNew: true,
        title: 'Aplikasi Agen BRILink & Konter',
        shortSpec: 'Pantau saldo Laci Tunai vs EDC/Bank/E-Wallet, tarif admin otomatis, tutup shift anti selisih & cetak struk 58mm',
        demoId: 'tenant-brilink-berkah-jaya',
      },
      {
        key: 'banksampah',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Bank Sampah Digital (BSU / BSI)',
        isNew: true,
        title: 'Aplikasi Bank Sampah Digital',
        shortSpec: 'Timbang pilah sampah, buku tabungan nasabah otomatis, tarik tunai/tukar sembako, stok gudang & laba pengepul',
        demoId: 'tenant-banksampah-hijau-lestari',
      },
      {
        key: 'catering',
        categoryGroup: 'retail',
        categoryLabel: 'Catering, Nasi Box, Bakery PO & MBG',
        isNew: true,
        title: 'Aplikasi Catering & Nasi Box PO',
        shortSpec: 'Jadwal PO & pelunasan DP, daftar belanja pasar otomatis dari resep HPP, papan dapur & cetak surat jalan A4',
        demoId: 'tenant-catering-dapur-nusantara',
      },
      {
        key: 'kontraktor',
        categoryGroup: 'jasa',
        categoryLabel: 'Kontraktor, Proyek, RAB & Tukang',
        isNew: true,
        title: 'Aplikasi Kas Proyek & Kontraktor',
        shortSpec: 'Kontrol serapan RAB vs realisasi, invoice termin proyek A4, absen & potong kasbon tukang mingguan otomatis',
        demoId: 'tenant-kontraktor-karya-bangun',
      },
      {
        key: 'galongas',
        categoryGroup: 'retail',
        categoryLabel: 'Depot Air Galon RO & Pangkalan Gas LPG',
        isNew: true,
        title: 'Aplikasi Depot Galon & Gas LPG',
        shortSpec: 'Stok isi vs kosong, pantau pinjaman galon/tabung LPG di pelanggan, kupon 10x gratis 1x, kurir & harga grosir',
        demoId: 'tenant-galongas-tirta-segar',
      },
      {
        key: 'ziswaf',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Lembaga Zakat, Infaq & Wakaf',
        isNew: true,
        title: 'Aplikasi ZISWAF & LAZ (PSAK 109)',
        shortSpec: 'Akuntansi PSAK 109, Bukti Setor Zakat (BSZ), Kotak Infaq/KOIN (UPZIS), 8 Asnaf, 5 Pilar BAST A4, Wakaf & QRIS 0%',
        demoId: 'tenant-laz-amanah',
      },
      {
        key: 'gereja',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Gereja, Jemaat & Pelayanan',
        isNew: true,
        title: 'Aplikasi Manajemen Gereja',
        shortSpec: 'Data jemaat & KK, jadwal ibadah & roster pelayan, persembahan QRIS 0%, warta digital, pokok doa & surat A4',
        demoId: 'tenant-gki-kasihkarunia',
      },
      {
        key: 'umroh',
        categoryGroup: 'jasa',
        categoryLabel: 'Travel Umroh, Haji & Halal Tour',
        isNew: true,
        title: 'Aplikasi Travel Umroh & Tour',
        shortSpec: 'Kloter Quad/Triple/Double, Manifest A4, Rooming List, Label Koper QR, paspor <7 bln, cicilan QRIS 0% & agen',
        demoId: 'tenant-alharamain',
      },
      {
        key: 'petshop',
        categoryGroup: 'jasa',
        categoryLabel: 'Pet Shop, Grooming & Pet Hotel',
        isNew: true,
        title: 'Aplikasi Pet Shop & Grooming',
        shortSpec: 'Kasir POS & Stok Opname pakan, antrean grooming 4 tahap, Pet Hotel + laporan harian WA, Bluetooth 58mm & QRIS 0%',
        demoId: 'tenant-pawshouse',
      },
      {
        key: 'warga',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Komunitas, RT/RW & DKM Masjid',
        isNew: true,
        title: 'Aplikasi Kas RT/RW & Masjid',
        shortSpec: 'Iuran warga (IPL/keamanan/sampah) 1-klik, surat pengantar A4, kas DKM masjid, Export Excel & QRIS 0%',
        demoId: 'tenant-rt05-harmoni',
      },
      {
        key: 'gym',
        categoryGroup: 'jasa',
        categoryLabel: 'Gym, Fitness, Pilates & Yoga Studio',
        isNew: true,
        title: 'Aplikasi Gym, Fitness & Studio',
        shortSpec: 'Check-In QR member, Daily Pass, paket Pilates/Yoga, Freeze cuti, jadwal kelas, Shift Kasir & Personal Trainer',
        demoId: 'tenant-pulse-gym',
      },
      {
        key: 'koperasi',
        categoryGroup: 'jasa',
        categoryLabel: 'Keuangan, Koperasi & Simpan Pinjam',
        isNew: true,
        title: 'Aplikasi Koperasi Simpan Pinjam',
        shortSpec: 'Simpanan Pokok/Wajib/Sukarela, pinjaman Flat/Anuitas, Akad A4, angsuran QRIS 0%, Export Excel & SHU RAT',
        demoId: 'tenant-ksp-sejahtera',
      },
      {
        key: 'olahraga',
        categoryGroup: 'jasa',
        categoryLabel: 'Olahraga, Padel, Badminton & Futsal',
        isNew: true,
        title: 'Aplikasi Booking Lapangan',
        shortSpec: 'Matriks jadwal per jam anti-bentrok, tarif Prime-Time, DP QRIS 0%, member kuota, Shift Kasir & sewa alat',
        demoId: 'tenant-arena-olahraga',
      },
      {
        key: 'rtrwnet',
        categoryGroup: 'jasa',
        categoryLabel: 'ISP Lokal, WiFi & RT-RW Net',
        isNew: true,
        title: 'Aplikasi Billing WiFi RT/RW Net',
        shortSpec: 'Pelanggan PPPoE, MikroTik REST API & auto-isolir 1-klik, voucher hotspot, ODP & portal pelanggan',
        demoId: 'tenant-wifi-nusantara',
      },
      {
        key: 'kost',
        categoryGroup: 'jasa',
        categoryLabel: 'Properti, Kost & Kontrakan',
        isNew: true,
        title: 'Aplikasi Kost & Kontrakan',
        shortSpec: 'Denah kamar, tagihan bulanan + kWh listrik, denda telat, kontrak A4, Bluetooth 58mm & portal penghuni',
        demoId: 'tenant-kost-harmoni',
      },
      {
        key: 'caferesto',
        categoryGroup: 'retail',
        categoryLabel: 'F&B, Cafe & Restoran',
        isNew: true,
        title: 'Aplikasi Kasir Cafe & Resto',
        shortSpec: 'Kasir F&B POS, denah meja & open bill, QR self-order, KDS dapur/bar, Shift Kasir & Stok Opname bahan',
        demoId: 'tenant-kopi-senja',
      },
      {
        key: 'eoffice',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Perkantoran & HR',
        isNew: true,
        title: 'Aplikasi E-Office & Arsip',
        shortSpec: 'Surat masuk/keluar, disposisi digital, TTE QR kop surat, arsip JRA, Export Excel & notulen',
        demoId: 'tenant-sinergi-office',
      },
      {
        key: 'hris',
        categoryGroup: 'perkantoran',
        categoryLabel: 'Perkantoran & HR',
        isNew: true,
        title: 'Aplikasi HRIS & Payroll',
        shortSpec: 'Absensi GPS/swafoto, cuti/lembur, BPJS & PPh 21 TER, Export Excel & slip gaji WA',
        demoId: 'tenant-nusantara-corp',
      },
      {
        key: 'undangan',
        categoryGroup: 'jasa',
        categoryLabel: 'Undangan & Event',
        isNew: true,
        title: 'Aplikasi Undangan Digital',
        shortSpec: 'Pernikahan & resmi instansi, unduh kartu PNG anti-phishing, QR check-in & Export Excel tamu',
        demoId: 'tenant-undangan-raya',
      },
      {
        key: 'tokoonline',
        categoryGroup: 'retail',
        categoryLabel: 'Toko Online & Katalog WA',
        isNew: true,
        title: 'Aplikasi Toko Online UMKM',
        shortSpec: 'Etalase web, Stok Opname, auto-kompres WebP ≤60 KB, CDN 0-EP & checkout WA/QRIS',
        demoId: 'tenant-kopi-nusantara',
      },
      {
        key: 'cucimobil',
        categoryGroup: 'jasa',
        categoryLabel: 'Cuci Mobil & Doorsmeer',
        isNew: true,
        title: 'Aplikasi Cuci Mobil & Motor',
        shortSpec: 'Kasir plat nomor, antrean 4 tahap, komisi, Shift Kasir & loyalitas 5x gratis 1x',
        demoId: 'tenant-kilat-doorsmeer',
      },
      {
        key: 'barbershop',
        categoryGroup: 'jasa',
        categoryLabel: 'Barbershop & Salon',
        isNew: true,
        title: 'Aplikasi Barbershop & Salon',
        shortSpec: 'Jasa + retail, Stok Opname produk, komisi capster, Shift Kasir & booking kursi',
        demoId: 'tenant-barber-raja',
      },
      {
        key: 'servishp',
        categoryGroup: 'jasa',
        categoryLabel: 'Servis HP & Elektronik',
        isNew: true,
        title: 'Aplikasi Servis HP & Elektronik',
        shortSpec: 'Tanda terima IMEI, ACC biaya WA, Stok Opname sparepart, Shift Kasir & garansi',
        demoId: 'tenant-dokter-gadget',
      },
      {
        key: 'rental',
        categoryGroup: 'jasa',
        categoryLabel: 'Rental & Sewa',
        isNew: true,
        title: 'Aplikasi Rental & Sewa',
        shortSpec: 'Anti double-booking, jaminan KTP, deposit, denda telat & Shift Kasir',
        demoId: 'tenant-nusantara-rental',
      },
      {
        key: 'bimbel',
        categoryGroup: 'pendidikan',
        categoryLabel: 'Bimbel & Kursus',
        isNew: false,
        title: 'Aplikasi Bimbel & Kursus',
        shortSpec: 'Absensi potong kuota, paket belajar, honor tentor & Export Excel',
        demoId: 'tenant-bimbel-cerdas',
      },
      {
        key: 'pesantren',
        categoryGroup: 'pendidikan',
        categoryLabel: 'Pesantren & Tahfidz',
        isNew: false,
        title: 'Aplikasi Pesantren & Tahfidz',
        shortSpec: 'Syahriah, PSB Online, mutaba\'ah tahfidz, uang saku cashless & portal wali',
        demoId: 'tenant-pondok-tahfidz',
      },
      {
        key: 'paud',
        categoryGroup: 'pendidikan',
        categoryLabel: 'PAUD & Daycare',
        isNew: false,
        title: 'Aplikasi PAUD & Daycare',
        shortSpec: 'Buku penghubung WA ortu, antar-jemput, denda telat & Export Excel',
        demoId: 'tenant-paud-ceria',
      },
      {
        key: 'sekolah',
        categoryGroup: 'pendidikan',
        categoryLabel: 'Pendidikan',
        isNew: false,
        title: 'Aplikasi SPP & Sekolah',
        shortSpec: 'SPP, PPDB Online, tabungan siswa, gaji guru, Export Excel & BKU',
        demoId: 'tenant-sdit-alhikmah',
      },
      {
        key: 'apotek',
        categoryGroup: 'kesehatan',
        categoryLabel: 'Farmasi & Obat',
        isNew: false,
        title: 'Aplikasi Kasir Apotek',
        shortSpec: 'Kasir OTC & resep, Stok Opname, barcode/QR, batch & alert ED',
        demoId: 'tenant-apotek-sehat',
      },
      {
        key: 'klinik',
        categoryGroup: 'kesehatan',
        categoryLabel: 'Dokter & Bidan',
        isNew: false,
        title: 'Aplikasi Klinik & Bidan',
        shortSpec: 'Antrean poli, Rekam Medis SOAP & ICD-10, resume A5 & kontrol WA',
        demoId: 'tenant-klinik-bunda',
      },
      {
        key: 'bengkel',
        categoryGroup: 'retail',
        categoryLabel: 'Otomotif & Servis',
        isNew: false,
        title: 'Aplikasi Bengkel & Servis',
        shortSpec: 'Work Order No. Pol, Stok Opname sparepart & oli, Shift Kasir & garansi',
        demoId: 'tenant-bengkel-maju',
      },
      {
        key: 'toko',
        categoryGroup: 'retail',
        categoryLabel: 'Retail & UMKM',
        isNew: false,
        title: 'Aplikasi Kasir Toko & Warung',
        shortSpec: 'Kasir POS cepat, Stok Opname, barcode/QR, Shift Kasir & laba harian',
        demoId: 'tenant-toko-berkah',
      },
      {
        key: 'percetakan',
        categoryGroup: 'retail',
        categoryLabel: 'Digital Printing',
        isNew: false,
        title: 'Aplikasi Percetakan & Printing',
        shortSpec: 'Hitung m², produksi, DP, Shift Kasir, Bluetooth 58mm & tagih WA',
        demoId: 'tenant-bintang-printing',
      },
      {
        key: 'laundry',
        categoryGroup: 'retail',
        categoryLabel: 'Laundry & Express',
        isNew: false,
        title: 'Aplikasi Laundry Kiloan',
        shortSpec: 'Kiloan/satuan, tracking 5 tahap, Shift Kasir, Bluetooth 58mm & nota WA',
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
        kicker: `Promo Diskon s/d ${maxDiscountPct}% · ${allProducts.length} Aplikasi Siap Pakai`,
        title: 'Untuk UMKM & Lembaga, Mulai Seikhlasnya.',
        subtitle: 'Bisa berlangganan aplikasi seikhlasnya per bulan, atau ambil promo Beli Putus domain sendiri — diskon besar dari Rp 1,49jt+ jadi Rp 199rb saja.',
        promoCompare: `${formatRp(minComparePrice)}+`,
        promoPrice: formatRp(minBuyoutPrice),
        promoBadge: `DISKON s/d ${maxDiscountPct}%`,
        ctaLabel: 'Lihat Promo 199rb',
        ctaAction: 'catalog',
        secondaryLabel: 'Baca Niat Kami',
        secondaryAction: 'niat',
      },
      {
        image: BUKAS_CONFIG.images.heroWhiteLabel || BUKAS_CONFIG.images.bannerBengkelUmkm,
        kicker: `Promo Diskon Besar s/d ${maxDiscountPct}% · Sekali Bayar Selamanya`,
        title: 'Beli Putus Merek Sendiri Hanya Rp 199rb.',
        subtitle: 'Dari harga normal di atas Rp 1,49 juta — cukup 1x bayar tanpa langganan bulanan, 100% domain & merek usaha milik Anda.',
        promoCompare: `${formatRp(minComparePrice)} – ${formatRp(maxComparePrice)}`,
        promoPrice: formatRp(minBuyoutPrice),
        promoBadge: `HEMAT s/d ${maxDiscountPct}%`,
        ctaLabel: 'Ambil Promo 199rb',
        ctaAction: 'buyoutMode',
        secondaryLabel: 'Tanya Admin',
        secondaryAction: 'waConsult',
      },
      {
        image: BUKAS_CONFIG.images.heroQrisCheckout || BUKAS_CONFIG.images.hero,
        kicker: 'QRIS 0% Potongan · Demo Gratis Tanpa Login',
        title: 'Coba Demo Gratis, Langsung Pakai Hari Ini.',
        subtitle: 'Tanpa potongan transaksi. Ringan dibuka di HP Android, iPhone & Komputer.',
        ctaLabel: 'Coba Demo Sekarang',
        ctaAction: 'catalog',
        secondaryLabel: 'Lihat Perbandingan',
        secondaryAction: 'whitelabel',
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
          const cardBuyout = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(card.key, platform) : 199000;
          const cardDisc =
            typeof getAppDiscountInfo === 'function'
              ? getAppDiscountInfo(card.key, platform)
              : { price: cardBuyout, comparePrice: 1490000, savings: Math.max(0, 1490000 - cardBuyout), discountPct: 87, hasDiscount: true };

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
                ${
                  card.isNew
                    ? '<span class="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-orange-600 text-white text-[10px] font-bold tracking-wide leading-none shadow-sm">BARU</span>'
                    : ''
                }
                ${
                  cardDisc.hasDiscount
                    ? `<span class="absolute top-2 right-2 px-2 py-1 sm:px-2.5 sm:py-1 rounded-md bg-rose-600 text-white font-mono text-[10px] sm:text-xs font-black tracking-tight leading-none shadow-md ring-1 ring-white/25 tabular-nums">DISKON ${cardDisc.discountPct}%</span>`
                    : ''
                }
              </button>

              <div class="p-2.5 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 sm:gap-3">
                <div class="min-w-0">
                  <button type="button" data-quickview-app="${card.key}" class="block w-full text-left min-w-0">
                    <h3 class="font-display font-bold text-[13px] sm:text-[15px] text-slate-900 group-hover:text-orange-700 transition-colors leading-snug line-clamp-2 min-h-[2.2rem] sm:min-h-[2.5rem]">${escapeHtml(card.title)}</h3>
                  </button>

                  ${
                    isBuyout
                      ? `
                    <div class="mt-2 rounded-xl bg-slate-950 border border-rose-500/40 px-2.5 py-2 sm:px-3 sm:py-2.5 text-white">
                      ${
                        cardDisc.hasDiscount
                          ? `<del class="block font-mono text-[11px] sm:text-[13px] font-bold text-slate-300 line-through decoration-rose-500 decoration-2 tabular-nums leading-none">${formatRp(cardDisc.comparePrice)}</del>`
                          : ''
                      }
                      <div class="mt-1 flex items-baseline gap-1.5 flex-wrap">
                        <span class="font-mono text-[18px] sm:text-2xl font-black text-amber-300 tracking-tight tabular-nums leading-none">${formatRp(cardBuyout)}</span>
                        <span class="text-[10px] sm:text-xs text-slate-300">Beli Putus</span>
                      </div>
                    </div>
                  `
                      : `
                    <button type="button" data-buyout-app="${card.key}" class="mt-2 w-full rounded-xl bg-gradient-to-br from-rose-50 via-orange-50/90 to-amber-50/70 border border-rose-200 hover:border-rose-400 px-2.5 py-2 sm:px-3 sm:py-2.5 text-left transition-all">
                      ${
                        cardDisc.hasDiscount
                          ? `<del class="block font-mono text-[11px] sm:text-[13px] font-bold text-slate-500 line-through decoration-rose-600 decoration-2 tabular-nums leading-none">${formatRp(cardDisc.comparePrice)}</del>`
                          : ''
                      }
                      <div class="mt-1 flex items-baseline gap-1.5 flex-wrap">
                        <span class="font-mono text-[17px] sm:text-[22px] font-black text-rose-600 tracking-tight tabular-nums leading-none">${formatRp(cardBuyout)}</span>
                        <span class="text-[10px] sm:text-xs font-semibold text-slate-600 whitespace-nowrap">Beli Putus</span>
                      </div>
                    </button>
                    <div class="mt-1.5 rounded-lg bg-emerald-50/80 border border-emerald-200/80 px-2 py-1.5 sm:px-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 leading-tight">
                      <span class="text-[10px] sm:text-[11px] font-medium text-slate-600">Berlangganan Aplikasi</span>
                      <strong class="font-display text-xs font-extrabold text-emerald-700">Seikhlasnya</strong>
                    </div>
                  `
                  }
                </div>

                <div class="space-y-1.5 sm:space-y-2">
                  <div class="flex items-center gap-1.5">
                    <button type="button" data-quickview-app="${card.key}" class="flex-1 min-w-0 min-h-[38px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-[11px] sm:text-xs font-semibold hover:bg-slate-100 hover:text-slate-900 hover:border-slate-300 active:scale-[0.99] transition-all whitespace-nowrap">
                      <i data-lucide="list-checks" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
                      <span class="truncate">Lihat Fitur</span>
                    </button>
                    <button type="button" data-share-app="${card.key}" class="min-w-[38px] sm:min-w-[40px] min-h-[38px] sm:min-h-[40px] px-2.5 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 active:scale-[0.99] transition-all shrink-0" title="Bagikan ${escapeHtml(card.title)} ke WhatsApp &amp; Sosmed" aria-label="Bagikan ${escapeHtml(card.title)}">
                      <i data-lucide="share-2" class="w-3.5 h-3.5 shrink-0"></i>
                    </button>
                  </div>
                  <div class="${demoEnabled ? 'grid grid-cols-2 gap-1.5 sm:gap-2' : ''}">
                    ${
                      demoEnabled
                        ? `
                      <button type="button" data-demo-tenant="${card.demoId}" class="min-h-[40px] sm:min-h-[42px] inline-flex items-center justify-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold hover:bg-slate-900 hover:text-white hover:border-slate-900 active:scale-[0.99] transition-all whitespace-nowrap">
                        Demo
                      </button>
                      <button type="button" ${isBuyout ? `data-buyout-app="${card.key}"` : `data-buy-app="${card.key}"`} class="min-h-[40px] sm:min-h-[42px] inline-flex items-center justify-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 active:scale-[0.99] shadow-sm shadow-orange-600/20 transition-all whitespace-nowrap">
                        ${isBuyout ? 'Beli' : 'Pakai'}
                      </button>`
                        : `
                      <button type="button" ${isBuyout ? `data-buyout-app="${card.key}"` : `data-buy-app="${card.key}"`} class="w-full min-h-[40px] sm:min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 active:scale-[0.99] shadow-sm shadow-orange-600/20 transition-all whitespace-nowrap">
                        ${isBuyout ? 'Beli Lisensi' : 'Pakai Sukarela'}
                      </button>`
                    }
                  </div>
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

              <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
                <a href="#niat-pengabdian" class="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Niat Kami</a>
                <a href="#pilihan-aplikasi" class="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Katalog</a>
                <a href="#white-label" class="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Paket &amp; Lisensi</a>
                <button type="button" id="nav-affiliate-btn" class="text-emerald-700 font-semibold hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0">Affiliate WL</button>
                <a href="#artikel-panduan" class="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Artikel</a>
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
                <a href="#niat-pengabdian" data-mobile-nav-link class="py-1.5 hover:text-slate-900">Niat Pengabdian Kami</a>
                <a href="#pilihan-aplikasi" data-mobile-nav-link class="py-1.5 hover:text-slate-900">Katalog Aplikasi</a>
                <a href="#request-aplikasi" data-mobile-nav-link class="py-1.5 hover:text-slate-900">Request Aplikasi Custom</a>
                <a href="#white-label" data-mobile-nav-link class="py-1.5 font-semibold text-orange-700 hover:text-orange-800">Paket &amp; Beli Putus</a>
                <button type="button" id="nav-affiliate-btn-mobile" class="py-1.5 text-left font-semibold text-emerald-700 hover:text-emerald-800">Program Affiliate White-Label</button>
                <a href="#artikel-panduan" data-mobile-nav-link class="py-1.5 hover:text-slate-900">Artikel &amp; Panduan SEO</a>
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
                        <p class="hidden sm:block text-sm sm:text-base text-slate-100 mt-2 leading-snug max-w-md drop-shadow-sm">
                          ${escapeHtml(slide.subtitle)}
                        </p>
                        ${
                          slide.promoPrice
                            ? `<div class="mt-2.5 sm:mt-3 inline-flex items-center gap-2 sm:gap-2.5 flex-wrap rounded-xl bg-slate-950/75 border border-rose-500/45 px-3 py-1.5 sm:px-3.5 sm:py-2 backdrop-blur-sm">
                                <span class="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[10px] sm:text-[11px] font-black leading-none tabular-nums">${escapeHtml(slide.promoBadge || '')}</span>
                                <del class="font-mono text-xs sm:text-sm font-bold text-slate-300 line-through decoration-rose-500 decoration-2 tabular-nums">${escapeHtml(slide.promoCompare || '')}</del>
                                <span class="font-mono text-base sm:text-xl font-black text-amber-300 tracking-tight tabular-nums leading-none">${escapeHtml(slide.promoPrice)}</span>
                              </div>`
                            : ''
                        }
                        <div class="mt-3 sm:mt-5 flex flex-wrap items-center gap-2.5 sm:gap-3">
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

            <!-- 4-METRIC PROOF STRIP -->
            <div class="mt-2.5 sm:mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
              <div class="rounded-xl bg-white border border-slate-200/90 px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-3">
                <span class="font-mono text-lg sm:text-2xl font-extrabold text-orange-600 tabular-nums shrink-0 leading-tight">${allProducts.length}</span>
                <span class="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">Aplikasi Siap Pakai</span>
              </div>
              <div class="rounded-xl bg-white border border-slate-200/90 px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-3">
                <span class="font-display text-base sm:text-lg font-extrabold text-emerald-700 shrink-0 leading-tight">Seikhlasnya</span>
                <span class="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">Berlangganan Aplikasi</span>
              </div>
              <div class="rounded-xl bg-white border border-slate-200/90 px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-3">
                <span class="font-mono text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums shrink-0 leading-tight">0%</span>
                <span class="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">Potongan QRIS &amp; Transaksi</span>
              </div>
              <div class="rounded-xl bg-gradient-to-r from-rose-50 to-orange-50 border border-rose-200 px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                <div class="shrink-0 leading-none">
                  <del class="block font-mono text-[11px] sm:text-xs font-bold text-slate-500 line-through decoration-rose-600 decoration-2 tabular-nums">${formatRp(minComparePrice)}</del>
                  <span class="font-mono text-lg sm:text-2xl font-black text-rose-600 tracking-tight tabular-nums">${shortBuyoutK}</span>
                </div>
                <div class="leading-tight">
                  <span class="inline-block px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[9px] font-black tabular-nums">DISKON s/d ${maxDiscountPct}%</span>
                  <span class="block text-[11px] sm:text-xs font-bold text-slate-800 mt-0.5">Promo Beli Putus 1x Bayar</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 1B: NIAT PENGABDIAN MASYARAKAT -->
        <section id="niat-pengabdian" class="py-6 sm:py-8 scroll-mt-16">
          <div class="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8">
            <div class="rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-8 lg:p-10 shadow-sm">
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
                <div class="lg:col-span-7 space-y-3.5">
                  <div class="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
                    <i data-lucide="heart-handshake" class="w-4 h-4 shrink-0"></i>
                    <span>Dari Hati untuk Pengabdian Masyarakat</span>
                  </div>
                  <h2 class="font-display font-extrabold text-xl sm:text-3xl text-slate-900 tracking-tight leading-snug text-balance">
                    Kami Percaya Teknologi yang Baik Tidak Seharusnya Memberatkan Usaha Kecil &amp; Lembaga Sosial.
                  </h2>
                  <p class="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                    Website <strong>mdigi.my.id</strong> lahir dari niat tulus <strong>pengabdian masyarakat</strong> — agar pemilik warung, bengkel, laundry, klinik desa, sekolah, pesantren, masjid, gereja, koperasi, hingga pengurus RT/RW bisa memiliki pencatatan digital yang rapi tanpa harus terbebani biaya langganan mahal setiap bulan.
                  </p>
                  <p class="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                    Karena itu, biaya berlangganan aplikasi di sini sepenuhnya <strong>sukarela / seikhlasnya</strong> untuk patungan merawat website, domain, dan server agar tetap menyala bagi semua orang. Tidak ada tarif patokan yang memberatkan — cukup berkontribusi sesuai keikhlasan dan kemampuan Anda setiap <strong>1 bulan sekali</strong>.
                  </p>
                </div>

                <div class="lg:col-span-5 space-y-3">
                  <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-4 sm:p-5 space-y-3">
                    <div class="text-xs font-bold text-slate-900 uppercase tracking-wider">Bagaimana Skema Ini Bekerja?</div>
                    <ul class="space-y-2.5 text-xs sm:text-sm text-slate-700">
                      <li class="flex items-start gap-2.5">
                        <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                        <span><strong>Kontribusi Seikhlasnya:</strong> Tidak ada patokan harga — berapa pun nominal yang Anda ikhlaskan sangat berarti untuk biaya server &amp; perawatan web.</span>
                      </li>
                      <li class="flex items-start gap-2.5">
                        <i data-lucide="calendar-clock" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                        <span><strong>Berlaku 1 Bulan (30 Hari):</strong> Hanya ada satu durasi bulanan agar perawatan server tetap terjaga dan akun aktif terus terdata.</span>
                      </li>
                      <li class="flex items-start gap-2.5">
                        <i data-lucide="award" class="w-4 h-4 text-orange-600 shrink-0 mt-0.5"></i>
                        <span><strong>Opsi Beli Putus Tetap Tersedia:</strong> Ingin pasang di domain &amp; hosting sendiri selamanya? Lisensi White-Label tetap tersedia dengan tarif tetap ${formatRp(minBuyoutPrice)}/lisensi.</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 2: KATALOG PRODUK APLIKASI (ETALASE 2-KOLOM MOBILE / 4-KOLOM DESKTOP) -->
        <section id="pilihan-aplikasi" class="pb-12 pt-2 flex-1">
          <div class="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8">
            <!-- PROMO DISKON BESAR SPOTLIGHT STRIP -->
            <div class="mb-4 sm:mb-5 rounded-2xl bg-slate-950 text-white border border-rose-500/35 px-4 py-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg shadow-slate-950/10">
              <div class="space-y-1.5">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-[11px] sm:text-xs font-black tracking-wide tabular-nums">PROMO DISKON BESAR s/d ${maxDiscountPct}%</span>
                  <span class="text-xs font-semibold text-orange-300">Berlaku untuk Semua ${allProducts.length} Aplikasi</span>
                </div>
                <h2 class="font-display font-extrabold text-lg sm:text-2xl text-white leading-tight tracking-tight">
                  Beli Putus Lisensi White-Label — Sekali Bayar, Aktif Selamanya
                </h2>
                <p class="text-xs sm:text-sm text-slate-300">
                  100% domain &amp; merek usaha sendiri tanpa biaya bulanan, atau tetap bisa <strong class="text-emerald-400">Berlangganan Aplikasi Seikhlasnya</strong> per bulan.
                </p>
              </div>
              <div class="flex items-center justify-between md:justify-end gap-4 pt-3 md:pt-0 border-t md:border-t-0 border-slate-800 shrink-0">
                <div class="md:text-right">
                  <div class="text-[10px] sm:text-xs font-semibold text-slate-400">Harga Normal per Lisensi</div>
                  <del class="block font-mono text-sm sm:text-base font-bold text-slate-300 line-through decoration-rose-500 decoration-2 tabular-nums mt-0.5">${formatRp(minComparePrice)} – ${formatRp(maxComparePrice)}</del>
                  <div class="mt-1 flex items-baseline md:justify-end gap-1.5">
                    <span class="font-mono text-2xl sm:text-4xl font-black text-amber-300 tracking-tight tabular-nums leading-none">${formatRp(minBuyoutPrice)}</span>
                    <span class="text-xs font-semibold text-slate-300">/lisensi</span>
                  </div>
                </div>
              </div>
            </div>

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

                <!-- Berlangganan Aplikasi / Beli Putus Toggle -->
                <div class="grid grid-cols-2 sm:inline-flex items-center p-1 bg-white border border-slate-200 rounded-lg shrink-0">
                  <button type="button" data-billing-cycle="monthly" class="px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap text-center ${
                    pricingMode === 'monthly' ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:text-slate-900'
                  }">Berlangganan Aplikasi</button>
                  <button type="button" data-billing-cycle="buyout" class="px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap text-center ${
                    pricingMode === 'buyout' ? 'bg-slate-950 text-orange-400' : 'text-orange-700 hover:bg-orange-50'
                  }">Beli Putus · Promo ${shortBuyoutK}</button>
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
                    <span>Bisa pilih berlangganan aplikasi seikhlasnya (1 bulan) atau beli putus domain sendiri</span>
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
                        <option value="Berlangganan Aplikasi (Seikhlasnya / 1 Bulan)">Berlangganan Aplikasi (Seikhlasnya / 1 Bulan)</option>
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
              <div class="text-xs font-semibold text-emerald-700">Dua Pilihan Sesuai Kebutuhan Anda</div>
              <h2 class="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight mt-1 text-balance">
                Berlangganan Aplikasi Seikhlasnya atau Beli Putus Merek Sendiri
              </h2>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-stretch">
              <!-- Opsi 1: Berlangganan Aplikasi Seikhlasnya -->
              <div class="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 sm:p-7 flex flex-col justify-between gap-6">
                <div class="space-y-4">
                  <div class="text-sm font-bold text-emerald-700">Berlangganan Aplikasi · Seikhlasnya</div>
                  <div class="flex items-baseline gap-1.5 flex-wrap">
                    <span class="font-display text-3xl sm:text-4xl font-extrabold text-emerald-700 leading-none">Seikhlasnya</span>
                    <span class="text-xs sm:text-sm text-slate-500 font-medium">/ 1 bulan (30 hari)</span>
                  </div>
                  <p class="text-xs text-slate-600 leading-relaxed">
                    Untuk patungan perawatan website, domain &amp; server mdigi.my.id sesuai keikhlasan Anda, diperpanjang setiap 1 bulan sekali.
                  </p>
                  <ul class="space-y-2.5 text-sm text-slate-700 pt-2 border-t border-slate-200/80">
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0"></i> Terima beres tanpa beli domain &amp; hosting</li>
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0"></i> Aktif 5 menit di HP Android, iPhone &amp; laptop</li>
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0"></i> Durasi 1 bulan, diperpanjang sukarela tiap bulan</li>
                  </ul>
                </div>
                <button type="button" data-slide-cta="catalog" class="w-full py-3 px-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-bold hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors whitespace-nowrap">
                  Berlangganan Aplikasi (Seikhlasnya)
                </button>
              </div>

              <!-- Opsi 2: Beli Putus White-Label (Promo Harga Coret Diskon Besar) -->
              <div class="rounded-2xl bg-slate-950 text-white p-6 sm:p-7 flex flex-col justify-between gap-6 border border-rose-500/40 shadow-xl shadow-slate-950/15">
                <div class="space-y-4">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm font-bold text-orange-400">Beli Putus White-Label</span>
                    <span class="px-2 py-1 rounded bg-rose-600 text-white font-mono text-xs font-black tabular-nums">DISKON s/d ${maxDiscountPct}%</span>
                  </div>
                  <div class="space-y-1.5">
                    <div class="flex items-center gap-2 flex-wrap text-xs sm:text-sm">
                      <span class="text-slate-400">Harga Normal</span>
                      <del class="font-mono text-base sm:text-xl font-bold text-slate-300 line-through decoration-rose-500 decoration-2 tabular-nums">${minComparePrice === maxComparePrice ? formatRp(minComparePrice) : `${formatRp(minComparePrice)} – ${formatRp(maxComparePrice)}`}</del>
                    </div>
                    <div class="flex items-baseline gap-2 flex-wrap">
                      <span class="font-mono text-4xl sm:text-5xl font-black text-amber-300 tracking-tight tabular-nums leading-none">${formatRp(minBuyoutPrice)}</span>
                      <span class="text-xs sm:text-sm text-slate-300 font-semibold">/lisensi · 1x bayar selamanya</span>
                    </div>
                  </div>
                  <p class="text-xs text-slate-300 leading-relaxed">
                    Untuk usaha, instansi, atau lembaga yang ingin memasang aplikasi secara mandiri di domain &amp; server sendiri dengan merek sendiri tanpa biaya bulanan.
                  </p>
                  <ul class="space-y-2.5 text-sm text-slate-200 pt-2 border-t border-slate-800">
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-orange-400 shrink-0"></i> Hemat lebih dari Rp 1,29 juta per lisensi dari harga normal</li>
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-orange-400 shrink-0"></i> 100% domain, logo &amp; merek milik Anda sendiri</li>
                    <li class="flex items-center gap-2.5"><i data-lucide="check" class="w-4 h-4 text-orange-400 shrink-0"></i> File standalone + installer 1 klik siap pakai</li>
                  </ul>
                </div>
                <div class="space-y-2">
                  <button type="button" data-slide-cta="buyoutMode" class="w-full py-3 px-4 rounded-xl bg-orange-600 text-white text-sm font-extrabold hover:bg-orange-500 transition-colors shadow-lg shadow-orange-950/40 whitespace-nowrap">
                    Ambil Promo ${formatRp(minBuyoutPrice)} Sekarang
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

        <!-- SECTION 3B: ARTIKEL & PANDUAN SEO -->
        ${(() => {
          const allPubArticles = API.getArticles ? API.getArticles(false) : [];
          if (allPubArticles.length === 0) return '';
          const activeArtCat = STATE.landingArticleCat || 'all';
          const filteredArticles =
            activeArtCat === 'all'
              ? allPubArticles
              : allPubArticles.filter((a) => a.category === activeArtCat);
          const visibleArticles = STATE.landingArticlesExpanded
            ? filteredArticles
            : filteredArticles.slice(0, 6);
          const hasMoreArticles = filteredArticles.length > 6;
          const artCategories = [{ id: 'all', label: 'Semua Panduan' }].concat(BUKAS_CONFIG.articleCategories || []);
          return `
        <section id="artikel-panduan" class="py-12 bg-white border-t border-slate-200">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div class="max-w-2xl space-y-1.5">
                <div class="text-xs font-bold text-emerald-700 tracking-wide">Artikel &amp; Panduan Operasional (${allPubArticles.length} Panduan)</div>
                <h2 class="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight">
                  Tips Kelola Usaha &amp; Lembaga Lebih Rapi
                </h2>
                <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Panduan troubleshooting hosting cPanel, domain, DNS, SSL HTTPS, MySQL &amp; PageSpeed, hingga tips kelola kasir POS UMKM, cafe QR menu, ZISWAF PSAK 109, apotek, klinik, RT/RW Net MikroTik dan sekolah.
                </p>
              </div>
              <div class="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
                ${artCategories
                  .map((c) => {
                    const isAct = activeArtCat === c.id;
                    return `
                      <button type="button" data-landing-art-cat="${escapeHtml(c.id)}" class="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isAct
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                      }">
                        ${escapeHtml(c.label)}
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              ${
                visibleArticles.length === 0
                  ? `<div class="col-span-full py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-2xl">Belum ada artikel untuk kategori ini.</div>`
                  : visibleArticles
                      .map((art) => {
                        const img = resolveArticleCoverImage(art);
                        const relMeta =
                          art.related_app && BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[art.related_app]
                            ? BUKAS_CONFIG.appMeta[art.related_app]
                            : null;
                        return `
                          <article class="group bg-white rounded-2xl border border-slate-200 overflow-hidden hover:border-slate-300 hover:shadow-md transition-all flex flex-col">
                            <a href="/?artikel=${encodeURIComponent(art.slug)}" data-open-article="${escapeHtml(art.slug)}" class="block aspect-[16/9] bg-slate-100 overflow-hidden">
                              <img
                                src="${escapeHtml(img)}"
                                alt="${escapeHtml(art.title)}"
                                loading="lazy"
                                decoding="async"
                                referrerpolicy="no-referrer"
                                onerror="this.style.display='none'"
                                class="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                              />
                            </a>
                            <div class="p-5 flex-1 flex flex-col justify-between gap-4">
                              <div class="space-y-2">
                                <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-slate-500">
                                  <span class="text-emerald-700 font-bold">${escapeHtml(getArticleCategoryLabel(art.category))}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>${escapeHtml(art.read_time || '5 mnt baca')}</span>
                                  ${art.published_at ? `<span aria-hidden="true">·</span><span>${escapeHtml(formatDateID(art.published_at))}</span>` : ''}
                                </div>
                                <a href="/?artikel=${encodeURIComponent(art.slug)}" data-open-article="${escapeHtml(art.slug)}" class="block font-display font-bold text-base text-slate-900 group-hover:text-emerald-700 transition-colors leading-snug line-clamp-2">
                                  ${escapeHtml(art.title)}
                                </a>
                                <p class="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2">
                                  ${escapeHtml(art.excerpt || '')}
                                </p>
                              </div>
                              <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                <a href="/?artikel=${encodeURIComponent(art.slug)}" data-open-article="${escapeHtml(art.slug)}" class="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800 whitespace-nowrap">
                                  <span>Baca Panduan</span>
                                  <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                                </a>
                                ${
                                  relMeta
                                    ? `<span class="text-[11px] font-medium text-slate-500 truncate">${escapeHtml(relMeta.label)}</span>`
                                    : ''
                                }
                              </div>
                            </div>
                          </article>
                        `;
                      })
                      .join('')
              }
            </div>

            ${
              hasMoreArticles
                ? `
              <div class="flex justify-center pt-2">
                <button type="button" id="landing-articles-toggle-btn" class="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs sm:text-sm font-bold hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap">
                  <span>${STATE.landingArticlesExpanded ? 'Tampilkan Lebih Ringkas' : `Lihat Semua Panduan (${filteredArticles.length} Artikel)`}</span>
                  <i data-lucide="${STATE.landingArticlesExpanded ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 text-emerald-600"></i>
                </button>
              </div>
            `
                : ''
            }
          </div>
        </section>
          `;
        })()}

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
                <a href="#artikel-panduan" class="hover:text-white transition-colors">Artikel &amp; Panduan</a>
                <button type="button" id="footer-affiliate-btn" class="text-emerald-400 hover:text-emerald-300 font-semibold transition-colors">Affiliate White-Label</button>
                <button type="button" id="footer-changelog-btn" class="text-orange-400 hover:text-orange-300 font-semibold transition-colors">Update ${escapeHtml(API.getLatestVersion ? API.getLatestVersion() : 'v2.10.0')}</button>
                <button type="button" id="footer-terms-btn" class="hover:text-white transition-colors">Syarat &amp; Ketentuan</button>
                <button type="button" id="footer-privacy-btn" class="hover:text-white transition-colors">Kebijakan Privasi (UU PDP)</button>
                <button type="button" id="footer-abuse-btn" class="hover:text-rose-300 transition-colors">Laporkan Penyalahgunaan</button>
                <button type="button" id="footer-share-btn" class="hover:text-white transition-colors">Bagikan Web</button>
              </div>
            </div>
            <div class="pt-4 border-t border-slate-800/80 text-[11px] text-slate-500 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>mdigi.my.id hadir dengan niat pengabdian masyarakat sebagai penyedia perangkat lunak (Cloud Sukarela &amp; Lisensi White-Label). Seluruh konten, transaksi, dokumen, dan operasional pada akun/domain merupakan tanggung jawab penuh masing-masing pengguna sesuai hukum Republik Indonesia.</span>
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
      scopeEl.querySelectorAll('[data-share-app]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openShareAppModal(btn.getAttribute('data-share-app'));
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
      refreshIcons();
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
        } else if (action === 'niat') {
          const el = document.getElementById('niat-pengabdian');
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
          UI.openWaModal({
            phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
            recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
            title: 'Konsultasi & Pemesanan ' + (platform.brand_name || 'mdigi.my.id'),
            message: `Halo *${platform.owner_name || 'Admin mdigi.my.id'}*, saya ingin tanya & pakai aplikasi ${activeAppMeta.label} (Kontribusi Sukarela 1 Bulan atau Beli Putus White-Label).`,
          });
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

    // Landing Article category filter, expand toggle & open reader
    root.querySelectorAll('[data-landing-art-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.landingArticleCat = btn.getAttribute('data-landing-art-cat') || 'all';
        STATE.landingArticlesExpanded = false;
        renderLandingPage(root);
        refreshIcons();
        const el = document.getElementById('artikel-panduan');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      });
    });
    const artToggleBtn = document.getElementById('landing-articles-toggle-btn');
    if (artToggleBtn) {
      artToggleBtn.addEventListener('click', () => {
        STATE.landingArticlesExpanded = !STATE.landingArticlesExpanded;
        renderLandingPage(root);
        refreshIcons();
      });
    }
    root.querySelectorAll('[data-open-article]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        openArticlePage(el.getAttribute('data-open-article'));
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

    // Billing cycle switch (Sukarela 1 Bulan / Beli Putus)
    root.querySelectorAll('[data-billing-cycle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-billing-cycle') === 'buyout' ? 'buyout' : 'monthly';
        STATE.pricingMode = nextMode;
        STATE.pricingAnnual = false;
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
      UI.openWaModal({
        phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
        recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
        title: 'Tanya / Aktivasi ' + (platform.brand_name || 'mdigi.my.id') + ' via WhatsApp',
        message: `Halo *${platform.owner_name || 'Admin mdigi.my.id'}*, saya ingin tanya & pakai aplikasi ${activeAppMeta.label} (Kontribusi Sukarela 1 Bulan / Beli Putus White-Label).`,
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

    const navAffBtn = document.getElementById('nav-affiliate-btn');
    if (navAffBtn) navAffBtn.addEventListener('click', () => openAffiliatePortal('register'));
    const navAffMobile = document.getElementById('nav-affiliate-btn-mobile');
    if (navAffMobile) {
      navAffMobile.addEventListener('click', () => {
        STATE.landingMobileMenuOpen = false;
        const panel = document.getElementById('landing-mobile-panel');
        if (panel) panel.classList.add('hidden');
        openAffiliatePortal('register');
      });
    }
    const footerAffBtn = document.getElementById('footer-affiliate-btn');
    if (footerAffBtn) footerAffBtn.addEventListener('click', () => openAffiliatePortal('register'));

    const footerShare = document.getElementById('footer-share-btn');
    if (footerShare) footerShare.addEventListener('click', openShareWebModal);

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
     3. BAGIAN B — PANEL SUPER ADMIN OWNER (mdigi.my.id)
     ======================================================================== */
  function openCreateTenantModal(prefill) {
    const pre = prefill && typeof prefill === 'object' ? prefill : {};

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Tenant Baru</h3>
            <p class="text-xs text-slate-500 mt-0.5">Langganan cloud bersifat sukarela (seikhlasnya) dengan masa aktif 1 bulan (30 hari) per periode.</p>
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
                <option value="companyprofile">Aplikasi Web Profil Perusahaan</option>
                <option value="pamsimas">mdigi PAMSIMAS &amp; Air Desa (HIPPAM)</option>
                <option value="brilink">mdigi Agen BRILink &amp; Konter PPOB</option>
                <option value="banksampah">mdigi Bank Sampah Digital (BSU/BSI)</option>
                <option value="catering">mdigi Catering, Nasi Box &amp; Bakery PO</option>
                <option value="kontraktor">mdigi Kas Proyek, Kontraktor &amp; RAB</option>
                <option value="galongas">mdigi Depot Air Galon &amp; Pangkalan Gas</option>
                <option value="ziswaf">mdigi ZISWAF &amp; LAZ (PSAK 109)</option>
                <option value="gereja">mdigi Manajemen Gereja &amp; Jemaat</option>
                <option value="umroh">mdigi Travel Umroh &amp; Tour</option>
                <option value="petshop">mdigi Pet Shop, Grooming &amp; Pet Hotel</option>
                <option value="warga">mdigi Kas RT/RW &amp; DKM Masjid</option>
                <option value="gym">mdigi Gym, Fitness &amp; Studio</option>
                <option value="koperasi">mdigi Koperasi Simpan Pinjam</option>
                <option value="olahraga">mdigi Booking Lapangan</option>
                <option value="rtrwnet">mdigi Billing WiFi / RT-RW Net</option>
                <option value="kost">mdigi Kost &amp; Kontrakan</option>
                <option value="caferesto">mdigi Cafe &amp; Resto</option>
                <option value="eoffice">mdigi E-Office &amp; Arsip</option>
                <option value="hris">mdigi HRIS &amp; Payroll</option>
                <option value="undangan">mdigi Undangan &amp; Event</option>
                <option value="tokoonline">mdigi Toko Online UMKM</option>
                <option value="cucimobil">mdigi Cuci Mobil &amp; Motor</option>
                <option value="barbershop">mdigi Barbershop &amp; Salon</option>
                <option value="servishp">mdigi Servis HP &amp; Elektronik</option>
                <option value="rental">mdigi Rental &amp; Sewa</option>
                <option value="sekolah" selected>mdigi Sekolah</option>
                <option value="bimbel">mdigi Bimbel &amp; Kursus</option>
                <option value="pesantren">mdigi Pesantren &amp; Tahfidz</option>
                <option value="paud">mdigi PAUD &amp; Daycare</option>
                <option value="toko">mdigi Toko Umum</option>
                <option value="bengkel">mdigi Bengkel</option>
                <option value="percetakan">mdigi Percetakan</option>
                <option value="laundry">mdigi Laundry</option>
                <option value="apotek">mdigi Apotek</option>
                <option value="klinik">mdigi Klinik &amp; Bidan</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Periode Masa Aktif</label>
              <input type="hidden" name="duration_days" value="30" />
              <div class="w-full px-3.5 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-800">
                1 Bulan (30 Hari) · Sukarela
              </div>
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
          </div>

          <div class="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-[11px] text-slate-600 leading-relaxed">
            Setiap aktivasi atau perpanjangan langganan cloud selalu berlaku <strong>1 bulan (30 hari)</strong> dan diperbarui kembali setiap bulan dengan kontribusi sukarela seikhlasnya.
          </div>

          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              <i data-lucide="plus-circle" class="w-4 h-4"></i>
              Aktifkan Tenant (+30 Hr)
            </button>
          </div>
        </form>
      </div>
    `);

    const appSelect = document.getElementById('sa-new-app-type');
    const form = document.getElementById('sa-create-tenant-form');
    if (form) {
      if (pre.name && form.elements.name) form.elements.name.value = String(pre.name);
      if (pre.app_type && appSelect && Array.from(appSelect.options).some((o) => o.value === pre.app_type)) {
        appSelect.value = pre.app_type;
      }
      if (pre.admin_wa && form.elements.admin_wa) form.elements.admin_wa.value = String(pre.admin_wa);
      if (pre.subdomain && form.elements.subdomain) form.elements.subdomain.value = String(pre.subdomain);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const created = API.createTenant({
          name: String(fd.get('name') || ''),
          subdomain: String(fd.get('subdomain') || ''),
          app_type: String(fd.get('app_type') || 'sekolah'),
          admin_wa: String(fd.get('admin_wa') || ''),
          duration_days: 30,
        });
        if (pre.orderId && window.CloudSync && typeof window.CloudSync.updateOrderStatus === 'function') {
          await window.CloudSync.updateOrderStatus('order', pre.orderId, 'aktif');
        }
        UI.closeModal();
        UI.toast(`Tenant "${created.name}" (${created.subdomain}.mdigi.my.id) aktif 1 bulan (+30 hari)!`, 'success');
        renderAll();
      });
    }
  }


  function renderSuperAdmin(root) {
    PWA.resetManifestToDefault();
    updateViewSeoMeta({ view: 'superadmin', tabId: STATE.superAdminTab });
    const platform = API.getPlatformConfig();
    const tenants = API.getTenants();
    const enriched = tenants.map((t) => ({ tenant: t, status: getTenantStatus(t) }));
    const storageStats = API.getStorageStats();

    const allAppKeysSA = ['companyprofile', 'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'ziswaf', 'gereja', 'umroh', 'petshop', 'warga', 'gym', 'koperasi', 'olahraga', 'rtrwnet', 'kost', 'caferesto', 'eoffice', 'hris', 'undangan', 'tokoonline', 'cucimobil', 'barbershop', 'servishp', 'rental', 'sekolah', 'bimbel', 'pesantren', 'paud', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel'];
    const allBuyoutPricesSA = allAppKeysSA.map((k) =>
      typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(k, platform) : 199000
    );
    const minBuyoutSA = Math.min.apply(null, allBuyoutPricesSA);
    const warningDays = Number(platform.warning_days) || 5;
    const priceRangeShort = 'Sukarela / 1 Bln';
    const enabledApps = platform.enabled_apps || {
      companyprofile: true,
      pamsimas: true,
      brilink: true,
      banksampah: true,
      catering: true,
      kontraktor: true,
      galongas: true,
      ziswaf: true,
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
    const activeCompanyProfile = activeItems.filter((x) => x.tenant.app_type === 'companyprofile').length;
    const activePamsimas = activeItems.filter((x) => x.tenant.app_type === 'pamsimas').length;
    const activeBrilink = activeItems.filter((x) => x.tenant.app_type === 'brilink').length;
    const activeBanksampah = activeItems.filter((x) => x.tenant.app_type === 'banksampah').length;
    const activeCatering = activeItems.filter((x) => x.tenant.app_type === 'catering').length;
    const activeKontraktor = activeItems.filter((x) => x.tenant.app_type === 'kontraktor').length;
    const activeGalongas = activeItems.filter((x) => x.tenant.app_type === 'galongas').length;
    const activeZiswaf = activeItems.filter((x) => x.tenant.app_type === 'ziswaf').length;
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

    const tenantSearchQ = (STATE.superAdminSearch || '').trim().toLowerCase();
    const tenantSearchDigits = tenantSearchQ.replace(/[^0-9]/g, '');
    const filteredTenants = enriched.filter((x) => {
      if (STATE.superAdminFilter !== 'all' && x.tenant.app_type !== STATE.superAdminFilter) return false;
      if (tenantSearchQ) {
        const renewCode = String(computeRenewalUniqueCode(x.tenant));
        const hay = `${x.tenant.name} ${x.tenant.subdomain} +${renewCode} ${renewCode}`.toLowerCase();
        if (!hay.includes(tenantSearchQ) && !(tenantSearchDigits && renewCode === tenantSearchDigits)) return false;
      }
      return true;
    });

    const standaloneLicenses = typeof API.getStandaloneLicenses === 'function' ? API.getStandaloneLicenses() : [];
    const totalWlValue = standaloneLicenses.reduce((s, l) => s + (Number(l.buyout_price) || 0), 0);
    const activeWlCount = standaloneLicenses.filter((l) => l.status === 'active').length;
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
            id: 'affiliates',
            label: 'Affiliate White-Label',
            shortLabel: 'Affiliate',
            icon: 'users-round',
            count: (() => {
              const allAff = typeof API.getAffiliates === 'function' ? API.getAffiliates() : [];
              const pend = allAff.filter((a) => a.status === 'pending').length;
              return pend > 0 ? String(pend) : String(allAff.length);
            })(),
            countTone: (() => {
              const allAff = typeof API.getAffiliates === 'function' ? API.getAffiliates() : [];
              return allAff.some((a) => a.status === 'pending') ? 'text-amber-600 font-bold' : '';
            })(),
          },
        ],
      },
      {
        label: 'Konten & Pengaturan',
        items: [
          { id: 'articles', label: 'Artikel & Blog SEO', shortLabel: 'Artikel', icon: 'newspaper', count: String((API.getArticles ? API.getArticles(true) : []).length), countTone: '' },
          { id: 'catalog', label: 'Katalog & Lisensi', shortLabel: 'Katalog', icon: 'tags', count: `${enabledAppCount}/${Object.keys(BUKAS_CONFIG.appMeta || {}).length || 35}`, countTone: '' },
          { id: 'platform', label: 'QRIS & Identitas', shortLabel: 'QRIS', icon: 'sliders-horizontal', count: '', countTone: '' },
          { id: 'roles', label: 'Role & Hak Akses', shortLabel: 'Akses', icon: 'shield-check', count: String((Object.keys(BUKAS_CONFIG.appMeta || {}).length || 35) + 1), countTone: '' },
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

    const totalVerticalApps = Object.keys(BUKAS_CONFIG.appMeta || {}).length || 35;
    const pageHeaderMeta = {
      overview: {
        title: 'Beranda Owner',
        mobileTitle: 'Beranda',
        desc: `Ringkasan performa ${tenants.length} tenant aktif, trafik web & prioritas harian`,
      },
      visitors: {
        title: 'Analitik Visitor Web',
        mobileTitle: 'Visitor Web',
        desc: 'Pantau pengunjung unik, pageviews, sumber trafik, perangkat & konversi demo secara real-time',
      },
      tenants: {
        title: 'Kelola Tenant',
        mobileTitle: 'Kelola Tenant',
        desc: 'Perpanjang masa aktif 1 bulan (+30 hari), kirim pengingat WA, atau kelola paywall',
      },
      licenses: {
        title: 'Lisensi & Paket Standalone White-Label',
        mobileTitle: 'Lisensi WL',
        desc: 'Terbitkan kunci lisensi ECDSA P-256 terikat domain & unduh paket beli-putus 1-aplikasi',
      },
      affiliates: {
        title: 'Affiliate Lisensi White-Label',
        mobileTitle: 'Affiliate WL',
        desc: 'Kelola mitra affiliate, tarif komisi khusus Lisensi White-Label, persetujuan & pencairan',
      },
      articles: {
        title: 'Artikel & Blog SEO',
        mobileTitle: 'Artikel SEO',
        desc: 'Tulis & kelola artikel panduan SEO untuk menarik pengunjung organik Google ke demo gratis 36 aplikasi',
      },
      catalog: {
        title: 'Katalog & Harga Lisensi',
        mobileTitle: 'Katalog',
        desc: `Kelola harga lisensi tetap White-Label, masa tenggang & visibilitas ${totalVerticalApps} aplikasi`,
      },
      platform: {
        title: 'QRIS & Identitas',
        mobileTitle: 'QRIS & Info',
        desc: 'Kontak WhatsApp Owner, rekening transfer, QRIS Dinamis & broadcast',
      },
      roles: {
        title: 'Role & Hak Akses',
        mobileTitle: 'Hak Akses',
        desc: `Atur izin menu tim platform (/admin) serta default ${totalVerticalApps} aplikasi tenant`,
      },
      system: {
        title: 'Backup, FAQ & Sistem',
        mobileTitle: 'Sistem & FAQ',
        desc: 'Cadangan JSON, daftar FAQ halaman depan, dan reset data demo',
      },
    }[tab];

    const canManageTenants = API.hasPermission('platform', activePlatformRole, 'tenants');
    const canManageLicenses = API.hasPermission('platform', activePlatformRole, 'licenses');
    const canManageArticles = API.hasPermission('platform', activePlatformRole, 'articles');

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
          <span class="text-slate-500">Skema Cloud</span>
          <span class="font-semibold text-emerald-700">Sukarela · 1 Bln</span>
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
      { key: 'companyprofile', label: 'Web Profil', fullLabel: 'Aplikasi Web Profil Perusahaan', active: activeCompanyProfile, total: enriched.filter((x) => x.tenant.app_type === 'companyprofile').length },
      { key: 'pamsimas', label: 'PAMSIMAS', fullLabel: 'mdigi PAMSIMAS & Air Desa (HIPPAM)', active: activePamsimas, total: enriched.filter((x) => x.tenant.app_type === 'pamsimas').length },
      { key: 'brilink', label: 'Agen BRILink', fullLabel: 'mdigi Agen BRILink & Konter PPOB', active: activeBrilink, total: enriched.filter((x) => x.tenant.app_type === 'brilink').length },
      { key: 'banksampah', label: 'Bank Sampah', fullLabel: 'mdigi Bank Sampah Digital (BSU/BSI)', active: activeBanksampah, total: enriched.filter((x) => x.tenant.app_type === 'banksampah').length },
      { key: 'catering', label: 'Catering PO', fullLabel: 'mdigi Catering, Nasi Box & Bakery PO', active: activeCatering, total: enriched.filter((x) => x.tenant.app_type === 'catering').length },
      { key: 'kontraktor', label: 'Kontraktor RAB', fullLabel: 'mdigi Kas Proyek, Kontraktor & RAB', active: activeKontraktor, total: enriched.filter((x) => x.tenant.app_type === 'kontraktor').length },
      { key: 'galongas', label: 'Galon & Gas', fullLabel: 'mdigi Depot Air Galon & Pangkalan Gas', active: activeGalongas, total: enriched.filter((x) => x.tenant.app_type === 'galongas').length },
      { key: 'ziswaf', label: 'ZISWAF & LAZ', fullLabel: 'mdigi ZISWAF & LAZ (PSAK 109)', active: activeZiswaf, total: enriched.filter((x) => x.tenant.app_type === 'ziswaf').length },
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
          <div class="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-display font-bold text-sm text-slate-900">Yang Perlu Ditangani</h2>
            <span class="text-[11px] text-slate-400">Klik item untuk langsung proses</span>
          </div>
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-100">
            <button type="button" data-sa-tab="tenants" class="bg-white p-3.5 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group">
              <div class="font-mono text-2xl font-extrabold tabular-nums ${warningCount > 0 ? 'text-amber-600' : 'text-slate-900'} group-hover:translate-x-0.5 transition-transform">${warningCount}</div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1 leading-snug">
                <span>Hampir Habis (≤${warningDays} hr)</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0"></i>
              </div>
              <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">Follow-up perpanjangan WA</div>
            </button>

            <button type="button" data-sa-tab="tenants" class="bg-white p-3.5 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group">
              <div class="font-mono text-2xl font-extrabold tabular-nums ${lockedCount > 0 ? 'text-rose-600' : 'text-slate-900'} group-hover:translate-x-0.5 transition-transform">${lockedCount}</div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1 leading-snug">
                <span>Terkunci Paywall</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0"></i>
              </div>
              <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">Aktifkan kembali 1-klik</div>
            </button>

            <button type="button" data-sa-tab="licenses" class="bg-white p-3.5 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group">
              <div class="font-mono text-2xl font-extrabold tabular-nums text-orange-600 group-hover:translate-x-0.5 transition-transform">${standaloneLicenses.length}</div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1 leading-snug">
                <span>Lisensi White-Label</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0"></i>
              </div>
              <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">${activeWlCount} aktif · ${formatRp(totalWlValue)}</div>
            </button>

            <button type="button" data-sa-tab="tenants" class="bg-white p-3.5 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group">
              <div class="font-mono text-2xl font-extrabold tabular-nums text-emerald-600 group-hover:translate-x-0.5 transition-transform">${activeItems.length}</div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1 leading-snug">
                <span>Tenant Aktif</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0"></i>
              </div>
              <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">Dari ${tenants.length} akun terdaftar</div>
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
                            const typeLabel = ord.order_type === 'buyout' ? 'Beli Putus' : 'Sukarela · 1 Bln';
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
                                    ${
                                      ord.order_type === 'buyout' && ord.referred_code
                                        ? `<span class="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-200 font-mono text-[10px] font-bold text-emerald-800" title="Pesanan berasal dari link affiliate">Ref: ${escapeHtml(String(ord.referred_code))}</span>`
                                        : ''
                                    }
                                    <span class="text-xs font-bold text-slate-900 break-words">${escapeHtml(ord.business_name || '-')}</span>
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
            <button type="button" data-sa-quick-add-tenant class="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3 p-3.5 sm:px-4 sm:py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
              <div class="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <i data-lucide="plus" class="w-4 h-4"></i>
              </div>
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 leading-snug">Tambah Tenant</div>
                <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">Buat subdomain baru</div>
              </div>
            </button>`
              : `
            <button type="button" data-sa-tab="tenants" class="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3 p-3.5 sm:px-4 sm:py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
              <div class="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <i data-lucide="building-2" class="w-4 h-4"></i>
              </div>
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 leading-snug">Daftar Tenant</div>
                <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">${tenants.length} akun terdaftar</div>
              </div>
            </button>`
          }
          <button type="button" data-sa-tab="licenses" class="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3 p-3.5 sm:px-4 sm:py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
            <div class="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <i data-lucide="key-round" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 leading-snug">Lisensi White-Label</div>
              <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">${activeWlCount} lisensi aktif</div>
            </div>
          </button>
          <button type="button" data-sa-tab="catalog" class="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3 p-3.5 sm:px-4 sm:py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
            <div class="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <i data-lucide="tags" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 leading-snug">Katalog &amp; Lisensi</div>
              <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">${enabledAppCount}/${totalVerticalApps} app aktif</div>
            </div>
          </button>
          <button type="button" data-sa-tab="platform" class="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3 p-3.5 sm:px-4 sm:py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
            <div class="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <i data-lucide="qr-code" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 leading-snug">QRIS &amp; Broadcast</div>
              <div class="text-[11px] text-slate-500 mt-0.5 leading-snug">Pembayaran &amp; info global</div>
            </div>
          </button>
        </section>

        <!-- 3. RINGKASAN PERFORMA BISNIS (Tabular KPI Cards) -->
        <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs font-medium text-slate-500">
              <span>Skema Cloud Aktif</span>
              <span class="font-semibold text-emerald-700 whitespace-nowrap">${escapeHtml(priceRangeShort)}</span>
            </div>
            <div class="font-display text-2xl font-extrabold text-emerald-600 mt-2">Seikhlasnya</div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">Perawatan web &amp; server · ${activeItems.length} akun aktif</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs font-medium text-slate-500">
              <span>Rasio Tenant Aktif</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${activeRatioPct}%</span>
            </div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${activeItems.length} <span class="text-sm font-sans font-medium text-slate-400">/ ${tenants.length}</span></div>
            <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5"><div class="h-full bg-emerald-500 rounded-full" style="width:${activeRatioPct}%"></div></div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs font-medium text-slate-500">
              <span>Lisensi White-Label</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${standaloneLicenses.length} lisensi</span>
            </div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${formatRp(totalWlValue)}</div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">${activeWlCount} aktif · tarif mulai ${formatRp(minBuyoutSA)}</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs font-medium text-slate-500">
              <span>Katalog &amp; Penyimpanan</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${storageStats.kb} KB</span>
            </div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${enabledAppCount} / ${totalVerticalApps} <span class="text-sm font-sans font-medium text-slate-400">app</span></div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">Demo publik: ${platform.demo_public_enabled !== false ? 'Aktif' : 'Nonaktif'} · ${faqsList.length} FAQ</div>
          </div>
        </section>

        <!-- 3B. RINGKASAN VISITOR WEB MODERN (Single-Elevation Executive Strip) -->
        <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display font-bold text-sm text-slate-900">Ringkasan Visitor Web</h2>
              <p class="text-xs text-slate-500 mt-0.5">Trafik 7 hari terakhir · ${wa7MobilePct}% akses Mobile · Pelacakan sesi otomatis aktif</p>
            </div>
            <button type="button" data-sa-tab="visitors" class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0">
              Detail Analitik Visitor →
            </button>
          </div>
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-100">
            <div class="bg-white p-3.5 sm:px-5 sm:py-4">
              <div class="text-xs font-medium text-slate-500 leading-snug">Visitor Hari Ini</div>
              <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-1">${Number(waToday.visitors || 0).toLocaleString('id-ID')}</div>
              <div class="text-[11px] text-slate-500 mt-1 font-mono tabular-nums leading-snug">${Number(waToday.pageviews || 0).toLocaleString('id-ID')} pageviews hari ini</div>
            </div>
            <div class="bg-white p-3.5 sm:px-5 sm:py-4">
              <div class="text-xs font-medium text-slate-500 leading-snug">Visitor Unik (7 Hari)</div>
              <div class="font-mono text-2xl font-extrabold text-emerald-600 tabular-nums mt-1">${wa7Visitors.toLocaleString('id-ID')}</div>
              <div class="text-[11px] mt-1 font-mono tabular-nums leading-snug ${wa7GrowthPct >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}">${wa7GrowthPct >= 0 ? '+' : ''}${wa7GrowthPct.toFixed(1)}% <span class="font-sans font-normal text-slate-400">vs 7 hr lalu</span></div>
            </div>
            <div class="bg-white p-3.5 sm:px-5 sm:py-4">
              <div class="text-xs font-medium text-slate-500 leading-snug">Total Pageviews (7 Hari)</div>
              <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-1">${wa7Pageviews.toLocaleString('id-ID')}</div>
              <div class="text-[11px] text-slate-500 mt-1 font-mono tabular-nums leading-snug">Bounce rate ${wa7BounceRate.toFixed(1)}%</div>
            </div>
            <div class="bg-white p-3.5 sm:px-5 sm:py-4">
              <div class="text-xs font-medium text-slate-500 leading-snug">Klik Coba Demo (7 Hari)</div>
              <div class="font-mono text-2xl font-extrabold text-cyan-700 tabular-nums mt-1">${wa7Demos.toLocaleString('id-ID')}</div>
              <div class="text-[11px] text-slate-500 mt-1 font-mono tabular-nums leading-snug">${wa7Visitors > 0 ? ((wa7Demos / wa7Visitors) * 100).toFixed(1) : '0.0'}% rasio coba demo</div>
            </div>
          </div>
        </section>

        <!-- 4. GRAFIK MRR PER APLIKASI + TINDAK LANJUT PERPANJANGAN -->
        <section class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 flex flex-col">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 class="font-display font-bold text-sm text-slate-900">Performa MRR per Aplikasi</h2>
                <p class="text-xs text-slate-500 mt-0.5">Kontribusi pendapatan bulanan &amp; status tayang ${totalVerticalApps} modul vertikal</p>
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
                <div class="flex items-start justify-between gap-1.5 min-w-0">
                  <span class="font-medium leading-snug break-words ${d.enabled ? 'text-slate-700' : 'text-slate-400 line-through'}">${escapeHtml(d.label)}</span>
                  <span class="font-mono font-bold text-slate-900 tabular-nums shrink-0">${d.active}/${d.total}</span>
                </div>`
                )
                .join('')}
            </div>
          </div>

          <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 overflow-hidden flex flex-col">
            <div class="px-4 sm:px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0">
                <h2 class="font-display font-bold text-sm text-slate-900">Tindak Lanjut Perpanjangan</h2>
                <p class="text-xs text-slate-500 mt-0.5 leading-snug">Masa aktif ≤ ${warningDays} hari atau terkunci paywall</p>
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
                      <div class="px-4 sm:px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 hover:bg-slate-50/70">
                        <div class="min-w-0 flex-1">
                          <div class="font-semibold text-sm text-slate-900 break-words leading-snug">${escapeHtml(t.name)}</div>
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
                        <div class="font-semibold text-sm text-slate-900 break-words leading-snug">${escapeHtml(lic.brand_name)}</div>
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
          <div class="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-display font-bold text-sm text-slate-900">Ringkasan Pengaturan Global</h2>
            <span class="text-[11px] text-slate-400">Berlaku otomatis untuk seluruh tenant &amp; katalog</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 text-xs">
            <div class="p-4 sm:p-5 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="font-display font-bold text-sm text-slate-900">Harga &amp; Kebijakan</span>
                <button type="button" data-sa-tab="catalog" class="text-emerald-700 font-semibold hover:text-emerald-800 whitespace-nowrap shrink-0">Ubah →</button>
              </div>
              <div class="text-slate-600">Langganan <span class="font-mono font-semibold text-slate-900">${escapeHtml(priceRangeShort)}</span> · Beli Putus <span class="font-mono font-semibold text-slate-900">mulai ${escapeHtml(formatRp(minBuyoutSA))}</span></div>
              <div class="text-slate-500">${
                calculateTax(minBuyoutSA, platform).enabled
                  ? `PPN ${escapeHtml(String(calculateTax(minBuyoutSA, platform).rate))}% aktif`
                  : 'PPN nonaktif'
              } · Masa aktif 30 hr · Tenggang ${warningDays} hr</div>
            </div>

            <div class="p-4 sm:p-5 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="font-display font-bold text-sm text-slate-900">Pembayaran &amp; WA</span>
                <button type="button" data-sa-tab="platform" class="text-emerald-700 font-semibold hover:text-emerald-800 whitespace-nowrap shrink-0">Ubah →</button>
              </div>
              <div class="text-slate-600 break-words">WA Owner: <span class="font-mono font-semibold text-slate-900">${escapeHtml(platform.owner_wa || '-')}</span></div>
              <div class="text-slate-500 break-words">${escapeHtml(platform.owner_bank || '-')}</div>
            </div>

            <div class="p-4 sm:p-5 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="font-display font-bold text-sm text-slate-900">Database &amp; FAQ</span>
                <button type="button" data-sa-tab="system" class="text-emerald-700 font-semibold hover:text-emerald-800 whitespace-nowrap shrink-0">Kelola →</button>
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
        <div class="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="text-xs font-medium text-slate-500 leading-snug">Skema Langganan</div>
            <div class="font-display text-xl sm:text-2xl font-extrabold text-emerald-600 mt-2">Sukarela</div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">1 Bulan (30 Hari) · ${activeItems.length} aktif</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="text-xs font-medium text-slate-500 leading-snug">Total Tenant</div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${activeItems.length} <span class="text-sm font-sans font-medium text-slate-400">/ ${tenants.length}</span></div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">${totalVerticalApps} kategori aplikasi siap pakai</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="text-xs font-medium text-slate-500 leading-snug">Hampir Habis (≤ ${warningDays} hr)</div>
            <div class="font-mono text-2xl font-extrabold ${warningCount > 0 ? 'text-amber-600' : 'text-slate-900'} tabular-nums mt-2">${warningCount}</div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">Perlu pengingat WA bulanan</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="text-xs font-medium text-slate-500 leading-snug">Terkunci Paywall</div>
            <div class="font-mono text-2xl font-extrabold ${lockedCount > 0 ? 'text-rose-600' : 'text-slate-900'} tabular-nums mt-2">${lockedCount}</div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">Akses terkunci sementara</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-4 sm:px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Daftar Tenant Terdaftar</h2>
              <p class="text-xs text-slate-500 mt-0.5">Klik <strong>+30 Hari</strong> untuk memperpanjang masa aktif 1 bulan (kontribusi sukarela).</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div class="relative w-full sm:w-52">
                <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                <input type="text" id="sa-tenant-search" value="${escapeHtml(STATE.superAdminSearch)}" placeholder="Cari tenant / kode unik..." class="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div class="flex items-center p-1 bg-slate-100 rounded-xl text-xs max-w-full overflow-x-auto flex-nowrap sm:flex-wrap gap-0.5">
                ${[
                  { id: 'all', label: 'Semua (' + tenants.length + ')' },
                  { id: 'companyprofile', label: 'Web Profil' },
                  { id: 'pamsimas', label: 'PAMSIMAS' },
                  { id: 'brilink', label: 'Agen BRILink' },
                  { id: 'banksampah', label: 'Bank Sampah' },
                  { id: 'catering', label: 'Catering PO' },
                  { id: 'kontraktor', label: 'Kontraktor' },
                  { id: 'galongas', label: 'Galon & Gas' },
                  { id: 'ziswaf', label: 'ZISWAF & LAZ' },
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
                            </div>
                          </td>
                          <td class="py-4 px-4 whitespace-nowrap">
                            <span class="text-xs font-semibold ${meta.colorText}">${escapeHtml(meta.label)}</span>
                          </td>
                          <td class="py-4 px-4 whitespace-nowrap">
                            <div class="font-semibold text-emerald-700 text-xs">Sukarela · 1 Bulan</div>
                            <div class="text-[11px] text-slate-500">Seikhlasnya (30 hari)</div>
                            <div class="text-[10px] font-mono font-bold text-amber-800 mt-0.5" title="Kode unik kontribusi bulan ini untuk identifikasi mutasi">Kode Unik +${escapeHtml(String(computeRenewalUniqueCode(t)))}</div>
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
                              <button type="button" data-sa-extend30="${t.id}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors" title="Perpanjang 1 bulan (+30 hari) & aktifkan">
                                +30 Hari
                              </button>
                              <button type="button" data-sa-wa-followup="${t.id}" class="p-1.5 rounded-lg border border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 transition-colors" title="Kirim pengingat perpanjangan 1 bulan WA">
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
    } else if (tab === 'catalog') {
      const appItems = [
        { key: 'companyprofile', label: 'Aplikasi Web Profil Perusahaan', desc: '5 template modern responsive, editor layanan & portofolio WebP, kotak prospek RFQ + WA & ekspor 1 file HTML statis' },
        { key: 'pamsimas', label: 'mdigi PAMSIMAS & Air Desa (HIPPAM)', desc: 'Catat meteran air m³ di HP, tarif progresif 3 blok otomatis, tagihan WA 1-klik, cetak struk Bluetooth 58mm & QRIS 0%' },
        { key: 'brilink', label: 'mdigi Agen BRILink & Konter PPOB', desc: 'Pantau saldo Laci Tunai vs EDC/Bank/E-Wallet, tarif admin otomatis, tutup shift anti selisih, mutasi saldo & cetak struk 58mm' },
        { key: 'banksampah', label: 'mdigi Bank Sampah Digital (BSU/BSI)', desc: 'Timbang pilah sampah, buku tabungan nasabah otomatis, tarik tunai/tukar sembako, stok gudang & rekap jual ke pengepul/BSI' },
        { key: 'catering', label: 'mdigi Catering, Nasi Box & Bakery PO', desc: 'Jadwal PO & pelunasan DP, daftar belanja pasar otomatis dari resep HPP, papan dapur produksi, QRIS 0% & cetak surat jalan A4' },
        { key: 'kontraktor', label: 'mdigi Kas Proyek, Kontraktor & RAB', desc: 'Kontrol serapan RAB vs realisasi, invoice termin proyek A4, belanja material, absen & potong kasbon tukang mingguan otomatis' },
        { key: 'galongas', label: 'mdigi Depot Air Galon & Pangkalan Gas', desc: 'Stok isi vs wadah kosong, pantau pinjaman galon/tabung LPG di pelanggan, kupon 10x gratis 1x, kurir & harga grosir warung' },
        { key: 'ziswaf', label: 'mdigi ZISWAF & LAZ (PSAK 109)', desc: 'Akuntansi PSAK 109, Bukti Setor Zakat (BSZ), Kotak Infaq/KOIN (UPZIS), Database Muzakki NPWZ & Mustahik 8 Asnaf, Penyaluran 5 Pilar BAST A4, Wakaf & QRIS 0%' },
        { key: 'gereja', label: 'mdigi Manajemen Gereja & Jemaat (ChMS)', desc: 'Database Jemaat & KK, Jadwal Ibadah & Roster Pelayan (Musik/WL/Usher), Persembahan & Perpuluhan QRIS 0%, Warta Digital, Pokok Doa/Pastoral & Surat Gereja A4' },
        { key: 'umroh', label: 'mdigi Travel Umroh & Tour Organizer', desc: 'Paket & Kloter Keberangkatan (Quad/Triple/Double), Manifest Jamaah A4, Rooming List & Label Koper QR, Checklist Paspor <7 Bln & Visa, Tabungan Cicilan QRIS 0% & Portal Jamaah' },
        { key: 'petshop', label: 'mdigi Pet Shop, Grooming & Pet Hotel', desc: 'Kasir POS Pakan & Stok, Antrean Grooming 4 Tahap + Komisi Groomer, Denah Suite Pet Hotel + Laporan Harian WA, Jadwal Vaksin Anabul, QRIS 0% & Portal Pemilik' },
        { key: 'warga', label: 'mdigi Kas RT/RW & DKM Masjid', desc: 'Iuran Warga (IPL/Keamanan/Sampah) Batch 1-Klik, Data KK, Surat Pengantar A4, Kas DKM Masjid (4 Pos Dana), QRIS 0% & Portal Transparansi' },
        { key: 'gym', label: 'mdigi Gym, Fitness & Studio', desc: 'Check-In QR Member, Daily Pass, Paket Pilates/Yoga, Freeze Cuti, Jadwal Kelas Anti-Overbook, Personal Trainer & Portal Member' },
        { key: 'koperasi', label: 'mdigi Koperasi Simpan Pinjam', desc: 'Simpanan Pokok/Wajib/Sukarela, Pinjaman Flat & Menurun, Akad A4, Tagihan Angsuran QRIS 0%, Kalkulator SHU RAT & Portal Anggota' },
        { key: 'olahraga', label: 'mdigi Booking Lapangan', desc: 'Matriks Jadwal Padel/Badminton/Futsal Anti Double-Booking, Tarif Prime-Time, Member Kuota, Sewa Alat & Portal Pemain' },
        { key: 'rtrwnet', label: 'mdigi Billing WiFi / RT-RW Net', desc: 'Pelanggan PPPoE, Tagihan Massal, Auto-Isolir + Koneksi Langsung MikroTik REST API, Voucher Hotspot, ODP & Portal Pelanggan' },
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
        { key: 'sekolah', label: 'mdigi Sekolah', desc: 'SPP, PPDB Online, Tabungan Siswa, Penggajian Guru & BKU' },
        { key: 'bimbel', label: 'mdigi Bimbel & Kursus', desc: 'Absensi Potong Kuota, Paket Kursus & Honor Tentor' },
        { key: 'pesantren', label: 'mdigi Pesantren & Tahfidz', desc: 'Syahriah, PPDB Online Santri, Mutaba\'ah Tahfidz, Uang Saku & Portal Wali' },
        { key: 'paud', label: 'mdigi PAUD & Daycare', desc: 'Buku Penghubung WA Ortu, Antar-Jemput Aman & SPP' },
        { key: 'percetakan', label: 'mdigi Percetakan', desc: 'Kalkulator Luas PxL, Tracking Produksi & Pelunasan DP' },
        { key: 'toko', label: 'mdigi Toko Umum', desc: 'Kasir POS Cepat, Stok Opname, Stok Barang & Laba Kotor' },
        { key: 'laundry', label: 'mdigi Laundry', desc: 'Kasir Timbang Kiloan/Satuan, Parfum & Tracking Cucian' },
        { key: 'apotek', label: 'mdigi Apotek', desc: 'Kasir Obat OTC & Resep Dokter, Stok Opname, Batch & Peringatan ED' },
        { key: 'klinik', label: 'mdigi Klinik & Bidan', desc: 'Antrean Pasien, Rekam Medis SOAP & ICD-10, Kontrol WA & Kasir' },
        { key: 'bengkel', label: 'mdigi Bengkel', desc: 'Work Order No. Pol, Stok Opname & Sparepart, Mekanik & Garansi' },
      ];

      mainContentHtml = `
        <!-- Form 1: Kebijakan Cloud Sukarela & Akses Demo -->
        <form id="sa-pricing-policy-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Kebijakan Cloud Pengabdian &amp; Akses Demo</h2>
              <p class="text-xs text-slate-500 mt-0.5">Langganan cloud menggunakan skema kontribusi sukarela 1 bulan (30 hari). Harga lisensi Beli Putus tetap diatur per aplikasi di bawah.</p>
            </div>
            <div class="text-right text-xs text-emerald-700 font-semibold space-y-0.5">
              <div>Cloud: Sukarela / Seikhlasnya</div>
              <div class="text-slate-500 font-normal">Durasi tetap: 1 Bulan (30 Hari)</div>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Batas Masa Tenggang Pengingat (Hari)</label>
              <input type="number" name="warning_days" min="1" max="30" required value="${warningDays}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              <p class="text-[11px] text-slate-500 mt-1">Banner pengingat perpanjangan bulanan muncul saat sisa masa aktif ≤ hari ini.</p>
            </div>

            <label class="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer mt-0.5">
              <input type="checkbox" name="demo_public_enabled" ${platform.demo_public_enabled !== false ? 'checked' : ''} class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-cyan-500" />
              <div class="text-xs">
                <div class="font-semibold text-slate-900">Aktifkan Tombol Demo Publik di Landing Page</div>
                <div class="text-slate-500 mt-0.5">Pengunjung dapat mencoba langsung seluruh 36 aplikasi tanpa halaman login terlebih dahulu.</div>
              </div>
            </label>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="submit" class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors">
              <i data-lucide="save" class="w-4 h-4 shrink-0"></i>
              <span>Simpan Kebijakan</span>
            </button>
          </div>
        </form>

        <!-- Form 2: Katalog, Visibilitas & Harga Lisensi Tetap 28 Aplikasi -->
        <form id="sa-catalog-apps-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="border-b border-slate-100 pb-4">
            <h2 class="font-display font-bold text-base text-slate-900">Katalog &amp; Harga Lisensi Tetap ${appItems.length} Aplikasi</h2>
            <p class="text-xs text-slate-500 mt-0.5">Langganan cloud selalu berstatus <strong>Sukarela (1 Bulan)</strong>. Di sini Anda mengatur tarif tetap <strong>Beli Putus / Lisensi White-Label</strong>, visibilitas di Landing Page, dan tagline singkat.</p>
          </div>

          <div class="divide-y divide-slate-100">
            ${appItems
              .map((item) => {
                const isOn = enabledApps[item.key] !== false;
                const currentTag = appTaglines[item.key] || item.desc;
                const appBuyout = typeof getAppBuyoutPrice === 'function' ? getAppBuyoutPrice(item.key, platform) : 199000;
                const countT = tenants.filter((t) => t.app_type === item.key).length;
                return `
                  <div class="py-4 first:pt-0 last:pb-0 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
                    <div class="lg:col-span-4 flex items-start gap-3">
                      <input type="checkbox" name="enabled_${item.key}" ${isOn ? 'checked' : ''} class="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-cyan-500" />
                      <div class="min-w-0">
                        <div class="font-display font-bold text-sm text-slate-900">${escapeHtml(item.label)}</div>
                        <div class="text-xs text-slate-500 mt-0.5">${countT} tenant · Cloud Sukarela · <strong class="${isOn ? 'text-emerald-700' : 'text-slate-400'}">${isOn ? 'Tampil' : 'Tersembunyi'}</strong></div>
                      </div>
                    </div>
                    <div class="lg:col-span-3">
                      <label class="block text-[11px] font-semibold text-emerald-700 mb-1">Beli Putus / Lisensi Tetap (Rp)</label>
                      <input type="number" name="buyout_${item.key}" min="1000" step="1000" required value="${appBuyout}" class="w-full px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50/30 text-xs sm:text-sm font-mono font-bold text-emerald-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                    <div class="lg:col-span-5">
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
              Simpan Katalog &amp; Harga Lisensi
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
            <p class="text-xs text-slate-500 mt-0.5">Digunakan sebagai tujuan order WhatsApp, rekening bank, dan QRIS Dinamis kontribusi sukarela &amp; beli putus lisensi.</p>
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
              <label class="block text-xs font-semibold text-slate-700 mb-1">Rekening Bank Transfer Owner (Untuk Kontribusi Sukarela &amp; Lisensi)</label>
              <input type="text" name="owner_bank" required value="${escapeHtml(platform.owner_bank || BUKAS_CONFIG.ownerBank)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label class="block text-xs font-semibold text-slate-700">String QRIS Statis Owner (Standar EMVCo)</label>
                <p class="text-[11px] text-slate-500">Unggah foto QRIS atau tempel string mentah untuk otomatis menghasilkan QRIS Dinamis saat tenant mengirim kontribusi sukarela atau membeli lisensi.</p>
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
              <textarea name="announcement_text" rows="3" placeholder="Contoh: Seluruh 36 aplikasi mdigi kini menggunakan langganan sukarela seikhlasnya per bulan untuk perawatan server." class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500">${escapeHtml(platform.announcement_text || '')}</textarea>
            </div>
          </div>

          <div class="flex justify-end pt-2 border-t border-slate-100">
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors">
              <i data-lucide="megaphone" class="w-4 h-4"></i>
              Simpan Pengumuman
            </button>
          </div>
        </form>

        <!-- Form 3: Kelola Rilis & Update Bulanan (Semua 36 Aplikasi) -->
        <div class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Catatan Rilis &amp; Update Bulanan (Versi, Fitur Baru &amp; Bug)</h2>
              <p class="text-xs text-slate-500 mt-0.5">
                Tampil otomatis di semua 36 aplikasi untuk member langganan. Pemilik lisensi Standalone tetap di versi pembelian tanpa update bulanan.
              </p>
            </div>
            <span class="font-mono text-xs font-bold text-emerald-700">Versi Aktif: ${escapeHtml(API.getLatestVersion ? API.getLatestVersion() : 'v2.13.0')}</span>
          </div>

          <form id="sa-release-note-form" class="space-y-3.5 pt-4 border-t border-slate-100">
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div class="sm:col-span-3">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Versi</label>
                <input type="text" name="version" required placeholder="v2.13.0" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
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
              <input type="text" name="scope" value="Semua 36 Aplikasi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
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
        { id: 'companyprofile', label: 'Aplikasi Web Profil Perusahaan', icon: 'globe' },
        { id: 'pamsimas', label: 'mdigi PAMSIMAS & Air Desa (HIPPAM)', icon: 'droplets' },
        { id: 'brilink', label: 'mdigi Agen BRILink & Konter PPOB', icon: 'landmark' },
        { id: 'banksampah', label: 'mdigi Bank Sampah Digital (BSU/BSI)', icon: 'recycle' },
        { id: 'catering', label: 'mdigi Catering, Nasi Box & Bakery PO', icon: 'utensils' },
        { id: 'kontraktor', label: 'mdigi Kas Proyek, Kontraktor & RAB', icon: 'hard-hat' },
        { id: 'galongas', label: 'mdigi Depot Air Galon & Pangkalan Gas', icon: 'flame' },
        { id: 'ziswaf', label: 'mdigi ZISWAF & LAZ (PSAK 109)', icon: 'heart-handshake' },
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
            <p class="text-xs text-slate-500 mt-0.5">Ekspor seluruh data tenant, transaksi BKU, dan pengaturan platform ke file JSON atau pulihkan kapan saja.</p>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-100 border-y border-slate-100 text-xs -mx-6">
            <div class="bg-white px-4 sm:px-6 py-3.5">
              <div class="text-slate-500 leading-snug">Ukuran Penyimpanan</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums mt-1">${storageStats.kb} KB</div>
            </div>
            <div class="bg-white px-4 sm:px-6 py-3.5">
              <div class="text-slate-500 leading-snug">Total Tenant</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums mt-1">${storageStats.tenants}</div>
            </div>
            <div class="bg-white px-4 sm:px-6 py-3.5">
              <div class="text-slate-500 leading-snug">Entri Kas BKU</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums mt-1">${storageStats.totalCashflow}</div>
            </div>
            <div class="bg-white px-4 sm:px-6 py-3.5">
              <div class="text-slate-500 leading-snug">Data Operasional</div>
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
              Mengosongkan seluruh daftar tenant, pesanan masuk, lisensi white-label, dan statistik kunjungan menjadi 0 / Rp 0. Akun Owner &amp; pengaturan platform tetap aman.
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
    } else if (tab === 'affiliates') {
      mainContentHtml = '<div id="sa-affiliates-root"></div>';
    } else if (tab === 'articles') {
      const allArticles = API.getArticles ? API.getArticles(true) : [];
      const publishedCount = allArticles.filter((a) => a.is_published !== false).length;
      const draftCount = allArticles.length - publishedCount;
      const qArt = String(STATE.saArticleSearch || '').trim().toLowerCase();
      const filteredSaArticles = qArt
        ? allArticles.filter(
            (a) =>
              String(a.title || '').toLowerCase().includes(qArt) ||
              String(a.slug || '').toLowerCase().includes(qArt) ||
              String(a.seo_keywords || '').toLowerCase().includes(qArt) ||
              String(getArticleCategoryLabel(a.category)).toLowerCase().includes(qArt)
          )
        : allArticles;

      mainContentHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="bg-white rounded-2xl border border-slate-200 p-5">
            <div class="text-xs font-semibold text-slate-500">Total Artikel SEO</div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">${allArticles.length}</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 p-5">
            <div class="text-xs font-semibold text-slate-500">Tayang Publik</div>
            <div class="font-mono text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">${publishedCount}</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 p-5">
            <div class="text-xs font-semibold text-slate-500">Draft Tersimpan</div>
            <div class="font-mono text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">${draftCount}</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div class="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Daftar Artikel &amp; Panduan SEO</h2>
              <p class="text-xs text-slate-500 mt-0.5">Setiap artikel tayang otomatis dilengkapi URL unik (?artikel=slug), meta SEO, dan Schema.org Article JSON-LD.</p>
            </div>
            <div class="flex items-center gap-2">
              <div class="relative flex-1 sm:w-64">
                <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                <input type="search" id="sa-article-search-input" value="${escapeHtml(STATE.saArticleSearch || '')}" placeholder="Cari judul, slug, keyword..." class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30" />
              </div>
              <button type="button" id="sa-add-article-inline-btn" class="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="plus" class="w-4 h-4"></i>
                <span>Tulis Artikel</span>
              </button>
            </div>
          </div>

          <div class="divide-y divide-slate-100">
            ${
              filteredSaArticles.length === 0
                ? `<div class="p-10 text-center text-xs text-slate-500">Belum ada artikel yang cocok dengan pencarian Anda.</div>`
                : filteredSaArticles
                    .map((art) => {
                      const thumb = resolveArticleCoverImage(art);
                      const isPub = art.is_published !== false;
                      const relMeta = art.related_app && BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[art.related_app];
                      return `
                        <div class="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors">
                          <div class="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-3.5 min-w-0 flex-1">
                            <div class="w-full sm:w-24 aspect-[16/9] sm:aspect-[16/10] rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                              <img src="${escapeHtml(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" class="w-full h-full object-cover" />
                            </div>
                            <div class="min-w-0 space-y-1">
                              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold">
                                <span class="${isPub ? 'text-emerald-700' : 'text-amber-700'} font-bold">${isPub ? 'Tayang Publik' : 'Draft'}</span>
                                <span class="text-slate-300">·</span>
                                <span class="text-slate-600">${escapeHtml(getArticleCategoryLabel(art.category))}</span>
                                ${relMeta ? `<span class="text-slate-300">·</span><span class="text-slate-600">Terkait: ${escapeHtml(relMeta.short || relMeta.label)}</span>` : ''}
                                <span class="text-slate-300">·</span>
                                <span class="text-slate-500">${escapeHtml(art.published_at || '')}</span>
                              </div>
                              <div class="font-display font-bold text-sm text-slate-900 leading-snug">${escapeHtml(art.title)}</div>
                              <div class="font-mono text-[11px] text-slate-400 break-all">/?artikel=${escapeHtml(art.slug)}</div>
                            </div>
                          </div>

                          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button type="button" data-sa-preview-article="${escapeHtml(art.slug)}" class="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap" title="Baca / Pratinjau">
                              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                              <span>Baca</span>
                            </button>
                            <button type="button" data-sa-toggle-article="${escapeHtml(art.id)}" class="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
                              <i data-lucide="${isPub ? 'eye-off' : 'eye'}" class="w-3.5 h-3.5"></i>
                              <span>${isPub ? 'Jadikan Draft' : 'Tayangkan'}</span>
                            </button>
                            <button type="button" data-sa-edit-article="${escapeHtml(art.id)}" class="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
                              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                              <span>Edit</span>
                            </button>
                            <button type="button" data-sa-share-article="${escapeHtml(art.slug)}" class="min-h-[36px] inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" title="Bagikan Artikel">
                              <i data-lucide="share-2" class="w-3.5 h-3.5"></i>
                            </button>
                            <button type="button" data-sa-delete-article="${escapeHtml(art.id)}" class="min-h-[36px] inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200" title="Hapus Artikel">
                              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                            </button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      `;
    }

    // Header right primary action button (contextual per active menu & platform role permission)
    const headerPrimaryAction =
      tab === 'articles' && canManageArticles
        ? `
          <button type="button" id="sa-add-article-btn" class="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span class="sm:hidden">Tulis</span>
            <span class="hidden sm:inline">Tulis Artikel Baru</span>
          </button>`
        : tab === 'licenses' && canManageLicenses
        ? `
          <button type="button" id="sa-add-license-btn" class="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0">
            <i data-lucide="key-round" class="w-4 h-4"></i>
            <span class="sm:hidden">Lisensi</span>
            <span class="hidden sm:inline">Terbitkan Lisensi</span>
          </button>`
        : (tab === 'overview' || tab === 'tenants') && canManageTenants
        ? `
          <button type="button" id="sa-add-tenant-btn" class="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span class="sm:hidden">Tenant</span>
            <span class="hidden sm:inline">Tambah Tenant</span>
          </button>`
        : `
          <button type="button" data-sa-goto-landing class="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
            <i data-lucide="store" class="w-4 h-4 text-emerald-600"></i>
            <span class="sm:hidden">Katalog</span>
            <span class="hidden sm:inline">Lihat Katalog</span>
          </button>`;

    const sidebarPrimaryCta = canManageTenants
      ? `<button type="button" data-sa-quick-add-tenant class="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors shadow-sm">
          <i data-lucide="plus" class="w-4 h-4"></i>
          Tambah Tenant Baru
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
          <header class="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200/90 px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3 no-print">
            <div class="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <button type="button" id="sa-mobile-nav-open" class="lg:hidden p-2 -ml-0.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0" aria-label="Buka menu Owner">
                <i data-lucide="menu" class="w-4 h-4"></i>
              </button>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 text-sm leading-tight">
                  <span class="text-slate-400 font-medium hidden sm:inline whitespace-nowrap">Owner Center</span>
                  <span class="text-slate-300 hidden sm:inline">/</span>
                  <span class="font-display font-bold text-slate-900 whitespace-nowrap"><span class="sm:hidden">${escapeHtml(pageHeaderMeta.mobileTitle || pageHeaderMeta.title)}</span><span class="hidden sm:inline">${escapeHtml(pageHeaderMeta.title)}</span></span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
              ${ThemeManager.renderToggleButton({ showLabel: true })}
              ${headerPrimaryAction}
            </div>
          </header>

          <main class="flex-1 p-3.5 sm:p-6 pb-24 lg:pb-8 max-w-[1360px] w-full mx-auto space-y-4 sm:space-y-5">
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
                  <span class="text-[10px] leading-tight whitespace-nowrap">${escapeHtml(item.shortLabel || item.label)}</span>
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
          window.EnterpriseSuite.renderPlatformOwnerAnalyticsDashboard(saOwnerAnalyticsEl, tenants, []);
        } else {
          saOwnerAnalyticsEl.innerHTML = UI.renderBrandLoader('Memuat Analitik Platform...', 'Menyiapkan grafik aktivitas & performa tenant', { compact: true });
          ensureScriptLoaded('app-enterprise.js').then((ok) => {
            if (ok && STATE.mode === 'superadmin' && STATE.superAdminTab === 'overview') {
              const mount = document.getElementById('sa-owner-visual-analytics-root');
              if (mount && window.EnterpriseSuite && typeof window.EnterpriseSuite.renderPlatformOwnerAnalyticsDashboard === 'function') {
                window.EnterpriseSuite.renderPlatformOwnerAnalyticsDashboard(mount, API.getTenants(), []);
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
            duration_days: 30,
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
                referred_code: ord.referred_code || '',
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

    if (tab === 'affiliates') {
      const affMount = document.getElementById('sa-affiliates-root');
      if (global.AppAffiliate && typeof global.AppAffiliate.renderSuperAdminAffiliatesTab === 'function') {
        if (affMount) {
          global.AppAffiliate.renderSuperAdminAffiliatesTab(affMount, {
            orders: cachedInbox.orders || [],
            onMutate: () => {
              renderSuperAdmin(root);
              refreshIcons();
            },
          });
        }
      } else {
        if (affMount) {
          affMount.innerHTML = UI.renderBrandLoader('Memuat Modul Affiliate...', 'Menyiapkan data mitra & komisi White-Label', { compact: true });
        }
        ensureScriptLoaded('app-affiliate.js').then((ok) => {
          if (ok && STATE.mode === 'superadmin' && STATE.superAdminTab === 'affiliates') {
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
          UI.toast(`${updated.name} diperpanjang +30 hari (aktif s.d. ${formatDateID(updated.expired_date)}).`, 'success');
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
        UI.openWaModal({
          phone: (t.settings && t.settings.admin_wa) || platform.owner_wa,
          recipientName: t.name,
          title: 'Pengingat Perpanjangan Bulanan (Sukarela)',
          message: [
            `Halo Admin *${t.name}*,`,
            '',
            `Kami dari *${platform.owner_name || 'mdigi.my.id'}* menginformasikan bahwa masa aktif bulanan aplikasi *${appLabel}* (${t.subdomain}.mdigi.my.id) saat ini berstatus *${st.label}* (berakhir ${formatDateID(t.expired_date)}).`,
            '',
            '• Periode Perpanjangan: *1 Bulan (+30 Hari)*',
            '• Biaya Perawatan Website & Server: *Sukarela / Seikhlasnya* sesuai kemampuan',
            `• Rekening Dukungan Server: ${platform.owner_bank || BUKAS_CONFIG.ownerBank}`,
            '',
            'Silakan balas pesan ini untuk konfirmasi perpanjangan 1 bulan ke depan beserta kontribusi seikhlasnya. Semoga aplikasinya terus membawa manfaat!',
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

    // Bindings: Catalog & Pricing Policy Tab
    const pricingForm = document.getElementById('sa-pricing-policy-form');
    if (pricingForm) {
      pricingForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!requirePlatformAccess('catalog')) return;
        const fd = new FormData(pricingForm);
        API.updatePlatformConfig({
          warning_days: Math.max(1, Math.min(20, Number(fd.get('warning_days')) || 5)),
          demo_public_enabled: fd.get('demo_public_enabled') === 'on',
        });
        UI.toast('Kebijakan pengingat bulanan & mode demo publik berhasil disimpan.', 'success');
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
          companyprofile: fd.get('enabled_companyprofile') === 'on',
          pamsimas: fd.get('enabled_pamsimas') === 'on',
          brilink: fd.get('enabled_brilink') === 'on',
          banksampah: fd.get('enabled_banksampah') === 'on',
          catering: fd.get('enabled_catering') === 'on',
          kontraktor: fd.get('enabled_kontraktor') === 'on',
          galongas: fd.get('enabled_galongas') === 'on',
          ziswaf: fd.get('enabled_ziswaf') === 'on',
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
        const nextBuyoutPrices = {
          companyprofile: Number(fd.get('buyout_companyprofile')) || 199000,
          pamsimas: Number(fd.get('buyout_pamsimas')) || 199000,
          brilink: Number(fd.get('buyout_brilink')) || 199000,
          banksampah: Number(fd.get('buyout_banksampah')) || 199000,
          catering: Number(fd.get('buyout_catering')) || 199000,
          kontraktor: Number(fd.get('buyout_kontraktor')) || 199000,
          galongas: Number(fd.get('buyout_galongas')) || 199000,
          ziswaf: Number(fd.get('buyout_ziswaf')) || 199000,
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
          companyprofile: String(fd.get('tagline_companyprofile') || '').trim(),
          pamsimas: String(fd.get('tagline_pamsimas') || '').trim(),
          brilink: String(fd.get('tagline_brilink') || '').trim(),
          banksampah: String(fd.get('tagline_banksampah') || '').trim(),
          catering: String(fd.get('tagline_catering') || '').trim(),
          kontraktor: String(fd.get('tagline_kontraktor') || '').trim(),
          galongas: String(fd.get('tagline_galongas') || '').trim(),
          ziswaf: String(fd.get('tagline_ziswaf') || '').trim(),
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
          app_buyout_prices: nextBuyoutPrices,
          enabled_apps: nextEnabled,
          app_taglines: nextTaglines,
        });
        UI.toast('Harga lisensi beli putus & katalog 36 aplikasi berhasil diperbarui.', 'success');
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
        const sampleQrisNominal = 20000;
        const testRes = QRISUtil.generateDynamicQRIS(qrisRaw, sampleQrisNominal);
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
        const sampleQrisNominal = 20000;
        UI.openQrisModal({
          title: 'Uji QRIS Dinamis Owner',
          subtitle: `Simulasi kontribusi sukarela perawatan server (${formatRp(sampleQrisNominal)})`,
          amount: sampleQrisNominal,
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
        const scope = String(fd.get('scope') || 'Semua 36 Aplikasi').trim();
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
        UI.toast(`Rilis ${version} berhasil dipublikasikan ke seluruh 36 aplikasi!`, 'success');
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

    // Bindings: Articles & SEO Blog CRUD Tab
    const openArticleEditorModal = (existingArticle) => {
      if (!requirePlatformAccess('articles')) return;
      const isEdit = Boolean(existingArticle && existingArticle.id);
      const art = existingArticle || {
        title: '',
        slug: '',
        excerpt: '',
        content: '',
        category: 'umkm',
        related_app: 'toko',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        published_at: todayISO(),
        seo_keywords: '',
        is_published: true,
      };
      const appOptions = Object.keys(BUKAS_CONFIG.appMeta || {})
        .map((k) => {
          const m = BUKAS_CONFIG.appMeta[k];
          return `<option value="${escapeHtml(k)}" ${art.related_app === k ? 'selected' : ''}>${escapeHtml(m.label || k)}</option>`;
        })
        .join('');
      const catOptions = (BUKAS_CONFIG.articleCategories || [])
        .map((c) => `<option value="${escapeHtml(c.id)}" ${art.category === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>`)
        .join('');

      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
          <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit Artikel SEO' : 'Tulis Artikel Panduan SEO Baru'}</h3>
              <p class="text-xs text-slate-500 mt-0.5">Format isi mendukung <code class="font-mono text-[11px] bg-slate-100 px-1 rounded">## Subjudul</code>, <code class="font-mono text-[11px] bg-slate-100 px-1 rounded">- poin</code>, <code class="font-mono text-[11px] bg-slate-100 px-1 rounded">1. nomor</code>, dan <code class="font-mono text-[11px] bg-slate-100 px-1 rounded">**tebal**</code>.</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
          <form id="sa-article-editor-form" class="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div class="sm:col-span-2">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Judul Artikel (Target Kata Kunci Utama)</label>
                <input type="text" name="title" id="sa-art-title-input" required value="${escapeHtml(art.title || '')}" placeholder="Contoh: Cara Mengatur Kasir POS Gratis Android untuk Warung Kelontong" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Slug URL (?artikel=...)</label>
                <input type="text" name="slug" id="sa-art-slug-input" value="${escapeHtml(art.slug || '')}" placeholder="otomatis-dari-judul" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori Artikel</label>
                <select name="category" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white">${catOptions}</select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Aplikasi Terkait (CTA Demo Gratis)</label>
                <select name="related_app" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white">${appOptions}</select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Status Publikasi</label>
                <select name="is_published" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white">
                  <option value="1" ${art.is_published !== false ? 'selected' : ''}>Tayang Publik (Terindeks SEO)</option>
                  <option value="0" ${art.is_published === false ? 'selected' : ''}>Draft (Hanya Terlihat Admin)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Penulis</label>
                <input type="text" name="author_name" value="${escapeHtml(art.author_name || 'Tim Redaksi mdigi.my.id')}" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Terbit</label>
                <input type="date" name="published_at" value="${escapeHtml(art.published_at || todayISO())}" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm" />
              </div>
              <div class="sm:col-span-2">
                <div class="flex items-center justify-between mb-1">
                  <label class="text-xs font-semibold text-slate-700">Ringkasan / Meta Description Google</label>
                  <span id="sa-art-excerpt-count" class="font-mono text-[11px] text-slate-400">${String(art.excerpt || '').length} / 160 karakter</span>
                </div>
                <textarea name="excerpt" id="sa-art-excerpt-input" rows="2" required placeholder="Ringkasan menarik 120–160 karakter yang muncul di hasil pencarian Google..." class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30">${escapeHtml(art.excerpt || '')}</textarea>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kata Kunci SEO (pisahkan koma)</label>
                <input type="text" name="seo_keywords" value="${escapeHtml(art.seo_keywords || '')}" placeholder="aplikasi kasir gratis, pos android umkm, qris 0%" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">URL Gambar Sampul (Opsional)</label>
                <input type="text" name="cover_image" value="${escapeHtml(art.cover_image || '')}" placeholder="Kosongkan = otomatis foto aplikasi terkait" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs" />
              </div>
              <div class="sm:col-span-2">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Isi Artikel Lengkap</label>
                <textarea name="content" rows="10" required placeholder="Tulis paragraf pembuka...&#10;&#10;## 1. Langkah Pertama&#10;Jelaskan manfaat dan tips praktis..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/30">${escapeHtml(art.content || '')}</textarea>
              </div>
            </div>
            <div class="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button type="button" onclick="UI.closeModal()" class="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50">Batal</button>
              <button type="submit" class="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors">
                ${isEdit ? 'Simpan Perubahan' : 'Publikasikan Artikel'}
              </button>
            </div>
          </form>
        </div>
      `);

      const titleInput = document.getElementById('sa-art-title-input');
      const slugInput = document.getElementById('sa-art-slug-input');
      if (titleInput && slugInput && !isEdit) {
        let manualSlug = false;
        slugInput.addEventListener('input', () => {
          manualSlug = slugInput.value.trim().length > 0;
        });
        titleInput.addEventListener('input', () => {
          if (!manualSlug && API.slugifyArticle) {
            slugInput.value = API.slugifyArticle(titleInput.value);
          }
        });
      }
      const exInput = document.getElementById('sa-art-excerpt-input');
      const exCount = document.getElementById('sa-art-excerpt-count');
      if (exInput && exCount) {
        exInput.addEventListener('input', () => {
          const len = exInput.value.length;
          exCount.textContent = `${len} / 160 karakter`;
          exCount.className = 'font-mono text-[11px] ' + (len > 165 ? 'text-amber-600 font-bold' : 'text-slate-400');
        });
      }

      const form = document.getElementById('sa-article-editor-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const saved = API.saveArticle({
            id: isEdit ? art.id : '',
            title: fd.get('title'),
            slug: fd.get('slug'),
            excerpt: fd.get('excerpt'),
            content: fd.get('content'),
            category: fd.get('category'),
            related_app: fd.get('related_app'),
            cover_image: fd.get('cover_image'),
            author_name: fd.get('author_name'),
            published_at: fd.get('published_at'),
            seo_keywords: fd.get('seo_keywords'),
            is_published: fd.get('is_published') === '1',
          });
          if (!saved) {
            UI.toast('Gagal menyimpan artikel. Pastikan judul dan isi sudah diisi.', 'warning');
            return;
          }
          UI.closeModal();
          UI.toast(isEdit ? 'Artikel berhasil diperbarui.' : 'Artikel SEO baru berhasil disimpan!', 'success');
          renderSuperAdmin(root);
          refreshIcons();
        });
      }
      refreshIcons();
    };

    ['sa-add-article-btn', 'sa-add-article-inline-btn'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener('click', () => openArticleEditorModal(null));
    });

    const saArtSearch = document.getElementById('sa-article-search-input');
    if (saArtSearch) {
      saArtSearch.addEventListener('input', (e) => {
        STATE.saArticleSearch = e.target.value || '';
        renderSuperAdmin(root);
        const refocused = document.getElementById('sa-article-search-input');
        if (refocused) {
          refocused.focus();
          refocused.setSelectionRange(refocused.value.length, refocused.value.length);
        }
      });
    }

    root.querySelectorAll('[data-sa-edit-article]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-sa-edit-article');
        const found = (API.getArticles ? API.getArticles(true) : []).find((a) => a.id === id);
        if (found) openArticleEditorModal(found);
      });
    });

    root.querySelectorAll('[data-sa-toggle-article]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('articles')) return;
        const id = btn.getAttribute('data-sa-toggle-article');
        const found = (API.getArticles ? API.getArticles(true) : []).find((a) => a.id === id);
        if (!found) return;
        const nextPub = found.is_published === false;
        API.saveArticle(Object.assign({}, found, { is_published: nextPub }));
        UI.toast(nextPub ? 'Artikel ditayangkan ke halaman publik.' : 'Artikel dipindahkan ke Draft.', 'info');
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    root.querySelectorAll('[data-sa-delete-article]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requirePlatformAccess('articles')) return;
        const id = btn.getAttribute('data-sa-delete-article');
        API.deleteArticle(id);
        UI.toast('Artikel berhasil dihapus.', 'warning');
        renderSuperAdmin(root);
        refreshIcons();
      });
    });

    root.querySelectorAll('[data-sa-preview-article]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openArticlePage(btn.getAttribute('data-sa-preview-article'));
      });
    });

    root.querySelectorAll('[data-sa-share-article]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slug = btn.getAttribute('data-sa-share-article');
        const found = API.getArticleBySlug && API.getArticleBySlug(slug, true);
        if (found) openShareArticleModal(found);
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
    const uniqueCode = computeRenewalUniqueCode(tenant);
    const appLabel = (BUKAS_CONFIG.appMeta[tenant.app_type] || {}).label || tenant.app_type;
    const presets = [
      { value: 10000, label: 'Rp 10rb' },
      { value: 20000, label: 'Rp 20rb' },
      { value: 30000, label: 'Rp 30rb' },
      { value: 50000, label: 'Rp 50rb' },
      { value: 100000, label: 'Rp 100rb' },
    ];
    let selectedNominal = 20000;

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Perpanjangan 1 Bulan (+30 Hari)</div>
            <h3 class="font-display font-bold text-base text-white truncate mt-0.5">${escapeHtml(tenant.name)}</h3>
            <p class="text-[11px] text-slate-300 truncate">${escapeHtml(appLabel)} · ${escapeHtml(tenant.subdomain)}.mdigi.my.id</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-300 hover:bg-white/10 shrink-0"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 leading-relaxed">
            <strong>Niat Pengabdian Masyarakat:</strong> Perpanjangan bulanan bersifat <strong>sukarela / seikhlasnya</strong> untuk patungan biaya perawatan website &amp; server. Diperbarui setiap <strong>1 bulan sekali (+30 hari)</strong> sesuai kemampuan Anda.
          </div>

          <div class="space-y-2">
            <label class="block text-xs font-bold text-slate-800">Pilih Kontribusi Perawatan Server (1 Bulan)</label>
            <div class="grid grid-cols-5 gap-1.5" id="renew-vol-presets">
              ${presets
                .map(
                  (p) => `
                <button type="button" data-renew-preset="${p.value}" class="px-2 py-2 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap ${
                  p.value === selectedNominal
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                }">${p.label}</button>`
                )
                .join('')}
            </div>
            <div class="flex items-center rounded-xl border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500 bg-white">
              <span class="px-3 py-2.5 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-500 shrink-0">Rp</span>
              <input type="number" id="renew-vol-input" min="10000" max="100000000" step="1000" value="${selectedNominal}" class="w-full px-3 py-2.5 text-sm font-mono font-bold text-slate-900 focus:outline-none tabular-nums" placeholder="Minimal Rp 10.000 (seikhlasnya)" />
            </div>
          </div>

          <div id="renew-qris-panel" class="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center space-y-2.5">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">QRIS Dinamis Kontribusi Sukarela</div>
            <div id="renew-exact-amount" class="font-mono text-xl font-extrabold text-slate-900 tabular-nums">${formatRp(selectedNominal + uniqueCode)}</div>
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-100 border border-amber-200 text-[11px] font-bold text-amber-900">
              <span>Kode Unik:</span>
              <span class="font-mono text-orange-700">+${escapeHtml(String(uniqueCode))}</span>
            </div>
            <div class="flex justify-center">
              <div id="renew-qris-box" class="p-3 bg-white rounded-xl border border-slate-200 inline-block"></div>
            </div>
            <div id="renew-qris-meta" class="text-[11px] text-slate-500 leading-snug"></div>
            <div class="pt-2 border-t border-slate-200 text-left text-xs">
              <div class="text-slate-500">Atau Transfer Bank:</div>
              <div class="font-mono font-semibold text-slate-900 mt-0.5">${escapeHtml(platform.owner_bank || BUKAS_CONFIG.ownerBank)}</div>
            </div>
          </div>

          <div class="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
            <button type="button" onclick="UI.closeModal()" class="w-full sm:w-28 min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap">Batal</button>
            <button type="button" id="renew-confirm-wa-btn" class="w-full sm:flex-1 min-h-[46px] sm:min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 shadow-sm transition-colors whitespace-nowrap">
              <i data-lucide="message-circle" class="w-4 h-4 shrink-0"></i>
              <span id="renew-confirm-wa-label">Konfirmasi via WA</span>
            </button>
          </div>
        </div>
      </div>
    `);

    const volInput = document.getElementById('renew-vol-input');
    const exactEl = document.getElementById('renew-exact-amount');
    const qrisBox = document.getElementById('renew-qris-box');
    const qrisMeta = document.getElementById('renew-qris-meta');

    const syncRenewalUI = () => {
      const cleanAmt = Math.max(0, Math.min(100000000, Math.round(Number(selectedNominal) || 0)));
      selectedNominal = cleanAmt;
      document.querySelectorAll('[data-renew-preset]').forEach((btn) => {
        const val = Number(btn.getAttribute('data-renew-preset'));
        const isAct = val === cleanAmt;
        btn.className = `px-2 py-2 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap ${
          isAct ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
        }`;
      });
      if (cleanAmt >= 10000) {
        const exactTotal = cleanAmt + uniqueCode;
        if (exactEl) exactEl.textContent = formatRp(exactTotal);
        const qrRes = QRISUtil.generateDynamicQRIS(platform.owner_qris_static, exactTotal);
        if (qrisBox) {
          qrisBox.innerHTML = '';
          if (!qrRes.error) {
            QRISUtil.renderToElement(qrisBox, qrRes.payload, 180);
          }
        }
        if (qrisMeta) {
          qrisMeta.innerHTML = !qrRes.error
            ? `Scan via Mobile Banking / E-Wallet. Pastikan 3 digit unik (<span class="font-mono font-bold text-orange-700">+${escapeHtml(String(uniqueCode))}</span>). CRC16: <span class="font-mono font-bold text-emerald-700">${escapeHtml(qrRes.checksum)}</span>`
            : `<span class="text-rose-600">${escapeHtml(qrRes.error)}</span>`;
        }
      } else {
        if (exactEl) exactEl.textContent = formatRp(cleanAmt);
        if (qrisBox) qrisBox.innerHTML = '<div class="px-3 py-6 text-xs text-slate-500">Pilih atau isi nominal minimal Rp 10.000 untuk menampilkan QRIS.</div>';
        if (qrisMeta) qrisMeta.textContent = '';
      }
    };

    document.querySelectorAll('[data-renew-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedNominal = Number(btn.getAttribute('data-renew-preset')) || 20000;
        if (volInput) volInput.value = String(selectedNominal);
        syncRenewalUI();
      });
    });

    if (volInput) {
      volInput.addEventListener('input', () => {
        selectedNominal = Math.max(0, Math.min(100000000, Math.round(Number(volInput.value) || 0)));
        syncRenewalUI();
      });
    }

    const confirmBtn = document.getElementById('renew-confirm-wa-btn');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        const amt = Math.max(0, Math.min(100000000, Math.round(Number(selectedNominal) || 0)));
        if (amt < 10000) {
          UI.toast('Silakan pilih atau isi nominal kontribusi minimal Rp 10.000.', 'warning');
          if (volInput) volInput.focus();
          return;
        }
        const exactTotal = amt + uniqueCode;
        UI.closeModal();
        UI.openWaModal({
          phone: platform.owner_wa,
          recipientName: platform.owner_name,
          title: 'Konfirmasi Perpanjangan 1 Bulan (+30 Hari)',
          message: [
            `Halo *${platform.owner_name}*, saya ingin konfirmasi perpanjangan bulanan (kontribusi sukarela perawatan server):`,
            '',
            `• Tenant: *${tenant.name}* (${tenant.subdomain}.mdigi.my.id)`,
            `• Aplikasi: ${appLabel}`,
            '• Periode: *1 Bulan (+30 Hari)*',
            `• Kontribusi Sukarela: ${formatRp(amt)}`,
            `• Kode Unik: *+${uniqueCode}*`,
            `• Total Transfer/QRIS: *${formatRp(exactTotal)}*`,
            '',
            'Mohon diperpanjang masa aktifnya +30 hari. Terima kasih atas pengabdiannya!',
          ].join('\n'),
        });
      });
    }

    syncRenewalUI();
  }

  function renderPaywallLock(root, tenant, status) {
    PWA.syncManifestForTenant(tenant);
    updateViewSeoMeta({ view: 'tenant-paywall', tenant });
    const platform = API.getPlatformConfig();
    const uniqueCode = computeRenewalUniqueCode(tenant);
    const appLabel = (BUKAS_CONFIG.appMeta[tenant.app_type] || {}).label || tenant.app_type;
    const presets = [
      { value: 10000, label: 'Rp 10rb' },
      { value: 20000, label: 'Rp 20rb' },
      { value: 30000, label: 'Rp 30rb' },
      { value: 50000, label: 'Rp 50rb' },
      { value: 100000, label: 'Rp 100rb' },
    ];
    let selectedNominal = 20000;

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
                  ${status.code === 'suspended' ? 'Akun Dikunci Sementara (Suspend)' : 'Masa Aktif 1 Bulan Telah Berakhir'}
                </div>
                <h1 class="font-display font-bold text-lg text-white mt-0.5">${escapeHtml(tenant.name)}</h1>
              </div>
            </div>
            <div class="flex items-center gap-3">
              <div class="text-right">
                <div class="font-mono text-xs text-slate-300">${escapeHtml(tenant.subdomain)}.mdigi.my.id</div>
                <div class="text-xs text-slate-400 mt-0.5">${escapeHtml(appLabel)} · Sukarela 1 Bulan</div>
              </div>
              ${ThemeManager.renderToggleButton({ compact: true, onDark: true })}
            </div>
          </div>

          <div class="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div class="md:col-span-6 space-y-4">
              <div class="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-800 leading-relaxed">
                ${
                  status.code === 'suspended'
                    ? 'Akses aplikasi sedang dikunci sementara oleh Admin mdigi.my.id. Seluruh data keuangan, siswa, order, dan stok Anda tetap tersimpan aman.'
                    : `Masa aktif bulanan berakhir pada <strong>${formatDateID(tenant.expired_date)}</strong> (${Math.abs(status.days)} hari lalu). Seluruh data Anda aman dan akan langsung terbuka kembali setelah perpanjangan 1 bulan (+30 hari) dikonfirmasi.`
                }
              </div>

              <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 leading-relaxed">
                Biaya perawatan website &amp; server bersifat <strong>sukarela / seikhlasnya</strong> sesuai kemampuan Anda untuk periode <strong>1 bulan (30 hari)</strong>.
              </div>

              <div class="space-y-2">
                <label class="block text-xs font-bold text-slate-800">Nominal Kontribusi Perawatan Server</label>
                <div class="grid grid-cols-5 gap-1.5">
                  ${presets
                    .map(
                      (p) => `
                    <button type="button" data-pw-preset="${p.value}" class="px-1.5 py-2 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap ${
                      p.value === selectedNominal
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                    }">${p.label}</button>`
                    )
                    .join('')}
                </div>
                <div class="flex items-center rounded-xl border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500 bg-white">
                  <span class="px-3 py-2 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-500 shrink-0">Rp</span>
                  <input type="number" id="paywall-vol-input" min="10000" max="100000000" step="1000" value="${selectedNominal}" placeholder="Minimal Rp 10.000 (seikhlasnya)" class="w-full px-3 py-2 text-sm font-mono font-bold text-slate-900 focus:outline-none tabular-nums" />
                </div>
              </div>

              <div class="py-2 border-y border-slate-100 text-xs">
                <div class="text-slate-500">Transfer Bank Perawatan Server</div>
                <div class="font-mono font-semibold text-slate-900 mt-1">${escapeHtml(platform.owner_bank)}</div>
              </div>

              <div class="space-y-2.5 pt-1">
                <button type="button" id="paywall-wa-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                  <i data-lucide="message-circle" class="w-4 h-4 shrink-0"></i>
                  <span id="paywall-wa-label">Konfirmasi via WhatsApp</span>
                </button>
                <button type="button" id="paywall-goto-sa-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors">
                  <i data-lucide="shield" class="w-3.5 h-3.5 text-cyan-600 shrink-0"></i>
                  <span>Simulasi Perpanjang (+30 Hr)</span>
                </button>
              </div>
            </div>

            <div class="md:col-span-6">
              <div id="paywall-qris-panel" class="flex flex-col items-center text-center bg-slate-50 border border-slate-200 rounded-xl p-5">
                <div class="text-xs font-bold uppercase tracking-wider text-slate-500">QRIS Dinamis Sukarela (+30 Hr)</div>
                <div id="paywall-exact-amount" class="font-mono text-xl font-extrabold text-slate-900 tabular-nums mt-1">${formatRp(selectedNominal + uniqueCode)}</div>
                <div class="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-100 border border-amber-200 text-[11px] font-bold text-amber-900">
                  <span>Kode Unik:</span>
                  <span class="font-mono text-orange-700">+${escapeHtml(String(uniqueCode))}</span>
                </div>
                <div id="paywall-qris-box" class="mt-3 p-3 bg-white rounded-xl border border-slate-200 inline-block"></div>
                <div id="paywall-qris-meta" class="mt-3 text-[11px] text-slate-500 leading-snug"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    refreshIcons();

    const volInput = document.getElementById('paywall-vol-input');
    const exactEl = document.getElementById('paywall-exact-amount');
    const qrisBox = document.getElementById('paywall-qris-box');
    const qrisMeta = document.getElementById('paywall-qris-meta');

    const syncPaywallUI = () => {
      const cleanAmt = Math.max(0, Math.min(100000000, Math.round(Number(selectedNominal) || 0)));
      selectedNominal = cleanAmt;
      root.querySelectorAll('[data-pw-preset]').forEach((btn) => {
        const val = Number(btn.getAttribute('data-pw-preset'));
        const isAct = val === cleanAmt;
        btn.className = `px-1.5 py-2 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap ${
          isAct ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
        }`;
      });
      if (cleanAmt >= 10000) {
        const exactTotal = cleanAmt + uniqueCode;
        if (exactEl) exactEl.textContent = formatRp(exactTotal);
        const qrisRes = QRISUtil.generateDynamicQRIS(platform.owner_qris_static, exactTotal);
        if (qrisBox) {
          qrisBox.innerHTML = '';
          if (!qrisRes.error) {
            QRISUtil.renderToElement(qrisBox, qrisRes.payload, 196);
          }
        }
        if (qrisMeta) {
          qrisMeta.innerHTML = !qrisRes.error
            ? `Scan via BCA, Mandiri, BRI, GoPay, OVO, DANA, atau ShopeePay.<br />Pastikan 3 digit unik (<span class="font-mono font-bold text-orange-700">+${escapeHtml(String(uniqueCode))}</span>).<br />Checksum CRC16: <span class="font-mono font-bold text-emerald-700">${escapeHtml(qrisRes.checksum)}</span>`
            : `<span class="text-rose-600">${escapeHtml(qrisRes.error)}</span>`;
        }
      } else {
        if (exactEl) exactEl.textContent = formatRp(cleanAmt);
        if (qrisBox) qrisBox.innerHTML = '<div class="px-3 py-6 text-xs text-slate-500">Pilih atau isi nominal minimal Rp 10.000 untuk menampilkan QRIS.</div>';
        if (qrisMeta) qrisMeta.textContent = '';
      }
    };

    root.querySelectorAll('[data-pw-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedNominal = Number(btn.getAttribute('data-pw-preset')) || 20000;
        if (volInput) volInput.value = String(selectedNominal);
        syncPaywallUI();
      });
    });

    if (volInput) {
      volInput.addEventListener('input', () => {
        selectedNominal = Math.max(0, Math.min(100000000, Math.round(Number(volInput.value) || 0)));
        syncPaywallUI();
      });
    }

    syncPaywallUI();

    const waBtn = document.getElementById('paywall-wa-btn');
    if (waBtn) {
      waBtn.addEventListener('click', () => {
        const amt = Math.max(0, Math.min(100000000, Math.round(Number(selectedNominal) || 0)));
        if (amt < 10000) {
          UI.toast('Silakan pilih atau isi nominal kontribusi minimal Rp 10.000.', 'warning');
          if (volInput) volInput.focus();
          return;
        }
        const exactTotal = amt + uniqueCode;
        UI.openWaModal({
          phone: platform.owner_wa,
          recipientName: platform.owner_name,
          title: 'Konfirmasi Perpanjangan 1 Bulan (+30 Hari)',
          message: [
            `Halo *${platform.owner_name}*, akun kami perlu diperpanjang untuk 1 bulan ke depan (kontribusi sukarela perawatan server):`,
            '',
            `• Tenant: *${tenant.name}* (${tenant.subdomain}.mdigi.my.id)`,
            `• Aplikasi: ${appLabel}`,
            '• Periode: *1 Bulan (+30 Hari)*',
            `• Kontribusi Sukarela: ${formatRp(amt)}`,
            `• Kode Unik: *+${uniqueCode}*`,
            `• Total Pembayaran Exact: *${formatRp(exactTotal)}*`,
            '',
            'Saya sudah melakukan transfer / scan QRIS Dinamis. Mohon dibantu buka kembali akses aplikasi. Terima kasih!',
          ].join('\n'),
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
    } else if (app === 'ziswaf') {
      primaryTab = 'penghimpunan';
      primaryLabel = 'Terima ZISWAF';
      primaryIcon = 'hand-coins';
      counts.mustahik = (d.ziswaf_mustahik || []).filter((m) => m.survey_status === 'Menunggu Survei').length;
      const curMonth = todayISO().slice(0, 7);
      const pickedIds = new Set((d.ziswaf_koin_pickups || []).filter((p) => p.period_month === curMonth).map((p) => p.box_id));
      counts.koin = (d.ziswaf_koin_boxes || []).filter((b) => b.status === 'Aktif' && !pickedIds.has(b.id)).length;
    } else if (app === 'pamsimas') {
      primaryTab = 'catat';
      primaryLabel = 'Catat Meter';
      primaryIcon = 'gauge';
      counts.tagihan = (d.pamsimas_readings || []).filter((r) => r.status !== 'Lunas').length;
    } else if (app === 'brilink') {
      primaryTab = 'loket';
      primaryLabel = 'Loket Transaksi';
      primaryIcon = 'arrow-left-right';
      counts.kantong = (d.brilink_wallets || []).filter((w) => Number(w.balance || 0) < 2000000).length;
    } else if (app === 'banksampah') {
      primaryTab = 'timbang';
      primaryLabel = 'Timbang Setor';
      primaryIcon = 'scale';
      counts.pengepul = (d.bs_categories || []).filter((c) => Number(c.stock_kg || 0) >= 25).length;
    } else if (app === 'catering') {
      primaryTab = 'pesanan';
      primaryLabel = 'Pesanan PO';
      primaryIcon = 'calendar-clock';
      counts.pesanan = (d.cat_orders || []).filter((o) => o.status !== 'Selesai').length;
      counts.produksi = (d.cat_orders || []).filter((o) => o.delivery_date === todayISO() && o.status !== 'Selesai').length;
    } else if (app === 'kontraktor') {
      primaryTab = 'termin';
      primaryLabel = 'Invoice Termin';
      primaryIcon = 'file-text';
      counts.termin = (d.knt_termins || []).filter((t) => t.status !== 'Lunas').length;
      counts.tukang = (d.knt_workers || []).filter((w) => Number(w.kasbon || 0) > 0).length;
    } else if (app === 'galongas') {
      primaryTab = 'kasir';
      primaryLabel = 'Kasir & Antar';
      primaryIcon = 'shopping-cart';
      counts.kasir = (d.gg_orders || []).filter((o) => o.delivery_status !== 'Selesai').length;
      counts.wadah = (d.gg_customers || []).filter((c) => Number(c.borrowed_galon || 0) + Number(c.borrowed_lpg3 || 0) + Number(c.borrowed_lpg12 || 0) > 0).length;
    } else if (app === 'companyprofile') {
      primaryTab = 'preview';
      primaryLabel = 'Template Web';
      primaryIcon = 'layout-template';
      counts.leads = (d.cp_leads || []).filter((l) => l.status === 'Baru').length;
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
          <header class="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200/90 px-3 sm:px-6 py-2 sm:py-0 min-h-14 sm:h-14 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 no-print">
            <div class="flex items-center gap-2.5 min-w-0 flex-1 basis-[200px] sm:basis-auto">
              <button type="button" id="mobile-nav-open-btn" class="lg:hidden p-2 -ml-1 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0" aria-label="Buka navigasi">
                <i data-lucide="menu" class="w-4 h-4"></i>
              </button>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
                  <span class="font-display font-bold text-slate-900 truncate hidden sm:inline">${escapeHtml(tenant.name)}</span>
                  <span class="text-slate-300 shrink-0 hidden sm:inline">/</span>
                  <span class="font-display sm:font-sans font-bold sm:font-semibold text-orange-700 break-words leading-tight sm:truncate">${escapeHtml(activeNavItem.label)}</span>
                </div>
                <div class="text-[11px] text-slate-500 leading-tight sm:truncate">
                  ${
                    SESSION.tenantUsers[tenant.id] && !SESSION.tenantUsers[tenant.id].isDemo
                      ? `${escapeHtml(SESSION.tenantUsers[tenant.id].name)} · `
                      : ''
                  }${escapeHtml(activeRoleObj.label)}
                </div>
              </div>
            </div>

            <div class="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto overflow-x-auto">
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
              <button type="button" id="tenant-share-app-btn" class="inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-colors whitespace-nowrap shrink-0" title="Bagikan aplikasi ke WhatsApp &amp; Sosmed" aria-label="Bagikan aplikasi">
                <i data-lucide="share-2" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
                <span class="hidden md:inline">Bagikan</span>
              </button>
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
                  <span class="text-[10px] font-semibold leading-tight text-center whitespace-nowrap">${escapeHtml(shortNavLabel(item.label))}</span>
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

    const tenantShareAppBtn = document.getElementById('tenant-share-app-btn');
    if (tenantShareAppBtn) {
      tenantShareAppBtn.addEventListener('click', () => {
        openShareAppModal(tenant.app_type, { tenant });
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

        try {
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

          if (!res || res.error) {
            if (res && res.alreadyInitialized) {
              UI.toast(res.error, 'info');
              renderAll();
              return;
            }
            if (errBox) {
              errBox.textContent = (res && res.error) || 'Username atau kata sandi tidak sesuai.';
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
        } catch (err) {
          console.error('Platform login/render error:', err);
          if (errBox) {
            errBox.textContent = (err && err.message) || 'Terjadi kendala saat membuka dasbor admin.';
            errBox.classList.remove('hidden');
          } else if (UI && typeof UI.toast === 'function') {
            UI.toast('Terjadi kendala saat membuka dasbor admin.', 'error');
          }
        }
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
    } else if (appType === 'ziswaf') {
      sectionTitle = 'Program Penyaluran & Transparansi ZISWAF (PSAK 109)';
      ctaVerb = 'Tunaikan Zakat / Jemput Zakat via WA';
      const cfg = d.ziswaf_config || {};
      const totalIn = (d.ziswaf_collections || []).reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalOut = (d.ziswaf_distributions || []).reduce((s, x) => s + Number(x.amount || 0), 0);
      highlights.push(`${cfg.institution_type || 'Lembaga Amil Zakat'} · ${cfg.sk_number || ''}`);
      highlights.push(`Total Penghimpunan: ${formatRp(totalIn)} · Tersalurkan: ${formatRp(totalOut)} · QRIS Dinamis 0% & BSZ Pengurang PPh`);
      (d.ziswaf_distributions || []).slice(0, 6).forEach((x) => {
        items.push({
          name: `${x.program_name}`,
          sub: `${formatDateID(x.dist_date)} · Pilar ${x.pillar} · Asnaf ${x.asnaf} · ${x.recipient_name}`,
          price: Number(x.amount || 0),
          unit: x.fund_pool || 'ZISWAF',
        });
      });
    } else if (appType === 'pamsimas') {
      sectionTitle = 'Golongan Tarif Air Bersih PAMSIMAS / HIPPAM';
      ctaVerb = 'Cek Tagihan Air / Daftar Sambungan via WA';
      const totalSR = (d.pamsimas_customers || []).length;
      highlights.push(`${totalSR} Sambungan Rumah (SR) aktif · Pembayaran QRIS Dinamis 0% & Loket Desa`);
      highlights.push(`Catat meteran transparan per m³ dengan rincian blok tarif dan struk resmi`);
      (d.pamsimas_tariffs || []).slice(0, 6).forEach((tr) => {
        items.push({
          name: `${tr.name} (${tr.code})`,
          sub: `Blok 1 (0–${tr.tier1_max} m³): ${formatRp(tr.tier1_rate)}/m³ · Blok 2: ${formatRp(tr.tier2_rate)}/m³ · Abonemen ${formatRp(tr.admin_fee)}`,
          price: Number(tr.tier1_rate || 0),
          unit: 'per m³',
        });
      });
    } else if (appType === 'brilink') {
      sectionTitle = 'Daftar Layanan & Tarif Admin Loket BRILink / PPOB';
      ctaVerb = 'Tanya Layanan / Transfer via WA';
      highlights.push(`Tarik Tunai, Setor Tunai, Transfer Semua Bank, Top-Up E-Wallet, Token PLN & BPJS`);
      highlights.push(`Struk transaksi resmi thermal 58mm & konfirmasi WhatsApp instan`);
      (d.brilink_fee_rules || []).slice(0, 6).forEach((r) => {
        items.push({
          name: `Nominal ${r.label}`,
          sub: `Tarik Tunai / Transfer Antar Bank & E-Wallet · Proses cepat & aman`,
          price: Number(r.customer_fee || 0),
          unit: 'biaya admin',
        });
      });
    } else if (appType === 'banksampah') {
      sectionTitle = 'Daftar Harga Beli Sampah Terpilah (BSU / BSI)';
      ctaVerb = 'Daftar Nasabah / Jadwal Setor via WA';
      const totalNasabah = (d.bs_members || []).length;
      highlights.push(`${totalNasabah} Nasabah aktif · Saldo tabungan dapat ditarik tunai atau ditukar sembako`);
      highlights.push(`Pilah sampah dari rumah, timbang transparan & cek saldo tabungan kapan saja`);
      (d.bs_categories || []).slice(0, 8).forEach((c) => {
        items.push({
          name: `${c.name} (${c.code})`,
          sub: `Harga terima nasabah per ${c.unit || 'kg'} · Stok gudang saat ini: ${c.stock_kg || 0} ${c.unit || 'kg'}`,
          price: Number(c.buy_price || 0),
          unit: `per ${c.unit || 'kg'}`,
        });
      });
    } else if (appType === 'catering') {
      sectionTitle = 'Daftar Paket Catering, Nasi Box, Tumpeng & Snack Box';
      ctaVerb = 'Pesan PO Catering / Tanya Menu via WA';
      highlights.push(`Menerima PO Nasi Box Kantoran, Aqiqah, Tumpeng, Snack Box & Dapur MBG`);
      highlights.push(`Pembayaran DP / Pelunasan praktis lewat QRIS Dinamis 0% atau Transfer Bank`);
      (d.cat_menus || []).slice(0, 8).forEach((mn) => {
        items.push({
          name: `${mn.name}`,
          sub: `Kategori ${mn.category} · Higienis, halal & tepat waktu sesuai jadwal acara`,
          price: Number(mn.price || 0),
          unit: 'per porsi/paket',
        });
      });
    } else if (appType === 'kontraktor') {
      sectionTitle = 'Portofolio Proyek & Layanan Konstruksi / Renovasi';
      ctaVerb = 'Konsultasi RAB & Survei Lokasi via WA';
      highlights.push(`Transparansi RAB, progres mingguan & invoice termin resmi A4`);
      highlights.push(`Melayani bangun rumah, renovasi ruko, kanopi & pekerjaan interior`);
      (d.knt_projects || []).slice(0, 6).forEach((p) => {
        items.push({
          name: `${p.name}`,
          sub: `Lokasi: ${p.location || '-'} · Progres: ${p.progress_pct || 0}% · Status: ${p.status}`,
          price: Number(p.contract_value || 0),
          unit: p.code || 'Proyek',
        });
      });
    } else if (appType === 'galongas') {
      sectionTitle = 'Daftar Harga Air Galon Isi Ulang & Gas LPG Antar Cepat';
      ctaVerb = 'Pesan Antar Galon / Gas via WA';
      const target = (d.gg_config && d.gg_config.loyalty_target) || 10;
      highlights.push(`Promo Kupon Loyalitas: ${target}x isi ulang air galon GRATIS 1x isi!`);
      highlights.push(`Tersedia harga eceran rumah tangga & harga grosir khusus warung/kantor`);
      (d.gg_products || []).slice(0, 8).forEach((p) => {
        items.push({
          name: `${p.name}`,
          sub: `Harga Warung/Grosir: ${formatRp(p.price_warung)} · Ready ${p.stock_full || 0} unit siap antar`,
          price: Number(p.price_retail || 0),
          unit: 'eceran',
        });
      });
    } else if (appType === 'companyprofile') {
      sectionTitle = 'Layanan & Solusi Perusahaan';
      ctaVerb = 'Minta Penawaran / RFQ via WA';
      const p = d.cp_config || d.cp_profile || {};
      if (p.industry || p.tagline) highlights.push(p.industry || p.tagline);
      highlights.push(`Website profil perusahaan modern responsive dengan 5 pilihan template`);
      (d.cp_services || []).slice(0, 6).forEach((srv) => {
        items.push({
          name: srv.title || 'Layanan',
          sub: srv.description || srv.desc || '',
          price: 0,
          unit: srv.category || srv.tag || 'Layanan',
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
            <button type="button" id="tp-share-btn" class="inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-colors whitespace-nowrap shrink-0" title="Bagikan ke WhatsApp &amp; Sosmed" aria-label="Bagikan">
              <i data-lucide="share-2" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
              <span class="hidden sm:inline">Bagikan</span>
            </button>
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
    } else if (tenant.app_type === 'companyprofile') {
      // Full-bleed interactive responsive Company Profile website with 5 modern templates
      if (!global.AppCompanyProfile) {
        root.innerHTML = UI.renderBrandLoader(`Memuat Website ${tenant.name}...`, 'Menyiapkan tampilan profil perusahaan responsif');
        const targetId = tenant.id;
        ensureScriptLoaded('app-companyprofile.js').then((ok) => {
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
          <main class="flex-1 w-full">
            <div id="tp-companyprofile-public"></div>
          </main>
          ${publicFooterHtml}
        </div>
      `;
      const cpMount = document.getElementById('tp-companyprofile-public');
      if (cpMount) {
        global.AppCompanyProfile.renderPublicWebsite(cpMount, tenant, {
          isDemo: isDemoPublic,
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
    const tpShareBtn = document.getElementById('tp-share-btn');
    if (tpShareBtn) {
      tpShareBtn.addEventListener('click', () => {
        openShareAppModal(tenant.app_type, { tenant, fromPublic: true });
      });
    }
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
    } else if (STATE.mode === 'article') {
      const activeArt = API.getArticleBySlug && API.getArticleBySlug(STATE.articleSlug, Boolean(SESSION.platformUser));
      trackLiveVisitOnce('article:' + (STATE.articleSlug || 'index'), {
        path: '/artikel/' + (STATE.articleSlug || ''),
        title: (activeArt && activeArt.title) || 'Artikel & Panduan mdigi.my.id',
        isDemo: false,
      });
      renderArticlePage(root);
    } else if (STATE.mode === 'affiliate') {
      trackLiveVisitOnce('affiliate:/affiliate', {
        path: '/affiliate',
        title: 'Program Affiliate Lisensi White-Label mdigi.my.id',
        isDemo: false,
      });
      if (global.AppAffiliate && typeof global.AppAffiliate.renderAffiliatePortal === 'function') {
        global.AppAffiliate.renderAffiliatePortal(root, {
          sessionUser: SESSION.affiliateUser,
          activeTab: STATE.affiliateTab,
          dashTab: STATE.affiliateDashTab,
          onTabChange: (t) => {
            STATE.affiliateTab = t;
            renderAll();
          },
          onDashTabChange: (dt) => {
            STATE.affiliateDashTab = dt;
            renderAll();
          },
          onLogin: (user) => {
            SESSION.affiliateUser = user;
            STATE.affiliateDashTab = 'overview';
            renderAll();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          },
          onUserRefresh: (user) => {
            SESSION.affiliateUser = user;
          },
          onLogout: () => {
            SESSION.affiliateUser = null;
            STATE.affiliateTab = 'login';
            renderAll();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          },
          onBackHome: () => {
            returnToMdigiLanding();
          },
        });
      } else {
        root.innerHTML = UI.renderBrandLoader('Memuat Program Affiliate...', 'Menyiapkan formulir & dasbor affiliator White-Label');
        ensureScriptLoaded('app-affiliate.js').then((ok) => {
          if (ok && STATE.mode === 'affiliate') {
            renderAll();
          }
        });
      }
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
    openAffiliatePortal,
    openArticle: openArticlePage,
    openLanding() {
      if (isStandaloneMode()) return;
      STATE.mode = 'landing';
      STATE.articleSlug = '';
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
      let pendingSharedAppKey = '';
      let pendingRefCodeToTrack = '';
      try {
        const params = new URLSearchParams(window.location.search);
        const qParam = (params.get('q') || '').trim();
        if (qParam) STATE.landingSearch = qParam;
        const catParam = (params.get('cat') || '').trim().toLowerCase();
        if (['all', 'perkantoran', 'jasa', 'kesehatan', 'retail', 'pendidikan'].includes(catParam)) {
          STATE.landingCategory = catParam;
        }
        const modeParam = (params.get('mode') || '').trim().toLowerCase();
        if (modeParam === 'buyout' || modeParam === 'monthly') {
          STATE.pricingMode = modeParam;
          STATE.pricingAnnual = false;
        }
        const appParam = (params.get('app') || '').trim().toLowerCase();
        if (appParam && BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[appParam]) {
          pendingSharedAppKey = appParam;
        }
        const refParam = String(params.get('ref') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20);
        if (refParam && refParam.length >= 3 && typeof API.savePendingRefCode === 'function') {
          API.savePendingRefCode(refParam);
          pendingRefCodeToTrack = refParam;
        }
      } catch (e) {}

      const runPendingRefClick = () => {
        if (!pendingRefCodeToTrack) return;
        const code = pendingRefCodeToTrack;
        pendingRefCodeToTrack = '';
        try {
          const clickGuardKey = 'mdigi_ref_clk_' + code;
          if (!window.sessionStorage || !window.sessionStorage.getItem(clickGuardKey)) {
            if (window.sessionStorage) window.sessionStorage.setItem(clickGuardKey, '1');
            if (window.CloudSync && typeof window.CloudSync.trackAffiliateClick === 'function') {
              window.CloudSync.trackAffiliateClick(code);
            }
          }
        } catch (errClk) {}
      };

      const currentPath = String(window.location.pathname || '/').toLowerCase();
      const currentSearch = String(window.location.search || '').toLowerCase();
      const isAuthPortalRoute =
        /^\/(admin|login|affiliate|mitra)(\/|$)/.test(currentPath) ||
        /^\/s\/[^/]+/.test(currentPath) ||
        /[?&](view=(admin|superadmin|login)|page=(affiliate|mitra)|mode=affiliate|affiliate=1|s=)/.test(currentSearch);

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
        runPendingRefClick();
        resolveRouteFromLocation();
        renderAll();
      } else {
        resolveRouteFromLocation();
        renderAll();
        if (pendingSharedAppKey && STATE.mode === 'landing') {
          setTimeout(() => {
            const catEl = document.getElementById('pilihan-aplikasi');
            if (catEl) catEl.scrollIntoView({ behavior: 'smooth' });
            openAppQuickViewModal(pendingSharedAppKey);
          }, 120);
        }
        // Hydrate dari MySQL cPanel secara non-blocking agar landing page tetap instan
        if (window.CloudSync && typeof window.CloudSync.bootstrap === 'function') {
          window.CloudSync.bootstrap().then((info) => {
            runPendingRefClick();
            if (info && info.mode === 'mysql') {
              const modalEl = document.getElementById('modal-root');
              const hadOpenModal = Boolean(modalEl && modalEl.innerHTML.trim().length > 0);
              const rootEl = document.getElementById('app-root');
              const activeEl = document.activeElement;
              const isTypingInApp = Boolean(
                activeEl &&
                  rootEl &&
                  rootEl.contains(activeEl) &&
                  /^(INPUT|TEXTAREA|SELECT)$/.test(activeEl.tagName)
              );
              const hasModalForm = Boolean(modalEl && modalEl.querySelector('form'));
              if (hasModalForm || (STATE.mode === 'affiliate' && isTypingInApp)) {
                return;
              }
              resolveRouteFromLocation();
              if (!isTypingInApp) {
                renderAll();
              }
              if (pendingSharedAppKey && STATE.mode === 'landing' && hadOpenModal && !hasModalForm) {
                openAppQuickViewModal(pendingSharedAppKey);
              }
            }
          });
        } else {
          runPendingRefClick();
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
