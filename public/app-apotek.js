/* ==========================================================================
   mdigi.my.id — app-apotek.js
   Modul Lengkap mdigi Apotek (app_type: 'apotek')
   Fitur: Dashboard Apotek (Omzet & Laba Hari Ini, Peringatan Stok Menipis
          & Obat Mendekati/Lewat Kedaluwarsa ED, Chart.js),
          Kasir POS Obat Bebas (OTC) & Tebus Resep Dokter (Nama Pasien,
          Dokter, Biaya Racik/Embalase, Aturan Pakai, Diskon, Tunai/Transfer/
          QRIS Dinamis 0% potongan, Potong Stok Otomatis, Auto masuk BKU),
          Stok Obat, Nomor Batch & Tanggal Kedaluwarsa (ED),
          Riwayat Penjualan & Resep (Cetak Struk Thermal 58mm & Salinan Resep
          A5, Kirim Struk + Aturan Pakai ke WhatsApp).
   ========================================================================== */

(function (global) {
  'use strict';

  const APOTEK_CATEGORIES = [
    'Obat Bebas',
    'Bebas Terbatas',
    'Obat Keras / Resep',
    'Vitamin & Suplemen',
    'Alat Kesehatan',
  ];

  function safeNonNegInt(val, maxVal) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const rounded = Math.round(n);
    return typeof maxVal === 'number' ? Math.min(maxVal, rounded) : rounded;
  }

  let CART_TENANT_ID = '';
  const CART = [];
  const FORM_STATE = {
    mode: 'otc', // 'otc' | 'resep'
    patient_name: '',
    patient_wa: '',
    doctor_name: '',
    recipe_no: '',
    embalase: 0,
    discount: 0,
    payment_method: 'Tunai',
    cash_received: 0,
    redeem_points: false,
    due_date: '',
  };

  function resetApotekDraft(tenantId) {
    CART_TENANT_ID = tenantId || '';
    CART.length = 0;
    FORM_STATE.mode = 'otc';
    FORM_STATE.patient_name = '';
    FORM_STATE.patient_wa = '';
    FORM_STATE.doctor_name = '';
    FORM_STATE.recipe_no = '';
    FORM_STATE.embalase = 0;
    FORM_STATE.discount = 0;
    FORM_STATE.payment_method = 'Tunai';
    FORM_STATE.cash_received = 0;
    FORM_STATE.redeem_points = false;
    FORM_STATE.due_date = offsetDateISO(14);
  }

  function getExpiryStatus(expDateStr) {
    if (!expDateStr) return { code: 'ok', label: 'Tanpa ED', cls: 'text-slate-500', days: 9999 };
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const exp = new Date(expDateStr + 'T00:00:00');
    const diffDays = Math.round((exp - now) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) {
      return { code: 'expired', label: `Kedaluwarsa (${Math.abs(diffDays)} hr lalu)`, cls: 'text-rose-700 font-bold', days: diffDays };
    }
    if (diffDays <= 90) {
      return { code: 'soon', label: `ED ${diffDays} hari lagi`, cls: 'text-amber-700 font-bold', days: diffDays };
    }
    return { code: 'ok', label: formatDateID(expDateStr), cls: 'text-slate-600', days: diffDays };
  }

  function buildApotekReceiptHtml(tenant, tx) {
    const items = tx.items || [];
    const isResep = tx.tx_mode === 'resep';
    const safeLogo = sanitizeLogoUrl(tenant.settings.logo);

    const html58 = `
      <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
        ${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="Logo" class="w-10 h-10 object-contain mx-auto mb-1" />` : ''}
        <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
        <div class="text-[10px] text-slate-500">WA: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
      </div>
      <div class="text-center font-bold text-[11px] mb-2">${isResep ? 'STRUK &amp; ETIKET RESEP' : 'STRUK PENJUALAN APOTEK'}</div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between"><span>No. Nota</span><span class="font-bold">${escapeHtml(tx.receipt_no)}</span></div>
        <div class="flex justify-between"><span>Tanggal</span><span>${formatDateID(tx.date)}</span></div>
        ${tx.patient_name ? `<div class="flex justify-between"><span>Pasien</span><span class="font-bold">${escapeHtml(tx.patient_name)}</span></div>` : ''}
        ${isResep && tx.doctor_name ? `<div class="flex justify-between"><span>Dokter</span><span>${escapeHtml(tx.doctor_name)}</span></div>` : ''}
        ${isResep && tx.recipe_no ? `<div class="flex justify-between"><span>No. Resep</span><span>${escapeHtml(tx.recipe_no)}</span></div>` : ''}
        <div class="flex justify-between"><span>Bayar</span><span>${escapeHtml(tx.method)}</span></div>
      </div>
      <div class="space-y-1.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        ${items
          .map(
            (it) => `
          <div>
            <div class="font-semibold">${escapeHtml(it.name)}</div>
            <div class="flex justify-between text-slate-600">
              <span>${it.qty} ${escapeHtml(it.unit || 'strip')} × ${formatRp(it.price)}</span>
              <span class="text-slate-900">${formatRp(it.qty * it.price)}</span>
            </div>
            ${it.dosage ? `<div class="text-[9px] text-emerald-700 font-medium">Aturan pakai: ${escapeHtml(it.dosage)}</div>` : ''}
          </div>`
          )
          .join('')}
      </div>
      <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between"><span>Subtotal Obat</span><span>${formatRp(tx.subtotal)}</span></div>
        ${Number(tx.embalase) > 0 ? `<div class="flex justify-between"><span>Jasa Racik / Embalase</span><span>${formatRp(tx.embalase)}</span></div>` : ''}
        ${Number(tx.discount) > 0 ? `<div class="flex justify-between text-rose-600"><span>Diskon</span><span>-${formatRp(tx.discount)}</span></div>` : ''}
        <div class="flex justify-between font-bold text-xs pt-1 border-t border-dashed border-slate-300"><span>TOTAL</span><span>${formatRp(tx.total)}</span></div>
        ${
          tx.method === 'Tunai'
            ? `<div class="flex justify-between"><span>Tunai</span><span>${formatRp(tx.cash_received || tx.total)}</span></div>
               <div class="flex justify-between"><span>Kembalian</span><span>${formatRp(Math.max(0, (tx.cash_received || tx.total) - tx.total))}</span></div>`
            : ''
        }
      </div>
      <div class="text-center text-[10px] text-slate-600">
        <div>Semoga lekas sembuh. Simpan obat di tempat sejuk &amp; kering.</div>
        <div class="text-[9px] text-slate-400 mt-1">mdigi.my.id · mdigi Apotek</div>
      </div>
    `;

    const htmlA5 = `
      <div class="space-y-4">
        <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
          <div class="flex items-center gap-3">
            ${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="Logo" class="w-12 h-12 object-contain" />` : ''}
            <div>
              <div class="font-display font-bold text-lg text-slate-900">${escapeHtml(tenant.name)}</div>
              <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
              <div class="text-xs text-slate-500">WA Apotek: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
            </div>
          </div>
          <div class="text-right">
            <div class="font-display font-bold text-sm">${isResep ? 'KWITANSI &amp; SALINAN RESEP' : 'NOTA PENJUALAN APOTEK'}</div>
            <div class="font-mono text-sm font-bold text-teal-700">${escapeHtml(tx.receipt_no)}</div>
            <div class="text-xs text-slate-500">Tanggal: ${formatDateID(tx.date)}</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div>
            <div class="text-slate-500">Pasien / Pembeli</div>
            <div class="font-bold text-slate-900 text-sm">${escapeHtml(tx.patient_name || 'Pembeli Umum')}</div>
            ${tx.patient_wa ? `<div class="font-mono text-slate-600">+${escapeHtml(normalizePhone(tx.patient_wa))}</div>` : ''}
          </div>
          <div class="text-right">
            <div class="text-slate-500">Jenis Transaksi &amp; Dokter</div>
            <div class="font-bold text-slate-900">${isResep ? 'Tebus Resep Dokter' : 'Penjualan Bebas (OTC)'}</div>
            ${isResep ? `<div class="text-teal-700 font-semibold">${escapeHtml(tx.doctor_name || '-')} ${tx.recipe_no ? '· ' + escapeHtml(tx.recipe_no) : ''}</div>` : `<div class="text-slate-600">Metode: ${escapeHtml(tx.method)}</div>`}
          </div>
        </div>

        <table class="w-full text-xs border border-slate-200">
          <thead class="bg-slate-100 text-slate-600">
            <tr>
              <th class="py-2 px-3 text-left">Nama Obat &amp; Aturan Pakai</th>
              <th class="py-2 px-3 text-right">Qty</th>
              <th class="py-2 px-3 text-right">Harga</th>
              <th class="py-2 px-3 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            ${items
              .map(
                (it) => `
              <tr>
                <td class="py-2.5 px-3">
                  <div class="font-semibold text-slate-900">${escapeHtml(it.name)}</div>
                  ${it.dosage ? `<div class="text-[11px] text-teal-700">Aturan pakai: ${escapeHtml(it.dosage)}</div>` : ''}
                </td>
                <td class="py-2.5 px-3 text-right font-mono">${it.qty} ${escapeHtml(it.unit || 'strip')}</td>
                <td class="py-2.5 px-3 text-right font-mono">${formatRp(it.price)}</td>
                <td class="py-2.5 px-3 text-right font-mono font-semibold">${formatRp(it.qty * it.price)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>

        <div class="flex justify-between items-end pt-2">
          <div class="text-xs text-slate-500 max-w-xs">
            <div class="font-semibold text-slate-700">Catatan Kefarmasian:</div>
            <div>Ikuti aturan pakai sesuai anjuran Apoteker/Dokter. Obat yang sudah dibeli tidak dapat ditukar kembali.</div>
          </div>
          <div class="w-60 space-y-1 text-xs border-t border-slate-200 pt-2">
            <div class="flex justify-between text-slate-600"><span>Subtotal Obat</span><span class="font-mono">${formatRp(tx.subtotal)}</span></div>
            ${Number(tx.embalase) > 0 ? `<div class="flex justify-between text-slate-600"><span>Jasa Racik / Embalase</span><span class="font-mono">${formatRp(tx.embalase)}</span></div>` : ''}
            ${Number(tx.discount) > 0 ? `<div class="flex justify-between text-rose-600"><span>Diskon</span><span class="font-mono">-${formatRp(tx.discount)}</span></div>` : ''}
            <div class="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-200">
              <span>TOTAL BAYAR</span>
              <span class="font-mono">${formatRp(tx.total)}</span>
            </div>
            <div class="flex justify-between text-emerald-700 font-semibold">
              <span>Status (${escapeHtml(tx.method)})</span>
              <span>LUNAS</span>
            </div>
          </div>
        </div>
      </div>
    `;

    return { '58mm': html58, A5: htmlA5 };
  }

  function buildApotekWaMessage(tenant, tx) {
    const lines = (tx.items || [])
      .map((it) => `• ${it.name} (${it.qty} ${it.unit || 'strip'}) = ${formatRp(it.qty * it.price)}${it.dosage ? ` — Aturan pakai: ${it.dosage}` : ''}`)
      .join('\n');
    return [
      `Struk Pembelian *${tenant.name}*`,
      `No. Nota: *${tx.receipt_no}* · ${formatDateID(tx.date)}`,
      tx.patient_name ? `Pasien: ${tx.patient_name}` : '',
      tx.tx_mode === 'resep' && tx.doctor_name ? `Resep Dokter: ${tx.doctor_name}` : '',
      '',
      lines,
      '',
      Number(tx.embalase) > 0 ? `Jasa Racik/Embalase: ${formatRp(tx.embalase)}` : '',
      Number(tx.discount) > 0 ? `Diskon: -${formatRp(tx.discount)}` : '',
      `Total Bayar: *${formatRp(tx.total)}* (${tx.method} · LUNAS)`,
      '',
      'Terima kasih. Semoga lekas sembuh & sehat selalu!',
    ]
      .filter((l, idx, arr) => l !== '' || (idx > 0 && arr[idx - 1] !== ''))
      .join('\n');
  }

  const AppApotek = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Apotek', icon: 'layout-dashboard' },
        { id: 'kasir', label: 'Kasir Obat & Resep', icon: 'pill' },
        { id: 'obat', label: 'Stok Obat & ED', icon: 'package' },
        { id: 'riwayat', label: 'Riwayat Penjualan', icon: 'receipt' },
        { id: 'aruskas', label: 'Arus Kas / BKU', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan Apotek', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('apotek', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    render(container, tenant, { activeTab, role, onRefresh }) {
      const readOnly = !API.hasPermission('apotek', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'dashboard';

      if (tab === 'dashboard') {
        this.renderDashboard(container, tenant, { onRefresh });
      } else if (tab === 'kasir') {
        this.renderKasirView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'obat') {
        this.renderObatView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'riwayat') {
        this.renderRiwayatView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate: onRefresh });
      } else if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate: onRefresh });
      }
    },

    renderDashboard(container, tenant, { onRefresh }) {
      const medicines = tenant.data.medicines || [];
      const sales = (tenant.data.sales || []).filter((s) => !s.voided);
      const today = todayISO();
      const monthPrefix = today.slice(0, 7);

      const todaySales = sales.filter((s) => s.date === today);
      const monthSales = sales.filter((s) => String(s.date || '').startsWith(monthPrefix));
      const omzetHariIni = todaySales.reduce((s, x) => s + Number(x.total || 0), 0);
      const omzetBulanIni = monthSales.reduce((s, x) => s + Number(x.total || 0), 0);
      const labaHariIni = todaySales.reduce((s, x) => s + Number(x.profit || 0), 0);
      const labaBulanIni = monthSales.reduce((s, x) => s + Number(x.profit || 0), 0);
      const resepCount = monthSales.filter((s) => s.tx_mode === 'resep').length;

      const lowStock = medicines.filter((m) => Number(m.stock || 0) <= 10);
      const expAlerts = medicines
        .map((m) => ({ med: m, exp: getExpiryStatus(m.exp_date) }))
        .filter((x) => x.exp.code === 'expired' || x.exp.code === 'soon')
        .sort((a, b) => a.exp.days - b.exp.days);

      const alertRowsHtml =
        expAlerts.length === 0 && lowStock.length === 0
          ? ''
          : `
            ${expAlerts
              .map(
                ({ med, exp }) => `
              <div class="px-5 py-3 flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="font-semibold text-sm text-slate-900 truncate">${escapeHtml(med.name)}</div>
                  <div class="text-xs text-slate-500 font-mono">Batch ${escapeHtml(med.batch_no || '-')} · Stok ${med.stock} ${escapeHtml(med.unit)}</div>
                </div>
                <div class="text-xs text-right shrink-0 ${exp.cls}">${escapeHtml(exp.label)}</div>
              </div>`
              )
              .join('')}
            ${lowStock
              .filter((m) => !expAlerts.some((a) => a.med.id === m.id))
              .map(
                (med) => `
              <div class="px-5 py-3 flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="font-semibold text-sm text-slate-900 truncate">${escapeHtml(med.name)}</div>
                  <div class="text-xs text-slate-500">${escapeHtml(med.category)} · ${escapeHtml(med.code)}</div>
                </div>
                <div class="text-xs text-right shrink-0 font-mono font-bold text-amber-700">Sisa ${med.stock} ${escapeHtml(med.unit)}</div>
              </div>`
              )
              .join('')}
          `;

      const uniqueAlertCount =
        expAlerts.length + lowStock.filter((m) => !expAlerts.some((a) => a.med.id === m.id)).length;

      UI.renderSellerDashboard(container, {
        title: `Beranda ${tenant.name}`,
        subtitle: `${medicines.length} SKU Obat · Bulan ${monthPrefix}`,
        primaryAction: { id: 'apt-goto-kasir', label: 'Kasir & Resep', icon: 'pill', tab: 'kasir' },
        secondaryAction: { id: 'apt-goto-obat', label: 'Cek Stok & ED', icon: 'package', tab: 'obat' },
        todos: [
          { label: 'Transaksi Hari Ini', value: todaySales.length, tone: 'neutral', tab: 'riwayat', hint: formatRp(omzetHariIni) },
          { label: 'Stok Menipis (≤10)', value: lowStock.length, tone: lowStock.length > 0 ? 'amber' : 'neutral', tab: 'obat', hint: 'Order ke PBF' },
          { label: 'Peringatan ED', value: expAlerts.length, tone: expAlerts.length > 0 ? 'rose' : 'neutral', tab: 'obat', hint: 'Kedaluwarsa ≤ 90 hr' },
          { label: 'Resep Bulan Ini', value: resepCount, tone: 'emerald', tab: 'kasir', hint: 'Tebus resep dokter' },
        ],
        shortcuts: [
          { label: 'Kasir & Resep', icon: 'pill', tab: 'kasir', sub: 'OTC & tebus resep' },
          { label: 'Stok & Batch ED', icon: 'package', tab: 'obat', sub: `${medicines.length} SKU aktif`, accent: 'bg-amber-50 text-amber-700' },
          { label: 'Riwayat Nota', icon: 'receipt', tab: 'riwayat', sub: `${sales.length} transaksi`, accent: 'bg-sky-50 text-sky-700' },
          { label: 'Arus Kas', icon: 'book-open', tab: 'aruskas', sub: 'BKU & rekap', accent: 'bg-slate-100 text-slate-700' },
        ],
        kpis: [
          { label: 'Omzet Hari Ini', value: formatRp(omzetHariIni), sub: `${todaySales.length} transaksi selesai` },
          { label: 'Omzet Bulan Ini', value: formatRp(omzetBulanIni), tone: 'emerald', sub: `${monthSales.length} nota bulan ${monthPrefix}` },
          {
            label: labaHariIni < 0 ? 'Rugi Kotor Hari Ini (Minus)' : 'Estimasi Laba Hari Ini',
            value: formatSignedRp(labaHariIni),
            tone: labaHariIni < 0 ? 'rose' : 'emerald',
            sub: `Laba/Rugi bln ini: ${formatSignedRp(labaBulanIni)} · ${resepCount} resep`,
          },
          {
            label: 'Peringatan Rak & ED',
            value: `${uniqueAlertCount} SKU`,
            tone: expAlerts.length > 0 ? 'rose' : lowStock.length > 0 ? 'amber' : 'neutral',
            sub: `${expAlerts.length} ED · ${lowStock.length} stok menipis`,
          },
        ],
        chart: {
          id: 'apotek-sales-chart',
          title: 'Grafik Penjualan & Laba / Rugi Kotor',
          subtitle: '7 transaksi terakhir Apotek (OTC & Resep — merah jika rugi)',
        },
        list: {
          title: 'Peringatan ED & Stok Kritis',
          subtitle: 'Prioritas pengecekan rak obat hari ini',
          actionLabel: 'Kelola Obat →',
          actionTab: 'obat',
          emptyText: 'Semua stok obat aman & belum ada batch mendekati kedaluwarsa.',
          bodyHtml: alertRowsHtml,
        },
      });

      refreshIcons();

      const canvas = document.getElementById('apotek-sales-chart');
      if (canvas && typeof window.Chart === 'function') {
        const recent = sales.slice(0, 7).reverse();
        ChartRegistry.register(
          'apotek-sales-chart',
          new window.Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
              labels: recent.length > 0 ? recent.map((s) => s.receipt_no) : ['Belum ada transaksi'],
              datasets: [
                {
                  label: 'Omzet',
                  data: recent.length > 0 ? recent.map((s) => Number(s.total || 0)) : [0],
                  backgroundColor: '#059669',
                  borderRadius: 6,
                },
                {
                  label: 'Laba / Rugi Kotor',
                  data: recent.length > 0 ? recent.map((s) => Number(s.profit || 0)) : [0],
                  backgroundColor: recent.length > 0 ? recent.map((s) => (Number(s.profit || 0) < 0 ? '#f43f5e' : '#34d399')) : ['#34d399'],
                  borderRadius: 6,
                },
              ],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: 'bottom' } },
              scales: {
                y: {
                  beginAtZero: true,
                  ticks: { callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID') },
                },
              },
            },
          })
        );
      }
    },

    renderKasirView(container, tenant, { readOnly, onRefresh }) {
      if (CART_TENANT_ID !== tenant.id) {
        resetApotekDraft(tenant.id);
      }
      const medicines = tenant.data.medicines || [];
      let searchQ = '';
      let catFilter = 'all';

      const draw = () => {
        const filtered = medicines.filter((m) => {
          if (catFilter !== 'all' && m.category !== catFilter) return false;
          if (searchQ) {
            const hay = `${m.name} ${m.code} ${m.category} ${m.batch_no || ''}`.toLowerCase();
            if (!hay.includes(searchQ)) return false;
          }
          return true;
        });

        const matchedMember = global.EnterpriseSuite && FORM_STATE.patient_wa
          ? global.EnterpriseSuite.findMemberByPhone(tenant, FORM_STATE.patient_wa)
          : null;
        const loyaltyCfg = global.EnterpriseSuite
          ? global.EnterpriseSuite.getLoyaltyConfig(tenant)
          : { earnPerRp: 10000, pointValueRp: 500 };

        const calcTotals = () => {
          let subtotal = 0;
          let totalCost = 0;
          CART.forEach((it) => {
            const pr = global.EnterpriseSuite
              ? global.EnterpriseSuite.getEffectiveUnitPrice(it, it.qty)
              : { unitPrice: Number(it.price || 0), isWholesale: false };
            subtotal += it.qty * pr.unitPrice;
            totalCost += it.qty * Number(it.cost || 0);
          });
          const embalase = FORM_STATE.mode === 'resep' ? Math.max(0, Number(FORM_STATE.embalase || 0)) : 0;
          const manualDisc = Math.max(0, Math.min(subtotal + embalase, Number(FORM_STATE.discount || 0)));
          const afterManual = Math.max(0, subtotal + embalase - manualDisc);
          const availPts = matchedMember ? Number(matchedMember.points || 0) : 0;
          const maxPts = Math.min(availPts, Math.floor(afterManual / loyaltyCfg.pointValueRp));
          const redeemedPts = FORM_STATE.redeem_points && maxPts > 0 ? maxPts : 0;
          const pointsDisc = redeemedPts * loyaltyCfg.pointValueRp;
          const discount = manualDisc + pointsDisc;
          const grandTotal = Math.max(0, subtotal + embalase - discount);
          const estProfit = grandTotal - totalCost;
          const cashVal = Number(FORM_STATE.cash_received || 0);
          const cashDiff = cashVal - grandTotal;
          return { subtotal, totalCost, embalase, manualDisc, redeemedPts, pointsDisc, discount, grandTotal, estProfit, cashVal, cashDiff };
        };
        const { subtotal, totalCost, embalase, redeemedPts, pointsDisc, discount, grandTotal, estProfit, cashVal, cashDiff } = calcTotals();

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-bold text-xl text-slate-900">Kasir Apotek (OTC &amp; Tebus Resep)</h1>
                <p class="text-sm text-slate-500">Pilih obat, catat aturan pakai, potong stok otomatis, dan terima QRIS Dinamis 0% potongan.</p>
              </div>
              <div class="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs">
                <button type="button" data-apt-mode="otc" class="px-3.5 py-1.5 rounded-md font-bold transition-colors whitespace-nowrap ${
                  FORM_STATE.mode === 'otc' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">Penjualan Bebas (OTC)</button>
                <button type="button" data-apt-mode="resep" class="px-3.5 py-1.5 rounded-md font-bold transition-colors whitespace-nowrap ${
                  FORM_STATE.mode === 'resep' ? 'bg-teal-700 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">Tebus Resep Dokter</button>
              </div>
            </div>

            <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <!-- Katalog Obat -->
              <div class="xl:col-span-7 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div class="flex flex-wrap items-center gap-2.5">
                  <div class="relative flex-1 min-w-[200px]">
                    <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                    <input type="text" id="apt-pos-search" value="${escapeHtml(searchQ)}" placeholder="Cari nama obat, kode, atau nomor batch..." class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />
                  </div>
                  <select id="apt-pos-cat" class="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                    <option value="all" ${catFilter === 'all' ? 'selected' : ''}>Semua Golongan</option>
                    ${APOTEK_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${catFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                  </select>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-1">
                  ${
                    filtered.length === 0
                      ? `<div class="sm:col-span-2 py-10 text-center text-sm text-slate-500">Obat tidak ditemukan.</div>`
                      : filtered
                          .map((m) => {
                            const exp = getExpiryStatus(m.exp_date);
                            const outOfStock = Number(m.stock || 0) <= 0 || exp.code === 'expired';
                            return `
                              <button type="button" data-apt-add="${m.id}" ${outOfStock || readOnly ? 'disabled' : ''} class="text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                                outOfStock
                                  ? 'border-rose-200 bg-rose-50/40 opacity-65 cursor-not-allowed'
                                  : 'border-slate-200 bg-white hover:border-teal-500 hover:bg-teal-50/20'
                              }">
                                <div>
                                  <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                    <span class="font-mono">${escapeHtml(m.code)}</span>
                                    <span class="${exp.cls}">${escapeHtml(exp.label)}</span>
                                  </div>
                                  <div class="font-display font-bold text-sm text-slate-900 mt-1">${escapeHtml(m.name)}</div>
                                  <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(m.category)} · ${escapeHtml(m.unit)}</div>
                                </div>
                                <div class="flex items-center justify-between pt-2 border-t border-slate-100">
                                  <span class="font-mono font-bold text-sm text-teal-700 tabular-nums">${formatRp(m.price)}</span>
                                  <span class="text-xs font-mono ${Number(m.stock) <= 10 ? 'text-amber-700 font-bold' : 'text-slate-500'}">Stok: ${m.stock}</span>
                                </div>
                              </button>
                            `;
                          })
                          .join('')
                  }
                </div>
              </div>

              <!-- Keranjang & Pembayaran -->
              <div class="xl:col-span-5 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 class="font-display font-bold text-base text-slate-900">Keranjang ${FORM_STATE.mode === 'resep' ? 'Tebus Resep' : 'Obat'}</h2>
                  ${CART.length > 0 ? `<button type="button" id="apt-clear-cart" class="text-xs font-semibold text-rose-600 hover:underline">Kosongkan</button>` : ''}
                </div>

                <!-- Identitas Pasien & Resep -->
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label class="block font-semibold text-slate-600 mb-1">Nama Pasien / Pembeli</label>
                    <input type="text" id="apt-patient-name" value="${escapeHtml(FORM_STATE.patient_name)}" placeholder="Opsional / Pembeli Umum" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500" />
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-600 mb-1">No. WA (Kirim Struk)</label>
                    <input type="tel" id="apt-patient-wa" value="${escapeHtml(FORM_STATE.patient_wa)}" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-teal-500" />
                  </div>
                  ${
                    FORM_STATE.mode === 'resep'
                      ? `
                    <div>
                      <label class="block font-semibold text-slate-600 mb-1">Nama Dokter Penulis Resep</label>
                      <input type="text" id="apt-doctor-name" value="${escapeHtml(FORM_STATE.doctor_name)}" placeholder="dr. Hendra Wijaya" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500" />
                    </div>
                    <div>
                      <label class="block font-semibold text-slate-600 mb-1">No. Resep &amp; Jasa Racik (Rp)</label>
                      <div class="grid grid-cols-2 gap-1.5">
                        <input type="text" id="apt-recipe-no" value="${escapeHtml(FORM_STATE.recipe_no)}" placeholder="R/001" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
                        <input type="number" id="apt-embalase" min="0" step="500" value="${Number(FORM_STATE.embalase || 0)}" placeholder="Racik" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
                      </div>
                    </div>`
                      : ''
                  }
                </div>

                <!-- Item Keranjang -->
                <div class="divide-y divide-slate-100 max-h-60 overflow-y-auto border-y border-slate-100">
                  ${
                    CART.length === 0
                      ? `<div class="py-8 text-center text-xs text-slate-400">Klik obat di sebelah kiri untuk menambahkan ke keranjang.</div>`
                      : CART.map(
                          (it, idx) => `
                        <div class="py-2.5 space-y-1.5">
                          <div class="flex items-center justify-between gap-2">
                            <div class="min-w-0">
                              <div class="font-semibold text-xs text-slate-900 truncate">${escapeHtml(it.name)}</div>
                              <div class="text-[11px] font-mono text-slate-500">${formatRp(it.price)} / ${escapeHtml(it.unit)}</div>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                              <button type="button" data-apt-dec="${idx}" class="w-6 h-6 rounded border border-slate-200 text-xs font-bold hover:bg-slate-100">−</button>
                              <span class="w-6 text-center font-mono text-xs font-bold">${it.qty}</span>
                              <button type="button" data-apt-inc="${idx}" class="w-6 h-6 rounded border border-slate-200 text-xs font-bold hover:bg-slate-100">+</button>
                              <span class="font-mono text-xs font-bold text-slate-900 w-20 text-right tabular-nums">${formatRp(it.qty * it.price)}</span>
                            </div>
                          </div>
                          <input type="text" data-apt-dosage="${idx}" value="${escapeHtml(it.dosage || '')}" placeholder="Aturan pakai (cth: 3x1 tablet sesudah makan)" class="w-full px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-500" />
                        </div>`
                        ).join('')
                  }
                </div>

                <!-- Ringkasan & Metode Bayar -->
                <div class="space-y-2.5 text-xs">
                  ${
                    matchedMember && Number(matchedMember.points || 0) > 0
                      ? `<label class="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-2 cursor-pointer">
                          <span class="flex items-center gap-1.5 font-semibold text-emerald-800">
                            <input type="checkbox" id="apt-redeem-pts" ${FORM_STATE.redeem_points ? 'checked' : ''} class="rounded border-emerald-400" />
                            Tukar Poin Member (${matchedMember.points} pt)
                          </span>
                          <span class="font-mono font-bold text-emerald-700">${FORM_STATE.redeem_points ? '-' + formatRp(pointsDisc) : formatRp(matchedMember.points * loyaltyCfg.pointValueRp)}</span>
                        </label>`
                      : ''
                  }
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-slate-600">Diskon (Rp)</span>
                    <input type="number" id="apt-discount" min="0" step="500" value="${Number(FORM_STATE.discount || 0)}" class="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 text-right font-mono text-xs" />
                  </div>
                  <div class="flex items-center justify-between font-bold text-base text-slate-900 pt-2 border-t border-slate-200">
                    <span>Total Bayar</span>
                    <span id="apt-total-display" class="font-mono text-teal-700 tabular-nums">${formatRp(grandTotal)}</span>
                  </div>
                  <div id="apt-profit-row" class="${CART.length === 0 ? 'hidden ' : ''}flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${estProfit < 0 ? 'bg-rose-50 border border-rose-200 text-rose-700 font-bold' : 'bg-emerald-50/70 border border-emerald-200 text-emerald-700 font-semibold'}">
                    <span id="apt-profit-label">${estProfit < 0 ? 'Peringatan: Transaksi Rugi (Minus)' : 'Estimasi Laba Transaksi'}</span>
                    <span id="apt-profit-display" class="font-mono tabular-nums">${formatSignedRp(estProfit)}</span>
                  </div>

                  <div class="grid grid-cols-4 gap-1.5 pt-1">
                    ${['Tunai', 'QRIS', 'Transfer', 'Kasbon']
                      .map(
                        (m) => `
                      <button type="button" data-apt-method="${m}" class="py-2 px-1.5 rounded-lg text-xs font-bold border transition-colors ${
                        FORM_STATE.payment_method === m
                          ? m === 'Kasbon'
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }">${m}</button>`
                      )
                      .join('')}
                  </div>

                  ${
                    FORM_STATE.payment_method === 'Tunai'
                      ? `
                    <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                      <label class="text-slate-600 font-semibold">Uang Diterima</label>
                      <input type="number" id="apt-cash-received" min="0" step="1000" value="${Number(FORM_STATE.cash_received || 0) || ''}" placeholder="${grandTotal}" class="w-36 px-2.5 py-1.5 rounded border border-slate-200 bg-white text-right font-mono font-bold text-xs" />
                    </div>
                    <div id="apt-change-row" class="flex justify-between text-xs font-semibold px-1 ${cashVal > 0 && cashDiff < 0 ? 'text-rose-600' : 'text-emerald-700'}">
                      <span id="apt-change-label">${cashVal > 0 && cashDiff < 0 ? 'Kurang Bayar' : 'Kembalian'}</span>
                      <span id="apt-change-display" class="font-mono tabular-nums">${cashVal > 0 && cashDiff < 0 ? formatRp(cashDiff) : formatRp(Math.max(0, cashDiff))}</span>
                    </div>`
                      : FORM_STATE.payment_method === 'Kasbon'
                      ? `
                    <div class="bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <label class="font-semibold text-amber-900">Jatuh Tempo Kasbon</label>
                        <input type="date" id="apt-due-date" value="${escapeHtml(FORM_STATE.due_date || offsetDateISO(14))}" class="px-2 py-1 rounded border border-amber-300 bg-white font-mono text-xs" />
                      </div>
                      <p class="text-[11px] text-amber-800">Isi Nama Pasien &amp; No. WA di atas. Masuk otomatis ke Buku Kasbon.</p>
                    </div>`
                      : ''
                  }

                  <button type="button" id="apt-checkout-btn" ${CART.length === 0 || readOnly ? 'disabled' : ''} class="w-full py-3 rounded-xl bg-teal-700 text-white font-display font-bold text-sm hover:bg-teal-800 disabled:opacity-45 transition-colors flex items-center justify-center gap-2">
                    <i data-lucide="${FORM_STATE.payment_method === 'QRIS' ? 'qr-code' : FORM_STATE.payment_method === 'Kasbon' ? 'hand-coins' : 'check-circle-2'}" class="w-4 h-4"></i>
                    ${FORM_STATE.payment_method === 'QRIS' ? 'Tampilkan QRIS Dinamis &amp; Bayar' : FORM_STATE.payment_method === 'Kasbon' ? 'Simpan Kasbon &amp; Cetak Nota' : 'Selesaikan &amp; Cetak Struk'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        `;

        refreshIcons();

        container.querySelectorAll('[data-apt-mode]').forEach((btn) => {
          btn.addEventListener('click', () => {
            FORM_STATE.mode = btn.getAttribute('data-apt-mode');
            draw();
          });
        });

        const searchEl = document.getElementById('apt-pos-search');
        if (searchEl) {
          searchEl.addEventListener('input', (e) => {
            searchQ = e.target.value.trim().toLowerCase();
            draw();
            const again = document.getElementById('apt-pos-search');
            if (again) {
              again.focus();
              again.setSelectionRange(again.value.length, again.value.length);
            }
          });
        }
        const catEl = document.getElementById('apt-pos-cat');
        if (catEl) {
          catEl.addEventListener('change', (e) => {
            catFilter = e.target.value;
            draw();
          });
        }

        container.querySelectorAll('[data-apt-add]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const med = medicines.find((m) => m.id === btn.getAttribute('data-apt-add'));
            if (!med) return;
            const existing = CART.find((c) => c.medicine_id === med.id);
            if (existing) {
              if (existing.qty + 1 > med.stock) {
                UI.toast(`Stok ${med.name} tersisa ${med.stock} ${med.unit}.`, 'warning');
                return;
              }
              existing.qty += 1;
            } else {
              CART.push({
                medicine_id: med.id,
                code: med.code,
                name: med.name,
                unit: med.unit,
                cost: Number(med.cost || 0),
                price: Number(med.price || 0),
                wholesale_min_qty: Number(med.wholesale_min_qty || 0),
                wholesale_price: Number(med.wholesale_price || 0),
                qty: 1,
                dosage: med.default_dosage || '',
              });
            }
            FORM_STATE.cash_received = CART.reduce((s, it) => s + it.qty * it.price, 0) + (FORM_STATE.mode === 'resep' ? Number(FORM_STATE.embalase || 0) : 0) - Number(FORM_STATE.discount || 0);
            draw();
          });
        });

        container.querySelectorAll('[data-apt-inc]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-apt-inc'));
            const item = CART[idx];
            const med = medicines.find((m) => m.id === item.medicine_id);
            if (med && item.qty + 1 > med.stock) {
              UI.toast(`Stok maksimal ${med.stock} ${med.unit}.`, 'warning');
              return;
            }
            item.qty += 1;
            draw();
          });
        });

        container.querySelectorAll('[data-apt-dec]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-apt-dec'));
            CART[idx].qty -= 1;
            if (CART[idx].qty <= 0) CART.splice(idx, 1);
            draw();
          });
        });

        container.querySelectorAll('[data-apt-dosage]').forEach((inp) => {
          inp.addEventListener('input', (e) => {
            const idx = Number(inp.getAttribute('data-apt-dosage'));
            if (CART[idx]) CART[idx].dosage = e.target.value;
          });
        });

        const updateLiveSummary = () => {
          const live = calcTotals();
          const totEl = document.getElementById('apt-total-display');
          if (totEl) totEl.textContent = formatRp(live.grandTotal);
          const prRow = document.getElementById('apt-profit-row');
          const prLbl = document.getElementById('apt-profit-label');
          const prVal = document.getElementById('apt-profit-display');
          if (prRow && prLbl && prVal) {
            prRow.className = `${CART.length === 0 ? 'hidden ' : ''}flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${
              live.estProfit < 0
                ? 'bg-rose-50 border border-rose-200 text-rose-700 font-bold'
                : 'bg-emerald-50/70 border border-emerald-200 text-emerald-700 font-semibold'
            }`;
            prLbl.textContent = live.estProfit < 0 ? 'Peringatan: Transaksi Rugi (Minus)' : 'Estimasi Laba Transaksi';
            prVal.textContent = formatSignedRp(live.estProfit);
          }
          const chRow = document.getElementById('apt-change-row');
          const chLbl = document.getElementById('apt-change-label');
          const chVal = document.getElementById('apt-change-display');
          if (chRow && chLbl && chVal) {
            const isShort = live.cashVal > 0 && live.cashDiff < 0;
            chRow.className = `flex justify-between text-xs font-semibold px-1 ${isShort ? 'text-rose-600' : 'text-emerald-700'}`;
            chLbl.textContent = isShort ? 'Kurang Bayar' : 'Kembalian';
            chVal.textContent = isShort ? formatRp(live.cashDiff) : formatRp(Math.max(0, live.cashDiff));
          }
        };

        const bindField = (id, key, numeric) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.addEventListener('input', (e) => {
            FORM_STATE[key] = numeric ? safeNonNegInt(e.target.value, 1000000000) : e.target.value;
            if (numeric) updateLiveSummary();
          });
        };
        bindField('apt-patient-name', 'patient_name', false);
        bindField('apt-patient-wa', 'patient_wa', false);
        bindField('apt-doctor-name', 'doctor_name', false);
        bindField('apt-recipe-no', 'recipe_no', false);
        bindField('apt-embalase', 'embalase', true);
        bindField('apt-discount', 'discount', true);
        bindField('apt-cash-received', 'cash_received', true);

        const waField = document.getElementById('apt-patient-wa');
        if (waField) {
          waField.addEventListener('change', () => {
            draw();
          });
        }
        const redeemBox = document.getElementById('apt-redeem-pts');
        if (redeemBox) {
          redeemBox.addEventListener('change', () => {
            FORM_STATE.redeem_points = redeemBox.checked;
            draw();
          });
        }
        const dueBox = document.getElementById('apt-due-date');
        if (dueBox) {
          dueBox.addEventListener('change', () => {
            FORM_STATE.due_date = dueBox.value;
          });
        }

        container.querySelectorAll('[data-apt-method]').forEach((btn) => {
          btn.addEventListener('click', () => {
            FORM_STATE.payment_method = btn.getAttribute('data-apt-method');
            draw();
          });
        });

        const clearBtn = document.getElementById('apt-clear-cart');
        if (clearBtn) {
          clearBtn.addEventListener('click', () => {
            CART.length = 0;
            FORM_STATE.discount = 0;
            FORM_STATE.cash_received = 0;
            FORM_STATE.redeem_points = false;
            draw();
          });
        }

        const checkoutBtn = document.getElementById('apt-checkout-btn');
        if (checkoutBtn) {
          checkoutBtn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin melakukan transaksi.', 'error');
              return;
            }
            if (CART.length === 0) return;
            const live = calcTotals();
            if (FORM_STATE.payment_method === 'Kasbon' && !String(FORM_STATE.patient_name || '').trim()) {
              UI.toast('Isi Nama Pasien / Pembeli untuk mencatat transaksi Kasbon.', 'error');
              return;
            }
            if (FORM_STATE.payment_method === 'Tunai') {
              const cashEl = document.getElementById('apt-cash-received');
              const enteredCash = cashEl ? safeNonNegInt(cashEl.value, 1000000000) : Number(FORM_STATE.cash_received || 0);
              if (enteredCash > 0 && enteredCash < live.grandTotal) {
                UI.toast(`Uang diterima (${formatRp(enteredCash)}) kurang ${formatRp(live.grandTotal - enteredCash)} dari total bayar.`, 'error');
                return;
              }
              FORM_STATE.cash_received = enteredCash || live.grandTotal;
            }
            const finalize = () => {
              const fresh = calcTotals();
              const receiptNo = 'APT-' + String((tenant.data.sales || []).length + 1).padStart(4, '0');
              const tx = {
                id: 'apt-tx-' + Date.now(),
                receipt_no: receiptNo,
                date: todayISO(),
                tx_mode: FORM_STATE.mode,
                patient_name: String(FORM_STATE.patient_name || '').trim(),
                patient_wa: String(FORM_STATE.patient_wa || '').trim(),
                doctor_name: String(FORM_STATE.doctor_name || '').trim(),
                recipe_no: String(FORM_STATE.recipe_no || '').trim(),
                items: CART.map((it) => {
                  const pr = global.EnterpriseSuite ? global.EnterpriseSuite.getEffectiveUnitPrice(it, it.qty) : { unitPrice: it.price };
                  return { ...it, price: pr.unitPrice };
                }),
                subtotal: fresh.subtotal,
                cost_total: fresh.totalCost,
                embalase: fresh.embalase,
                discount: fresh.discount,
                points_discount: fresh.pointsDisc,
                redeemed_points: fresh.redeemedPts,
                total: fresh.grandTotal,
                profit: fresh.grandTotal - fresh.totalCost,
                method: FORM_STATE.payment_method,
                cash_received:
                  FORM_STATE.payment_method === 'Tunai'
                    ? Math.max(fresh.grandTotal, Number(FORM_STATE.cash_received || fresh.grandTotal))
                    : FORM_STATE.payment_method === 'Kasbon'
                    ? 0
                    : fresh.grandTotal,
              };

              API.updateTenant(tenant.id, (t) => {
                t.data.sales = t.data.sales || [];
                t.data.sales.unshift(tx);
                (tx.items || []).forEach((it) => {
                  const med = (t.data.medicines || []).find((m) => m.id === it.medicine_id);
                  if (med) med.stock = Math.max(0, Number(med.stock || 0) - Number(it.qty || 0));
                });
              });

              if (tx.method === 'Kasbon' && global.EnterpriseSuite) {
                global.EnterpriseSuite.addDebtEntry(tenant.id, {
                  kind: 'piutang',
                  party_name: tx.patient_name || 'Pasien Kasbon',
                  party_wa: tx.patient_wa,
                  amount: tx.total,
                  due_date: FORM_STATE.due_date || offsetDateISO(14),
                  ref: tx.receipt_no,
                  notes: tx.tx_mode === 'resep' ? 'Tebus Resep Tempo' : 'Pembelian Obat Tempo',
                });
              } else {
                API.addCashflow(tenant.id, {
                  date: tx.date,
                  type: 'in',
                  category: tx.tx_mode === 'resep' ? 'Tebus Resep Apotek' : 'Penjualan Obat Apotek',
                  description: `Nota ${tx.receipt_no}${tx.patient_name ? ' - ' + tx.patient_name : ''} (${tx.method})${tx.profit < 0 ? ' [Rugi ' + formatRp(tx.profit) + ']' : ''}`,
                  amount: tx.total,
                  ref: tx.receipt_no,
                });
              }

              if (tx.patient_wa && global.EnterpriseSuite) {
                global.EnterpriseSuite.recordMemberTransaction(tenant.id, {
                  phone: tx.patient_wa,
                  name: tx.patient_name || 'Pasien Apotek',
                  spentAmount: tx.total,
                  redeemedPoints: fresh.redeemedPts,
                });
              }

              if (tx.profit < 0 && global.EnterpriseSuite) {
                global.EnterpriseSuite.logAudit(tenant.id, {
                  category: 'Penjualan Rugi',
                  action: `Transaksi Apotek Rugi ${tx.receipt_no}`,
                  detail: `Omzet ${formatRp(tx.total)} vs Modal ${formatRp(tx.cost_total)} · Rugi ${formatRp(tx.profit)}`,
                  severity: 'high',
                });
              }

              const latestTenant = API.getTenant(tenant.id);
              resetApotekDraft(tenant.id);
              UI.toast(
                tx.method === 'Kasbon'
                  ? `Kasbon ${tx.receipt_no} tercatat di Buku Kasbon & stok obat dipotong.`
                  : tx.profit < 0
                  ? `Transaksi ${tx.receipt_no} tersimpan dengan catatan RUGI ${formatRp(tx.profit)}.`
                  : `Transaksi ${tx.receipt_no} berhasil disimpan!`,
                tx.profit < 0 ? 'warning' : 'success'
              );
              if (onRefresh) onRefresh();

              const htmlMap = buildApotekReceiptHtml(latestTenant, tx);
              UI.openPrintModal({
                title: `Struk Apotek ${tx.receipt_no}`,
                formats: ['58mm', 'A5'],
                defaultFormat: '58mm',
                htmlByFormat: htmlMap,
              });
            };

            if (FORM_STATE.payment_method === 'QRIS') {
              UI.openQrisModal({
                tenant,
                amount: live.grandTotal,
                title: 'Pembayaran QRIS Dinamis Apotek',
                subtitle: `${CART.length} item obat · 0% potongan langsung ke rekening apotek`,
                onConfirmPaid: () => {
                  UI.closeModal();
                  finalize();
                },
              });
            } else {
              finalize();
            }
          });
        }
      };

      draw();
    },

    renderObatView(container, tenant, { readOnly, onRefresh }) {
      const medicines = tenant.data.medicines || [];
      let filterMode = 'all';

      const draw = () => {
        const list = medicines.filter((m) => {
          if (filterMode === 'low') return Number(m.stock || 0) <= 10;
          if (filterMode === 'exp') {
            const st = getExpiryStatus(m.exp_date);
            return st.code === 'expired' || st.code === 'soon';
          }
          return true;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-bold text-xl text-slate-900">Stok Obat, Batch &amp; Kedaluwarsa (ED)</h1>
                <p class="text-sm text-slate-500">Kelola katalog obat, harga modal &amp; jual, nomor batch, serta pantau tanggal kedaluwarsa.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <div class="inline-flex p-1 bg-slate-100 rounded-lg text-xs">
                  ${[
                    { id: 'all', label: `Semua (${medicines.length})` },
                    { id: 'low', label: 'Stok Menipis' },
                    { id: 'exp', label: 'Hampir / Lewat ED' },
                  ]
                    .map(
                      (f) => `
                    <button type="button" data-apt-inv-filter="${f.id}" class="px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                      filterMode === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }">${f.label}</button>`
                    )
                    .join('')}
                </div>
                ${
                  !readOnly
                    ? `<button type="button" id="apt-add-med-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap">
                        <i data-lucide="plus" class="w-4 h-4"></i>
                        Tambah Obat
                      </button>`
                    : ''
                }
              </div>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-left text-sm">
                  <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                    <tr>
                      <th class="py-3.5 px-4">Obat &amp; Kode</th>
                      <th class="py-3.5 px-4">Golongan</th>
                      <th class="py-3.5 px-4">Batch &amp; ED</th>
                      <th class="py-3.5 px-4 text-right">Modal</th>
                      <th class="py-3.5 px-4 text-right">Harga Jual</th>
                      <th class="py-3.5 px-4 text-right">Stok</th>
                      ${!readOnly ? '<th class="py-3.5 px-4 text-right">Aksi</th>' : ''}
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${
                      list.length === 0
                        ? `<tr><td colspan="7" class="py-10 text-center text-slate-500 text-sm">Tidak ada data obat pada filter ini.</td></tr>`
                        : list
                            .map((m) => {
                              const exp = getExpiryStatus(m.exp_date);
                              return `
                                <tr class="hover:bg-slate-50/70">
                                  <td class="py-3 px-4">
                                    <div class="font-semibold text-slate-900">${escapeHtml(m.name)}</div>
                                    <div class="text-xs font-mono text-slate-500">${escapeHtml(m.code)} · ${escapeHtml(m.default_dosage || 'Aturan pakai fleksibel')}</div>
                                  </td>
                                  <td class="py-3 px-4 text-xs text-slate-600">${escapeHtml(m.category)}</td>
                                  <td class="py-3 px-4 text-xs">
                                    <div class="font-mono text-slate-700">${escapeHtml(m.batch_no || '-')}</div>
                                    <div class="${exp.cls}">${escapeHtml(exp.label)}</div>
                                  </td>
                                  <td class="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">${formatRp(m.cost)}</td>
                                  <td class="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">${formatRp(m.price)}</td>
                                  <td class="py-3 px-4 text-right font-mono font-bold tabular-nums ${Number(m.stock) <= 10 ? 'text-amber-700' : 'text-slate-900'}">${m.stock} ${escapeHtml(m.unit)}</td>
                                  ${
                                    !readOnly
                                      ? `<td class="py-3 px-4 text-right whitespace-nowrap">
                                          <button type="button" data-apt-restock="${m.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50 text-teal-800 text-xs font-semibold hover:bg-teal-100 mr-1">+ Stok</button>
                                          <button type="button" data-apt-del-med="${m.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100">Hapus</button>
                                        </td>`
                                      : ''
                                  }
                                </tr>
                              `;
                            })
                            .join('')
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;

        refreshIcons();

        container.querySelectorAll('[data-apt-inv-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            filterMode = btn.getAttribute('data-apt-inv-filter');
            draw();
          });
        });

        const addBtn = document.getElementById('apt-add-med-btn');
        if (addBtn) {
          addBtn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin menambah obat.', 'error');
              return;
            }
            UI.openModal(`
              <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
                <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 class="font-display font-bold text-base text-slate-900">Tambah Obat / Alkes Baru</h3>
                  <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>
                <form id="apt-med-form" class="p-6 space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div class="sm:col-span-2">
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Obat / Produk</label>
                      <input type="text" name="name" required placeholder="Contoh: Paracetamol 500mg Kaplet" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Kode SKU</label>
                      <input type="text" name="code" required placeholder="OBT-009" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Golongan</label>
                      <select name="category" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                        ${APOTEK_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
                      </select>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Satuan Jual</label>
                      <input type="text" name="unit" value="strip" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Stok Awal</label>
                      <input type="number" name="stock" min="0" value="20" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Modal (Rp)</label>
                      <input type="number" name="cost" min="0" required placeholder="6000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Jual (Rp)</label>
                      <input type="number" name="price" min="0" required placeholder="9000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">No. Batch</label>
                      <input type="text" name="batch_no" placeholder="BCH-2601" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Tanggal Kedaluwarsa (ED)</label>
                      <input type="date" name="exp_date" required value="${offsetDateISO(365)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Min. Qty Grosir (Opsional)</label>
                      <input type="number" name="wholesale_min_qty" min="0" value="0" placeholder="cth: 10" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Grosir (Rp)</label>
                      <input type="number" name="wholesale_price" min="0" value="0" placeholder="cth: 7500" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                    <div class="sm:col-span-2">
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Aturan Pakai Default (Opsional)</label>
                      <input type="text" name="default_dosage" placeholder="3x1 kaplet sesudah makan" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                    </div>
                  </div>
                  <div class="flex justify-end gap-2 pt-2">
                    <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                    <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Obat</button>
                  </div>
                </form>
              </div>
            `);

            document.getElementById('apt-med-form').addEventListener('submit', (e) => {
              e.preventDefault();
              if (readOnly) {
                UI.toast('Mode hanya-baca: Anda tidak memiliki izin menambah obat.', 'error');
                return;
              }
              const fd = new FormData(e.target);
              API.updateTenant(tenant.id, (t) => {
                t.data.medicines = t.data.medicines || [];
                t.data.medicines.unshift({
                  id: 'med-' + Date.now(),
                  code: String(fd.get('code') || '').trim().toUpperCase(),
                  name: String(fd.get('name') || '').trim(),
                  category: String(fd.get('category') || APOTEK_CATEGORIES[0]),
                  unit: String(fd.get('unit') || 'strip').trim(),
                  cost: safeNonNegInt(fd.get('cost'), 1000000000),
                  price: safeNonNegInt(fd.get('price'), 1000000000),
                  wholesale_min_qty: safeNonNegInt(fd.get('wholesale_min_qty'), 100000),
                  wholesale_price: safeNonNegInt(fd.get('wholesale_price'), 1000000000),
                  stock: safeNonNegInt(fd.get('stock'), 10000000),
                  batch_no: String(fd.get('batch_no') || '').trim(),
                  exp_date: String(fd.get('exp_date') || ''),
                  default_dosage: String(fd.get('default_dosage') || '').trim(),
                });
              });
              UI.closeModal();
              UI.toast('Obat baru ditambahkan ke stok apotek.', 'success');
              if (onRefresh) onRefresh();
            });
          });
        }

        container.querySelectorAll('[data-apt-restock]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin mengubah stok.', 'error');
              return;
            }
            const med = medicines.find((m) => m.id === btn.getAttribute('data-apt-restock'));
            if (!med) return;
            UI.openModal(`
              <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
                <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 class="font-display font-bold text-base text-slate-900">Restok &amp; Update Batch</h3>
                  <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>
                <form id="apt-restock-form" class="p-6 space-y-4">
                  <div class="text-sm font-bold text-slate-900">${escapeHtml(med.name)}</div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Tambah Jumlah Stok (${escapeHtml(med.unit)})</label>
                    <input type="number" name="qty" min="1" value="20" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. Batch Baru</label>
                    <input type="text" name="batch_no" value="${escapeHtml(med.batch_no || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Tanggal Kedaluwarsa (ED)</label>
                    <input type="date" name="exp_date" value="${escapeHtml(med.exp_date || offsetDateISO(365))}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div class="flex justify-end gap-2">
                    <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                    <button type="submit" class="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800">Simpan Stok</button>
                  </div>
                </form>
              </div>
            `);

            document.getElementById('apt-restock-form').addEventListener('submit', (e) => {
              e.preventDefault();
              if (readOnly) return;
              const fd = new FormData(e.target);
              const addQty = Math.max(1, safeNonNegInt(fd.get('qty'), 1000000));
              API.updateTenant(tenant.id, (t) => {
                const target = (t.data.medicines || []).find((x) => x.id === med.id);
                if (target) {
                  target.stock = Number(target.stock || 0) + addQty;
                  target.batch_no = String(fd.get('batch_no') || target.batch_no).trim();
                  target.exp_date = String(fd.get('exp_date') || target.exp_date);
                }
              });
              UI.closeModal();
              UI.toast(`Stok ${med.name} bertambah +${addQty} ${med.unit}.`, 'success');
              if (onRefresh) onRefresh();
            });
          });
        });

        container.querySelectorAll('[data-apt-del-med]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin menghapus obat.', 'error');
              return;
            }
            const id = btn.getAttribute('data-apt-del-med');
            API.updateTenant(tenant.id, (t) => {
              t.data.medicines = (t.data.medicines || []).filter((m) => m.id !== id);
            });
            UI.toast('Obat dihapus dari katalog.', 'warning');
            if (onRefresh) onRefresh();
          });
        });
      };

      draw();
    },

    renderRiwayatView(container, tenant, { readOnly = false, onRefresh } = {}) {
      const sales = tenant.data.sales || [];
      let modeFilter = 'all';

      const draw = () => {
        const list = modeFilter === 'all' ? sales : sales.filter((s) => s.tx_mode === modeFilter);
        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-bold text-xl text-slate-900">Riwayat Penjualan &amp; Tebus Resep</h1>
                <p class="text-sm text-slate-500">Cetak ulang struk thermal 58mm, salinan resep A5, kirim aturan pakai WA, atau proses Retur/Void (stok kembali otomatis).</p>
              </div>
              <div class="inline-flex p-1 bg-slate-100 rounded-lg text-xs">
                ${[
                  { id: 'all', label: `Semua (${sales.length})` },
                  { id: 'otc', label: 'Bebas (OTC)' },
                  { id: 'resep', label: 'Resep Dokter' },
                ]
                  .map(
                    (f) => `
                  <button type="button" data-apt-hist-filter="${f.id}" class="px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    modeFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${f.label}</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-left text-sm">
                  <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                    <tr>
                      <th class="py-3.5 px-4">No. Nota &amp; Tgl</th>
                      <th class="py-3.5 px-4">Pasien &amp; Jenis</th>
                      <th class="py-3.5 px-4">Item Obat</th>
                      <th class="py-3.5 px-4 text-right">Total</th>
                      <th class="py-3.5 px-4 text-right">Laba / Rugi</th>
                      <th class="py-3.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${
                      list.length === 0
                        ? `<tr><td colspan="6" class="py-10 text-center text-slate-500 text-sm">Belum ada riwayat transaksi penjualan.</td></tr>`
                        : list
                            .map((tx) => {
                              const prof = Number(tx.profit || 0);
                              const isLoss = !tx.voided && prof < 0;
                              const isVoid = Boolean(tx.voided);
                              return `
                            <tr class="${isVoid ? 'bg-slate-100/70 opacity-75' : isLoss ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/70'}">
                              <td class="py-3 px-4">
                                <div class="font-mono font-bold text-slate-900 ${isVoid ? 'line-through text-slate-500' : ''}">
                                  ${escapeHtml(tx.receipt_no)}
                                  ${isVoid ? '<span class="ml-1 text-[10px] font-sans font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 no-underline inline-block">VOID / RETUR</span>' : ''}
                                </div>
                                <div class="text-xs text-slate-500">${formatDateID(tx.date)} · ${escapeHtml(tx.method)}</div>
                                ${isVoid && tx.void_reason ? `<div class="text-[11px] text-rose-600 mt-0.5">Alasan: ${escapeHtml(tx.void_reason)}</div>` : ''}
                              </td>
                              <td class="py-3 px-4">
                                <div class="font-semibold text-slate-900">${escapeHtml(tx.patient_name || 'Pembeli Umum')}</div>
                                <div class="text-xs text-slate-500">${tx.tx_mode === 'resep' ? `Resep · ${escapeHtml(tx.doctor_name || '-')}` : 'Penjualan Bebas (OTC)'}</div>
                              </td>
                              <td class="py-3 px-4 text-xs text-slate-600">
                                ${(tx.items || []).map((i) => `${escapeHtml(i.name)} (${i.qty})`).join(', ')}
                              </td>
                              <td class="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${isVoid ? 'line-through text-slate-400' : 'text-slate-900'}">${formatRp(tx.total)}</td>
                              <td class="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${isVoid ? 'text-slate-400 line-through' : isLoss ? 'text-rose-600' : 'text-emerald-700'}">
                                ${isVoid ? 'Rp 0' : formatSignedRp(prof)}${isLoss ? '<span class="ml-1 text-[10px] font-sans font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">Rugi</span>' : ''}
                              </td>
                              <td class="py-3 px-4 text-right whitespace-nowrap space-x-1">
                                <button type="button" data-apt-print="${tx.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Struk
                                </button>
                                <button type="button" data-apt-wa="${tx.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                                </button>
                                ${
                                  !isVoid && !readOnly
                                    ? `<button type="button" data-apt-void="${tx.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100">
                                        <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Retur
                                      </button>`
                                    : ''
                                }
                              </td>
                            </tr>`;
                            })
                            .join('')
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;

        refreshIcons();

        container.querySelectorAll('[data-apt-hist-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            modeFilter = btn.getAttribute('data-apt-hist-filter');
            draw();
          });
        });

        container.querySelectorAll('[data-apt-print]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tx = sales.find((s) => s.id === btn.getAttribute('data-apt-print'));
            if (!tx) return;
            UI.openPrintModal({
              title: `Struk Apotek ${tx.receipt_no}`,
              formats: ['58mm', 'A5'],
              defaultFormat: '58mm',
              htmlByFormat: buildApotekReceiptHtml(tenant, tx),
            });
          });
        });

        container.querySelectorAll('[data-apt-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tx = sales.find((s) => s.id === btn.getAttribute('data-apt-wa'));
            if (!tx) return;
            UI.openWaModal({
              phone: tx.patient_wa || tenant.settings.admin_wa,
              recipientName: tx.patient_name || 'Pasien Apotek',
              title: `Kirim Struk & Aturan Pakai (${tx.receipt_no})`,
              message: buildApotekWaMessage(tenant, tx),
            });
          });
        });

        container.querySelectorAll('[data-apt-void]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin retur transaksi.', 'error');
              return;
            }
            const tx = sales.find((s) => s.id === btn.getAttribute('data-apt-void'));
            if (!tx || tx.voided) return;
            if (window.EnterpriseSuite && typeof window.EnterpriseSuite.openVoidModal === 'function') {
              window.EnterpriseSuite.openVoidModal(tenant.id, {
                sourceType: 'apotek',
                recordId: tx.id,
                refNo: tx.receipt_no,
                amount: tx.total,
                onDone: () => {
                  if (onRefresh) onRefresh();
                },
              });
            }
          });
        });
      };

      draw();
    },
  };

  global.AppApotek = AppApotek;
})(window);
