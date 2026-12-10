/**
 * ============================================================================
 * mdigi Pet Shop, Grooming & Pet Hotel (Modul Vertikal #26)
 * Kasir POS Pakan & Stok, Antrean Grooming 4 Tahap + Komisi,
 * Denah Kandang Pet Hotel + Laporan Harian Makan/Pup/Mood,
 * Data Anabul & Rekam Vaksin, Portal Pemilik Hewan & QRIS Dinamis 0%
 * ============================================================================
 */
(function (global) {
  'use strict';

  const Utils = {
    escapeHtml: (s) => (typeof global.escapeHtml === 'function' ? global.escapeHtml(s) : String(s == null ? '' : s)),
    formatRp: (n) => (typeof global.formatRp === 'function' ? global.formatRp(n) : 'Rp ' + Number(n || 0).toLocaleString('id-ID')),
    formatDate: (d) => (typeof global.formatDateID === 'function' ? global.formatDateID(d) : String(d || '-')),
    todayISO: () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10)),
    openWhatsApp: (phone, message, recipientName) => {
      if (global.UI && typeof global.UI.openWaModal === 'function') {
        global.UI.openWaModal({
          phone: phone || '',
          recipientName: recipientName || 'Pemilik Anabul',
          title: 'Kirim Pesan WhatsApp',
          message: message || '',
        });
      }
    },
  };

  function saveData(tenantId, d) {
    if (global.API && typeof global.API.updateTenant === 'function') {
      global.API.updateTenant(tenantId, (t) => {
        t.data = d;
      });
    }
  }

  function openReceiptPreview(opts) {
    const o = opts || {};
    const tenant = o.tenant || {};
    const items = Array.isArray(o.items) ? o.items : [];
    const total = Number(o.total || 0);
    const title = o.docTitle || 'Struk Transaksi';
    const refNo = o.refNo || '-';
    const custLabel = o.customerLabel || 'Pelanggan';
    const custName = o.customerName || 'Walk-In';
    const payMethod = o.paymentMethod || 'Tunai';
    const addr = (tenant.settings && tenant.settings.address) || tenant.address || '';
    const footerNote = (tenant.data && tenant.data.pet_config && tenant.data.pet_config.wa_footer) || 'Terima kasih telah mempercayakan perawatan anabul kepada kami!';

    const rows58 = items
      .map(
        (it) => `
          <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;margin:3px 0;">
            <span>${Utils.escapeHtml(it.label)}</span>
            <span style="font-family:monospace;white-space:nowrap;">${Utils.formatRp(it.amount)}</span>
          </div>`
      )
      .join('');

    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'Pet Shop')}</div>
          ${addr ? `<div style="font-size:10px;color:#475569;">${Utils.escapeHtml(addr)}</div>` : ''}
        </div>
        <div style="margin-bottom:6px;">
          <div><strong>${Utils.escapeHtml(title)}</strong></div>
          <div>No: ${Utils.escapeHtml(refNo)}</div>
          <div>Tgl: ${Utils.formatDate(Utils.todayISO())}</div>
          <div>${Utils.escapeHtml(custLabel)}: ${Utils.escapeHtml(custName)}</div>
          <div>Bayar: ${Utils.escapeHtml(payMethod)}</div>
        </div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          ${rows58}
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;margin-bottom:8px;">
          <span>TOTAL</span>
          <span>${Utils.formatRp(total)}</span>
        </div>
        <div style="text-align:center;font-size:10px;color:#475569;border-top:1px dashed #94a3b8;padding-top:6px;">
          ${Utils.escapeHtml(footerNote)}
        </div>
      </div>`;

    const rowsA5 = items
      .map(
        (it, idx) => `
          <tr>
            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${idx + 1}</td>
            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${Utils.escapeHtml(it.label)}</td>
            <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${Utils.formatRp(it.amount)}</td>
          </tr>`
      )
      .join('');

    const htmlA5 = `
      <div style="font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #059669;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div style="font-size:16px;font-weight:800;color:#0f172a;">${Utils.escapeHtml(tenant.name || 'Pet Shop & Hotel')}</div>
            ${addr ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${Utils.escapeHtml(addr)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:13px;font-weight:700;color:#059669;">${Utils.escapeHtml(title)}</div>
            <div style="font-family:monospace;font-size:11px;color:#475569;">${Utils.escapeHtml(refNo)}</div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:12px;font-size:11px;color:#334155;">
          <div><strong>${Utils.escapeHtml(custLabel)}:</strong> ${Utils.escapeHtml(custName)}</div>
          <div><strong>Tanggal:</strong> ${Utils.formatDate(Utils.todayISO())} • <strong>Metode:</strong> ${Utils.escapeHtml(payMethod)}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:12px;">
          <thead>
            <tr style="background:#f8fafc;text-align:left;font-size:11px;color:#475569;">
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;width:36px;">No</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Rincian Layanan / Produk</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Subtotal</th>
            </tr>
          </thead>
          <tbody>${rowsA5}</tbody>
          <tfoot>
            <tr>
              <td colspan="2" style="padding:10px 8px;text-align:right;font-weight:700;">TOTAL DIBAYAR</td>
              <td style="padding:10px 8px;text-align:right;font-family:monospace;font-weight:800;font-size:14px;color:#059669;">${Utils.formatRp(total)}</td>
            </tr>
          </tfoot>
        </table>
        <div style="font-size:11px;color:#64748b;border-top:1px dashed #cbd5e1;padding-top:8px;">
          ${Utils.escapeHtml(footerNote)}
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintModal === 'function') {
      global.UI.openPrintModal({
        title: `${title} — ${refNo}`,
        paper: o.paper || '58mm',
        htmlByPaper: { '58mm': html58, A5: htmlA5 },
        waSummary: o.waText || `${title} ${tenant.name || ''}\nNo: ${refNo}\n${custLabel}: ${custName}\nTotal: ${Utils.formatRp(total)} (${payMethod})`,
        waPhone: o.customerWa || (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '',
        waName: custName,
      });
    }
  }

  function openQrisPay(opts) {
    const o = opts || {};
    const tenant = o.tenant || {};
    const staticQris =
      (tenant.settings && tenant.settings.qris_static) ||
      tenant.qris_static ||
      (global.BUKAS_CONFIG && global.BUKAS_CONFIG.ownerQrisStatic) ||
      '';
    if (global.UI && typeof global.UI.openQrisModal === 'function') {
      global.UI.openQrisModal({
        title: o.title || 'Pembayaran QRIS Dinamis 0%',
        subtitle: o.subtitle || tenant.name || '',
        merchantName: tenant.name || 'Pet Shop',
        staticQris,
        amount: Number(o.amount || 0),
        waPhone: o.waPhone || (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '',
        waName: o.waName || tenant.name || 'Pelanggan',
        onConfirmPaid: typeof o.onConfirm === 'function' ? o.onConfirm : undefined,
      });
    }
  }

  const GROOMING_STAGES = ['Antre', 'Mandi & Treatment', 'Siap Jemput', 'Selesai'];
  const PRODUCT_CATEGORIES = [
    'Pakan Kucing',
    'Pakan Anjing',
    'Pasir & Kebersihan',
    'Vitamin & Obat',
    'Perawatan',
    'Snack',
    'Aksesoris',
  ];
  const GROOMING_SERVICES = [
    { name: 'Grooming Sehat + Blow Dry (Kucing)', price: 85000 },
    { name: 'Grooming Jamur & Kutu (Kucing)', price: 110000 },
    { name: 'Grooming Sehat + Potong Kuku (Anjing Kecil)', price: 115000 },
    { name: 'Styling Trim & Spa (Anjing Kecil)', price: 145000 },
    { name: 'Full Grooming & Potong Kuku (Anjing Besar)', price: 185000 },
    { name: 'Medicated Spa & De-Shedding Treatment', price: 160000 },
  ];

  const uiState = {
    posCategory: 'Semua',
    posSearch: '',
    posCart: [],
    posCustomer: '',
    posPayMethod: 'QRIS',
    groomStage: 'Semua',
    groomSearch: '',
    petSpecies: 'Semua',
    petSearch: '',
    portalQuery: 'Mochi',
  };

  function ensureData(tenant) {
    if (!tenant.data || typeof tenant.data !== 'object') tenant.data = {};
    const d = tenant.data;
    if (!d.pet_config || typeof d.pet_config !== 'object') {
      d.pet_config = {
        open_hours: '08:00 - 20:00 WIB',
        groomer_commission_pct: 20,
        late_pickup_fee: 25000,
        vaccine_remind_days: 14,
        wa_footer: `Terima kasih telah mempercayakan anabul kesayangan Anda di ${tenant.name}!`,
      };
    }
    if (!Array.isArray(d.pet_products)) d.pet_products = [];
    if (!Array.isArray(d.pet_profiles)) d.pet_profiles = [];
    if (!Array.isArray(d.pet_groomings)) d.pet_groomings = [];
    if (!Array.isArray(d.pet_kennels)) d.pet_kennels = [];
    if (!Array.isArray(d.pet_hotel_stays)) d.pet_hotel_stays = [];
    if (!Array.isArray(d.pet_sales)) d.pet_sales = [];
    return d;
  }

  function daysUntil(isoDate) {
    if (!isoDate) return 999;
    const today = new Date(Utils.todayISO() + 'T00:00:00');
    const target = new Date(String(isoDate).slice(0, 10) + 'T00:00:00');
    if (isNaN(target.getTime())) return 999;
    return Math.round((target - today) / 86400000);
  }

  function diffNights(checkIn, checkOut) {
    const d1 = new Date(String(checkIn || Utils.todayISO()).slice(0, 10) + 'T00:00:00');
    const d2 = new Date(String(checkOut || Utils.todayISO()).slice(0, 10) + 'T00:00:00');
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 1;
    const diff = Math.round((d2 - d1) / 86400000);
    return Math.max(1, diff);
  }

  function addYearsISO(isoDate, years) {
    const base = new Date(String(isoDate || Utils.todayISO()).slice(0, 10) + 'T00:00:00');
    if (isNaN(base.getTime())) return Utils.todayISO();
    base.setFullYear(base.getFullYear() + years);
    return base.toISOString().slice(0, 10);
  }

  function stageBadge(stage) {
    if (stage === 'Selesai') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (stage === 'Siap Jemput') return 'bg-cyan-50 text-cyan-700 border-cyan-200';
    if (stage === 'Mandi & Treatment') return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-slate-100 text-slate-700 border-slate-200';
  }

  function kennelBadge(status) {
    if (status === 'Tersedia') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'Terisi') return 'bg-cyan-50 text-cyan-700 border-cyan-200';
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }

  function vaccineStatusMeta(nextDate, remindDays) {
    const rem = daysUntil(nextDate);
    if (rem < 0) return { label: `Telat ${Math.abs(rem)} hr`, cls: 'bg-rose-50 text-rose-700 border-rose-200', urgent: true };
    if (rem <= remindDays) return { label: rem === 0 ? 'Jadwal Hari Ini' : `H-${rem} Vaksin`, cls: 'bg-amber-50 text-amber-700 border-amber-200', urgent: true };
    return { label: 'Vaksin Aman', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', urgent: false };
  }

  function getNavItems(role) {
    if (role === 'pemilik') {
      return [{ id: 'portal', label: 'Portal Pemilik Hewan', icon: 'paw-print' }];
    }
    const base = [
      { id: 'dashboard', label: 'Ringkasan', icon: 'layout-dashboard' },
      { id: 'kasir', label: 'Kasir POS & Stok', icon: 'shopping-bag' },
      { id: 'grooming', label: 'Antrean Grooming', icon: 'scissors' },
      { id: 'hotel', label: 'Pet Hotel & Kandang', icon: 'home' },
      { id: 'hewan', label: 'Data Anabul & Vaksin', icon: 'paw-print' },
      { id: 'portal', label: 'Portal Pemilik', icon: 'smartphone' },
    ];
    if (role === 'groomer') return base;
    return [
      ...base,
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
    ];
  }

  function openPaymentOrReceipt(tenant, opts, onPaid) {
    const { title, refNo, customerName, customerWa, items, total, method, waText } = opts;
    const finish = (usedMethod) => {
      if (typeof onPaid === 'function') onPaid(usedMethod);
      openReceiptPreview({
        tenant,
        paper: '58mm',
        docTitle: title,
        refNo,
        customerLabel: 'Pemilik',
        customerName,
        customerWa,
        items,
        total,
        paymentMethod: usedMethod,
        waText,
      });
    };

    if (method === 'QRIS') {
      openQrisPay({
        tenant,
        amount: total,
        title,
        subtitle: `${refNo} • ${customerName}`,
        onConfirm: () => finish('QRIS'),
      });
    } else {
      finish(method);
    }
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'owner';
    const rerender =
      typeof opts.onMutate === 'function'
        ? opts.onMutate
        : typeof opts.onRefresh === 'function'
        ? opts.onRefresh
        : typeof opts.rerender === 'function'
        ? opts.rerender
        : () => {};
    let activeTab = opts.activeTab || (role === 'pemilik' ? 'portal' : 'dashboard');
    if (role === 'pemilik') activeTab = 'portal';

    const d = ensureData(tenant);

    if (activeTab === 'aruskas') {
      UI.renderCashflowView(container, tenant, { readOnly: role === 'groomer', onMutate: rerender });
      return;
    }
    if (activeTab === 'pengaturan') {
      renderPengaturan(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'kasir') {
      renderKasir(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'grooming') {
      renderGrooming(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'hotel') {
      renderHotel(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'hewan') {
      renderHewan(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'portal') {
      renderPortal(container, tenant, d, rerender);
      return;
    }
    renderDashboard(container, tenant, d, rerender, opts);
  }

  // ==========================================================================
  // 1. DASHBOARD
  // ==========================================================================
  function renderDashboard(container, tenant, d, rerender, opts) {
    const today = Utils.todayISO();
    const remindDays = Number(d.pet_config.vaccine_remind_days || 14);

    const salesToday = d.pet_sales
      .filter((s) => String(s.tx_date || '').slice(0, 10) === today)
      .reduce((acc, s) => acc + Number(s.total || 0), 0);
    const groomToday = d.pet_groomings
      .filter((g) => g.payment_status === 'Lunas' && String(g.paid_date || g.groom_date || '').slice(0, 10) === today)
      .reduce((acc, g) => acc + Number(g.price || 0), 0);
    const hotelToday = d.pet_hotel_stays
      .filter((st) => String(st.paid_date || st.check_in || '').slice(0, 10) === today)
      .reduce((acc, st) => acc + Number(st.paid_amount || 0), 0);
    const revenueToday = salesToday + groomToday + hotelToday;

    const activeGroomings = d.pet_groomings.filter((g) => g.stage !== 'Selesai');
    const readyPickup = activeGroomings.filter((g) => g.stage === 'Siap Jemput').length;
    const totalKennels = d.pet_kennels.length;
    const occupiedKennels = d.pet_kennels.filter((k) => k.status === 'Terisi').length;
    const activeStays = d.pet_hotel_stays.filter((s) => s.status === 'Menginap');
    const lowStockProducts = d.pet_products.filter((p) => Number(p.stock || 0) <= Number(p.min_stock || 3));
    const urgentVaccines = d.pet_profiles.filter((p) => daysUntil(p.next_vaccine_date) <= remindDays);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="text-xl sm:text-2xl font-display font-extrabold text-slate-900">Ringkasan Pet Shop, Grooming &amp; Pet Hotel</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(tenant.name)} • Jam Operasional: ${Utils.escapeHtml(d.pet_config.open_hours || '08:00 - 20:00 WIB')}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" data-quick-nav="kasir" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
              <i data-lucide="shopping-bag" class="w-4 h-4"></i> Kasir POS
            </button>
            <button type="button" id="btn-dash-add-groom" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">
              <i data-lucide="scissors" class="w-4 h-4"></i> + Daftar Grooming
            </button>
            <button type="button" id="btn-dash-add-stay" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold">
              <i data-lucide="home" class="w-4 h-4"></i> + Check-In Hotel
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div class="bg-white rounded-2xl border border-slate-200 p-4">
            <div class="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Pemasukan Hari Ini</span>
              <span class="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><i data-lucide="wallet" class="w-4 h-4"></i></span>
            </div>
            <div class="text-xl sm:text-2xl font-display font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(revenueToday)}</div>
            <div class="text-[11px] text-emerald-600 font-semibold mt-1">POS ${Utils.formatRp(salesToday)} • Hotel &amp; Grooming</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-4">
            <div class="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Antrean Grooming</span>
              <span class="w-8 h-8 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center"><i data-lucide="scissors" class="w-4 h-4"></i></span>
            </div>
            <div class="text-xl sm:text-2xl font-display font-extrabold text-slate-900 mt-2 tabular-nums">${activeGroomings.length} Anabul</div>
            <div class="text-[11px] text-cyan-700 font-semibold mt-1">${readyPickup} siap dijemput pemilik</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-4">
            <div class="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Okupansi Pet Hotel</span>
              <span class="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><i data-lucide="home" class="w-4 h-4"></i></span>
            </div>
            <div class="text-xl sm:text-2xl font-display font-extrabold text-slate-900 mt-2 tabular-nums">${occupiedKennels} / ${totalKennels} Suite</div>
            <div class="text-[11px] text-indigo-700 font-semibold mt-1">${activeStays.length} anabul sedang menginap</div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-4">
            <div class="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Vaksin &amp; Stok Menipis</span>
              <span class="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center"><i data-lucide="bell-ring" class="w-4 h-4"></i></span>
            </div>
            <div class="text-xl sm:text-2xl font-display font-extrabold text-slate-900 mt-2 tabular-nums">${urgentVaccines.length + lowStockProducts.length} Item</div>
            <div class="text-[11px] text-amber-700 font-semibold mt-1">${urgentVaccines.length} jadwal vaksin • ${lowStockProducts.length} stok minim</div>
          </div>
        </div>

        <div class="grid lg:grid-cols-3 gap-5">
          <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
            <div class="flex items-center justify-between mb-4">
              <div>
                <h2 class="font-display font-bold text-slate-900">Antrean Grooming Berjalan</h2>
                <p class="text-xs text-slate-500">Pantau tahap mandi hingga kirim WA otomatis saat anabul siap dijemput.</p>
              </div>
              <button type="button" data-quick-nav="grooming" class="text-xs font-bold text-emerald-600 hover:underline">Lihat Semua →</button>
            </div>
            ${
              activeGroomings.length === 0
                ? `<div class="text-center py-8 text-xs text-slate-500 bg-slate-50 rounded-xl">Belum ada antrean grooming aktif hari ini.</div>`
                : `<div class="space-y-2.5">
                    ${activeGroomings
                      .slice(0, 5)
                      .map(
                        (g) => `
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-slate-100 bg-slate-50/70">
                          <div>
                            <div class="flex items-center gap-2 flex-wrap">
                              <span class="font-bold text-sm text-slate-900">${Utils.escapeHtml(g.pet_name)}</span>
                              <span class="text-[11px] px-2 py-0.5 rounded-full border font-semibold ${stageBadge(g.stage)}">${Utils.escapeHtml(g.stage)}</span>
                              <span class="text-[11px] text-slate-500">${Utils.escapeHtml(g.species || 'Kucing')} • Groomer: ${Utils.escapeHtml(g.groomer_name || '-')}</span>
                            </div>
                            <div class="text-xs text-slate-600 mt-0.5">${Utils.escapeHtml(g.service_name)} • Pemilik: ${Utils.escapeHtml(g.owner_name)}</div>
                          </div>
                          <div class="flex items-center gap-2 shrink-0">
                            <span class="font-mono text-xs font-bold text-slate-900">${Utils.formatRp(g.price)}</span>
                            ${
                              g.stage === 'Siap Jemput'
                                ? `<button type="button" data-dash-wa-groom="${Utils.escapeHtml(g.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">WA Jemput</button>`
                                : `<button type="button" data-dash-advance-groom="${Utils.escapeHtml(g.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold">Lanjut Tahap</button>`
                            }
                          </div>
                        </div>`
                      )
                      .join('')}
                  </div>`
            }
          </div>

          <div class="space-y-5">
            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="flex items-center justify-between mb-3">
                <h2 class="font-display font-bold text-slate-900 text-sm">Pengingat Vaksin Anabul</h2>
                <button type="button" data-quick-nav="hewan" class="text-xs font-bold text-emerald-600 hover:underline">Kelola</button>
              </div>
              ${
                urgentVaccines.length === 0
                  ? `<div class="text-xs text-slate-500 py-4 text-center">Semua jadwal vaksin anabul masih aman.</div>`
                  : `<div class="space-y-2">
                      ${urgentVaccines
                        .slice(0, 4)
                        .map((p) => {
                          const vm = vaccineStatusMeta(p.next_vaccine_date, remindDays);
                          return `
                            <div class="p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
                              <div class="min-w-0">
                                <div class="font-bold text-xs text-slate-900 truncate">${Utils.escapeHtml(p.pet_name)} (${Utils.escapeHtml(p.owner_name)})</div>
                                <div class="text-[11px] text-slate-500">Jadwal: ${Utils.formatDate(p.next_vaccine_date)}</div>
                              </div>
                              <div class="flex items-center gap-1.5 shrink-0">
                                <span class="text-[10px] px-2 py-0.5 rounded-full border font-bold ${vm.cls}">${vm.label}</span>
                                <button type="button" data-wa-vaccine="${Utils.escapeHtml(p.id)}" class="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100" title="Ingatkan via WA"><i data-lucide="message-circle" class="w-3.5 h-3.5"></i></button>
                              </div>
                            </div>`;
                        })
                        .join('')}
                    </div>`
              }
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="flex items-center justify-between mb-3">
                <h2 class="font-display font-bold text-slate-900 text-sm">Tamu Pet Hotel Aktif</h2>
                <button type="button" data-quick-nav="hotel" class="text-xs font-bold text-emerald-600 hover:underline">Denah</button>
              </div>
              ${
                activeStays.length === 0
                  ? `<div class="text-xs text-slate-500 py-4 text-center">Belum ada anabul menginap saat ini.</div>`
                  : `<div class="space-y-2">
                      ${activeStays
                        .slice(0, 4)
                        .map((st) => {
                          const rem = daysUntil(st.check_out);
                          return `
                            <div class="p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
                              <div class="min-w-0">
                                <div class="font-bold text-xs text-slate-900 truncate">${Utils.escapeHtml(st.pet_name)} • <span class="font-mono text-cyan-700">${Utils.escapeHtml(st.kennel_code)}</span></div>
                                <div class="text-[11px] text-slate-500">Check-out: ${Utils.formatDate(st.check_out)}</div>
                              </div>
                              <span class="text-[10px] px-2 py-0.5 rounded-full border font-bold ${rem <= 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-cyan-50 text-cyan-700 border-cyan-200'}">${rem <= 0 ? 'Out Hari Ini' : `${rem} hr lagi`}</span>
                            </div>`;
                        })
                        .join('')}
                    </div>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-quick-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof opts.onNavigate === 'function') opts.onNavigate(btn.dataset.quickNav);
        else {
          global.location.hash = '';
          render(container, tenant, { ...opts, activeTab: btn.dataset.quickNav });
        }
      });
    });

    const addGroomBtn = container.querySelector('#btn-dash-add-groom');
    if (addGroomBtn) addGroomBtn.addEventListener('click', () => openAddGroomingModal(tenant, d, rerender));

    const addStayBtn = container.querySelector('#btn-dash-add-stay');
    if (addStayBtn) addStayBtn.addEventListener('click', () => openCheckInHotelModal(tenant, d, null, rerender));

    container.querySelectorAll('[data-dash-advance-groom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = d.pet_groomings.find((x) => x.id === btn.dataset.dashAdvanceGroom);
        if (!g) return;
        const idx = GROOMING_STAGES.indexOf(g.stage);
        if (idx >= 0 && idx < 2) {
          g.stage = GROOMING_STAGES[idx + 1];
          saveData(tenant.id, d);
          UI.toast(`${g.pet_name} dipindahkan ke tahap: ${g.stage}`, 'success');
          rerender();
        }
      });
    });

    container.querySelectorAll('[data-dash-wa-groom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = d.pet_groomings.find((x) => x.id === btn.dataset.dashWaGroom);
        if (!g) return;
        sendGroomingReadyWA(tenant, d, g);
      });
    });

    container.querySelectorAll('[data-wa-vaccine]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.pet_profiles.find((x) => x.id === btn.dataset.waVaccine);
        if (!p) return;
        sendVaccineReminderWA(tenant, d, p);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 2. KASIR POS PAKAN & STOK
  // ==========================================================================
  function renderKasir(container, tenant, d, rerender) {
    const q = uiState.posSearch.trim().toLowerCase();
    const filtered = d.pet_products.filter((p) => {
      const catOk = uiState.posCategory === 'Semua' || p.category === uiState.posCategory;
      const qOk = !q || `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(q);
      return catOk && qOk;
    });

    const cartTotal = uiState.posCart.reduce((s, it) => s + Number(it.price) * Number(it.qty), 0);
    const cartProfit = uiState.posCart.reduce((s, it) => s + (Number(it.price) - Number(it.cost || 0)) * Number(it.qty), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="text-xl font-display font-extrabold text-slate-900">Kasir POS Pakan, Pasir &amp; Perlengkapan</h1>
            <p class="text-xs text-slate-500">Jual pakan &amp; aksesoris cepat, potong stok otomatis, hitung laba, dan terima QRIS 0%.</p>
          </div>
          <button type="button" id="btn-pet-add-prod" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">
            <i data-lucide="plus" class="w-4 h-4"></i> Tambah Produk Baru
          </button>
        </div>

        <div class="grid lg:grid-cols-3 gap-5 items-start">
          <div class="lg:col-span-2 space-y-3">
            <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div class="flex flex-col sm:flex-row gap-2">
                <input id="pet-pos-search" type="text" value="${Utils.escapeHtml(uiState.posSearch)}" placeholder="Cari nama pakan, pasir, vitamin, atau SKU..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500" />
                <select id="pet-pos-cat" class="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                  <option value="Semua"${uiState.posCategory === 'Semua' ? ' selected' : ''}>Semua Kategori</option>
                  ${PRODUCT_CATEGORIES.map((c) => `<option value="${Utils.escapeHtml(c)}"${uiState.posCategory === c ? ' selected' : ''}>${Utils.escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
              <div class="grid sm:grid-cols-2 gap-3">
                ${
                  filtered.length === 0
                    ? `<div class="sm:col-span-2 text-center py-8 text-xs text-slate-500">Produk tidak ditemukan.</div>`
                    : filtered
                        .map((p) => {
                          const low = Number(p.stock || 0) <= Number(p.min_stock || 3);
                          return `
                            <div class="p-3.5 rounded-xl border ${low ? 'border-amber-200 bg-amber-50/40' : 'border-slate-200 bg-white'} flex flex-col justify-between gap-2">
                              <div>
                                <div class="flex items-start justify-between gap-2">
                                  <div class="font-bold text-sm text-slate-900 leading-snug">${Utils.escapeHtml(p.name)}</div>
                                  <span class="text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${low ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'}">Stok ${p.stock} ${Utils.escapeHtml(p.unit || 'pcs')}</span>
                                </div>
                                <div class="text-[11px] text-slate-500 mt-0.5">${Utils.escapeHtml(p.category)} • Modal ${Utils.formatRp(p.cost_price)}</div>
                              </div>
                              <div class="flex items-center justify-between pt-2 border-t border-slate-100">
                                <span class="font-display font-extrabold text-sm text-emerald-700 tabular-nums">${Utils.formatRp(p.sell_price)}</span>
                                <div class="flex items-center gap-1.5">
                                  <button type="button" data-restock-prod="${Utils.escapeHtml(p.id)}" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold">+Stok</button>
                                  <button type="button" data-add-cart="${Utils.escapeHtml(p.id)}" ${Number(p.stock) <= 0 ? 'disabled' : ''} class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-bold">+ Keranjang</button>
                                </div>
                              </div>
                            </div>`;
                        })
                        .join('')
                }
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Riwayat Transaksi POS Terbaru</h2>
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead>
                    <tr class="text-left text-slate-500 border-b border-slate-100">
                      <th class="py-2 pr-2">No. Struk / Tgl</th>
                      <th class="py-2 pr-2">Pembeli &amp; Item</th>
                      <th class="py-2 pr-2 text-right">Total</th>
                      <th class="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${
                      d.pet_sales.length === 0
                        ? `<tr><td colspan="4" class="py-6 text-center text-slate-400">Belum ada transaksi POS.</td></tr>`
                        : d.pet_sales
                            .slice(0, 8)
                            .map(
                              (s) => `
                              <tr>
                                <td class="py-2.5 pr-2 font-mono text-[11px]">
                                  <div class="font-bold text-slate-900">${Utils.escapeHtml(s.invoice_no)}</div>
                                  <div class="text-slate-400">${Utils.formatDate(s.tx_date)}</div>
                                </td>
                                <td class="py-2.5 pr-2">
                                  <div class="font-semibold text-slate-800">${Utils.escapeHtml(s.customer_name || 'Walk-In')}</div>
                                  <div class="text-[11px] text-slate-500">${Utils.escapeHtml(s.items_summary || '-')}</div>
                                </td>
                                <td class="py-2.5 pr-2 text-right font-mono font-bold text-slate-900">
                                  <div>${Utils.formatRp(s.total)}</div>
                                  <div class="text-[10px] text-emerald-600 font-sans">${Utils.escapeHtml(s.payment_method || 'Tunai')}</div>
                                </td>
                                <td class="py-2.5 text-right">
                                  <button type="button" data-print-sale="${Utils.escapeHtml(s.id)}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">Struk</button>
                                </td>
                              </tr>`
                            )
                            .join('')
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 sticky top-20">
            <div class="flex items-center justify-between">
              <h2 class="font-display font-bold text-slate-900">Keranjang Kasir</h2>
              <span class="text-xs font-bold text-emerald-700">${uiState.posCart.reduce((s, x) => s + x.qty, 0)} item</span>
            </div>
            ${
              uiState.posCart.length === 0
                ? `<div class="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl">Klik produk di sebelah kiri untuk menambahkan ke keranjang.</div>`
                : `<div class="space-y-2 max-h-64 overflow-y-auto pr-1">
                    ${uiState.posCart
                      .map(
                        (item) => `
                        <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                          <div class="min-w-0">
                            <div class="text-xs font-bold text-slate-900 truncate">${Utils.escapeHtml(item.name)}</div>
                            <div class="text-[11px] text-slate-500">${Utils.formatRp(item.price)} x ${item.qty}</div>
                          </div>
                          <div class="flex items-center gap-1 shrink-0">
                            <button type="button" data-cart-dec="${Utils.escapeHtml(item.id)}" class="w-6 h-6 rounded-lg bg-white border border-slate-200 text-xs font-bold">-</button>
                            <span class="w-5 text-center text-xs font-bold">${item.qty}</span>
                            <button type="button" data-cart-inc="${Utils.escapeHtml(item.id)}" class="w-6 h-6 rounded-lg bg-white border border-slate-200 text-xs font-bold">+</button>
                          </div>
                        </div>`
                      )
                      .join('')}
                  </div>`
            }
            <div class="space-y-2.5 pt-2 border-t border-slate-100">
              <div>
                <label class="block text-[11px] font-bold text-slate-600 mb-1">Nama Pembeli / Pemilik Anabul</label>
                <input id="pet-pos-customer" type="text" value="${Utils.escapeHtml(uiState.posCustomer)}" placeholder="Contoh: Ibu Nadia (Walk-In)" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs" />
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-600 mb-1">Metode Pembayaran</label>
                <div class="grid grid-cols-3 gap-1.5">
                  ${['QRIS', 'Tunai', 'Transfer']
                    .map(
                      (m) => `
                      <button type="button" data-pay-method="${m}" class="py-2 rounded-xl text-xs font-bold border ${
                        uiState.posPayMethod === m
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }">${m}</button>`
                    )
                    .join('')}
                </div>
              </div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div class="flex justify-between text-xs text-slate-500">
                  <span>Estimasi Laba Bersih</span>
                  <span class="font-mono font-bold text-emerald-700">${Utils.formatRp(cartProfit)}</span>
                </div>
                <div class="flex justify-between text-base font-display font-extrabold text-slate-900">
                  <span>Total Bayar</span>
                  <span class="tabular-nums">${Utils.formatRp(cartTotal)}</span>
                </div>
              </div>
              <button type="button" id="btn-pet-checkout" ${uiState.posCart.length === 0 ? 'disabled' : ''} class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold shadow-sm">
                Bayar &amp; Cetak Struk (${uiState.posPayMethod})
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    const searchInput = container.querySelector('#pet-pos-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        uiState.posSearch = e.target.value;
        renderKasir(container, tenant, d, rerender);
      });
    }
    const catSelect = container.querySelector('#pet-pos-cat');
    if (catSelect) {
      catSelect.addEventListener('change', (e) => {
        uiState.posCategory = e.target.value;
        renderKasir(container, tenant, d, rerender);
      });
    }
    const custInput = container.querySelector('#pet-pos-customer');
    if (custInput) {
      custInput.addEventListener('input', (e) => {
        uiState.posCustomer = e.target.value;
      });
    }
    container.querySelectorAll('[data-pay-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.posPayMethod = btn.dataset.payMethod;
        renderKasir(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-add-cart]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = d.pet_products.find((p) => p.id === btn.dataset.addCart);
        if (!prod || Number(prod.stock) <= 0) return;
        const exist = uiState.posCart.find((c) => c.id === prod.id);
        if (exist) {
          if (exist.qty >= Number(prod.stock)) {
            UI.toast(`Stok ${prod.name} hanya tersisa ${prod.stock}.`, 'warning');
            return;
          }
          exist.qty += 1;
        } else {
          uiState.posCart.push({ id: prod.id, name: prod.name, price: Number(prod.sell_price), cost: Number(prod.cost_price || 0), qty: 1 });
        }
        renderKasir(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-cart-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = uiState.posCart.find((c) => c.id === btn.dataset.cartInc);
        const prod = d.pet_products.find((p) => p.id === btn.dataset.cartInc);
        if (!item || !prod) return;
        if (item.qty >= Number(prod.stock)) {
          UI.toast(`Stok tersisa ${prod.stock}.`, 'warning');
          return;
        }
        item.qty += 1;
        renderKasir(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-cart-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = uiState.posCart.findIndex((c) => c.id === btn.dataset.cartDec);
        if (idx === -1) return;
        uiState.posCart[idx].qty -= 1;
        if (uiState.posCart[idx].qty <= 0) uiState.posCart.splice(idx, 1);
        renderKasir(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-restock-prod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = d.pet_products.find((p) => p.id === btn.dataset.restockProd);
        if (!prod) return;
        openRestockModal(tenant, d, prod, rerender);
      });
    });

    const addProdBtn = container.querySelector('#btn-pet-add-prod');
    if (addProdBtn) addProdBtn.addEventListener('click', () => openAddProductModal(tenant, d, rerender));

    const checkoutBtn = container.querySelector('#btn-pet-checkout');
    if (checkoutBtn) {
      checkoutBtn.addEventListener('click', () => {
        if (uiState.posCart.length === 0) return;
        const invNo = `POS-PET-${String(d.pet_sales.length + 1).padStart(3, '0')}`;
        const customerName = uiState.posCustomer.trim() || 'Pelanggan Walk-In';
        const items = uiState.posCart.map((c) => ({ label: `${c.name} x${c.qty}`, amount: c.price * c.qty }));
        const summary = uiState.posCart.map((c) => `${c.name} x${c.qty}`).join(', ');
        const snapshotCart = uiState.posCart.map((c) => ({ ...c }));
        const total = cartTotal;
        const profit = cartProfit;

        openPaymentOrReceipt(
          tenant,
          {
            title: 'Struk Belanja Pet Shop',
            refNo: invNo,
            customerName,
            customerWa: (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '',
            items,
            total,
            method: uiState.posPayMethod,
            waText: `Struk Belanja ${tenant.name}\nNo: ${invNo}\nItem: ${summary}\nTotal: ${Utils.formatRp(total)}\n${d.pet_config.wa_footer || ''}`,
          },
          (usedMethod) => {
            snapshotCart.forEach((c) => {
              const prod = d.pet_products.find((p) => p.id === c.id);
              if (prod) prod.stock = Math.max(0, Number(prod.stock || 0) - c.qty);
            });
            d.pet_sales.unshift({
              id: 'sale-' + Date.now(),
              invoice_no: invNo,
              tx_date: Utils.todayISO(),
              customer_name: customerName,
              items_summary: summary,
              items_json: snapshotCart,
              total,
              profit,
              payment_method: usedMethod,
            });
            saveData(tenant.id, d);
            API.addCashflow(tenant.id, {
              date: Utils.todayISO(),
              type: 'in',
              category: 'Penjualan Pet Shop',
              description: `${invNo} — ${customerName} (${summary})`,
              amount: total,
              ref_no: invNo,
            });
            uiState.posCart = [];
            uiState.posCustomer = '';
            UI.toast(`Transaksi ${invNo} berhasil dicatat!`, 'success');
            rerender();
          }
        );
      });
    }

    container.querySelectorAll('[data-print-sale]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = d.pet_sales.find((x) => x.id === btn.dataset.printSale);
        if (!s) return;
        const items = Array.isArray(s.items_json) && s.items_json.length
          ? s.items_json.map((it) => ({ label: `${it.name} x${it.qty}`, amount: Number(it.price) * Number(it.qty) }))
          : [{ label: s.items_summary || 'Belanja Pet Shop', amount: Number(s.total || 0) }];
        openReceiptPreview({
          tenant,
          paper: '58mm',
          docTitle: 'Struk Belanja Pet Shop',
          refNo: s.invoice_no,
          customerLabel: 'Pembeli',
          customerName: s.customer_name || 'Walk-In',
          items,
          total: Number(s.total || 0),
          paymentMethod: s.payment_method || 'Tunai',
        });
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 3. ANTREAN GROOMING & KOMISI GROOMER
  // ==========================================================================
  function renderGrooming(container, tenant, d, rerender) {
    const q = uiState.groomSearch.trim().toLowerCase();
    const filtered = d.pet_groomings.filter((g) => {
      const stageOk = uiState.groomStage === 'Semua' || g.stage === uiState.groomStage;
      const qOk = !q || `${g.order_no} ${g.pet_name} ${g.owner_name} ${g.service_name} ${g.groomer_name}`.toLowerCase().includes(q);
      return stageOk && qOk;
    });

    const groomerMap = {};
    d.pet_groomings.forEach((g) => {
      const name = g.groomer_name || 'Tim Groomer';
      if (!groomerMap[name]) groomerMap[name] = { count: 0, revenue: 0, commission: 0 };
      groomerMap[name].count += 1;
      groomerMap[name].revenue += Number(g.price || 0);
      groomerMap[name].commission += Number(g.commission_amount || 0);
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="text-xl font-display font-extrabold text-slate-900">Antrean Grooming 4 Tahap &amp; Komisi</h1>
            <p class="text-xs text-slate-500">Antre → Mandi &amp; Treatment → Siap Jemput (WA 1-Klik) → Selesai + QRIS 0%.</p>
          </div>
          <button type="button" id="btn-add-grooming" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
            <i data-lucide="plus" class="w-4 h-4"></i> Daftar Grooming Baru
          </button>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          ${GROOMING_STAGES.map((st) => {
            const count = d.pet_groomings.filter((g) => g.stage === st).length;
            const active = uiState.groomStage === st;
            return `
              <button type="button" data-filter-stage="${st}" class="text-left p-3.5 rounded-2xl border transition ${
                active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 hover:border-emerald-300'
              }">
                <div class="text-[11px] font-semibold ${active ? 'text-slate-300' : 'text-slate-500'}">${st}</div>
                <div class="text-xl font-display font-extrabold mt-1 tabular-nums">${count}</div>
              </button>`;
          }).join('')}
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div class="flex flex-col sm:flex-row gap-2">
            <input id="pet-groom-search" type="text" value="${Utils.escapeHtml(uiState.groomSearch)}" placeholder="Cari nomor antrean, nama anabul, pemilik, atau groomer..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
            <button type="button" data-filter-stage="Semua" class="px-3.5 py-2 rounded-xl border text-xs font-bold ${uiState.groomStage === 'Semua' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'}">Tampilkan Semua</button>
          </div>

          <div class="space-y-2.5">
            ${
              filtered.length === 0
                ? `<div class="py-8 text-center text-xs text-slate-400">Tidak ada order grooming pada filter ini.</div>`
                : filtered
                    .map((g) => {
                      const nextStage = g.stage === 'Antre' ? 'Mandi & Treatment' : g.stage === 'Mandi & Treatment' ? 'Siap Jemput' : null;
                      return `
                        <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div class="space-y-1">
                            <div class="flex items-center gap-2 flex-wrap">
                              <span class="font-mono text-[11px] font-bold text-slate-500">${Utils.escapeHtml(g.order_no)}</span>
                              <span class="font-display font-bold text-slate-900">${Utils.escapeHtml(g.pet_name)}</span>
                              <span class="text-[11px] px-2 py-0.5 rounded-full border font-bold ${stageBadge(g.stage)}">${Utils.escapeHtml(g.stage)}</span>
                              <span class="text-[11px] px-2 py-0.5 rounded-full font-bold ${g.payment_status === 'Lunas' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${Utils.escapeHtml(g.payment_status)}</span>
                            </div>
                            <div class="text-xs text-slate-700 font-semibold">${Utils.escapeHtml(g.service_name)} • <span class="text-slate-500 font-normal">${Utils.escapeHtml(g.species || 'Kucing')} (${Utils.escapeHtml(g.owner_name)})</span></div>
                            <div class="text-[11px] text-slate-500">Groomer: <strong>${Utils.escapeHtml(g.groomer_name || '-')}</strong> (Komisi ${Utils.formatRp(g.commission_amount)}) • ${Utils.formatDate(g.groom_date)}${g.notes ? ` • Catatan: ${Utils.escapeHtml(g.notes)}` : ''}</div>
                          </div>
                          <div class="flex flex-wrap items-center gap-2 shrink-0">
                            <span class="font-display font-extrabold text-sm text-slate-900 mr-1">${Utils.formatRp(g.price)}</span>
                            ${
                              nextStage
                                ? `<button type="button" data-move-groom="${Utils.escapeHtml(g.id)}" data-target-stage="${nextStage}" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">→ ${nextStage}</button>`
                                : ''
                            }
                            <button type="button" data-wa-groom="${Utils.escapeHtml(g.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold">WA Pemilik</button>
                            ${
                              g.payment_status !== 'Lunas'
                                ? `<button type="button" data-pay-groom="${Utils.escapeHtml(g.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Bayar &amp; Selesai</button>`
                                : `<button type="button" data-print-groom="${Utils.escapeHtml(g.id)}" class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold">Struk</button>`
                            }
                          </div>
                        </div>`;
                    })
                    .join('')
            }
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4">
          <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Rekap Komisi Groomer (${Number(d.pet_config.groomer_commission_pct || 20)}%)</h2>
          <div class="grid sm:grid-cols-3 gap-3">
            ${Object.entries(groomerMap)
              .map(
                ([name, info]) => `
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="font-bold text-sm text-slate-900">${Utils.escapeHtml(name)}</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">${info.count} order • Omzet ${Utils.formatRp(info.revenue)}</div>
                  <div class="text-base font-display font-extrabold text-emerald-700 mt-2 tabular-nums">Komisi: ${Utils.formatRp(info.commission)}</div>
                </div>`
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-grooming');
    if (addBtn) addBtn.addEventListener('click', () => openAddGroomingModal(tenant, d, rerender));

    const searchInput = container.querySelector('#pet-groom-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        uiState.groomSearch = e.target.value;
        renderGrooming(container, tenant, d, rerender);
      });
    }

    container.querySelectorAll('[data-filter-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.groomStage = btn.dataset.filterStage;
        renderGrooming(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-move-groom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = d.pet_groomings.find((x) => x.id === btn.dataset.moveGroom);
        if (!g) return;
        g.stage = btn.dataset.targetStage;
        saveData(tenant.id, d);
        UI.toast(`${g.pet_name} kini berstatus: ${g.stage}`, 'success');
        rerender();
      });
    });

    container.querySelectorAll('[data-wa-groom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = d.pet_groomings.find((x) => x.id === btn.dataset.waGroom);
        if (g) sendGroomingReadyWA(tenant, d, g);
      });
    });

    container.querySelectorAll('[data-pay-groom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = d.pet_groomings.find((x) => x.id === btn.dataset.payGroom);
        if (g) openPayGroomingModal(tenant, d, g, rerender);
      });
    });

    container.querySelectorAll('[data-print-groom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = d.pet_groomings.find((x) => x.id === btn.dataset.printGroom);
        if (!g) return;
        openReceiptPreview({
          tenant,
          paper: '58mm',
          docTitle: 'Struk Grooming Pet Care',
          refNo: g.order_no,
          customerLabel: 'Pemilik / Anabul',
          customerName: `${g.owner_name} (${g.pet_name})`,
          customerWa: g.owner_wa,
          items: [{ label: `${g.service_name} • Groomer ${g.groomer_name}`, amount: Number(g.price || 0) }],
          total: Number(g.price || 0),
          paymentMethod: g.payment_method || 'QRIS',
        });
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 4. PET HOTEL & DENAH KANDANG
  // ==========================================================================
  function renderHotel(container, tenant, d, rerender) {
    const activeStays = d.pet_hotel_stays.filter((s) => s.status === 'Menginap');
    const historyStays = d.pet_hotel_stays.filter((s) => s.status !== 'Menginap');

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="text-xl font-display font-extrabold text-slate-900">Pet Hotel, Denah Kandang &amp; Laporan Harian</h1>
            <p class="text-xs text-slate-500">Kelola suite kucing/anjing, catat laporan makan/pup/mood harian ke WA pemilik, dan pelunasan QRIS 0%.</p>
          </div>
          <button type="button" id="btn-hotel-checkin" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
            <i data-lucide="plus" class="w-4 h-4"></i> Check-In Pet Hotel
          </button>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4">
          <div class="flex items-center justify-between mb-3">
            <h2 class="font-display font-bold text-sm text-slate-900">Denah Suite &amp; Kandang Pet Hotel</h2>
            <div class="flex items-center gap-2 text-[11px] text-slate-500">
              <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emerald-500"></span>Tersedia</span>
              <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-cyan-500"></span>Terisi</span>
              <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-amber-500"></span>Sterilisasi</span>
            </div>
          </div>
          <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            ${d.pet_kennels
              .map(
                (k) => `
                <div class="p-3.5 rounded-xl border ${k.status === 'Tersedia' ? 'border-emerald-200 bg-emerald-50/30' : k.status === 'Terisi' ? 'border-cyan-200 bg-cyan-50/30' : 'border-amber-200 bg-amber-50/30'} flex flex-col justify-between gap-2">
                  <div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-mono text-xs font-extrabold text-slate-900">${Utils.escapeHtml(k.code)}</span>
                      <span class="text-[10px] px-2 py-0.5 rounded-full border font-bold ${kennelBadge(k.status)}">${Utils.escapeHtml(k.status)}</span>
                    </div>
                    <div class="font-bold text-sm text-slate-900 mt-1">${Utils.escapeHtml(k.name)}</div>
                    <div class="text-[11px] text-slate-500">${Utils.escapeHtml(k.pet_type)} • ${Utils.formatRp(k.nightly_rate)}/malam</div>
                    ${k.current_pet_name ? `<div class="text-xs font-bold text-cyan-800 mt-1.5">Tamu: ${Utils.escapeHtml(k.current_pet_name)}</div>` : ''}
                  </div>
                  <div class="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-200/60">
                    ${
                      k.status === 'Tersedia'
                        ? `<button type="button" data-checkin-kennel="${Utils.escapeHtml(k.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">Check-In</button>`
                        : k.status === 'Sterilisasi'
                          ? `<button type="button" data-ready-kennel="${Utils.escapeHtml(k.id)}" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold">Selesai Steril</button>`
                          : `<span class="text-[11px] text-cyan-700 font-semibold">Sedang Dihuni</span>`
                    }
                  </div>
                </div>`
              )
              .join('')}
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h2 class="font-display font-bold text-sm text-slate-900">Tamu Sedang Menginap (${activeStays.length})</h2>
          ${
            activeStays.length === 0
              ? `<div class="py-8 text-center text-xs text-slate-400">Belum ada tamu aktif di Pet Hotel.</div>`
              : `<div class="space-y-3">
                  ${activeStays
                    .map((st) => {
                      const remaining = Math.max(0, Number(st.total || 0) - Number(st.paid_amount || 0));
                      const latestLog = Array.isArray(st.daily_logs) && st.daily_logs.length ? st.daily_logs[0] : null;
                      return `
                        <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div>
                              <div class="flex items-center gap-2 flex-wrap">
                                <span class="font-mono text-[11px] font-bold text-slate-500">${Utils.escapeHtml(st.stay_no)}</span>
                                <span class="font-display font-extrabold text-slate-900">${Utils.escapeHtml(st.pet_name)}</span>
                                <span class="text-[11px] px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-200 font-bold">${Utils.escapeHtml(st.kennel_code)}</span>
                                <span class="text-[11px] text-slate-500">${st.nights} malam (${Utils.formatDate(st.check_in)} → ${Utils.formatDate(st.check_out)})</span>
                              </div>
                              <div class="text-xs text-slate-600 mt-1">Pemilik: <strong>${Utils.escapeHtml(st.owner_name)}</strong> (${Utils.escapeHtml(st.owner_wa || '-')}) • Total ${Utils.formatRp(st.total)} • DP ${Utils.formatRp(st.paid_amount)} • <strong class="${remaining > 0 ? 'text-rose-600' : 'text-emerald-600'}">Sisa ${Utils.formatRp(remaining)}</strong></div>
                            </div>
                            <div class="flex flex-wrap gap-1.5 shrink-0">
                              <button type="button" data-add-log="${Utils.escapeHtml(st.id)}" class="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">+ Laporan Harian</button>
                              <button type="button" data-wa-stay="${Utils.escapeHtml(st.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold">WA Update</button>
                              <button type="button" data-checkout-stay="${Utils.escapeHtml(st.id)}" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">Check-Out &amp; Lunas</button>
                            </div>
                          </div>
                          ${
                            latestLog
                              ? `<div class="p-2.5 rounded-lg bg-white border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
                                  <div><span class="font-bold text-indigo-700">Laporan Terbaru (${Utils.formatDate(latestLog.date)}):</span> Makan <strong>${Utils.escapeHtml(latestLog.appetite)}</strong> • Pup/Pipis <strong>${Utils.escapeHtml(latestLog.litter)}</strong> • Mood <strong>${Utils.escapeHtml(latestLog.mood)}</strong>${latestLog.note ? ` — "${Utils.escapeHtml(latestLog.note)}"` : ''}</div>
                                </div>`
                              : `<div class="text-[11px] text-slate-400 italic">Belum ada laporan harian untuk anabul ini.</div>`
                          }
                        </div>`;
                    })
                    .join('')}
                </div>`
          }
        </div>

        ${
          historyStays.length > 0
            ? `<div class="bg-white rounded-2xl border border-slate-200 p-4">
                <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Riwayat Check-Out Pet Hotel</h2>
                <div class="space-y-2">
                  ${historyStays
                    .slice(0, 6)
                    .map(
                      (st) => `
                      <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                        <div>
                          <span class="font-mono font-bold text-slate-700">${Utils.escapeHtml(st.stay_no)}</span> • <strong>${Utils.escapeHtml(st.pet_name)}</strong> (${Utils.escapeHtml(st.owner_name)}) • ${st.nights} malam
                        </div>
                        <div class="flex items-center gap-2">
                          <span class="font-mono font-bold text-emerald-700">${Utils.formatRp(st.total)}</span>
                          <button type="button" data-print-stay="${Utils.escapeHtml(st.id)}" class="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold">Kwitansi</button>
                        </div>
                      </div>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }
      </div>
    `;

    const checkinBtn = container.querySelector('#btn-hotel-checkin');
    if (checkinBtn) checkinBtn.addEventListener('click', () => openCheckInHotelModal(tenant, d, null, rerender));

    container.querySelectorAll('[data-checkin-kennel]').forEach((btn) => {
      btn.addEventListener('click', () => openCheckInHotelModal(tenant, d, btn.dataset.checkinKennel, rerender));
    });

    container.querySelectorAll('[data-ready-kennel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = d.pet_kennels.find((x) => x.id === btn.dataset.readyKennel);
        if (!k) return;
        k.status = 'Tersedia';
        k.current_pet_name = '';
        saveData(tenant.id, d);
        UI.toast(`Suite ${k.code} siap digunakan kembali.`, 'success');
        rerender();
      });
    });

    container.querySelectorAll('[data-add-log]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = d.pet_hotel_stays.find((x) => x.id === btn.dataset.addLog);
        if (st) openDailyLogModal(tenant, d, st, rerender);
      });
    });

    container.querySelectorAll('[data-wa-stay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = d.pet_hotel_stays.find((x) => x.id === btn.dataset.waStay);
        if (st) sendHotelDailyUpdateWA(tenant, d, st);
      });
    });

    container.querySelectorAll('[data-checkout-stay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = d.pet_hotel_stays.find((x) => x.id === btn.dataset.checkoutStay);
        if (st) openCheckoutStayModal(tenant, d, st, rerender);
      });
    });

    container.querySelectorAll('[data-print-stay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = d.pet_hotel_stays.find((x) => x.id === btn.dataset.printStay);
        if (!st) return;
        openReceiptPreview({
          tenant,
          paper: 'A5',
          docTitle: 'Kwitansi Pet Hotel',
          refNo: st.stay_no,
          customerLabel: 'Pemilik / Anabul',
          customerName: `${st.owner_name} (${st.pet_name})`,
          customerWa: st.owner_wa,
          items: [
            { label: `Suite ${st.kennel_code} (${st.nights} malam @ ${Utils.formatRp(st.nightly_rate)})`, amount: Number(st.nightly_rate) * Number(st.nights) },
            ...(Number(st.addon_fee) > 0 ? [{ label: 'Tambahan Pakan / Perawatan Khusus', amount: Number(st.addon_fee) }] : []),
          ],
          total: Number(st.total || 0),
          paymentMethod: st.payment_method || 'QRIS',
        });
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 5. DATA ANABUL & REKAM VAKSIN
  // ==========================================================================
  function renderHewan(container, tenant, d, rerender) {
    const q = uiState.petSearch.trim().toLowerCase();
    const remindDays = Number(d.pet_config.vaccine_remind_days || 14);
    const filtered = d.pet_profiles.filter((p) => {
      const spOk = uiState.petSpecies === 'Semua' || p.species === uiState.petSpecies;
      const qOk = !q || `${p.pet_code} ${p.pet_name} ${p.breed} ${p.owner_name} ${p.owner_wa}`.toLowerCase().includes(q);
      return spOk && qOk;
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="text-xl font-display font-extrabold text-slate-900">Data Anabul, Pemilik &amp; Jadwal Vaksin</h1>
            <p class="text-xs text-slate-500">Simpan profil ras, berat badan, alergi grooming, dan pengingat vaksin tahunan via WA.</p>
          </div>
          <button type="button" id="btn-add-pet" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
            <i data-lucide="plus" class="w-4 h-4"></i> Tambah Data Anabul
          </button>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div class="flex flex-col sm:flex-row gap-2">
            <input id="pet-profile-search" type="text" value="${Utils.escapeHtml(uiState.petSearch)}" placeholder="Cari kode PET, nama anabul, ras, atau nama pemilik..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
            <div class="flex gap-1.5">
              ${['Semua', 'Kucing', 'Anjing']
                .map(
                  (sp) => `
                  <button type="button" data-filter-sp="${sp}" class="px-3 py-2 rounded-xl text-xs font-bold border ${
                    uiState.petSpecies === sp ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                  }">${sp}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="grid md:grid-cols-2 gap-3">
            ${
              filtered.length === 0
                ? `<div class="md:col-span-2 py-8 text-center text-xs text-slate-400">Belum ada data anabul yang cocok.</div>`
                : filtered
                    .map((p) => {
                      const vm = vaccineStatusMeta(p.next_vaccine_date, remindDays);
                      return `
                        <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                          <div class="flex items-start justify-between gap-2">
                            <div>
                              <div class="flex items-center gap-2 flex-wrap">
                                <span class="font-mono text-[11px] font-bold text-slate-500">${Utils.escapeHtml(p.pet_code)}</span>
                                <span class="font-display font-extrabold text-slate-900">${Utils.escapeHtml(p.pet_name)}</span>
                                <span class="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">${Utils.escapeHtml(p.species)}</span>
                              </div>
                              <div class="text-xs text-slate-600 mt-0.5">${Utils.escapeHtml(p.breed || '-')} • ${Utils.escapeHtml(p.gender || '-')} • ${Number(p.weight_kg || 0)} kg</div>
                            </div>
                            <span class="text-[10px] px-2 py-0.5 rounded-full border font-bold shrink-0 ${vm.cls}">${vm.label}</span>
                          </div>
                          <div class="text-xs text-slate-600 space-y-0.5">
                            <div>Pemilik: <strong>${Utils.escapeHtml(p.owner_name)}</strong> (${Utils.escapeHtml(p.owner_wa || '-')})</div>
                            <div>Vaksin Berikutnya: <strong>${Utils.formatDate(p.next_vaccine_date)}</strong></div>
                            <div>Alergi / Catatan: <span class="text-slate-700">${Utils.escapeHtml(p.allergies || '-')}</span></div>
                          </div>
                          <div class="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200/70">
                            <button type="button" data-done-vaccine="${Utils.escapeHtml(p.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">Catat Vaksin Selesai (+1 Thn)</button>
                            <button type="button" data-wa-pet-vax="${Utils.escapeHtml(p.id)}" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-bold">WA Pengingat</button>
                          </div>
                        </div>`;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-pet');
    if (addBtn) addBtn.addEventListener('click', () => openAddPetModal(tenant, d, rerender));

    const searchInput = container.querySelector('#pet-profile-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        uiState.petSearch = e.target.value;
        renderHewan(container, tenant, d, rerender);
      });
    }

    container.querySelectorAll('[data-filter-sp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.petSpecies = btn.dataset.filterSp;
        renderHewan(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-done-vaccine]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.pet_profiles.find((x) => x.id === btn.dataset.doneVaccine);
        if (!p) return;
        p.last_vaccine_date = Utils.todayISO();
        p.next_vaccine_date = addYearsISO(Utils.todayISO(), 1);
        saveData(tenant.id, d);
        UI.toast(`Vaksin ${p.pet_name} diperbarui. Jadwal berikutnya: ${Utils.formatDate(p.next_vaccine_date)}.`, 'success');
        rerender();
      });
    });

    container.querySelectorAll('[data-wa-pet-vax]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.pet_profiles.find((x) => x.id === btn.dataset.waPetVax);
        if (p) sendVaccineReminderWA(tenant, d, p);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 6. PORTAL PEMILIK HEWAN (LIVE GROOMING & DAILY REPORT CARD HOTEL)
  // ==========================================================================
  function renderPortal(container, tenant, d, rerender) {
    const q = uiState.portalQuery.trim().toLowerCase();
    const matchedPet =
      d.pet_profiles.find(
        (p) =>
          q &&
          (String(p.pet_code || '').toLowerCase() === q ||
            String(p.pet_name || '').toLowerCase().includes(q) ||
            String(p.owner_name || '').toLowerCase().includes(q) ||
            String(p.owner_wa || '').toLowerCase().includes(q))
      ) || null;

    const petGroomings = matchedPet
      ? d.pet_groomings.filter((g) => g.pet_id === matchedPet.id || g.pet_name === matchedPet.pet_name)
      : [];
    const petStays = matchedPet
      ? d.pet_hotel_stays.filter((s) => s.pet_id === matchedPet.id || s.pet_name === matchedPet.pet_name)
      : [];
    const activeStay = petStays.find((s) => s.status === 'Menginap') || petStays[0] || null;
    const latestGroom = petGroomings[0] || null;

    container.innerHTML = `
      <div class="space-y-5 max-w-4xl mx-auto">
        <div class="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white rounded-2xl p-5 sm:p-6">
          <div class="text-xs font-bold uppercase tracking-wider text-emerald-300">Portal Pemilik Anabul • ${Utils.escapeHtml(tenant.name)}</div>
          <h1 class="text-xl sm:text-2xl font-display font-extrabold mt-1">Pantau Grooming, Laporan Harian Pet Hotel &amp; Vaksin</h1>
          <p class="text-xs sm:text-sm text-slate-300 mt-1">Masukkan nama anabul (contoh: <strong>Mochi</strong>, <strong>Bruno</strong>, <strong>Snowy</strong>) atau kode hewan untuk melihat update real-time &amp; bayar QRIS 0%.</p>
          <form id="portal-pet-form" class="mt-4 flex flex-col sm:flex-row gap-2">
            <input id="portal-pet-input" type="text" value="${Utils.escapeHtml(uiState.portalQuery)}" placeholder="Ketik nama anabul, kode PET-001, atau nama pemilik..." class="flex-1 px-4 py-2.5 rounded-xl bg-white text-slate-900 text-sm font-medium focus:outline-none" />
            <button type="submit" class="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm">Cek Status Anabul</button>
          </form>
        </div>

        ${
          !matchedPet
            ? `<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">Data anabul tidak ditemukan. Coba ketik <strong>Mochi</strong>, <strong>Bruno</strong>, atau <strong>PET-001</strong>.</div>`
            : `
              <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">${Utils.escapeHtml(matchedPet.pet_code)}</span>
                    <h2 class="text-lg font-display font-extrabold text-slate-900">${Utils.escapeHtml(matchedPet.pet_name)}</h2>
                    <span class="text-xs text-slate-500">${Utils.escapeHtml(matchedPet.species)} • ${Utils.escapeHtml(matchedPet.breed)} (${Number(matchedPet.weight_kg || 0)} kg)</span>
                  </div>
                  <div class="text-xs text-slate-600 mt-1">Pemilik: <strong>${Utils.escapeHtml(matchedPet.owner_name)}</strong> • Jadwal Vaksin Berikutnya: <strong>${Utils.formatDate(matchedPet.next_vaccine_date)}</strong></div>
                </div>
                <button type="button" id="btn-portal-wa-book" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0">Booking Grooming / Hotel via WA</button>
              </div>

              <div class="grid md:grid-cols-2 gap-5">
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div class="flex items-center justify-between">
                    <h3 class="font-display font-bold text-slate-900">Status Grooming Terbaru</h3>
                    ${latestGroom ? `<span class="text-[11px] px-2.5 py-0.5 rounded-full border font-bold ${stageBadge(latestGroom.stage)}">${Utils.escapeHtml(latestGroom.stage)}</span>` : ''}
                  </div>
                  ${
                    !latestGroom
                      ? `<div class="text-xs text-slate-400 py-6 text-center">Belum ada riwayat grooming.</div>`
                      : `
                        <div class="grid grid-cols-4 gap-1.5">
                          ${GROOMING_STAGES.map((st, i) => {
                            const curr = GROOMING_STAGES.indexOf(latestGroom.stage);
                            const done = i <= curr;
                            return `<div class="p-2 rounded-lg text-center text-[10px] font-bold ${done ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-400'}">${st}</div>`;
                          }).join('')}
                        </div>
                        <div class="text-xs text-slate-600 space-y-1">
                          <div>Layanan: <strong>${Utils.escapeHtml(latestGroom.service_name)}</strong></div>
                          <div>Groomer: ${Utils.escapeHtml(latestGroom.groomer_name)} • Total: <strong>${Utils.formatRp(latestGroom.price)}</strong> (${Utils.escapeHtml(latestGroom.payment_status)})</div>
                          ${latestGroom.notes ? `<div class="p-2.5 rounded-lg bg-slate-50 text-slate-700">Catatan: "${Utils.escapeHtml(latestGroom.notes)}"</div>` : ''}
                        </div>
                        ${
                          latestGroom.payment_status !== 'Lunas'
                            ? `<button type="button" id="btn-portal-pay-groom" class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Bayar Grooming via QRIS 0% (${Utils.formatRp(latestGroom.price)})</button>`
                            : ''
                        }
                      `
                  }
                </div>

                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div class="flex items-center justify-between">
                    <h3 class="font-display font-bold text-slate-900">Buku Harian Pet Hotel</h3>
                    ${activeStay ? `<span class="text-[11px] px-2.5 py-0.5 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-200 font-bold">${Utils.escapeHtml(activeStay.kennel_code)} • ${Utils.escapeHtml(activeStay.status)}</span>` : ''}
                  </div>
                  ${
                    !activeStay
                      ? `<div class="text-xs text-slate-400 py-6 text-center">Anabul tidak sedang menginap di Pet Hotel.</div>`
                      : `
                        <div class="text-xs text-slate-600">
                          <div>Periode: <strong>${Utils.formatDate(activeStay.check_in)} → ${Utils.formatDate(activeStay.check_out)}</strong> (${activeStay.nights} malam)</div>
                          <div>Total: <strong>${Utils.formatRp(activeStay.total)}</strong> • Sudah Dibayar: ${Utils.formatRp(activeStay.paid_amount)} • Sisa: <strong class="text-rose-600">${Utils.formatRp(Math.max(0, Number(activeStay.total) - Number(activeStay.paid_amount)))}</strong></div>
                        </div>
                        <div class="space-y-2 max-h-48 overflow-y-auto">
                          ${
                            Array.isArray(activeStay.daily_logs) && activeStay.daily_logs.length > 0
                              ? activeStay.daily_logs
                                  .map(
                                    (lg) => `
                                    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                                      <div class="font-bold text-slate-800">${Utils.formatDate(lg.date)} • ${Utils.escapeHtml(lg.time || 'Pagi')}</div>
                                      <div class="text-slate-600 mt-0.5">Makan: <strong>${Utils.escapeHtml(lg.appetite)}</strong> • Pup/Pipis: <strong>${Utils.escapeHtml(lg.litter)}</strong> • Mood: <strong>${Utils.escapeHtml(lg.mood)}</strong></div>
                                      ${lg.note ? `<div class="text-slate-500 mt-0.5">"${Utils.escapeHtml(lg.note)}"</div>` : ''}
                                    </div>`
                                  )
                                  .join('')
                              : `<div class="text-xs text-slate-400 italic">Belum ada catatan harian yang diinput.</div>`
                          }
                        </div>
                        ${
                          Number(activeStay.total) > Number(activeStay.paid_amount)
                            ? `<button type="button" id="btn-portal-pay-stay" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">Bayar Sisa Pet Hotel QRIS 0% (${Utils.formatRp(Number(activeStay.total) - Number(activeStay.paid_amount))})</button>`
                            : ''
                        }
                      `
                  }
                </div>
              </div>
            `
        }
      </div>
    `;

    const form = container.querySelector('#portal-pet-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        uiState.portalQuery = container.querySelector('#portal-pet-input').value.trim();
        renderPortal(container, tenant, d, rerender);
      });
    }

    const adminWa = (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '';

    const waBookBtn = container.querySelector('#btn-portal-wa-book');
    if (waBookBtn && matchedPet) {
      waBookBtn.addEventListener('click', () => {
        const msg = `Halo ${tenant.name}, saya ${matchedPet.owner_name} pemilik *${matchedPet.pet_name}* (${matchedPet.pet_code}) ingin booking jadwal Grooming / Pet Hotel. Mohon info slot tersedia ya.`;
        Utils.openWhatsApp(adminWa, msg);
      });
    }

    const payGroomBtn = container.querySelector('#btn-portal-pay-groom');
    if (payGroomBtn && latestGroom) {
      payGroomBtn.addEventListener('click', () => {
        openQrisPay({
          tenant,
          amount: Number(latestGroom.price || 0),
          title: `Bayar Grooming ${latestGroom.pet_name}`,
          subtitle: `${latestGroom.order_no} • ${latestGroom.service_name}`,
          onConfirm: () => {
            const msg = `Halo ${tenant.name}, saya sudah membayar QRIS untuk grooming *${latestGroom.pet_name}* (${latestGroom.order_no}) sebesar ${Utils.formatRp(latestGroom.price)}. Mohon dicek ya!`;
            Utils.openWhatsApp(adminWa, msg);
          },
        });
      });
    }

    const payStayBtn = container.querySelector('#btn-portal-pay-stay');
    if (payStayBtn && activeStay) {
      payStayBtn.addEventListener('click', () => {
        const rem = Math.max(0, Number(activeStay.total) - Number(activeStay.paid_amount));
        openQrisPay({
          tenant,
          amount: rem,
          title: `Pelunasan Pet Hotel ${activeStay.pet_name}`,
          subtitle: `${activeStay.stay_no} • Suite ${activeStay.kennel_code}`,
          onConfirm: () => {
            const msg = `Halo ${tenant.name}, saya sudah transfer/QRIS pelunasan Pet Hotel *${activeStay.pet_name}* (${activeStay.stay_no}) sebesar ${Utils.formatRp(rem)}. Siap menjemput anabul!`;
            Utils.openWhatsApp(adminWa, msg);
          },
        });
      });
    }

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 7. PENGATURAN PET SHOP & HOTEL
  // ==========================================================================
  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.pet_config;
    container.innerHTML = `
      <div class="space-y-6">
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 class="font-display font-bold text-slate-900 mb-1">Pengaturan Operasional Pet Shop, Grooming &amp; Hotel</h2>
          <p class="text-xs text-slate-500 mb-4">Atur jam buka, persentase komisi groomer, denda telat jemput, serta batas hari pengingat vaksin.</p>
          <form id="pet-config-form" class="grid sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Jam Operasional</label>
              <input name="open_hours" type="text" value="${Utils.escapeHtml(cfg.open_hours || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Komisi Groomer Default (%)</label>
              <input name="groomer_commission_pct" type="number" min="0" max="80" value="${Number(cfg.groomer_commission_pct || 20)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Denda Telat Jemput Hotel (Rp)</label>
              <input name="late_pickup_fee" type="number" min="0" value="${Number(cfg.late_pickup_fee || 25000)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Pengingat Vaksin (Hari Sebelum Jadwal)</label>
              <input name="vaccine_remind_days" type="number" min="1" max="60" value="${Number(cfg.vaccine_remind_days || 14)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-bold text-slate-700 mb-1">Footer Pesan WhatsApp</label>
              <input name="wa_footer" type="text" value="${Utils.escapeHtml(cfg.wa_footer || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="sm:col-span-2 flex justify-end">
              <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Simpan Pengaturan Pet Shop</button>
            </div>
          </form>
        </div>
        <div id="pet-shared-settings"></div>
      </div>
    `;

    const form = container.querySelector('#pet-config-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.pet_config = {
          open_hours: String(fd.get('open_hours') || '').trim(),
          groomer_commission_pct: Math.max(0, Number(fd.get('groomer_commission_pct') || 20)),
          late_pickup_fee: Math.max(0, Number(fd.get('late_pickup_fee') || 0)),
          vaccine_remind_days: Math.max(1, Number(fd.get('vaccine_remind_days') || 14)),
          wa_footer: String(fd.get('wa_footer') || '').trim(),
        };
        saveData(tenant.id, d);
        UI.toast('Pengaturan Pet Shop berhasil disimpan.', 'success');
        rerender();
      });
    }

    const sharedHost = container.querySelector('#pet-shared-settings');
    if (sharedHost && UI.renderSettingsView) {
      UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // MODALS & WHATSAPP HELPERS
  // ==========================================================================
  function sendGroomingReadyWA(tenant, d, g) {
    const statusLine =
      g.stage === 'Siap Jemput'
        ? `*${g.pet_name}* sudah selesai grooming, wangi, bersih, dan *SIAP DIJEMPUT*!`
        : `Update status grooming *${g.pet_name}*: saat ini berada di tahap *${g.stage}*.`;
    const msg = `Halo ${g.owner_name},\n${statusLine}\n\nNo. Antrean: ${g.order_no}\nLayanan: ${g.service_name}\nGroomer: ${g.groomer_name}\nTotal Biaya: ${Utils.formatRp(g.price)} (${g.payment_status})\n\n${d.pet_config.wa_footer || ''}`;
    Utils.openWhatsApp(g.owner_wa || (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '', msg);
  }

  function sendHotelDailyUpdateWA(tenant, d, st) {
    const latest = Array.isArray(st.daily_logs) && st.daily_logs.length ? st.daily_logs[0] : null;
    const logLine = latest
      ? `Update Harian (${Utils.formatDate(latest.date)}):\n• Nafsu Makan: ${latest.appetite}\n• Pup / Pipis: ${latest.litter}\n• Mood & Aktivitas: ${latest.mood}\n• Catatan: ${latest.note || 'Anabul sehat dan nyaman'}`
      : `Anabul ${st.pet_name} sedang beristirahat nyaman di Suite ${st.kennel_code}.`;
    const msg = `Halo ${st.owner_name}, berikut laporan Pet Hotel *${st.pet_name}* di ${tenant.name}:\n\n${logLine}\n\nCheck-out terjadwal: ${Utils.formatDate(st.check_out)}\n${d.pet_config.wa_footer || ''}`;
    Utils.openWhatsApp(st.owner_wa || (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '', msg);
  }

  function sendVaccineReminderWA(tenant, d, p) {
    const msg = `Halo ${p.owner_name}, sekadar mengingatkan jadwal vaksin tahunan untuk *${p.pet_name}* (${p.pet_code}) jatuh pada *${Utils.formatDate(p.next_vaccine_date)}*. Yuk jaga kesehatan anabul kesayangan Anda bersama ${tenant.name}!\n\n${d.pet_config.wa_footer || ''}`;
    Utils.openWhatsApp(p.owner_wa || (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '', msg);
  }

  function openAddProductModal(tenant, d, rerender) {
    UI.openModal({
      title: 'Tambah Produk Pakan / Perlengkapan',
      content: `
        <form id="pet-prod-form" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">SKU / Kode</label>
              <input name="sku" type="text" required value="PET-${String(d.pet_products.length + 1).padStart(3, '0')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Kategori</label>
              <select name="category" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                ${PRODUCT_CATEGORIES.map((c) => `<option value="${Utils.escapeHtml(c)}">${Utils.escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Nama Produk *</label>
            <input name="name" type="text" required placeholder="Contoh: Whiskas Ocean Fish 1.2kg" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Harga Modal (Rp)</label>
              <input name="cost_price" type="number" min="0" required value="50000" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Harga Jual (Rp)</label>
              <input name="sell_price" type="number" min="0" required value="72000" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Stok Awal</label>
              <input name="stock" type="number" min="0" required value="10" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Stok Min.</label>
              <input name="min_stock" type="number" min="0" required value="3" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Satuan</label>
              <input name="unit" type="text" required value="pack" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="window.UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Simpan Produk</button>
          </div>
        </form>
      `,
      onMount: (modal) => {
        modal.querySelector('#pet-prod-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          d.pet_products.unshift({
            id: 'prod-' + Date.now(),
            sku: String(fd.get('sku') || '').trim(),
            name: String(fd.get('name') || '').trim(),
            category: String(fd.get('category') || 'Pakan Kucing'),
            cost_price: Number(fd.get('cost_price') || 0),
            sell_price: Number(fd.get('sell_price') || 0),
            stock: Number(fd.get('stock') || 0),
            min_stock: Number(fd.get('min_stock') || 3),
            unit: String(fd.get('unit') || 'pcs').trim(),
          });
          saveData(tenant.id, d);
          UI.closeModal();
          UI.toast('Produk pet shop ditambahkan.', 'success');
          rerender();
        });
      },
    });
  }

  function openRestockModal(tenant, d, prod, rerender) {
    UI.openModal({
      title: `Restok ${prod.name}`,
      content: `
        <form id="pet-restock-form" class="space-y-3">
          <p class="text-xs text-slate-600">Stok saat ini: <strong>${prod.stock} ${Utils.escapeHtml(prod.unit)}</strong>. Masukkan jumlah tambahan stok masuk:</p>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Jumlah Tambah Stok</label>
            <input name="qty" type="number" min="1" required value="10" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <label class="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" name="log_expense" checked class="rounded" />
            <span>Catat pembelian stok ke Buku Kas Umum (Pengeluaran modal ${Utils.formatRp(prod.cost_price)}/unit)</span>
          </label>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="window.UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Simpan Restok</button>
          </div>
        </form>
      `,
      onMount: (modal) => {
        modal.querySelector('#pet-restock-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const qty = Math.max(1, Number(fd.get('qty') || 0));
          prod.stock = Number(prod.stock || 0) + qty;
          saveData(tenant.id, d);
          if (fd.get('log_expense') && Number(prod.cost_price) > 0) {
            API.addCashflow(tenant.id, {
              date: Utils.todayISO(),
              type: 'out',
              category: 'Belanja Stok Pet Shop',
              description: `Restok ${prod.name} (+${qty} ${prod.unit})`,
              amount: qty * Number(prod.cost_price),
            });
          }
          UI.closeModal();
          UI.toast(`Stok ${prod.name} kini ${prod.stock} ${prod.unit}.`, 'success');
          rerender();
        });
      },
    });
  }

  function openAddGroomingModal(tenant, d, rerender) {
    const commPct = Number(d.pet_config.groomer_commission_pct || 20);
    UI.openModal({
      title: 'Daftar Antrean Grooming Baru',
      content: `
        <form id="pet-groom-form" class="space-y-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Pilih Anabul Terdaftar *</label>
            <select name="pet_id" required class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
              ${d.pet_profiles.map((p) => `<option value="${Utils.escapeHtml(p.id)}">${Utils.escapeHtml(p.pet_name)} (${Utils.escapeHtml(p.species)} — ${Utils.escapeHtml(p.owner_name)})</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Paket Layanan Grooming *</label>
            <select id="grm-svc-select" name="service_name" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
              ${GROOMING_SERVICES.map((s) => `<option value="${Utils.escapeHtml(s.name)}" data-price="${s.price}">${Utils.escapeHtml(s.name)} — ${Utils.formatRp(s.price)}</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Tarif Layanan (Rp)</label>
              <input id="grm-price-input" name="price" type="number" min="0" required value="${GROOMING_SERVICES[0].price}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Nama Groomer</label>
              <input name="groomer_name" type="text" required value="Rani" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Catatan Khusus / Permintaan Potongan</label>
            <input name="notes" type="text" placeholder="Contoh: Hindari parfum tajam, potong kuku rapi" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="window.UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Masuk Antrean</button>
          </div>
        </form>
      `,
      onMount: (modal) => {
        const svcSel = modal.querySelector('#grm-svc-select');
        const priceInp = modal.querySelector('#grm-price-input');
        svcSel.addEventListener('change', () => {
          const opt = svcSel.options[svcSel.selectedIndex];
          if (opt && opt.dataset.price) priceInp.value = opt.dataset.price;
        });
        modal.querySelector('#pet-groom-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const pet = d.pet_profiles.find((p) => p.id === fd.get('pet_id'));
          const price = Number(fd.get('price') || 0);
          const orderNo = `GRM-${Utils.todayISO().replace(/-/g, '').slice(2, 6)}-${String(d.pet_groomings.length + 1).padStart(3, '0')}`;
          d.pet_groomings.unshift({
            id: 'grm-' + Date.now(),
            order_no: orderNo,
            groom_date: Utils.todayISO(),
            pet_id: pet ? pet.id : '',
            pet_name: pet ? pet.pet_name : 'Anabul',
            species: pet ? pet.species : 'Kucing',
            owner_name: pet ? pet.owner_name : 'Pemilik',
            owner_wa: pet ? pet.owner_wa : '',
            service_name: String(fd.get('service_name') || ''),
            groomer_name: String(fd.get('groomer_name') || 'Rani').trim(),
            price,
            commission_amount: Math.round((price * commPct) / 100),
            stage: 'Antre',
            payment_status: 'Belum Bayar',
            payment_method: '',
            notes: String(fd.get('notes') || '').trim(),
          });
          saveData(tenant.id, d);
          UI.closeModal();
          UI.toast(`Order grooming ${orderNo} ditambahkan ke antrean.`, 'success');
          rerender();
        });
      },
    });
  }

  function openPayGroomingModal(tenant, d, g, rerender) {
    UI.openModal({
      title: `Pelunasan Grooming ${g.pet_name}`,
      content: `
        <form id="pay-groom-form" class="space-y-3">
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div class="font-bold text-slate-900">${Utils.escapeHtml(g.order_no)} • ${Utils.escapeHtml(g.service_name)}</div>
            <div>Pemilik: ${Utils.escapeHtml(g.owner_name)} • Total: <strong class="text-emerald-700 text-sm">${Utils.formatRp(g.price)}</strong></div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Metode Pembayaran</label>
            <select name="method" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
              <option value="QRIS">QRIS Dinamis 0%</option>
              <option value="Tunai">Tunai</option>
              <option value="Transfer">Transfer Bank</option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="window.UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Lanjutkan Bayar</button>
          </div>
        </form>
      `,
      onMount: (modal) => {
        modal.querySelector('#pay-groom-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const method = new FormData(e.target).get('method') || 'QRIS';
          UI.closeModal();
          openPaymentOrReceipt(
            tenant,
            {
              title: 'Struk Grooming Pet Care',
              refNo: g.order_no,
              customerName: `${g.owner_name} (${g.pet_name})`,
              customerWa: g.owner_wa,
              items: [{ label: `${g.service_name} • Groomer ${g.groomer_name}`, amount: Number(g.price || 0) }],
              total: Number(g.price || 0),
              method,
              waText: `Struk Grooming ${tenant.name}\nNo: ${g.order_no}\nAnabul: ${g.pet_name}\nLayanan: ${g.service_name}\nTotal: ${Utils.formatRp(g.price)} (LUNAS via ${method})\n${d.pet_config.wa_footer || ''}`,
            },
            (usedMethod) => {
              g.stage = 'Selesai';
              g.payment_status = 'Lunas';
              g.payment_method = usedMethod;
              g.paid_date = Utils.todayISO();
              saveData(tenant.id, d);
              API.addCashflow(tenant.id, {
                date: Utils.todayISO(),
                type: 'in',
                category: 'Jasa Grooming',
                description: `${g.order_no} — ${g.pet_name} (${g.service_name})`,
                amount: Number(g.price || 0),
                ref_no: g.order_no,
              });
              UI.toast(`Grooming ${g.pet_name} Lunas & Selesai!`, 'success');
              rerender();
            }
          );
        });
      },
    });
  }

  function openCheckInHotelModal(tenant, d, preselectedKennelId, rerender) {
    const availKennels = d.pet_kennels.filter((k) => k.status === 'Tersedia');
    if (availKennels.length === 0) {
      UI.toast('Semua kandang/suite Pet Hotel sedang terisi atau dalam sterilisasi.', 'warning');
      return;
    }
    const today = Utils.todayISO();
    const outDef = new Date(today + 'T00:00:00');
    outDef.setDate(outDef.getDate() + 2);
    const outISO = outDef.toISOString().slice(0, 10);

    UI.openModal({
      title: 'Check-In Pet Hotel',
      content: `
        <form id="pet-hotel-checkin-form" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Anabul *</label>
              <select name="pet_id" required class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                ${d.pet_profiles.map((p) => `<option value="${Utils.escapeHtml(p.id)}">${Utils.escapeHtml(p.pet_name)} (${Utils.escapeHtml(p.owner_name)})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Suite / Kandang *</label>
              <select name="kennel_id" required class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                ${availKennels.map((k) => `<option value="${Utils.escapeHtml(k.id)}"${k.id === preselectedKennelId ? ' selected' : ''}>${Utils.escapeHtml(k.code)} — ${Utils.escapeHtml(k.name)} (${Utils.formatRp(k.nightly_rate)}/mlm)</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Tanggal Check-In</label>
              <input name="check_in" type="date" required value="${today}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Tanggal Check-Out</label>
              <input name="check_out" type="date" required value="${outISO}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Tambahan Pakan/Obat (Rp)</label>
              <input name="addon_fee" type="number" min="0" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">DP Awal Diterima (Rp)</label>
              <input name="dp_amount" type="number" min="0" value="100000" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Instruksi Pakan / Obat dari Pemilik</label>
            <input name="notes" type="text" placeholder="Contoh: Makan dry food 2x sehari pagi & sore" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="window.UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Konfirmasi Check-In</button>
          </div>
        </form>
      `,
      onMount: (modal) => {
        modal.querySelector('#pet-hotel-checkin-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const pet = d.pet_profiles.find((p) => p.id === fd.get('pet_id'));
          const kennel = d.pet_kennels.find((k) => k.id === fd.get('kennel_id'));
          if (!pet || !kennel) return;
          const checkIn = String(fd.get('check_in') || today);
          const checkOut = String(fd.get('check_out') || outISO);
          const nights = diffNights(checkIn, checkOut);
          const addonFee = Math.max(0, Number(fd.get('addon_fee') || 0));
          const total = nights * Number(kennel.nightly_rate || 0) + addonFee;
          const dp = Math.min(total, Math.max(0, Number(fd.get('dp_amount') || 0)));
          const stayNo = `HTL-${today.replace(/-/g, '').slice(2, 6)}-${String(d.pet_hotel_stays.length + 1).padStart(3, '0')}`;

          d.pet_hotel_stays.unshift({
            id: 'stay-' + Date.now(),
            stay_no: stayNo,
            kennel_id: kennel.id,
            kennel_code: kennel.code,
            pet_id: pet.id,
            pet_name: pet.pet_name,
            owner_name: pet.owner_name,
            owner_wa: pet.owner_wa,
            check_in: checkIn,
            check_out: checkOut,
            nights,
            nightly_rate: Number(kennel.nightly_rate || 0),
            addon_fee: addonFee,
            total,
            dp_amount: dp,
            paid_amount: dp,
            status: 'Menginap',
            payment_method: dp > 0 ? 'QRIS' : '',
            paid_date: dp > 0 ? today : '',
            notes: String(fd.get('notes') || '').trim(),
            daily_logs: [
              {
                date: today,
                time: 'Check-In',
                appetite: 'Normal',
                litter: 'Normal',
                mood: 'Adaptasi Baik',
                note: 'Anabul masuk suite dalam kondisi sehat & bersih.',
              },
            ],
          });

          kennel.status = 'Terisi';
          kennel.current_pet_name = pet.pet_name;
          saveData(tenant.id, d);

          if (dp > 0) {
            API.addCashflow(tenant.id, {
              date: today,
              type: 'in',
              category: 'DP Pet Hotel',
              description: `${stayNo} — DP ${pet.pet_name} (${kennel.code}, ${nights} mlm)`,
              amount: dp,
              ref_no: stayNo,
            });
          }
          UI.closeModal();
          UI.toast(`${pet.pet_name} berhasil Check-In ke ${kennel.code}!`, 'success');
          rerender();
        });
      },
    });
  }

  function openDailyLogModal(tenant, d, st, rerender) {
    UI.openModal({
      title: `Laporan Harian — ${st.pet_name} (${st.kennel_code})`,
      content: `
        <form id="pet-log-form" class="space-y-3">
          <div class="grid grid-cols-3 gap-2">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Nafsu Makan</label>
              <select name="appetite" class="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white">
                <option value="Lahap">Lahap</option>
                <option value="Normal">Normal</option>
                <option value="Kurang">Kurang</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Pup / Pipis</label>
              <select name="litter" class="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white">
                <option value="Normal">Normal</option>
                <option value="Lembek">Lembek</option>
                <option value="Belum Pup">Belum Pup</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Mood &amp; Main</label>
              <select name="mood" class="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white">
                <option value="Aktif & Ceria">Aktif &amp; Ceria</option>
                <option value="Tenang & Manja">Tenang &amp; Manja</option>
                <option value="Agak Pemalu">Agak Pemalu</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Catatan Perawat</label>
            <textarea name="note" rows="2" placeholder="Contoh: Tadi pagi main bola 30 menit di playroom, makan habis tuntas!" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="window.UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Simpan Laporan</button>
          </div>
        </form>
      `,
      onMount: (modal) => {
        modal.querySelector('#pet-log-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          if (!Array.isArray(st.daily_logs)) st.daily_logs = [];
          st.daily_logs.unshift({
            date: Utils.todayISO(),
            time: new Date().toTimeString().slice(0, 5),
            appetite: String(fd.get('appetite') || 'Normal'),
            litter: String(fd.get('litter') || 'Normal'),
            mood: String(fd.get('mood') || 'Aktif & Ceria'),
            note: String(fd.get('note') || '').trim(),
          });
          saveData(tenant.id, d);
          UI.closeModal();
          UI.toast(`Laporan harian ${st.pet_name} tersimpan & tampil di Portal Pemilik!`, 'success');
          rerender();
        });
      },
    });
  }

  function openCheckoutStayModal(tenant, d, st, rerender) {
    const remaining = Math.max(0, Number(st.total || 0) - Number(st.paid_amount || 0));
    UI.openModal({
      title: `Check-Out & Pelunasan — ${st.pet_name}`,
      content: `
        <form id="pet-checkout-form" class="space-y-3">
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div class="font-bold text-slate-900">${Utils.escapeHtml(st.stay_no)} • Suite ${Utils.escapeHtml(st.kennel_code)} (${st.nights} malam)</div>
            <div>Total Tagihan: <strong>${Utils.formatRp(st.total)}</strong> • Sudah DP: ${Utils.formatRp(st.paid_amount)}</div>
            <div class="text-sm font-extrabold text-emerald-700 pt-1">Sisa Pelunasan: ${Utils.formatRp(remaining)}</div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Biaya Telat Jemput / Tambahan Akhir (Rp)</label>
            <input name="extra_fee" type="number" min="0" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Metode Pelunasan</label>
            <select name="method" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
              <option value="QRIS">QRIS Dinamis 0%</option>
              <option value="Tunai">Tunai</option>
              <option value="Transfer">Transfer Bank</option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="window.UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Selesaikan Check-Out</button>
          </div>
        </form>
      `,
      onMount: (modal) => {
        modal.querySelector('#pet-checkout-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const extra = Math.max(0, Number(fd.get('extra_fee') || 0));
          const payNow = remaining + extra;
          const method = String(fd.get('method') || 'QRIS');
          UI.closeModal();

          const completeStay = (usedMethod) => {
            st.addon_fee = Number(st.addon_fee || 0) + extra;
            st.total = Number(st.total || 0) + extra;
            st.paid_amount = st.total;
            st.status = 'Selesai';
            st.payment_method = usedMethod;
            st.paid_date = Utils.todayISO();
            const kennel = d.pet_kennels.find((k) => k.id === st.kennel_id || k.code === st.kennel_code);
            if (kennel) {
              kennel.status = 'Sterilisasi';
              kennel.current_pet_name = '';
            }
            saveData(tenant.id, d);
            if (payNow > 0) {
              API.addCashflow(tenant.id, {
                date: Utils.todayISO(),
                type: 'in',
                category: 'Pelunasan Pet Hotel',
                description: `${st.stay_no} — Pelunasan ${st.pet_name} (${st.kennel_code})`,
                amount: payNow,
                ref_no: st.stay_no,
              });
            }
            UI.toast(`Check-Out ${st.pet_name} selesai! Suite ${st.kennel_code} masuk antrean sterilisasi.`, 'success');
            rerender();
          };

          if (payNow > 0) {
            openPaymentOrReceipt(
              tenant,
              {
                title: 'Kwitansi Pelunasan Pet Hotel',
                refNo: st.stay_no,
                customerName: `${st.owner_name} (${st.pet_name})`,
                customerWa: st.owner_wa,
                items: [
                  { label: `Suite ${st.kennel_code} (${st.nights} malam)`, amount: Number(st.nightly_rate) * Number(st.nights) },
                  ...(Number(st.addon_fee) + extra > 0 ? [{ label: 'Tambahan Pakan / Telat Jemput', amount: Number(st.addon_fee) + extra }] : []),
                ],
                total: payNow,
                method,
                waText: `Kwitansi Pet Hotel ${tenant.name}\nNo: ${st.stay_no}\nAnabul: ${st.pet_name}\nPelunasan: ${Utils.formatRp(payNow)} (LUNAS via ${method})\n${d.pet_config.wa_footer || ''}`,
              },
              completeStay
            );
          } else {
            completeStay(method);
          }
        });
      },
    });
  }

  function openAddPetModal(tenant, d, rerender) {
    const nextCode = `PET-${String(d.pet_profiles.length + 1).padStart(3, '0')}`;
    UI.openModal({
      title: 'Tambah Profil Anabul Baru',
      content: `
        <form id="pet-add-profile-form" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Kode Hewan</label>
              <input name="pet_code" type="text" required value="${nextCode}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Jenis Hewan</label>
              <select name="species" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                <option value="Kucing">Kucing</option>
                <option value="Anjing">Anjing</option>
                <option value="Kelinci / Lainnya">Kelinci / Lainnya</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Nama Anabul *</label>
              <input name="pet_name" type="text" required placeholder="Contoh: Milo" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Ras / Breed</label>
              <input name="breed" type="text" placeholder="Contoh: Scottish Fold" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Nama Pemilik *</label>
              <input name="owner_name" type="text" required placeholder="Contoh: Ibu Rina" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Nomor WA Pemilik *</label>
              <input name="owner_wa" type="text" required placeholder="6281234567890" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Gender</label>
              <select name="gender" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                <option value="Betina">Betina</option>
                <option value="Jantan">Jantan</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Berat (kg)</label>
              <input name="weight_kg" type="number" step="0.1" min="0.1" value="3.5" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Jadwal Vaksin</label>
              <input name="next_vaccine_date" type="date" value="${addYearsISO(Utils.todayISO(), 1)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Alergi / Catatan Kesehatan</label>
            <input name="allergies" type="text" placeholder="Contoh: Tidak boleh shampoo berparfum kuat" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="window.UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Simpan Data Anabul</button>
          </div>
        </form>
      `,
      onMount: (modal) => {
        modal.querySelector('#pet-add-profile-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          d.pet_profiles.unshift({
            id: 'pet-' + Date.now(),
            pet_code: String(fd.get('pet_code') || nextCode).trim(),
            pet_name: String(fd.get('pet_name') || '').trim(),
            species: String(fd.get('species') || 'Kucing'),
            breed: String(fd.get('breed') || '-').trim(),
            gender: String(fd.get('gender') || 'Betina'),
            weight_kg: Number(fd.get('weight_kg') || 0),
            owner_name: String(fd.get('owner_name') || '').trim(),
            owner_wa: String(fd.get('owner_wa') || '').trim(),
            last_vaccine_date: Utils.todayISO(),
            next_vaccine_date: String(fd.get('next_vaccine_date') || addYearsISO(Utils.todayISO(), 1)),
            allergies: String(fd.get('allergies') || '-').trim(),
          });
          saveData(tenant.id, d);
          UI.closeModal();
          UI.toast('Data anabul baru berhasil ditambahkan!', 'success');
          rerender();
        });
      },
    });
  }

  global.AppPetshop = { getNavItems, render };
})(window);
