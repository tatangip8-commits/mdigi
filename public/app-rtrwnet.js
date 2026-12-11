/**
 * mdigi Billing WiFi / RT-RW Net — Manajemen Pelanggan PPPoE, Tagihan Bulanan, Auto-Isolir MikroTik, Voucher Hotspot, ODP & Portal Pelanggan
 * Modul lengkap untuk ISP Lokal, RT-RW Net, WiFi Rumahan FTTH/Wireless & Voucher Hotspot.
 * Fitur utama:
 * - Data Pelanggan & PPPoE (ID Pelanggan, Username PPPoE, Paket Mbps, ODP/Port, Status Aktif/Isolir/Putus) + Generator Script MikroTik
 * - Generator Tagihan Bulanan Massal + Auto-Isolir Pelanggan Telat + Pembayaran Tunai/Transfer/QRIS Dinamis 0% (otomatis buka isolir & masuk BKU)
 * - Cetak Struk Thermal 58mm / Nota A5 & Kirim Tagihan / Notif Isolir via WhatsApp 1-Klik
 * - Master Paket Bandwidth & Generator Batch Voucher Hotspot + Export Script MikroTik Hotspot & Cetak Voucher 58mm
 * - Monitoring ODP / Access Point & Kapasitas Port per Wilayah
 * - Tiket Gangguan Teknisi (LOS Merah, Lambat, Material ke BKU) & Portal Cek Tagihan Mandiri Pelanggan
 */
