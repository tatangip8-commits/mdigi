/* ==========================================================================
   mdigi.my.id — cloud-sync.js
   Jembatan Frontend <-> Backend PHP API (/api.php) + MySQL cPanel.
   - Otomatis mendeteksi apakah hosting cPanel (PHP + config-db.php) aktif.
   - Menyimpan Bearer token autentikasi HANYA di memori JS (bukan localStorage).
   - Menyinkronkan pesanan pengunjung, request aplikasi custom, autentikasi
     SuperAdmin/Tenant, dan data transaksi 29 aplikasi ke MySQL secara otomatis.
   - Tetap bekerja mulus di mode pratinjau lokal jika PHP tidak tersedia.
   ========================================================================== */
(function (global) {
  'use strict';

  const API_ENDPOINT = (function () {
    const base = String(global.__MDIGI_APP_BASE__ || '').replace(/\/+$/, '');
    return (base ? base : '') + '/api.php';
  })();

  // Token autentikasi disimpan hanya di memori runtime (aman dari pencurian XSS storage)
  let MODE = 'local'; // 'local' | 'mysql'
  let OWNER_INITIALIZED = false;
  let PLATFORM_TOKEN = '';
  let AFFILIATE_TOKEN = '';
  const TENANT_TOKENS = {};
  let ACTIVE_TENANT_ID = '';
  let IS_HYDRATING = false;
  let SYNC_TIMER = null;
  let PENDING_SYNC_SNAPSHOT = null;
  let SYNC_IN_FLIGHT = false;
  let LAST_SYNC_AT = 0;
  let LAST_SYNC_ERROR = '';
  let AUTH_EXPIRED_NOTIFIED = false;
  let INBOX_CACHE = { orders: [], custom_requests: [], loadedAt: 0 };

  function buildUrl(action, params) {
    const qs = new URLSearchParams();
    qs.set('action', action);
    if (params && typeof params === 'object') {
      Object.keys(params).forEach((k) => {
        if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
          qs.set(k, String(params[k]));
        }
      });
    }
    return `${API_ENDPOINT}?${qs.toString()}`;
  }

  async function apiRequest(action, options) {
    const opts = options || {};
    const method = opts.method || 'GET';
    const headers = { Accept: 'application/json' };
    if (opts.token) {
      headers.Authorization = 'Bearer ' + opts.token;
      headers['X-Mdigi-Token'] = opts.token;
    }
    let body;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 15000;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    const fetchOpts = {
      method,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
    };
    if (controller) fetchOpts.signal = controller.signal;
    if (opts.keepalive && (!body || body.length < 60000)) {
      fetchOpts.keepalive = true;
    }
    try {
      const resp = await fetch(buildUrl(action, opts.params), fetchOpts);
      const ct = resp.headers.get('content-type') || '';
      if (!/application\/json/i.test(ct)) {
        return { ok: false, status: resp.status, nonJson: true };
      }
      const json = await resp.json();
      if (json && typeof json === 'object') {
        json.status = resp.status;
      }
      return json;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  function applyServerStateToLocalCache(serverState, meta) {
    if (!global.API || typeof global.API._read !== 'function') return;
    IS_HYDRATING = true;
    try {
      const localDb = global.API._read();
      let changed = false;

      if (serverState && typeof serverState === 'object') {
        if (serverState.platform_config && typeof serverState.platform_config === 'object') {
          localDb.platform_config = Object.assign({}, localDb.platform_config || {}, serverState.platform_config);
          changed = true;
        }
        if (Array.isArray(serverState.tenants)) {
          localDb.tenants = serverState.tenants;
          changed = true;
        }
        if (Array.isArray(serverState.standalone_licenses)) {
          localDb.standalone_licenses = serverState.standalone_licenses;
          changed = true;
        }
        if (Array.isArray(serverState.affiliates)) {
          localDb.affiliates = serverState.affiliates;
          changed = true;
        }
        if (Array.isArray(serverState.affiliate_commissions)) {
          localDb.affiliate_commissions = serverState.affiliate_commissions;
          changed = true;
        }
        if (serverState.web_analytics && typeof serverState.web_analytics === 'object') {
          localDb.web_analytics = serverState.web_analytics;
          changed = true;
        }
      }

      if (meta && meta.affiliate_settings && typeof meta.affiliate_settings === 'object') {
        const mergedCfg = Object.assign({}, localDb.affiliate_settings || {}, meta.affiliate_settings, {
          subscription_commission_enabled: false,
        });
        localDb.affiliate_settings = mergedCfg;
        const pc = localDb.platform_config || {};
        pc.affiliate_settings = mergedCfg;
        localDb.platform_config = pc;
        changed = true;
      }

      if (meta && meta.platform_settings && typeof meta.platform_settings === 'object') {
        const ps = meta.platform_settings;
        const pc = localDb.platform_config || {};
        if (ps.brand_name) pc.brand_name = ps.brand_name;
        if (ps.owner_name) pc.owner_name = ps.owner_name;
        if (ps.owner_email) pc.owner_email = ps.owner_email;
        if (ps.owner_wa) pc.owner_wa = ps.owner_wa;
        if (ps.office_address) pc.office_address = ps.office_address;
        if (ps.owner_bank !== undefined && ps.owner_bank !== null && ps.owner_bank !== '') pc.owner_bank = ps.owner_bank;
        if (ps.owner_qris_static) pc.owner_qris_static = ps.owner_qris_static;
        pc.subscription_mode = 'voluntary';
        pc.subscription_duration_days = 30;
        pc.price_monthly = 0;
        if (Number(ps.price_buyout) > 0) pc.price_buyout = Number(ps.price_buyout);
        if (Number(ps.warning_days) > 0) pc.warning_days = Number(ps.warning_days);
        if (ps.app_version) pc.app_version = ps.app_version;
        localDb.platform_config = pc;
        changed = true;
      }

      if (meta && meta.owner_initialized !== undefined) {
        OWNER_INITIALIZED = Boolean(meta.owner_initialized);
        const pc = localDb.platform_config || {};
        pc.auth = Object.assign({}, pc.auth || { users: [] }, {
          initialized: OWNER_INITIALIZED,
        });
        localDb.platform_config = pc;
        changed = true;
      }

      if (meta && Array.isArray(meta.releases) && meta.releases.length > 0) {
        const pc = localDb.platform_config || {};
        pc.release_notes = meta.releases.map((r) => {
          let feats = [];
          let fixes = [];
          try {
            feats = typeof r.new_features_json === 'string' ? JSON.parse(r.new_features_json) : Array.isArray(r.new_features_json) ? r.new_features_json : [];
          } catch (e) {}
          try {
            fixes = typeof r.bug_fixes_json === 'string' ? JSON.parse(r.bug_fixes_json) : Array.isArray(r.bug_fixes_json) ? r.bug_fixes_json : [];
          } catch (e) {}
          return {
            version: r.version,
            date: r.release_date,
            title: r.title,
            summary: r.summary || '',
            features: feats,
            fixes: fixes,
          };
        });
        localDb.platform_config = pc;
        changed = true;
      }

      if (meta && Array.isArray(meta.articles) && meta.articles.length > 0) {
        const pc = localDb.platform_config || {};
        pc.articles = meta.articles.map((a) => ({
          id: a.id,
          slug: a.slug,
          title: a.title,
          excerpt: a.excerpt || '',
          content: a.content || '',
          category: a.category || 'umkm',
          related_app: a.related_app || 'toko',
          cover_image: a.cover_image || '',
          author_name: a.author_name || 'Tim Redaksi mdigi.my.id',
          read_time: a.read_time || '5 mnt baca',
          seo_keywords: a.seo_keywords || '',
          published_at: a.published_at || '',
          is_published: a.is_published === undefined ? true : Boolean(Number(a.is_published)),
          updated_at: a.updated_at || '',
        }));
        localDb.platform_config = pc;
        changed = true;
      }

      if (changed && typeof global.API._writeRaw === 'function') {
        global.API._writeRaw(localDb);
      }
    } finally {
      IS_HYDRATING = false;
    }
  }

  function applyTenantDataToLocalCache(tenantId, tenantData) {
    if (!tenantId || !tenantData || typeof tenantData !== 'object' || !global.API) return;
    IS_HYDRATING = true;
    try {
      const db = global.API._read();
      const idx = (db.tenants || []).findIndex((t) => t.id === tenantId);
      if (idx !== -1) {
        db.tenants[idx].data = tenantData;
        if (typeof global.API._writeRaw === 'function') {
          global.API._writeRaw(db);
        }
      }
    } finally {
      IS_HYDRATING = false;
    }
  }

  async function flushPendingSync(useKeepalive) {
    if (MODE !== 'mysql' || IS_HYDRATING || !PENDING_SYNC_SNAPSHOT) return { ok: true, skipped: true };
    if (SYNC_IN_FLIGHT && !useKeepalive) return { ok: true, queued: true };

    const activeTid = ACTIVE_TENANT_ID;
    const hasPlatform = Boolean(PLATFORM_TOKEN);
    const tenantToken = activeTid ? TENANT_TOKENS[activeTid] : '';
    if (!hasPlatform && !tenantToken) {
      PENDING_SYNC_SNAPSHOT = null;
      return { ok: false, reason: 'no_session' };
    }

    const snapshot = PENDING_SYNC_SNAPSHOT;
    PENDING_SYNC_SNAPSHOT = null;
    SYNC_IN_FLIGHT = true;
    try {
      let res = null;
      if (hasPlatform) {
        res = await apiRequest('platform_sync', {
          method: 'POST',
          token: PLATFORM_TOKEN,
          body: { state: snapshot },
          keepalive: Boolean(useKeepalive),
        });
      } else if (activeTid && tenantToken) {
        const tenant = (snapshot.tenants || []).find((t) => t.id === activeTid);
        if (tenant && tenant.data) {
          res = await apiRequest('tenant_sync', {
            method: 'POST',
            token: tenantToken,
            body: { tenant_id: activeTid, tenant_data: tenant.data },
            keepalive: Boolean(useKeepalive),
          });
        }
      }
      if (res && res.ok) {
        LAST_SYNC_AT = Date.now();
        LAST_SYNC_ERROR = '';
        AUTH_EXPIRED_NOTIFIED = false;
        return { ok: true };
      }
      if (res && res.status === 401) {
        LAST_SYNC_ERROR = 'Sesi login berakhir';
        if (hasPlatform) PLATFORM_TOKEN = '';
        else if (activeTid) delete TENANT_TOKENS[activeTid];
        if (!AUTH_EXPIRED_NOTIFIED && global.UI && typeof global.UI.toast === 'function') {
          AUTH_EXPIRED_NOTIFIED = true;
          global.UI.toast('Sesi login berakhir. Silakan login ulang agar perubahan tersimpan ke server.', 'warning');
        }
        return { ok: false, status: 401 };
      }
      // Simpan kembali ke antrean untuk dicoba ulang saat jaringan pulih
      if (!PENDING_SYNC_SNAPSHOT) PENDING_SYNC_SNAPSHOT = snapshot;
      LAST_SYNC_ERROR = (res && res.error) || 'Sinkronisasi tertunda';
      return { ok: false, error: LAST_SYNC_ERROR };
    } catch (e) {
      if (!PENDING_SYNC_SNAPSHOT) PENDING_SYNC_SNAPSHOT = snapshot;
      LAST_SYNC_ERROR = 'Offline / koneksi lambat (otomatis dicoba ulang saat online)';
      return { ok: false, error: LAST_SYNC_ERROR };
    } finally {
      SYNC_IN_FLIGHT = false;
      if (PENDING_SYNC_SNAPSHOT && typeof navigator !== 'undefined' && navigator.onLine !== false && !useKeepalive) {
        if (SYNC_TIMER) clearTimeout(SYNC_TIMER);
        SYNC_TIMER = setTimeout(() => {
          flushPendingSync(false);
        }, 4000);
      }
    }
  }

  function scheduleServerSync(dbSnapshot) {
    if (MODE !== 'mysql' || IS_HYDRATING) return;
    const hasPlatform = Boolean(PLATFORM_TOKEN);
    const activeTid = ACTIVE_TENANT_ID;
    const tenantToken = activeTid ? TENANT_TOKENS[activeTid] : '';
    if (!hasPlatform && !tenantToken) return;

    PENDING_SYNC_SNAPSHOT = dbSnapshot;
    if (SYNC_TIMER) clearTimeout(SYNC_TIMER);
    SYNC_TIMER = setTimeout(() => {
      SYNC_TIMER = null;
      flushPendingSync(false);
    }, 650);
  }

  // Jamin perubahan terakhir tidak hilang saat koneksi kembali online atau tab ditutup/beralih
  if (typeof global.addEventListener === 'function') {
    global.addEventListener('online', () => {
      if (PENDING_SYNC_SNAPSHOT) {
        flushPendingSync(false);
      }
    });
    global.addEventListener('pagehide', () => {
      if (PENDING_SYNC_SNAPSHOT) {
        if (SYNC_TIMER) {
          clearTimeout(SYNC_TIMER);
          SYNC_TIMER = null;
        }
        flushPendingSync(true);
      }
    });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && PENDING_SYNC_SNAPSHOT) {
        if (SYNC_TIMER) {
          clearTimeout(SYNC_TIMER);
          SYNC_TIMER = null;
        }
        flushPendingSync(true);
      }
    });
  }

  function patchApiLayer() {
    const API = global.API;
    if (!API || API.__cloudSyncPatched) return;
    API.__cloudSyncPatched = true;

    const origWrite = API._write.bind(API);
    API._writeRaw = origWrite;
    API._write = function (db) {
      const res = origWrite(db);
      scheduleServerSync(res);
      return res;
    };

    const origClaimPlatform = API.claimPlatformOwner.bind(API);
    API.claimPlatformOwner = async function ({ username, name, password }) {
      if (MODE !== 'mysql') {
        return origClaimPlatform({ username, name, password });
      }
      try {
        const res = await apiRequest('platform_claim', {
          method: 'POST',
          body: { username, name, password },
        });
        if (!res || !res.ok) {
          if (res && res.status === 409) {
            OWNER_INITIALIZED = true;
            const db = API._read();
            if (!db.platform_config) db.platform_config = {};
            db.platform_config.auth = Object.assign({}, db.platform_config.auth || { users: [] }, { initialized: true });
            API._writeRaw(db);
            return { error: res.error || 'Akun Owner sudah diaktifkan. Silakan masuk di halaman Login.', alreadyInitialized: true };
          }
          return { error: (res && res.error) || 'Gagal mengaktifkan akun Owner di server.' };
        }
        PLATFORM_TOKEN = res.token || '';
        OWNER_INITIALIZED = true;
        const db = API._read();
        if (!db.platform_config) db.platform_config = {};
        db.platform_config.auth = { initialized: true, users: [res.user] };
        API._writeRaw(db);
        // Push initial clean state ke MySQL agar tersinkronisasi
        scheduleServerSync(db);
        await CloudSync.fetchAdminInbox();
        return { ok: true, user: res.user };
      } catch (e) {
        return { error: 'Koneksi ke server database gagal. Periksa jaringan Anda.' };
      }
    };

    const origAuthPlatform = API.authenticatePlatform.bind(API);
    API.authenticatePlatform = async function (username, password) {
      if (MODE !== 'mysql') {
        return origAuthPlatform(username, password);
      }
      try {
        const res = await apiRequest('platform_login', {
          method: 'POST',
          body: { username, password },
        });
        if (!res || !res.ok) {
          return { error: (res && res.error) || 'Username atau kata sandi tidak sesuai.' };
        }
        PLATFORM_TOKEN = res.token || '';
        OWNER_INITIALIZED = true;
        const st = await apiRequest('platform_state', { method: 'GET', token: PLATFORM_TOKEN });
        if (st && st.ok) {
          if (st.state) {
            applyServerStateToLocalCache(st.state, { owner_initialized: true });
          } else {
            applyServerStateToLocalCache(null, { owner_initialized: true });
          }
          INBOX_CACHE = {
            orders: Array.isArray(st.orders) ? st.orders : [],
            custom_requests: Array.isArray(st.custom_requests) ? st.custom_requests : [],
            loadedAt: Date.now(),
          };
        }
        return { ok: true, user: res.user };
      } catch (e) {
        return { error: 'Gagal menghubungi server login database.' };
      }
    };

    const origClaimTenant = API.claimTenantAdmin.bind(API);
    API.claimTenantAdmin = async function (tenantId, { username, name, password }) {
      if (MODE !== 'mysql') {
        return origClaimTenant(tenantId, { username, name, password });
      }
      try {
        const tenant = API.getTenant(tenantId);
        const role =
          (global.BUKAS_CONFIG &&
            global.BUKAS_CONFIG.appRoles &&
            tenant &&
            global.BUKAS_CONFIG.appRoles[tenant.app_type] &&
            global.BUKAS_CONFIG.appRoles[tenant.app_type][0] &&
            global.BUKAS_CONFIG.appRoles[tenant.app_type][0].id) ||
          'admin';
        const res = await apiRequest('tenant_claim', {
          method: 'POST',
          body: {
            tenant_id: tenantId,
            username,
            name,
            password,
            role,
            subdomain: (tenant && tenant.subdomain) || tenantId,
            tenant_name: (tenant && tenant.name) || name,
            app_type: (tenant && tenant.app_type) || 'toko',
          },
        });
        if (!res || !res.ok) {
          return { error: (res && res.error) || 'Gagal mengaktifkan akun usaha di server.' };
        }
        TENANT_TOKENS[tenantId] = res.token || '';
        ACTIVE_TENANT_ID = tenantId;
        const db = API._read();
        const tObj = (db.tenants || []).find((t) => t.id === tenantId);
        if (tObj) {
          const nextAuth = { initialized: true, users: [res.user] };
          tObj.auth = nextAuth;
          if (!tObj.settings || typeof tObj.settings !== 'object') tObj.settings = {};
          tObj.settings.auth = nextAuth;
          API._writeRaw(db);
          scheduleServerSync(db);
        }
        return { ok: true, user: res.user };
      } catch (e) {
        return { error: 'Gagal menghubungi server database.' };
      }
    };

    const origAuthTenant = API.authenticateTenant.bind(API);
    API.authenticateTenant = async function (tenantId, username, password) {
      if (MODE !== 'mysql') {
        return origAuthTenant(tenantId, username, password);
      }
      try {
        const res = await apiRequest('tenant_login', {
          method: 'POST',
          body: { tenant_id: tenantId, username, password },
        });
        if (!res || !res.ok) {
          return { error: (res && res.error) || 'Username atau kata sandi tidak sesuai.' };
        }
        TENANT_TOKENS[tenantId] = res.token || '';
        ACTIVE_TENANT_ID = tenantId;
        if (res.tenant_data) {
          applyTenantDataToLocalCache(tenantId, res.tenant_data);
        }
        if (Array.isArray(res.tenant_users)) {
          const db = API._read();
          const tObj = (db.tenants || []).find((t) => t.id === tenantId);
          if (tObj) {
            const nextAuth = { initialized: true, users: res.tenant_users };
            tObj.auth = nextAuth;
            if (!tObj.settings || typeof tObj.settings !== 'object') tObj.settings = {};
            tObj.settings.auth = nextAuth;
            API._writeRaw(db);
          }
        }
        return { ok: true, user: res.user };
      } catch (e) {
        return { error: 'Gagal menghubungi server login database.' };
      }
    };

    const origCreatePlatformUser = API.createPlatformUser.bind(API);
    API.createPlatformUser = async function ({ username, name, role, password }) {
      if (MODE !== 'mysql') {
        return origCreatePlatformUser({ username, name, role, password });
      }
      if (!PLATFORM_TOKEN) {
        return { error: 'Sesi Owner diperlukan. Silakan login kembali di /admin.' };
      }
      try {
        const res = await apiRequest('platform_user_create', {
          method: 'POST',
          token: PLATFORM_TOKEN,
          body: { username, name, role, password },
        });
        if (!res || !res.ok) {
          return { error: (res && res.error) || 'Gagal menambah akun staf platform di server.' };
        }
        const db = API._read();
        if (!db.platform_config) db.platform_config = {};
        if (!db.platform_config.auth || !Array.isArray(db.platform_config.auth.users)) {
          db.platform_config.auth = { initialized: true, users: [] };
        }
        db.platform_config.auth.users.push(res.user);
        db.platform_config.auth.initialized = true;
        API._writeRaw(db);
        return { ok: true, user: res.user };
      } catch (e) {
        return { error: 'Gagal menghubungi server database.' };
      }
    };

    const origDeletePlatformUser = API.deletePlatformUser.bind(API);
    API.deletePlatformUser = async function (userId) {
      if (MODE !== 'mysql') {
        return origDeletePlatformUser(userId);
      }
      if (!PLATFORM_TOKEN) {
        return { error: 'Sesi Owner diperlukan. Silakan login kembali di /admin.' };
      }
      try {
        const res = await apiRequest('platform_user_delete', {
          method: 'POST',
          token: PLATFORM_TOKEN,
          body: { user_id: userId },
        });
        if (!res || !res.ok) {
          return { error: (res && res.error) || 'Gagal menghapus akun platform di server.' };
        }
        const db = API._read();
        if (db.platform_config && db.platform_config.auth && Array.isArray(db.platform_config.auth.users)) {
          db.platform_config.auth.users = db.platform_config.auth.users.filter((u) => u.id !== userId);
          API._writeRaw(db);
        }
        return { ok: true };
      } catch (e) {
        return { error: 'Gagal menghubungi server database.' };
      }
    };

    const origCreateTenantUser = API.createTenantUser.bind(API);
    API.createTenantUser = async function (tenantId, { username, name, role, password }) {
      if (MODE !== 'mysql') {
        return origCreateTenantUser(tenantId, { username, name, role, password });
      }
      const token = TENANT_TOKENS[tenantId] || PLATFORM_TOKEN;
      if (!token) {
        return { error: 'Sesi login diperlukan untuk menambah akun staf usaha.' };
      }
      try {
        const res = await apiRequest('tenant_user_create', {
          method: 'POST',
          token,
          body: { tenant_id: tenantId, username, name, role, password },
        });
        if (!res || !res.ok) {
          return { error: (res && res.error) || 'Gagal menambah akun staf di server.' };
        }
        const db = API._read();
        const tObj = (db.tenants || []).find((t) => t.id === tenantId);
        if (tObj) {
          if (!tObj.settings || typeof tObj.settings !== 'object') tObj.settings = {};
          const curUsers = (tObj.settings.auth && Array.isArray(tObj.settings.auth.users))
            ? tObj.settings.auth.users.slice()
            : (tObj.auth && Array.isArray(tObj.auth.users))
              ? tObj.auth.users.slice()
              : [];
          curUsers.push(res.user);
          const nextAuth = { initialized: true, users: curUsers };
          tObj.auth = nextAuth;
          tObj.settings.auth = nextAuth;
          API._writeRaw(db);
        }
        return { ok: true, user: res.user };
      } catch (e) {
        return { error: 'Gagal menghubungi server database.' };
      }
    };

    const origDeleteTenantUser = API.deleteTenantUser.bind(API);
    API.deleteTenantUser = async function (tenantId, userId) {
      if (MODE !== 'mysql') {
        return origDeleteTenantUser(tenantId, userId);
      }
      const token = TENANT_TOKENS[tenantId] || PLATFORM_TOKEN;
      if (!token) {
        return { error: 'Sesi login diperlukan untuk menghapus akun staf usaha.' };
      }
      try {
        const res = await apiRequest('tenant_user_delete', {
          method: 'POST',
          token,
          body: { tenant_id: tenantId, user_id: userId },
        });
        if (!res || !res.ok) {
          return { error: (res && res.error) || 'Gagal menghapus akun staf di server.' };
        }
        const db = API._read();
        const tObj = (db.tenants || []).find((t) => t.id === tenantId);
        if (tObj) {
          const curUsers = (tObj.settings && tObj.settings.auth && Array.isArray(tObj.settings.auth.users))
            ? tObj.settings.auth.users
            : (tObj.auth && Array.isArray(tObj.auth.users))
              ? tObj.auth.users
              : [];
          const nextUsers = curUsers.filter((u) => u.id !== userId);
          const nextAuth = { initialized: nextUsers.length > 0, users: nextUsers };
          tObj.auth = nextAuth;
          if (!tObj.settings || typeof tObj.settings !== 'object') tObj.settings = {};
          tObj.settings.auth = nextAuth;
          API._writeRaw(db);
        }
        return { ok: true };
      } catch (e) {
        return { error: 'Gagal menghubungi server database.' };
      }
    };
  }

  const CloudSync = {
    getMode() {
      return MODE;
    },

    isMySQLActive() {
      return MODE === 'mysql';
    },

    isOwnerInitialized() {
      return OWNER_INITIALIZED;
    },

    setActiveTenant(tenantId) {
      ACTIVE_TENANT_ID = tenantId || '';
    },

    getInboxCache() {
      return INBOX_CACHE;
    },

    getSyncStatus() {
      return {
        mode: MODE,
        pending: Boolean(PENDING_SYNC_SNAPSHOT),
        inFlight: SYNC_IN_FLIGHT,
        lastSyncedAt: LAST_SYNC_AT,
        lastError: LAST_SYNC_ERROR,
      };
    },

    async flushNow() {
      if (SYNC_TIMER) {
        clearTimeout(SYNC_TIMER);
        SYNC_TIMER = null;
      }
      return flushPendingSync(false);
    },

    async bootstrap() {
      patchApiLayer();
      // Pastikan tidak ada sisa data lama di localStorage
      try {
        if (global.localStorage) {
          const keep = new Set(['mdigi_theme_v1', 'mdigi_sa_wl_ecdsa_vault_v1', 'mdigi_wl_ref']);
          const toDelete = [];
          for (let i = 0; i < global.localStorage.length; i += 1) {
            const k = global.localStorage.key(i);
            if (k && !keep.has(k) && !k.startsWith('mdigi_standalone_active_key_') && /^(bukas_|mdigi_)/i.test(k)) toDelete.push(k);
          }
          toDelete.forEach((k) => global.localStorage.removeItem(k));
        }
      } catch (e) {}
      try {
        const health = await apiRequest('health', { method: 'GET' });
        if (!health || health.nonJson || !health.ok || health.mode !== 'mysql') {
          MODE = 'local';
          return { mode: 'local' };
        }
        MODE = 'mysql';
        const boot = await apiRequest('bootstrap', { method: 'GET' });
        if (boot && boot.ok) {
          OWNER_INITIALIZED = Boolean(boot.owner_initialized);
          applyServerStateToLocalCache(boot.state, boot);
        }
        return { mode: 'mysql', ownerInitialized: OWNER_INITIALIZED };
      } catch (e) {
        MODE = 'local';
        return { mode: 'local' };
      }
    },

    async resetCleanServer() {
      if (SYNC_TIMER) {
        clearTimeout(SYNC_TIMER);
        SYNC_TIMER = null;
      }
      if (MODE !== 'mysql') {
        INBOX_CACHE = { orders: [], custom_requests: [], loadedAt: Date.now() };
        return { ok: true, mode: 'local' };
      }
      if (!PLATFORM_TOKEN) {
        return { ok: false, error: 'Sesi login Owner sudah habis. Silakan muat ulang dan login kembali di /admin.' };
      }
      try {
        const res = await apiRequest('platform_reset_clean', {
          method: 'POST',
          token: PLATFORM_TOKEN,
          body: { confirm: true },
        });
        if (res && res.ok) {
          INBOX_CACHE = { orders: [], custom_requests: [], loadedAt: Date.now() };
          return { ok: true, mode: 'mysql' };
        }
        // Fallback otomatis jika file api.php di cPanel belum diperbarui (404 Endpoint tidak ditemukan):
        // gunakan endpoint platform_sync yang sudah tersedia untuk menyimpan state kosong 0 / Rp 0.
        if (res && res.status === 404 && global.API && typeof global.API._read === 'function') {
          const curDb = global.API._read();
          const cleanPayload = {
            platform_config: (curDb && curDb.platform_config) || {},
            tenants: [],
            standalone_licenses: [],
            web_analytics: {
              total_visits: 0,
              total_unique: 0,
              daily: [],
              sources: { direct: 0, search: 0, social: 0, referral: 0 },
              devices: { mobile: 0, desktop: 0, tablet: 0 },
              pages: [],
              recent_visits: [],
            },
          };
          const syncRes = await apiRequest('platform_sync', {
            method: 'POST',
            token: PLATFORM_TOKEN,
            body: { state: cleanPayload },
          });
          if (syncRes && syncRes.ok) {
            INBOX_CACHE = { orders: [], custom_requests: [], loadedAt: Date.now() };
            return { ok: true, mode: 'mysql', fallback: 'platform_sync' };
          }
        }
        return {
          ok: false,
          error: (res && res.error) || (res && res.nonJson ? 'Respons server tidak valid (periksa api.php di cPanel).' : 'Gagal mengosongkan database server.'),
        };
      } catch (e) {
        return { ok: false, error: 'Koneksi ke server database gagal.' };
      }
    },

    async submitOrder(payload) {
      const localCode = 'ORD-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
      const baseAmount = Math.max(0, Math.round(Number(payload && (payload.base_amount != null ? payload.base_amount : payload.amount)) || 0));
      const pickLocalUniqueCode = (base, preferred) => {
        if (base <= 0) return 0;
        const usedTotals = new Set();
        const cutoff = Date.now() - 48 * 3600 * 1000;
        (INBOX_CACHE.orders || []).forEach((o) => {
          if (!o || (o.status !== 'baru' && o.status !== 'menunggu_bayar')) return;
          const ts = o.created_at ? Date.parse(o.created_at) : Date.now();
          if (!Number.isNaN(ts) && ts < cutoff) return;
          const amt = Number(o.amount) || 0;
          if (amt > 0) usedTotals.add(amt);
        });
        const pref = Math.round(Number(preferred) || 0);
        if (pref >= 101 && pref <= 999 && !usedTotals.has(base + pref)) return pref;
        for (let i = 0; i < 40; i += 1) {
          const cand = 101 + Math.floor(Math.random() * 899);
          if (!usedTotals.has(base + cand)) return cand;
        }
        const offset = Math.floor(Math.random() * 899);
        for (let i = 0; i < 899; i += 1) {
          const cand = 101 + ((offset + i) % 899);
          if (!usedTotals.has(base + cand)) return cand;
        }
        return 101 + Math.floor(Math.random() * 899);
      };

      if (MODE !== 'mysql') {
        const uniqueCode = pickLocalUniqueCode(baseAmount, payload && payload.unique_code);
        const totalAmount = baseAmount + uniqueCode;
        const rec = Object.assign(
          { id: 'ord-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), order_code: localCode, status: 'baru', created_at: new Date().toISOString() },
          payload,
          { base_amount: baseAmount, unique_code: uniqueCode, amount: totalAmount }
        );
        INBOX_CACHE.orders = [rec].concat(INBOX_CACHE.orders || []);
        return {
          ok: true,
          id: rec.id,
          order_code: localCode,
          base_amount: baseAmount,
          unique_code: uniqueCode,
          total_amount: totalAmount,
          mode: 'local',
        };
      }
      try {
        const res = await apiRequest('submit_order', {
          method: 'POST',
          body: Object.assign({}, payload, { base_amount: baseAmount, amount: baseAmount }),
        });
        if (res && res.ok) {
          const uniqueCode = Math.max(0, Math.round(Number(res.unique_code) || 0));
          const respBase = Math.max(0, Math.round(Number(res.base_amount != null ? res.base_amount : baseAmount) || 0));
          const totalAmount = Math.max(0, Math.round(Number(res.total_amount != null ? res.total_amount : respBase + uniqueCode) || 0));
          return {
            ok: true,
            id: res.id,
            order_code: res.order_code,
            base_amount: respBase,
            unique_code: uniqueCode,
            total_amount: totalAmount,
            mode: 'mysql',
          };
        }
        const fallbackCode = pickLocalUniqueCode(baseAmount, payload && payload.unique_code);
        return {
          ok: false,
          order_code: localCode,
          base_amount: baseAmount,
          unique_code: fallbackCode,
          total_amount: baseAmount + fallbackCode,
          error: (res && res.error) || 'Gagal menyimpan pesanan.',
        };
      } catch (e) {
        const fallbackCode = pickLocalUniqueCode(baseAmount, payload && payload.unique_code);
        return {
          ok: false,
          order_code: localCode,
          base_amount: baseAmount,
          unique_code: fallbackCode,
          total_amount: baseAmount + fallbackCode,
          error: 'Koneksi bermasalah.',
        };
      }
    },

    async submitCustomRequest(payload) {
      if (MODE !== 'mysql') {
        const rec = Object.assign({ id: 'creq-' + Date.now(), status: 'baru', created_at: new Date().toISOString() }, payload);
        INBOX_CACHE.custom_requests = [rec].concat(INBOX_CACHE.custom_requests || []);
        return { ok: true, mode: 'local' };
      }
      try {
        const res = await apiRequest('submit_custom_request', {
          method: 'POST',
          body: payload,
        });
        return res && res.ok ? { ok: true, id: res.id, mode: 'mysql' } : { ok: false, error: (res && res.error) || 'Gagal mengirim request.' };
      } catch (e) {
        return { ok: false, error: 'Koneksi bermasalah.' };
      }
    },

    async submitAffiliateApplication(payload) {
      return this.registerAffiliate(payload);
    },

    async registerAffiliate(payload) {
      if (MODE !== 'mysql') {
        if (global.API && typeof global.API.registerAffiliateLocal === 'function') {
          return global.API.registerAffiliateLocal(payload);
        }
        return { ok: false, error: 'Layanan pendaftaran affiliate belum siap.' };
      }
      try {
        const res = await apiRequest('affiliate_register', {
          method: 'POST',
          body: payload,
        });
        if (res && res.ok) {
          return { ok: true, affiliate: res.affiliate, status: res.status || (res.affiliate && res.affiliate.status) || 'pending', mode: 'mysql' };
        }
        return { ok: false, error: (res && res.error) || 'Gagal mendaftarkan akun affiliate.' };
      } catch (e) {
        return { ok: false, error: 'Koneksi ke server bermasalah.' };
      }
    },

    async trackAffiliateClick(code) {
      const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20);
      if (!clean || clean.length < 3) return { ok: false };
      if (MODE !== 'mysql') {
        if (global.API && typeof global.API.trackAffiliateClick === 'function') {
          global.API.trackAffiliateClick(clean);
        }
        return { ok: true, mode: 'local' };
      }
      try {
        return await apiRequest('affiliate_track_click', {
          method: 'POST',
          body: { code: clean },
        });
      } catch (e) {
        return { ok: false };
      }
    },

    hasAffiliateSession() {
      return Boolean(AFFILIATE_TOKEN);
    },

    async loginAffiliate(identifier, password) {
      if (MODE !== 'mysql') {
        if (global.API && typeof global.API.authenticateAffiliateLocal === 'function') {
          const res = await global.API.authenticateAffiliateLocal(identifier, password);
          if (res && res.ok) {
            AFFILIATE_TOKEN = 'local-' + (res.affiliate && res.affiliate.id ? res.affiliate.id : Date.now());
            return { ok: true, affiliate: res.affiliate, mode: 'local' };
          }
          return res || { ok: false, error: 'Login gagal.' };
        }
        return { ok: false, error: 'Modul autentikasi affiliate belum tersedia.' };
      }
      try {
        const res = await apiRequest('affiliate_login', {
          method: 'POST',
          body: { username: identifier, password },
        });
        if (res && res.ok && res.token) {
          AFFILIATE_TOKEN = res.token;
          return { ok: true, affiliate: res.affiliate, mode: 'mysql' };
        }
        return { ok: false, error: (res && res.error) || 'Username atau kata sandi affiliate tidak sesuai.' };
      } catch (e) {
        return { ok: false, error: 'Gagal menghubungi server login.' };
      }
    },

    async logoutAffiliate() {
      const tok = AFFILIATE_TOKEN;
      AFFILIATE_TOKEN = '';
      if (MODE === 'mysql' && tok) {
        try {
          await apiRequest('affiliate_logout', { method: 'POST', token: tok });
        } catch (e) {}
      }
    },

    async fetchAffiliateDashboard(localAffiliate) {
      if (MODE !== 'mysql') {
        const db = global.API ? global.API._read() : {};
        const list = (db && db.affiliates) || [];
        const aff = (localAffiliate && list.find((a) => a.id === localAffiliate.id)) || localAffiliate || null;
        if (!aff) return { ok: false, error: 'Sesi affiliator tidak ditemukan.' };
        const safeAff = Object.assign({}, aff);
        delete safeAff.password_hash;
        delete safeAff.password_salt;
        const affCode = String(safeAff.code || '').toUpperCase();
        const commissions = global.API && typeof global.API.getCommissionsByAffiliate === 'function'
          ? global.API.getCommissionsByAffiliate(safeAff.id, affCode)
          : [];
        const orders = (INBOX_CACHE.orders || [])
          .filter((o) => o && o.order_type === 'buyout' && String(o.referred_code || '').toUpperCase() === affCode)
          .map((o) => {
            const copy = Object.assign({}, o);
            const digits = String(copy.customer_wa || '').replace(/[^0-9]/g, '');
            copy.customer_wa_masked = digits.length > 6 ? digits.slice(0, 4) + '***' + digits.slice(-3) : digits;
            delete copy.customer_wa;
            return copy;
          });
        const pendingAmount = commissions.filter((c) => c.status !== 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
        const paidAmount = commissions.filter((c) => c.status === 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
        return {
          ok: true,
          affiliate: safeAff,
          affiliate_settings: global.API ? global.API.getAffiliateSettings() : {},
          stats: {
            clicks: Number(safeAff.clicks) || 0,
            orders_count: orders.length,
            sales_count: commissions.length,
            pending_amount: pendingAmount,
            paid_amount: paidAmount,
          },
          commissions,
          orders,
          mode: 'local',
        };
      }
      if (!AFFILIATE_TOKEN) {
        return { ok: false, status: 401, error: 'Sesi login affiliator diperlukan.' };
      }
      try {
        const res = await apiRequest('affiliate_dashboard', {
          method: 'GET',
          token: AFFILIATE_TOKEN,
        });
        if (res && res.status === 401) AFFILIATE_TOKEN = '';
        return res || { ok: false, error: 'Gagal memuat data dasbor affiliator.' };
      } catch (e) {
        return { ok: false, error: 'Koneksi ke server bermasalah.' };
      }
    },

    async updateAffiliateProfile(payload, localAffiliateId) {
      if (MODE !== 'mysql') {
        if (!global.API || !localAffiliateId || typeof global.API.updateAffiliateProfileLocal !== 'function') {
          return { ok: false, error: 'Akun tidak ditemukan.' };
        }
        return global.API.updateAffiliateProfileLocal(localAffiliateId, payload);
      }
      if (!AFFILIATE_TOKEN) return { ok: false, status: 401, error: 'Sesi login berakhir.' };
      try {
        return await apiRequest('affiliate_update_profile', {
          method: 'POST',
          token: AFFILIATE_TOKEN,
          body: payload,
        });
      } catch (e) {
        return { ok: false, error: 'Gagal menyimpan perubahan profil.' };
      }
    },

    async updateAffiliateAccountStatus(id, status) {
      if (MODE !== 'mysql' || !PLATFORM_TOKEN) {
        return { ok: true, mode: 'local' };
      }
      try {
        return await apiRequest('admin_affiliate_status', {
          method: 'POST',
          token: PLATFORM_TOKEN,
          body: { id, status },
        });
      } catch (e) {
        return { ok: false, error: 'Gagal memperbarui status di server.' };
      }
    },

    async fetchAdminInbox() {
      if (MODE !== 'mysql' || !PLATFORM_TOKEN) {
        return INBOX_CACHE;
      }
      try {
        const st = await apiRequest('platform_state', { method: 'GET', token: PLATFORM_TOKEN });
        if (st && st.ok) {
          INBOX_CACHE = {
            orders: Array.isArray(st.orders) ? st.orders : [],
            custom_requests: Array.isArray(st.custom_requests) ? st.custom_requests : [],
            loadedAt: Date.now(),
          };
        }
      } catch (e) {}
      return INBOX_CACHE;
    },

    async updateOrderStatus(kind, id, status) {
      if (MODE !== 'mysql' || !PLATFORM_TOKEN) {
        const listKey = kind === 'custom_request' ? 'custom_requests' : 'orders';
        INBOX_CACHE[listKey] = (INBOX_CACHE[listKey] || []).map((item) =>
          item.id === id ? Object.assign({}, item, { status }) : item
        );
        return { ok: true };
      }
      try {
        const res = await apiRequest('admin_order_status', {
          method: 'POST',
          token: PLATFORM_TOKEN,
          body: { kind, id, status },
        });
        if (res && res.ok) {
          await this.fetchAdminInbox();
          return { ok: true };
        }
        return { ok: false, error: (res && res.error) || 'Gagal mengubah status.' };
      } catch (e) {
        return { ok: false, error: 'Koneksi ke server gagal.' };
      }
    },

    async logoutPlatform() {
      const tok = PLATFORM_TOKEN;
      PLATFORM_TOKEN = '';
      if (MODE === 'mysql' && tok) {
        try {
          await apiRequest('platform_logout', { method: 'POST', token: tok });
        } catch (e) {}
      }
    },

    async logoutTenant(tenantId) {
      const tok = tenantId ? TENANT_TOKENS[tenantId] : '';
      if (tenantId) delete TENANT_TOKENS[tenantId];
      if (ACTIVE_TENANT_ID === tenantId) ACTIVE_TENANT_ID = '';
      if (MODE === 'mysql' && tok) {
        try {
          await apiRequest('tenant_logout', { method: 'POST', token: tok });
        } catch (e) {}
      }
    },

    async callMikrotik(tenantId, payload) {
      const tok = PLATFORM_TOKEN || (tenantId ? TENANT_TOKENS[tenantId] : '') || '';
      if (MODE !== 'mysql' || !tok) {
        return {
          ok: false,
          fallback_local: true,
          error: MODE !== 'mysql'
            ? 'Mode demo/lokal aktif — eksekusi langsung RouterOS REST API memerlukan server hosting aktif (gunakan Script Winbox).'
            : 'Sesi login server diperlukan untuk koneksi langsung ke MikroTik.',
        };
      }
      try {
        const res = await apiRequest('mikrotik_proxy', {
          method: 'POST',
          token: tok,
          body: Object.assign({ tenant_id: tenantId }, payload || {}),
        });
        return res || { ok: false, error: 'Respons kosong dari proxy MikroTik.' };
      } catch (e) {
        return { ok: false, error: 'Gagal menghubungi server proxy MikroTik.' };
      }
    },
  };

  patchApiLayer();
  global.CloudSync = CloudSync;
})(window);
