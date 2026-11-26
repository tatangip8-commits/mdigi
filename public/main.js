/* ==========================================================================
   bukas.id — main.js
   Controller Utama Aplikasi Multi-App & Multi-Tenant SaaS:
   - Sticky Simulation Top Bar (Pengalih Mode, Pemilih Tenant & Peran, Reset Data)
   - Bagian A: Landing Page Penawaran bukas.id (Hero, 3 Katalog App, Fitur,
     Harga Dinamis per Aplikasi + Toggle Bulanan/Tahunan, Modal Order WA, FAQ)
   - Bagian B: Panel Super Admin Owner (KPI MRR, Manajemen Tenant 1-Klik,
     Modal Tambah Tenant Baru)
   - Workspace Tenant Multi-App (Sidebar, Banner Masa Tenggang <= 5 Hari,
     Layar Kunci Paywall Penuh + QRIS Dinamis Owner bukas.id)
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
    openFaqIndex: 0,
    superAdminTab: 'overview', // 'overview' | 'tenants' | 'affiliate' | 'catalog' | 'platform' | 'roles' | 'system'
    platformRole: 'owner', // 'owner' | 'admin_ops' | 'finance'
    saRoleScope: 'platform', // 'platform' | 'sekolah' | 'percetakan' | 'toko' | 'laundry'
    superAdminFilter: 'all',
    superAdminSearch: '',
    superAdminMobileNavOpen: false,
    affiliateFilter: 'all', // 'all' | 'active' | 'inactive'
    affiliateSearch: '',
    commissionFilter: 'all', // 'all' | 'pending' | 'paid'
    activeRefCode: '',
    mobileNavOpen: false,
    landingMobileMenuOpen: false,
  };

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

  function isAdminPath(pathname) {
    const p = stripBasePath(pathname).replace(/\/+$/, '').toLowerCase();
    return p === '/admin' || p.startsWith('/admin/');
  }

  function syncUrlForState(replace) {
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
      } else if (STATE.mode === 'tenant-login' || STATE.mode === 'tenant') {
        const activeT = API.getTenant(STATE.tenantId);
        const sub = STATE.requestedSubdomain || (activeT && activeT.subdomain) || '';
        if (hostSub) {
          targetUrl = base + (STATE.mode === 'tenant-login' ? '/login' : '/');
        } else if (sub) {
          targetUrl = base + '/?subdomain=' + encodeURIComponent(sub);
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
    const sub = detectSubdomainFromLocation();
    if (sub) {
      STATE.requestedSubdomain = sub;
      const matchedTenant = API.getTenantBySubdomain(sub);
      if (matchedTenant) {
        STATE.tenantId = matchedTenant.id;
        const tSession = SESSION.tenantUsers[matchedTenant.id];
        if (tSession) {
          STATE.role = tSession.role || getDefaultRoleForApp(matchedTenant.app_type);
          STATE.mode = 'tenant';
          ensureValidRoleAndTab(matchedTenant);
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

  function openTenantLogin(subdomainSlug, pushHistory) {
    const cleanSlug = AuthUtil.validateSubdomainSlug(subdomainSlug);
    const matched = cleanSlug ? API.getTenantBySubdomain(cleanSlug) : API.getTenant(STATE.tenantId) || API.getTenants()[0];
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
            <h3 class="font-display font-bold text-base text-slate-900">Login Pelanggan (Subdomain)</h3>
            <p class="text-xs text-slate-500 mt-0.5">Masukkan subdomain usaha atau sekolah Anda untuk masuk.</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="subdomain-finder-form" class="p-6 space-y-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1.5">Alamat Subdomain Pelanggan</label>
            <div class="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500">
              <input type="text" name="subdomain" required placeholder="contoh: sdit-alhikmah" class="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono focus:outline-none" />
              <span class="px-3 py-2.5 bg-slate-50 border-l border-slate-200 font-mono text-xs text-slate-500 shrink-0">.mdigi.my.id</span>
            </div>
          </div>

          <button type="submit" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
            Lanjut ke Halaman Login
            <i data-lucide="arrow-right" class="w-4 h-4"></i>
          </button>

          <div class="pt-3 border-t border-slate-100 space-y-2">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Subdomain Terdaftar (Klik Cepat)</div>
            <div class="space-y-1.5 max-h-48 overflow-y-auto">
              ${tenants
                .map((t) => {
                  const meta = BUKAS_CONFIG.appMeta[t.app_type] || BUKAS_CONFIG.appMeta.sekolah;
                  return `
                    <button type="button" data-pick-subdomain="${escapeHtml(t.subdomain)}" class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-left transition-colors">
                      <div class="min-w-0">
                        <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(t.name)}</div>
                        <div class="font-mono text-[11px] text-cyan-700 truncate">${escapeHtml(t.subdomain)}.mdigi.my.id</div>
                      </div>
                      <span class="text-[11px] font-semibold text-slate-500 shrink-0">${escapeHtml(meta.short)}</span>
                    </button>
                  `;
                })
                .join('')}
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
        openTenantLogin(slug);
      });
    }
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

  function getAppModule(appType) {
    if (appType === 'sekolah') return global.AppSekolah;
    if (appType === 'percetakan') return global.AppPercetakan;
    if (appType === 'laundry') return global.AppLaundry;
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
      const validTabs = navItems.map((n) => n.id);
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
          <h3 class="font-display font-bold text-base text-slate-900">Reset Data Demo mdigi.my.id?</h3>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-6 space-y-4">
          <p class="text-sm text-slate-600 leading-relaxed">Seluruh perubahan di <span class="font-mono text-xs">localStorage</span> akan dikembalikan ke 5 tenant awal (SDIT Al-Hikmah, Bintang Digital Printing, Toko Sembako Berkah, Bersih Kilat Laundry, PAUD Ceria Expired) beserta 3 mitra affiliate &amp; riwayat komisi awal.</p>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Batal</button>
            <button type="button" id="confirm-reset-demo-btn" class="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700">Ya, Reset Data</button>
          </div>
        </div>
      </div>
    `);
    const confirmBtn = document.getElementById('confirm-reset-demo-btn');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        API.resetDemo();
        SESSION.platformUser = null;
        SESSION.tenantUsers = {};
        STATE.tenantId = 'tenant-sdit-alhikmah';
        STATE.role = 'bendahara';
        STATE.platformRole = 'owner';
        STATE.activeTab = 'dashboard';
        STATE.activeRefCode = '';
        STATE.superAdminSearch = '';
        STATE.affiliateSearch = '';
        STATE.affiliateFilter = 'all';
        STATE.commissionFilter = 'all';
        if (STATE.mode === 'superadmin') {
          STATE.mode = 'platform-login';
        }
        syncUrlForState(true);
        UI.closeModal();
        UI.toast('Data demo berhasil dikembalikan ke kondisi awal.', 'success');
        renderAll();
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
      ? 'bg-slate-900 text-white rounded-xl border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm'
      : 'max-w-7xl mx-auto px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs';

    bar.innerHTML = `
      <div class="${wrapperCls}">
        <div class="flex flex-wrap items-center gap-2">
          <span class="inline-flex items-center gap-1.5 text-slate-300 font-semibold pr-1">
            <i data-lucide="shield" class="w-3.5 h-3.5 text-cyan-400"></i>
            Simulasi Owner:
          </span>
          <div class="inline-flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 overflow-x-auto max-w-full">
            <button type="button" data-sim-mode="admin" class="px-2.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
              STATE.mode === 'superadmin' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }">
              Dashboard Owner
            </button>
            <button type="button" data-sim-mode="landing" class="px-2.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
              STATE.mode === 'landing' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }">
              Landing Page
            </button>
            <button type="button" data-sim-mode="tenant-login" class="px-2.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
              STATE.mode === 'tenant-login' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }">
              Login Subdomain
            </button>
            <button type="button" data-sim-mode="tenant" class="px-2.5 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
              STATE.mode === 'tenant' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }">
              Aplikasi Tenant
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          ${
            activeTenant
              ? `
              <label class="sr-only" for="sim-tenant-select">Pilih Subdomain Tenant</label>
              <select id="sim-tenant-select" class="bg-slate-800 text-white border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-cyan-500 max-w-[230px]">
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
              <div class="inline-flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 overflow-x-auto max-w-full">
                ${(BUKAS_CONFIG.platformRoles || [])
                  .map(
                    (r) => `
                  <button type="button" data-sim-platform-role="${r.id}" class="px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                      STATE.platformRole === r.id ? 'bg-white text-slate-900 font-semibold' : 'text-slate-300 hover:text-white'
                    }">
                    ${escapeHtml(r.label)}
                  </button>`
                  )
                  .join('')}
              </div>
            `
              : STATE.mode === 'tenant' && activeTenant
              ? `
              <div class="inline-flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 overflow-x-auto max-w-full">
                ${roles
                  .map(
                    (r) => `
                  <button type="button" data-sim-role="${r.id}" class="px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                      STATE.role === r.id ? 'bg-white text-slate-900 font-semibold' : 'text-slate-300 hover:text-white'
                    }">
                    ${escapeHtml(r.label)}
                  </button>`
                  )
                  .join('')}
              </div>
            `
              : ''
          }
          <button type="button" id="sim-reset-btn" title="Kembalikan data dummy awal 5 tenant & program affiliate" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span class="hidden md:inline">Reset Demo</span>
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
          openTenantLogin(t ? t.subdomain : '');
          return;
        }
        if (nextMode === 'tenant') {
          const t = API.getTenant(STATE.tenantId) || API.getTenants()[0];
          if (t) {
            openTenantDemo(t.id);
            return;
          }
          STATE.mode = 'tenant-login';
          syncUrlForState(false);
          renderAll();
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

    // Never show simulation navbar above landing page, login pages, or for non-owner users.
    // Inside Super Admin Dashboard it is mounted inside the dashboard body (#owner-sim-toolbar).
    // Show top return bar ONLY when an authenticated Owner is inspecting a tenant/subdomain view.
    if (!isAuthenticatedPlatformOwner() || (STATE.mode !== 'tenant' && STATE.mode !== 'tenant-login')) {
      bar.innerHTML = '';
      bar.classList.add('hidden');
      return;
    }

    renderSimControls(bar, { embedded: false });
  }

  /* ========================================================================
     2. BAGIAN A — LANDING PAGE PENAWARAN bukas.id (TEMA TERANG BERSIH)
     ======================================================================== */
  function openPlanOrderModal(appType, planObj) {
    const platform = API.getPlatformConfig();
    const monthlyPrice = Number(platform.price_monthly) || planObj.monthly || 29000;
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const savedMonths = Math.max(0, 12 - yearlyMonths);
    const appLabel = (BUKAS_CONFIG.appMeta[appType] || {}).label || appType;
    const isAnnual = STATE.pricingAnnual;
    const totalAmount = isAnnual ? monthlyPrice * yearlyMonths : monthlyPrice;
    const periodLabel = isAnnual
      ? `Tahunan (Bayar ${yearlyMonths} bln${savedMonths > 0 ? ', Hemat ' + savedMonths + ' bln' : ''})`
      : 'Bulanan';
    const priceText = formatRp(totalAmount) + (isAnnual ? '/tahun' : '/bulan');
    const initialRef = STATE.activeRefCode || '';
    const initialAff = initialRef ? API.getAffiliateByCode(initialRef) : null;

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Langganan ${escapeHtml(appLabel)}</h3>
            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(planObj.limit)} · ${escapeHtml(priceText)}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <form id="landing-order-form" class="p-6 space-y-4">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
            <div class="flex justify-between"><span class="text-slate-500">Aplikasi</span><span class="font-semibold text-slate-900">${escapeHtml(appLabel)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Akses Fitur</span><span class="font-semibold text-slate-900">${escapeHtml(planObj.limit)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Periode</span><span class="font-semibold text-slate-900">${escapeHtml(periodLabel)}</span></div>
            <div class="flex justify-between border-t border-slate-200 pt-1.5 mt-1.5"><span class="text-slate-600 font-semibold">Biaya Langganan</span><span class="font-mono font-bold text-emerald-700">${escapeHtml(priceText)}</span></div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Sekolah / Percetakan / Toko / Laundry</label>
            <input type="text" name="business_name" required placeholder="Contoh: SDIT Harapan Bangsa / Toko Maju Jaya" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif Anda</label>
            <input type="tel" name="customer_wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral / Affiliate (Opsional)</label>
            <input type="text" id="order-ref-input" name="ref_code" value="${escapeHtml(initialRef)}" placeholder="Contoh: RIZKYPRO" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            <div id="order-ref-hint" class="text-[11px] mt-1 ${initialAff ? 'text-emerald-700 font-medium' : 'text-slate-500'}">
              ${initialAff ? `Mitra terverifikasi: ${escapeHtml(initialAff.name)} (${escapeHtml(initialAff.code)})` : 'Kosongkan jika mendaftar langsung tanpa kode mitra.'}
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Singkat (Opsional)</label>
            <input type="text" name="note" placeholder="Misal: ingin aktif hari ini / tanya migrasi data" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors">
              <i data-lucide="message-circle" class="w-4 h-4"></i>
              Lanjut ke WhatsApp Owner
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

    const form = document.getElementById('landing-order-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const biz = String(fd.get('business_name') || '').trim();
        const wa = String(fd.get('customer_wa') || '').trim();
        const refCode = String(fd.get('ref_code') || '').trim().toUpperCase();
        const note = String(fd.get('note') || '').trim();
        const refAff = refCode ? API.getAffiliateByCode(refCode) : null;

        const msg = [
          'Halo Admin *mdigi.my.id*, saya ingin mendaftar langganan:',
          '',
          `• Nama Usaha/Sekolah: *${biz}*`,
          `• Aplikasi: *${appLabel}* (${planObj.limit})`,
          `• Periode: ${periodLabel}`,
          `• Biaya Langganan: *${priceText}*`,
          `• No. WA PIC: ${wa}`,
          refCode ? `• Kode Affiliate: *${refCode}*${refAff ? ' (' + refAff.name + ')' : ''}` : '',
          note ? `• Catatan: ${note}` : '',
          '',
          'Mohon dibantu aktivasi subdomain mdigi.my.id. Terima kasih!',
        ]
          .filter(Boolean)
          .join('\n');

        UI.closeModal();
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Konfirmasi Langganan ' + (platform.brand_name || 'mdigi.my.id'),
          message: msg,
        });
      });
    }
  }

  function openJoinAffiliateModal() {
    const platform = API.getPlatformConfig();
    const monthlyPrice = Number(platform.price_monthly) || 29000;
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const affSettings = API.getAffiliateSettings();
    const estMonthly = Math.round((monthlyPrice * affSettings.default_commission_pct) / 100);
    const estAnnual = Math.round((monthlyPrice * yearlyMonths * affSettings.default_commission_pct) / 100);

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Gabung Mitra Affiliate mdigi.my.id</h3>
            <p class="text-xs text-slate-500 mt-0.5">Komisi ${affSettings.default_commission_pct}% (${formatRp(estMonthly)}/bln · ${formatRp(estAnnual)}/thn per closing)</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <form id="join-affiliate-form" class="p-6 space-y-4">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600 leading-relaxed">
            Bagikan link referral unik Anda ke sekolah, percetakan, toko, atau laundry. ${
              affSettings.commission_mode === 'recurring'
                ? 'Komisi berjalan berulang setiap kali tenant melakukan perpanjangan langganan.'
                : 'Dapatkan komisi langsung dari setiap closing tenant baru.'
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
          <div class="flex items-center justify-end gap-2 pt-2">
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
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        const wa = String(fd.get('wa') || '').trim();
        const bank = String(fd.get('bank') || '').trim();
        const note = String(fd.get('note') || '').trim();

        const msg = [
          'Halo Admin *mdigi.my.id*, saya ingin mendaftar menjadi *Mitra Affiliate*:',
          '',
          `• Nama: *${name}*`,
          `• No. WA: ${wa}`,
          `• Rekening Pencairan: ${bank}`,
          note ? `• Rencana Promosi: ${note}` : '',
          '',
          'Mohon dibantu pembuatan kode & link referral affiliate saya. Terima kasih!',
        ]
          .filter(Boolean)
          .join('\n');

        UI.closeModal();
        UI.openWaModal({
          phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
          recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
          title: 'Pendaftaran Mitra Affiliate ' + (platform.brand_name || 'mdigi.my.id'),
          message: msg,
        });
      });
    }
  }

  function renderLandingPage(root) {
    const platform = API.getPlatformConfig();
    const enabledAppsMap = platform.enabled_apps || { sekolah: true, percetakan: true, toko: true, laundry: true };
    const enabledKeys = ['sekolah', 'percetakan', 'toko', 'laundry'].filter((k) => enabledAppsMap[k] !== false);
    const visibleKeys = enabledKeys.length > 0 ? enabledKeys : ['sekolah'];
    if (!visibleKeys.includes(STATE.pricingApp)) {
      STATE.pricingApp = visibleKeys[0];
    }
    const monthlyPrice = Number(platform.price_monthly) || 29000;
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const savedMonths = Math.max(0, 12 - yearlyMonths);
    const shortPriceK = monthlyPrice >= 1000 && monthlyPrice % 1000 === 0 ? `Rp ${monthlyPrice / 1000}rb` : formatRp(monthlyPrice);
    const demoEnabled = platform.demo_public_enabled !== false;
    const faqsList = Array.isArray(platform.faqs) && platform.faqs.length > 0 ? platform.faqs : BUKAS_CONFIG.faqs;

    const activePlan = BUKAS_CONFIG.pricing[STATE.pricingApp] || BUKAS_CONFIG.pricing.sekolah;
    const activeAppMeta = BUKAS_CONFIG.appMeta[STATE.pricingApp] || BUKAS_CONFIG.appMeta.sekolah;
    const activeRefAff = STATE.activeRefCode ? API.getAffiliateByCode(STATE.activeRefCode) : null;

    const isAnnual = STATE.pricingAnnual;
    const annualTotal = monthlyPrice * yearlyMonths;
    const monthlyEq = Math.round(annualTotal / 12);
    const displayPrice = isAnnual ? formatRp(monthlyEq) : formatRp(monthlyPrice);
    const subNote = isAnnual
      ? `Bayar ${formatRp(annualTotal)}/tahun${savedMonths > 0 ? ' · Hemat ' + formatRp(monthlyPrice * savedMonths) : ''}`
      : 'Tanpa kontrak · Bisa berhenti kapan saja';

    const appCards = [
      {
        key: 'sekolah',
        kicker: 'Pendidikan',
        kickerColor: 'text-cyan-700',
        title: 'mdigi Sekolah',
        hook: 'SPP, Tabungan Siswa, Gaji Guru & BKU beres otomatis.',
        demoId: 'tenant-sdit-alhikmah',
      },
      {
        key: 'percetakan',
        kicker: 'Digital Printing',
        kickerColor: 'text-emerald-700',
        title: 'mdigi Percetakan',
        hook: 'Hitung m², tracking produksi, DP & tagih sisa ke WA.',
        demoId: 'tenant-bintang-printing',
      },
      {
        key: 'toko',
        kicker: 'Retail & UMKM',
        kickerColor: 'text-slate-700',
        title: 'mdigi Toko Umum',
        hook: 'Kasir cepat, potong stok otomatis & cek laba harian.',
        demoId: 'tenant-toko-berkah',
      },
      {
        key: 'laundry',
        kicker: 'Laundry & Express',
        kickerColor: 'text-sky-700',
        title: 'mdigi Laundry',
        hook: 'Timbang kiloan, pantau cucian & kabari WA saat siap.',
        demoId: 'tenant-bersih-kilat',
      },
    ].filter((card) => visibleKeys.includes(card.key));

    root.innerHTML = `
      <div class="bg-white text-slate-900 flex-1 flex flex-col">
        <!-- NAVBAR 3-ZONA RINGKAS -->
        <div class="sticky top-0 z-40 w-full bg-white/95 backdrop-blur border-b border-slate-200">
          <header class="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between gap-4 py-2.5 sm:py-3">
              <a href="#top-hero" class="flex items-center shrink-0">
                ${UI.renderBrandLogo({ dark: false, size: 'md' })}
              </a>

              <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
                <a href="#pilihan-aplikasi" class="hover:text-slate-900 transition-colors whitespace-nowrap">Pilih Aplikasi</a>
                <a href="#harga" class="hover:text-slate-900 transition-colors whitespace-nowrap">Harga</a>
                <a href="#faq" class="hover:text-slate-900 transition-colors whitespace-nowrap">FAQ</a>
              </nav>

              <div class="hidden md:flex items-center gap-2 shrink-0">
                ${
                  demoEnabled
                    ? `<button type="button" id="nav-demo-btn" class="px-3.5 py-2 rounded-lg text-slate-700 text-sm font-semibold hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0">Coba Demo</button>`
                    : ''
                }
                <a href="#harga" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                  Berlangganan
                </a>
              </div>

              <button type="button" id="landing-mobile-toggle" class="md:hidden p-2 -mr-2 rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Buka menu">
                <i data-lucide="menu" class="w-5 h-5"></i>
              </button>
            </div>
          </header>

          <!-- Mobile Nav Panel -->
          <div id="landing-mobile-panel" class="${STATE.landingMobileMenuOpen ? '' : 'hidden'} md:hidden border-t border-slate-200 bg-white">
            <div class="w-full max-w-7xl mx-auto px-4 sm:px-6 py-3.5 space-y-3">
              <div class="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                <a href="#pilihan-aplikasi" data-mobile-nav-link class="py-1.5 hover:text-slate-900">Pilih Aplikasi</a>
                <a href="#harga" data-mobile-nav-link class="py-1.5 hover:text-slate-900">Harga</a>
                <a href="#faq" data-mobile-nav-link class="py-1.5 hover:text-slate-900">FAQ</a>
              </div>
              <div class="flex items-center gap-2 pt-2 border-t border-slate-100">
                ${
                  demoEnabled
                    ? `<button type="button" id="nav-demo-btn-mobile" class="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 text-slate-900 text-sm font-bold">Coba Demo</button>`
                    : ''
                }
                <a href="#harga" data-mobile-nav-link class="flex-1 text-center px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-bold">Berlangganan</a>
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
                <span class="truncate">Mitra resmi <strong>${escapeHtml(activeRefAff.name)}</strong> · Kode <span class="font-mono font-bold">${escapeHtml(activeRefAff.code)}</span> otomatis terpasang saat order.</span>
              </div>
              <button type="button" id="clear-ref-banner-btn" class="text-emerald-700 hover:text-emerald-950 font-semibold whitespace-nowrap shrink-0">Hapus</button>
            </div>
          </div>
        `
            : ''
        }

        <!-- HERO: HARD-SELL RINGKAS & LANGSUNG AKSI -->
        <section id="top-hero" class="bg-slate-50/70 border-b border-slate-200">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-16 lg:pb-16">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div class="lg:col-span-7 space-y-5">
                <div class="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                  Hanya ${formatRp(monthlyPrice)}/Bln per Aplikasi · QRIS 0% Potongan · Aktif Hari Ini
                </div>

                <h1 class="font-display font-extrabold text-3xl sm:text-4xl lg:text-[46px] text-slate-900 leading-[1.12] tracking-tight text-balance">
                  Stop Catat Manual &amp; Bocor Kas.
                  <span class="text-emerald-600">Pakai Sistem Jadi — ${shortPriceK}/Bln per Aplikasi.</span>
                </h1>

                <p class="text-base sm:text-lg text-slate-600 leading-snug max-w-xl">
                  Pilih untuk Sekolah, Percetakan, Toko, atau Laundry. Coba demo langsung tanpa login — cocok, langsung berlangganan &amp; pakai hari ini.
                </p>

                <div class="flex flex-wrap items-center gap-3 pt-1">
                  ${
                    demoEnabled
                      ? `
                    <button type="button" id="hero-demo-cta" class="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 text-white text-sm sm:text-base font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0">
                      <i data-lucide="play" class="w-4 h-4"></i>
                      Coba Demo Tanpa Login
                    </button>`
                      : ''
                  }
                  <a href="#harga" class="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl ${
                    demoEnabled ? 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-100' : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                  } text-sm sm:text-base font-bold transition-colors whitespace-nowrap shrink-0">
                    Berlangganan · ${shortPriceK}/bln
                    <i data-lucide="arrow-right" class="w-4 h-4"></i>
                  </a>
                </div>

                <!-- 3-STEP FUNNEL RINGKAS -->
                <div class="grid grid-cols-3 gap-3 pt-5 border-t border-slate-200">
                  <div>
                    <div class="font-mono text-xs font-extrabold text-emerald-700">01 · COBA</div>
                    <div class="text-xs sm:text-sm font-bold text-slate-900 mt-0.5">Uji Tanpa Login</div>
                  </div>
                  <div>
                    <div class="font-mono text-xs font-extrabold text-emerald-700">02 · BERLANGGANAN</div>
                    <div class="text-xs sm:text-sm font-bold text-slate-900 mt-0.5">${shortPriceK}/Bln per App</div>
                  </div>
                  <div>
                    <div class="font-mono text-xs font-extrabold text-emerald-700">03 · PAKAI</div>
                    <div class="text-xs sm:text-sm font-bold text-slate-900 mt-0.5">100% Dana ke Anda</div>
                  </div>
                </div>
              </div>

              <div class="lg:col-span-5">
                <div class="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
                  <div class="aspect-[16/10] bg-slate-100 overflow-hidden">
                    <img
                      src="${BUKAS_CONFIG.images.hero}"
                      alt="Kasir dan pembukuan digital mdigi.my.id dengan struk thermal dan QRIS"
                      referrerpolicy="no-referrer"
                      onerror="this.style.display='none'"
                      class="w-full h-full object-cover"
                    />
                  </div>
                  <div class="px-5 py-3.5 bg-white border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                    <span class="font-bold text-slate-900">QRIS 0% Potongan · Thermal 58mm · Tagih WA</span>
                    <span class="font-mono font-bold text-emerald-700 shrink-0 tabular-nums">${shortPriceK}/bln · per app</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- LANGKAH 1: PILIH USAHA -> COBA DEMO -> BERLANGGANAN -->
        <section id="pilihan-aplikasi" class="py-12 lg:py-16 bg-white border-b border-slate-200">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <div class="text-xs font-extrabold uppercase tracking-wider text-cyan-700 mb-1.5">Langkah 1 · Coba Sendiri Sekarang</div>
                <h2 class="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight">
                  Pilih Usaha Anda. Klik Demo, Cocok Langsung Berlangganan.
                </h2>
              </div>
              <div class="text-xs sm:text-sm font-semibold text-slate-500">
                Tarif flat <span class="font-mono font-bold text-slate-900">${formatRp(monthlyPrice)}/bln per aplikasi</span> · Semua fitur terbuka
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 ${appCards.length >= 4 ? 'xl:grid-cols-4' : appCards.length === 3 ? 'xl:grid-cols-3' : ''} gap-5">
              ${appCards
                .map((card) => {
                  const customTagline = (platform.app_taglines || {})[card.key];
                  const oneLiner = customTagline || card.hook;
                  return `
                    <article class="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col hover:border-slate-300 hover:shadow-lg hover:shadow-slate-900/5 transition-all">
                      <div class="aspect-[4/3] bg-slate-100 overflow-hidden">
                        <img
                          src="${BUKAS_CONFIG.images[card.key]}"
                          alt="${escapeHtml(card.title)}"
                          referrerpolicy="no-referrer"
                          onerror="this.style.display='none'"
                          class="w-full h-full object-cover"
                        />
                      </div>
                      <div class="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div>
                          <div class="flex items-center justify-between gap-2 mb-1">
                            <span class="text-[11px] font-bold uppercase tracking-wider ${card.kickerColor}">${escapeHtml(card.kicker)}</span>
                            <span class="font-mono text-xs font-bold text-slate-900 tabular-nums">${shortPriceK}/bln</span>
                          </div>
                          <h3 class="font-display font-bold text-lg text-slate-900">${escapeHtml(card.title)}</h3>
                          <p class="text-sm text-slate-600 mt-1.5 leading-snug">${escapeHtml(oneLiner)}</p>
                        </div>

                        <div class="${demoEnabled ? 'grid grid-cols-2 gap-2' : ''}">
                          ${
                            demoEnabled
                              ? `
                            <button type="button" data-demo-tenant="${card.demoId}" class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold hover:bg-slate-800 transition-colors whitespace-nowrap">
                              <i data-lucide="play" class="w-3.5 h-3.5 shrink-0"></i>
                              Coba Demo
                            </button>
                            <button type="button" data-buy-app="${card.key}" class="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
                              Berlangganan
                              <i data-lucide="arrow-right" class="w-3.5 h-3.5 shrink-0"></i>
                            </button>`
                              : `
                            <button type="button" data-buy-app="${card.key}" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                              Berlangganan · ${shortPriceK}/bln
                              <i data-lucide="arrow-right" class="w-4 h-4"></i>
                            </button>`
                          }
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>
          </div>
        </section>

        <!-- STRIP KEUNGGULAN RINGKAS (4 POIN CEPAT DIBACA) -->
        <section id="fitur" class="py-10 bg-slate-50 border-b border-slate-200">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div class="flex items-start gap-3">
              <i data-lucide="qr-code" class="w-5 h-5 text-emerald-600 shrink-0 mt-0.5"></i>
              <div>
                <div class="font-display font-bold text-sm text-slate-900">QRIS 0% Potongan</div>
                <div class="text-xs text-slate-600 mt-0.5">Uang langsung masuk rekening Anda.</div>
              </div>
            </div>
            <div class="flex items-start gap-3">
              <i data-lucide="printer" class="w-5 h-5 text-cyan-700 shrink-0 mt-0.5"></i>
              <div>
                <div class="font-display font-bold text-sm text-slate-900">Thermal 58mm &amp; PDF</div>
                <div class="text-xs text-slate-600 mt-0.5">Struk kasir, nota A5, laporan A4.</div>
              </div>
            </div>
            <div class="flex items-start gap-3">
              <i data-lucide="message-circle" class="w-5 h-5 text-emerald-600 shrink-0 mt-0.5"></i>
              <div>
                <div class="font-display font-bold text-sm text-slate-900">Tagih WA 1-Klik</div>
                <div class="text-xs text-slate-600 mt-0.5">Kirim struk &amp; tagihan ke HP pelanggan.</div>
              </div>
            </div>
            <div class="flex items-start gap-3">
              <i data-lucide="zap" class="w-5 h-5 text-slate-800 shrink-0 mt-0.5"></i>
              <div>
                <div class="font-display font-bold text-sm text-slate-900">Ringan di HP &amp; Laptop</div>
                <div class="text-xs text-slate-600 mt-0.5">Tanpa instal, aktif hari ini juga.</div>
              </div>
            </div>
          </div>
        </section>

        <!-- LANGKAH 2: PENAWARAN 1 HARGA FLAT (CLOSING BOX) -->
        <section id="harga" class="py-12 lg:py-16 bg-white border-b border-slate-200">
          <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="text-center space-y-2">
              <div class="text-xs font-extrabold uppercase tracking-wider text-emerald-700">Langkah 2 · Aktifkan Sekarang</div>
              <h2 class="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight">
                1 Aplikasi, 1 Harga Flat. Semua Fitur Terbuka.
              </h2>
            </div>

            <!-- Pilih Aplikasi + Toggle Bulanan / Tahunan -->
            <div class="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              <div class="inline-flex flex-wrap items-center justify-center p-1 bg-slate-100 rounded-xl border border-slate-200">
                ${visibleKeys
                  .map((key) => {
                    const label =
                      key === 'sekolah'
                        ? 'Sekolah'
                        : key === 'percetakan'
                        ? 'Percetakan'
                        : key === 'laundry'
                        ? 'Laundry'
                        : 'Toko';
                    const active = STATE.pricingApp === key;
                    return `
                      <button type="button" data-pricing-app="${key}" class="px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                        active ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }">
                        ${label}
                      </button>
                    `;
                  })
                  .join('')}
              </div>

              <div class="inline-flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-1.5">
                <button type="button" data-billing-cycle="monthly" class="text-xs sm:text-sm font-semibold transition-colors ${
                  !isAnnual ? 'text-slate-900' : 'text-slate-400 hover:text-slate-700'
                }">Bulanan</button>
                <button type="button" id="pricing-cycle-switch" role="switch" aria-checked="${isAnnual ? 'true' : 'false'}" class="relative inline-flex h-5 w-10 items-center rounded-full transition-colors ${
                  isAnnual ? 'bg-emerald-600' : 'bg-slate-300'
                }">
                  <span class="inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    isAnnual ? 'translate-x-5' : 'translate-x-1'
                  }"></span>
                </button>
                <button type="button" data-billing-cycle="annual" class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors ${
                  isAnnual ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
                }">
                  Tahunan
                  ${
                    savedMonths > 0
                      ? `<span class="text-[11px] font-bold text-emerald-700 whitespace-nowrap">(Hemat ${savedMonths} Bln)</span>`
                      : ''
                  }
                </button>
              </div>
            </div>

            <!-- Kartu Closing Tunggal Fokus Konversi -->
            <div class="mt-7 max-w-xl mx-auto rounded-2xl border-2 border-emerald-600 bg-white p-6 sm:p-8 shadow-xl shadow-emerald-900/5">
              <div class="flex flex-wrap items-baseline justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <div class="text-xs font-bold uppercase tracking-wider text-emerald-700">1 Aplikasi · ${escapeHtml(activeAppMeta.label)}</div>
                  <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(activePlan.limit)}</div>
                </div>
                <div class="text-right">
                  <div class="flex items-baseline gap-1 justify-end">
                    <span class="font-mono text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums">${displayPrice}</span>
                    <span class="text-sm text-slate-500 font-medium">/bln</span>
                  </div>
                  <div class="text-xs text-slate-500 mt-0.5">${subNote}</div>
                </div>
              </div>

              <ul class="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 text-xs sm:text-sm text-slate-700">
                ${activePlan.features
                  .slice(0, 6)
                  .map(
                    (f) => `
                  <li class="flex items-start gap-2">
                    <i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                    <span>${escapeHtml(f)}</span>
                  </li>`
                  )
                  .join('')}
              </ul>

              <div class="mt-6 space-y-3">
                <button type="button" id="pricing-subscribe-btn" class="w-full inline-flex items-center justify-center gap-2 px-5 py-4 rounded-xl bg-emerald-600 text-white text-sm sm:text-base font-extrabold hover:bg-emerald-700 transition-colors shadow-sm">
                  Berlangganan ${escapeHtml(activeAppMeta.label)} — ${isAnnual ? formatRp(annualTotal) + '/thn' : formatRp(monthlyPrice) + '/bln'}
                  <i data-lucide="arrow-right" class="w-4 h-4"></i>
                </button>

                <div class="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-500 pt-1">
                  ${
                    demoEnabled
                      ? `<button type="button" data-demo-tenant="${activeAppMeta.demoTenantId}" class="font-bold text-slate-800 hover:text-emerald-700 underline underline-offset-2">Coba Demo ${escapeHtml(activeAppMeta.label)} dulu</button>`
                      : ''
                  }
                  <button type="button" id="hero-wa-cta" class="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800">
                    <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                    Tanya Admin via WA
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- FAQ RINGKAS -->
        <section id="faq" class="py-12 bg-slate-50 border-b border-slate-200">
          <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900 tracking-tight text-center mb-6">
              Pertanyaan Singkat Sebelum Berlangganan
            </h2>

            <div class="space-y-2.5">
              ${faqsList
                .map((item, idx) => {
                  const isOpen = STATE.openFaqIndex === idx;
                  return `
                    <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
                      <button type="button" data-faq-toggle="${idx}" class="w-full px-5 py-3.5 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                        <span class="font-display font-bold text-sm text-slate-900">${escapeHtml(item.q)}</span>
                        <i data-lucide="${isOpen ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 text-slate-500 shrink-0"></i>
                      </button>
                      ${
                        isOpen
                          ? `<div class="px-5 pb-4 pt-1 text-sm text-slate-600 leading-relaxed border-t border-slate-100">${escapeHtml(item.a)}</div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </section>

        <!-- CLOSING CTA BAR -->
        <section class="bg-slate-900 text-white border-b border-slate-800">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <h2 class="font-display font-extrabold text-xl sm:text-2xl text-white tracking-tight">
                Siap rapikan kas &amp; operasional hari ini?
              </h2>
              <p class="text-sm text-slate-400 mt-1">
                Coba demo 2 menit tanpa login, atau aktifkan 1 aplikasi pilihan Anda hanya ${formatRp(monthlyPrice)}/bulan.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-3 shrink-0">
              ${
                demoEnabled
                  ? `<button type="button" id="closing-demo-btn" class="px-5 py-3 rounded-xl border border-slate-700 text-white text-sm font-bold hover:bg-slate-800 transition-colors whitespace-nowrap">Coba Demo</button>`
                  : ''
              }
              <button type="button" id="closing-buy-btn" class="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white text-sm font-extrabold hover:bg-emerald-500 transition-colors whitespace-nowrap">
                Berlangganan · ${shortPriceK}/bln
                <i data-lucide="arrow-right" class="w-4 h-4"></i>
              </button>
            </div>
          </div>
        </section>

        <!-- FOOTER -->
        <footer class="bg-slate-950 text-slate-400">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div>${UI.renderBrandLogo({ dark: true, size: 'md' })}</div>
            <div class="flex flex-wrap items-center gap-4 text-xs">
              <button type="button" data-demo-tenant="tenant-sdit-alhikmah" class="hover:text-white transition-colors">Demo Sekolah</button>
              <button type="button" data-demo-tenant="tenant-bintang-printing" class="hover:text-white transition-colors">Demo Percetakan</button>
              <button type="button" data-demo-tenant="tenant-toko-berkah" class="hover:text-white transition-colors">Demo Toko</button>
              <button type="button" data-demo-tenant="tenant-bersih-kilat" class="hover:text-white transition-colors">Demo Laundry</button>
              <button type="button" id="footer-affiliate-btn" class="text-emerald-400 hover:text-emerald-300 font-semibold transition-colors">Program Affiliate</button>
            </div>
          </div>
        </footer>

        <!-- FLOATING WA BUTTON -->
        <button type="button" id="floating-wa-btn" class="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-emerald-600 text-white text-sm font-bold shadow-lg shadow-emerald-900/25 hover:bg-emerald-700 transition-all no-print">
          <i data-lucide="message-circle" class="w-5 h-5"></i>
          <span class="hidden sm:inline">Berlangganan via WA</span>
        </button>
      </div>
    `;

    // Bindings: Mobile navbar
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

    const scrollToCatalog = () => {
      STATE.landingMobileMenuOpen = false;
      const panel = document.getElementById('landing-mobile-panel');
      if (panel) panel.classList.add('hidden');
      const el = document.getElementById('pilihan-aplikasi');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    };

    const navDemo = document.getElementById('nav-demo-btn');
    if (navDemo) navDemo.addEventListener('click', scrollToCatalog);
    const navDemoMobile = document.getElementById('nav-demo-btn-mobile');
    if (navDemoMobile) navDemoMobile.addEventListener('click', scrollToCatalog);
    const heroDemo = document.getElementById('hero-demo-cta');
    if (heroDemo) heroDemo.addEventListener('click', scrollToCatalog);
    const closingDemo = document.getElementById('closing-demo-btn');
    if (closingDemo) closingDemo.addEventListener('click', scrollToCatalog);

    const openConsultWa = () => {
      UI.openWaModal({
        phone: platform.owner_wa || BUKAS_CONFIG.ownerWa,
        recipientName: platform.owner_name || BUKAS_CONFIG.ownerName,
        title: 'Berlangganan / Tanya ' + (platform.brand_name || 'mdigi.my.id') + ' via WhatsApp',
        message:
          `Halo *${platform.owner_name || 'Admin mdigi.my.id'}*, saya ingin langsung berlangganan aplikasi ${activeAppMeta.label} (${formatRp(monthlyPrice)}/bln). Mohon info aktivasi cepatnya!`,
      });
    };

    const heroWa = document.getElementById('hero-wa-cta');
    if (heroWa) heroWa.addEventListener('click', openConsultWa);
    const floatWa = document.getElementById('floating-wa-btn');
    if (floatWa) floatWa.addEventListener('click', openConsultWa);

    // Demo tenant direct jumps
    root.querySelectorAll('[data-demo-tenant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.getAttribute('data-demo-tenant');
        openTenantDemo(tid);
      });
    });

    // Direct buy button on each app card -> immediately opens order modal for that app
    root.querySelectorAll('[data-buy-app]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const appKey = btn.getAttribute('data-buy-app');
        const plan = BUKAS_CONFIG.pricing[appKey] || activePlan;
        STATE.pricingApp = appKey;
        openPlanOrderModal(appKey, plan);
      });
    });

    const clearRefBtn = document.getElementById('clear-ref-banner-btn');
    if (clearRefBtn) {
      clearRefBtn.addEventListener('click', () => {
        STATE.activeRefCode = '';
        renderLandingPage(root);
        refreshIcons();
      });
    }

    const footerCustLogin = document.getElementById('footer-customer-login-btn');
    if (footerCustLogin) {
      footerCustLogin.addEventListener('click', openSubdomainFinderModal);
    }

    const footerAff = document.getElementById('footer-affiliate-btn');
    if (footerAff) {
      footerAff.addEventListener('click', openJoinAffiliateModal);
    }

    const footerSA = document.getElementById('footer-superadmin-btn');
    if (footerSA) {
      footerSA.addEventListener('click', () => {
        openPlatformAdmin();
      });
    }

    // Pricing app tabs
    root.querySelectorAll('[data-pricing-app]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.pricingApp = btn.getAttribute('data-pricing-app');
        renderLandingPage(root);
        refreshIcons();
      });
    });

    // Billing cycle switch
    const cycleSwitch = document.getElementById('pricing-cycle-switch');
    if (cycleSwitch) {
      cycleSwitch.addEventListener('click', () => {
        STATE.pricingAnnual = !STATE.pricingAnnual;
        renderLandingPage(root);
        refreshIcons();
      });
    }
    root.querySelectorAll('[data-billing-cycle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.pricingAnnual = btn.getAttribute('data-billing-cycle') === 'annual';
        renderLandingPage(root);
        refreshIcons();
      });
    });

    // Subscribe single flat plan -> Order Modal
    const subBtn = document.getElementById('pricing-subscribe-btn');
    if (subBtn) {
      subBtn.addEventListener('click', () => {
        openPlanOrderModal(STATE.pricingApp, activePlan);
      });
    }

    const closingBuy = document.getElementById('closing-buy-btn');
    if (closingBuy) {
      closingBuy.addEventListener('click', () => {
        openPlanOrderModal(STATE.pricingApp, activePlan);
      });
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
  function openCreateTenantModal() {
    const platform = API.getPlatformConfig();
    const monthlyPrice = Number(platform.price_monthly) || 29000;
    const yearlyTotal = monthlyPrice * (Number(platform.yearly_months) || 10);
    const activeAffiliates = API.getAffiliates().filter((a) => a.status === 'active');

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Tenant Baru</h3>
            <p class="text-xs text-slate-500 mt-0.5">Buat akun sekolah, percetakan, toko, atau laundry baru (${formatRp(monthlyPrice)}/bln all-in).</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sa-create-tenant-form" class="p-6 space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Sekolah / Usaha</label>
              <input type="text" name="name" required placeholder="Contoh: SMK Nusantara / Laundry Cemerlang" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Aplikasi</label>
              <select name="app_type" id="sa-new-app-type" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="sekolah">mdigi Sekolah (${formatRp(monthlyPrice)}/bln)</option>
                <option value="percetakan">mdigi Percetakan (${formatRp(monthlyPrice)}/bln)</option>
                <option value="toko">mdigi Toko Umum (${formatRp(monthlyPrice)}/bln)</option>
                <option value="laundry">mdigi Laundry (${formatRp(monthlyPrice)}/bln)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Masa Aktif Awal</label>
              <select name="duration_days" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="30" selected>30 Hari (${formatRp(monthlyPrice)})</option>
                <option value="365">365 Hari / 1 Tahun (${formatRp(yearlyTotal)})</option>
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
                  .map(
                    (a) =>
                      `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)} · Kode ${escapeHtml(a.code)} (Komisi ${a.commission_pct}%)</option>`
                  )
                  .join('')}
              </select>
              <p class="text-[11px] text-slate-500 mt-1">Jika dipilih, komisi closing langsung masuk ke saldo pending mitra affiliate tersebut.</p>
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

    const form = document.getElementById('sa-create-tenant-form');
    if (form) {
      form.addEventListener('submit', (e) => {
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
    const d = existingAff || {
      name: '',
      code: '',
      wa: '',
      bank: '',
      commission_pct: settings.default_commission_pct || 20,
      status: 'active',
      note: '',
    };

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit Mitra Affiliate' : 'Tambah Mitra Affiliate Baru'}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Buat kode referral unik &amp; atur persentase komisi penjualan aplikasi.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sa-affiliate-form" class="p-6 space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Mitra / Sales / Reseller</label>
              <input type="text" name="name" required value="${escapeHtml(d.name)}" placeholder="Contoh: Arif Rahman" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral Unik</label>
              <input type="text" name="code" value="${escapeHtml(d.code)}" placeholder="Otomatis jika kosong (cth: ARIF20)" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Komisi Penjualan (%)</label>
              <input type="number" name="commission_pct" min="1" max="80" required value="${Number(d.commission_pct) || 20}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Mitra</label>
              <input type="tel" name="wa" required value="${escapeHtml(d.wa)}" placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div>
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

    const form = document.getElementById('sa-affiliate-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payload = {
          name: String(fd.get('name') || ''),
          code: String(fd.get('code') || ''),
          commission_pct: Number(fd.get('commission_pct') || 20),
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
    const link = buildReferralUrl(aff.code);
    const scripts = {
      semua: [
        `Halo Bapak/Ibu, kelola kasir & pembukuan *Sekolah, Percetakan, Toko, atau Laundry* makin rapi pakai aplikasi web ringan *mdigi.my.id*!`,
        '',
        `• Hanya *Rp 29.000/bulan per aplikasi* (semua fitur terbuka, tanpa batasan)`,
        `• *QRIS Dinamis 0% potongan* (uang 100% langsung masuk rekening Anda)`,
        `• Cetak struk Thermal 58mm/A5 & tagih 1-klik ke WhatsApp`,
        `• Bisa langsung *Coba Demo Tanpa Login* dulu`,
        '',
        `Cek & coba demo gratis di sini:`,
        link,
        `(Gunakan kode mitra: *${aff.code}*)`,
      ].join('\n'),
      sekolah: [
        `Assalamu'alaikum Bapak/Ibu Bendahara & Kepala Sekolah,`,
        `Kenalkan *mdigi Sekolah* — aplikasi web ringan untuk SPP, Tabungan Siswa, Penggajian Guru, Portal Wali Murid cek NIS, dan BKU Read-Only.`,
        `• Biaya flat hanya *Rp 29.000/bulan* (siswa unlimited)`,
        `• Pembayaran SPP via QRIS Dinamis *0% potongan* langsung ke rekening sekolah`,
        '',
        `Coba demo langsung tanpa login di:`,
        link,
        `(Kode referensi: *${aff.code}*)`,
      ].join('\n'),
      percetakan: [
        `Halo Bos Percetakan & Digital Printing!`,
        `Biar hitung luas banner (P × L), stiker, brosur, DP & antrean produksi nggak berantakan lagi, cobain *mdigi Percetakan*:`,
        `• Kalkulator PxL & lembaran + biaya finishing otomatis`,
        `• Tracking Desain → Cetak → Siap Ambil + WA otomatis ke pelanggan`,
        `• Flat *Rp 29.000/bulan*, unlimited nota & QRIS 0% potongan`,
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
        `• Hanya *Rp 29.000/bulan* unlimited produk`,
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
        `• Hanya *Rp 29.000/bulan* unlimited nota`,
        '',
        `Coba demo langsung di:`,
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
              { id: 'sekolah', label: 'Sekolah' },
              { id: 'percetakan', label: 'Percetakan' },
              { id: 'toko', label: 'Toko' },
              { id: 'laundry', label: 'Laundry' },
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
        UI.openWaModal({
          phone: aff.wa,
          recipientName: aff.name + ' (Mitra Affiliate)',
          title: 'Kirim Bahan Promosi ke Mitra Affiliate',
          message: `Halo Kak *${aff.name}*, berikut materi promosi & link referral resmi Anda (*${aff.code}*, komisi *${aff.commission_pct}%*). Tinggal forward ke grup WA / calon pelanggan:\n\n---\n${body}`,
        });
      });
    }
  }

  function renderSuperAdmin(root) {
    const platform = API.getPlatformConfig();
    const tenants = API.getTenants();
    const enriched = tenants.map((t) => ({ tenant: t, status: getTenantStatus(t) }));
    const affiliates = API.getAffiliates();
    const commissions = API.getCommissions();
    const affSettings = API.getAffiliateSettings();
    const storageStats = API.getStorageStats();

    const monthlyPrice = Number(platform.price_monthly) || 29000;
    const yearlyMonths = Number(platform.yearly_months) || 10;
    const yearlyTotal = monthlyPrice * yearlyMonths;
    const warningDays = Number(platform.warning_days) || 5;
    const enabledApps = platform.enabled_apps || { sekolah: true, percetakan: true, toko: true, laundry: true };
    const appTaglines = platform.app_taglines || {};
    const enabledAppCount = ['sekolah', 'percetakan', 'toko', 'laundry'].filter((k) => enabledApps[k] !== false).length;
    const faqsList = Array.isArray(platform.faqs) ? platform.faqs : [];

    const activeItems = enriched.filter((x) => !x.status.locked);
    const totalMrr = activeItems.reduce((sum, x) => sum + Number(x.tenant.price_monthly || 0), 0);
    const activeSekolah = activeItems.filter((x) => x.tenant.app_type === 'sekolah').length;
    const activePercetakan = activeItems.filter((x) => x.tenant.app_type === 'percetakan').length;
    const activeToko = activeItems.filter((x) => x.tenant.app_type === 'toko').length;
    const activeLaundry = activeItems.filter((x) => x.tenant.app_type === 'laundry').length;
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
    const filteredTenants = enriched.filter((x) => {
      if (STATE.superAdminFilter !== 'all' && x.tenant.app_type !== STATE.superAdminFilter) return false;
      if (tenantSearchQ) {
        const hay = `${x.tenant.name} ${x.tenant.subdomain} ${x.tenant.referred_code || ''}`.toLowerCase();
        if (!hay.includes(tenantSearchQ)) return false;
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

    const filteredCommissions =
      STATE.commissionFilter === 'all'
        ? commissions
        : commissions.filter((c) => c.status === STATE.commissionFilter);

    const rawNavGroups = [
      {
        label: 'Operasional',
        items: [
          { id: 'overview', label: 'Ringkasan Platform', icon: 'layout-dashboard', count: '' },
          { id: 'tenants', label: 'Manajemen Tenant', icon: 'building-2', count: String(tenants.length) },
          {
            id: 'affiliate',
            label: 'Program Affiliate',
            icon: 'share-2',
            count: pendingCommList.length > 0 ? pendingCommList.length + ' pending' : String(affiliates.length),
          },
        ],
      },
      {
        label: 'Pengaturan Aplikasi',
        items: [
          { id: 'catalog', label: 'Harga & Katalog App', icon: 'tags', count: `${enabledAppCount}/4` },
          { id: 'platform', label: 'Pembayaran & Identitas', icon: 'sliders-horizontal', count: '' },
          { id: 'roles', label: 'User Role & Hak Akses', icon: 'shield-check', count: '5' },
          { id: 'system', label: 'Data, FAQ & Sistem', icon: 'database', count: '' },
        ],
      },
    ];

    const activePlatformRole = STATE.platformRole || 'owner';
    const activePlatformRoleObj =
      (BUKAS_CONFIG.platformRoles || []).find((r) => r.id === activePlatformRole) || { id: 'owner', label: 'Owner / Super Admin' };

    const navGroups = rawNavGroups
      .map((grp) => ({
        label: grp.label,
        items: grp.items.filter((item) => API.hasPermission('platform', activePlatformRole, item.id)),
      }))
      .filter((grp) => grp.items.length > 0);

    const allowedTabs = navGroups.flatMap((g) => g.items.map((i) => i.id));
    if (allowedTabs.length === 0) {
      allowedTabs.push('overview');
    }
    const tab = allowedTabs.includes(STATE.superAdminTab) ? STATE.superAdminTab : allowedTabs[0];
    STATE.superAdminTab = tab;

    const pageHeaderMeta = {
      overview: {
        title: 'Ringkasan Eksekutif Platform',
        desc: 'Pantau performa MRR, distribusi aplikasi vertikal, status konfigurasi, dan tenant yang memerlukan tindak lanjut.',
      },
      tenants: {
        title: 'Manajemen Langganan Multi-Tenant',
        desc: 'Kelola akun sekolah, percetakan, toko, dan laundry — perpanjang masa aktif 1-klik, follow-up WA, atau kunci paywall.',
      },
      affiliate: {
        title: 'Program Affiliate & Komisi Mitra',
        desc: 'Kelola mitra sales, kode referral, skrip promosi WA, aturan komisi global, dan pencairan saldo mitra.',
      },
      catalog: {
        title: 'Harga Langganan & Katalog Aplikasi',
        desc: 'Atur harga tunggal bulanan/tahunan, masa tenggang peringatan, mode demo publik, dan aktivasi 4 modul vertikal.',
      },
      platform: {
        title: 'Pembayaran Owner, QRIS & Identitas',
        desc: 'Konfigurasi kontak WhatsApp Owner, rekening bank, QRIS statis perpanjangan, serta pengumuman global lintas halaman.',
      },
      roles: {
        title: 'Pengaturan Centang User Role & Hak Akses',
        desc: 'Centang menu dan izin akses untuk peran Platform (Super Admin) serta 4 aplikasi vertikal (Sekolah, Percetakan, Toko, Laundry).',
      },
      system: {
        title: 'Data, Backup JSON, FAQ & Sistem',
        desc: 'Ekspor atau pulihkan cadangan database JSON, kelola daftar FAQ Landing Page, atau reset data demo ke setelan pabrik.',
      },
    }[tab];

    const renderSidebarNav = () =>
      navGroups
        .map(
          (grp) => `
        <div class="pt-3 first:pt-1">
          <div class="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">${escapeHtml(grp.label)}</div>
          <div class="space-y-1">
            ${grp.items
              .map((item) => {
                const isAct = tab === item.id;
                return `
                  <button type="button" data-sa-tab="${item.id}" class="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                    isAct
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium'
                  }">
                    <span class="flex items-center gap-2.5 min-w-0">
                      <i data-lucide="${item.icon}" class="w-4 h-4 shrink-0 ${isAct ? 'text-cyan-400' : 'text-slate-400'}"></i>
                      <span class="truncate">${escapeHtml(item.label)}</span>
                    </span>
                    ${
                      item.count
                        ? `<span class="font-mono text-[11px] shrink-0 ${isAct ? 'text-cyan-300' : 'text-slate-400'}">${escapeHtml(item.count)}</span>`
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
      <div class="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
        ${
          loggedInPlatformUser
            ? `
          <div class="pb-2 border-b border-slate-200">
            <div class="font-bold text-slate-900 truncate">${escapeHtml(loggedInPlatformUser.name)}</div>
            <div class="font-mono text-[11px] text-slate-500 truncate">${escapeHtml(loggedInPlatformUser.username)}</div>
          </div>
        `
            : ''
        }
        <div class="flex items-center justify-between">
          <span class="text-slate-500">Harga Aktif</span>
          <span class="font-mono font-bold text-slate-900 tabular-nums">${formatRp(monthlyPrice)}/bln</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-slate-500">Modul Aktif</span>
          <span class="font-mono font-semibold text-emerald-700 tabular-nums">${enabledAppCount} / 4 App</span>
        </div>
        <button type="button" data-sa-goto-landing class="w-full mt-1 pt-2 border-t border-slate-200 text-left text-[11px] font-semibold text-cyan-700 hover:text-cyan-900 inline-flex items-center justify-between">
          <span>Lihat Landing Page Publik</span>
          <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>
        </button>
        <button type="button" data-sa-logout class="w-full pt-1.5 text-left text-[11px] font-semibold text-rose-600 hover:text-rose-800 inline-flex items-center justify-between">
          <span>Keluar dari /admin</span>
          <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    `;

    // Build main viewport content per active menu
    let mainContentHtml = '';

    if (tab === 'overview') {
      const appDist = [
        { key: 'sekolah', label: 'mdigi Sekolah', active: activeSekolah, total: enriched.filter((x) => x.tenant.app_type === 'sekolah').length, color: 'bg-cyan-600' },
        { key: 'percetakan', label: 'mdigi Percetakan', active: activePercetakan, total: enriched.filter((x) => x.tenant.app_type === 'percetakan').length, color: 'bg-emerald-600' },
        { key: 'toko', label: 'mdigi Toko Umum', active: activeToko, total: enriched.filter((x) => x.tenant.app_type === 'toko').length, color: 'bg-slate-800' },
        { key: 'laundry', label: 'mdigi Laundry', active: activeLaundry, total: enriched.filter((x) => x.tenant.app_type === 'laundry').length, color: 'bg-sky-600' },
      ];

      mainContentHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total MRR Aktif</span>
              <i data-lucide="trending-up" class="w-4 h-4 text-emerald-600"></i>
            </div>
            <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${formatRp(totalMrr)}</div>
            <div class="text-xs text-slate-500 mt-1.5">Dari ${activeItems.length} tenant aktif · Tarif ${formatRp(monthlyPrice)}/bln</div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Tenant Aktif / Total</span>
              <i data-lucide="building-2" class="w-4 h-4 text-cyan-600"></i>
            </div>
            <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${activeItems.length} <span class="text-sm font-sans font-medium text-slate-500">/ ${tenants.length} tenant</span></div>
            <div class="text-xs text-slate-500 mt-1.5">${warningCount} hampir habis · ${lockedCount} terkunci paywall</div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Komisi Affiliate Pending</span>
              <i data-lucide="wallet" class="w-4 h-4 text-amber-500"></i>
            </div>
            <div class="font-mono text-2xl font-bold ${totalPendingComm > 0 ? 'text-amber-600' : 'text-slate-900'} tabular-nums mt-2">${formatRp(totalPendingComm)}</div>
            <div class="text-xs text-slate-500 mt-1.5">${activeAffCount} mitra aktif · Omzet ${formatRp(totalAffSales)}</div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Status Katalog &amp; Sistem</span>
              <i data-lucide="sliders-horizontal" class="w-4 h-4 text-slate-600"></i>
            </div>
            <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${enabledAppCount} / 4 <span class="text-sm font-sans font-medium text-slate-500">modul</span></div>
            <div class="text-xs text-slate-500 mt-1.5">Demo publik: <strong>${platform.demo_public_enabled !== false ? 'Aktif' : 'Nonaktif'}</strong> · DB ${storageStats.kb} KB</div>
          </div>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <!-- Distribusi Tenant per Aplikasi -->
          <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">Distribusi Tenant &amp; Modul Vertikal</h2>
                <p class="text-xs text-slate-500 mt-0.5">Perbandingan tenant aktif &amp; status visibilitas pada katalog landing page.</p>
              </div>
              <button type="button" data-sa-tab="catalog" class="text-xs font-semibold text-cyan-700 hover:text-cyan-900 whitespace-nowrap shrink-0">Atur Katalog →</button>
            </div>
            <div class="space-y-4 pt-1">
              ${appDist
                .map((d) => {
                  const pct = tenants.length > 0 ? Math.round((d.total / tenants.length) * 100) : 0;
                  const isOn = enabledApps[d.key] !== false;
                  const appMrr = activeItems
                    .filter((x) => x.tenant.app_type === d.key)
                    .reduce((s, x) => s + Number(x.tenant.price_monthly || 0), 0);
                  return `
                    <div class="space-y-1.5">
                      <div class="flex items-center justify-between text-xs">
                        <div class="flex items-center gap-2">
                          <span class="font-semibold text-slate-900">${escapeHtml(d.label)}</span>
                          <span class="text-slate-300">·</span>
                          <span class="${isOn ? 'text-emerald-700' : 'text-slate-400'} font-medium">${isOn ? 'Tampil di Publik' : 'Disembunyikan'}</span>
                        </div>
                        <div class="font-mono text-slate-700 tabular-nums">${d.active}/${d.total} aktif · <strong>${formatRp(appMrr)}</strong></div>
                      </div>
                      <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div class="h-full ${d.color} rounded-full" style="width: ${Math.max(4, pct)}%"></div>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>

          <!-- Tindak Lanjut Prioritas: Tenant Hampir Habis / Terkunci -->
          <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">Tindak Lanjut Perpanjangan</h2>
                <p class="text-xs text-slate-500 mt-0.5">Tenant dengan sisa masa aktif ≤ ${warningDays} hari atau sedang terkunci paywall.</p>
              </div>
              <button type="button" data-sa-tab="tenants" class="text-xs font-semibold text-cyan-700 hover:text-cyan-900 whitespace-nowrap shrink-0">Semua Tenant →</button>
            </div>
            ${
              attentionList.length === 0
                ? `<div class="p-8 text-center text-sm text-slate-500 flex-1 flex items-center justify-center">Semua tenant dalam status aktif sehat (masa aktif &gt; ${warningDays} hari).</div>`
                : `
              <div class="divide-y divide-slate-100">
                ${attentionList
                  .map(({ tenant: t, status: st }) => {
                    const isLocked = st.locked;
                    return `
                      <div class="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70">
                        <div class="min-w-0">
                          <div class="font-display font-bold text-sm text-slate-900 truncate">${escapeHtml(t.name)}</div>
                          <div class="text-xs mt-0.5 ${isLocked ? 'text-rose-600 font-semibold' : 'text-amber-700 font-semibold'}">
                            ${escapeHtml(st.label)} · Expired ${formatDateID(t.expired_date)}
                          </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <button type="button" data-sa-wa-followup="${t.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0">
                            <i data-lucide="message-circle" class="w-3.5 h-3.5 text-emerald-600"></i>
                            WA
                          </button>
                          <button type="button" data-sa-extend30="${t.id}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap shrink-0">
                            +30 Hari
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
        </div>

        <!-- Ringkasan Konfigurasi Keseluruhan Aplikasi -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 class="font-display font-bold text-base text-slate-900">Kontrol Konfigurasi Global Aktif</h2>
            <span class="text-xs text-slate-500">Klik menu di sebelah kiri atau tautan cepat untuk mengubah pengaturan seluruh aplikasi.</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div class="rounded-xl border border-slate-200 p-4 space-y-2">
              <div class="flex items-center justify-between">
                <span class="font-display font-bold text-sm text-slate-900">Harga &amp; Kebijakan</span>
                <button type="button" data-sa-tab="catalog" class="text-cyan-700 font-semibold hover:underline">Ubah</button>
              </div>
              <div class="text-slate-600 space-y-1">
                <div>Bulanan: <span class="font-mono font-semibold text-slate-900">${formatRp(monthlyPrice)}</span> · Tahunan: <span class="font-mono font-semibold text-slate-900">${formatRp(yearlyTotal)}</span></div>
                <div>Peringatan habis: <span class="font-mono font-semibold text-slate-900">${warningDays} hari</span> · Demo publik: <strong>${platform.demo_public_enabled !== false ? 'Aktif' : 'Off'}</strong></div>
              </div>
            </div>

            <div class="rounded-xl border border-slate-200 p-4 space-y-2">
              <div class="flex items-center justify-between">
                <span class="font-display font-bold text-sm text-slate-900">Pembayaran &amp; Identitas</span>
                <button type="button" data-sa-tab="platform" class="text-cyan-700 font-semibold hover:underline">Ubah</button>
              </div>
              <div class="text-slate-600 space-y-1">
                <div class="truncate">Owner WA: <span class="font-mono font-semibold text-slate-900">${escapeHtml(platform.owner_wa || '-')}</span></div>
                <div class="truncate">Bank: <strong class="text-slate-800">${escapeHtml(platform.owner_bank || '-')}</strong></div>
              </div>
            </div>

            <div class="rounded-xl border border-slate-200 p-4 space-y-2">
              <div class="flex items-center justify-between">
                <span class="font-display font-bold text-sm text-slate-900">Database &amp; FAQ Publik</span>
                <button type="button" data-sa-tab="system" class="text-cyan-700 font-semibold hover:underline">Kelola</button>
              </div>
              <div class="text-slate-600 space-y-1">
                <div>Penyimpanan lokal: <span class="font-mono font-semibold text-slate-900">${storageStats.kb} KB</span> (${storageStats.totalRecords} data modul)</div>
                <div>Daftar FAQ Landing Page: <span class="font-mono font-semibold text-slate-900">${faqsList.length} pertanyaan</span></div>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (tab === 'tenants') {
      mainContentHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total MRR (Pendapatan Bulanan)</span>
              <i data-lucide="trending-up" class="w-4 h-4 text-emerald-600"></i>
            </div>
            <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${formatRp(totalMrr)}</div>
            <div class="text-xs text-slate-500 mt-1.5">Akumulasi ${activeItems.length} tenant berstatus aktif</div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Tenant Aktif per Aplikasi</span>
              <i data-lucide="building-2" class="w-4 h-4 text-cyan-600"></i>
            </div>
            <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${activeItems.length} <span class="text-sm font-sans font-medium text-slate-500">/ ${tenants.length} total</span></div>
            <div class="text-xs text-slate-600 mt-1.5 font-medium">
              Sekolah: <span class="font-mono font-bold">${activeSekolah}</span> · Cetak: <span class="font-mono font-bold">${activePercetakan}</span> · Toko: <span class="font-mono font-bold">${activeToko}</span> · Laundry: <span class="font-mono font-bold">${activeLaundry}</span>
            </div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Hampir Habis (≤ ${warningDays} Hari)</span>
              <i data-lucide="clock" class="w-4 h-4 text-amber-500"></i>
            </div>
            <div class="font-mono text-2xl font-bold ${warningCount > 0 ? 'text-amber-600' : 'text-slate-900'} tabular-nums mt-2">${warningCount}</div>
            <div class="text-xs text-slate-500 mt-1.5">Perlu follow-up perpanjangan via WA</div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Expired / Terkunci Paywall</span>
              <i data-lucide="lock" class="w-4 h-4 text-rose-500"></i>
            </div>
            <div class="font-mono text-2xl font-bold ${lockedCount > 0 ? 'text-rose-600' : 'text-slate-900'} tabular-nums mt-2">${lockedCount}</div>
            <div class="text-xs text-slate-500 mt-1.5">Akses aplikasi otomatis terkunci sementara</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Daftar Tenant Terdaftar</h2>
              <p class="text-xs text-slate-500 mt-0.5">Klik <strong>+30 Hari</strong> atau <strong>+1 Tahun</strong> untuk memperpanjang sekaligus mencatat komisi recurring affiliate.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <div class="relative">
                <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                <input type="text" id="sa-tenant-search" value="${escapeHtml(STATE.superAdminSearch)}" placeholder="Cari tenant / subdomain..." class="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-44 sm:w-52 focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
              <div class="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg text-xs">
                ${[
                  { id: 'all', label: 'Semua (' + tenants.length + ')' },
                  { id: 'sekolah', label: 'Sekolah' },
                  { id: 'percetakan', label: 'Percetakan' },
                  { id: 'toko', label: 'Toko' },
                  { id: 'laundry', label: 'Laundry' },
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

        <!-- Pengaturan Skema Komisi Global -->
        <form id="sa-aff-settings-form" class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="flex flex-wrap items-end justify-between gap-4">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1 min-w-[260px]">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Komisi Default Mitra Baru (%)</label>
                <input type="number" name="default_commission_pct" min="1" max="80" required value="${Number(affSettings.default_commission_pct) || 20}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Skema Pemberian Komisi</label>
                <select name="commission_mode" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                  <option value="recurring" ${affSettings.commission_mode === 'recurring' ? 'selected' : ''}>Recurring (Closing + Tiap Perpanjangan)</option>
                  <option value="first_only" ${affSettings.commission_mode === 'first_only' ? 'selected' : ''}>Sekali Bayar (Closing Pertama Saja)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Minimal Pencairan (Rp)</label>
                <input type="number" name="min_payout" min="0" step="5000" required value="${Number(affSettings.min_payout) || 50000}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
            </div>
            <button type="submit" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0">
              <i data-lucide="save" class="w-4 h-4"></i>
              Simpan Aturan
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
                      const estPerMonth = Math.round((monthlyPrice * (Number(a.commission_pct) || 20)) / 100);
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
                            <div class="font-mono text-sm font-bold text-slate-900 tabular-nums">${a.commission_pct}%</div>
                            <div class="font-mono text-[11px] text-slate-500 tabular-nums">${formatRp(estPerMonth)}/bln</div>
                          </td>
                          <td class="py-4 px-4 text-right whitespace-nowrap">
                            <div class="font-mono text-xs font-semibold text-slate-900 tabular-nums">${myTenantsCount} tenant · ${myComms.length} trx</div>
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
              <p class="text-xs text-slate-500 mt-0.5">Tercatat otomatis setiap kali tenant referral didaftarkan atau diperpanjang.</p>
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
                    <th class="py-3 px-4">Tenant &amp; Sumber Transaksi</th>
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
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-3.5 px-5 font-mono text-xs text-slate-600 whitespace-nowrap">${formatDateID(c.created_at)}</td>
                          <td class="py-3.5 px-4 whitespace-nowrap">
                            <div class="font-semibold text-xs text-slate-900">${escapeHtml(aff ? aff.name : 'Mitra')}</div>
                            <div class="font-mono text-[11px] text-slate-500">${escapeHtml(aff ? aff.code : '-')}</div>
                          </td>
                          <td class="py-3.5 px-4">
                            <div class="font-semibold text-xs text-slate-900">${escapeHtml(c.tenant_name)}</div>
                            <div class="text-[11px] text-slate-500">${escapeHtml(appShort)} · ${escapeHtml(c.event_type)}</div>
                          </td>
                          <td class="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">${formatRp(c.sale_amount)}</td>
                          <td class="py-3.5 px-4 text-right whitespace-nowrap">
                            <div class="font-mono text-xs font-bold text-slate-900 tabular-nums">${formatRp(c.commission_amount)}</div>
                            <div class="font-mono text-[11px] text-slate-500 tabular-nums">${c.commission_pct}%</div>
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
        { key: 'sekolah', label: 'mdigi Sekolah', desc: 'SPP, Tabungan Siswa, Penggajian Guru & BKU' },
        { key: 'percetakan', label: 'mdigi Percetakan', desc: 'Kalkulator Luas PxL, Tracking Produksi & Pelunasan DP' },
        { key: 'toko', label: 'mdigi Toko Umum', desc: 'Kasir POS Cepat, Stok Barang & Laba Kotor' },
        { key: 'laundry', label: 'mdigi Laundry', desc: 'Kasir Timbang Kiloan/Satuan, Parfum & Tracking Cucian' },
      ];
      const savedMonths = Math.max(0, 12 - yearlyMonths);

      mainContentHtml = `
        <!-- Form 1: Harga Global & Kebijakan Langganan -->
        <form id="sa-pricing-policy-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Kebijakan Harga Tunggal &amp; Akses Demo</h2>
              <p class="text-xs text-slate-500 mt-0.5">Perubahan harga langsung memperbarui Landing Page, Modal Order WA, dan pendaftaran tenant baru.</p>
            </div>
            <div class="text-right font-mono text-xs text-slate-600 tabular-nums">
              Tahunan saat ini: <strong class="text-emerald-700">${formatRp(yearlyTotal)}</strong>${savedMonths > 0 ? ` (Hemat ${savedMonths} bln)` : ''}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Langganan Bulanan (Rp)</label>
              <input type="number" name="price_monthly" min="1000" step="1000" required value="${monthlyPrice}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              <p class="text-[11px] text-slate-500 mt-1">Tarif bulanan per 1 aplikasi (berlaku sama untuk tiap pilihan aplikasi).</p>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Hitungan Paket Tahunan (Bulan)</label>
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
              <label class="block text-xs font-semibold text-slate-700 mb-1">Batas Peringatan Masa Tenggang (Hari)</label>
              <input type="number" name="warning_days" min="1" max="30" required value="${warningDays}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              <p class="text-[11px] text-slate-500 mt-1">Banner peringatan muncul saat sisa aktif ≤ hari ini.</p>
            </div>
          </div>

          <label class="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input type="checkbox" name="demo_public_enabled" ${platform.demo_public_enabled !== false ? 'checked' : ''} class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-cyan-500" />
            <div class="text-xs">
              <div class="font-semibold text-slate-900">Aktifkan Tombol Demo Aplikasi Tanpa Login di Landing Page</div>
              <div class="text-slate-500 mt-0.5">Jika dinonaktifkan, pengunjung Landing Page akan langsung diarahkan ke tombol pendaftaran langganan tanpa akses demo publik.</div>
            </div>
          </label>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button type="button" id="sa-sync-price-tenants-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors">
              <i data-lucide="refresh-cw" class="w-4 h-4"></i>
              Sinkronkan Harga ke Semua ${tenants.length} Tenant
            </button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors">
              <i data-lucide="save" class="w-4 h-4"></i>
              Simpan Kebijakan Harga
            </button>
          </div>
        </form>

        <!-- Form 2: Aktivasi & Tagline 4 Modul Vertikal -->
        <form id="sa-catalog-apps-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div class="border-b border-slate-100 pb-4">
            <h2 class="font-display font-bold text-base text-slate-900">Kontrol Katalog 4 Aplikasi Vertikal</h2>
            <p class="text-xs text-slate-500 mt-0.5">Aktifkan atau sembunyikan modul dari Landing Page serta sesuaikan tagline singkat tiap aplikasi (minimal 1 aplikasi aktif).</p>
          </div>

          <div class="divide-y divide-slate-100">
            ${appItems
              .map((item) => {
                const isOn = enabledApps[item.key] !== false;
                const currentTag = appTaglines[item.key] || item.desc;
                const countT = tenants.filter((t) => t.app_type === item.key).length;
                return `
                  <div class="py-4 first:pt-0 last:pb-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                    <div class="lg:col-span-5 flex items-start gap-3">
                      <input type="checkbox" name="enabled_${item.key}" ${isOn ? 'checked' : ''} class="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-cyan-500" />
                      <div>
                        <div class="font-display font-bold text-sm text-slate-900">${escapeHtml(item.label)}</div>
                        <div class="text-xs text-slate-500 mt-0.5">${countT} tenant terdaftar · Status: <strong class="${isOn ? 'text-emerald-700' : 'text-slate-400'}">${isOn ? 'Tampil di Publik' : 'Tersembunyi'}</strong></div>
                      </div>
                    </div>
                    <div class="lg:col-span-7">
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
              Simpan Katalog Aplikasi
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
      `;
    } else if (tab === 'roles') {
      const roleScopes = [
        { id: 'platform', label: 'Platform (Super Admin)', icon: 'shield' },
        { id: 'sekolah', label: 'mdigi Sekolah', icon: 'graduation-cap' },
        { id: 'percetakan', label: 'mdigi Percetakan', icon: 'printer' },
        { id: 'toko', label: 'mdigi Toko Umum', icon: 'store' },
        { id: 'laundry', label: 'mdigi Laundry', icon: 'washing-machine' },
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
                  <button type="button" data-sa-role-scope="${sc.id}" class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                    isAct
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }">
                    <i data-lucide="${sc.icon}" class="w-4 h-4 ${isAct ? 'text-cyan-400' : 'text-slate-500'}"></i>
                    <span>${escapeHtml(sc.label)}</span>
                    <span class="font-mono text-[11px] ${isAct ? 'text-cyan-300' : 'text-slate-400'}">${roleCount} role</span>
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

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div class="text-slate-500">Ukuran Penyimpanan</div>
              <div class="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">${storageStats.kb} KB</div>
            </div>
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div class="text-slate-500">Total Tenant</div>
              <div class="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">${storageStats.tenants}</div>
            </div>
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div class="text-slate-500">Entri Kas BKU</div>
              <div class="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">${storageStats.totalCashflow}</div>
            </div>
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div class="text-slate-500">Data Operasional</div>
              <div class="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">${storageStats.totalRecords}</div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <button type="button" id="sa-export-json-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors">
              <i data-lucide="download" class="w-4 h-4"></i>
              Unduh Backup JSON
            </button>
            <label class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer">
              <i data-lucide="upload" class="w-4 h-4 text-cyan-700"></i>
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

        <!-- Zona Reset Pabrik -->
        <div class="bg-white rounded-2xl border border-rose-200 p-6 flex flex-wrap items-center justify-between gap-4">
          <div class="space-y-1 max-w-2xl">
            <h2 class="font-display font-bold text-base text-rose-800">Reset Pabrik Data Demo</h2>
            <p class="text-xs text-slate-600 leading-relaxed">
              Mengembalikan seluruh konfigurasi platform, daftar tenant, transaksi kas, dan program affiliate ke kondisi seed awal. Gunakan jika ingin memulai pengujian bersih dari nol.
            </p>
          </div>
          <button type="button" id="sa-system-reset-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 text-white text-xs sm:text-sm font-semibold hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0">
            <i data-lucide="rotate-ccw" class="w-4 h-4"></i>
            Reset ke Setelan Awal
          </button>
        </div>
      `;
    }

    // Header right primary action button (contextual per active menu & platform role permission)
    const canManageTenants = API.hasPermission('platform', activePlatformRole, 'tenants');
    const canManageAff = API.hasPermission('platform', activePlatformRole, 'affiliate');
    const headerPrimaryAction =
      tab === 'affiliate' && canManageAff
        ? `
          <button type="button" id="sa-add-affiliate-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
            <i data-lucide="user-plus" class="w-4 h-4"></i>
            Tambah Mitra Affiliate
          </button>`
        : (tab === 'overview' || tab === 'tenants') && canManageTenants
        ? `
          <button type="button" id="sa-add-tenant-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
            <i data-lucide="plus" class="w-4 h-4"></i>
            Tambah Tenant Baru
          </button>`
        : `
          <button type="button" data-sa-goto-landing class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
            <i data-lucide="external-link" class="w-4 h-4 text-cyan-700"></i>
            Pratinjau Landing Page
          </button>`;

    root.innerHTML = `
      <div class="flex-1 flex bg-slate-50 min-h-[calc(100vh-46px)]">
        <!-- DESKTOP SUPER ADMIN SIDEBAR -->
        <aside class="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0 no-print">
          <div class="p-4 border-b border-slate-200 space-y-1">
            ${UI.renderBrandLogo({ dark: false, size: 'sm' })}
            <div class="text-[11px] font-semibold text-cyan-700 pt-0.5">Panel Kontrol Super Admin</div>
          </div>

          <nav class="flex-1 px-3 py-2 overflow-y-auto space-y-2">
            ${renderSidebarNav()}
          </nav>

          <div class="p-3 border-t border-slate-200">
            ${sidebarFooterHtml}
          </div>
        </aside>

        <!-- MOBILE SUPER ADMIN DRAWER -->
        ${
          STATE.superAdminMobileNavOpen
            ? `
          <div class="fixed inset-0 z-50 lg:hidden flex no-print">
            <div class="fixed inset-0 bg-slate-900/50" id="sa-mobile-drawer-backdrop"></div>
            <div class="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
              <div class="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  ${UI.renderBrandLogo({ dark: false, size: 'sm' })}
                  <div class="text-[11px] font-semibold text-cyan-700 mt-0.5">Panel Super Admin</div>
                </div>
                <button type="button" id="sa-mobile-drawer-close" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
              <nav class="flex-1 px-3 py-3 overflow-y-auto space-y-2">
                ${renderSidebarNav()}
              </nav>
              <div class="p-3 border-t border-slate-200">
                ${sidebarFooterHtml}
              </div>
            </div>
          </div>
        `
            : ''
        }

        <!-- MAIN SUPER ADMIN WORKSPACE -->
        <div class="flex-1 min-w-0 flex flex-col">
          <!-- Workspace Sub-Header (Breadcrumb + Single Primary Action) -->
          <div class="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
            <div class="flex items-center gap-3 min-w-0">
              <button type="button" id="sa-mobile-nav-open" class="lg:hidden p-2 -ml-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50" aria-label="Buka menu Super Admin">
                <i data-lucide="menu" class="w-4 h-4"></i>
              </button>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 text-xs text-slate-500">
                  <span>${escapeHtml(activePlatformRoleObj.label)}</span>
                  <span>/</span>
                  <span class="font-semibold text-slate-800">${escapeHtml(pageHeaderMeta.title)}</span>
                </div>
                <p class="text-xs text-slate-500 mt-0.5 truncate max-w-2xl">${escapeHtml(pageHeaderMeta.desc)}</p>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              ${headerPrimaryAction}
            </div>
          </div>

          <div class="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-6">
            ${isAuthenticatedPlatformOwner() ? '<div id="owner-sim-toolbar" class="no-print"></div>' : ''}
            ${mainContentHtml}
          </div>
        </div>
      </div>
    `;

    const ownerSimToolbar = document.getElementById('owner-sim-toolbar');
    if (ownerSimToolbar) {
      renderSimControls(ownerSimToolbar, { embedded: true });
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

    // Bindings: Overview & Tenants
    const addBtn = document.getElementById('sa-add-tenant-btn');
    if (addBtn) addBtn.addEventListener('click', openCreateTenantModal);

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

    root.querySelectorAll('[data-sa-extend30]').forEach((btn) => {
      btn.addEventListener('click', () => {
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
        const nom = Number(t.price_monthly) || monthlyPrice;
        UI.openWaModal({
          phone: (t.settings && t.settings.admin_wa) || platform.owner_wa,
          recipientName: t.name,
          title: 'Pengingat Perpanjangan Langganan Tenant',
          message: [
            `Halo Admin *${t.name}*,`,
            '',
            `Kami dari *${platform.owner_name || 'mdigi.my.id'}* menginformasikan bahwa masa aktif aplikasi *${appLabel}* (${t.subdomain}.mdigi.my.id) saat ini berstatus *${st.label}* (berakhir ${formatDateID(t.expired_date)}).`,
            '',
            `• Biaya Perpanjangan: *${formatRp(nom)}/bulan* atau *${formatRp(nom * yearlyMonths)}/tahun*`,
            `• Transfer ke: ${platform.owner_bank || BUKAS_CONFIG.ownerBank}`,
            '',
            'Balas pesan ini jika sudah melakukan transfer atau butuh QRIS Dinamis agar masa aktif langsung kami perpanjang. Terima kasih!',
          ].join('\n'),
        });
      });
    });

    root.querySelectorAll('[data-sa-suspend]').forEach((btn) => {
      btn.addEventListener('click', () => {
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
    if (addAffBtn) addAffBtn.addEventListener('click', () => openAffiliateFormModal(null));
    const emptyAddAffBtn = document.getElementById('sa-empty-add-aff-btn');
    if (emptyAddAffBtn) emptyAddAffBtn.addEventListener('click', () => openAffiliateFormModal(null));

    const settingsForm = document.getElementById('sa-aff-settings-form');
    if (settingsForm) {
      settingsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(settingsForm);
        API.updateAffiliateSettings({
          default_commission_pct: Math.min(80, Math.max(1, Number(fd.get('default_commission_pct')) || 20)),
          commission_mode: String(fd.get('commission_mode') || 'recurring'),
          min_payout: Math.max(0, Number(fd.get('min_payout')) || 0),
        });
        UI.toast('Aturan komisi program affiliate berhasil diperbarui.', 'success');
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
        const aff = API.getAffiliate(btn.getAttribute('data-aff-edit'));
        if (aff) openAffiliateFormModal(aff);
      });
    });

    root.querySelectorAll('[data-comm-pay-one]').forEach((btn) => {
      btn.addEventListener('click', () => {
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
        const fd = new FormData(pricingForm);
        API.updatePlatformConfig({
          price_monthly: Number(fd.get('price_monthly')) || 29000,
          yearly_months: Number(fd.get('yearly_months')) || 10,
          warning_days: Number(fd.get('warning_days')) || 5,
          demo_public_enabled: fd.get('demo_public_enabled') === 'on',
        });
        UI.toast('Kebijakan harga global & mode demo berhasil disimpan.', 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const syncPriceBtn = document.getElementById('sa-sync-price-tenants-btn');
    if (syncPriceBtn) {
      syncPriceBtn.addEventListener('click', () => {
        const priceInput = pricingForm ? pricingForm.querySelector('[name="price_monthly"]') : null;
        const targetPrice = Number(priceInput ? priceInput.value : monthlyPrice) || 29000;
        const res = API.syncAllTenantsPrice(targetPrice);
        UI.toast(`Tarif ${formatRp(res.price)}/bln berhasil diterapkan ke ${res.count} tenant.`, 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    const catalogForm = document.getElementById('sa-catalog-apps-form');
    if (catalogForm) {
      catalogForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(catalogForm);
        const nextEnabled = {
          sekolah: fd.get('enabled_sekolah') === 'on',
          percetakan: fd.get('enabled_percetakan') === 'on',
          toko: fd.get('enabled_toko') === 'on',
          laundry: fd.get('enabled_laundry') === 'on',
        };
        if (!Object.values(nextEnabled).some(Boolean)) {
          UI.toast('Minimal 1 aplikasi vertikal harus tetap aktif.', 'error');
          return;
        }
        const nextTaglines = {
          sekolah: String(fd.get('tagline_sekolah') || '').trim(),
          percetakan: String(fd.get('tagline_percetakan') || '').trim(),
          toko: String(fd.get('tagline_toko') || '').trim(),
          laundry: String(fd.get('tagline_laundry') || '').trim(),
        };
        API.updatePlatformConfig({
          enabled_apps: nextEnabled,
          app_taglines: nextTaglines,
        });
        UI.toast('Katalog modul aplikasi & tagline Landing Page berhasil diperbarui.', 'success');
        renderSuperAdmin(root);
        refreshIcons();
      });
    }

    // Bindings: Platform Identity, Payment, QRIS & Announcement Tab
    const identityForm = document.getElementById('sa-platform-identity-form');
    if (identityForm) {
      identityForm.addEventListener('submit', (e) => {
        e.preventDefault();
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
        UI.openQrisModal({
          title: 'Uji QRIS Dinamis Owner',
          subtitle: `Simulasi tagihan langganan bulanan (${formatRp(monthlyPrice)})`,
          amount: monthlyPrice,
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

    // Bindings: User Role & Hak Akses Tab (Platform + 4 Aplikasi)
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
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'roles_manage') || STATE.platformRole !== 'owner') {
          UI.toast('Hanya Owner / Super Admin yang berhak menambahkan akun platform.', 'error');
          return;
        }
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
      btn.addEventListener('click', () => {
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'roles_manage') || STATE.platformRole !== 'owner') {
          UI.toast('Hanya Owner / Super Admin yang berhak menghapus akun platform.', 'error');
          return;
        }
        const uid = btn.getAttribute('data-del-platform-user');
        const res = API.deletePlatformUser(uid);
        if (res.error) {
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
        if (!SESSION.platformUser || !API.hasPermission('platform', STATE.platformRole, 'system')) {
          UI.toast('Akses ditolak: izin sistem diperlukan untuk mereset data.', 'error');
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
    const renewalNominal = Number(tenant.price_monthly) > 0 ? Number(tenant.price_monthly) : 29000;
    const appLabel = (BUKAS_CONFIG.appMeta[tenant.app_type] || {}).label || tenant.app_type;

    UI.openQrisModal({
      title: `Perpanjangan Langganan — ${tenant.name}`,
      subtitle: `${appLabel} · Langganan Penuh (+30 Hari)`,
      merchantName: 'mdigi.my.id Subscription',
      staticQris: platform.owner_qris_static,
      amount: renewalNominal,
      waPhone: platform.owner_wa,
      waName: platform.owner_name,
      waMessage: [
        `Halo *${platform.owner_name}*, saya ingin konfirmasi perpanjangan langganan:`,
        '',
        `• Tenant: *${tenant.name}* (${tenant.subdomain}.mdigi.my.id)`,
        `• Aplikasi: ${appLabel} (Langganan Penuh)`,
        `• Nominal Transfer/QRIS: *${formatRp(renewalNominal)}* (Perpanjangan 30 Hari)`,
        '',
        'Mohon segera diperpanjang masa aktifnya. Terima kasih!',
      ].join('\n'),
    });
  }

  function renderPaywallLock(root, tenant, status) {
    const platform = API.getPlatformConfig();
    const renewalNominal = Number(tenant.price_monthly) > 0 ? Number(tenant.price_monthly) : 29000;
    const appLabel = (BUKAS_CONFIG.appMeta[tenant.app_type] || {}).label || tenant.app_type;
    const qrisRes = QRISUtil.generateDynamicQRIS(platform.owner_qris_static, renewalNominal);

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
            <div class="text-right">
              <div class="font-mono text-xs text-slate-300">${escapeHtml(tenant.subdomain)}.mdigi.my.id</div>
              <div class="text-xs text-slate-400 mt-0.5">${escapeHtml(appLabel)} · Langganan Penuh</div>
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

              <div class="space-y-2 text-sm">
                <div class="flex justify-between py-2 border-b border-slate-100">
                  <span class="text-slate-500">Biaya Perpanjangan (+30 Hr)</span>
                  <span class="font-mono font-bold text-slate-900 tabular-nums">${formatRp(renewalNominal)}</span>
                </div>
                <div class="py-2 border-b border-slate-100">
                  <div class="text-xs text-slate-500">Transfer Bank Owner mdigi.my.id</div>
                  <div class="font-mono text-xs font-semibold text-slate-900 mt-1">${escapeHtml(platform.owner_bank)}</div>
                </div>
              </div>

              <div class="space-y-2.5 pt-1">
                <button type="button" id="paywall-wa-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                  <i data-lucide="message-circle" class="w-4 h-4"></i>
                  Konfirmasi Perpanjangan via WA
                </button>
                <button type="button" id="paywall-goto-sa-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors">
                  <i data-lucide="shield" class="w-3.5 h-3.5 text-cyan-600"></i>
                  Simulasi: Buka Super Admin untuk Perpanjang (+30 Hari)
                </button>
              </div>
            </div>

            <div class="md:col-span-6 flex flex-col items-center text-center bg-slate-50 border border-slate-200 rounded-xl p-5">
              <div class="text-xs font-bold uppercase tracking-wider text-slate-500">QRIS Dinamis Perpanjangan</div>
              <div class="font-mono text-xl font-extrabold text-slate-900 tabular-nums mt-1">${formatRp(renewalNominal)}</div>
              <div id="paywall-qris-box" class="mt-3 p-3 bg-white rounded-xl border border-slate-200 inline-block"></div>
              ${
                !qrisRes.error
                  ? `<div class="mt-3 text-[11px] text-slate-500 leading-snug">
                      Scan via BCA, Mandiri, BRI, GoPay, OVO, DANA, atau ShopeePay.<br />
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
            `• Nominal Pembayaran: *${formatRp(renewalNominal)}* (+30 Hari)`,
            '',
            'Saya sudah melakukan transfer / scan QRIS Dinamis. Mohon dibantu buka akses aplikasi. Terima kasih!',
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

  function renderTenantWorkspace(root) {
    const tenant = API.getTenant(STATE.tenantId) || API.getTenants()[0];
    if (!tenant) {
      root.innerHTML = '<div class="p-8 text-center text-slate-500">Tenant tidak ditemukan.</div>';
      return;
    }

    STATE.tenantId = tenant.id;
    ensureValidRoleAndTab(tenant);

    const status = getTenantStatus(tenant);
    if (status.locked) {
      renderPaywallLock(root, tenant, status);
      return;
    }

    const mod = getAppModule(tenant.app_type);
    const meta = BUKAS_CONFIG.appMeta[tenant.app_type] || BUKAS_CONFIG.appMeta.sekolah;
    const navItems = mod && typeof mod.getNavItems === 'function' ? mod.getNavItems(STATE.role, tenant) : [];
    const activeRoleObj = meta.roles.find((r) => r.id === STATE.role) || meta.roles[0];
    const isReadOnlyRole =
      !API.hasPermission(tenant.app_type, STATE.role, 'can_edit', tenant) &&
      !(tenant.app_type === 'sekolah' && STATE.role === 'wali');

    const safeWorkspaceLogo = sanitizeLogoUrl(tenant.settings && tenant.settings.logo);
    const logoBlock = safeWorkspaceLogo
      ? `<img src="${escapeHtml(safeWorkspaceLogo)}" alt="${escapeHtml(tenant.name)}" class="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0" />`
      : `<div class="w-10 h-10 rounded-lg bg-slate-900 text-cyan-400 font-display font-bold text-sm flex items-center justify-center shrink-0">${escapeHtml(
          tenant.name.slice(0, 2).toUpperCase()
        )}</div>`;

    const subCardHtml =
      status.code === 'warning'
        ? `
          <div class="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold uppercase tracking-wider text-amber-800">Masa Tenggang</span>
              <span class="font-mono text-xs font-bold text-amber-800">Sisa ${status.days} hr</span>
            </div>
            <div class="text-xs text-amber-900 leading-snug">
              Langganan aktif berakhir ${formatDateID(tenant.expired_date)}.
            </div>
            <button type="button" data-open-renew class="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors">
              <i data-lucide="zap" class="w-3.5 h-3.5"></i>
              Perpanjang Sekarang
            </button>
          </div>
        `
        : `
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-slate-700">Langganan Penuh</span>
              <span class="font-mono font-bold text-emerald-700">Sisa ${status.days} hr</span>
            </div>
            <div class="text-[11px] text-slate-500">Aktif s.d. ${formatDateID(tenant.expired_date)}</div>
            <button type="button" data-open-renew class="text-[11px] font-semibold text-cyan-700 hover:text-cyan-800 inline-flex items-center gap-1 pt-0.5">
              Perpanjang Masa Aktif
              <i data-lucide="arrow-up-right" class="w-3 h-3"></i>
            </button>
          </div>
        `;

    const renderNavList = () =>
      navItems
        .map((item) => {
          const isActive = item.id === STATE.activeTab;
          return `
            <button type="button" data-tenant-tab="${item.id}" class="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
              isActive
                ? 'bg-slate-900 text-white font-semibold'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }">
              <i data-lucide="${item.icon}" class="w-4 h-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-400'}"></i>
              <span class="truncate">${escapeHtml(item.label)}</span>
            </button>
          `;
        })
        .join('');

    root.innerHTML = `
      <div class="flex-1 flex bg-slate-50 min-h-[calc(100vh-46px)]">
        <!-- DESKTOP SIDEBAR -->
        <aside class="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0 no-print">
          <div class="p-4 border-b border-slate-200 flex items-center gap-3">
            ${logoBlock}
            <div class="min-w-0">
              <div class="font-display font-bold text-sm text-slate-900 truncate">${escapeHtml(tenant.name)}</div>
              <div class="font-mono text-[11px] text-cyan-700 truncate">${escapeHtml(tenant.subdomain)}.mdigi.my.id</div>
            </div>
          </div>

          <div class="px-3 pt-3 pb-1">
            <div class="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">${escapeHtml(meta.label)}</div>
          </div>
          <nav class="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
            ${renderNavList()}
          </nav>

          <div class="p-3 border-t border-slate-200">
            ${subCardHtml}
          </div>
        </aside>

        <!-- MOBILE SIDEBAR DRAWER -->
        ${
          STATE.mobileNavOpen
            ? `
          <div class="fixed inset-0 z-50 lg:hidden flex no-print">
            <div class="fixed inset-0 bg-slate-900/50" id="mobile-drawer-backdrop"></div>
            <div class="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
              <div class="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  ${logoBlock}
                  <div class="min-w-0">
                    <div class="font-display font-bold text-sm text-slate-900 truncate">${escapeHtml(tenant.name)}</div>
                    <div class="font-mono text-[11px] text-cyan-700 truncate">${escapeHtml(tenant.subdomain)}.mdigi.my.id</div>
                  </div>
                </div>
                <button type="button" id="mobile-drawer-close" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
              <nav class="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
                ${renderNavList()}
              </nav>
              <div class="p-3 border-t border-slate-200">
                ${subCardHtml}
              </div>
            </div>
          </div>
        `
            : ''
        }

        <!-- MAIN WORKSPACE COLUMN -->
        <div class="flex-1 min-w-0 flex flex-col">
          <!-- Workspace Sub-Header -->
          <div class="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
            <div class="flex items-center gap-3 min-w-0">
              <button type="button" id="mobile-nav-open-btn" class="lg:hidden p-2 -ml-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50" aria-label="Buka navigasi">
                <i data-lucide="menu" class="w-4 h-4"></i>
              </button>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-display font-bold text-sm sm:text-base text-slate-900 truncate">${escapeHtml(tenant.name)}</span>
                  <span class="text-slate-300">·</span>
                  <span class="text-xs font-semibold ${meta.colorText}">${escapeHtml(meta.label)}</span>
                </div>
                <div class="text-xs text-slate-500">
                  ${
                    SESSION.tenantUsers[tenant.id] && !SESSION.tenantUsers[tenant.id].isDemo
                      ? `Akun: <strong class="text-slate-700">${escapeHtml(SESSION.tenantUsers[tenant.id].name)}</strong> · `
                      : ''
                  }Peran Aktif: <strong class="text-slate-700">${escapeHtml(activeRoleObj.label)}</strong> · Rekening: ${escapeHtml(tenant.settings.bank_account || '-')}
                </div>
              </div>
            </div>

            <div class="flex items-center gap-3 shrink-0">
              <span class="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-600"></i>
                QRIS 0% Potongan Aktif
              </span>
              <button type="button" id="tenant-logout-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 hover:text-rose-700 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
                <span>Keluar</span>
              </button>
            </div>
          </div>

          ${renderAnnouncementStrip(API.getPlatformConfig())}

          <!-- Banner Peringatan Masa Tenggang -->
          ${
            status.code === 'warning'
              ? `
            <div class="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
              <div class="flex items-center gap-2.5 text-xs sm:text-sm text-amber-900">
                <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-600 shrink-0"></i>
                <span>
                  <strong>Peringatan Masa Langganan:</strong> Langganan untuk <strong>${escapeHtml(tenant.name)}</strong> tersisa <strong>${status.days} hari</strong> (berakhir ${formatDateID(tenant.expired_date)}). Segera perpanjang agar aplikasi tidak terkunci.
                </span>
              </div>
              <button type="button" data-open-renew class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
                Perpanjang via QRIS / WA
              </button>
            </div>
          `
              : ''
          }

          <!-- Banner Khusus Mode Read-Only (berdasarkan centang izin edit user role) -->
          ${
            isReadOnlyRole
              ? `
            <div class="bg-cyan-50 border-b border-cyan-200 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs text-cyan-900 no-print">
              <i data-lucide="eye" class="w-4 h-4 text-cyan-700 shrink-0"></i>
              <span><strong>Mode Read-Only (${escapeHtml(activeRoleObj.label)}):</strong> Anda dapat memantau data, grafik, dan mencetak laporan PDF tanpa mengubah atau menghapus transaksi.</span>
            </div>
          `
              : ''
          }

          <!-- Active Module Content Container -->
          <div id="tenant-module-content" class="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto"></div>
        </div>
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

    const tenantLogoutBtn = document.getElementById('tenant-logout-btn');
    if (tenantLogoutBtn) {
      tenantLogoutBtn.addEventListener('click', () => {
        delete SESSION.tenantUsers[tenant.id];
        UI.toast(`Anda keluar dari ${tenant.subdomain}.mdigi.my.id.`, 'info');
        openTenantLogin(tenant.subdomain);
      });
    }

    const openDrawer = document.getElementById('mobile-nav-open-btn');
    if (openDrawer) {
      openDrawer.addEventListener('click', () => {
        STATE.mobileNavOpen = true;
        renderTenantWorkspace(root);
      });
    }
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

      mod.render(contentEl, tenant, {
        activeTab: STATE.activeTab,
        role: STATE.role,
        onMutate: refreshFn,
        onRefresh: refreshFn,
        onNavigate: navigateFn,
      });
    }

    refreshIcons();
  }

  /* ========================================================================
     4B. HALAMAN LOGIN PLATFORM (/admin) & LOGIN PELANGGAN PER SUBDOMAIN
     ======================================================================== */
  function renderPlatformLogin(root) {
    const platform = API.getPlatformConfig();
    const pAuth = API.getPlatformAuth();
    const isSetup = !pAuth.initialized;

    root.innerHTML = `
      <div class="flex-1 bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
        <div class="w-full max-w-md space-y-6">
          <div class="flex items-center justify-between">
            <a href="/" id="pl-back-home" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors">
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              Kembali ke mdigi.my.id
            </a>
            <span class="font-mono text-xs font-bold text-cyan-800 bg-cyan-50 border border-cyan-200 px-2.5 py-1 rounded-md">/admin</span>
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
              ${allTenants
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
                .join('')}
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

    STATE.tenantId = tenant.id;
    STATE.requestedSubdomain = tenant.subdomain;
    const meta = BUKAS_CONFIG.appMeta[tenant.app_type] || BUKAS_CONFIG.appMeta.sekolah;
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

    root.innerHTML = `
      <div class="flex-1 bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
        <div class="w-full max-w-md space-y-5">
          <!-- Subdomain Address Strip -->
          <div class="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <i data-lucide="lock" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
              <span class="font-mono font-semibold text-slate-700 truncate">https://${escapeHtml(tenant.subdomain)}.mdigi.my.id/login</span>
            </div>
            <button type="button" id="tl-switch-subdomain-btn" class="text-cyan-700 hover:text-cyan-900 font-semibold whitespace-nowrap shrink-0">Ganti</button>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-900/5 overflow-hidden">
            <!-- Tenant Brand Header -->
            <div class="p-6 sm:p-8 border-b border-slate-100 space-y-4">
              <div class="flex items-center gap-3.5">
                ${logoBlock}
                <div class="min-w-0">
                  <div class="text-[11px] font-bold uppercase tracking-wider ${meta.colorText}">${escapeHtml(meta.label)}</div>
                  <h1 class="font-display font-extrabold text-lg sm:text-xl text-slate-900 leading-tight truncate">${escapeHtml(tenant.name)}</h1>
                </div>
              </div>
              <p class="text-xs sm:text-sm text-slate-500 leading-relaxed">
                ${
                  isSetup
                    ? `Aktivasi login subdomain <strong>${escapeHtml(tenant.subdomain)}.mdigi.my.id</strong>: buat akun utama <strong>${escapeHtml(primaryRole.label)}</strong> Anda.`
                    : `Masuk ke ruang kerja <strong>${escapeHtml(tenant.name)}</strong> menggunakan akun yang terdaftar pada subdomain ini.`
                }
              </p>
              ${
                status.locked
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
                  value="${isSetup ? escapeHtml('admin@' + tenant.subdomain + '.mdigi.my.id') : ''}"
                  placeholder="admin@${escapeHtml(tenant.subdomain)}.mdigi.my.id"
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
                ${isSetup ? 'Aktifkan & Masuk Aplikasi' : 'Masuk ke ' + escapeHtml(meta.label)}
              </button>

              ${
                tenant.app_type === 'sekolah'
                  ? `
                <button type="button" id="tl-wali-portal-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-cyan-200 bg-cyan-50/70 text-cyan-900 text-xs font-bold hover:bg-cyan-100/70 transition-colors">
                  <i data-lucide="graduation-cap" class="w-4 h-4 text-cyan-700"></i>
                  Wali Murid? Cek Tagihan SPP via NIS →
                </button>
              `
                  : ''
              }

              <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                ${
                  demoEnabled
                    ? `<button type="button" id="tl-demo-bypass-btn" class="font-semibold text-slate-700 hover:text-emerald-700 underline underline-offset-2">Masuk Mode Demo Tanpa Login</button>`
                    : `<span>Powered by <strong>mdigi.my.id</strong></span>`
                }
                <button type="button" id="tl-back-home" class="font-semibold text-slate-500 hover:text-slate-900">← mdigi.my.id</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `;

    const switchBtn = document.getElementById('tl-switch-subdomain-btn');
    if (switchBtn) switchBtn.addEventListener('click', openSubdomainFinderModal);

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
    ChartRegistry.destroyAll();
    renderSimTopbar();
    const root = document.getElementById('app-root');
    if (!root) return;

    if (STATE.mode === 'landing') {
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
    } else if (STATE.mode === 'tenant-login') {
      renderTenantLogin(root);
    } else {
      const platformCfg = API.getPlatformConfig();
      const activeTenantSession = SESSION.tenantUsers[STATE.tenantId];
      if (!activeTenantSession && platformCfg.demo_public_enabled === false) {
        STATE.mode = 'tenant-login';
        renderTenantLogin(root);
      } else {
        renderTenantWorkspace(root);
      }
    }
    refreshIcons();
  }

  global.BukasApp = {
    state: STATE,
    renderAll,
    openTenantDemo,
    openTenantLogin,
    openPlatformAdmin,
    setActiveTab,
    openSuperAdmin() {
      openPlatformAdmin();
    },
    openLanding() {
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
  function bootstrapApp() {
    if (HAS_BOOTSTRAPPED) return;
    HAS_BOOTSTRAPPED = true;
    try {
      API.init();
      try {
        const params = new URLSearchParams(window.location.search);
        const refParam = (params.get('ref') || '').trim().toUpperCase();
        if (refParam) {
          const matched = API.trackAffiliateClick(refParam);
          if (matched) {
            STATE.activeRefCode = matched.code;
          }
        }
      } catch (e) {}
      resolveRouteFromLocation();
      renderAll();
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
