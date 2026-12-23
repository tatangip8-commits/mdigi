/* ==========================================================================
   mdigi.my.id — app-affiliate.js
   Program Affiliate Khusus Penjualan Lisensi White-Label:
   1. Portal Publik (/affiliate): Formulir Pendaftaran + Login Affiliator
   2. Dasbor Affiliator: KPI, Link Generator 36 App, Template WA, Komisi,
      Riwayat Pesanan (WA tersamarkan), Edit Profil/Rekening/Password
   3. Tab SuperAdmin Owner: Pengaturan Komisi WL, Kelola Mitra, Pencairan
   ========================================================================== */
(function (global) {
  'use strict';

  const UI_STATE = {
    adminFilter: 'all', // 'all' | 'pending' | 'active' | 'inactive'
    adminSearch: '',
    adminCommFilter: 'all', // 'all' | 'pending' | 'paid'
    showSettings: false,
    dashCache: null,
    dashLoading: false,
    dashError: '',
    activeDashTab: 'overview',
    selectedPromoApp: 'toko',
    registerSuccess: null,
  };

  function esc(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRp(n) {
    const num = Math.round(Number(n) || 0);
    return 'Rp ' + num.toLocaleString('id-ID');
  }

  function sanitizeCode(raw) {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '')
      .slice(0, 20);
  }

  function getBaseOrigin() {
    if (typeof global.location === 'undefined' || !global.location.origin) {
      return 'https://mdigi.my.id';
    }
    const base = String(global.__MDIGI_APP_BASE__ || '').replace(/\/+$/, '');
    return global.location.origin + base;
  }

  function buildRefLink(code, appKey) {
    const cleanCode = sanitizeCode(code);
    const origin = getBaseOrigin();
    if (!cleanCode) return origin + '/?mode=buyout';
    if (appKey && appKey !== '__catalog__') {
      return `${origin}/?ref=${encodeURIComponent(cleanCode)}&app=${encodeURIComponent(appKey)}&mode=buyout`;
    }
    return `${origin}/?ref=${encodeURIComponent(cleanCode)}&mode=buyout`;
  }

  function copyText(text, label) {
    const done = () => {
      if (global.UI && typeof global.UI.toast === 'function') {
        global.UI.toast(`${label || 'Teks'} berhasil disalin!`, 'success');
      }
    };
    if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
      global.navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (done) done();
    } catch (e) {}
  }

  function refreshIcons() {
    if (global.lucide && typeof global.lucide.createIcons === 'function') {
      try {
        global.lucide.createIcons();
      } catch (e) {}
    }
  }

  function getStatusMeta(status) {
    if (status === 'active') {
      return {
        label: 'Aktif',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dot: 'bg-emerald-500',
      };
    }
    if (status === 'inactive') {
      return {
        label: 'Nonaktif',
        cls: 'bg-slate-100 text-slate-600 border-slate-200',
        dot: 'bg-slate-400',
      };
    }
    return {
      label: 'Menunggu Persetujuan',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      dot: 'bg-amber-500',
    };
  }

  function getOrderStatusLabel(status) {
    const map = {
      baru: { label: 'Baru', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
      menunggu_bayar: { label: 'Menunggu Bayar', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
      lunas: { label: 'Lunas', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      aktif: { label: 'Lisensi Aktif', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      batal: { label: 'Batal', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
    };
    return map[status] || { label: String(status || 'Baru'), cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }

  function formatWaDigits(raw) {
    let d = String(raw || '').replace(/[^0-9]/g, '');
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    return d;
  }

  function getCommissionSummaryText(aset, affOverride) {
    if (!aset || aset.whitelabel_commission_enabled === false) return 'Sedang nonaktif';
    const type =
      affOverride && (affOverride.whitelabel_commission_type === 'percent' || affOverride.whitelabel_commission_type === 'flat')
        ? affOverride.whitelabel_commission_type
        : aset.whitelabel_commission_type === 'flat'
          ? 'flat'
          : 'percent';
    const pct =
      affOverride && Number(affOverride.whitelabel_commission_pct) > 0
        ? Number(affOverride.whitelabel_commission_pct)
        : Number(aset.whitelabel_commission_pct) || 15;
    const flat =
      affOverride && Number(affOverride.whitelabel_commission_flat) > 0
        ? Number(affOverride.whitelabel_commission_flat)
        : Number(aset.whitelabel_commission_flat) || 30000;
    return type === 'flat' ? `${formatRp(flat)} / lisensi terjual` : `${pct}% / lisensi terjual`;
  }

  function buildPromoMessage(affCode, appKey, priceSample) {
    const meta = (global.BUKAS_CONFIG && global.BUKAS_CONFIG.appMeta) || {};
    const appLabel = appKey && appKey !== '__catalog__' && meta[appKey] ? meta[appKey].label : '36 Aplikasi Bisnis & Lembaga';
    const link = buildRefLink(affCode, appKey);
    const priceText = priceSample > 0 ? `mulai ${formatRp(priceSample)}` : 'harga terjangkau';
    return (
      `Halo! Butuh aplikasi *${appLabel}* dengan *nama brand & domain sendiri* (Lisensi White-Label Beli Putus)?\n\n` +
      `✅ Sekali bayar ${priceText}, tanpa biaya bulanan wajib\n` +
      `✅ Full White-Label (logo & nama usaha sendiri)\n` +
      `✅ Support instalasi di hosting/cPanel & MySQL\n` +
      `✅ 100% kode & lisensi resmi mdigi.my.id\n\n` +
      `Lihat demo & pesan langsung melalui tautan ini:\n${link}\n` +
      `Kode Referral: *${sanitizeCode(affCode)}*`
    );
  }

  /* ========================================================================
     1. PORTAL PUBLIK (/affiliate) — PENDAFTARAN & LOGIN AFFILIATOR
     ======================================================================== */
  function renderAffiliatePortal(root, opts) {
    if (!root) return;
    const options = opts || {};
    const sessionUser = options.sessionUser || null;
    if (sessionUser) {
      renderAffiliateDashboard(root, options);
      return;
    }

    const API = global.API;
    const platform = API && typeof API.getPlatformConfig === 'function' ? API.getPlatformConfig() : {};
    const aset = API && typeof API.getAffiliateSettings === 'function' ? API.getAffiliateSettings() : {};
    const activeTab = options.activeTab === 'login' ? 'login' : 'register';
    const basePrice = Math.max(199000, Number(platform.price_buyout) || 199000);
    const estCommission =
      aset.whitelabel_commission_type === 'flat'
        ? Number(aset.whitelabel_commission_flat) || 30000
        : Math.round((basePrice * (Number(aset.whitelabel_commission_pct) || 15)) / 100);
    const commText = getCommissionSummaryText(aset);
    const cookieDays = Number(aset.cookie_days) || 30;
    const ownerWa = formatWaDigits(platform.owner_wa || (global.BUKAS_CONFIG && global.BUKAS_CONFIG.ownerWa) || '6285946000019');

    root.innerHTML = `
      <div class="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <!-- Top Bar -->
        <header class="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
          <div class="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <button type="button" id="aff-back-home-btn" class="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 hover:bg-emerald-700 transition" title="Kembali ke Beranda">
                <i data-lucide="arrow-left" class="w-4 h-4"></i>
              </button>
              <div class="min-w-0">
                <div class="font-display font-bold text-sm sm:text-base text-slate-900 leading-tight break-words">Program Affiliate White-Label</div>
                <div class="text-[11px] text-slate-500 leading-tight">${esc(platform.brand_name || 'mdigi.my.id')}</div>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" data-aff-switch-tab="register" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${activeTab === 'register' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">Daftar</button>
              <button type="button" data-aff-switch-tab="login" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${activeTab === 'login' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">Login</button>
            </div>
          </div>
        </header>

        <main class="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <!-- Left: Hero & Skema Komisi -->
            <div class="lg:col-span-5 space-y-5">
              <div class="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white p-6 sm:p-7 shadow-lg">
                <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold mb-4">
                  <i data-lucide="key-round" class="w-3.5 h-3.5"></i>
                  Khusus Lisensi White-Label
                </div>
                <h1 class="font-display font-bold text-2xl sm:text-3xl leading-tight">
                  Dapatkan Komisi dari Setiap Penjualan Lisensi White-Label
                </h1>
                <p class="text-sm text-slate-300 mt-3 leading-relaxed">
                  Bagikan tautan referral Anda untuk 36 aplikasi bisnis &amp; lembaga mdigi.my.id. Setiap lisensi beli putus yang terbit melalui link Anda otomatis mencatat komisi ke dasbor affiliator.
                </p>

                <div class="mt-5 grid grid-cols-2 gap-3">
                  <div class="rounded-xl bg-white/10 border border-white/10 p-3.5">
                    <div class="text-[11px] text-emerald-200 font-medium">Tarif Komisi</div>
                    <div class="font-display font-bold text-base sm:text-lg text-white mt-0.5 tabular-nums break-words">${esc(commText)}</div>
                  </div>
                  <div class="rounded-xl bg-white/10 border border-white/10 p-3.5">
                    <div class="text-[11px] text-emerald-200 font-medium">Estimasi / Lisensi</div>
                    <div class="font-display font-bold text-base sm:text-lg text-emerald-300 mt-0.5 tabular-nums">${esc(formatRp(estCommission))}</div>
                  </div>
                </div>

                <div class="mt-4 rounded-xl bg-white/5 border border-white/10 p-3.5 text-xs text-slate-200 space-y-1.5">
                  <div class="flex items-start gap-2">
                    <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"></i>
                    <span>Contoh harga lisensi mulai <strong>${esc(formatRp(basePrice))}</strong> — komisi langsung tercatat saat lisensi diaktifkan Owner.</span>
                  </div>
                  <div class="flex items-start gap-2">
                    <i data-lucide="clock" class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"></i>
                    <span>Masa berlaku pelacakan referral <strong>${cookieDays} hari</strong> &amp; minimum pencairan <strong>${esc(formatRp(aset.min_payout || 50000))}</strong>.</span>
                  </div>
                  <div class="flex items-start gap-2">
                    <i data-lucide="shield-check" class="w-4 h-4 text-amber-300 shrink-0 mt-0.5"></i>
                    <span>Program ini khusus penjualan <strong>Lisensi White-Label</strong> (langganan cloud sukarela tidak dikenai komisi).</span>
                  </div>
                </div>
              </div>

              <!-- 3 Steps -->
              <div class="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4">
                <h2 class="font-display font-bold text-sm text-slate-900">Cara Kerja 3 Langkah</h2>
                <div class="space-y-3.5">
                  <div class="flex items-start gap-3">
                    <div class="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 font-mono font-bold text-xs flex items-center justify-center shrink-0">1</div>
                    <div class="text-xs text-slate-600 leading-relaxed">
                      <div class="font-semibold text-slate-900">Daftar &amp; Buat Kode Referral</div>
                      Dapatkan link unik katalog &amp; 36 aplikasi plus template pesan promosi WhatsApp.
                    </div>
                  </div>
                  <div class="flex items-start gap-3">
                    <div class="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 font-mono font-bold text-xs flex items-center justify-center shrink-0">2</div>
                    <div class="text-xs text-slate-600 leading-relaxed">
                      <div class="font-semibold text-slate-900">Bagikan ke Calon Pembeli Lisensi</div>
                      Saat pembeli membuka link Anda lalu memesan Lisensi White-Label, kode referral otomatis tercatat.
                    </div>
                  </div>
                  <div class="flex items-start gap-3">
                    <div class="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 font-mono font-bold text-xs flex items-center justify-center shrink-0">3</div>
                    <div class="text-xs text-slate-600 leading-relaxed">
                      <div class="font-semibold text-slate-900">Pantau &amp; Terima Pencairan Komisi</div>
                      Komisi tercatat di dasbor begitu lisensi aktif dan dicairkan ke rekening / e-wallet Anda.
                    </div>
                  </div>
                </div>
                <a href="https://wa.me/${esc(ownerWa)}?text=${encodeURIComponent('Halo Admin mdigi.my.id, saya ingin bertanya tentang Program Affiliate Lisensi White-Label.')}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 text-xs font-semibold text-slate-700 hover:text-emerald-800 transition">
                  <i data-lucide="message-circle" class="w-4 h-4"></i>
                  Tanya Admin via WhatsApp
                </a>
              </div>
            </div>

            <!-- Right: Forms Card -->
            <div class="lg:col-span-7">
              <div class="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
                <div class="grid grid-cols-2 border-b border-slate-200 bg-slate-50">
                  <button type="button" data-aff-switch-tab="register" class="py-3.5 px-4 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition ${activeTab === 'register' ? 'bg-white text-emerald-700 border-emerald-600' : 'text-slate-500 border-transparent hover:text-slate-800'}">
                    <i data-lucide="user-plus" class="w-4 h-4 shrink-0"></i>
                    <span>Daftar Affiliate</span>
                  </button>
                  <button type="button" data-aff-switch-tab="login" class="py-3.5 px-4 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition ${activeTab === 'login' ? 'bg-white text-slate-900 border-slate-900' : 'text-slate-500 border-transparent hover:text-slate-800'}">
                    <i data-lucide="log-in" class="w-4 h-4 shrink-0"></i>
                    <span>Login Dasbor</span>
                  </button>
                </div>

                <div class="p-5 sm:p-7">
                  ${activeTab === 'login' ? renderLoginFormHtml() : renderRegisterFormHtml(aset)}
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    `;

    bindPortalEvents(root, options, aset);
    refreshIcons();
  }

  function renderLoginFormHtml() {
    return `
      <form id="aff-login-form" class="space-y-4">
        <div>
          <h2 class="font-display font-bold text-lg text-slate-900">Masuk ke Dasbor Affiliator</h2>
          <p class="text-xs text-slate-500 mt-1">Gunakan username, email, atau kode referral yang Anda daftarkan.</p>
        </div>

        <div id="aff-login-error" class="hidden rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 font-medium"></div>

        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Username / Email / Kode Referral *</label>
          <input type="text" name="identifier" required autocomplete="username" placeholder="Contoh: budi atau BUDIWL" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Kata Sandi *</label>
          <input type="password" name="password" required autocomplete="current-password" placeholder="Masukkan kata sandi Anda" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <button type="submit" id="aff-login-submit" class="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold flex items-center justify-center gap-2 transition">
          <i data-lucide="log-in" class="w-4 h-4"></i>
          Masuk Dasbor Affiliator
        </button>

        <div class="pt-2 text-center text-xs text-slate-500">
          Belum punya akun affiliate?
          <button type="button" data-aff-switch-tab="register" class="font-bold text-emerald-700 hover:underline">Daftar gratis di sini</button>
        </div>
      </form>
    `;
  }

  function renderRegisterFormHtml(aset) {
    if (UI_STATE.registerSuccess) {
      const s = UI_STATE.registerSuccess;
      const isPending = s.status !== 'active';
      const refUrl = buildRefLink(s.code, '__catalog__');
      return `
        <div class="space-y-5">
          <div class="rounded-2xl border ${isPending ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'} p-5">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl ${isPending ? 'bg-amber-500' : 'bg-emerald-600'} text-white flex items-center justify-center shrink-0">
                <i data-lucide="${isPending ? 'clock' : 'check-circle-2'}" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0">
                <h2 class="font-display font-bold text-base ${isPending ? 'text-amber-900' : 'text-emerald-900'}">
                  ${isPending ? 'Pendaftaran Diterima — Menunggu Persetujuan' : 'Pendaftaran Berhasil & Akun Aktif!'}
                </h2>
                <p class="text-xs ${isPending ? 'text-amber-800' : 'text-emerald-800'} mt-1 leading-relaxed">
                  ${
                    isPending
                      ? 'Terima kasih telah mendaftar! Akun Anda sedang menunggu persetujuan Owner. Anda sudah bisa login ke dasbor untuk menyiapkan materi promosi.'
                      : 'Selamat bergabung! Akun Anda sudah aktif dan tautan referral White-Label siap langsung dibagikan.'
                  }
                </p>
              </div>
            </div>
          </div>

          <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs text-slate-500">Kode Referral Anda</span>
              <span class="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono text-xs font-bold">${esc(s.code)}</span>
            </div>
            <div class="space-y-1">
              <div class="text-[11px] font-semibold text-slate-500">Link Referral White-Label</div>
              <div class="flex items-center gap-2">
                <input type="text" readonly value="${esc(refUrl)}" class="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-700" />
                <button type="button" data-copy-text="${esc(refUrl)}" data-copy-label="Link referral" class="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold shrink-0 hover:bg-emerald-700">Salin</button>
              </div>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row gap-2.5">
            <button type="button" id="aff-goto-login-after-reg" class="flex-1 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold flex items-center justify-center gap-2 transition">
              <i data-lucide="log-in" class="w-4 h-4"></i>
              Login ke Dasbor Affiliator
            </button>
            <button type="button" id="aff-reset-reg-form" class="px-4 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold">
              Daftar Akun Lain
            </button>
          </div>
        </div>
      `;
    }

    if (aset && aset.registration_open === false) {
      return `
        <div class="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 mx-auto flex items-center justify-center">
            <i data-lucide="lock" class="w-6 h-6"></i>
          </div>
          <h2 class="font-display font-bold text-base text-amber-900">Pendaftaran Affiliate Ditutup Sementara</h2>
          <p class="text-xs text-amber-800 max-w-md mx-auto leading-relaxed">
            ${esc(aset.closed_message || 'Saat ini pendaftaran mitra affiliate baru sedang ditutup sementara. Mitra yang sudah terdaftar tetap dapat login ke dasbor.')}
          </p>
          <button type="button" data-aff-switch-tab="login" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
            <i data-lucide="log-in" class="w-4 h-4"></i>
            Login Mitra Terdaftar
          </button>
        </div>
      `;
    }

    return `
      <form id="aff-register-form" class="space-y-4">
        <div>
          <h2 class="font-display font-bold text-lg text-slate-900">Formulir Pendaftaran Affiliate White-Label</h2>
          <p class="text-xs text-slate-500 mt-1">Gratis tanpa biaya pendaftaran. Isi data pencairan komisi dengan benar.</p>
        </div>

        <div id="aff-reg-error" class="hidden rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 font-medium"></div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
            <input type="text" name="name" required placeholder="Contoh: Budi Santoso" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif *</label>
            <input type="tel" name="wa" required placeholder="Contoh: 081234567890" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Username Login *</label>
            <input type="text" name="username" id="aff-reg-username" required minlength="3" placeholder="contoh: budisantoso" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Email (Opsional)</label>
            <input type="email" name="email" placeholder="budi@email.com" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        </div>

        <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2">
          <label class="block text-xs font-semibold text-emerald-900">Kode Referral Unik *</label>
          <input type="text" name="code" id="aff-reg-code" required minlength="3" maxlength="20" placeholder="BUDIWL" class="w-full px-3.5 py-2 rounded-lg border border-emerald-200 bg-white text-sm font-mono font-bold uppercase tracking-wider text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          <div class="text-[11px] text-emerald-800 break-all">
            Pratinjau link Anda: <span id="aff-reg-link-preview" class="font-mono font-semibold">${esc(buildRefLink('KODEANDA', '__catalog__'))}</span>
          </div>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Rekening Bank / E-Wallet Pencairan Komisi *</label>
          <input type="text" name="bank" required placeholder="Contoh: BCA 1234567890 a.n. Budi Santoso / DANA 0812..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Kata Sandi *</label>
            <input type="password" name="password" required minlength="6" autocomplete="new-password" placeholder="Min. 6 karakter" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Konfirmasi Kata Sandi *</label>
            <input type="password" name="password_confirm" required minlength="6" autocomplete="new-password" placeholder="Ulangi kata sandi" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Rencana Channel Promosi (Opsional)</label>
          <input type="text" name="note" maxlength="240" placeholder="Contoh: YouTube, grup FB UMKM, TikTok, jasa pembuatan website" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <button type="submit" id="aff-reg-submit" class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition">
          <i data-lucide="user-plus" class="w-4 h-4"></i>
          Daftar Jadi Affiliate White-Label
        </button>
      </form>
    `;
  }

  function bindPortalEvents(root, options) {
    const backBtn = root.querySelector('#aff-back-home-btn');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        if (typeof options.onBackHome === 'function') options.onBackHome();
      });
    }

    root.querySelectorAll('[data-aff-switch-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-aff-switch-tab') || 'register';
        if (nextTab === 'register') UI_STATE.registerSuccess = null;
        if (typeof options.onTabChange === 'function') options.onTabChange(nextTab);
      });
    });

    root.querySelectorAll('[data-copy-text]').forEach((btn) => {
      btn.addEventListener('click', () => {
        copyText(btn.getAttribute('data-copy-text') || '', btn.getAttribute('data-copy-label') || 'Link');
      });
    });

    const gotoLogin = root.querySelector('#aff-goto-login-after-reg');
    if (gotoLogin) {
      gotoLogin.addEventListener('click', () => {
        UI_STATE.registerSuccess = null;
        if (typeof options.onTabChange === 'function') options.onTabChange('login');
      });
    }

    const resetReg = root.querySelector('#aff-reset-reg-form');
    if (resetReg) {
      resetReg.addEventListener('click', () => {
        UI_STATE.registerSuccess = null;
        renderAffiliatePortal(root, options);
      });
    }

    // Live referral code preview
    const userInput = root.querySelector('#aff-reg-username');
    const codeInput = root.querySelector('#aff-reg-code');
    const linkPreview = root.querySelector('#aff-reg-link-preview');
    let codeTouched = false;
    const syncPreview = () => {
      const codeVal = sanitizeCode(codeInput ? codeInput.value : '');
      if (linkPreview) linkPreview.textContent = buildRefLink(codeVal || 'KODEANDA', '__catalog__');
    };
    if (codeInput) {
      codeInput.addEventListener('input', () => {
        codeTouched = true;
        codeInput.value = sanitizeCode(codeInput.value);
        syncPreview();
      });
    }
    if (userInput && codeInput) {
      userInput.addEventListener('input', () => {
        if (!codeTouched) {
          codeInput.value = sanitizeCode(userInput.value);
          syncPreview();
        }
      });
    }

    // Registration submit
    const regForm = root.querySelector('#aff-register-form');
    if (regForm) {
      regForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = root.querySelector('#aff-reg-error');
        const submitBtn = root.querySelector('#aff-reg-submit');
        const fd = new FormData(regForm);
        const pw = String(fd.get('password') || '');
        const pwc = String(fd.get('password_confirm') || '');
        const showErr = (msg) => {
          if (errBox) {
            errBox.textContent = msg;
            errBox.classList.remove('hidden');
          }
        };
        if (errBox) errBox.classList.add('hidden');
        if (pw !== pwc) {
          showErr('Konfirmasi kata sandi tidak sama.');
          return;
        }
        const payload = {
          name: String(fd.get('name') || '').trim(),
          username: String(fd.get('username') || '').trim().toLowerCase(),
          email: String(fd.get('email') || '').trim().toLowerCase(),
          wa: String(fd.get('wa') || '').trim(),
          code: sanitizeCode(fd.get('code') || ''),
          bank: String(fd.get('bank') || '').trim(),
          password: pw,
          note: String(fd.get('note') || '').trim(),
        };
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<span>Mendaftarkan akun...</span>';
        }
        const res = await global.CloudSync.registerAffiliate(payload);
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i data-lucide="user-plus" class="w-4 h-4"></i> Daftar Jadi Affiliate White-Label';
          refreshIcons();
        }
        if (!res || !res.ok) {
          showErr((res && res.error) || 'Gagal mendaftarkan akun affiliate.');
          return;
        }
        UI_STATE.registerSuccess = {
          code: (res.affiliate && res.affiliate.code) || payload.code,
          status: res.status || (res.affiliate && res.affiliate.status) || 'pending',
          name: payload.name,
        };
        if (global.UI && typeof global.UI.toast === 'function') {
          global.UI.toast('Pendaftaran affiliate berhasil!', 'success');
        }
        renderAffiliatePortal(root, options);
      });
    }

    // Login submit
    const loginForm = root.querySelector('#aff-login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = root.querySelector('#aff-login-error');
        const submitBtn = root.querySelector('#aff-login-submit');
        const fd = new FormData(loginForm);
        const identifier = String(fd.get('identifier') || '').trim();
        const password = String(fd.get('password') || '');
        if (errBox) errBox.classList.add('hidden');
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<span>Memverifikasi...</span>';
        }
        const res = await global.CloudSync.loginAffiliate(identifier, password);
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i data-lucide="log-in" class="w-4 h-4"></i> Masuk Dasbor Affiliator';
          refreshIcons();
        }
        if (!res || !res.ok || !res.affiliate) {
          if (errBox) {
            errBox.textContent = (res && res.error) || 'Username atau kata sandi tidak sesuai.';
            errBox.classList.remove('hidden');
          }
          return;
        }
        UI_STATE.dashCache = null;
        if (global.UI && typeof global.UI.toast === 'function') {
          global.UI.toast(`Selamat datang, ${res.affiliate.name}!`, 'success');
        }
        if (typeof options.onLogin === 'function') options.onLogin(res.affiliate);
      });
    }
  }

  /* ========================================================================
     2. DASBOR AFFILIATOR (AUTENTIKASI IN-MEMORY BEARER TOKEN)
     ======================================================================== */
  async function loadDashboardData(root, options) {
    if (UI_STATE.dashLoading) return;
    UI_STATE.dashLoading = true;
    UI_STATE.dashError = '';
    const res = await global.CloudSync.fetchAffiliateDashboard(options.sessionUser);
    UI_STATE.dashLoading = false;
    if (res && res.ok) {
      UI_STATE.dashCache = res;
      if (res.affiliate && typeof options.onUserRefresh === 'function') {
        options.onUserRefresh(res.affiliate);
      }
      renderAffiliateDashboard(root, Object.assign({}, options, { sessionUser: res.affiliate || options.sessionUser, dashTab: UI_STATE.activeDashTab, skipAutoFetch: true }));
    } else if (res && res.status === 401) {
      if (typeof options.onLogout === 'function') options.onLogout();
    } else {
      UI_STATE.dashError = (res && res.error) || 'Gagal memuat statistik dasbor.';
      renderAffiliateDashboard(root, Object.assign({}, options, { dashTab: UI_STATE.activeDashTab, skipAutoFetch: true }));
    }
  }

  function renderAffiliateDashboard(root, opts) {
    const options = opts || {};
    if (options.dashTab) {
      UI_STATE.activeDashTab = options.dashTab;
    }
    if (!options.skipAutoFetch && !UI_STATE.dashCache && !UI_STATE.dashLoading) {
      loadDashboardData(root, options);
    }

    const data = UI_STATE.dashCache;
    const aff = (data && data.affiliate) || options.sessionUser || {};
    const API = global.API;
    const platform = API && typeof API.getPlatformConfig === 'function' ? API.getPlatformConfig() : {};
    const aset = (data && data.affiliate_settings) || (API && typeof API.getAffiliateSettings === 'function' ? API.getAffiliateSettings() : {});
    const stats = (data && data.stats) || { clicks: Number(aff.clicks) || 0, orders_count: 0, sales_count: 0, pending_amount: 0, paid_amount: 0 };
    const commissions = (data && Array.isArray(data.commissions) ? data.commissions : []);
    const orders = (data && Array.isArray(data.orders) ? data.orders : []);
    const statusMeta = getStatusMeta(aff.status);
    const dashTab = options.dashTab || UI_STATE.activeDashTab || 'overview';
    const commText = getCommissionSummaryText(aset, aff);
    const appMeta = (global.BUKAS_CONFIG && global.BUKAS_CONFIG.appMeta) || {};
    const appKeys = Object.keys(appMeta);
    if (!appMeta[UI_STATE.selectedPromoApp] && appKeys.length > 0) UI_STATE.selectedPromoApp = appKeys[0];
    const catalogLink = buildRefLink(aff.code, '__catalog__');
    const selectedAppLink = buildRefLink(aff.code, UI_STATE.selectedPromoApp);
    const basePrice = Math.max(199000, Number(platform.price_buyout) || 199000);
    const promoMsg = buildPromoMessage(aff.code, UI_STATE.selectedPromoApp, basePrice);

    root.innerHTML = `
      <div class="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <!-- Header -->
        <header class="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
          <div class="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-9 h-9 rounded-xl bg-emerald-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                ${esc(String(aff.name || 'A').slice(0, 1).toUpperCase())}
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-display font-bold text-sm sm:text-base text-slate-900 break-words">${esc(aff.name || 'Mitra Affiliate')}</span>
                  <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${statusMeta.cls}">
                    <span class="w-1.5 h-1.5 rounded-full ${statusMeta.dot}"></span>
                    ${esc(statusMeta.label)}
                  </span>
                </div>
                <div class="text-[11px] text-slate-500 font-mono">Kode: <strong class="text-slate-800">${esc(aff.code || '-')}</strong> · Tarif: ${esc(commText)}</div>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" id="aff-dash-refresh" class="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" title="Muat ulang data">
                <i data-lucide="refresh-cw" class="w-4 h-4 ${UI_STATE.dashLoading ? 'animate-spin' : ''}"></i>
              </button>
              <button type="button" id="aff-dash-home" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">Katalog</button>
              <button type="button" id="aff-dash-logout" class="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5">
                <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
                Keluar
              </button>
            </div>
          </div>

          <!-- Sub Nav -->
          <div class="max-w-6xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto pb-2">
            ${[
              { id: 'overview', label: 'Ringkasan & Link', icon: 'layout-dashboard' },
              { id: 'commissions', label: `Komisi (${commissions.length})`, icon: 'wallet' },
              { id: 'orders', label: `Pesanan (${orders.length})`, icon: 'shopping-bag' },
              { id: 'profile', label: 'Profil & Rekening', icon: 'user-cog' },
            ]
              .map(
                (t) => `
              <button type="button" data-aff-dash-tab="${t.id}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${dashTab === t.id ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}">
                <i data-lucide="${t.icon}" class="w-3.5 h-3.5"></i>
                ${esc(t.label)}
              </button>
            `
              )
              .join('')}
          </div>
        </header>

        <main class="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
          ${
            aff.status === 'pending'
              ? `
            <div class="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
              <i data-lucide="clock" class="w-5 h-5 text-amber-600 shrink-0 mt-0.5"></i>
              <div class="text-xs text-amber-900 leading-relaxed">
                <strong>Akun sedang menunggu persetujuan Owner.</strong> Link referral Anda akan mulai melacak klik dan komisi penjualan Lisensi White-Label segera setelah diaktifkan.
              </div>
            </div>
          `
              : aff.status === 'inactive'
                ? `
            <div class="rounded-2xl border border-slate-300 bg-slate-100 p-4 flex items-start gap-3">
              <i data-lucide="pause-circle" class="w-5 h-5 text-slate-600 shrink-0 mt-0.5"></i>
              <div class="text-xs text-slate-700 leading-relaxed">
                <strong>Akun sedang dinonaktifkan sementara.</strong> Hubungi admin jika Anda ingin mengaktifkan kembali program affiliate ini.
              </div>
            </div>
          `
                : ''
          }

          ${
            UI_STATE.dashError
              ? `<div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 font-medium">${esc(UI_STATE.dashError)}</div>`
              : ''
          }

          <!-- KPI Cards -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div class="rounded-2xl bg-white border border-slate-200 p-4">
              <div class="flex items-center justify-between text-xs text-slate-500">
                <span>Klik Link</span>
                <i data-lucide="mouse-pointer-click" class="w-4 h-4 text-sky-500 shrink-0"></i>
              </div>
              <div class="font-display font-bold text-xl sm:text-2xl text-slate-900 mt-2 tabular-nums">${stats.clicks.toLocaleString('id-ID')}</div>
              <div class="text-[11px] text-slate-400 mt-0.5">Kunjungan via ?ref=${esc(aff.code)}</div>
            </div>
            <div class="rounded-2xl bg-white border border-slate-200 p-4">
              <div class="flex items-center justify-between text-xs text-slate-500">
                <span>Pesanan WL</span>
                <i data-lucide="shopping-bag" class="w-4 h-4 text-indigo-500 shrink-0"></i>
              </div>
              <div class="font-display font-bold text-xl sm:text-2xl text-slate-900 mt-2 tabular-nums">${stats.orders_count.toLocaleString('id-ID')}</div>
              <div class="text-[11px] text-slate-400 mt-0.5">${stats.sales_count} lisensi menghasilkan komisi</div>
            </div>
            <div class="rounded-2xl bg-white border border-amber-200 p-4">
              <div class="flex items-center justify-between text-xs text-amber-700">
                <span>Komisi Pending</span>
                <i data-lucide="hourglass" class="w-4 h-4 text-amber-500 shrink-0"></i>
              </div>
              <div class="font-display font-bold text-lg sm:text-2xl text-amber-700 mt-2 tabular-nums break-words">${esc(formatRp(stats.pending_amount))}</div>
              <div class="text-[11px] text-slate-400 mt-0.5">Min. cair ${esc(formatRp(aset.min_payout || 50000))}</div>
            </div>
            <div class="rounded-2xl bg-white border border-emerald-200 p-4">
              <div class="flex items-center justify-between text-xs text-emerald-700">
                <span>Komisi Cair</span>
                <i data-lucide="badge-check" class="w-4 h-4 text-emerald-600 shrink-0"></i>
              </div>
              <div class="font-display font-bold text-lg sm:text-2xl text-emerald-700 mt-2 tabular-nums break-words">${esc(formatRp(stats.paid_amount))}</div>
              <div class="text-[11px] text-slate-400 mt-0.5">Sudah ditransfer</div>
            </div>
          </div>

          ${
            dashTab === 'commissions'
              ? renderDashCommissionsHtml(commissions)
              : dashTab === 'orders'
                ? renderDashOrdersHtml(orders)
                : dashTab === 'profile'
                  ? renderDashProfileHtml(aff)
                  : renderDashOverviewHtml(aff, aset, appMeta, appKeys, catalogLink, selectedAppLink, promoMsg, commissions, orders)
          }
        </main>
      </div>
    `;

    bindDashboardEvents(root, options, aff);
    refreshIcons();
  }

  function renderDashOverviewHtml(aff, aset, appMeta, appKeys, catalogLink, selectedAppLink, promoMsg, commissions, orders) {
    return `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-7 space-y-5">
          <!-- Main Catalog Link -->
          <div class="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Link Referral Utama (Katalog White-Label)</h2>
              <span class="text-[11px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">Cookie ${Number(aset.cookie_days) || 30} hari</span>
            </div>
            <div class="flex flex-col sm:flex-row gap-2">
              <input type="text" readonly value="${esc(catalogLink)}" class="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800" />
              <div class="flex gap-2 shrink-0">
                <button type="button" data-copy-text="${esc(catalogLink)}" data-copy-label="Link utama" class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5">
                  <i data-lucide="copy" class="w-3.5 h-3.5"></i> Salin
                </button>
              </div>
            </div>
          </div>

          <!-- App Link Generator -->
          <div class="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
            <div>
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Generator Link per Aplikasi (${appKeys.length} Aplikasi)</h2>
              <p class="text-xs text-slate-500 mt-0.5">Arahkan calon pembeli langsung ke aplikasi White-Label yang mereka butuhkan.</p>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Aplikasi</label>
              <select id="aff-promo-app-select" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500">
                ${appKeys
                  .map((k) => `<option value="${esc(k)}" ${UI_STATE.selectedPromoApp === k ? 'selected' : ''}>${esc((appMeta[k] && appMeta[k].label) || k)}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="flex flex-col sm:flex-row gap-2">
              <input type="text" readonly value="${esc(selectedAppLink)}" class="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800" />
              <button type="button" data-copy-text="${esc(selectedAppLink)}" data-copy-label="Link aplikasi" class="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0">
                <i data-lucide="copy" class="w-3.5 h-3.5"></i> Salin Link
              </button>
            </div>
            <div class="space-y-2">
              <div class="text-xs font-semibold text-slate-700">Template Pesan Promosi WhatsApp</div>
              <textarea readonly rows="7" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700 leading-relaxed">${esc(promoMsg)}</textarea>
              <div class="flex flex-col sm:flex-row gap-2">
                <button type="button" data-copy-text="${esc(promoMsg)}" data-copy-label="Template WA" class="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5">
                  <i data-lucide="copy" class="w-3.5 h-3.5"></i> Salin Template Pesan
                </button>
                <a href="https://wa.me/?text=${encodeURIComponent(promoMsg)}" target="_blank" rel="noopener noreferrer" class="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5">
                  <i data-lucide="share-2" class="w-3.5 h-3.5"></i> Bagikan ke WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>

        <div class="lg:col-span-5 space-y-5">
          <!-- Rekening Ringkas -->
          <div class="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h2 class="font-display font-bold text-sm text-slate-900">Info Pencairan Komisi</h2>
              <button type="button" data-aff-dash-tab="profile" class="text-xs font-semibold text-emerald-700 hover:underline">Ubah</button>
            </div>
            <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs space-y-1">
              <div class="text-slate-500">Bank / E-Wallet</div>
              <div class="font-semibold text-slate-900 break-words">${esc(aff.bank || 'Belum diisi')}</div>
              <div class="text-slate-500 pt-1">WhatsApp</div>
              <div class="font-mono text-slate-800">${esc(aff.wa || '-')}</div>
            </div>
            <p class="text-[11px] text-slate-500 leading-relaxed">
              Komisi hanya berlaku untuk penjualan <strong>Lisensi White-Label</strong> (beli putus). Pembayaran kontribusi sukarela cloud tidak termasuk dalam skema komisi.
            </p>
          </div>

          <!-- Recent Commissions -->
          <div class="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h2 class="font-display font-bold text-sm text-slate-900">Komisi Terbaru</h2>
              <button type="button" data-aff-dash-tab="commissions" class="text-xs font-semibold text-emerald-700 hover:underline">Lihat semua</button>
            </div>
            ${
              commissions.length === 0
                ? `<div class="text-xs text-slate-500 py-4 text-center">Belum ada komisi tercatat. Bagikan link referral Anda untuk mulai mendapatkan komisi lisensi White-Label!</div>`
                : `<div class="divide-y divide-slate-100">
                    ${commissions
                      .slice(0, 4)
                      .map(
                        (c) => `
                      <div class="py-2.5 flex items-start justify-between gap-3">
                        <div class="min-w-0">
                          <div class="text-xs font-semibold text-slate-900 break-words">${esc(c.brand_name || c.license_brand || c.tenant_name || c.license_id || 'Lisensi White-Label')}</div>
                          <div class="text-[11px] text-slate-500">${esc(c.date || '-')} · ${esc(c.commission_label || '')}</div>
                        </div>
                        <div class="text-right shrink-0">
                          <div class="text-xs font-mono font-bold text-slate-900 tabular-nums">${esc(formatRp(c.commission_amount))}</div>
                          <span class="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded ${c.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}">${c.status === 'paid' ? 'Cair' : 'Pending'}</span>
                        </div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
            }
          </div>

          <!-- Recent Orders -->
          <div class="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h2 class="font-display font-bold text-sm text-slate-900">Pesanan dari Link Anda</h2>
              <button type="button" data-aff-dash-tab="orders" class="text-xs font-semibold text-emerald-700 hover:underline">Lihat semua</button>
            </div>
            ${
              orders.length === 0
                ? `<div class="text-xs text-slate-500 py-3 text-center">Belum ada pesanan Lisensi White-Label dari kode referral Anda.</div>`
                : `<div class="divide-y divide-slate-100">
                    ${orders
                      .slice(0, 4)
                      .map((o) => {
                        const st = getOrderStatusLabel(o.status);
                        return `
                      <div class="py-2.5 flex items-start justify-between gap-3">
                        <div class="min-w-0">
                          <div class="text-xs font-semibold text-slate-900 break-words">${esc(o.business_name || o.order_code || 'Pesanan')}</div>
                          <div class="text-[11px] text-slate-500 font-mono">${esc(o.order_code || '-')} · ${esc(o.app_type || '-')}</div>
                        </div>
                        <span class="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${st.cls}">${esc(st.label)}</span>
                      </div>`;
                      })
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderDashCommissionsHtml(commissions) {
    if (!commissions.length) {
      return `
        <div class="rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-2">
          <i data-lucide="wallet" class="w-8 h-8 text-slate-300 mx-auto"></i>
          <div class="font-display font-bold text-sm text-slate-900">Belum Ada Riwayat Komisi</div>
          <p class="text-xs text-slate-500 max-w-sm mx-auto">Komisi akan otomatis tercatat di sini setiap kali pembeli membeli Lisensi White-Label melalui kode referral Anda dan lisensinya diaktifkan Owner.</p>
        </div>
      `;
    }
    return `
      <div class="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Riwayat Komisi Lisensi White-Label</h2>
          <span class="text-xs font-mono text-slate-500">${commissions.length} transaksi</span>
        </div>
        <div class="divide-y divide-slate-100">
          ${commissions
            .map(
              (c) => `
            <div class="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="min-w-0 space-y-0.5">
                <div class="font-semibold text-sm text-slate-900 break-words">${esc(c.brand_name || c.license_brand || c.tenant_name || c.license_id || 'Lisensi White-Label')}</div>
                <div class="text-xs text-slate-500">
                  <span class="font-mono">${esc(c.license_id || '-')}</span> · ${esc(c.date || '-')} · Harga Lisensi ${esc(formatRp(c.sale_amount))}
                </div>
                <div class="text-[11px] text-slate-500">${esc(c.note || c.commission_label || '')}</div>
              </div>
              <div class="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0">
                <div class="font-display font-bold text-base text-slate-900 tabular-nums">${esc(formatRp(c.commission_amount))}</div>
                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${c.status === 'paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}">
                  ${c.status === 'paid' ? 'Sudah Cair' : 'Menunggu Pencairan'}
                </span>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  function renderDashOrdersHtml(orders) {
    if (!orders.length) {
      return `
        <div class="rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-2">
          <i data-lucide="shopping-bag" class="w-8 h-8 text-slate-300 mx-auto"></i>
          <div class="font-display font-bold text-sm text-slate-900">Belum Ada Pesanan dari Link Anda</div>
          <p class="text-xs text-slate-500 max-w-sm mx-auto">Setiap pengunjung yang memesan Lisensi White-Label menggunakan tautan/kode referral Anda akan muncul di daftar ini.</p>
        </div>
      `;
    }
    return `
      <div class="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Pesanan Lisensi White-Label Masuk</h2>
          <span class="text-xs font-mono text-slate-500">${orders.length} pesanan</span>
        </div>
        <div class="divide-y divide-slate-100">
          ${orders
            .map((o) => {
              const st = getOrderStatusLabel(o.status);
              return `
            <div class="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="min-w-0 space-y-0.5">
                <div class="font-semibold text-sm text-slate-900 break-words">${esc(o.business_name || o.customer_name || 'Pembeli')}</div>
                <div class="text-xs text-slate-500 break-words">
                  <span class="font-mono font-semibold">${esc(o.order_code || '-')}</span> · Aplikasi: <strong>${esc(o.app_type || '-')}</strong>${o.target_domain ? ` · ${esc(o.target_domain)}` : ''}
                </div>
                <div class="text-[11px] text-slate-400">
                  Pembeli: ${esc(o.customer_name || '-')} (${esc(o.customer_wa_masked || 'disembunyikan')}) · ${esc(String(o.created_at || '').slice(0, 10))}
                </div>
              </div>
              <div class="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0">
                <div class="font-mono font-bold text-sm text-slate-900 tabular-nums">${esc(formatRp(o.base_amount || o.amount))}</div>
                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${st.cls}">${esc(st.label)}</span>
              </div>
            </div>`;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderDashProfileHtml(aff) {
    return `
      <div class="max-w-2xl rounded-2xl bg-white border border-slate-200 p-5 sm:p-6">
        <form id="aff-profile-form" class="space-y-4">
          <div>
            <h2 class="font-display font-bold text-base text-slate-900">Profil &amp; Rekening Pencairan Komisi</h2>
            <p class="text-xs text-slate-500 mt-0.5">Kode referral bersifat permanen agar tautan promosi Anda tidak berubah.</p>
          </div>

          <div id="aff-profile-msg" class="hidden rounded-xl border px-3.5 py-2.5 text-xs font-medium"></div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Username</label>
              <input type="text" readonly value="${esc(aff.username || '-')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono text-slate-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral</label>
              <input type="text" readonly value="${esc(aff.code || '-')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono font-bold text-slate-700" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
              <input type="text" name="name" required value="${esc(aff.name || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp *</label>
              <input type="tel" name="wa" required value="${esc(aff.wa || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Rekening Bank / E-Wallet Pencairan *</label>
            <input type="text" name="bank" required value="${esc(aff.bank || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Channel Promosi</label>
            <input type="text" name="note" value="${esc(aff.note || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>

          <div class="pt-3 border-t border-slate-200 space-y-3">
            <div class="text-xs font-bold text-slate-800">Ubah Kata Sandi (Opsional)</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kata Sandi Saat Ini</label>
                <input type="password" name="current_password" autocomplete="current-password" placeholder="Kosongkan jika tidak mengubah" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kata Sandi Baru</label>
                <input type="password" name="new_password" minlength="6" autocomplete="new-password" placeholder="Min. 6 karakter" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            </div>
          </div>

          <button type="submit" id="aff-profile-save" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-2 transition">
            <i data-lucide="save" class="w-4 h-4"></i>
            Simpan Perubahan
          </button>
        </form>
      </div>
    `;
  }

  function bindDashboardEvents(root, options, aff) {
    const refreshBtn = root.querySelector('#aff-dash-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => loadDashboardData(root, options));
    }

    const homeBtn = root.querySelector('#aff-dash-home');
    if (homeBtn) {
      homeBtn.addEventListener('click', () => {
        if (typeof options.onBackHome === 'function') options.onBackHome();
      });
    }

    const logoutBtn = root.querySelector('#aff-dash-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        UI_STATE.dashCache = null;
        await global.CloudSync.logoutAffiliate();
        if (typeof options.onLogout === 'function') options.onLogout();
      });
    }

    root.querySelectorAll('[data-aff-dash-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-aff-dash-tab') || 'overview';
        UI_STATE.activeDashTab = nextTab;
        if (typeof options.onDashTabChange === 'function') options.onDashTabChange(nextTab);
      });
    });

    root.querySelectorAll('[data-copy-text]').forEach((btn) => {
      btn.addEventListener('click', () => {
        copyText(btn.getAttribute('data-copy-text') || '', btn.getAttribute('data-copy-label') || 'Teks');
      });
    });

    const appSel = root.querySelector('#aff-promo-app-select');
    if (appSel) {
      appSel.addEventListener('change', () => {
        UI_STATE.selectedPromoApp = appSel.value;
        renderAffiliateDashboard(root, Object.assign({}, options, { skipAutoFetch: true }));
      });
    }

    const profForm = root.querySelector('#aff-profile-form');
    if (profForm) {
      profForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const msgBox = root.querySelector('#aff-profile-msg');
        const saveBtn = root.querySelector('#aff-profile-save');
        const fd = new FormData(profForm);
        const payload = {
          name: String(fd.get('name') || '').trim(),
          wa: String(fd.get('wa') || '').trim(),
          bank: String(fd.get('bank') || '').trim(),
          note: String(fd.get('note') || '').trim(),
          current_password: String(fd.get('current_password') || ''),
          new_password: String(fd.get('new_password') || ''),
        };
        if (msgBox) msgBox.classList.add('hidden');
        if (saveBtn) saveBtn.disabled = true;
        const res = await global.CloudSync.updateAffiliateProfile(payload, aff.id);
        if (saveBtn) saveBtn.disabled = false;
        if (!res || !res.ok) {
          if (msgBox) {
            msgBox.className = 'rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700';
            msgBox.textContent = (res && res.error) || 'Gagal menyimpan perubahan.';
          }
          return;
        }
        if (UI_STATE.dashCache) UI_STATE.dashCache.affiliate = res.affiliate;
        if (typeof options.onUserRefresh === 'function') options.onUserRefresh(res.affiliate);
        if (global.UI && typeof global.UI.toast === 'function') {
          global.UI.toast('Profil affiliator berhasil diperbarui.', 'success');
        }
        renderAffiliateDashboard(root, Object.assign({}, options, { sessionUser: res.affiliate, skipAutoFetch: true }));
      });
    }
  }

  /* ========================================================================
     3. TAB SUPERADMIN OWNER (/admin -> affiliate)
     ======================================================================== */
  function openAdminAffiliateModal(existing, onSaved) {
    const isEdit = Boolean(existing);
    const aff = existing || {};
    const aset = global.API.getAffiliateSettings();
    const curType = aff.whitelabel_commission_type || aset.whitelabel_commission_type || 'percent';
    const curPct = aff.whitelabel_commission_pct || aset.whitelabel_commission_pct || 15;
    const curFlat = aff.whitelabel_commission_flat || aset.whitelabel_commission_flat || 30000;

    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit Mitra Affiliate' : 'Tambah Mitra Affiliate White-Label'}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Komisi khusus penjualan Lisensi White-Label.</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sa-aff-modal-form" class="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Mitra *</label>
              <input type="text" name="name" required value="${esc(aff.name || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral *</label>
              <input type="text" name="code" required value="${esc(aff.code || '')}" ${isEdit ? 'readonly class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm font-mono font-bold uppercase text-slate-600"' : 'class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono font-bold uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"'} />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">WhatsApp *</label>
              <input type="tel" name="wa" required value="${esc(aff.wa || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select name="status" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm">
                <option value="active" ${aff.status === 'active' || !isEdit ? 'selected' : ''}>Aktif</option>
                <option value="pending" ${aff.status === 'pending' ? 'selected' : ''}>Menunggu Persetujuan</option>
                <option value="inactive" ${aff.status === 'inactive' ? 'selected' : ''}>Nonaktif</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Rekening Bank / E-Wallet</label>
            <input type="text" name="bank" value="${esc(aff.bank || '')}" placeholder="Contoh: BCA 123456 a.n. Nama" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Komisi WL</label>
              <select name="whitelabel_commission_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs">
                <option value="percent" ${curType === 'percent' ? 'selected' : ''}>Persen (%)</option>
                <option value="flat" ${curType === 'flat' ? 'selected' : ''}>Flat (Rp)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Persen (%)</label>
              <input type="number" name="whitelabel_commission_pct" min="1" max="80" value="${curPct}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nominal Flat (Rp)</label>
              <input type="number" name="whitelabel_commission_flat" min="1000" step="1000" value="${curFlat}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan</label>
            <input type="text" name="note" value="${esc(aff.note || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">${isEdit ? 'Simpan Perubahan' : 'Tambah Mitra'}</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('sa-aff-modal-form');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payload = {
          name: String(fd.get('name') || '').trim(),
          code: sanitizeCode(fd.get('code') || ''),
          wa: String(fd.get('wa') || '').trim(),
          bank: String(fd.get('bank') || '').trim(),
          status: String(fd.get('status') || 'active'),
          whitelabel_commission_type: String(fd.get('whitelabel_commission_type') || 'percent'),
          whitelabel_commission_pct: Number(fd.get('whitelabel_commission_pct')) || 15,
          whitelabel_commission_flat: Number(fd.get('whitelabel_commission_flat')) || 30000,
          note: String(fd.get('note') || '').trim(),
        };
        if (isEdit) {
          global.API.updateAffiliate(aff.id, payload);
          await global.CloudSync.updateAffiliateAccountStatus(aff.id, payload.status);
          global.UI.toast(`Data mitra ${payload.name} diperbarui.`, 'success');
        } else {
          if (!payload.code || payload.code.length < 3) {
            global.UI.toast('Kode referral minimal 3 karakter.', 'error');
            return;
          }
          const dup = global.API.getAffiliates().some((a) => String(a.code || '').toUpperCase() === payload.code);
          if (dup) {
            global.UI.toast(`Kode ${payload.code} sudah dipakai.`, 'error');
            return;
          }
          global.API.createAffiliate(payload);
          global.UI.toast(`Mitra ${payload.name} (${payload.code}) ditambahkan.`, 'success');
        }
        global.UI.closeModal();
        if (typeof onSaved === 'function') onSaved();
      });
    }
    refreshIcons();
  }

  function renderSuperAdminAffiliatesTab(container, opts) {
    if (!container) return;
    const options = opts || {};
    const onMutate = options.onMutate;
    const API = global.API;
    const aset = API.getAffiliateSettings();
    const affiliates = API.getAffiliates();
    const commissions = API.getCommissions();
    const portalUrl = getBaseOrigin() + '/affiliate';

    const activeCount = affiliates.filter((a) => a.status === 'active').length;
    const pendingCount = affiliates.filter((a) => a.status === 'pending').length;
    const totalClicks = affiliates.reduce((s, a) => s + (Number(a.clicks) || 0), 0);
    const pendingComm = commissions.filter((c) => c.status !== 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
    const paidComm = commissions.filter((c) => c.status === 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);

    const searchQ = UI_STATE.adminSearch.trim().toLowerCase();
    const filteredAff = affiliates.filter((a) => {
      if (UI_STATE.adminFilter !== 'all' && a.status !== UI_STATE.adminFilter) return false;
      if (searchQ) {
        const hay = `${a.name || ''} ${a.code || ''} ${a.username || ''} ${a.wa || ''} ${a.bank || ''}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    const filteredComm = commissions.filter((c) => {
      if (UI_STATE.adminCommFilter === 'pending') return c.status !== 'paid';
      if (UI_STATE.adminCommFilter === 'paid') return c.status === 'paid';
      return true;
    });

    container.innerHTML = `
      <div class="space-y-5">
        <!-- Top Action Strip -->
        <div class="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${aset.whitelabel_commission_enabled ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}">
                <i data-lucide="key-round" class="w-3 h-3"></i>
                Affiliate White-Label: ${aset.whitelabel_commission_enabled ? 'Aktif' : 'Nonaktif'}
              </span>
              <span class="text-xs font-mono font-semibold text-slate-700">${esc(getCommissionSummaryText(aset))}</span>
            </div>
            <p class="text-xs text-slate-500 break-words">Link formulir pendaftaran &amp; login affiliator: <span class="font-mono text-slate-800">${esc(portalUrl)}</span></p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" data-copy-text="${esc(portalUrl)}" data-copy-label="Link portal affiliate" class="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i> Salin Link Daftar
            </button>
            <button type="button" id="sa-aff-toggle-settings" class="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
              <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i> Pengaturan Komisi
            </button>
            <button type="button" id="sa-aff-add-btn" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5">
              <i data-lucide="user-plus" class="w-3.5 h-3.5"></i> Tambah Mitra
            </button>
          </div>
        </div>

        <!-- KPIs -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div class="rounded-2xl bg-white border border-slate-200 p-4">
            <div class="text-xs text-slate-500">Mitra Aktif</div>
            <div class="font-display font-bold text-xl sm:text-2xl text-slate-900 mt-1 tabular-nums">${activeCount}</div>
            <div class="text-[11px] ${pendingCount > 0 ? 'text-amber-600 font-semibold' : 'text-slate-400'} mt-0.5">${pendingCount} menunggu persetujuan</div>
          </div>
          <div class="rounded-2xl bg-white border border-slate-200 p-4">
            <div class="text-xs text-slate-500">Total Klik Link</div>
            <div class="font-display font-bold text-xl sm:text-2xl text-slate-900 mt-1 tabular-nums">${totalClicks.toLocaleString('id-ID')}</div>
            <div class="text-[11px] text-slate-400 mt-0.5">Cookie ${Number(aset.cookie_days) || 30} hari</div>
          </div>
          <div class="rounded-2xl bg-white border border-amber-200 p-4">
            <div class="text-xs text-amber-700">Komisi Pending</div>
            <div class="font-display font-bold text-lg sm:text-2xl text-amber-700 mt-1 tabular-nums break-words">${esc(formatRp(pendingComm))}</div>
            <div class="text-[11px] text-slate-400 mt-0.5">Siap dicairkan</div>
          </div>
          <div class="rounded-2xl bg-white border border-emerald-200 p-4">
            <div class="text-xs text-emerald-700">Komisi Cair</div>
            <div class="font-display font-bold text-lg sm:text-2xl text-emerald-700 mt-1 tabular-nums break-words">${esc(formatRp(paidComm))}</div>
            <div class="text-[11px] text-slate-400 mt-0.5">${commissions.filter((c) => c.status === 'paid').length} pencairan selesai</div>
          </div>
        </div>

        <!-- Settings Drawer -->
        <div class="${UI_STATE.showSettings ? '' : 'hidden'} rounded-2xl bg-white border border-emerald-200 p-5 space-y-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h3 class="font-display font-bold text-sm sm:text-base text-slate-900">Pengaturan Komisi Lisensi White-Label</h3>
              <p class="text-xs text-slate-500 mt-0.5">Komisi langganan cloud sukarela dinonaktifkan permanen. Pengaturan ini hanya berlaku untuk penjualan Lisensi White-Label.</p>
            </div>
          </div>
          <form id="sa-aff-settings-form" class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Komisi Default</label>
                <select name="whitelabel_commission_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm">
                  <option value="percent" ${aset.whitelabel_commission_type === 'percent' ? 'selected' : ''}>Persentase (%)</option>
                  <option value="flat" ${aset.whitelabel_commission_type === 'flat' ? 'selected' : ''}>Nominal Tetap (Rp)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Komisi Persen (%)</label>
                <input type="number" name="whitelabel_commission_pct" min="1" max="80" value="${Number(aset.whitelabel_commission_pct) || 15}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Komisi Flat (Rp)</label>
                <input type="number" name="whitelabel_commission_flat" min="1000" step="1000" value="${Number(aset.whitelabel_commission_flat) || 30000}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Min. Pencairan (Rp)</label>
                <input type="number" name="min_payout" min="10000" step="5000" value="${Number(aset.min_payout) || 50000}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Masa Cookie (Hari)</label>
                <input type="number" name="cookie_days" min="1" max="180" value="${Number(aset.cookie_days) || 30}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
              </div>
              <div class="sm:col-span-2 lg:col-span-3">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Pesan Saat Pendaftaran Ditutup</label>
                <input type="text" name="closed_message" value="${esc(aset.closed_message || '')}" placeholder="Pendaftaran mitra affiliate sedang ditutup sementara." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
            </div>
            <div class="flex flex-wrap gap-5 text-xs font-medium text-slate-700">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" name="whitelabel_commission_enabled" ${aset.whitelabel_commission_enabled ? 'checked' : ''} class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                Aktifkan komisi penjualan Lisensi White-Label
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" name="registration_open" ${aset.registration_open ? 'checked' : ''} class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                Buka formulir pendaftaran affiliate publik
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" name="auto_approve" ${aset.auto_approve ? 'checked' : ''} class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                Setujui otomatis pendaftar baru
              </label>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="submit" data-sync-all="0" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Simpan Pengaturan</button>
              <button type="button" id="sa-aff-sync-all-btn" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">Simpan &amp; Terapkan Tarif ke Semua Mitra</button>
            </div>
          </form>
        </div>

        <!-- Affiliate List -->
        <div class="rounded-2xl bg-white border border-slate-200 overflow-hidden">
          <div class="p-4 sm:px-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex flex-wrap gap-1.5">
              ${[
                { id: 'all', label: `Semua (${affiliates.length})` },
                { id: 'pending', label: `Menunggu (${pendingCount})` },
                { id: 'active', label: `Aktif (${activeCount})` },
                { id: 'inactive', label: `Nonaktif (${affiliates.filter((a) => a.status === 'inactive').length})` },
              ]
                .map(
                  (f) => `
                <button type="button" data-sa-aff-filter="${f.id}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${UI_STATE.adminFilter === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">${esc(f.label)}</button>
              `
                )
                .join('')}
            </div>
            <input type="search" id="sa-aff-search" value="${esc(UI_STATE.adminSearch)}" placeholder="Cari nama / kode / WA..." class="px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:w-56 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>

          ${
            filteredAff.length === 0
              ? `<div class="p-8 text-center text-xs text-slate-500">Belum ada mitra affiliate pada filter ini.</div>`
              : `<div class="divide-y divide-slate-100">
                  ${filteredAff
                    .map((a) => {
                      const st = getStatusMeta(a.status);
                      const aComms = commissions.filter(
                        (c) => c.affiliate_id === a.id || String(c.affiliate_code || '').toUpperCase() === String(a.code || '').toUpperCase()
                      );
                      const aPending = aComms.filter((c) => c.status !== 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
                      const aPaid = aComms.filter((c) => c.status === 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
                      const waNum = formatWaDigits(a.wa);
                      return `
                    <div class="p-4 sm:px-5 space-y-3">
                      <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div class="min-w-0 space-y-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="font-display font-bold text-sm text-slate-900 break-words">${esc(a.name)}</span>
                            <span class="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-bold">${esc(a.code)}</span>
                            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${st.cls}">
                              <span class="w-1.5 h-1.5 rounded-full ${st.dot}"></span>
                              ${esc(st.label)}
                            </span>
                          </div>
                          <div class="text-xs text-slate-500 break-words">
                            ${a.username ? `@${esc(a.username)} · ` : ''}WA: <span class="font-mono">${esc(a.wa || '-')}</span> · Bank: ${esc(a.bank || '-')}
                          </div>
                          <div class="text-[11px] text-slate-500">
                            Tarif: <strong>${esc(getCommissionSummaryText(aset, a))}</strong> · Klik: <strong class="tabular-nums">${Number(a.clicks) || 0}</strong> · Penjualan: <strong class="tabular-nums">${aComms.length}</strong>${a.note ? ` · ${esc(a.note)}` : ''}
                          </div>
                        </div>
                        <div class="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 text-right">
                          <div class="text-xs font-mono font-bold text-amber-700 tabular-nums">Pending: ${esc(formatRp(aPending))}</div>
                          <div class="text-[11px] font-mono text-emerald-700 tabular-nums">Cair: ${esc(formatRp(aPaid))}</div>
                        </div>
                      </div>
                      <div class="flex flex-wrap gap-1.5">
                        ${
                          a.status === 'pending'
                            ? `<button type="button" data-sa-aff-status="${esc(a.id)}" data-next-status="active" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Setujui</button>`
                            : a.status === 'active'
                              ? `<button type="button" data-sa-aff-status="${esc(a.id)}" data-next-status="inactive" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold">Nonaktifkan</button>`
                              : `<button type="button" data-sa-aff-status="${esc(a.id)}" data-next-status="active" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Aktifkan</button>`
                        }
                        <button type="button" data-sa-aff-edit="${esc(a.id)}" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold">Edit</button>
                        ${
                          aPending > 0
                            ? `<button type="button" data-sa-aff-payall="${esc(a.id)}" class="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold">Bayar Pending</button>`
                            : ''
                        }
                        <button type="button" data-copy-text="${esc(buildRefLink(a.code, '__catalog__'))}" data-copy-label="Link ${esc(a.code)}" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold">Salin Link</button>
                        ${
                          waNum
                            ? `<a href="https://wa.me/${esc(waNum)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold">WA</a>`
                            : ''
                        }
                        <button type="button" data-sa-aff-delete="${esc(a.id)}" data-aff-name="${esc(a.name)}" class="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold">Hapus</button>
                      </div>
                    </div>`;
                    })
                    .join('')}
                </div>`
          }
        </div>

        <!-- Commissions Ledger -->
        <div class="rounded-2xl bg-white border border-slate-200 overflow-hidden">
          <div class="p-4 sm:px-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-display font-bold text-sm sm:text-base text-slate-900">Riwayat Komisi Lisensi White-Label</h3>
            <div class="flex gap-1.5">
              ${[
                { id: 'all', label: 'Semua' },
                { id: 'pending', label: 'Pending' },
                { id: 'paid', label: 'Cair' },
              ]
                .map(
                  (f) => `<button type="button" data-sa-comm-filter="${f.id}" class="px-3 py-1 rounded-lg text-xs font-semibold ${UI_STATE.adminCommFilter === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}">${esc(f.label)}</button>`
                )
                .join('')}
            </div>
          </div>
          ${
            filteredComm.length === 0
              ? `<div class="p-8 text-center text-xs text-slate-500">Belum ada komisi tercatat. Komisi otomatis terbuat saat lisensi White-Label aktif memiliki kode referral.</div>`
              : `<div class="divide-y divide-slate-100">
                  ${filteredComm
                    .map(
                      (c) => `
                    <div class="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div class="min-w-0 space-y-0.5">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="font-semibold text-sm text-slate-900 break-words">${esc(c.brand_name || c.license_brand || c.tenant_name || c.license_id || 'Lisensi WL')}</span>
                          <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">Ref: ${esc(c.affiliate_code || '-')}</span>
                        </div>
                        <div class="text-xs text-slate-500">
                          <span class="font-mono">${esc(c.license_id || '-')}</span> · ${esc(c.date || '-')} · Harga ${esc(formatRp(c.sale_amount))}
                        </div>
                      </div>
                      <div class="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div class="font-mono font-bold text-sm text-slate-900 tabular-nums">${esc(formatRp(c.commission_amount))}</div>
                        ${
                          c.status === 'paid'
                            ? `<span class="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">Cair</span>`
                            : `<button type="button" data-sa-comm-pay="${esc(c.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Tandai Cair</button>`
                        }
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      </div>
    `;

    const rerender = () => {
      if (typeof onMutate === 'function') onMutate();
      else renderSuperAdminAffiliatesTab(container, options);
    };

    const toggleSettings = container.querySelector('#sa-aff-toggle-settings');
    if (toggleSettings) {
      toggleSettings.addEventListener('click', () => {
        UI_STATE.showSettings = !UI_STATE.showSettings;
        renderSuperAdminAffiliatesTab(container, options);
      });
    }

    const addBtn = container.querySelector('#sa-aff-add-btn');
    if (addBtn) {
      addBtn.addEventListener('click', () => openAdminAffiliateModal(null, rerender));
    }

    container.querySelectorAll('[data-copy-text]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.getAttribute('data-copy-text') || '', btn.getAttribute('data-copy-label') || 'Link'));
    });

    container.querySelectorAll('[data-sa-aff-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        UI_STATE.adminFilter = btn.getAttribute('data-sa-aff-filter') || 'all';
        renderSuperAdminAffiliatesTab(container, options);
      });
    });

    container.querySelectorAll('[data-sa-comm-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        UI_STATE.adminCommFilter = btn.getAttribute('data-sa-comm-filter') || 'all';
        renderSuperAdminAffiliatesTab(container, options);
      });
    });

    const searchInput = container.querySelector('#sa-aff-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const selStart = typeof searchInput.selectionStart === 'number' ? searchInput.selectionStart : searchInput.value.length;
        const selEnd = typeof searchInput.selectionEnd === 'number' ? searchInput.selectionEnd : searchInput.value.length;
        UI_STATE.adminSearch = searchInput.value;
        renderSuperAdminAffiliatesTab(container, options);
        const nextInput = container.querySelector('#sa-aff-search');
        if (nextInput && typeof nextInput.focus === 'function') {
          nextInput.focus();
          try {
            nextInput.setSelectionRange(selStart, selEnd);
          } catch (e) {}
        }
      });
    }

    const saveSettings = (syncScope) => {
      const form = container.querySelector('#sa-aff-settings-form');
      if (!form) return;
      const fd = new FormData(form);
      const rawFlat = fd.get('whitelabel_commission_flat');
      const rawMinPayout = fd.get('min_payout');
      const parsedFlat = rawFlat !== null && rawFlat !== '' && Number.isFinite(Number(rawFlat)) ? Math.max(0, Number(rawFlat)) : 30000;
      const parsedMinPayout = rawMinPayout !== null && rawMinPayout !== '' && Number.isFinite(Number(rawMinPayout)) ? Math.max(0, Number(rawMinPayout)) : 50000;
      API.updateAffiliateSettings({
        whitelabel_commission_enabled: fd.get('whitelabel_commission_enabled') === 'on',
        whitelabel_commission_type: String(fd.get('whitelabel_commission_type') || 'percent'),
        whitelabel_commission_pct: Number(fd.get('whitelabel_commission_pct')) || 15,
        whitelabel_commission_flat: parsedFlat,
        min_payout: parsedMinPayout,
        cookie_days: Number(fd.get('cookie_days')) || 30,
        registration_open: fd.get('registration_open') === 'on',
        auto_approve: fd.get('auto_approve') === 'on',
        closed_message: String(fd.get('closed_message') || '').trim(),
        subscription_commission_enabled: false,
        sync_scope: syncScope || '',
      });
      global.UI.toast(
        syncScope === 'whitelabel'
          ? 'Pengaturan disimpan & tarif diterapkan ke semua mitra!'
          : 'Pengaturan komisi affiliate White-Label disimpan.',
        'success'
      );
      rerender();
    };

    const settingsForm = container.querySelector('#sa-aff-settings-form');
    if (settingsForm) {
      settingsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        saveSettings('');
      });
    }
    const syncAllBtn = container.querySelector('#sa-aff-sync-all-btn');
    if (syncAllBtn) {
      syncAllBtn.addEventListener('click', () => saveSettings('whitelabel'));
    }

    container.querySelectorAll('[data-sa-aff-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-sa-aff-status');
        const nextStatus = btn.getAttribute('data-next-status');
        if (!id || !nextStatus) return;
        API.updateAffiliate(id, { status: nextStatus });
        await global.CloudSync.updateAffiliateAccountStatus(id, nextStatus);
        global.UI.toast(`Status mitra diubah menjadi ${nextStatus === 'active' ? 'Aktif' : 'Nonaktif'}.`, 'success');
        rerender();
      });
    });

    container.querySelectorAll('[data-sa-aff-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-sa-aff-edit');
        const target = API.getAffiliate(id);
        if (target) openAdminAffiliateModal(target, rerender);
      });
    });

    container.querySelectorAll('[data-sa-aff-payall]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-sa-aff-payall');
        const res = API.payAffiliateCommissions(id, 'MANUAL-' + new Date().toISOString().slice(0, 10));
        const paidCount = typeof res === 'number' ? res : (res && Number(res.count)) || 0;
        global.UI.toast(
          paidCount > 0 ? `${paidCount} komisi pending ditandai sudah cair.` : 'Tidak ada komisi pending untuk dicairkan.',
          paidCount > 0 ? 'success' : 'info'
        );
        rerender();
      });
    });

    container.querySelectorAll('[data-sa-aff-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-sa-aff-delete');
        const name = btn.getAttribute('data-aff-name') || 'mitra';
        global.UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
            <div class="p-5 space-y-3">
              <div class="flex items-start gap-3">
                <div class="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <i data-lucide="trash-2" class="w-5 h-5"></i>
                </div>
                <div class="min-w-0">
                  <h3 class="font-display font-bold text-base text-slate-900">Hapus Mitra Affiliate</h3>
                  <p class="text-xs text-slate-600 mt-1 leading-relaxed">Yakin ingin menghapus akun affiliate <strong>${esc(name)}</strong>? Riwayat komisi yang sudah tercatat tetap aman.</p>
                </div>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Batal</button>
                <button type="button" id="sa-aff-confirm-del-btn" class="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold">Ya, Hapus</button>
              </div>
            </div>
          </div>
        `);
        refreshIcons();
        const confirmBtn = document.getElementById('sa-aff-confirm-del-btn');
        if (confirmBtn) {
          confirmBtn.addEventListener('click', async () => {
            global.UI.closeModal();
            API.deleteAffiliate(id);
            await global.CloudSync.updateAffiliateAccountStatus(id, 'delete');
            global.UI.toast(`Mitra ${name} dihapus.`, 'success');
            rerender();
          });
        }
      });
    });

    container.querySelectorAll('[data-sa-comm-pay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-sa-comm-pay');
        API.paySingleCommission(cid);
        global.UI.toast('Komisi ditandai sudah cair.', 'success');
        rerender();
      });
    });

    refreshIcons();
  }

  global.AppAffiliate = {
    renderAffiliatePortal,
    renderSuperAdminAffiliatesTab,
    buildRefLink,
    getCommissionSummaryText,
  };
})(window);