(function (global) {
  'use strict';

  const VIEW_STATE = {
    custStatus: 'Semua',
    custSearch: '',
    invPeriod: '',
    invStatus: 'Semua',
    invSearch: '',
    voucherFilter: 'Tersedia',
    ticketStatus: 'Semua',
    portalQuery: '',
    onlinePppoeMap: {},
    onlineSyncedAt: '',
  };

  function esc(v) {
    if (typeof global.escapeHtml === 'function') return global.escapeHtml(v);
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function rp(n) {
    if (typeof global.formatRp === 'function') return global.formatRp(n);
    return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
  }

  function safeNum(v, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fb || 0);
  }

  function today() {
    if (typeof global.todayISO === 'function') return global.todayISO();
    return new Date().toISOString().slice(0, 10);
  }

  function curMonth() {
    if (typeof global.currentMonthISO === 'function') return global.currentMonthISO();
    return today().slice(0, 7);
  }

  function diffDays(fromIso, toIso) {
    if (!fromIso || !toIso) return 0;
    const a = new Date(String(fromIso).slice(0, 10) + 'T00:00:00');
    const b = new Date(String(toIso).slice(0, 10) + 'T00:00:00');
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function makeId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function randCode(len) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < (len || 6); i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function refreshIconsSafe() {
    if (typeof global.refreshIcons === 'function') global.refreshIcons();
  }

  function copyTextSafe(text, label) {
    if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(() => {
        global.UI.toast(`${label || 'Teks'} berhasil disalin ke clipboard.`, 'success');
      }).catch(() => {
        global.UI.toast('Gagal menyalin otomatis. Silakan salin manual dari kotak teks.', 'info');
      });
    } else {
      global.UI.toast('Silakan salin manual dari kotak script.', 'info');
    }
  }

  function ensureData(tenant) {
    if (!tenant.data || typeof tenant.data !== 'object') tenant.data = {};
    const d = tenant.data;
    if (!d.wifi_config || typeof d.wifi_config !== 'object') {
      d.wifi_config = {
        due_day: 10,
        grace_days: 3,
        psb_fee: 150000,
        isolir_profile: 'isolir-tagihan',
        mikrotik_host: '192.168.88.1',
        mikrotik_api_enabled: false,
        mikrotik_api_url: '',
        mikrotik_user: '',
        mikrotik_pass: '',
        mikrotik_verify_tls: false,
        mikrotik_last_info: '',
        cs_hours: '07:00 - 21:00 WIB',
        wa_footer: 'Pembayaran bisa lewat QRIS 0% atau transfer rekening resmi kami. Terima kasih telah berlangganan.',
      };
    }
    if (!Array.isArray(d.wifi_packages)) d.wifi_packages = [];
    if (!Array.isArray(d.wifi_odps)) d.wifi_odps = [];
    if (!Array.isArray(d.wifi_customers)) d.wifi_customers = [];
    if (!Array.isArray(d.wifi_invoices)) d.wifi_invoices = [];
    if (!Array.isArray(d.wifi_vouchers)) d.wifi_vouchers = [];
    if (!Array.isArray(d.wifi_tickets)) d.wifi_tickets = [];
    return d;
  }

  function getMikrotikIsolirScript(cust, cfg, action) {
    const user = String(cust.pppoe_user || cust.customer_code || 'pelanggan').replace(/"/g, '');
    const isolirProf = String((cfg && cfg.isolir_profile) || 'isolir-tagihan').replace(/"/g, '');
    const normalProf = String(cust.mikrotik_profile || cust.package_name || 'default').replace(/"/g, '');
    if (action === 'isolir') {
      return `/ppp secret set [find name="${user}"] profile="${isolirProf}" comment="ISOLIR-${today()}"\n/ppp active remove [find name="${user}"]`;
    }
    return `/ppp secret set [find name="${user}"] profile="${normalProf}" comment="AKTIF-${today()}"\n/ppp active remove [find name="${user}"]`;
  }

  function isMikrotikApiReady(cfg) {
    return Boolean(
      cfg &&
      cfg.mikrotik_api_enabled &&
      String(cfg.mikrotik_api_url || '').trim() &&
      String(cfg.mikrotik_user || '').trim() &&
      global.CloudSync &&
      typeof global.CloudSync.callMikrotik === 'function'
    );
  }

  async function execMikrotikIsolirOrFallback(tenant, cust, cfg, action, modalTitle, modalSubtitle) {
    const script = getMikrotikIsolirScript(cust, cfg, action);
    if (!isMikrotikApiReady(cfg)) {
      openMikrotikScriptModal(modalTitle, modalSubtitle, script);
      return;
    }
    const targetProfile = action === 'isolir'
      ? String((cfg && cfg.isolir_profile) || 'isolir-tagihan').trim()
      : String(cust.mikrotik_profile || cust.package_name || 'default').trim();
    const pppUser = String(cust.pppoe_user || cust.customer_code || '').trim();
    if (!pppUser) {
      openMikrotikScriptModal(modalTitle, modalSubtitle, script);
      return;
    }

    global.UI.toast(`Mengirim perintah ${action === 'isolir' ? 'ISOLIR' : 'BUKA ISOLIR'} ke RouterOS untuk ${pppUser}...`, 'info');
    const res = await global.CloudSync.callMikrotik(tenant.id, {
      op: 'ppp_set_profile',
      router_url: cfg.mikrotik_api_url,
      username: cfg.mikrotik_user,
      password: cfg.mikrotik_pass || '',
      verify_tls: Boolean(cfg.mikrotik_verify_tls),
      pppoe_user: pppUser,
      profile: targetProfile,
      comment: `${action === 'isolir' ? 'ISOLIR' : 'AKTIF'}-${today()}`,
    });

    if (res && res.ok) {
      global.UI.toast(
        `MikroTik REST API sukses: PPPoE "${pppUser}" dipindah ke profile "${targetProfile}" (${res.disconnected_sessions || 0} sesi aktif di-reset).`,
        'success'
      );
      return;
    }
    global.UI.toast(`Koneksi langsung MikroTik gagal (${(res && res.error) || 'offline'}). Menampilkan Script Winbox sebagai cadangan.`, 'warning');
    openMikrotikScriptModal(modalTitle, `${modalSubtitle} (Fallback karena: ${(res && res.error) || 'router tidak terjangkau'})`, script);
  }

  async function execMikrotikBatchIsolirOrFallback(tenant, newlyIsolated, cfg, grace) {
    const batchScript = newlyIsolated.map((c) => getMikrotikIsolirScript(c, cfg, 'isolir')).join('\n');
    if (!isMikrotikApiReady(cfg)) {
      openMikrotikScriptModal(
        `Auto-Isolir Batch (${newlyIsolated.length} Pelanggan)`,
        `Semua pelanggan lewat H+${grace} jatuh tempo telah diubah ke status Isolir.`,
        batchScript
      );
      return;
    }

    let okCount = 0;
    const failedCusts = [];
    global.UI.toast(`Mengeksekusi Auto-Isolir langsung ke RouterOS untuk ${newlyIsolated.length} pelanggan...`, 'info');
    for (const c of newlyIsolated) {
      const pppUser = String(c.pppoe_user || c.customer_code || '').trim();
      const res = await global.CloudSync.callMikrotik(tenant.id, {
        op: 'ppp_set_profile',
        router_url: cfg.mikrotik_api_url,
        username: cfg.mikrotik_user,
        password: cfg.mikrotik_pass || '',
        verify_tls: Boolean(cfg.mikrotik_verify_tls),
        pppoe_user: pppUser,
        profile: String(cfg.isolir_profile || 'isolir-tagihan').trim(),
        comment: `ISOLIR-${today()}`,
      });
      if (res && res.ok) {
        okCount += 1;
      } else {
        failedCusts.push(c);
      }
    }

    if (failedCusts.length === 0) {
      global.UI.toast(`Auto-Isolir langsung sukses! ${okCount} pelanggan langsung terisolir di MikroTik.`, 'success');
    } else {
      global.UI.toast(`${okCount} berhasil via API, ${failedCusts.length} gagal (tampilkan script cadangan).`, 'warning');
      openMikrotikScriptModal(
        `Sisa Auto-Isolir (${failedCusts.length} Pelanggan)`,
        `${okCount} pelanggan sudah diisolir otomatis via RouterOS REST API. Jalankan script berikut untuk sisanya:`,
        failedCusts.map((c) => getMikrotikIsolirScript(c, cfg, 'isolir')).join('\n')
      );
    }
  }

  function buildInvoiceWaText(tenant, inv, isIsolir) {
    const d = ensureData(tenant);
    const cfg = d.wifi_config;
    const statusLine = isIsolir
      ? `*PEMBERITAHUAN ISOLIR LAYANAN INTERNET*`
      : `*TAGIHAN INTERNET BULANAN — ${tenant.name}*`;
    return [
      statusLine,
      `ID Pelanggan: ${inv.customer_code}`,
      `Nama: ${inv.customer_name}`,
      `Paket: ${inv.package_name}`,
      `Periode: ${inv.period}`,
      `Jatuh Tempo: ${inv.due_date}`,
      `Nominal: *${rp(inv.total)}*`,
      inv.status === 'Lunas'
        ? `Status: *LUNAS* (${inv.paid_date || today()} · ${inv.payment_method || 'Tunai'})`
        : isIsolir
        ? `Status: *TERISOLIR* — Mohon segera lakukan pembayaran agar koneksi internet aktif kembali otomatis.`
        : `Status: *BELUM BAYAR*`,
      tenant.settings && tenant.settings.bank_account ? `Transfer: ${tenant.settings.bank_account}` : '',
      cfg.wa_footer || '',
    ].filter(Boolean).join('\n');
  }

  function openMikrotikScriptModal(title, subtitle, scriptText) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">${esc(title)}</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(subtitle)}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-5 space-y-3">
          <p class="text-xs text-slate-600">Salin perintah di bawah lalu tempel ke <strong>Winbox → New Terminal</strong> pada router MikroTik Anda:</p>
          <textarea id="wifi-mt-script-box" readonly rows="8" class="w-full p-3 rounded-lg bg-slate-900 text-emerald-300 font-mono text-xs leading-relaxed border border-slate-700">${esc(scriptText)}</textarea>
          <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Tutup</button>
            <button type="button" id="wifi-copy-mt-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i>
              Salin Script MikroTik
            </button>
          </div>
        </div>
      </div>
    `);
    refreshIconsSafe();
    const copyBtn = document.getElementById('wifi-copy-mt-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => copyTextSafe(scriptText, 'Script MikroTik'));
    }
  }

  function openInvoicePrintModal(tenant, inv) {
    const s = tenant.settings || {};
    const html58 = `
      <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="font-bold text-sm uppercase">${esc(tenant.name)}</div>
        ${s.address ? `<div class="text-[10px]">${esc(s.address)}</div>` : ''}
        ${s.admin_wa ? `<div class="text-[10px]">CS WA: ${esc(s.admin_wa)}</div>` : ''}
      </div>
      <div class="text-[11px] space-y-0.5 mb-2">
        <div class="flex justify-between"><span>No. Inv</span><span class="font-mono">${esc(inv.invoice_no)}</span></div>
        <div class="flex justify-between"><span>ID Plg</span><span class="font-mono">${esc(inv.customer_code)}</span></div>
        <div class="flex justify-between"><span>Nama</span><span class="font-semibold">${esc(inv.customer_name)}</span></div>
        <div class="flex justify-between"><span>Periode</span><span class="font-mono">${esc(inv.period)}</span></div>
        <div class="flex justify-between"><span>Jatuh Tempo</span><span class="font-mono">${esc(inv.due_date)}</span></div>
      </div>
      <div class="border-t border-b border-dashed border-slate-400 py-2 my-2 space-y-1 text-[11px]">
        <div class="flex justify-between"><span>${esc(inv.package_name)}</span><span class="font-mono">${rp(inv.amount)}</span></div>
        ${safeNum(inv.other_fee) > 0 ? `<div class="flex justify-between"><span>Biaya Tambahan</span><span class="font-mono">${rp(inv.other_fee)}</span></div>` : ''}
        ${safeNum(inv.discount) > 0 ? `<div class="flex justify-between"><span>Diskon</span><span class="font-mono">-${rp(inv.discount)}</span></div>` : ''}
      </div>
      <div class="flex justify-between font-bold text-xs mb-2">
        <span>TOTAL</span>
        <span class="font-mono">${rp(inv.total)}</span>
      </div>
      <div class="text-center border-t border-dashed border-slate-400 pt-2 text-[10px]">
        <div class="font-bold">${inv.status === 'Lunas' ? `LUNAS (${esc(inv.payment_method || 'Tunai')})` : 'BELUM LUNAS'}</div>
        ${inv.paid_date ? `<div>Tgl Bayar: ${esc(inv.paid_date)}</div>` : ''}
        <div class="mt-1">${esc(s.footer_note || 'Terima kasih atas pembayaran tepat waktu.')}</div>
      </div>
    `;

    const htmlA5 = `
      <div class="p-4">
        <div class="flex items-start justify-between border-b border-slate-300 pb-3 mb-4">
          <div>
            <h2 class="font-display font-bold text-lg text-slate-900">${esc(tenant.name)}</h2>
            <p class="text-xs text-slate-600">${esc(s.address || 'Layanan Internet Broadband & RT-RW Net')}</p>
            ${s.admin_wa ? `<p class="text-xs text-slate-500">WhatsApp CS: ${esc(s.admin_wa)}</p>` : ''}
          </div>
          <div class="text-right">
            <div class="text-xs font-semibold text-slate-500">KWITANSI TAGIHAN INTERNET</div>
            <div class="font-mono font-bold text-sm text-slate-900">${esc(inv.invoice_no)}</div>
            <div class="text-xs mt-1 font-semibold ${inv.status === 'Lunas' ? 'text-emerald-700' : 'text-amber-700'}">${esc(inv.status.toUpperCase())}</div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-4 text-xs mb-4">
          <div>
            <div class="text-slate-500">Pelanggan</div>
            <div class="font-bold text-slate-900 text-sm">${esc(inv.customer_name)}</div>
            <div class="font-mono text-slate-600">ID: ${esc(inv.customer_code)} · PPPoE: ${esc(inv.pppoe_user || '-')}</div>
          </div>
          <div class="text-right">
            <div class="text-slate-500">Periode Tagihan</div>
            <div class="font-mono font-bold text-slate-900">${esc(inv.period)}</div>
            <div class="text-slate-600">Jatuh Tempo: ${esc(inv.due_date)}</div>
          </div>
        </div>
        <table class="w-full text-xs border border-slate-200 mb-4">
          <thead class="bg-slate-100">
            <tr>
              <th class="text-left px-3 py-2 font-semibold">Deskripsi Layanan</th>
              <th class="text-right px-3 py-2 font-semibold">Nominal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            <tr>
              <td class="px-3 py-2">Langganan Internet — ${esc(inv.package_name)} (Periode ${esc(inv.period)})</td>
              <td class="px-3 py-2 text-right font-mono">${rp(inv.amount)}</td>
            </tr>
            ${safeNum(inv.other_fee) > 0 ? `<tr><td class="px-3 py-2">Biaya Tambahan / Alat</td><td class="px-3 py-2 text-right font-mono">${rp(inv.other_fee)}</td></tr>` : ''}
            ${safeNum(inv.discount) > 0 ? `<tr><td class="px-3 py-2">Diskon / Penyesuaian</td><td class="px-3 py-2 text-right font-mono">-${rp(inv.discount)}</td></tr>` : ''}
          </tbody>
          <tfoot class="bg-slate-50 font-bold">
            <tr>
              <td class="px-3 py-2.5 text-right">TOTAL TAGIHAN</td>
              <td class="px-3 py-2.5 text-right font-mono text-sm">${rp(inv.total)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-200">
          <div>${s.bank_account ? `Rekening: ${esc(s.bank_account)}` : esc(s.footer_note || '')}</div>
          <div>${inv.paid_date ? `Dibayar ${esc(inv.paid_date)} (${esc(inv.payment_method || 'Tunai')})` : 'Simpan bukti pembayaran ini.'}</div>
        </div>
      </div>
    `;

    global.UI.openPrintModal({
      title: `Kwitansi ${inv.invoice_no}`,
      paper: '58mm',
      htmlByPaper: { '58mm': html58, A5: htmlA5, A4: htmlA5 },
      waSummary: buildInvoiceWaText(tenant, inv, false),
      waPhone: inv.customer_wa || '',
      waName: inv.customer_name || '',
    });
  }

  function openVoucherPrintModal(tenant, voucher) {
    const html58 = `
      <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="font-bold text-sm uppercase">${esc(tenant.name)}</div>
        <div class="text-[10px]">VOUCHER HOTSPOT WIFI</div>
      </div>
      <div class="text-center py-2">
        <div class="text-[10px] text-slate-600">KODE LOGIN VOUCHER</div>
        <div class="font-mono font-extrabold text-lg tracking-widest border border-slate-800 rounded py-1.5 my-1">${esc(voucher.code)}</div>
        <div class="text-[11px] font-semibold">${esc(voucher.profile_name)} · ${esc(voucher.duration_label)}</div>
        <div class="font-mono font-bold text-xs mt-0.5">${rp(voucher.price)}</div>
      </div>
      <div class="border-t border-dashed border-slate-400 pt-2 text-[10px] text-center space-y-0.5">
        <div>1. Sambungkan ke WiFi ${esc(tenant.name)}</div>
        <div>2. Masukkan kode di halaman login</div>
        <div>Dicetak: ${esc(today())}</div>
      </div>
    `;
    global.UI.openPrintModal({
      title: `Voucher WiFi ${voucher.code}`,
      paper: '58mm',
      htmlByPaper: { '58mm': html58, A5: html58 },
      waSummary: `*VOUCHER WIFI ${tenant.name}*\nKode Login: *${voucher.code}*\nPaket: ${voucher.profile_name} (${voucher.duration_label})\nHarga: ${rp(voucher.price)}`,
    });
  }

  function settleInvoice(tenantId, invId, method, rerender) {
    let paidInv = null;
    let unisolatedCust = null;
    let cfgSnap = null;
    global.API.mutateTenant(tenantId, (t) => {
      const d = ensureData(t);
      cfgSnap = d.wifi_config;
      const inv = d.wifi_invoices.find((x) => x.id === invId);
      if (!inv || inv.status === 'Lunas') return;
      inv.status = 'Lunas';
      inv.paid_date = today();
      inv.payment_method = method || 'Tunai';
      paidInv = Object.assign({}, inv);

      // Buka isolir otomatis jika pelanggan sebelumnya berstatus Isolir
      const cust = d.wifi_customers.find((c) => c.id === inv.customer_id || c.customer_code === inv.customer_code);
      if (cust && cust.status === 'Isolir') {
        cust.status = 'Aktif';
        unisolatedCust = Object.assign({}, cust);
      }

      t.cashflow = t.cashflow || [];
      t.cashflow.unshift({
        id: makeId('cf-wifi'),
        date: today(),
        type: 'in',
        category: 'Iuran Internet Bulanan',
        desc: `Bayar WiFi ${inv.customer_code} (${inv.customer_name}) — ${inv.period} [${method || 'Tunai'}]`,
        amount: safeNum(inv.total, 0),
        ref: inv.invoice_no,
      });
    });

    if (paidInv) {
      global.UI.toast(
        unisolatedCust
          ? `Tagihan ${paidInv.customer_name} LUNAS & status isolir dibuka otomatis!`
          : `Tagihan ${paidInv.customer_name} (${rp(paidInv.total)}) LUNAS & tercatat ke BKU.`,
        'success'
      );
      rerender();
      if (unisolatedCust) {
        const freshTenant = (global.API && global.API.getTenant && global.API.getTenant(tenantId)) || { id: tenantId };
        execMikrotikIsolirOrFallback(
          freshTenant,
          unisolatedCust,
          cfgSnap,
          'aktifkan',
          `Buka Isolir — ${unisolatedCust.name}`,
          `Tagihan sudah lunas. Jalankan script ini di MikroTik untuk mengaktifkan kembali PPPoE.`
        );
      }
    }
  }

  function openPayInvoiceModal(tenant, inv, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Terima Pembayaran Tagihan</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(inv.invoice_no)} · ${esc(inv.customer_name)}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-5 space-y-4">
          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 flex items-center justify-between">
            <div>
              <div class="text-xs text-slate-500">${esc(inv.package_name)} · Periode ${esc(inv.period)}</div>
              <div class="font-mono font-bold text-xl text-slate-900 mt-0.5 tabular-nums">${rp(inv.total)}</div>
            </div>
            <div class="text-right text-xs text-slate-500 font-mono">JT: ${esc(inv.due_date)}</div>
          </div>
          <div class="grid grid-cols-1 gap-2.5">
            <button type="button" id="wifi-pay-tunai" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              <i data-lucide="banknote" class="w-4 h-4"></i>
              Lunas Tunai / Kolektor
            </button>
            <button type="button" id="wifi-pay-transfer" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
              <i data-lucide="landmark" class="w-4 h-4"></i>
              Lunas Transfer Bank
            </button>
            <button type="button" id="wifi-pay-qris" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-600 text-white text-sm font-semibold hover:bg-cyan-700">
              <i data-lucide="qr-code" class="w-4 h-4"></i>
              Bayar QRIS Dinamis 0%
            </button>
          </div>
        </div>
      </div>
    `);
    refreshIconsSafe();
    const bTunai = document.getElementById('wifi-pay-tunai');
    const bTrf = document.getElementById('wifi-pay-transfer');
    const bQris = document.getElementById('wifi-pay-qris');
    if (bTunai) bTunai.addEventListener('click', () => { global.UI.closeModal(); settleInvoice(tenant.id, inv.id, 'Tunai', rerender); });
    if (bTrf) bTrf.addEventListener('click', () => { global.UI.closeModal(); settleInvoice(tenant.id, inv.id, 'Transfer Bank', rerender); });
    if (bQris) {
      bQris.addEventListener('click', () => {
        global.UI.closeModal();
        global.UI.openQrisModal({
          title: `Tagihan WiFi ${inv.customer_code}`,
          subtitle: `${inv.customer_name} · ${inv.package_name} (${inv.period})`,
          merchantName: tenant.name,
          staticQris: tenant.settings && tenant.settings.qris_static,
          amount: safeNum(inv.total, 0),
          waPhone: inv.customer_wa || '',
          waName: inv.customer_name || '',
          waMessage: buildInvoiceWaText(tenant, inv, false),
          onConfirmPaid: () => settleInvoice(tenant.id, inv.id, 'QRIS Dinamis 0%', rerender),
        });
      });
    }
  }

  function openCustomerModal(tenant, existingCust, rerender) {
    const d = ensureData(tenant);
    const cfg = d.wifi_config;
    const isEdit = Boolean(existingCust);
    const nextNum = d.wifi_customers.length + 101;
    const defaultCode = isEdit ? existingCust.customer_code : `NET-${String(nextNum).padStart(4, '0')}`;
    const pkgs = d.wifi_packages;
    const odps = d.wifi_odps;

    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit Data Pelanggan' : 'Pasang Baru Pelanggan WiFi'}</h3>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="wifi-cust-form" class="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">ID Pelanggan</label>
              <input type="text" name="customer_code" required value="${esc(defaultCode)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
              <input type="text" name="name" required value="${esc(isEdit ? existingCust.name : '')}" placeholder="Contoh: Budi Santoso" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp (628...) *</label>
              <input type="text" name="phone" required value="${esc(isEdit ? existingCust.phone : '')}" placeholder="6281234567890" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Username PPPoE / IP Statis</label>
              <input type="text" name="pppoe_user" value="${esc(isEdit ? existingCust.pppoe_user : '')}" placeholder="budi.rt02@nusantara" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Alamat Pemasangan (Blok / RT / RW)</label>
            <input type="text" name="address" value="${esc(isEdit ? existingCust.address : '')}" placeholder="Jl. Melati No. 12 RT 02/RW 04" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Paket Langganan *</label>
              <select name="package_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                ${pkgs.map((p) => `<option value="${esc(p.id)}" ${isEdit && existingCust.package_id === p.id ? 'selected' : ''}>${esc(p.name)} (${esc(p.speed_label)}) — ${rp(p.monthly_price)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">ODP / Access Point</label>
              <select name="odp_code" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                <option value="">— Tanpa ODP —</option>
                ${odps.map((o) => `<option value="${esc(o.code)}" ${isEdit && existingCust.odp_code === o.code ? 'selected' : ''}>${esc(o.code)} · ${esc(o.area)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tgl Jatuh Tempo</label>
              <input type="number" name="due_day" min="1" max="28" value="${safeNum(isEdit ? existingCust.due_day : cfg.due_day, 10)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Status Koneksi</label>
              <select name="status" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                ${['Aktif', 'Isolir', 'Putus'].map((st) => `<option value="${st}" ${(isEdit ? existingCust.status : 'Aktif') === st ? 'selected' : ''}>${st}</option>`).join('')}
              </select>
            </div>
            ${!isEdit ? `
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya Pasang (PSB)</label>
              <input type="number" name="psb_fee" min="0" step="10000" value="${safeNum(cfg.psb_fee, 150000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>` : `
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">ONT / Router SN</label>
              <input type="text" name="ont_sn" value="${esc(existingCust.ont_sn || '')}" placeholder="ZTEGC81A22" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>`}
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">${isEdit ? 'Simpan Perubahan' : 'Simpan & Aktifkan'}</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('wifi-cust-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const pkgId = String(fd.get('package_id') || '');
        const pkg = pkgs.find((p) => p.id === pkgId) || pkgs[0] || { id: 'pkg-default', name: 'Home 20 Mbps', monthly_price: 200000, mikrotik_profile: 'home-20m' };
        const name = String(fd.get('name') || '').trim();
        const code = String(fd.get('customer_code') || '').trim() || defaultCode;
        const psb = isEdit ? 0 : Math.max(0, safeNum(fd.get('psb_fee'), 0));

        global.API.mutateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          if (isEdit) {
            const target = td.wifi_customers.find((c) => c.id === existingCust.id);
            if (target) {
              target.customer_code = code;
              target.name = name;
              target.phone = String(fd.get('phone') || '').trim();
              target.pppoe_user = String(fd.get('pppoe_user') || '').trim() || code.toLowerCase();
              target.address = String(fd.get('address') || '').trim();
              target.package_id = pkg.id;
              target.package_name = pkg.name;
              target.mikrotik_profile = pkg.mikrotik_profile || pkg.name;
              target.monthly_price = safeNum(pkg.monthly_price, 0);
              target.odp_code = String(fd.get('odp_code') || '').trim();
              target.due_day = Math.min(28, Math.max(1, safeNum(fd.get('due_day'), 10)));
              target.status = String(fd.get('status') || 'Aktif');
              target.ont_sn = String(fd.get('ont_sn') || '').trim();
            }
          } else {
            td.wifi_customers.unshift({
              id: makeId('cust'),
              customer_code: code,
              name,
              phone: String(fd.get('phone') || '').trim(),
              pppoe_user: String(fd.get('pppoe_user') || '').trim() || (name.toLowerCase().replace(/[^a-z0-9]+/g, '') + '@net'),
              address: String(fd.get('address') || '').trim(),
              package_id: pkg.id,
              package_name: pkg.name,
              mikrotik_profile: pkg.mikrotik_profile || pkg.name,
              monthly_price: safeNum(pkg.monthly_price, 0),
              odp_code: String(fd.get('odp_code') || '').trim(),
              ont_sn: '',
              join_date: today(),
              due_day: Math.min(28, Math.max(1, safeNum(fd.get('due_day'), 10))),
              status: String(fd.get('status') || 'Aktif'),
            });
            if (psb > 0) {
              t.cashflow = t.cashflow || [];
              t.cashflow.unshift({
                id: makeId('cf-psb'),
                date: today(),
                type: 'in',
                category: 'Biaya Pasang Baru (PSB)',
                desc: `Biaya Instalasi Baru ${code} (${name})`,
                amount: psb,
                ref: 'PSB-' + code,
              });
            }
          }
        });
        global.UI.closeModal();
        global.UI.toast(isEdit ? `Data pelanggan ${name} diperbarui.` : `Pelanggan baru ${name} berhasil didaftarkan.`, 'success');
        rerender();
      });
    }
  }

  function generateBulkInvoices(tenant, rerender) {
    const period = VIEW_STATE.invPeriod || curMonth();
    let createdCount = 0;
    global.API.mutateTenant(tenant.id, (t) => {
      const d = ensureData(t);
      const cfg = d.wifi_config;
      const activeCusts = d.wifi_customers.filter((c) => c.status === 'Aktif' || c.status === 'Isolir');
      activeCusts.forEach((c) => {
        const exists = d.wifi_invoices.some((i) => i.customer_id === c.id && i.period === period);
        if (exists) return;
        const dd = String(Math.min(28, Math.max(1, safeNum(c.due_day || cfg.due_day, 10)))).padStart(2, '0');
        const invNo = `INV-${period.replace('-', '')}-${String(d.wifi_invoices.length + 1).padStart(3, '0')}`;
        const price = safeNum(c.monthly_price, 0);
        d.wifi_invoices.unshift({
          id: makeId('inv'),
          invoice_no: invNo,
          customer_id: c.id,
          customer_code: c.customer_code,
          customer_name: c.name,
          customer_wa: c.phone || '',
          pppoe_user: c.pppoe_user || '',
          package_name: c.package_name,
          period,
          due_date: `${period}-${dd}`,
          amount: price,
          other_fee: 0,
          discount: 0,
          total: price,
          status: 'Belum Bayar',
          paid_date: null,
          payment_method: null,
        });
        createdCount++;
      });
    });

    if (createdCount > 0) {
      global.UI.toast(`${createdCount} tagihan bulanan periode ${period} berhasil diterbitkan.`, 'success');
      rerender();
    } else {
      global.UI.toast(`Semua pelanggan aktif sudah memiliki tagihan untuk periode ${period}.`, 'info');
    }
  }

  function runAutoIsolir(tenant, rerender) {
    const d = ensureData(tenant);
    const cfg = d.wifi_config;
    const grace = safeNum(cfg.grace_days, 3);
    const overdueCustIds = new Set();
    d.wifi_invoices.forEach((inv) => {
      if (inv.status !== 'Lunas' && diffDays(inv.due_date, today()) > grace) {
        overdueCustIds.add(inv.customer_id);
      }
    });

    const newlyIsolated = [];
    global.API.mutateTenant(tenant.id, (t) => {
      const td = ensureData(t);
      td.wifi_customers.forEach((c) => {
        if (overdueCustIds.has(c.id) && c.status === 'Aktif') {
          c.status = 'Isolir';
          newlyIsolated.push(Object.assign({}, c));
        }
      });
    });

    if (!newlyIsolated.length) {
      global.UI.toast(`Tidak ada pelanggan aktif baru yang melewati masa tenggang H+${grace} hari.`, 'info');
      return;
    }

    rerender();
    global.UI.toast(`${newlyIsolated.length} pelanggan telat ditandai ISOLIR.`, 'warning');
    execMikrotikBatchIsolirOrFallback(tenant, newlyIsolated, cfg, grace);
  }

  function openPackageModal(tenant, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Tambah Paket Langganan WiFi</h3>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="wifi-pkg-form" class="p-5 space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Paket *</label>
            <input type="text" name="name" required placeholder="Contoh: Paket Keluarga 30 Mbps" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kecepatan (Up/Down)</label>
              <input type="text" name="speed_label" required placeholder="30 Mbps" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Harga / Bulan (Rp)</label>
              <input type="number" name="monthly_price" required min="10000" step="5000" value="250000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Profile PPPoE MikroTik</label>
            <input type="text" name="mikrotik_profile" placeholder="paket-30mbps" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Paket</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const f = document.getElementById('wifi-pkg-form');
    if (f) {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(f);
        const name = String(fd.get('name') || '').trim();
        global.API.mutateTenant(tenant.id, (t) => {
          ensureData(t).wifi_packages.push({
            id: makeId('pkg'),
            name,
            speed_label: String(fd.get('speed_label') || '20 Mbps').trim(),
            monthly_price: Math.max(0, safeNum(fd.get('monthly_price'), 200000)),
            mikrotik_profile: String(fd.get('mikrotik_profile') || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).trim(),
          });
        });
        global.UI.closeModal();
        global.UI.toast(`Paket ${name} berhasil ditambahkan.`, 'success');
        rerender();
      });
    }
  }

  function openGenerateVoucherModal(tenant, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Generate Batch Voucher Hotspot</h3>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="wifi-vch-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Profil Hotspot</label>
              <input type="text" name="profile_name" required value="Voucher Harian" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Durasi Aktif</label>
              <select name="duration_label" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                <option value="6 Jam">6 Jam</option>
                <option value="24 Jam" selected>24 Jam (1 Hari)</option>
                <option value="7 Hari">7 Hari (Mingguan)</option>
                <option value="30 Hari">30 Hari (Bulanan)</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Harga (Rp)</label>
              <input type="number" name="price" min="1000" step="1000" value="5000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jumlah Kode</label>
              <input type="number" name="qty" min="1" max="50" value="10" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Prefix</label>
              <input type="text" name="prefix" maxlength="4" value="WF" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Generate Kode</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const f = document.getElementById('wifi-vch-form');
    if (f) {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(f);
        const profile = String(fd.get('profile_name') || 'Voucher Harian').trim();
        const dur = String(fd.get('duration_label') || '24 Jam');
        const price = Math.max(0, safeNum(fd.get('price'), 5000));
        const qty = Math.min(50, Math.max(1, safeNum(fd.get('qty'), 10)));
        const prefix = String(fd.get('prefix') || 'WF').toUpperCase().replace(/[^A-Z0-9]/g, '');

        global.API.mutateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          for (let i = 0; i < qty; i++) {
            td.wifi_vouchers.unshift({
              id: makeId('vch'),
              code: `${prefix}${randCode(5)}`,
              profile_name: profile,
              duration_label: dur,
              price,
              status: 'Tersedia',
              sold_date: null,
              created_date: today(),
            });
          }
        });
        global.UI.closeModal();
        global.UI.toast(`${qty} voucher hotspot berhasil dibuat.`, 'success');
        rerender();
      });
    }
  }

  function openOdpModal(tenant, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Tambah Titik ODP / Access Point</h3>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="wifi-odp-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode ODP *</label>
              <input type="text" name="code" required placeholder="ODP-RT04-A" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kapasitas Port</label>
              <select name="total_ports" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono">
                <option value="8" selected>8 Port</option>
                <option value="16">16 Port</option>
                <option value="24">24 Port</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Area / Wilayah *</label>
            <input type="text" name="area" required placeholder="Perumahan Griya Asri Blok C" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Patokan Tiang / Koordinat</label>
            <input type="text" name="location_note" placeholder="Depan Masjid Al-Ikhlas, Tiang PLN #14" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan ODP</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const f = document.getElementById('wifi-odp-form');
    if (f) {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(f);
        const code = String(fd.get('code') || '').trim().toUpperCase();
        global.API.mutateTenant(tenant.id, (t) => {
          ensureData(t).wifi_odps.push({
            id: makeId('odp'),
            code,
            area: String(fd.get('area') || '').trim(),
            location_note: String(fd.get('location_note') || '').trim(),
            total_ports: safeNum(fd.get('total_ports'), 8),
            status: 'Normal',
          });
        });
        global.UI.closeModal();
        global.UI.toast(`Titik ${code} berhasil ditambahkan.`, 'success');
        rerender();
      });
    }
  }

  const AppRtrwnet = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Ringkasan Jaringan', icon: 'wifi' },
        { id: 'pelanggan', label: 'Pelanggan & PPPoE', icon: 'users' },
        { id: 'tagihan', label: 'Tagihan & Isolir', icon: 'receipt' },
        { id: 'paket', label: 'Paket & Voucher', icon: 'ticket' },
        { id: 'odp', label: 'ODP & Area', icon: 'network' },
        { id: 'gangguan', label: role === 'pelanggan' ? 'Portal Pelanggan' : 'Tiket & Portal', icon: 'wrench' },
        { id: 'aruskas', label: 'Buku Kas (BKU)', icon: 'wallet' },
        { id: 'pengaturan', label: 'Tarif & Isolir', icon: 'sliders-horizontal' },
      ];
      return all.filter((item) => {
        if (global.API && typeof global.API.hasPermission === 'function') {
          return global.API.hasPermission('rtrwnet', role, item.id, tenant);
        }
        return role === 'pelanggan' ? item.id === 'gangguan' : true;
      });
    },

    getDefaultTab(role, tenant) {
      const nav = this.getNavItems(role, tenant);
      if (role === 'pelanggan' && nav.some((n) => n.id === 'gangguan')) return 'gangguan';
      return nav[0] ? nav[0].id : 'dashboard';
    },

    ensureData,

    render(container, tenant, opts) {
      const o = opts || {};
      const role = o.role || 'owner';
      const rerender = typeof o.onMutate === 'function'
        ? o.onMutate
        : typeof o.onRefresh === 'function'
        ? o.onRefresh
        : typeof o.rerender === 'function'
        ? o.rerender
        : () => {};
      const onNavigate = typeof o.onNavigate === 'function' ? o.onNavigate : () => {};

      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const activeTab = o.activeTab && allowedTabs.includes(o.activeTab)
        ? o.activeTab
        : this.getDefaultTab(role, tenant);

      const d = ensureData(tenant);
      const cfg = d.wifi_config;
      const canEdit = global.API && typeof global.API.hasPermission === 'function'
        ? global.API.hasPermission('rtrwnet', role, 'can_edit', tenant)
        : role !== 'pelanggan';
      const readOnly = !canEdit;

      if (activeTab === 'aruskas') {
        global.UI.renderCashflowView(container, tenant, { readOnly, onMutate: rerender });
        return;
      }

      if (activeTab === 'pengaturan') {
        container.innerHTML = `
          <div class="space-y-6">
            <form id="wifi-cfg-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div class="border-b border-slate-100 pb-4">
                <h2 class="font-display font-bold text-base text-slate-900">Pengaturan Tagihan, Auto-Isolir &amp; MikroTik</h2>
                <p class="text-xs text-slate-500 mt-0.5">Konfigurasi jatuh tempo, masa tenggang isolir, biaya pasang baru (PSB), dan profil isolir PPPoE router Anda.</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Jatuh Tempo Default</label>
                  <input type="number" name="due_day" min="1" max="28" value="${safeNum(cfg.due_day, 10)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Toleransi Isolir (Hari)</label>
                  <input type="number" name="grace_days" min="0" max="15" value="${safeNum(cfg.grace_days, 3)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya Pasang Baru / PSB (Rp)</label>
                  <input type="number" name="psb_fee" min="0" step="10000" value="${safeNum(cfg.psb_fee, 150000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Profile Isolir MikroTik</label>
                  <input type="text" name="isolir_profile" value="${esc(cfg.isolir_profile || 'isolir-tagihan')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">IP Router Utama / Winbox (Catatan)</label>
                  <input type="text" name="mikrotik_host" value="${esc(cfg.mikrotik_host || '192.168.88.1')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Layanan Teknisi / CS</label>
                  <input type="text" name="cs_hours" value="${esc(cfg.cs_hours || '07:00 - 21:00 WIB')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Footer Pesan WA Tagihan</label>
                <textarea name="wa_footer" rows="2" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">${esc(cfg.wa_footer || '')}</textarea>
              </div>

              <!-- KONEKSI LANGSUNG MIKROTIK ROUTEROS v7+ REST API -->
              <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div class="flex items-center gap-2">
                      <h3 class="font-display font-bold text-sm text-slate-900">Koneksi Langsung MikroTik REST API (RouterOS v7+)</h3>
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold ${cfg.mikrotik_api_enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}">${cfg.mikrotik_api_enabled ? 'AKTIF' : 'OPSIONAL'}</span>
                    </div>
                    <p class="text-[11px] text-slate-500 mt-0.5">Eksekusi Isolir, Buka Isolir otomatis saat lunas, dan pantau PPPoE Online langsung dari browser tanpa copy-paste Winbox.</p>
                  </div>
                  <label class="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800">
                    <input type="checkbox" name="mikrotik_api_enabled" ${cfg.mikrotik_api_enabled ? 'checked' : ''} class="w-4 h-4 rounded border-slate-300 text-emerald-600" />
                    <span>Aktifkan REST API</span>
                  </label>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div class="sm:col-span-1">
                    <label class="block text-xs font-semibold text-slate-700 mb-1">URL REST API MikroTik (IP Publik / DDNS)</label>
                    <input type="url" name="mikrotik_api_url" id="wifi-mt-url" value="${esc(cfg.mikrotik_api_url || '')}" placeholder="https://xxxx.sn.mynetname.net:443" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Username API RouterOS</label>
                    <input type="text" name="mikrotik_user" id="wifi-mt-user" value="${esc(cfg.mikrotik_user || '')}" placeholder="api-billing" autocomplete="off" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Password API RouterOS</label>
                    <input type="password" name="mikrotik_pass" id="wifi-mt-pass" value="${esc(cfg.mikrotik_pass || '')}" placeholder="••••••••" autocomplete="new-password" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                  </div>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label class="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input type="checkbox" name="mikrotik_verify_tls" id="wifi-mt-tls" ${cfg.mikrotik_verify_tls ? 'checked' : ''} class="rounded border-slate-300 text-emerald-600" />
                    <span>Verifikasi SSL ketat (matikan jika memakai sertifikat self-signed RouterOS)</span>
                  </label>
                  <button type="button" id="wifi-mt-test-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap">
                    <i data-lucide="plug-zap" class="w-3.5 h-3.5 text-emerald-400"></i>
                    Uji Koneksi RouterOS
                  </button>
                </div>

                <div id="wifi-mt-test-result" class="${cfg.mikrotik_last_info ? '' : 'hidden '}text-xs rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 px-3 py-2 font-mono">
                  ${esc(cfg.mikrotik_last_info || '')}
                </div>

                <div class="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg p-3 leading-relaxed">
                  <strong>Syarat Koneksi Langsung (Rp 0 biaya tambahan):</strong> Router menggunakan <strong>RouterOS v7+</strong> dengan layanan <code>www-ssl</code> aktif + <strong>IP Publik / IP Cloud DDNS MikroTik</strong> (atau VPN tunnel). Untuk router yang hanya berada di LAN lokal (<code>192.168.x.x</code>), sistem otomatis menyediakan <strong>Script Winbox 1-klik</strong>.
                </div>
              </div>

              ${canEdit ? `
              <div class="flex justify-end pt-2 border-t border-slate-100">
                <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700">
                  <i data-lucide="save" class="w-4 h-4"></i>
                  Simpan Pengaturan Jaringan
                </button>
              </div>` : ''}
            </form>
            <div id="wifi-shared-settings"></div>
          </div>
        `;
        const sharedBox = container.querySelector('#wifi-shared-settings') || document.getElementById('wifi-shared-settings');
        if (sharedBox && global.UI && typeof global.UI.renderSettingsView === 'function') {
          global.UI.renderSettingsView(sharedBox, tenant, { readOnly, onMutate: rerender });
        }

        const testMtBtn = document.getElementById('wifi-mt-test-btn');
        const testMtRes = document.getElementById('wifi-mt-test-result');
        if (testMtBtn) {
          testMtBtn.addEventListener('click', async () => {
            const urlVal = (document.getElementById('wifi-mt-url') && document.getElementById('wifi-mt-url').value.trim()) || '';
            const userVal = (document.getElementById('wifi-mt-user') && document.getElementById('wifi-mt-user').value.trim()) || '';
            const passVal = (document.getElementById('wifi-mt-pass') && document.getElementById('wifi-mt-pass').value) || '';
            const tlsVal = Boolean(document.getElementById('wifi-mt-tls') && document.getElementById('wifi-mt-tls').checked);
            if (!urlVal || !userVal) {
              global.UI.toast('Isi URL REST API dan Username RouterOS terlebih dahulu.', 'warning');
              return;
            }
            testMtBtn.disabled = true;
            if (testMtRes) {
              testMtRes.className = 'text-xs rounded-lg border border-slate-200 bg-white text-slate-700 px-3 py-2 font-mono';
              testMtRes.textContent = 'Menghubungi RouterOS REST API...';
            }
            const res = global.CloudSync && typeof global.CloudSync.callMikrotik === 'function'
              ? await global.CloudSync.callMikrotik(tenant.id, {
                  op: 'test',
                  router_url: urlVal,
                  username: userVal,
                  password: passVal,
                  verify_tls: tlsVal,
                })
              : { ok: false, error: 'Modul CloudSync tidak tersedia.' };
            testMtBtn.disabled = false;
            if (res && res.ok) {
              const infoStr = `TERHUBUNG: ${res.identity} · RouterOS ${res.version} (${res.board_name}) · Uptime ${res.uptime} · CPU ${res.cpu_load}% · PPPoE Online: ${res.active_pppoe_count}`;
              if (testMtRes) {
                testMtRes.className = 'text-xs rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 px-3 py-2 font-mono';
                testMtRes.textContent = infoStr;
              }
              if (canEdit) {
                global.API.mutateTenant(tenant.id, (t) => {
                  ensureData(t).wifi_config.mikrotik_last_info = infoStr;
                });
              }
              global.UI.toast(`Berhasil terhubung ke MikroTik ${res.identity}!`, 'success');
            } else {
              if (testMtRes) {
                testMtRes.className = 'text-xs rounded-lg border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2';
                testMtRes.textContent = (res && res.error) || 'Gagal terhubung ke MikroTik.';
              }
              global.UI.toast((res && res.error) || 'Gagal terhubung ke MikroTik.', 'warning');
            }
          });
        }

        const cfgForm = document.getElementById('wifi-cfg-form');
        if (cfgForm && canEdit) {
          cfgForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(cfgForm);
            global.API.mutateTenant(tenant.id, (t) => {
              const prevCfg = ensureData(t).wifi_config;
              ensureData(t).wifi_config = {
                due_day: Math.min(28, Math.max(1, safeNum(fd.get('due_day'), 10))),
                grace_days: Math.max(0, safeNum(fd.get('grace_days'), 3)),
                psb_fee: Math.max(0, safeNum(fd.get('psb_fee'), 150000)),
                isolir_profile: String(fd.get('isolir_profile') || 'isolir-tagihan').trim(),
                mikrotik_host: String(fd.get('mikrotik_host') || '192.168.88.1').trim(),
                mikrotik_api_enabled: fd.get('mikrotik_api_enabled') === 'on',
                mikrotik_api_url: String(fd.get('mikrotik_api_url') || '').trim(),
                mikrotik_user: String(fd.get('mikrotik_user') || '').trim(),
                mikrotik_pass: String(fd.get('mikrotik_pass') || ''),
                mikrotik_verify_tls: fd.get('mikrotik_verify_tls') === 'on',
                mikrotik_last_info: prevCfg.mikrotik_last_info || '',
                cs_hours: String(fd.get('cs_hours') || '07:00 - 21:00 WIB').trim(),
                wa_footer: String(fd.get('wa_footer') || '').trim(),
              };
            });
            global.UI.toast('Pengaturan billing WiFi & MikroTik REST API berhasil disimpan.', 'success');
            rerender();
          });
        }
        refreshIconsSafe();
        return;
      }

      if (activeTab === 'dashboard') {
        this._renderDashboard(container, tenant, d, canEdit, rerender, onNavigate);
      } else if (activeTab === 'pelanggan') {
        this._renderCustomers(container, tenant, d, canEdit, rerender);
      } else if (activeTab === 'tagihan') {
        this._renderInvoices(container, tenant, d, canEdit, rerender);
      } else if (activeTab === 'paket') {
        this._renderPackagesAndVouchers(container, tenant, d, canEdit, rerender);
      } else if (activeTab === 'odp') {
        this._renderOdp(container, tenant, d, canEdit, rerender);
      } else {
        this._renderTicketsAndPortal(container, tenant, d, role, canEdit, rerender);
      }
      refreshIconsSafe();
    },

    _renderDashboard(container, tenant, d, canEdit, rerender, onNavigate) {
      const custs = d.wifi_customers;
      const activeCusts = custs.filter((c) => c.status === 'Aktif');
      const isolirCusts = custs.filter((c) => c.status === 'Isolir');
      const month = curMonth();
      const paidMonth = d.wifi_invoices.filter((i) => i.status === 'Lunas' && (i.period === month || String(i.paid_date || '').startsWith(month)));
      const unpaidInvs = d.wifi_invoices.filter((i) => i.status !== 'Lunas');
      const overdueInvs = unpaidInvs.filter((i) => diffDays(i.due_date, today()) > 0);
      const revMonth = paidMonth.reduce((a, b) => a + safeNum(b.total), 0);
      const unpaidTotal = unpaidInvs.reduce((a, b) => a + safeNum(b.total), 0);
      const openTickets = d.wifi_tickets.filter((t) => t.status !== 'Selesai');
      const availVouchers = d.wifi_vouchers.filter((v) => v.status === 'Tersedia').length;

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Ringkasan Operasional Jaringan</h1>
              <p class="text-xs text-slate-500 mt-0.5">${esc(tenant.name)} · Periode ${esc(month)} · ${custs.length} total pelanggan terdaftar</p>
            </div>
            ${canEdit ? `
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="wifi-dash-gen" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                <i data-lucide="file-plus-2" class="w-3.5 h-3.5"></i>
                Terbitkan Tagihan Massal
              </button>
              <button type="button" id="wifi-dash-isolir" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 whitespace-nowrap">
                <i data-lucide="shield-ban" class="w-3.5 h-3.5"></i>
                Auto-Isolir Telat
              </button>
              <button type="button" id="wifi-dash-add" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
                <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
                Pasang Baru
              </button>
            </div>` : ''}
          </div>

          <!-- KPI Strip -->
          <div class="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Pelanggan Aktif</div>
              <div class="font-display font-bold text-2xl text-emerald-700 font-mono tabular-nums mt-1">${activeCusts.length}</div>
              <div class="text-[11px] text-slate-500 mt-1">Dari ${custs.length} pelanggan</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Status Terisolir</div>
              <div class="font-display font-bold text-2xl ${isolirCusts.length > 0 ? 'text-rose-600' : 'text-slate-900'} font-mono tabular-nums mt-1">${isolirCusts.length}</div>
              <div class="text-[11px] text-slate-500 mt-1">${overdueInvs.length} tagihan lewat JT</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Iuran Lunas Bulan Ini</div>
              <div class="font-display font-bold text-xl text-slate-900 font-mono tabular-nums mt-1">${rp(revMonth)}</div>
              <div class="text-[11px] text-emerald-700 mt-1">${paidMonth.length} kwitansi lunas</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Piutang Belum Bayar</div>
              <div class="font-display font-bold text-xl ${unpaidTotal > 0 ? 'text-amber-600' : 'text-slate-900'} font-mono tabular-nums mt-1">${rp(unpaidTotal)}</div>
              <div class="text-[11px] text-slate-500 mt-1">${unpaidInvs.length} tagihan tertunda</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4 col-span-2 lg:col-span-1">
              <div class="text-xs text-slate-500 font-medium">Tiket &amp; Voucher</div>
              <div class="font-display font-bold text-2xl ${openTickets.length > 0 ? 'text-amber-600' : 'text-slate-900'} font-mono tabular-nums mt-1">${openTickets.length}</div>
              <div class="text-[11px] text-slate-500 mt-1">Gangguan · ${availVouchers} voucher siap</div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <!-- Tagihan Jatuh Tempo & Belum Bayar -->
            <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 class="font-display font-bold text-sm text-slate-900">Tagihan Belum Lunas &amp; Perlu Ditagih</h2>
                  <p class="text-xs text-slate-500 mt-0.5">Terima pembayaran QRIS/Tunai atau kirim pengingat WA 1-klik.</p>
                </div>
                <button type="button" id="wifi-goto-tagihan" class="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap">Lihat Semua →</button>
              </div>
              <div class="overflow-x-auto">
                ${unpaidInvs.length === 0 ? `
                  <div class="p-8 text-center text-xs text-slate-500">Semua tagihan internet sudah lunas.</div>
                ` : `
                  <table class="w-full text-xs">
                    <thead class="bg-slate-50 text-slate-600 border-b border-slate-100">
                      <tr>
                        <th class="text-left px-4 py-2.5 font-semibold">Pelanggan</th>
                        <th class="text-left px-4 py-2.5 font-semibold">Paket / Periode</th>
                        <th class="text-right px-4 py-2.5 font-semibold">Nominal</th>
                        <th class="text-right px-4 py-2.5 font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${unpaidInvs.slice(0, 6).map((inv) => {
                        const over = diffDays(inv.due_date, today());
                        return `
                          <tr class="hover:bg-slate-50">
                            <td class="px-4 py-3">
                              <div class="font-semibold text-slate-900">${esc(inv.customer_name)}</div>
                              <div class="text-[11px] text-slate-500 font-mono">${esc(inv.customer_code)} · JT ${esc(inv.due_date)}${over > 0 ? ` · <span class="text-rose-600 font-semibold">Telat ${over} hr</span>` : ''}</div>
                            </td>
                            <td class="px-4 py-3 text-slate-600">${esc(inv.package_name)}<div class="text-[11px] font-mono text-slate-400">${esc(inv.period)}</div></td>
                            <td class="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">${rp(inv.total)}</td>
                            <td class="px-4 py-3 text-right whitespace-nowrap">
                              ${canEdit ? `<button type="button" data-dash-pay="${esc(inv.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 mr-1">Bayar</button>` : ''}
                              <a href="https://wa.me/${esc(String(inv.customer_wa || '').replace(/[^0-9]/g, ''))}?text=${encodeURIComponent(buildInvoiceWaText(tenant, inv, over > safeNum(d.wifi_config.grace_days, 3)))}" target="_blank" rel="noopener" class="inline-flex items-center px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">WA</a>
                            </td>
                          </tr>
                        `;
                      }).join('')}
                    </tbody>
                  </table>
                `}
              </div>
            </div>

            <!-- Tiket Gangguan & Kapasitas ODP -->
            <div class="space-y-5">
              <div class="bg-white rounded-2xl border border-slate-200 p-5">
                <div class="flex items-center justify-between mb-3">
                  <h2 class="font-display font-bold text-sm text-slate-900">Tiket Gangguan Aktif</h2>
                  <button type="button" id="wifi-goto-tickets" class="text-xs font-semibold text-emerald-700 hover:underline">Kelola</button>
                </div>
                ${openTickets.length === 0 ? `
                  <p class="text-xs text-slate-500 py-3">Jaringan terpantau normal, tidak ada tiket gangguan terbuka.</p>
                ` : `
                  <div class="divide-y divide-slate-100">
                    ${openTickets.slice(0, 4).map((tk) => `
                      <div class="py-2.5 first:pt-0 last:pb-0">
                        <div class="flex items-center justify-between gap-2">
                          <span class="font-semibold text-xs text-slate-900">${esc(tk.customer_name)}</span>
                          <span class="text-[11px] font-semibold ${tk.priority === 'Mendesak' ? 'text-rose-600' : 'text-amber-600'}">${esc(tk.category)}</span>
                        </div>
                        <p class="text-[11px] text-slate-500 mt-0.5 line-clamp-2">${esc(tk.description)}</p>
                        <div class="text-[11px] text-slate-400 mt-1">${esc(tk.report_date)} · ${esc(tk.status)}${tk.technician ? ` · Teknisi: ${esc(tk.technician)}` : ''}</div>
                      </div>
                    `).join('')}
                  </div>
                `}
              </div>

              <div class="bg-white rounded-2xl border border-slate-200 p-5">
                <div class="flex items-center justify-between mb-3">
                  <h2 class="font-display font-bold text-sm text-slate-900">Utilisasi Port ODP</h2>
                  <button type="button" id="wifi-goto-odp" class="text-xs font-semibold text-emerald-700 hover:underline">Detail ODP</button>
                </div>
                <div class="space-y-3">
                  ${d.wifi_odps.slice(0, 4).map((o) => {
                    const used = d.wifi_customers.filter((c) => c.odp_code === o.code && c.status !== 'Putus').length;
                    const cap = Math.max(1, safeNum(o.total_ports, 8));
                    const pct = Math.min(100, Math.round((used / cap) * 100));
                    return `
                      <div>
                        <div class="flex items-center justify-between text-xs mb-1">
                          <span class="font-mono font-semibold text-slate-800">${esc(o.code)}</span>
                          <span class="font-mono text-slate-500 tabular-nums">${used}/${cap} port (${pct}%)</span>
                        </div>
                        <div class="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div class="h-full ${pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}" style="width:${pct}%"></div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      const genBtn = container.querySelector('#wifi-dash-gen');
      if (genBtn) genBtn.addEventListener('click', () => generateBulkInvoices(tenant, rerender));
      const isoBtn = container.querySelector('#wifi-dash-isolir');
      if (isoBtn) isoBtn.addEventListener('click', () => runAutoIsolir(tenant, rerender));
      const addBtn = container.querySelector('#wifi-dash-add');
      if (addBtn) addBtn.addEventListener('click', () => openCustomerModal(tenant, null, rerender));
      const goInv = container.querySelector('#wifi-goto-tagihan');
      if (goInv) goInv.addEventListener('click', () => onNavigate('tagihan'));
      const goTk = container.querySelector('#wifi-goto-tickets');
      if (goTk) goTk.addEventListener('click', () => onNavigate('gangguan'));
      const goOdp = container.querySelector('#wifi-goto-odp');
      if (goOdp) goOdp.addEventListener('click', () => onNavigate('odp'));

      container.querySelectorAll('[data-dash-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const inv = d.wifi_invoices.find((x) => x.id === btn.getAttribute('data-dash-pay'));
          if (inv) openPayInvoiceModal(tenant, inv, rerender);
        });
      });
    },

    _renderCustomers(container, tenant, d, canEdit, rerender) {
      const q = VIEW_STATE.custSearch.trim().toLowerCase();
      const filtered = d.wifi_customers.filter((c) => {
        if (VIEW_STATE.custStatus !== 'Semua' && c.status !== VIEW_STATE.custStatus) return false;
        if (q) {
          const hay = `${c.customer_code} ${c.name} ${c.pppoe_user} ${c.phone} ${c.address} ${c.odp_code} ${c.package_name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Pelanggan &amp; PPPoE</h1>
              <p class="text-xs text-slate-500 mt-0.5">Kelola akun PPPoE, paket bandwidth, ODP, serta isolir/aktifkan koneksi dengan script MikroTik.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="wifi-sync-pppoe-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
                <i data-lucide="activity" class="w-3.5 h-3.5 text-emerald-600"></i>
                Cek PPPoE Online${VIEW_STATE.onlineSyncedAt ? ` (${Object.keys(VIEW_STATE.onlinePppoeMap).length})` : ''}
              </button>
              ${canEdit ? `
              <button type="button" id="wifi-add-cust-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                <i data-lucide="user-plus" class="w-4 h-4"></i>
                Pasang Baru
              </button>` : ''}
            </div>
          </div>

          <!-- Filter Toolbar -->
          <div class="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              ${['Semua', 'Aktif', 'Isolir', 'Putus'].map((st) => `
                <button type="button" data-cust-status="${st}" class="px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${VIEW_STATE.custStatus === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">${st}</button>
              `).join('')}
            </div>
            <input type="search" id="wifi-cust-search" value="${esc(VIEW_STATE.custSearch)}" placeholder="Cari nama, ID, PPPoE, ODP..." class="w-full sm:w-72 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs" />
          </div>

          <!-- Table -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              ${filtered.length === 0 ? `
                <div class="p-10 text-center text-xs text-slate-500">Belum ada pelanggan yang cocok dengan filter pencarian.</div>
              ` : `
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th class="text-left px-4 py-3 font-semibold">Pelanggan &amp; Alamat</th>
                      <th class="text-left px-4 py-3 font-semibold">PPPoE &amp; ODP</th>
                      <th class="text-left px-4 py-3 font-semibold">Paket / Iuran</th>
                      <th class="text-left px-4 py-3 font-semibold">Status</th>
                      <th class="text-right px-4 py-3 font-semibold">Aksi &amp; MikroTik</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${filtered.map((c) => {
                      const statusCls = c.status === 'Aktif' ? 'text-emerald-700' : c.status === 'Isolir' ? 'text-rose-600' : 'text-slate-500';
                      return `
                        <tr class="hover:bg-slate-50">
                          <td class="px-4 py-3">
                            <div class="font-semibold text-slate-900">${esc(c.name)}</div>
                            <div class="text-[11px] text-slate-500 font-mono">${esc(c.customer_code)} · ${esc(c.phone || '-')}</div>
                            ${c.address ? `<div class="text-[11px] text-slate-400 truncate max-w-xs">${esc(c.address)}</div>` : ''}
                          </td>
                          <td class="px-4 py-3">
                            <div class="flex items-center gap-1.5 font-mono text-slate-800">
                              <span>${esc(c.pppoe_user || '-')}</span>
                              ${VIEW_STATE.onlinePppoeMap[String(c.pppoe_user || '').trim()] ? `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold" title="Uptime: ${esc(VIEW_STATE.onlinePppoeMap[String(c.pppoe_user || '').trim()].uptime || '-')}">ONLINE</span>` : ''}
                            </div>
                            <div class="text-[11px] text-slate-500 font-mono">${esc(c.odp_code || 'Tanpa ODP')} · JT tgl ${safeNum(c.due_day, 10)}</div>
                          </td>
                          <td class="px-4 py-3">
                            <div class="font-semibold text-slate-800">${esc(c.package_name)}</div>
                            <div class="font-mono text-slate-600 tabular-nums">${rp(c.monthly_price)}/bln</div>
                          </td>
                          <td class="px-4 py-3">
                            <span class="font-semibold ${statusCls}">${esc(c.status)}</span>
                          </td>
                          <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            ${canEdit && c.status !== 'Putus' ? `
                              <button type="button" data-toggle-isolir="${esc(c.id)}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${c.status === 'Isolir' ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'}">
                                ${c.status === 'Isolir' ? 'Buka Isolir' : 'Isolir'}
                              </button>
                            ` : ''}
                            ${canEdit ? `<button type="button" data-edit-cust="${esc(c.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">Edit</button>` : ''}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              `}
            </div>
          </div>
        </div>
      `;

      const addBtn = container.querySelector('#wifi-add-cust-btn');
      if (addBtn) addBtn.addEventListener('click', () => openCustomerModal(tenant, null, rerender));
      const syncPppBtn = container.querySelector('#wifi-sync-pppoe-btn');
      if (syncPppBtn) {
        syncPppBtn.addEventListener('click', async () => {
          const cfg = d.wifi_config || {};
          if (!isMikrotikApiReady(cfg)) {
            global.UI.toast('Aktifkan & isi konfigurasi MikroTik REST API di menu Tarif & Isolir terlebih dahulu.', 'info');
            return;
          }
          syncPppBtn.disabled = true;
          const res = await global.CloudSync.callMikrotik(tenant.id, {
            op: 'ppp_active',
            router_url: cfg.mikrotik_api_url,
            username: cfg.mikrotik_user,
            password: cfg.mikrotik_pass || '',
            verify_tls: Boolean(cfg.mikrotik_verify_tls),
          });
          syncPppBtn.disabled = false;
          if (res && res.ok) {
            const map = {};
            (res.active || []).forEach((s) => {
              if (s && s.name) map[String(s.name).trim()] = s;
            });
            VIEW_STATE.onlinePppoeMap = map;
            VIEW_STATE.onlineSyncedAt = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
            global.UI.toast(`Sinkron MikroTik sukses: ${Object.keys(map).length} sesi PPPoE sedang online.`, 'success');
            rerender();
          } else {
            global.UI.toast((res && res.error) || 'Gagal membaca sesi PPPoE aktif dari MikroTik.', 'warning');
          }
        });
      }
      container.querySelectorAll('[data-cust-status]').forEach((b) => {
        b.addEventListener('click', () => { VIEW_STATE.custStatus = b.getAttribute('data-cust-status'); rerender(); });
      });
      const srch = container.querySelector('#wifi-cust-search');
      if (srch) srch.addEventListener('input', () => { VIEW_STATE.custSearch = srch.value; rerender(); });

      container.querySelectorAll('[data-edit-cust]').forEach((b) => {
        b.addEventListener('click', () => {
          const cust = d.wifi_customers.find((x) => x.id === b.getAttribute('data-edit-cust'));
          if (cust) openCustomerModal(tenant, cust, rerender);
        });
      });

      container.querySelectorAll('[data-toggle-isolir]').forEach((b) => {
        b.addEventListener('click', () => {
          const cid = b.getAttribute('data-toggle-isolir');
          let updatedCust = null;
          let action = 'isolir';
          global.API.mutateTenant(tenant.id, (t) => {
            const c = ensureData(t).wifi_customers.find((x) => x.id === cid);
            if (!c) return;
            if (c.status === 'Isolir') {
              c.status = 'Aktif';
              action = 'aktifkan';
            } else {
              c.status = 'Isolir';
              action = 'isolir';
            }
            updatedCust = Object.assign({}, c);
          });
          if (updatedCust) {
            rerender();
            execMikrotikIsolirOrFallback(
              tenant,
              updatedCust,
              d.wifi_config,
              action,
              action === 'isolir' ? `Isolir Pelanggan — ${updatedCust.name}` : `Buka Isolir — ${updatedCust.name}`,
              `Status berhasil diubah menjadi ${updatedCust.status}. Jalankan script ini di MikroTik:`
            );
          }
        });
      });
    },

    _renderInvoices(container, tenant, d, canEdit, rerender) {
      const activePeriod = VIEW_STATE.invPeriod || '';
      const q = VIEW_STATE.invSearch.trim().toLowerCase();
      const filtered = d.wifi_invoices.filter((inv) => {
        if (activePeriod && inv.period !== activePeriod) return false;
        const over = inv.status !== 'Lunas' && diffDays(inv.due_date, today()) > 0;
        if (VIEW_STATE.invStatus === 'Belum Bayar' && inv.status === 'Lunas') return false;
        if (VIEW_STATE.invStatus === 'Jatuh Tempo' && !over) return false;
        if (VIEW_STATE.invStatus === 'Lunas' && inv.status !== 'Lunas') return false;
        if (q) {
          const hay = `${inv.invoice_no} ${inv.customer_code} ${inv.customer_name} ${inv.package_name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const sumTotal = filtered.reduce((a, b) => a + safeNum(b.total), 0);
      const sumPaid = filtered.filter((x) => x.status === 'Lunas').reduce((a, b) => a + safeNum(b.total), 0);

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Tagihan Bulanan &amp; Auto-Isolir</h1>
              <p class="text-xs text-slate-500 mt-0.5">Terbitkan tagihan massal, terima QRIS 0%, cetak struk 58mm, dan isolir pelanggan menunggak.</p>
            </div>
            ${canEdit ? `
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="wifi-inv-gen-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                <i data-lucide="file-plus-2" class="w-3.5 h-3.5"></i>
                Generate Massal (${esc(VIEW_STATE.invPeriod || curMonth())})
              </button>
              <button type="button" id="wifi-inv-isolir-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 whitespace-nowrap">
                <i data-lucide="shield-ban" class="w-3.5 h-3.5"></i>
                Auto-Isolir Telat
              </button>
            </div>` : ''}
          </div>

          <div class="flex flex-wrap gap-3 items-center justify-between">
            <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              ${['Semua', 'Belum Bayar', 'Jatuh Tempo', 'Lunas'].map((st) => `
                <button type="button" data-inv-status="${st}" class="px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap ${VIEW_STATE.invStatus === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">${st}</button>
              `).join('')}
            </div>
            <div class="flex items-center gap-2">
              <input type="month" id="wifi-inv-period" value="${esc(VIEW_STATE.invPeriod)}" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
              <input type="search" id="wifi-inv-search" value="${esc(VIEW_STATE.invSearch)}" placeholder="Cari no invoice / pelanggan..." class="w-48 sm:w-56 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs" />
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-4 text-xs text-slate-600 px-1">
            <span>Menampilkan <strong class="font-mono text-slate-900">${filtered.length}</strong> tagihan</span>
            <span aria-hidden="true">·</span>
            <span>Total Nilai: <strong class="font-mono text-slate-900 tabular-nums">${rp(sumTotal)}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Terkumpul: <strong class="font-mono text-emerald-700 tabular-nums">${rp(sumPaid)}</strong></span>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              ${filtered.length === 0 ? `
                <div class="p-10 text-center text-xs text-slate-500">Belum ada tagihan pada filter ini. Klik "Generate Massal" untuk menerbitkan tagihan bulanan.</div>
              ` : `
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th class="text-left px-4 py-3 font-semibold">No. Tagihan &amp; Periode</th>
                      <th class="text-left px-4 py-3 font-semibold">Pelanggan &amp; Paket</th>
                      <th class="text-left px-4 py-3 font-semibold">Jatuh Tempo</th>
                      <th class="text-right px-4 py-3 font-semibold">Total</th>
                      <th class="text-left px-4 py-3 font-semibold">Status</th>
                      <th class="text-right px-4 py-3 font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${filtered.map((inv) => {
                      const over = inv.status !== 'Lunas' && diffDays(inv.due_date, today()) > 0;
                      const isLunas = inv.status === 'Lunas';
                      return `
                        <tr class="hover:bg-slate-50">
                          <td class="px-4 py-3">
                            <div class="font-mono font-semibold text-slate-900">${esc(inv.invoice_no)}</div>
                            <div class="text-[11px] font-mono text-slate-500">Periode ${esc(inv.period)}</div>
                          </td>
                          <td class="px-4 py-3">
                            <div class="font-semibold text-slate-900">${esc(inv.customer_name)}</div>
                            <div class="text-[11px] text-slate-500">${esc(inv.customer_code)} · ${esc(inv.package_name)}</div>
                          </td>
                          <td class="px-4 py-3 font-mono ${over ? 'text-rose-600 font-semibold' : 'text-slate-600'}">
                            ${esc(inv.due_date)}
                            ${over ? `<div class="text-[10px]">Telat ${diffDays(inv.due_date, today())} hari</div>` : ''}
                          </td>
                          <td class="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">${rp(inv.total)}</td>
                          <td class="px-4 py-3">
                            <span class="font-semibold ${isLunas ? 'text-emerald-700' : over ? 'text-rose-600' : 'text-amber-600'}">
                              ${isLunas ? 'Lunas' : over ? 'Jatuh Tempo' : 'Belum Bayar'}
                            </span>
                            ${isLunas && inv.payment_method ? `<div class="text-[10px] text-slate-400">${esc(inv.payment_method)}</div>` : ''}
                          </td>
                          <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            ${!isLunas && canEdit ? `<button type="button" data-inv-pay="${esc(inv.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700">Bayar</button>` : ''}
                            <button type="button" data-inv-print="${esc(inv.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">Cetak</button>
                            <a href="https://wa.me/${esc(String(inv.customer_wa || '').replace(/[^0-9]/g, ''))}?text=${encodeURIComponent(buildInvoiceWaText(tenant, inv, over))}" target="_blank" rel="noopener" class="inline-flex items-center px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50">WA</a>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              `}
            </div>
          </div>
        </div>
      `;

      const genBtn = container.querySelector('#wifi-inv-gen-btn');
      if (genBtn) genBtn.addEventListener('click', () => generateBulkInvoices(tenant, rerender));
      const isoBtn = container.querySelector('#wifi-inv-isolir-btn');
      if (isoBtn) isoBtn.addEventListener('click', () => runAutoIsolir(tenant, rerender));

      container.querySelectorAll('[data-inv-status]').forEach((b) => {
        b.addEventListener('click', () => { VIEW_STATE.invStatus = b.getAttribute('data-inv-status'); rerender(); });
      });
      const perInput = container.querySelector('#wifi-inv-period');
      if (perInput) perInput.addEventListener('change', () => { VIEW_STATE.invPeriod = perInput.value; rerender(); });
      const srch = container.querySelector('#wifi-inv-search');
      if (srch) srch.addEventListener('input', () => { VIEW_STATE.invSearch = srch.value; rerender(); });

      container.querySelectorAll('[data-inv-pay]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = d.wifi_invoices.find((x) => x.id === b.getAttribute('data-inv-pay'));
          if (inv) openPayInvoiceModal(tenant, inv, rerender);
        });
      });
      container.querySelectorAll('[data-inv-print]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = d.wifi_invoices.find((x) => x.id === b.getAttribute('data-inv-print'));
          if (inv) openInvoicePrintModal(tenant, inv);
        });
      });
    },

    _renderPackagesAndVouchers(container, tenant, d, canEdit, rerender) {
      const vouchers = d.wifi_vouchers.filter((v) => VIEW_STATE.voucherFilter === 'Semua' || v.status === VIEW_STATE.voucherFilter);
      const availVouchers = d.wifi_vouchers.filter((v) => v.status === 'Tersedia');

      container.innerHTML = `
        <div class="space-y-6">
          <!-- Master Paket Langganan Bulanan -->
          <div class="bg-white rounded-2xl border border-slate-200 p-5">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">Paket Langganan Bulanan (PPPoE / Dedicated)</h2>
                <p class="text-xs text-slate-500 mt-0.5">Daftar paket kecepatan internet dan mapping profile MikroTik.</p>
              </div>
              ${canEdit ? `
              <button type="button" id="wifi-add-pkg-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                Tambah Paket
              </button>` : ''}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
              ${d.wifi_packages.map((p) => {
                const subCount = d.wifi_customers.filter((c) => c.package_id === p.id && c.status !== 'Putus').length;
                return `
                  <div class="rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
                    <div>
                      <div class="text-xs text-slate-500 font-mono">${esc(p.speed_label)} · ${esc(p.mikrotik_profile)}</div>
                      <div class="font-display font-bold text-sm text-slate-900 mt-1">${esc(p.name)}</div>
                      <div class="font-mono font-bold text-lg text-emerald-700 tabular-nums mt-2">${rp(p.monthly_price)}<span class="text-[11px] font-normal text-slate-500">/bln</span></div>
                    </div>
                    <div class="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                      <span>${subCount} pelanggan</span>
                      ${canEdit && subCount === 0 ? `<button type="button" data-del-pkg="${esc(p.id)}" class="text-rose-600 hover:underline font-semibold">Hapus</button>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Voucher Hotspot -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">Voucher WiFi Hotspot (Prabayar)</h2>
                <p class="text-xs text-slate-500 mt-0.5">${availVouchers.length} kode siap jual · Jual cepat langsung masuk BKU &amp; cetak struk 58mm.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                ${availVouchers.length > 0 ? `
                <button type="button" id="wifi-export-vch-mt" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                  <i data-lucide="terminal" class="w-3.5 h-3.5"></i>
                  Script MikroTik (${availVouchers.length})
                </button>` : ''}
                ${canEdit ? `
                <button type="button" id="wifi-gen-vch-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                  <i data-lucide="ticket" class="w-3.5 h-3.5"></i>
                  Generate Batch Voucher
                </button>` : ''}
              </div>
            </div>
            <div class="px-5 py-3 bg-slate-50 border-b border-slate-100 flex items-center gap-2">
              ${['Tersedia', 'Terjual', 'Semua'].map((st) => `
                <button type="button" data-vch-filter="${st}" class="px-3 py-1.5 rounded-md text-xs font-semibold ${VIEW_STATE.voucherFilter === st ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'}">${st}</button>
              `).join('')}
            </div>
            <div class="overflow-x-auto">
              ${vouchers.length === 0 ? `
                <div class="p-8 text-center text-xs text-slate-500">Belum ada voucher pada status ini.</div>
              ` : `
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-600 border-b border-slate-100">
                    <tr>
                      <th class="text-left px-4 py-2.5 font-semibold">Kode Voucher</th>
                      <th class="text-left px-4 py-2.5 font-semibold">Profil &amp; Durasi</th>
                      <th class="text-right px-4 py-2.5 font-semibold">Harga</th>
                      <th class="text-left px-4 py-2.5 font-semibold">Status</th>
                      <th class="text-right px-4 py-2.5 font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${vouchers.slice(0, 30).map((v) => `
                      <tr class="hover:bg-slate-50">
                        <td class="px-4 py-2.5 font-mono font-bold text-slate-900 tracking-wider">${esc(v.code)}</td>
                        <td class="px-4 py-2.5 text-slate-700">${esc(v.profile_name)} · <span class="font-mono text-slate-500">${esc(v.duration_label)}</span></td>
                        <td class="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">${rp(v.price)}</td>
                        <td class="px-4 py-2.5 font-semibold ${v.status === 'Tersedia' ? 'text-emerald-700' : 'text-slate-500'}">${esc(v.status)}${v.sold_date ? ` (${esc(v.sold_date)})` : ''}</td>
                        <td class="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                          ${v.status === 'Tersedia' && canEdit ? `<button type="button" data-sell-vch="${esc(v.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700">Jual &amp; Cetak</button>` : ''}
                          <button type="button" data-print-vch="${esc(v.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">Cetak</button>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              `}
            </div>
          </div>
        </div>
      `;

      const addPkg = container.querySelector('#wifi-add-pkg-btn');
      if (addPkg) addPkg.addEventListener('click', () => openPackageModal(tenant, rerender));
      const genVch = container.querySelector('#wifi-gen-vch-btn');
      if (genVch) genVch.addEventListener('click', () => openGenerateVoucherModal(tenant, rerender));
      const expMt = container.querySelector('#wifi-export-vch-mt');
      if (expMt) {
        expMt.addEventListener('click', () => {
          const script = availVouchers.map((v) => `/ip hotspot user add name="${v.code}" password="${v.code}" profile="${v.profile_name}" comment="${v.duration_label}-${rp(v.price)}"`).join('\n');
          openMikrotikScriptModal('Script MikroTik Hotspot Voucher', `${availVouchers.length} kode voucher tersedia siap diimpor ke Hotspot User.`, script);
        });
      }

      container.querySelectorAll('[data-del-pkg]').forEach((b) => {
        b.addEventListener('click', () => {
          const pid = b.getAttribute('data-del-pkg');
          global.API.mutateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            td.wifi_packages = td.wifi_packages.filter((p) => p.id !== pid);
          });
          global.UI.toast('Paket dihapus.', 'info');
          rerender();
        });
      });

      container.querySelectorAll('[data-vch-filter]').forEach((b) => {
        b.addEventListener('click', () => { VIEW_STATE.voucherFilter = b.getAttribute('data-vch-filter'); rerender(); });
      });

      container.querySelectorAll('[data-sell-vch]').forEach((b) => {
        b.addEventListener('click', () => {
          const vid = b.getAttribute('data-sell-vch');
          let sold = null;
          global.API.mutateTenant(tenant.id, (t) => {
            const v = ensureData(t).wifi_vouchers.find((x) => x.id === vid);
            if (!v || v.status !== 'Tersedia') return;
            v.status = 'Terjual';
            v.sold_date = today();
            sold = Object.assign({}, v);
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-vch'),
              date: today(),
              type: 'in',
              category: 'Penjualan Voucher Hotspot',
              desc: `Voucher ${v.code} (${v.profile_name} · ${v.duration_label})`,
              amount: safeNum(v.price, 0),
              ref: v.code,
            });
          });
          if (sold) {
            global.UI.toast(`Voucher ${sold.code} terjual (${rp(sold.price)}) & tercatat di BKU.`, 'success');
            rerender();
            openVoucherPrintModal(tenant, sold);
          }
        });
      });

      container.querySelectorAll('[data-print-vch]').forEach((b) => {
        b.addEventListener('click', () => {
          const v = d.wifi_vouchers.find((x) => x.id === b.getAttribute('data-print-vch'));
          if (v) openVoucherPrintModal(tenant, v);
        });
      });
    },

    _renderOdp(container, tenant, d, canEdit, rerender) {
      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Monitoring ODP &amp; Area Distribusi</h1>
              <p class="text-xs text-slate-500 mt-0.5">Pantau kapasitas port tiap kotak ODP / Access Point dan sebaran pelanggan per RT/RW.</p>
            </div>
            ${canEdit ? `
            <button type="button" id="wifi-add-odp-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
              <i data-lucide="plus" class="w-4 h-4"></i>
              Tambah Titik ODP
            </button>` : ''}
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            ${d.wifi_odps.map((o) => {
              const attached = d.wifi_customers.filter((c) => c.odp_code === o.code && c.status !== 'Putus');
              const cap = Math.max(1, safeNum(o.total_ports, 8));
              const pct = Math.min(100, Math.round((attached.length / cap) * 100));
              const statusTxt = o.status === 'Gangguan' ? 'text-rose-600' : pct >= 100 ? 'text-amber-600' : 'text-emerald-700';
              return `
                <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-mono font-bold text-sm text-slate-900">${esc(o.code)}</span>
                      <span class="text-xs font-semibold ${statusTxt}">${esc(o.status === 'Gangguan' ? 'Gangguan' : pct >= 100 ? 'Penuh' : 'Normal')}</span>
                    </div>
                    <div class="text-xs font-semibold text-slate-700 mt-1">${esc(o.area)}</div>
                    ${o.location_note ? `<div class="text-[11px] text-slate-500 mt-0.5">${esc(o.location_note)}</div>` : ''}
                    <div class="mt-4">
                      <div class="flex justify-between text-xs mb-1">
                        <span class="text-slate-500">Port Terpakai</span>
                        <span class="font-mono font-semibold text-slate-900 tabular-nums">${attached.length} / ${cap} port</span>
                      </div>
                      <div class="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div class="h-full ${o.status === 'Gangguan' ? 'bg-rose-500' : pct >= 90 ? 'bg-amber-500' : 'bg-emerald-500'}" style="width:${pct}%"></div>
                      </div>
                    </div>
                  </div>
                  ${canEdit ? `
                  <div class="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span class="text-slate-400">Sisa ${Math.max(0, cap - attached.length)} port</span>
                    <button type="button" data-toggle-odp="${esc(o.id)}" class="font-semibold ${o.status === 'Gangguan' ? 'text-emerald-700' : 'text-rose-600'} hover:underline">
                      ${o.status === 'Gangguan' ? 'Tandai Normal' : 'Tandai Gangguan'}
                    </button>
                  </div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;

      const addOdp = container.querySelector('#wifi-add-odp-btn');
      if (addOdp) addOdp.addEventListener('click', () => openOdpModal(tenant, rerender));
      container.querySelectorAll('[data-toggle-odp]').forEach((b) => {
        b.addEventListener('click', () => {
          const oid = b.getAttribute('data-toggle-odp');
          global.API.mutateTenant(tenant.id, (t) => {
            const odp = ensureData(t).wifi_odps.find((x) => x.id === oid);
            if (odp) odp.status = odp.status === 'Gangguan' ? 'Normal' : 'Gangguan';
          });
          rerender();
        });
      });
    },

    _renderTicketsAndPortal(container, tenant, d, role, canEdit, rerender) {
      const isPortalOnly = role === 'pelanggan';
      const pq = VIEW_STATE.portalQuery.trim().toLowerCase();
      const matchedCust = pq
        ? d.wifi_customers.find((c) => c.customer_code.toLowerCase() === pq || String(c.phone || '').includes(pq) || c.name.toLowerCase().includes(pq))
        : null;
      const matchedInvs = matchedCust
        ? d.wifi_invoices.filter((i) => i.customer_id === matchedCust.id).slice(0, 6)
        : [];

      const filteredTickets = d.wifi_tickets.filter((tk) => VIEW_STATE.ticketStatus === 'Semua' || tk.status === VIEW_STATE.ticketStatus);

      container.innerHTML = `
        <div class="space-y-6">
          ${!isPortalOnly ? `
          <!-- Tiket Gangguan Teknisi -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h1 class="font-display font-bold text-lg text-slate-900">Tiket Gangguan &amp; Perbaikan Jaringan</h1>
                <p class="text-xs text-slate-500 mt-0.5">Kelola keluhan LOS Merah, internet lambat, hingga ganti password. Biaya material otomatis masuk BKU.</p>
              </div>
              <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                ${['Semua', 'Baru', 'Diproses', 'Selesai'].map((st) => `
                  <button type="button" data-tk-status="${st}" class="px-3 py-1.5 rounded-md text-xs font-semibold ${VIEW_STATE.ticketStatus === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}">${st}</button>
                `).join('')}
              </div>
            </div>
            <div class="divide-y divide-slate-100">
              ${filteredTickets.length === 0 ? `
                <div class="p-8 text-center text-xs text-slate-500">Tidak ada tiket gangguan pada filter ini.</div>
              ` : filteredTickets.map((tk) => `
                <div class="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div class="flex flex-wrap items-center gap-2 text-xs">
                      <span class="font-mono font-bold text-slate-900">${esc(tk.customer_code || 'UMUM')}</span>
                      <span class="font-semibold text-slate-800">${esc(tk.customer_name)}</span>
                      <span aria-hidden="true" class="text-slate-300">·</span>
                      <span class="font-semibold ${tk.priority === 'Mendesak' ? 'text-rose-600' : 'text-amber-600'}">${esc(tk.category)} (${esc(tk.priority)})</span>
                      <span aria-hidden="true" class="text-slate-300">·</span>
                      <span class="font-semibold ${tk.status === 'Selesai' ? 'text-emerald-700' : tk.status === 'Diproses' ? 'text-cyan-700' : 'text-rose-600'}">${esc(tk.status)}</span>
                    </div>
                    <p class="text-xs text-slate-600 mt-1">${esc(tk.description)}</p>
                    <div class="text-[11px] text-slate-400 mt-1">
                      Lapor: ${esc(tk.report_date)}${tk.technician ? ` · Teknisi: ${esc(tk.technician)}` : ''}${safeNum(tk.material_cost) > 0 ? ` · Biaya Material: ${rp(tk.material_cost)}` : ''}
                    </div>
                  </div>
                  ${canEdit && tk.status !== 'Selesai' ? `
                  <div class="flex items-center gap-2 shrink-0">
                    ${tk.status === 'Baru' ? `<button type="button" data-tk-process="${esc(tk.id)}" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Tangani</button>` : ''}
                    <button type="button" data-tk-done="${esc(tk.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Selesai</button>
                  </div>` : ''}
                </div>
              `).join('')}
            </div>
          </div>` : ''}

          <!-- Portal Pelanggan Mandiri -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">Portal Cek Tagihan Pelanggan</h2>
                <p class="text-xs text-slate-500 mt-0.5">Masukkan ID Pelanggan (contoh: NET-0101), nama, atau nomor WA untuk melihat status koneksi dan tagihan.</p>
              </div>
              <form id="wifi-portal-search-form" class="flex gap-2">
                <input type="text" id="wifi-portal-query" value="${esc(VIEW_STATE.portalQuery)}" placeholder="Contoh: NET-0101 atau 62812..." class="flex-1 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
                <button type="submit" class="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap">Cek Tagihan</button>
              </form>
              ${matchedCust ? `
                <div class="border-t border-slate-100 pt-4 space-y-3">
                  <div class="flex items-center justify-between">
                    <div>
                      <div class="font-semibold text-sm text-slate-900">${esc(matchedCust.name)}</div>
                      <div class="text-xs text-slate-500 font-mono">${esc(matchedCust.customer_code)} · ${esc(matchedCust.package_name)}</div>
                    </div>
                    <span class="text-xs font-bold ${matchedCust.status === 'Aktif' ? 'text-emerald-700' : 'text-rose-600'}">${esc(matchedCust.status)}</span>
                  </div>
                  <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    ${matchedInvs.length === 0 ? `<div class="p-4 text-xs text-slate-500 text-center">Belum ada riwayat tagihan.</div>` : matchedInvs.map((inv) => `
                      <div class="p-3 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div class="font-mono font-semibold text-slate-900">${esc(inv.period)} · ${rp(inv.total)}</div>
                          <div class="text-[11px] text-slate-500">JT ${esc(inv.due_date)} · ${esc(inv.status)}</div>
                        </div>
                        ${inv.status !== 'Lunas' ? `
                          <button type="button" data-portal-qris="${esc(inv.id)}" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-[11px] font-semibold hover:bg-cyan-700">Bayar QRIS</button>
                        ` : `<span class="text-emerald-700 font-semibold">Lunas</span>`}
                      </div>
                    `).join('')}
                  </div>
                </div>
              ` : pq ? `<p class="text-xs text-rose-600">Data pelanggan "${esc(VIEW_STATE.portalQuery)}" tidak ditemukan.</p>` : ''}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <h2 class="font-display font-bold text-base text-slate-900">Lapor Gangguan Internet</h2>
              <p class="text-xs text-slate-500 mt-0.5 mb-4">Kirim tiket gangguan langsung ke teknisi lapangan ${esc(tenant.name)}.</p>
              <form id="wifi-new-ticket-form" class="space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">ID / Nama Pelanggan *</label>
                    <input type="text" name="customer_name" required placeholder="NET-0101 / Budi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Jenis Kendala</label>
                    <select name="category" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs">
                      <option value="LOS Merah / Putus Total">LOS Merah / Putus Total</option>
                      <option value="Koneksi Lambat">Koneksi Lambat</option>
                      <option value="Putus-Putus (RTO)">Putus-Putus (RTO)</option>
                      <option value="Ganti Password WiFi">Ganti Password WiFi</option>
                      <option value="Pindah Alamat / Kabel">Pindah Alamat / Kabel</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Prioritas</label>
                  <select name="priority" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs">
                    <option value="Mendesak">Mendesak (Internet Mati Total)</option>
                    <option value="Normal">Normal</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Detail Keluhan *</label>
                  <textarea name="description" required rows="3" placeholder="Jelaskan indikator lampu modem atau kendala yang dialami..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"></textarea>
                </div>
                <div class="flex justify-end">
                  <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Kirim Tiket Gangguan</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      `;

      const pForm = container.querySelector('#wifi-portal-search-form');
      if (pForm) {
        pForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const inp = container.querySelector('#wifi-portal-query');
          VIEW_STATE.portalQuery = inp ? inp.value : '';
          rerender();
        });
      }

      container.querySelectorAll('[data-portal-qris]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = d.wifi_invoices.find((x) => x.id === b.getAttribute('data-portal-qris'));
          if (!inv) return;
          global.UI.openQrisModal({
            title: `Bayar Internet ${inv.customer_code}`,
            subtitle: `${inv.customer_name} · Periode ${inv.period}`,
            merchantName: tenant.name,
            staticQris: tenant.settings && tenant.settings.qris_static,
            amount: safeNum(inv.total, 0),
            waPhone: (tenant.settings && tenant.settings.admin_wa) || '',
            waName: tenant.name,
            waMessage: `Halo Admin ${tenant.name}, saya sudah transfer/QRIS tagihan ${inv.invoice_no} (${inv.customer_name}) sebesar ${rp(inv.total)}.`,
          });
        });
      });

      const tkForm = container.querySelector('#wifi-new-ticket-form');
      if (tkForm) {
        tkForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(tkForm);
          const rawName = String(fd.get('customer_name') || '').trim();
          const found = d.wifi_customers.find((c) => rawName.toLowerCase().includes(c.customer_code.toLowerCase()) || rawName.toLowerCase().includes(c.name.toLowerCase()));
          global.API.mutateTenant(tenant.id, (t) => {
            ensureData(t).wifi_tickets.unshift({
              id: makeId('tk'),
              customer_code: found ? found.customer_code : 'UMUM',
              customer_name: found ? found.name : rawName,
              category: String(fd.get('category') || 'LOS Merah / Putus Total'),
              priority: String(fd.get('priority') || 'Normal'),
              description: String(fd.get('description') || '').trim(),
              report_date: today(),
              technician: '',
              status: 'Baru',
              material_cost: 0,
            });
          });
          global.UI.toast('Tiket gangguan berhasil dikirim ke tim teknisi.', 'success');
          rerender();
        });
      }

      container.querySelectorAll('[data-tk-status]').forEach((b) => {
        b.addEventListener('click', () => { VIEW_STATE.ticketStatus = b.getAttribute('data-tk-status'); rerender(); });
      });
      container.querySelectorAll('[data-tk-process]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-tk-process');
          global.API.mutateTenant(tenant.id, (t) => {
            const tk = ensureData(t).wifi_tickets.find((x) => x.id === id);
            if (tk) {
              tk.status = 'Diproses';
              if (!tk.technician) tk.technician = 'Teknisi Lapangan';
            }
          });
          rerender();
        });
      });
      container.querySelectorAll('[data-tk-done]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-tk-done');
          const tk = d.wifi_tickets.find((x) => x.id === id);
          if (!tk) return;
          global.UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-sm text-slate-900">Selesaikan Tiket ${esc(tk.customer_code)}</h3>
                <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="wifi-tk-done-form" class="p-5 space-y-3.5">
                <p class="text-xs text-slate-600">${esc(tk.category)}: ${esc(tk.description)}</p>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Teknisi</label>
                  <input type="text" name="technician" value="${esc(tk.technician || 'Mas Raka (Teknisi)')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya Kabel / Konektor / Material (Rp, opsional)</label>
                  <input type="number" name="material_cost" min="0" step="5000" value="0" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                  <p class="text-[11px] text-slate-500 mt-1">Jika &gt; 0, otomatis dicatat sebagai Kas Keluar Maintenance Jaringan di BKU.</p>
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button type="button" onclick="UI.closeModal()" class="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
                  <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Tandai Selesai</button>
                </div>
              </form>
            </div>
          `);
          refreshIconsSafe();
          const df = document.getElementById('wifi-tk-done-form');
          if (df) {
            df.addEventListener('submit', (ev) => {
              ev.preventDefault();
              const fd = new FormData(df);
              const cost = Math.max(0, safeNum(fd.get('material_cost'), 0));
              const tech = String(fd.get('technician') || '').trim();
              global.API.mutateTenant(tenant.id, (t) => {
                const item = ensureData(t).wifi_tickets.find((x) => x.id === id);
                if (item) {
                  item.status = 'Selesai';
                  item.technician = tech;
                  item.material_cost = cost;
                }
                if (cost > 0) {
                  t.cashflow = t.cashflow || [];
                  t.cashflow.unshift({
                    id: makeId('cf-net'),
                    date: today(),
                    type: 'out',
                    category: 'Perbaikan & Material Jaringan',
                    desc: `Perbaikan ${tk.customer_code} (${tk.category}) — ${tech}`,
                    amount: cost,
                    ref: 'MNT-' + (tk.customer_code || 'NET'),
                  });
                }
              });
              global.UI.closeModal();
              global.UI.toast(`Tiket ${tk.customer_name} selesai ditangani.`, 'success');
              rerender();
            });
          }
        });
      });
    },
  };

  global.AppRtrwnet = AppRtrwnet;
})(window);
