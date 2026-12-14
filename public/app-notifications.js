/**
 * mdigi.my.id — Pusat Notifikasi Operasional PWA & Web Push (Semua 18 Aplikasi Vertikal)
 * Fitur:
 * - Evaluator status operasional real-time untuk seluruh 18 aplikasi vertikal
 * - Notifikasi PWA / Browser native (via ServiceWorkerRegistration.showNotification + fallback Notification API)
 * - Deteksi otomatis aktivitas baru setiap kali data tenant berubah (API.updateTenant hook)
 * - Pusat Notifikasi (Bell + Modal Drawer) dengan filter, status baca, navigasi 1-klik ke tab terkait, & tombol WA
 * - Dukungan siap-pakai Web Push VAPID (PushManager.subscribe) & panduan khusus iOS Safari
 */
(function (global) {
  'use strict';

  const PREFS_KEY_PREFIX = 'mdigi_notif_prefs_v1_';
  const READ_KEY_PREFIX = 'mdigi_notif_read_v1_';
  const SENT_KEY_PREFIX = 'mdigi_notif_sent_v1_';

  const DEFAULT_PREFS = {
    browser_enabled: false,
    sound_enabled: true,
    auto_digest_on_open: false,
    vapid_public_key: '',
    push_endpoint_url: '',
    push_subscribed: false,
  };

  const MEMORY_NOTIF_STORE = {};

  /* ---------------- UTILITAS ---------------- */
  function safeStorageGet(key) {
    return Object.prototype.hasOwnProperty.call(MEMORY_NOTIF_STORE, key) ? MEMORY_NOTIF_STORE[key] : null;
  }

  function safeStorageSet(key, val) {
    MEMORY_NOTIF_STORE[key] = String(val);
  }

  function getTodayISO() {
    if (typeof global.todayISO === 'function') return global.todayISO();
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function daysBetween(fromIso, toIso) {
    if (!fromIso || !toIso) return null;
    const a = new Date(String(fromIso).slice(0, 10) + 'T00:00:00');
    const b = new Date(String(toIso).slice(0, 10) + 'T00:00:00');
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return null;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function fmtRp(n) {
    if (typeof global.formatRp === 'function') return global.formatRp(n);
    return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
  }

  function esc(str) {
    if (typeof global.escapeHtml === 'function') return global.escapeHtml(str);
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isIOSDevice() {
    try {
      const ua = (global.navigator && global.navigator.userAgent) || '';
      return /iphone|ipad|ipod/i.test(ua);
    } catch (e) {
      return false;
    }
  }

  function isStandaloneMode() {
    try {
      return Boolean(
        (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) ||
          (global.navigator && global.navigator.standalone === true)
      );
    } catch (e) {
      return false;
    }
  }

  function getNotificationPermission() {
    try {
      if (typeof global.Notification === 'undefined') return 'unsupported';
      return global.Notification.permission || 'default';
    } catch (e) {
      return 'unsupported';
    }
  }

  function getPrefs(tenantId) {
    const raw = safeStorageGet(PREFS_KEY_PREFIX + tenantId);
    if (!raw) return Object.assign({}, DEFAULT_PREFS);
    try {
      return Object.assign({}, DEFAULT_PREFS, JSON.parse(raw));
    } catch (e) {
      return Object.assign({}, DEFAULT_PREFS);
    }
  }

  function savePrefs(tenantId, patch) {
    const next = Object.assign({}, getPrefs(tenantId), patch || {});
    safeStorageSet(PREFS_KEY_PREFIX + tenantId, JSON.stringify(next));
    return next;
  }

  function getReadMap(tenantId) {
    const raw = safeStorageGet(READ_KEY_PREFIX + tenantId);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function saveReadMap(tenantId, map) {
    safeStorageSet(READ_KEY_PREFIX + tenantId, JSON.stringify(map || {}));
  }

  function getSentMap(tenantId) {
    const raw = safeStorageGet(SENT_KEY_PREFIX + tenantId);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function saveSentMap(tenantId, map) {
    safeStorageSet(SENT_KEY_PREFIX + tenantId, JSON.stringify(map || {}));
  }

  function playSubtleChime() {
    try {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.24);
      setTimeout(() => {
        try {
          ctx.close();
        } catch (e) {}
      }, 320);
    } catch (e) {}
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = global.atob(base64);
    const out = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) {
      out[i] = rawData.charCodeAt(i);
    }
    return out;
  }

  /* ---------------- EVALUATOR OPERASIONAL 18 APLIKASI ---------------- */
  function collectOperationalAlerts(tenant) {
    if (!tenant || !tenant.id) return [];
    const alerts = [];
    const today = getTodayISO();
    const d = tenant.data || {};
    const appType = tenant.app_type || '';

    const pushAlert = ({
      id,
      severity = 'info', // 'critical' | 'warning' | 'info'
      category = 'Operasional',
      title,
      body,
      tab = 'dashboard',
      waPhone = '',
      waName = '',
      waMessage = '',
    }) => {
      if (!id || !title) return;
      alerts.push({
        id: `${tenant.id}:${id}`,
        severity,
        category,
        title: String(title),
        body: String(body || ''),
        tab,
        waPhone: String(waPhone || ''),
        waName: String(waName || ''),
        waMessage: String(waMessage || ''),
      });
    };

    // Universal: Masa aktif langganan mendekati habis (khusus mode SaaS)
    const isStandaloneApp = Boolean(
      (global.__MDIGI_STANDALONE__ && global.__MDIGI_STANDALONE__.enabled !== false) ||
        (global.MDIGI_STANDALONE_CONFIG && global.MDIGI_STANDALONE_CONFIG.enabled)
    );
    if (tenant.expired_date && !isStandaloneApp) {
      const rem = daysBetween(today, tenant.expired_date);
      if (rem !== null && rem <= 5) {
        pushAlert({
          id: `sub-exp-${tenant.expired_date}`,
          severity: rem <= 1 ? 'critical' : 'warning',
          category: 'Langganan',
          title: rem < 0 ? 'Masa Aktif Aplikasi Berakhir' : `Masa Aktif Tersisa ${rem} Hari`,
          body: `Berakhir pada ${tenant.expired_date}. Segera perpanjang agar operasional tidak terhenti.`,
          tab: 'dashboard',
        });
      }
    }

    // 1. E-OFFICE, PERSURATAN & ARSIP DIGITAL
    if (appType === 'eoffice') {
      (d.eoffice_dispositions || [])
        .filter((dp) => dp.status !== 'Selesai')
        .forEach((dp) => {
          const rem = daysBetween(today, dp.deadline);
          const isLate = rem !== null && rem < 0;
          const isUrgent = dp.urgency === 'Sangat Segera' || (rem !== null && rem <= 1);
          pushAlert({
            id: `eo-disp-${dp.id}-${dp.status}`,
            severity: isLate || isUrgent ? 'critical' : 'warning',
            category: 'Disposisi',
            title: isLate
              ? `Disposisi Lewat Tenggat (${Math.abs(rem)} hr): ${dp.agenda_no}`
              : `Disposisi ${dp.status}: ${dp.agenda_no}`,
            body: `${dp.letter_subject} → ${dp.to_unit}${dp.to_person ? ` (${dp.to_person})` : ''} · Tenggat ${dp.deadline || '-'}`,
            tab: 'disposisi',
            waPhone: dp.to_wa || (tenant.settings && tenant.settings.admin_wa) || '',
            waName: dp.to_person || dp.to_unit,
            waMessage: `*Pengingat Disposisi — ${tenant.name}*\nNo. Agenda: *${dp.agenda_no}*\nPerihal: *${dp.letter_subject}*\nInstruksi: ${dp.instruction}\nTenggat: *${dp.deadline}*\nMohon segera ditindaklanjuti.`,
          });
        });

      (d.eoffice_outgoing || [])
        .filter((o) => o.status === 'Menunggu TTE')
        .forEach((o) => {
          pushAlert({
            id: `eo-tte-${o.id}`,
            severity: 'warning',
            category: 'Persetujuan TTE',
            title: `Menunggu TTE QR Pimpinan: ${o.letter_no}`,
            body: `${o.subject} · Tujuan: ${o.recipient}`,
            tab: 'keluar',
          });
        });

      (d.eoffice_incoming || [])
        .filter((inc) => inc.status === 'Baru')
        .forEach((inc) => {
          pushAlert({
            id: `eo-in-${inc.id}`,
            severity: inc.priority === 'Sangat Segera' || inc.priority === 'Segera' ? 'critical' : 'info',
            category: 'Surat Masuk',
            title: `Surat Masuk Baru Belum Didisposisi: ${inc.agenda_no}`,
            body: `${inc.subject} dari ${inc.sender} (${inc.priority})`,
            tab: 'masuk',
          });
        });

      (d.eoffice_archives || []).forEach((arc) => {
        const rem = daysBetween(today, arc.retention_until);
        if (rem !== null && rem <= 60) {
          pushAlert({
            id: `eo-arc-${arc.id}`,
            severity: rem <= 15 ? 'critical' : 'warning',
            category: 'Retensi Arsip (JRA)',
            title: rem < 0 ? `Masa Retensi Arsip Lewat: ${arc.doc_no}` : `Arsip Mendekati JRA (${rem} hr): ${arc.doc_no}`,
            body: `${arc.title} · Lokasi: ${arc.physical_location || 'Digital'}`,
            tab: 'arsip',
          });
        }
      });
    }

    // 1B. CAFE, RESTO & KEDAI KOPI (F&B POS, KDS & STOK BAHAN)
    else if (appType === 'caferesto') {
      (d.cafe_orders || [])
        .filter((o) => o.kitchen_status === 'Menunggu' || o.kitchen_status === 'Dimasak')
        .forEach((o) => {
          pushAlert({
            id: `cf-kds-${o.id}-${o.kitchen_status}`,
            severity: o.kitchen_status === 'Menunggu' ? 'critical' : 'warning',
            category: o.source === 'QR Self-Order' ? 'QR Self-Order' : 'Antrean KDS',
            title: `Pesanan ${o.kitchen_status}: #${o.order_no} (${o.table_name || o.order_type})`,
            body: `${o.customer_name || 'Tamu'} · ${(o.items || []).length} menu · Total ${formatRp(o.total)}`,
            tab: 'kds',
          });
        });

      (d.cafe_orders || [])
        .filter((o) => o.payment_status === 'Belum Bayar')
        .forEach((o) => {
          pushAlert({
            id: `cf-bill-${o.id}`,
            severity: 'info',
            category: 'Open Bill Meja',
            title: `Tagihan Terbuka: ${o.table_name || o.order_type} (#${o.order_no})`,
            body: `${o.customer_name || 'Tamu'} · Belum lunas ${formatRp(o.total)}`,
            tab: 'meja',
            waPhone: o.customer_wa || '',
            waName: o.customer_name || 'Pelanggan',
            waMessage: `Halo Kak *${o.customer_name || 'Pelanggan'}*, berikut rincian tagihan Open Bill *${tenant.name}* (${o.table_name || o.order_type}) sebesar *${formatRp(o.total)}*. Terima kasih!`,
          });
        });

      (d.cafe_ingredients || [])
        .filter((ing) => Number(ing.stock || 0) <= Number(ing.min_stock || 0))
        .forEach((ing) => {
          pushAlert({
            id: `cf-ing-${ing.id}`,
            severity: Number(ing.stock || 0) <= 0 ? 'critical' : 'warning',
            category: 'Stok Bahan Baku',
            title: `Bahan Kritis: ${ing.name}`,
            body: `Sisa ${ing.stock} ${ing.unit || 'unit'} (batas minimum ${ing.min_stock} ${ing.unit || 'unit'}) — segera restok`,
            tab: 'menu',
          });
        });
    }

    // 1C. KOST & KONTRAKAN (TAGIHAN JATUH TEMPO & KOMPLAIN)
    else if (appType === 'kost') {
      (d.kost_invoices || [])
        .filter((inv) => inv.status !== 'Lunas')
        .forEach((inv) => {
          const rem = daysBetween(today, inv.due_date);
          if (rem !== null && rem <= 3) {
            pushAlert({
              id: `kst-inv-${inv.id}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Tagihan Sewa',
              title: rem < 0
                ? `Sewa Telat ${Math.abs(rem)} hr: Kamar ${inv.room_code}`
                : rem === 0
                ? `Jatuh Tempo Hari Ini: Kamar ${inv.room_code}`
                : `Jatuh Tempo H-${rem}: Kamar ${inv.room_code}`,
              body: `${inv.resident_name} · Periode ${inv.period} · Total ${formatRp(inv.total)}`,
              tab: 'tagihan',
              waPhone: inv.resident_wa || '',
              waName: `${inv.resident_name} (${inv.room_code})`,
              waMessage: `Halo Kak *${inv.resident_name}*, pengingat tagihan sewa kamar *${inv.room_code}* di *${tenant.name}* periode *${inv.period}* sebesar *${formatRp(inv.total)}* (jatuh tempo ${inv.due_date}). Terima kasih!`,
            });
          }
        });

      (d.kost_complaints || [])
        .filter((c) => c.status !== 'Selesai')
        .forEach((c) => {
          pushAlert({
            id: `kst-cmp-${c.id}-${c.status}`,
            severity: c.priority === 'Mendesak' ? 'critical' : 'info',
            category: 'Komplain Kamar',
            title: `Perbaikan ${c.status}: Kamar ${c.room_code} (${c.category})`,
            body: `${c.description} · Pelapor: ${c.reporter_name || 'Penghuni'}`,
            tab: 'komplain',
          });
        });
    }

    // 1D. BILLING WIFI / RT-RW NET (TAGIHAN JATUH TEMPO, ISOLIR & TIKET GANGGUAN)
    else if (appType === 'rtrwnet') {
      (d.wifi_invoices || [])
        .filter((inv) => inv.status !== 'Lunas')
        .forEach((inv) => {
          const rem = daysBetween(today, inv.due_date);
          if (rem !== null && rem <= 3) {
            pushAlert({
              id: `wifi-inv-${inv.id}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Tagihan WiFi',
              title: rem < 0
                ? `Telat ${Math.abs(rem)} hr (Siap Isolir): ${inv.customer_name}`
                : rem === 0
                ? `Jatuh Tempo Hari Ini: ${inv.customer_name}`
                : `Jatuh Tempo H-${rem}: ${inv.customer_name}`,
              body: `${inv.customer_code} · ${inv.package_name} · Periode ${inv.period} · ${formatRp(inv.total)}`,
              tab: 'tagihan',
              waPhone: inv.customer_wa || '',
              waName: `${inv.customer_name} (${inv.customer_code})`,
              waMessage: `Halo *${inv.customer_name}*, pengingat tagihan internet *${tenant.name}* (${inv.package_name}) periode *${inv.period}* sebesar *${formatRp(inv.total)}* (jatuh tempo ${inv.due_date}). Mohon segera dilunasi agar koneksi tetap lancar. Terima kasih!`,
            });
          }
        });

      (d.wifi_tickets || [])
        .filter((tk) => tk.status !== 'Selesai')
        .forEach((tk) => {
          pushAlert({
            id: `wifi-tk-${tk.id}-${tk.status}`,
            severity: tk.priority === 'Mendesak' ? 'critical' : 'info',
            category: 'Gangguan Jaringan',
            title: `Tiket ${tk.status}: ${tk.customer_name} (${tk.category})`,
            body: `${tk.description}${tk.technician ? ` · Teknisi: ${tk.technician}` : ''}`,
            tab: 'gangguan',
          });
        });
    }

    // 1E. BOOKING LAPANGAN OLAHRAGA (BOOKING BELUM LUNAS / MENUNGGU DP & KUOTA MEMBER MENIPIS)
    else if (appType === 'olahraga') {
      (d.sport_bookings || [])
        .filter((b) => b.status === 'Menunggu DP' || b.status === 'DP Masuk')
        .forEach((b) => {
          const sisa = Math.max(0, Number(b.total || 0) - Number(b.paid_amount || 0));
          const stStr = `${String(b.start_hour || 0).padStart(2, '0')}:00-${String(b.end_hour || 0).padStart(2, '0')}:00`;
          pushAlert({
            id: `sprt-bk-${b.id}-${b.status}`,
            severity: b.status === 'Menunggu DP' ? 'warning' : 'info',
            category: 'Booking Lapangan',
            title: b.status === 'Menunggu DP'
              ? `Menunggu DP: ${b.customer_name} (${b.court_code})`
              : `Sisa Pelunasan: ${b.customer_name} (${b.court_code})`,
            body: `${b.booking_date} · ${stStr} (${b.sport_type}) · Sisa ${formatRp(sisa)}`,
            tab: 'booking',
            waPhone: b.customer_wa || '',
            waName: `${b.customer_name} (${b.booking_no})`,
            waMessage: `Halo *${b.customer_name}*, pengingat booking *${b.court_name}* di *${tenant.name}* pada *${b.booking_date}* jam *${stStr}* (${b.booking_no}). Sisa pembayaran *${formatRp(sisa)}* dapat diselesaikan via QRIS 0% atau tunai di kasir. Sampai jumpa di lapangan!`,
          });
        });

      (d.sport_members || [])
        .filter((m) => m.status === 'Aktif' && Math.max(0, Number(m.quota_hours || 0) - Number(m.used_hours || 0)) <= 2)
        .forEach((m) => {
          const rem = Math.max(0, Number(m.quota_hours || 0) - Number(m.used_hours || 0));
          pushAlert({
            id: `sprt-mbr-${m.id}-${rem}`,
            severity: 'info',
            category: 'Kuota Member',
            title: `Kuota Member Hampir Habis (${rem} Jam): ${m.club_name || m.name}`,
            body: `${m.member_code} · ${m.sport_type} · Jadwal ${m.routine_schedule || 'Fleksibel'}`,
            tab: 'member',
            waPhone: m.phone || '',
            waName: m.club_name || m.name,
            waMessage: `Halo *${m.club_name || m.name}*, sisa kuota member Anda (${m.member_code}) di *${tenant.name}* tinggal *${rem} jam*. Yuk perpanjang paket kuota agar jadwal main rutin tetap aman!`,
          });
        });
    }

    // 1F. KOPERASI SIMPAN PINJAM (ANGSURAN JATUH TEMPO / MENUNGGAK & PENGAJUAN PINJAMAN)
    else if (appType === 'koperasi') {
      (d.ksp_installments || [])
        .filter((inst) => inst.status !== 'Lunas')
        .forEach((inst) => {
          const rem = daysBetween(today, inst.due_date);
          if (rem !== null && rem <= 3) {
            pushAlert({
              id: `ksp-inst-${inst.id}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Angsuran KSP',
              title: rem < 0
                ? `Angsuran Telat ${Math.abs(rem)} hr: ${inst.member_name}`
                : rem === 0
                ? `Angsuran Jatuh Tempo Hari Ini: ${inst.member_name}`
                : `Angsuran H-${rem}: ${inst.member_name}`,
              body: `${inst.loan_no} Ke-${inst.period_no} · Tempo ${inst.due_date} · ${formatRp(inst.total_due)}`,
              tab: 'angsuran',
              waPhone: inst.member_wa || '',
              waName: `${inst.member_name} (${inst.member_no})`,
              waMessage: `Halo *${inst.member_name}*, pengingat angsuran ke-${inst.period_no} pinjaman *${inst.loan_no}* di *${tenant.name}* sebesar *${formatRp(inst.total_due)}* (jatuh tempo ${inst.due_date}). Pembayaran bisa via QRIS 0% atau langsung ke teller koperasi. Terima kasih!`,
            });
          }
        });

      (d.ksp_loans || [])
        .filter((ln) => ln.status === 'Menunggu')
        .forEach((ln) => {
          pushAlert({
            id: `ksp-ln-${ln.id}`,
            severity: 'info',
            category: 'Approval Pinjaman',
            title: `Pengajuan Pinjaman Baru: ${ln.member_name} (${formatRp(ln.principal)})`,
            body: `${ln.loan_no} · Tenor ${ln.tenor_months} bln (${ln.interest_type}) · ${ln.purpose || 'Modal Usaha'}`,
            tab: 'pinjaman',
          });
        });
    }

    // 1G. GYM, FITNESS & STUDIO (MEMBERSHIP SEGERA HABIS / EXPIRED & SISA SESI PT)
    else if (appType === 'gym') {
      const remindDays = Number((d.gym_config && d.gym_config.remind_before_days) || 7);
      (d.gym_members || []).forEach((m) => {
        if (m.status !== 'Freeze' && m.expires_at) {
          const rem = daysBetween(today, m.expires_at);
          if (rem !== null && rem <= remindDays) {
            pushAlert({
              id: `gym-exp-${m.id}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Membership Gym',
              title: rem < 0
                ? `Membership Expired ${Math.abs(rem)} hr: ${m.name}`
                : rem === 0
                ? `Membership Habis Hari Ini: ${m.name}`
                : `Membership H-${rem}: ${m.name}`,
              body: `${m.member_no} · ${m.plan_name || 'Paket Member'} · Habis ${m.expires_at}`,
              tab: 'member',
              waPhone: m.phone || '',
              waName: `${m.name} (${m.member_no})`,
              waMessage: `Halo *${m.name}*, masa aktif paket *${m.plan_name || 'Membership'}* (${m.member_no}) di *${tenant.name}* ${rem < 0 ? 'sudah berakhir' : 'akan berakhir'} pada *${m.expires_at}*. Yuk perpanjang sekarang lewat QRIS 0% di resepsionis atau Portal Member agar latihan tetap rutin!`,
            });
          }
        }
        const ptLeft = Number(m.pt_sessions_left || 0);
        if (m.status === 'Aktif' && ptLeft > 0 && ptLeft <= 2) {
          pushAlert({
            id: `gym-pt-${m.id}`,
            severity: 'info',
            category: 'Sesi Personal Trainer',
            title: `Sisa PT ${m.name} tinggal ${ptLeft} sesi`,
            body: `${m.member_no} · ${m.pt_trainer_name || 'Personal Trainer'} · Tawarkan top-up paket PT`,
            tab: 'pt',
            waPhone: m.phone || '',
            waName: `${m.name} (${m.member_no})`,
            waMessage: `Halo *${m.name}*, sesi Personal Trainer kamu bersama *${m.pt_trainer_name || 'Coach'}* di *${tenant.name}* tinggal *${ptLeft} sesi*. Yuk booking jadwal latihan berikutnya atau top-up paket PT biar progres tetap terjaga!`,
          });
        }
      });
    }

    // 1H. KAS RT/RW, IURAN WARGA & DKM MASJID (IURAN JATUH TEMPO & SURAT PENGANTAR MENUNGGU)
    else if (appType === 'warga') {
      const cfg = d.warga_config || {};
      (d.warga_dues || [])
        .filter((b) => b.status !== 'Lunas' && b.due_date)
        .forEach((b) => {
          const rem = daysBetween(today, b.due_date);
          if (rem !== null && rem <= 3) {
            pushAlert({
              id: `warga-dues-${b.id}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Iuran Warga',
              title: rem < 0
                ? `Iuran Telat ${Math.abs(rem)} hr: ${b.house_no} (${b.head_name})`
                : rem === 0
                ? `Iuran Jatuh Tempo Hari Ini: ${b.house_no}`
                : `Iuran H-${rem}: ${b.house_no} (${b.head_name})`,
              body: `${b.bill_no} · Periode ${b.period_month} · ${formatRp(b.total_amount)}`,
              tab: 'iuran',
              waPhone: b.phone || '',
              waName: `${b.head_name} (${b.house_no})`,
              waMessage: `Assalamu'alaikum Bapak/Ibu *${b.head_name}* (${b.house_no}), pengingat iuran bulanan *${cfg.rt_rw_label || tenant.name}* periode *${b.period_month}* sebesar *${formatRp(b.total_amount)}* (jatuh tempo ${b.due_date}). Pembayaran dapat via QRIS 0% tanpa potongan. Terima kasih!`,
            });
          }
        });

      (d.warga_letters || [])
        .filter((lt) => lt.status === 'Menunggu')
        .forEach((lt) => {
          pushAlert({
            id: `warga-lt-${lt.id}`,
            severity: 'info',
            category: 'Surat Pengantar RT',
            title: `Surat Pengantar Menunggu TTD: ${lt.resident_name} (${lt.house_no})`,
            body: `${lt.letter_no} · ${lt.letter_type} · ${lt.purpose || ''}`,
            tab: 'surat',
          });
        });
    }

    // 1I. PET SHOP, GROOMING & PET HOTEL (VAKSIN, CHECK-OUT HOTEL, STOK PAKAN & SIAP JEMPUT)
    else if (appType === 'petshop') {
      const cfg = d.pet_config || {};
      const remindDays = Number(cfg.vaccine_remind_days || 14);
      (d.pet_profiles || [])
        .filter((p) => p.next_vaccine_date)
        .forEach((p) => {
          const rem = daysBetween(today, p.next_vaccine_date);
          if (rem !== null && rem <= remindDays) {
            pushAlert({
              id: `pet-vax-${p.id}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Jadwal Vaksin Anabul',
              title:
                rem < 0
                  ? `Vaksin Telat ${Math.abs(rem)} hr: ${p.pet_name} (${p.owner_name})`
                  : rem === 0
                  ? `Jadwal Vaksin Hari Ini: ${p.pet_name}`
                  : `Vaksin H-${rem}: ${p.pet_name} (${p.owner_name})`,
              body: `${p.pet_code} · ${p.species} ${p.breed || ''} · Jadwal ${p.next_vaccine_date}`,
              tab: 'hewan',
              waPhone: p.owner_wa || '',
              waName: p.owner_name,
              waMessage: `Halo *${p.owner_name}*, pengingat jadwal vaksin untuk *${p.pet_name}* (${p.pet_code}) pada *${p.next_vaccine_date}* di *${tenant.name}*.`,
            });
          }
        });

      (d.pet_hotel_stays || [])
        .filter((st) => st.status === 'Menginap' && st.check_out)
        .forEach((st) => {
          const rem = daysBetween(today, st.check_out);
          if (rem !== null && rem <= 0) {
            const sisa = Math.max(0, Number(st.total || 0) - Number(st.paid_amount || 0));
            pushAlert({
              id: `pet-htl-${st.id}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Check-Out Pet Hotel',
              title: rem < 0 ? `Overstay Hotel ${Math.abs(rem)} hr: ${st.pet_name} (${st.kennel_code})` : `Check-Out Hotel Hari Ini: ${st.pet_name} (${st.kennel_code})`,
              body: `${st.stay_no} · Pemilik: ${st.owner_name} · Sisa bayar ${formatRp(sisa)}`,
              tab: 'hotel',
              waPhone: st.owner_wa || '',
              waName: st.owner_name,
              waMessage: `Halo *${st.owner_name}*, jadwal check-out Pet Hotel untuk *${st.pet_name}* (${st.kennel_code}) adalah *${st.check_out}*. Sisa pelunasan ${formatRp(sisa)} (bisa via QRIS 0%).`,
            });
          }
        });

      (d.pet_products || [])
        .filter((p) => Number(p.stock || 0) <= Number(p.min_stock || 3))
        .forEach((p) => {
          pushAlert({
            id: `pet-stk-${p.id}-${p.stock}`,
            severity: Number(p.stock || 0) <= 0 ? 'critical' : 'warning',
            category: 'Stok Pakan & Produk',
            title: `Stok Menipis (${p.stock} ${p.unit || 'pcs'}): ${p.name}`,
            body: `${p.category || 'Pet Shop'} · Batas min. ${p.min_stock || 3} · Harga ${formatRp(p.sell_price)}`,
            tab: 'kasir',
          });
        });

      (d.pet_groomings || [])
        .filter((g) => g.stage === 'Siap Jemput')
        .forEach((g) => {
          pushAlert({
            id: `pet-grm-${g.id}`,
            severity: 'info',
            category: 'Grooming Siap Jemput',
            title: `Siap Jemput: ${g.pet_name} (${g.owner_name})`,
            body: `${g.order_no} · ${g.service_name} · ${formatRp(g.price)}`,
            tab: 'grooming',
            waPhone: g.owner_wa || '',
            waName: g.owner_name,
            waMessage: `Halo *${g.owner_name}*, *${g.pet_name}* sudah selesai grooming & wangi di *${tenant.name}* (${g.order_no}, ${formatRp(g.price)}). Sudah siap dijemput ya!`,
          });
        });
    }

    // 1J. TRAVEL UMROH & TOUR ORGANIZER (PASPOR < 7 BLN, PELUNASAN H-30, VISA PENDING & MANASIK)
    else if (appType === 'umroh') {
      const cfg = d.umroh_config || {};
      const minMonths = Number(cfg.passport_min_months || 7);
      const minPassDays = minMonths * 30;
      const pelunasanLimit = Number(cfg.pelunasan_days_before || 30);

      (d.umroh_pilgrims || []).forEach((p) => {
        const refDep = p.departure_date || today;
        const dToDep = daysBetween(today, refDep);

        if (p.passport_no && p.passport_expiry) {
          const passRem = daysBetween(refDep, p.passport_expiry);
          if (passRem !== null && passRem < minPassDays) {
            pushAlert({
              id: `umr-pass-${p.id}`,
              severity: 'critical',
              category: 'Masa Berlaku Paspor',
              title: `Paspor < ${minMonths} Bln: ${p.full_name} (${p.package_code})`,
              body: `${p.reg_no} · No. ${p.passport_no} · Exp ${p.passport_expiry} (Berangkat ${refDep})`,
              tab: 'jamaah',
              waPhone: p.phone_wa || '',
              waName: p.full_name,
              waMessage: `Assalamu'alaikum Bapak/Ibu *${p.full_name}* (${p.reg_no}), masa berlaku paspor (${p.passport_expiry}) kurang dari ${minMonths} bulan dari jadwal keberangkatan ${refDep}. Mohon segera lakukan perpanjangan paspor di imigrasi.`,
            });
          }
        }

        const sisa = Math.max(0, Number(p.package_price || 0) - Number(p.paid_amount || 0));
        if (sisa > 0 && dToDep !== null && dToDep <= pelunasanLimit) {
          pushAlert({
            id: `umr-pay-${p.id}`,
            severity: dToDep <= 14 ? 'critical' : 'warning',
            category: 'Batas Pelunasan Umroh',
            title: `Belum Lunas (H-${Math.max(0, dToDep)}): ${p.full_name}`,
            body: `${p.reg_no} · ${p.package_code} · Sisa pelunasan ${formatRp(sisa)}`,
            tab: 'pembayaran',
            waPhone: p.phone_wa || '',
            waName: p.full_name,
            waMessage: `Assalamu'alaikum Bapak/Ibu *${p.full_name}* (${p.reg_no}), pengingat batas pelunasan paket *${p.package_name}* (berangkat ${refDep}). Sisa tagihan: *${formatRp(sisa)}* (bisa Transfer / QRIS 0%).`,
          });
        }

        if (p.doc_visa !== 'Terbit' && dToDep !== null && dToDep <= pelunasanLimit) {
          pushAlert({
            id: `umr-visa-${p.id}`,
            severity: 'warning',
            category: 'Proses Visa Umroh',
            title: `Visa ${p.doc_visa || 'Belum'} (H-${Math.max(0, dToDep)}): ${p.full_name}`,
            body: `${p.reg_no} · ${p.package_code} · Pastikan paspor & vaksin sudah lengkap`,
            tab: 'jamaah',
          });
        }
      });

      (d.umroh_manasik || []).forEach((m) => {
        const rem = daysBetween(today, m.event_date);
        if (rem !== null && rem >= 0 && rem <= 7) {
          pushAlert({
            id: `umr-mnk-${m.id}`,
            severity: 'info',
            category: 'Jadwal Manasik',
            title: `Manasik H-${rem}: ${m.title}`,
            body: `${m.package_code} · ${m.event_date} ${m.event_time || ''} · ${m.location || ''}`,
            tab: 'paket',
          });
        }
      });
    }

    // 1K. MANAJEMEN GEREJA & JEMAAT (DOA/PASTORAL MENUNGGU & JADWAL IBADAH TERDEKAT)
    else if (appType === 'gereja') {
      (d.gereja_pastoral || [])
        .filter((p) => p.status !== 'Selesai')
        .forEach((p) => {
          pushAlert({
            id: `grj-pst-${p.id}`,
            severity: p.request_type === 'Kunjungan Sakit / Duka' ? 'critical' : 'warning',
            category: 'Layanan Pastoral',
            title: `${p.request_type}: ${p.requester_name}`,
            body: `${p.ticket_no} · ${p.details || ''}`,
            tab: 'pastoral',
            waPhone: p.phone_wa || '',
            waName: p.requester_name,
            waMessage: `Shalom Bapak/Ibu/Sdr. *${p.requester_name}*, kami dari Tim Pastoral *${tenant.name}* telah menerima permohonan *${p.request_type}* Anda (${p.ticket_no}). Kami turut mendoakan dan siap mendampingi Anda.`,
          });
        });

      (d.gereja_services || [])
        .filter((s) => s.status !== 'Selesai')
        .forEach((s) => {
          const rem = daysBetween(today, s.service_date);
          if (rem !== null && rem >= 0 && rem <= 3) {
            pushAlert({
              id: `grj-srv-${s.id}`,
              severity: 'info',
              category: 'Jadwal Ibadah & Roster',
              title: `Ibadah H-${rem}: ${s.title}`,
              body: `${s.service_date} ${s.service_time || ''} · Firman: ${s.preacher || '-'} · WL: ${s.liturgist || '-'}`,
              tab: 'ibadah',
            });
          }
        });
    }

    // 1L. LEMBAGA ZISWAF & LAZ (SURVEI MUSTAHIK & JEMPUT KOTAK INFAQ/KOIN)
    else if (appType === 'ziswaf') {
      (d.ziswaf_mustahik || [])
        .filter((m) => m.survey_status === 'Menunggu Survei')
        .forEach((m) => {
          pushAlert({
            id: `zis-mst-${m.id}`,
            severity: 'warning',
            category: 'Survei Mustahik (8 Asnaf)',
            title: `Menunggu Survei: ${m.full_name} (${m.asnaf})`,
            body: `${m.mustahik_no} · ${m.region || '-'} · ${m.survey_notes || 'Perlu verifikasi kelayakan mustahik.'}`,
            tab: 'mustahik',
          });
        });

      const curMonth = today.slice(0, 7);
      const pickedIds = new Set(
        (d.ziswaf_koin_pickups || []).filter((p) => p.period_month === curMonth).map((p) => p.box_id)
      );
      const unpicked = (d.ziswaf_koin_boxes || []).filter((b) => b.status === 'Aktif' && !pickedIds.has(b.id));
      if (unpicked.length > 0) {
        pushAlert({
          id: `zis-koin-${curMonth}`,
          severity: 'info',
          category: 'Kotak Infaq / KOIN',
          title: `${unpicked.length} Kotak Infaq belum dijemput (${curMonth})`,
          body: `Contoh: ${unpicked.slice(0, 3).map((b) => `${b.box_code} (${b.holder_name})`).join(', ')}`,
          tab: 'koin',
        });
      }
    }

    // 1M. PAMSIMAS / HIPPAM AIR DESA
    else if (appType === 'pamsimas') {
      const unpaid = (d.pamsimas_readings || []).filter((r) => r.status !== 'Lunas');
      unpaid.slice(0, 5).forEach((r) => {
        const cust = (d.pamsimas_customers || []).find((c) => c.id === r.customer_id);
        pushAlert({
          id: `pam-unp-${r.id}`,
          severity: Number(r.late_fee || 0) > 0 ? 'critical' : 'warning',
          category: 'Tagihan Air Belum Lunas',
          title: `${r.sr_no} · ${r.customer_name} (${formatRp(r.total)})`,
          body: `Periode ${r.period} · Pakai ${r.usage_m3} m³ · ${r.block || '-'}`,
          tab: 'tagihan',
          waPhone: (cust && cust.phone_wa) || '',
          waName: r.customer_name,
          waMessage: `Halo Bpk/Ibu *${r.customer_name}* (${r.sr_no}), tagihan air bersih *${tenant.name}* periode *${r.period}* pemakaian *${r.usage_m3} m³* sebesar *${formatRp(r.total)}* belum lunas. Mohon segera diselesaikan. Terima kasih.`,
        });
      });
    }

    // 1N. AGEN BRILINK & KONTER PPOB
    else if (appType === 'brilink') {
      (d.brilink_wallets || [])
        .filter((w) => Number(w.balance || 0) < 2000000)
        .forEach((w) => {
          pushAlert({
            id: `bri-low-${w.id}`,
            severity: Number(w.balance || 0) < 500000 ? 'critical' : 'warning',
            category: 'Saldo Kantong Rendah',
            title: `${w.name} tersisa ${formatRp(w.balance)}`,
            body: `Segera lakukan Balancing / Mutasi Saldo agar layanan tarik tunai atau transfer tidak terhenti.`,
            tab: 'kantong',
          });
        });
    }

    // 1O. BANK SAMPAH DIGITAL (BSU / BSI)
    else if (appType === 'banksampah') {
      const readyStock = (d.bs_categories || []).filter((c) => Number(c.stock_kg || 0) >= 25);
      if (readyStock.length > 0) {
        const totalKg = readyStock.reduce((s, c) => s + Number(c.stock_kg || 0), 0);
        pushAlert({
          id: `bs-stk-${today}`,
          severity: 'info',
          category: 'Stok Gudang Siap Jual',
          title: `${readyStock.length} jenis sampah (${totalKg.toFixed(1)} kg) siap dijual ke pengepul/BSI`,
          body: `Terbanyak: ${readyStock.slice(0, 3).map((c) => `${c.name} (${c.stock_kg} ${c.unit || 'kg'})`).join(', ')}`,
          tab: 'pengepul',
        });
      }
    }

    // 1P. CATERING, NASI BOX & BAKERY PO
    else if (appType === 'catering') {
      (d.cat_orders || [])
        .filter((o) => o.status !== 'Selesai')
        .forEach((o) => {
          const remDays = daysBetween(today, o.delivery_date);
          const sisa = Math.max(0, Number(o.total || 0) - Number(o.dp_paid || 0));
          if (remDays !== null && remDays >= 0 && remDays <= 2) {
            pushAlert({
              id: `cat-po-${o.id}`,
              severity: remDays === 0 ? 'critical' : 'warning',
              category: remDays === 0 ? 'Jadwal Kirim Hari Ini' : `Jadwal Kirim H-${remDays}`,
              title: `${o.po_no}: ${o.qty}x ${o.menu_name}`,
              body: `${o.customer_name} · Jam ${o.delivery_time || '-'} · Status: ${o.status}${sisa > 0 ? ` · Sisa pelunasan ${formatRp(sisa)}` : ' · Lunas'}`,
              tab: 'pesanan',
              waPhone: o.phone_wa || '',
              waName: o.customer_name,
              waMessage: `Halo *${o.customer_name}*, pesanan catering *${o.po_no}* (${o.qty}x ${o.menu_name}) di *${tenant.name}* dijadwalkan kirim ${o.delivery_date} pukul ${o.delivery_time || '-'}.${sisa > 0 ? ` Sisa pelunasan: *${formatRp(sisa)}*.` : ' Status pembayaran: LUNAS.'}`,
            });
          }
        });
    }

    // 1Q. KONTRAKTOR, PROYEK & RAB
    else if (appType === 'kontraktor') {
      (d.knt_termins || [])
        .filter((t) => t.status !== 'Lunas')
        .forEach((t) => {
          const prj = (d.knt_projects || []).find((p) => p.id === t.project_id);
          const remDays = daysBetween(today, t.due_date);
          if (remDays !== null && remDays <= 5) {
            pushAlert({
              id: `knt-trm-${t.id}`,
              severity: remDays < 0 ? 'critical' : 'warning',
              category: 'Invoice Termin Proyek',
              title: `${t.inv_no} · ${t.title} (${formatRp(t.amount)})`,
              body: `${prj ? prj.name : '-'} · Jatuh tempo ${t.due_date}`,
              tab: 'termin',
              waPhone: (prj && prj.client_wa) || '',
              waName: (prj && prj.client_name) || '',
              waMessage: `Halo *${(prj && prj.client_name) || 'Bapak/Ibu'}*, invoice termin *${t.inv_no}* (${t.title}) proyek *${(prj && prj.name) || ''}* senilai *${formatRp(t.amount)}* jatuh tempo ${t.due_date}. Terima kasih.`,
            });
          }
        });
    }

    // 1R. DEPOT AIR GALON & PANGKALAN GAS LPG
    else if (appType === 'galongas') {
      const target = (d.gg_config && Number(d.gg_config.loyalty_target)) || 10;
      (d.gg_customers || [])
        .filter((c) => Number(c.loyalty_stamps || 0) >= target)
        .forEach((c) => {
          pushAlert({
            id: `gg-loy-${c.id}`,
            severity: 'info',
            category: 'Kupon Gratis Siap Klaim',
            title: `${c.name} sudah ${c.loyalty_stamps}/${target} kupon (GRATIS 1x isi!)`,
            body: `${c.address || '-'} · Info pelanggan untuk klaim bonus isi ulang gratis.`,
            tab: 'pelanggan',
            waPhone: c.phone_wa || '',
            waName: c.name,
            waMessage: `Halo *${c.name}*! Selamat, kupon isi ulang galon Anda di *${tenant.name}* sudah terkumpul *${c.loyalty_stamps}/${target}*. Anda berhak klaim *GRATIS 1x isi ulang galon* pada pesanan berikutnya!`,
          });
        });

      (d.gg_customers || [])
        .filter((c) => Number(c.debt || 0) > 0)
        .forEach((c) => {
          pushAlert({
            id: `gg-debt-${c.id}`,
            severity: 'warning',
            category: 'Piutang / Kasbon Warung',
            title: `${c.name} · Kasbon ${formatRp(c.debt)}`,
            body: `Pinjam wadah: ${c.borrowed_galon || 0} Galon, ${c.borrowed_lpg3 || 0} LPG 3kg, ${c.borrowed_lpg12 || 0} LPG 12kg.`,
            tab: 'wadah',
            waPhone: c.phone_wa || '',
            waName: c.name,
            waMessage: `Halo *${c.name}*, pengingat tagihan kasbon galon/gas di *${tenant.name}* sebesar *${formatRp(c.debt)}*. Terima kasih.`,
          });
        });
    }

    // 1S. WEB PROFIL PERUSAHAAN (PROSPEK / RFQ BARU)
    else if (appType === 'companyprofile') {
      (d.cp_leads || [])
        .filter((l) => l.status === 'Baru')
        .forEach((l) => {
          pushAlert({
            id: `cp-lead-${l.id}`,
            severity: 'info',
            category: 'Prospek / RFQ Baru',
            title: `${l.name}${l.company ? ` (${l.company})` : ''} · ${l.service || 'Permintaan Penawaran'}`,
            body: `${l.message || 'Menunggu tindak lanjut tim Anda.'}`,
            tab: 'leads',
            waPhone: l.phone || '',
            waName: l.name || '',
            waMessage: `Halo *${l.name || 'Bapak/Ibu'}*, terima kasih telah menghubungi *${tenant.name}* terkait *${l.service || 'layanan kami'}*. Tim kami siap membantu kebutuhan Anda.`,
          });
        });
    }

    // 2. HRIS, ABSENSI GPS & PAYROLL
    else if (appType === 'hris') {
      (d.hris_leaves || [])
        .filter((lv) => lv.status === 'Menunggu')
        .forEach((lv) => {
          pushAlert({
            id: `hr-lv-${lv.id}`,
            severity: 'warning',
            category: 'Approval HRD',
            title: `Pengajuan ${lv.kind} Menunggu Persetujuan`,
            body: `${lv.employee_name} · ${lv.start_date} s.d. ${lv.end_date}${lv.overtime_hours ? ` (${lv.overtime_hours} jam)` : ''}`,
            tab: 'cuti',
          });
        });

      (d.hris_attendance || [])
        .filter((a) => String(a.date || '').slice(0, 10) === today && (Number(a.late_minutes || 0) > 0 || a.geofence_ok === false))
        .forEach((a) => {
          pushAlert({
            id: `hr-att-${a.id}`,
            severity: a.geofence_ok === false ? 'critical' : 'info',
            category: 'Absensi GPS',
            title: a.geofence_ok === false ? `Absensi di Luar Radius GPS: ${a.employee_name}` : `Karyawan Terlambat ${a.late_minutes} mnt`,
            body: `${a.employee_name} · Masuk ${a.clock_in || '-'} (${a.work_mode || 'WFO'})`,
            tab: 'absensi',
          });
        });

      const draftPayrolls = (d.hris_payrolls || []).filter((p) => p.status === 'Draft');
      if (draftPayrolls.length > 0) {
        pushAlert({
          id: `hr-pay-draft-${draftPayrolls.length}-${draftPayrolls[0].period}`,
          severity: 'info',
          category: 'Payroll',
          title: `${draftPayrolls.length} Slip Gaji Masih Berstatus Draft`,
          body: `Periode ${draftPayrolls[0].period || '-'} belum difinalisasi & dikirim ke karyawan.`,
          tab: 'payroll',
        });
      }

      (d.hris_employees || [])
        .filter((e) => e.status === 'Aktif' && e.contract_end)
        .forEach((e) => {
          const rem = daysBetween(today, e.contract_end);
          if (rem !== null && rem <= 30) {
            pushAlert({
              id: `hr-pkwt-${e.id}`,
              severity: rem <= 7 ? 'critical' : 'warning',
              category: 'Kontrak PKWT',
              title: rem < 0 ? `Kontrak PKWT Berakhir: ${e.name}` : `Kontrak PKWT Berakhir ${rem} Hr: ${e.name}`,
              body: `Divisi ${e.division || '-'} · Berakhir ${e.contract_end}`,
              tab: 'karyawan',
            });
          }
        });
    }

    // 3. APOTEK & FARMASI
    else if (appType === 'apotek') {
      (d.medicines || []).forEach((m) => {
        const rem = daysBetween(today, m.exp_date);
        if (rem !== null && rem <= 90) {
          pushAlert({
            id: `apt-ed-${m.id}`,
            severity: rem <= 30 ? 'critical' : 'warning',
            category: 'Kedaluwarsa Obat (ED)',
            title: rem < 0 ? `Obat Sudah ED: ${m.name}` : `Obat Mendekati ED (${rem} hr): ${m.name}`,
            body: `Batch ${m.batch_no || '-'} · Stok ${m.stock} ${m.unit || 'pcs'} · ED ${m.exp_date}`,
            tab: 'obat',
          });
        }
        if (Number(m.stock || 0) <= 10) {
          pushAlert({
            id: `apt-stk-${m.id}-${m.stock}`,
            severity: Number(m.stock || 0) <= 3 ? 'critical' : 'warning',
            category: 'Stok Obat',
            title: `Stok Obat Menipis: ${m.name}`,
            body: `Sisa ${m.stock} ${m.unit || 'pcs'} (Kode ${m.code || '-'}). Segera lakukan pemesanan ke PBF.`,
            tab: 'obat',
          });
        }
      });
    }

    // 4. KLINIK & BIDAN
    else if (appType === 'klinik') {
      (d.visits || [])
        .filter((v) => !v.voided && v.status !== 'Selesai')
        .forEach((v) => {
          pushAlert({
            id: `kln-ant-${v.id}-${v.status}`,
            severity: 'warning',
            category: 'Antrean Poli',
            title: `${v.queue_no || 'Antrean'} — ${v.status}: ${v.patient_name}`,
            body: `${v.poli || 'Poli'} · ${v.practitioner || '-'}`,
            tab: 'antrean',
            waPhone: v.patient_wa || '',
            waName: v.patient_name,
            waMessage: `Halo *${v.patient_name}*, antrean *${v.queue_no}* di *${tenant.name}* (${v.poli}) berstatus *${v.status}*.`,
          });
        });

      (d.visits || [])
        .filter((v) => !v.voided && v.next_control)
        .forEach((v) => {
          const rem = daysBetween(today, v.next_control);
          if (rem !== null && rem >= 0 && rem <= 7) {
            pushAlert({
              id: `kln-ctrl-${v.id}`,
              severity: rem <= 1 ? 'warning' : 'info',
              category: 'Jadwal Kontrol',
              title: rem === 0 ? `Kontrol Hari Ini: ${v.patient_name}` : `Jadwal Kontrol ${rem} Hr Lagi: ${v.patient_name}`,
              body: `${v.poli || '-'} · ${v.diagnosis || 'Kontrol rutin'} (${v.next_control})`,
              tab: 'pasien',
              waPhone: v.patient_wa || '',
              waName: v.patient_name,
              waMessage: `Halo *${v.patient_name}*, ini pengingat jadwal kontrol ulang Anda di *${tenant.name}* pada tanggal *${v.next_control}* (${v.poli}).`,
            });
          }
        });
    }

    // 5. TOKO ONLINE UMKM
    else if (appType === 'tokoonline') {
      (d.orders || [])
        .filter((o) => o.status === 'Menunggu Bayar' || o.status === 'Diproses')
        .forEach((o) => {
          pushAlert({
            id: `to-ord-${o.id}-${o.status}`,
            severity: o.status === 'Menunggu Bayar' ? 'warning' : 'info',
            category: 'Pesanan Online',
            title: `Pesanan ${o.order_no} — ${o.status}`,
            body: `${o.customer_name} · Total ${fmtRp(o.total)} (${o.shipping_method || 'Pengiriman'})`,
            tab: 'pesanan',
            waPhone: o.customer_wa || '',
            waName: o.customer_name,
            waMessage: `Halo *${o.customer_name}*, pesanan *${o.order_no}* di *${tenant.name}* senilai *${fmtRp(o.total)}* saat ini berstatus *${o.status}*.`,
          });
        });

      (d.products || [])
        .filter((p) => Number(p.stock || 0) <= 5)
        .forEach((p) => {
          pushAlert({
            id: `to-stk-${p.id}-${p.stock}`,
            severity: Number(p.stock || 0) === 0 ? 'critical' : 'warning',
            category: 'Stok Produk',
            title: Number(p.stock || 0) === 0 ? `Stok Habis: ${p.name}` : `Stok Menipis (${p.stock}): ${p.name}`,
            body: `SKU ${p.sku || '-'} · Kategori ${p.category || '-'}`,
            tab: 'produk',
          });
        });
    }

    // 6. TOKO UMUM / POS RETAIL
    else if (appType === 'toko') {
      (d.products || [])
        .filter((p) => Number(p.stock || 0) <= 5)
        .forEach((p) => {
          pushAlert({
            id: `tk-stk-${p.id}-${p.stock}`,
            severity: Number(p.stock || 0) === 0 ? 'critical' : 'warning',
            category: 'Stok Barang',
            title: Number(p.stock || 0) === 0 ? `Barang Habis: ${p.name}` : `Stok Menipis (${p.stock}): ${p.name}`,
            body: `SKU ${p.sku || '-'} · Harga jual ${fmtRp(p.price)}`,
            tab: 'produk',
          });
        });
    }

    // 7. LAUNDRY KILOAN & SATUAN
    else if (appType === 'laundry') {
      (d.orders || [])
        .filter((o) => !o.voided && o.status !== 'Selesai / Diambil')
        .forEach((o) => {
          const rem = daysBetween(today, o.est_date);
          if (o.status === 'Siap Diambil') {
            pushAlert({
              id: `lnd-ready-${o.id}`,
              severity: 'info',
              category: 'Cucian Siap Ambil',
              title: `Cucian Siap Diambil: ${o.order_no}`,
              body: `${o.customer_name} · Total ${fmtRp(o.total)}`,
              tab: 'tracking',
              waPhone: o.customer_wa || '',
              waName: o.customer_name,
              waMessage: `Halo *${o.customer_name}*, cucian Anda *${o.order_no}* di *${tenant.name}* sudah rapi dan *Siap Diambil*. Total: *${fmtRp(o.total)}*.`,
            });
          } else if (rem !== null && rem <= 0) {
            pushAlert({
              id: `lnd-due-${o.id}-${o.status}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Deadline Laundry',
              title: rem < 0 ? `Cucian Lewat Estimasi: ${o.order_no}` : `Estimasi Selesai Hari Ini: ${o.order_no}`,
              body: `${o.customer_name} · Status: ${o.status} (Est. ${o.est_date})`,
              tab: 'tracking',
            });
          }
        });
    }

    // 8. PERCETAKAN & DIGITAL PRINT
    else if (appType === 'percetakan') {
      (d.orders || [])
        .filter((o) => !o.voided && o.status !== 'Selesai')
        .forEach((o) => {
          const unpaid = Math.max(0, Number(o.total || 0) - Number(o.paid || 0));
          pushAlert({
            id: `prc-ord-${o.id}-${o.status}`,
            severity: o.status === 'Siap Diambil' ? 'info' : 'warning',
            category: 'Tracking Produksi',
            title: `${o.order_no} — ${o.status}`,
            body: `${o.customer_name} · ${o.material_name || 'Order Cetak'}${unpaid > 0 ? ` · Sisa pelunasan ${fmtRp(unpaid)}` : ''}`,
            tab: 'tracking',
            waPhone: o.customer_wa || '',
            waName: o.customer_name,
            waMessage: `Halo *${o.customer_name}*, pesanan cetak *${o.order_no}* di *${tenant.name}* kini berstatus *${o.status}*.${unpaid > 0 ? ` Sisa pelunasan: *${fmtRp(unpaid)}*.` : ''}`,
          });
        });
    }

    // 9. BENGKEL MOTOR & MOBIL
    else if (appType === 'bengkel') {
      (d.orders || [])
        .filter((o) => !o.voided && o.status !== 'Selesai / Diambil')
        .forEach((o) => {
          pushAlert({
            id: `bgk-wo-${o.id}-${o.status}`,
            severity: o.status === 'Siap Diambil' ? 'info' : 'warning',
            category: 'Work Order',
            title: `${o.wo_no} (${o.plate_no || '-'}) — ${o.status}`,
            body: `${o.vehicle_model || 'Kendaraan'} · ${o.customer_name}`,
            tab: 'tracking',
            waPhone: o.customer_wa || '',
            waName: o.customer_name,
            waMessage: `Halo *${o.customer_name}*, servis kendaraan *${o.vehicle_model}* (${o.plate_no}) dengan WO *${o.wo_no}* di *${tenant.name}* berstatus *${o.status}*.`,
          });
        });

      (d.parts || [])
        .filter((p) => Number(p.stock || 0) <= 5)
        .forEach((p) => {
          pushAlert({
            id: `bgk-prt-${p.id}-${p.stock}`,
            severity: Number(p.stock || 0) <= 2 ? 'critical' : 'warning',
            category: 'Stok Sparepart',
            title: `Stok Sparepart Menipis (${p.stock}): ${p.name}`,
            body: `SKU ${p.sku || '-'} · Segera restok untuk kelancaran servis.`,
            tab: 'stok',
          });
        });
    }

    // 10. SERVIS HP & LAPTOP
    else if (appType === 'servishp') {
      (d.tickets || [])
        .filter((tk) => !tk.voided && tk.stage !== 'Selesai / Diambil')
        .forEach((tk) => {
          if (tk.stage === 'Konfirmasi Biaya' || tk.stage === 'Siap Ambil') {
            pushAlert({
              id: `srv-tk-${tk.id}-${tk.stage}`,
              severity: tk.stage === 'Konfirmasi Biaya' ? 'warning' : 'info',
              category: 'Tiket Servis',
              title: `${tk.ticket_no} — ${tk.stage}`,
              body: `${tk.device_model} (${tk.customer_name}) · Estimasi ${fmtRp(tk.final_cost || tk.estimated_cost)}`,
              tab: 'progres',
              waPhone: tk.customer_wa || '',
              waName: tk.customer_name,
              waMessage: `Halo *${tk.customer_name}*, update servis *${tk.device_model}* (${tk.ticket_no}) di *${tenant.name}*: status *${tk.stage}* dengan biaya *${fmtRp(tk.final_cost || tk.estimated_cost)}*.`,
            });
          }
        });

      (d.parts || [])
        .filter((p) => Number(p.stock || 0) <= 3)
        .forEach((p) => {
          pushAlert({
            id: `srv-prt-${p.id}-${p.stock}`,
            severity: 'warning',
            category: 'Sparepart HP/Laptop',
            title: `Stok Sparepart Menipis (${p.stock}): ${p.name}`,
            body: `SKU ${p.sku || '-'}`,
            tab: 'sparepart',
          });
        });
    }

    // 11. CUCI MOBIL & MOTOR
    else if (appType === 'cucimobil') {
      (d.orders || [])
        .filter((o) => !o.voided && o.stage !== 'Selesai')
        .forEach((o) => {
          const isReady = o.stage === 'Siap Ambil';
          pushAlert({
            id: `cw-ord-${o.id}-${o.stage}`,
            severity: isReady ? 'info' : 'warning',
            category: 'Antrean Cuci',
            title: `${o.plate_no || o.receipt_no} — ${o.stage}`,
            body: `${o.vehicle_name || o.vehicle_size} (${o.customer_name})${Number(o.paid || 0) < Number(o.total || 0) ? ' · Belum Lunas' : ''}`,
            tab: 'antrean',
            waPhone: o.customer_wa || '',
            waName: o.customer_name,
            waMessage: `Halo *${o.customer_name}*, kendaraan *${o.vehicle_name}* (${o.plate_no}) di *${tenant.name}* kini berstatus *${o.stage}*.`,
          });
        });
    }

    // 12. BARBERSHOP & SALON
    else if (appType === 'barbershop') {
      (d.bookings || [])
        .filter((b) => b.status === 'Menunggu')
        .forEach((b) => {
          pushAlert({
            id: `brb-bk-${b.id}`,
            severity: 'info',
            category: 'Booking Kursi',
            title: `Booking Menunggu (${b.slot_time || '-'}): ${b.customer_name}`,
            body: `${b.service_name || 'Layanan'} · Capster ${b.capster_name || '-'}`,
            tab: 'antrean',
            waPhone: b.customer_wa || '',
            waName: b.customer_name,
            waMessage: `Halo *${b.customer_name}*, mengingatkan jadwal booking *${b.service_name}* bersama *${b.capster_name}* pukul *${b.slot_time}* di *${tenant.name}*.`,
          });
        });

      (d.products || [])
        .filter((p) => Number(p.stock || 0) <= 5)
        .forEach((p) => {
          pushAlert({
            id: `brb-stk-${p.id}-${p.stock}`,
            severity: 'warning',
            category: 'Stok Grooming',
            title: `Stok Produk Menipis (${p.stock}): ${p.name}`,
            body: `Harga jual ${fmtRp(p.price)}`,
            tab: 'kasir',
          });
        });
    }

    // 13. RENTAL MOBIL, KAMERA & ALAT
    else if (appType === 'rental') {
      (d.rentals || [])
        .filter((r) => r.status === 'Disewa')
        .forEach((r) => {
          const rem = daysBetween(today, r.end_date);
          if (rem !== null && rem <= 0) {
            pushAlert({
              id: `rnt-due-${r.id}`,
              severity: rem < 0 ? 'critical' : 'warning',
              category: 'Pengembalian Unit',
              title: rem < 0 ? `Unit Terlambat Kembali (${Math.abs(rem)} hr): ${r.unit_name}` : `Jatuh Tempo Kembali Hari Ini: ${r.unit_name}`,
              body: `${r.code} · Penyewa: ${r.customer_name} (Batas ${r.end_date} ${r.end_time || ''})`,
              tab: 'transaksi',
              waPhone: r.customer_wa || '',
              waName: r.customer_name,
              waMessage: `Halo *${r.customer_name}*, mengingatkan batas pengembalian unit *${r.unit_name}* (${r.code}) di *${tenant.name}* pada *${r.end_date} ${r.end_time || ''}*.`,
            });
          }
        });
    }

    // 14. SEKOLAH & AKADEMIK
    else if (appType === 'sekolah') {
      const unpaidBills = (d.bills || []).filter((b) => b.status === 'belum');
      if (unpaidBills.length > 0) {
        const totalUnpaid = unpaidBills.reduce((s, b) => s + Number(b.amount || 0), 0);
        pushAlert({
          id: `skl-spp-${unpaidBills.length}-${totalUnpaid}`,
          severity: 'warning',
          category: 'Tagihan SPP',
          title: `${unpaidBills.length} Tagihan SPP Belum Lunas`,
          body: `Total piutang SPP berjalan ${fmtRp(totalUnpaid)}. Kirim pengingat WhatsApp ke wali murid.`,
          tab: 'spp',
        });
      }
    }

    // 15. BIMBEL & KURSUS
    else if (appType === 'bimbel') {
      (d.students || [])
        .filter((s) => Number(s.quota_remaining || 0) <= 2)
        .forEach((s) => {
          pushAlert({
            id: `bmb-q-${s.id}-${s.quota_remaining}`,
            severity: Number(s.quota_remaining || 0) === 0 ? 'critical' : 'warning',
            category: 'Kuota Pertemuan',
            title: `Sisa Kuota ${s.quota_remaining}x: ${s.name}`,
            body: `${s.package_name || s.program || 'Paket Bimbel'} · Siap tawarkan perpanjangan paket.`,
            tab: 'siswa',
            waPhone: s.parent_wa || s.wa || '',
            waName: s.parent_name || s.name,
            waMessage: `Halo Orang Tua/Wali *${s.name}*, sisa kuota pertemuan bimbel di *${tenant.name}* tinggal *${s.quota_remaining}x*. Silakan hubungi kami untuk perpanjangan paket.`,
          });
        });
    }

    // 16. PESANTREN & TAHFIDZ
    else if (appType === 'pesantren') {
      (d.permits || [])
        .filter((p) => p.status === 'Di Luar Pondok')
        .forEach((p) => {
          const santri = (d.santri || []).find((s) => s.id === p.santri_id);
          const rem = daysBetween(today, p.date_return);
          pushAlert({
            id: `psn-prm-${p.id}`,
            severity: rem !== null && rem < 0 ? 'critical' : 'warning',
            category: 'Perizinan Santri',
            title: rem !== null && rem < 0 ? `Santri Lewat Jadwal Kembali: ${(santri && santri.name) || 'Santri'}` : `Santri Izin di Luar Pondok: ${(santri && santri.name) || 'Santri'}`,
            body: `Alasan: ${p.reason} · Jadwal kembali ${p.date_return || '-'}`,
            tab: 'izin',
            waPhone: (santri && santri.wa) || '',
            waName: (santri && santri.wali) || 'Wali Santri',
            waMessage: `Assalamu'alaikum Wali Santri *${(santri && santri.name) || ''}*, mengingatkan jadwal kembali ke *${tenant.name}* pada tanggal *${p.date_return}*.`,
          });
        });

      const unpaidSyahriah = (d.bills || []).filter((b) => b.status === 'belum');
      if (unpaidSyahriah.length > 0) {
        pushAlert({
          id: `psn-bill-${unpaidSyahriah.length}`,
          severity: 'info',
          category: 'Syahriah Pondok',
          title: `${unpaidSyahriah.length} Tagihan Syahriah Belum Lunas`,
          body: `Total ${fmtRp(unpaidSyahriah.reduce((sum, b) => sum + Number(b.amount || 0), 0))}.`,
          tab: 'syahriah',
        });
      }
    }

    // 17. PAUD & DAYCARE
    else if (appType === 'paud') {
      (d.pickups || [])
        .filter((pk) => pk.date === today && pk.check_in && !pk.check_out)
        .forEach((pk) => {
          const ch = (d.children || []).find((c) => c.id === pk.child_id);
          pushAlert({
            id: `paud-pk-${pk.id}`,
            severity: 'info',
            category: 'Antar-Jemput',
            title: `Anak Masih di Daycare: ${(ch && ch.name) || 'Anak'}`,
            body: `Check-in pukul ${pk.check_in} oleh ${pk.dropped_by || 'Orang Tua'} · Belum check-out.`,
            tab: 'antarjemput',
            waPhone: (ch && ch.parent_wa) || '',
            waName: (ch && ch.parent_name) || 'Orang Tua',
            waMessage: `Halo *${(ch && ch.parent_name) || 'Bapak/Ibu'}*, menginformasikan ananda *${(ch && ch.name) || ''}* saat ini masih berada di *${tenant.name}* dan siap dijemput.`,
          });
        });

      const unpaidPaud = (d.bills || []).filter((b) => b.status === 'belum');
      if (unpaidPaud.length > 0) {
        pushAlert({
          id: `paud-bill-${unpaidPaud.length}`,
          severity: 'warning',
          category: 'Tagihan PAUD',
          title: `${unpaidPaud.length} Tagihan SPP/Catering Belum Lunas`,
          body: `Total ${fmtRp(unpaidPaud.reduce((sum, b) => sum + Number(b.amount || 0), 0))}.`,
          tab: 'tagihan',
        });
      }
    }

    // 18. UNDANGAN DIGITAL & EVENT
    else if (appType === 'undangan') {
      const pendingCheckinVip = (d.guests || []).filter((g) => g.rsvp_status === 'Hadir' && !g.checked_in);
      if (pendingCheckinVip.length > 0) {
        pushAlert({
          id: `und-rsvp-${pendingCheckinVip.length}`,
          severity: 'info',
          category: 'RSVP & Check-In',
          title: `${pendingCheckinVip.length} Tamu Konfirmasi Hadir Belum Check-In`,
          body: `Siap dipindai menggunakan QR Check-In pada hari acara.`,
          tab: 'checkin',
        });
      }
    }

    // Urutkan: critical > warning > info
    const rank = { critical: 0, warning: 1, info: 2 };
    alerts.sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
    return alerts;
  }

  function getUnreadCount(tenant) {
    if (!tenant || !tenant.id) return 0;
    const alerts = collectOperationalAlerts(tenant);
    const readMap = getReadMap(tenant.id);
    return alerts.filter((a) => !readMap[a.id]).length;
  }

  function markAllRead(tenant) {
    if (!tenant || !tenant.id) return;
    const alerts = collectOperationalAlerts(tenant);
    const readMap = getReadMap(tenant.id);
    const now = new Date().toISOString();
    alerts.forEach((a) => {
      readMap[a.id] = now;
    });
    saveReadMap(tenant.id, readMap);
    updateBellBadges(tenant);
  }

  function markOneRead(tenant, alertId) {
    if (!tenant || !tenant.id || !alertId) return;
    const readMap = getReadMap(tenant.id);
    readMap[alertId] = new Date().toISOString();
    saveReadMap(tenant.id, readMap);
    updateBellBadges(tenant);
  }

  /* ---------------- PENGIRIMAN NOTIFIKASI OS / PWA ---------------- */
  async function showNativeNotification(tenant, { title, body, tab, tag, urgent }) {
    if (getNotificationPermission() !== 'granted') return false;
    const opts = {
      body: String(body || ''),
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: tag || `mdigi-${tenant ? tenant.id : 'app'}`,
      renotify: true,
      requireInteraction: Boolean(urgent),
      data: {
        url: '/',
        tab: tab || '',
        tenantId: tenant ? tenant.id : '',
      },
    };

    try {
      if (global.navigator && 'serviceWorker' in global.navigator) {
        const reg = await global.navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(String(title || (tenant && tenant.name) || 'mdigi.my.id'), opts);
          return true;
        }
      }
    } catch (e) {}

    try {
      if (typeof global.Notification === 'function') {
        const n = new global.Notification(String(title || (tenant && tenant.name) || 'mdigi.my.id'), opts);
        n.onclick = () => {
          try {
            global.focus();
          } catch (e) {}
        };
        return true;
      }
    } catch (e) {}

    return false;
  }

  async function subscribeWebPushIfConfigured(tenant) {
    if (!tenant || !tenant.id) return { ok: false, reason: 'no_tenant' };
    const prefs = getPrefs(tenant.id);
    const vapidKey = String(prefs.vapid_public_key || '').trim();
    const endpointUrl = String(prefs.push_endpoint_url || '').trim();
    if (!vapidKey) return { ok: false, reason: 'no_vapid' };

    try {
      if (!global.navigator || !('serviceWorker' in global.navigator)) {
        return { ok: false, reason: 'no_sw' };
      }
      const reg = await global.navigator.serviceWorker.ready;
      if (!reg || !reg.pushManager) {
        return { ok: false, reason: 'no_push_manager' };
      }
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
      }
      if (endpointUrl && /^https?:\/\//i.test(endpointUrl) && typeof global.fetch === 'function') {
        await global.fetch(endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenant_id: tenant.id,
            app_type: tenant.app_type,
            subdomain: tenant.subdomain,
            subscription: sub.toJSON ? sub.toJSON() : sub,
          }),
        });
      }
      savePrefs(tenant.id, { push_subscribed: true });
      return { ok: true, subscription: sub };
    } catch (err) {
      return { ok: false, reason: (err && err.message) || 'subscribe_failed' };
    }
  }

  async function requestPermissionAndEnable(tenant) {
    if (!tenant || !tenant.id) return { ok: false, status: 'no_tenant' };
    if (isIOSDevice() && !isStandaloneMode()) {
      if (global.UI && global.UI.toast) {
        global.UI.toast('Di iPhone/iPad, pasang aplikasi lewat "Tambahkan ke Layar Utama" terlebih dahulu untuk mengaktifkan notifikasi PWA.', 'warning');
      }
      return { ok: false, status: 'ios_needs_install' };
    }
    if (typeof global.Notification === 'undefined') {
      if (global.UI && global.UI.toast) {
        global.UI.toast('Browser perangkat ini belum mendukung Notification API.', 'warning');
      }
      return { ok: false, status: 'unsupported' };
    }
    try {
      const perm = await global.Notification.requestPermission();
      if (perm === 'granted') {
        savePrefs(tenant.id, { browser_enabled: true });
        await subscribeWebPushIfConfigured(tenant);
        await showNativeNotification(tenant, {
          title: `Notifikasi Aktif — ${tenant.name}`,
          body: 'Anda akan menerima pemberitahuan status operasional secara otomatis di perangkat ini.',
          tab: 'dashboard',
          tag: `mdigi-welcome-${tenant.id}`,
        });
        if (global.UI && global.UI.toast) {
          global.UI.toast('Notifikasi PWA berhasil diaktifkan!', 'success');
        }
        return { ok: true, status: 'granted' };
      }
      savePrefs(tenant.id, { browser_enabled: false });
      if (global.UI && global.UI.toast) {
        global.UI.toast(
          perm === 'denied'
            ? 'Izin notifikasi diblokir browser. Aktifkan kembali melalui ikon gembok di bilah alamat.'
            : 'Izin notifikasi belum disetujui.',
          'warning'
        );
      }
      return { ok: false, status: perm };
    } catch (e) {
      return { ok: false, status: 'error' };
    }
  }

  /* ---------------- HOOK MUTASI REAL-TIME ---------------- */
  function handleTenantUpdate(beforeTenant, afterTenant) {
    if (!afterTenant || !afterTenant.id) return;
    try {
      const beforeIds = new Set(beforeTenant ? collectOperationalAlerts(beforeTenant).map((a) => a.id) : []);
      const afterAlerts = collectOperationalAlerts(afterTenant);
      const newlyTriggered = afterAlerts.filter((a) => !beforeIds.has(a.id));

      updateBellBadges(afterTenant);

      if (!newlyTriggered.length) return;

      const prefs = getPrefs(afterTenant.id);
      const sentMap = getSentMap(afterTenant.id);
      const unsent = newlyTriggered.filter((a) => !sentMap[a.id]);
      if (!unsent.length) return;

      const top = unsent[0];
      sentMap[top.id] = Date.now();
      saveSentMap(afterTenant.id, sentMap);

      if (prefs.sound_enabled) {
        playSubtleChime();
      }
      if (prefs.browser_enabled && getNotificationPermission() === 'granted') {
        showNativeNotification(afterTenant, {
          title: `${afterTenant.name} · ${top.category}`,
          body: `${top.title} — ${top.body}`,
          tab: top.tab,
          tag: top.id,
          urgent: top.severity === 'critical',
        });
      }
    } catch (e) {}
  }

  function syncTenant(tenant) {
    if (!tenant || !tenant.id) return;
    updateBellBadges(tenant);
    const prefs = getPrefs(tenant.id);
    if (prefs.browser_enabled && prefs.auto_digest_on_open && getNotificationPermission() === 'granted') {
      const alerts = collectOperationalAlerts(tenant);
      const critical = alerts.filter((a) => a.severity === 'critical' || a.severity === 'warning');
      if (critical.length > 0) {
        const sentMap = getSentMap(tenant.id);
        const digestKey = `digest:${tenant.id}:${getTodayISO()}`;
        if (!sentMap[digestKey]) {
          sentMap[digestKey] = Date.now();
          saveSentMap(tenant.id, sentMap);
          showNativeNotification(tenant, {
            title: `${tenant.name} — ${critical.length} Aktivitas Perlu Perhatian`,
            body: critical[0].title,
            tab: critical[0].tab,
            tag: digestKey,
          });
        }
      }
    }
  }

  /* ---------------- UI KOMPONEN: BELL BUTTON & MODAL PUSAT NOTIFIKASI ---------------- */
  function renderBellButton(tenant) {
    const unread = getUnreadCount(tenant);
    const hasUnread = unread > 0;
    return `
      <button type="button" id="tenant-notif-bell-btn" data-notif-bell class="relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0" title="Notifikasi Operasional (${unread} belum dibaca)" aria-label="Notifikasi Operasional">
        <i data-lucide="bell" class="w-4 h-4"></i>
        <span data-notif-badge class="${
          hasUnread ? '' : 'hidden'
        } absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center leading-none border-2 border-white dark:border-slate-900">${
      unread > 99 ? '99+' : unread
    }</span>
      </button>
    `;
  }

  function updateBellBadges(tenant) {
    try {
      if (typeof global.document === 'undefined') return;
      const unread = getUnreadCount(tenant);
      global.document.querySelectorAll('[data-notif-badge]').forEach((el) => {
        el.textContent = unread > 99 ? '99+' : String(unread);
        if (unread > 0) el.classList.remove('hidden');
        else el.classList.add('hidden');
      });
    } catch (e) {}
  }

  function openCenterModal(tenant, { onNavigate } = {}) {
    if (!tenant || !tenant.id || !global.UI || typeof global.UI.openModal !== 'function') return;
    let activeFilter = 'all'; // 'all' | 'urgent' | 'unread' | 'settings'

    const renderModal = () => {
      const freshTenant = (global.API && global.API.getTenant(tenant.id)) || tenant;
      const alerts = collectOperationalAlerts(freshTenant);
      const readMap = getReadMap(freshTenant.id);
      const prefs = getPrefs(freshTenant.id);
      const perm = getNotificationPermission();
      const unreadCount = alerts.filter((a) => !readMap[a.id]).length;
      const urgentCount = alerts.filter((a) => a.severity === 'critical' || a.severity === 'warning').length;
      const iosNeedInstall = isIOSDevice() && !isStandaloneMode();

      const filtered = alerts.filter((a) => {
        if (activeFilter === 'urgent') return a.severity === 'critical' || a.severity === 'warning';
        if (activeFilter === 'unread') return !readMap[a.id];
        return true;
      });

      const permLabel =
        perm === 'granted' && prefs.browser_enabled
          ? 'Notifikasi PWA Aktif'
          : perm === 'denied'
          ? 'Diblokir Browser'
          : perm === 'unsupported'
          ? 'Browser Tidak Mendukung'
          : 'Belum Diaktifkan';
      const permCls =
        perm === 'granted' && prefs.browser_enabled
          ? 'text-emerald-700 dark:text-emerald-400'
          : perm === 'denied'
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-amber-700 dark:text-amber-400';

      global.UI.openModal(`
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <h3 class="font-display font-bold text-base text-slate-900 dark:text-white truncate">Notifikasi Operasional</h3>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                ${esc(freshTenant.name)} · <span class="font-semibold ${permCls}">${esc(permLabel)}</span>
              </p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              ${
                unreadCount > 0
                  ? `<button type="button" id="notif-mark-all-btn" class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">Tandai Dibaca</button>`
                  : ''
              }
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Tutup">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
          </div>

          <div class="px-5 py-3 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div class="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
              ${[
                { id: 'all', label: `Semua (${alerts.length})` },
                { id: 'urgent', label: `Penting (${urgentCount})` },
                { id: 'unread', label: `Baru (${unreadCount})` },
                { id: 'settings', label: 'Pengaturan' },
              ]
                .map(
                  (t) => `
                <button type="button" data-notif-filter="${t.id}" class="px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeFilter === t.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }">${esc(t.label)}</button>`
                )
                .join('')}
            </div>

            <div class="flex items-center gap-1.5">
              ${
                perm !== 'granted' || !prefs.browser_enabled
                  ? `<button type="button" id="notif-enable-pwa-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap">
                      <i data-lucide="bell-ring" class="w-3.5 h-3.5"></i>
                      Aktifkan Notifikasi PWA
                    </button>`
                  : `<button type="button" id="notif-test-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap">
                      <i data-lucide="send" class="w-3.5 h-3.5"></i>
                      Uji Notifikasi
                    </button>`
              }
            </div>
          </div>

          <div class="max-h-[65vh] overflow-y-auto">
            ${
              activeFilter === 'settings'
                ? `
              <form id="notif-prefs-form" class="p-5 space-y-4 text-sm">
                ${
                  iosNeedInstall
                    ? `<div class="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                        <strong>Pengguna iPhone / iPad (iOS):</strong> Ketuk tombol <strong>Bagikan (Share)</strong> di Safari → pilih <strong>Tambahkan ke Layar Utama</strong>, lalu buka aplikasi dari ikon layar utama agar izin notifikasi PWA dapat diaktifkan.
                      </div>`
                    : ''
                }
                <div class="space-y-3">
                  <label class="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <div>
                      <div class="font-semibold text-slate-900 dark:text-white text-sm">Notifikasi Browser / PWA di Perangkat</div>
                      <div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Tampilkan notifikasi otomatis di bilah HP/desktop saat ada aktivitas operasional baru (pesanan, disposisi, approval, stok menipis, jatuh tempo).</div>
                    </div>
                    <input type="checkbox" name="browser_enabled" ${prefs.browser_enabled && perm === 'granted' ? 'checked' : ''} class="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                  </label>

                  <label class="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <div>
                      <div class="font-semibold text-slate-900 dark:text-white text-sm">Suara Pengingat Halus</div>
                      <div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Bunyikan nada singkat ketika status operasional baru terdeteksi saat aplikasi terbuka.</div>
                    </div>
                    <input type="checkbox" name="sound_enabled" ${prefs.sound_enabled ? 'checked' : ''} class="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                  </label>

                  <label class="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <div>
                      <div class="font-semibold text-slate-900 dark:text-white text-sm">Ringkasan Harian Saat Membuka Aplikasi</div>
                      <div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Kirim 1 notifikasi ringkasan setiap hari jika masih ada antrean penting atau tenggat yang belum selesai.</div>
                    </div>
                    <input type="checkbox" name="auto_digest_on_open" ${prefs.auto_digest_on_open ? 'checked' : ''} class="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                  </label>
                </div>

                <div class="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div>
                    <div class="font-semibold text-slate-900 dark:text-white text-sm">Integrasi Web Push Server (VAPID — Opsional)</div>
                    <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Isi jika hosting Anda sudah menjalankan server pengirim Push agar notifikasi tetap masuk walau aplikasi ditutup. Skema tabel <code>push_subscriptions</code> sudah tersedia di file SQL.</p>
                  </div>
                  <div class="grid grid-cols-1 gap-3">
                    <div>
                      <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">VAPID Public Key</label>
                      <input type="text" name="vapid_public_key" value="${esc(prefs.vapid_public_key || '')}" placeholder="BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs" />
                    </div>
                    <div>
                      <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Endpoint API Pendaftaran Subscription (POST JSON)</label>
                      <input type="url" name="push_endpoint_url" value="${esc(prefs.push_endpoint_url || '')}" placeholder="https://domainanda.com/api/push/subscribe" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs" />
                    </div>
                  </div>
                </div>

                <div class="flex justify-end gap-2 pt-2">
                  <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Simpan Pengaturan</button>
                </div>
              </form>
            `
                : filtered.length
                ? `
              <div class="divide-y divide-slate-100 dark:divide-slate-800">
                ${filtered
                  .map((a) => {
                    const isRead = Boolean(readMap[a.id]);
                    const sevLabel = a.severity === 'critical' ? 'Kritis' : a.severity === 'warning' ? 'Perhatian' : 'Info';
                    const sevCls =
                      a.severity === 'critical'
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : a.severity === 'warning'
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : 'text-blue-600 dark:text-blue-400 font-medium';
                    return `
                      <div class="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isRead ? 'bg-white dark:bg-slate-900 opacity-75' : 'bg-slate-50/70 dark:bg-slate-800/30'
                      }">
                        <div class="min-w-0 space-y-1">
                          <div class="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span class="${sevCls}">${sevLabel}</span>
                            <span>·</span>
                            <span>${esc(a.category)}</span>
                            ${!isRead ? '<span>·</span><span class="text-slate-900 dark:text-white font-semibold">Baru</span>' : ''}
                          </div>
                          <div class="text-sm font-semibold text-slate-900 dark:text-white leading-snug">${esc(a.title)}</div>
                          <div class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">${esc(a.body)}</div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          ${
                            a.waPhone && a.waMessage
                              ? `<button type="button" data-notif-wa="${esc(a.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">Kirim WA</button>`
                              : ''
                          }
                          <button type="button" data-notif-go="${esc(a.id)}" data-notif-tab="${esc(a.tab)}" class="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap">Buka Menu</button>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>
            `
                : `
              <div class="px-6 py-12 text-center">
                <div class="text-sm font-semibold text-slate-700 dark:text-slate-200">Semua aktivitas operasional terpantau aman</div>
                <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Tidak ada antrean, jatuh tempo, atau peringatan baru pada filter ini.</p>
              </div>
            `
            }
          </div>
        </div>
      `);

      // Bind modal events
      document.querySelectorAll('[data-notif-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeFilter = btn.getAttribute('data-notif-filter') || 'all';
          renderModal();
        });
      });

      const markAllBtn = document.getElementById('notif-mark-all-btn');
      if (markAllBtn) {
        markAllBtn.addEventListener('click', () => {
          markAllRead(freshTenant);
          renderModal();
        });
      }

      const enableBtn = document.getElementById('notif-enable-pwa-btn');
      if (enableBtn) {
        enableBtn.addEventListener('click', async () => {
          await requestPermissionAndEnable(freshTenant);
          renderModal();
        });
      }

      const testBtn = document.getElementById('notif-test-btn');
      if (testBtn) {
        testBtn.addEventListener('click', async () => {
          const sample = alerts[0];
          const ok = await showNativeNotification(freshTenant, {
            title: `${freshTenant.name} · Uji Notifikasi PWA`,
            body: sample ? sample.title : 'Notifikasi perangkat berhasil terhubung dengan mdigi.my.id.',
            tab: sample ? sample.tab : 'dashboard',
            tag: `mdigi-test-${Date.now()}`,
          });
          if (prefs.sound_enabled) playSubtleChime();
          if (global.UI && global.UI.toast) {
            global.UI.toast(ok ? 'Notifikasi uji coba dikirim ke perangkat Anda!' : 'Gagal mengirim notifikasi — cek izin browser.', ok ? 'success' : 'warning');
          }
        });
      }

      const prefsForm = document.getElementById('notif-prefs-form');
      if (prefsForm) {
        prefsForm.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const fd = new FormData(prefsForm);
          const wantBrowser = fd.get('browser_enabled') === 'on';
          const next = savePrefs(freshTenant.id, {
            browser_enabled: wantBrowser,
            sound_enabled: fd.get('sound_enabled') === 'on',
            auto_digest_on_open: fd.get('auto_digest_on_open') === 'on',
            vapid_public_key: String(fd.get('vapid_public_key') || '').trim(),
            push_endpoint_url: String(fd.get('push_endpoint_url') || '').trim(),
          });
          if (wantBrowser && getNotificationPermission() !== 'granted') {
            await requestPermissionAndEnable(freshTenant);
          } else if (wantBrowser && next.vapid_public_key) {
            await subscribeWebPushIfConfigured(freshTenant);
          }
          if (global.UI && global.UI.toast) {
            global.UI.toast('Pengaturan notifikasi PWA disimpan.', 'success');
          }
          renderModal();
        });
      }

      document.querySelectorAll('[data-notif-go]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const aid = btn.getAttribute('data-notif-go');
          const targetTab = btn.getAttribute('data-notif-tab');
          markOneRead(freshTenant, aid);
          global.UI.closeModal();
          if (typeof onNavigate === 'function' && targetTab) {
            onNavigate(targetTab);
          }
        });
      });

      document.querySelectorAll('[data-notif-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const aid = btn.getAttribute('data-notif-wa');
          const alertObj = alerts.find((x) => x.id === aid);
          if (!alertObj) return;
          markOneRead(freshTenant, aid);
          global.UI.openWaModal({
            phone: alertObj.waPhone,
            recipientName: alertObj.waName,
            title: `Tindak Lanjut WA — ${alertObj.category}`,
            message: alertObj.waMessage,
          });
        });
      });
    };

    renderModal();
  }

  global.AppNotifications = {
    collectOperationalAlerts,
    getUnreadCount,
    markAllRead,
    markOneRead,
    getPrefs,
    savePrefs,
    getNotificationPermission,
    requestPermissionAndEnable,
    subscribeWebPushIfConfigured,
    showNativeNotification,
    handleTenantUpdate,
    syncTenant,
    renderBellButton,
    updateBellBadges,
    openCenterModal,
  };
})(window);
