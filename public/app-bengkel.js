/* ==========================================================================
   mdigi.my.id — app-bengkel.js
   Modul Lengkap mdigi Bengkel (app_type: 'bengkel')
   Fitur: Dashboard Bengkel (Omzet Bulan Ini, Unit Masuk Hari Ini, Sedang
          Dikerjakan, Piutang Belum Lunas, Stok Sparepart Menipis, Chart.js),
          Kasir Work Order (WO) Servis (No. Polisi, Tipe Kendaraan, Odometer KM,
          Mekanik, Garansi Servis, Multi-Item Jasa + Sparepart Potong Stok
          Otomatis, Lunas/DP/Bayar Saat Ambil, QRIS Dinamis 0%, Auto masuk BKU),
          Papan Tracking Servis 5 Tahap (Antrean -> Pengecekan -> Dikerjakan ->
          Siap Diambil -> Selesai / Diambil) + Kabari WA Unit Selesai + Cetak
          Nota Servis & Garansi 58mm/A5, serta Katalog Jasa & Stok Sparepart.
   ========================================================================== */

(function (global) {
  'use strict';

  const BENGKEL_STATUSES = [
    'Antrean',
    'Pengecekan',
    'Dikerjakan',
    'Siap Diambil',
    'Selesai / Diambil',
  ];

  function safeNonNegInt(val, maxVal) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const rounded = Math.round(n);
    return typeof maxVal === 'number' ? Math.min(maxVal, rounded) : rounded;
  }

  let WO_TENANT_ID = '';
  const WO_ITEMS = [];
  const WO_FORM = {
    customer_name: '',
    customer_wa: '',
    plate_no: '',
    vehicle_model: '',
    odometer: '',
    mechanic: '',
    warranty: '7 Hari',
    complaint: '',
    pay_mode: 'lunas', // 'lunas' | 'dp' | 'nanti'
    dp_amount: 0,
    payment_method: 'Tunai',
  };

  function resetWoDraft(tenantId) {
    WO_TENANT_ID = tenantId || '';
    WO_ITEMS.length = 0;
    WO_FORM.customer_name = '';
    WO_FORM.customer_wa = '';
    WO_FORM.plate_no = '';
    WO_FORM.vehicle_model = '';
    WO_FORM.odometer = '';
    WO_FORM.mechanic = '';
    WO_FORM.warranty = '7 Hari';
    WO_FORM.complaint = '';
    WO_FORM.pay_mode = 'lunas';
    WO_FORM.dp_amount = 0;
    WO_FORM.payment_method = 'Tunai';
  }

  function buildBengkelNoteHtml(tenant, wo) {
    const remaining = Math.max(0, Number(wo.total || 0) - Number(wo.paid || 0));
    const isLunas = remaining <= 0;
    const items = wo.items || [];
    const safeLogo = sanitizeLogoUrl(tenant.settings.logo);

    const html58 = `
      <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
        ${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="Logo" class="w-10 h-10 object-contain mx-auto mb-1" />` : ''}
        <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
        <div class="text-[10px] text-slate-500">WA: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
      </div>
      <div class="text-center font-bold text-[11px] mb-2">NOTA SERVIS &amp; GARANSI</div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between"><span>No. WO</span><span class="font-bold">${escapeHtml(wo.wo_no)}</span></div>
        <div class="flex justify-between"><span>Tanggal</span><span>${formatDateID(wo.date)}</span></div>
        <div class="flex justify-between"><span>No. Polisi</span><span class="font-bold">${escapeHtml(wo.plate_no)}</span></div>
        <div class="flex justify-between"><span>Kendaraan</span><span>${escapeHtml(wo.vehicle_model)}</span></div>
        ${wo.odometer ? `<div class="flex justify-between"><span>KM</span><span>${escapeHtml(wo.odometer)} km</span></div>` : ''}
        <div class="flex justify-between"><span>Pemilik</span><span>${escapeHtml(wo.customer_name)}</span></div>
        <div class="flex justify-between"><span>Mekanik</span><span>${escapeHtml(wo.mechanic || '-')}</span></div>
      </div>
      <div class="space-y-1.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        ${items
          .map(
            (it) => `
          <div>
            <div class="font-semibold">${escapeHtml(it.name)} <span class="text-[9px] text-slate-500">(${it.kind === 'part' ? 'Part' : 'Jasa'})</span></div>
            <div class="flex justify-between text-slate-600">
              <span>${it.qty} × ${formatRp(it.price)}</span>
              <span class="text-slate-900">${formatRp(it.subtotal)}</span>
            </div>
          </div>`
          )
          .join('')}
      </div>
      <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between font-bold text-xs"><span>TOTAL</span><span>${formatRp(wo.total)}</span></div>
        <div class="flex justify-between"><span>Dibayar (${escapeHtml(wo.payment_method || '-')})</span><span>${formatRp(wo.paid)}</span></div>
        <div class="flex justify-between font-bold ${isLunas ? 'text-emerald-700' : 'text-amber-700'}">
          <span>${isLunas ? 'STATUS' : 'SISA BAYAR'}</span>
          <span>${isLunas ? 'LUNAS' : formatRp(remaining)}</span>
        </div>
        <div class="flex justify-between"><span>Garansi Servis</span><span class="font-semibold">${escapeHtml(wo.warranty || '7 Hari')}</span></div>
      </div>
      <div class="text-center text-[10px] text-slate-600">
        <div>Simpan nota ini untuk klaim garansi servis.</div>
        <div class="text-[9px] text-slate-400 mt-1">mdigi.my.id · mdigi Bengkel</div>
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
              <div class="text-xs text-slate-500">WA Bengkel: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
            </div>
          </div>
          <div class="text-right">
            <div class="font-display font-bold text-sm">WORK ORDER &amp; NOTA SERVIS</div>
            <div class="font-mono text-sm font-bold text-amber-700">${escapeHtml(wo.wo_no)}</div>
            <div class="text-xs text-slate-500">Tanggal: ${formatDateID(wo.date)}</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div>
            <div class="text-slate-500">Pelanggan &amp; Kendaraan</div>
            <div class="font-bold text-slate-900 text-sm">${escapeHtml(wo.plate_no)} · ${escapeHtml(wo.vehicle_model)}</div>
            <div class="text-slate-700">${escapeHtml(wo.customer_name)} ${wo.odometer ? `· KM ${escapeHtml(wo.odometer)}` : ''}</div>
          </div>
          <div class="text-right">
            <div class="text-slate-500">Mekanik &amp; Garansi</div>
            <div class="font-bold text-slate-900">${escapeHtml(wo.mechanic || '-')}</div>
            <div class="text-amber-700 font-semibold">Garansi: ${escapeHtml(wo.warranty || '7 Hari')} · ${escapeHtml(wo.status)}</div>
          </div>
        </div>

        ${wo.complaint ? `<div class="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700"><strong>Keluhan / Permintaan:</strong> ${escapeHtml(wo.complaint)}</div>` : ''}

        <table class="w-full text-xs border border-slate-200">
          <thead class="bg-slate-100 text-slate-600">
            <tr>
              <th class="py-2 px-3 text-left">Jasa / Sparepart</th>
              <th class="py-2 px-3 text-left">Jenis</th>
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
                <td class="py-2 px-3 font-medium text-slate-900">${escapeHtml(it.name)}</td>
                <td class="py-2 px-3 text-slate-600">${it.kind === 'part' ? 'Sparepart' : 'Jasa Servis'}</td>
                <td class="py-2 px-3 text-right font-mono">${it.qty}</td>
                <td class="py-2 px-3 text-right font-mono">${formatRp(it.price)}</td>
                <td class="py-2 px-3 text-right font-mono font-semibold">${formatRp(it.subtotal)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>

        <div class="flex justify-between items-end pt-2">
          <div class="text-xs text-slate-500 max-w-xs">
            <div class="font-semibold text-slate-700">Rekening Bengkel:</div>
            <div>${escapeHtml(tenant.settings.bank_account || '-')}</div>
            <div class="mt-1">Tunjukkan nota ini saat klaim garansi servis (${escapeHtml(wo.warranty || '7 Hari')}).</div>
          </div>
          <div class="w-56 space-y-1 text-xs border-t border-slate-200 pt-2">
            <div class="flex justify-between font-bold text-sm text-slate-900">
              <span>TOTAL</span>
              <span class="font-mono">${formatRp(wo.total)}</span>
            </div>
            <div class="flex justify-between text-slate-600">
              <span>Dibayar (${escapeHtml(wo.payment_method || '-')})</span>
              <span class="font-mono">${formatRp(wo.paid)}</span>
            </div>
            <div class="flex justify-between font-bold text-sm pt-1 border-t border-slate-200 ${isLunas ? 'text-emerald-700' : 'text-amber-700'}">
              <span>${isLunas ? 'STATUS' : 'SISA TAGIHAN'}</span>
              <span class="font-mono">${isLunas ? 'LUNAS' : formatRp(remaining)}</span>
            </div>
          </div>
        </div>
      </div>
    `;

    return { '58mm': html58, A5: htmlA5 };
  }

  function buildBengkelWaMessage(tenant, wo, isReadyNotif) {
    const remaining = Math.max(0, Number(wo.total || 0) - Number(wo.paid || 0));
    const itemLines = (wo.items || [])
      .map((it) => `• ${it.name} (${it.qty}x) = ${formatRp(it.subtotal)}`)
      .join('\n');

    if (isReadyNotif) {
      return [
        `Halo Bapak/Ibu *${wo.customer_name}*, kendaraan Anda di *${tenant.name}* sudah *SELESAI DISERVIS & SIAP DIAMBIL*!`,
        '',
        `No. WO: *${wo.wo_no}*`,
        `Kendaraan: *${wo.plate_no}* (${wo.vehicle_model})`,
        `Mekanik: ${wo.mechanic || '-'} · Garansi: ${wo.warranty || '7 Hari'}`,
        itemLines,
        '',
        `Total: *${formatRp(wo.total)}*`,
        remaining > 0 ? `Sisa Tagihan: *${formatRp(remaining)}* (bisa Tunai / QRIS / Transfer ke ${tenant.settings.bank_account || '-'})` : 'Status Bayar: *LUNAS*',
        '',
        `Terima kasih telah mempercayakan kendaraan Anda di *${tenant.name}*!`,
      ].join('\n');
    }

    return [
      `Nota Servis *${tenant.name}*`,
      `No. WO: *${wo.wo_no}* · ${formatDateID(wo.date)}`,
      `Kendaraan: *${wo.plate_no}* (${wo.vehicle_model})`,
      `Pemilik: ${wo.customer_name} · Mekanik: ${wo.mechanic || '-'}`,
      '',
      itemLines,
      '',
      `Total: *${formatRp(wo.total)}*`,
      `Dibayar: ${formatRp(wo.paid)} (${wo.payment_method || '-'})`,
      remaining > 0 ? `Sisa Tagihan: *${formatRp(remaining)}*` : 'Status: *LUNAS*',
      `Garansi Servis: ${wo.warranty || '7 Hari'}`,
    ].join('\n');
  }

  const AppBengkel = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: role === 'mekanik' ? 'Ringkasan Bengkel' : 'Dashboard Bengkel', icon: 'layout-dashboard' },
        { id: 'wo', label: 'Kasir Servis / WO', icon: 'wrench' },
        { id: 'tracking', label: role === 'mekanik' ? 'Antrean Pengerjaan' : 'Tracking Servis & Bayar', icon: 'gauge' },
        { id: 'stok', label: 'Jasa & Stok Sparepart', icon: 'cog' },
        { id: 'aruskas', label: 'Arus Kas / BKU', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan Bengkel', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('bengkel', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    render(container, tenant, { activeTab, role, onRefresh }) {
      const isMechanic = role === 'mekanik';
      const readOnly = !API.hasPermission('bengkel', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'dashboard';

      if (tab === 'dashboard') {
        this.renderDashboard(container, tenant, { isMechanic });
      } else if (tab === 'wo') {
        this.renderWoKasirView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'tracking') {
        this.renderTrackingView(container, tenant, { isMechanic, readOnly, onRefresh });
      } else if (tab === 'stok') {
        this.renderStokView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate: onRefresh });
      } else if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate: onRefresh });
      }
    },

    renderDashboard(container, tenant, { isMechanic }) {
      const orders = (tenant.data.orders || []).filter((o) => !o.voided);
      const parts = tenant.data.parts || [];
      const today = todayISO();
      const monthPrefix = today.slice(0, 7);

      const monthOrders = orders.filter((o) => String(o.date || '').startsWith(monthPrefix));
      const omzetBulan = monthOrders.reduce((s, o) => s + Number(o.paid || 0), 0);
      const monthCashIn = (tenant.cashflow || []).filter((c) => c.type === 'in' && String(c.date || '').startsWith(monthPrefix)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthCashOut = (tenant.cashflow || []).filter((c) => c.type === 'out' && String(c.date || '').startsWith(monthPrefix)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthNetCash = monthCashIn - monthCashOut;
      const piutang = orders.reduce((s, o) => s + Math.max(0, Number(o.total || 0) - Number(o.paid || 0)), 0);
      const todayUnits = orders.filter((o) => o.date === today).length;
      const inProgress = orders.filter((o) => o.status !== 'Selesai / Diambil');
      const lowParts = parts.filter((p) => Number(p.stock || 0) <= 5);

      let totalJasa = 0;
      let totalPart = 0;
      orders.forEach((o) => {
        (o.items || []).forEach((it) => {
          if (it.kind === 'part') totalPart += Number(it.subtotal || 0);
          else totalJasa += Number(it.subtotal || 0);
        });
      });

      const readyUnits = orders.filter((o) => o.status === 'Siap Diambil');
      const unpaidOrders = orders.filter((o) => Number(o.total || 0) > Number(o.paid || 0));

      const activeRowsHtml = inProgress
        .map(
          (o) => `
          <div class="px-5 py-3 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="font-semibold text-sm text-slate-900 truncate"><span class="font-mono text-emerald-700">${escapeHtml(o.plate_no)}</span> · ${escapeHtml(o.vehicle_model)}</div>
              <div class="text-xs text-slate-500">${escapeHtml(o.customer_name)} · Mekanik: ${escapeHtml(o.mechanic || '-')}</div>
            </div>
            <div class="text-xs font-bold text-slate-800 shrink-0">${escapeHtml(o.status)}</div>
          </div>`
        )
        .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda ${tenant.name}`,
        subtitle: `${orders.length} Work Order · ${parts.length} SKU Sparepart`,
        primaryAction: !isMechanic
          ? { id: 'bgk-goto-wo', label: 'Work Order Baru', icon: 'wrench', tab: 'wo' }
          : { id: 'bgk-goto-tracking', label: 'Antrean Pengerjaan', icon: 'gauge', tab: 'tracking' },
        secondaryAction: !isMechanic
          ? { id: 'bgk-goto-tracking', label: 'Tracking Servis', icon: 'gauge', tab: 'tracking' }
          : { id: 'bgk-goto-stok', label: 'Cek Sparepart', icon: 'cog', tab: 'stok' },
        todos: [
          { label: 'Unit Aktif', value: inProgress.length, tone: inProgress.length > 0 ? 'amber' : 'neutral', tab: 'tracking', hint: 'Sedang di bengkel' },
          { label: 'Siap Diambil', value: readyUnits.length, tone: readyUnits.length > 0 ? 'emerald' : 'neutral', tab: 'tracking', hint: 'Kabari pemilik via WA' },
          !isMechanic
            ? { label: 'Belum Lunas', value: unpaidOrders.length, tone: unpaidOrders.length > 0 ? 'rose' : 'neutral', tab: 'tracking', hint: formatRp(piutang) }
            : { label: 'Masuk Hari Ini', value: todayUnits, tone: 'neutral', tab: 'tracking', hint: 'Kendaraan masuk' },
          { label: 'Sparepart Menipis', value: lowParts.length, tone: lowParts.length > 0 ? 'rose' : 'neutral', tab: 'stok', hint: 'Stok ≤ 5 SKU' },
        ],
        shortcuts: !isMechanic
          ? [
              { label: 'Kasir / Work Order', icon: 'wrench', tab: 'wo', sub: 'Input kendaraan masuk' },
              { label: 'Tracking Servis', icon: 'gauge', tab: 'tracking', sub: `${inProgress.length} unit aktif`, accent: 'bg-amber-50 text-amber-700' },
              { label: 'Jasa & Sparepart', icon: 'cog', tab: 'stok', sub: `${parts.length} SKU oli & part`, accent: 'bg-sky-50 text-sky-700' },
              { label: 'Arus Kas', icon: 'book-open', tab: 'aruskas', sub: 'BKU & rekap', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [
              { label: 'Antrean Pengerjaan', icon: 'gauge', tab: 'tracking', sub: `${inProgress.length} unit aktif` },
              { label: 'Stok Sparepart', icon: 'cog', tab: 'stok', sub: `${parts.length} SKU oli & part`, accent: 'bg-amber-50 text-amber-700' },
            ],
        kpis: !isMechanic
          ? [
              { label: 'Kas Masuk Bulan Ini', value: formatRp(omzetBulan), tone: 'emerald', sub: `${monthOrders.length} Work Order bulan ${monthPrefix}` },
              {
                label: monthNetCash < 0 ? 'Rugi Kas Bulan Ini (Minus)' : 'Laba Kas Bulan Ini',
                value: formatSignedRp(monthNetCash),
                tone: monthNetCash < 0 ? 'rose' : 'emerald',
                sub: `Masuk ${formatRp(monthCashIn)} · Keluar ${formatRp(monthCashOut)}`,
              },
              { label: 'Sisa Tagihan / Piutang', value: formatRp(piutang), tone: piutang > 0 ? 'amber' : 'neutral', sub: 'Tagih otomatis via WA saat selesai' },
              { label: 'Unit Aktif / Part Kritis', value: `${inProgress.length} unit`, tone: lowParts.length > 0 ? 'rose' : 'neutral', sub: `${todayUnits} masuk hari ini · ${lowParts.length} part ≤ 5` },
            ]
          : [
              { label: 'Unit Aktif di Bengkel', value: `${inProgress.length} unit`, sub: `${todayUnits} kendaraan masuk hari ini` },
              { label: 'Sparepart Menipis (≤5)', value: `${lowParts.length} SKU`, tone: lowParts.length > 0 ? 'rose' : 'neutral', sub: 'Perlu restok oli / kampas / filter' },
            ],
        chart: !isMechanic
          ? {
              id: 'bengkel-mix-chart',
              title: 'Komposisi Omzet: Jasa vs Sparepart',
              subtitle: 'Kontribusi jasa mekanik dibanding penjualan oli & suku cadang',
              heightClass: 'h-60',
            }
          : null,
        list: {
          title: 'Antrean Kendaraan Aktif',
          subtitle: 'Unit yang sedang antre, dicek, dikerjakan, atau siap diambil',
          actionLabel: 'Buka Tracking →',
          actionTab: 'tracking',
          emptyText: 'Tidak ada unit yang sedang dikerjakan saat ini.',
          bodyHtml: activeRowsHtml,
        },
      });

      refreshIcons();

      const canvas = document.getElementById('bengkel-mix-chart');
      if (canvas && typeof window.Chart === 'function') {
        ChartRegistry.register(
          'bengkel-mix-chart',
          new window.Chart(canvas.getContext('2d'), {
            type: 'doughnut',
            data: {
              labels: ['Jasa Servis', 'Sparepart & Oli'],
              datasets: [
                {
                  data: [totalJasa, totalPart],
                  backgroundColor: ['#059669', '#f59e0b'],
                  borderWidth: 0,
                },
              ],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: 'bottom' } },
            },
          })
        );
      }
    },

    renderWoKasirView(container, tenant, { readOnly, onRefresh }) {
      if (WO_TENANT_ID !== tenant.id) {
        resetWoDraft(tenant.id);
      }
      const services = tenant.data.services || [];
      const parts = tenant.data.parts || [];
      const mechanics = tenant.data.mechanics || ['Bang Rudi', 'Mas Agus', 'Pak Joko'];

      const draw = () => {
        const calcWo = () => {
          const grand = WO_ITEMS.reduce((s, it) => s + Number(it.subtotal || 0), 0);
          const cost = WO_ITEMS.reduce((s, it) => s + Number(it.qty || 0) * Number(it.cost || 0), 0);
          const paid =
            WO_FORM.pay_mode === 'lunas'
              ? grand
              : WO_FORM.pay_mode === 'dp'
              ? Math.min(grand, Math.max(0, Number(WO_FORM.dp_amount || 0)))
              : 0;
          return { grandTotal: grand, costTotal: cost, estProfit: grand - cost, paidNow: paid, remaining: Math.max(0, grand - paid) };
        };
        const { grandTotal, estProfit, paidNow, remaining } = calcWo();

        container.innerHTML = `
          <div class="space-y-5">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Kasir Work Order (WO) &amp; Servis Kendaraan</h1>
              <p class="text-sm text-slate-500">Catat nomor polisi, mekanik, pilih jasa servis + sparepart (potong stok otomatis), dan cetak nota garansi.</p>
            </div>

            <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <!-- Katalog Jasa & Sparepart -->
              <div class="xl:col-span-6 space-y-4">
                <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <div class="font-display font-bold text-sm text-slate-900">Pilih Jasa Servis</div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    ${services
                      .map(
                        (sv) => `
                      <button type="button" data-bkl-add-svc="${sv.id}" ${readOnly ? 'disabled' : ''} class="text-left p-3 rounded-xl border border-slate-200 hover:border-amber-500 hover:bg-amber-50/30 transition-colors flex flex-col justify-between gap-1">
                        <div class="font-semibold text-xs text-slate-900">${escapeHtml(sv.name)}</div>
                        <div class="font-mono font-bold text-xs text-amber-700 tabular-nums">${formatRp(sv.price)}</div>
                      </button>`
                      )
                      .join('')}
                  </div>
                </div>

                <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <div class="font-display font-bold text-sm text-slate-900">Pilih Oli &amp; Sparepart (Potong Stok Otomatis)</div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
                    ${parts
                      .map((p) => {
                        const empty = Number(p.stock || 0) <= 0;
                        return `
                          <button type="button" data-bkl-add-part="${p.id}" ${empty || readOnly ? 'disabled' : ''} class="text-left p-3 rounded-xl border transition-colors flex flex-col justify-between gap-1 ${
                            empty ? 'border-rose-200 bg-rose-50/40 opacity-60 cursor-not-allowed' : 'border-slate-200 hover:border-amber-500 hover:bg-amber-50/30'
                          }">
                            <div>
                              <div class="font-mono text-[10px] text-slate-500">${escapeHtml(p.sku)}</div>
                              <div class="font-semibold text-xs text-slate-900">${escapeHtml(p.name)}</div>
                            </div>
                            <div class="flex items-center justify-between pt-1">
                              <span class="font-mono font-bold text-xs text-slate-900 tabular-nums">${formatRp(p.price)}</span>
                              <span class="font-mono text-[11px] ${Number(p.stock) <= 5 ? 'text-rose-600 font-bold' : 'text-slate-500'}">Stok: ${p.stock}</span>
                            </div>
                          </button>
                        `;
                      })
                      .join('')}
                  </div>
                </div>
              </div>

              <!-- Form Work Order -->
              <div class="xl:col-span-6 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 class="font-display font-bold text-base text-slate-900">Formulir Work Order</h2>
                  ${WO_ITEMS.length > 0 ? `<button type="button" id="bkl-clear-wo" class="text-xs font-semibold text-rose-600 hover:underline">Reset Item</button>` : ''}
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label class="block font-semibold text-slate-600 mb-1">No. Polisi *</label>
                    <input type="text" id="bkl-plate" value="${escapeHtml(WO_FORM.plate_no)}" placeholder="B 4512 KTR" class="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono uppercase font-bold" />
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-600 mb-1">Merk / Tipe Kendaraan *</label>
                    <input type="text" id="bkl-vehicle" value="${escapeHtml(WO_FORM.vehicle_model)}" placeholder="Honda Vario 160 / Avanza" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-600 mb-1">Nama Pemilik *</label>
                    <input type="text" id="bkl-cust" value="${escapeHtml(WO_FORM.customer_name)}" placeholder="Bpk. Hendra" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-600 mb-1">No. WA Pelanggan</label>
                    <input type="tel" id="bkl-wa" value="${escapeHtml(WO_FORM.customer_wa)}" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono" />
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-600 mb-1">Odometer (KM)</label>
                    <input type="text" id="bkl-odo" value="${escapeHtml(WO_FORM.odometer)}" placeholder="24.500" class="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono" />
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-600 mb-1">Mekanik &amp; Garansi</label>
                    <div class="grid grid-cols-2 gap-1.5">
                      <select id="bkl-mech" class="px-2 py-2 rounded-lg border border-slate-200 bg-white">
                        ${mechanics.map((m) => `<option value="${escapeHtml(m)}" ${(WO_FORM.mechanic || mechanics[0]) === m ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
                      </select>
                      <select id="bkl-warr" class="px-2 py-2 rounded-lg border border-slate-200 bg-white">
                        ${['7 Hari', '14 Hari', '30 Hari', 'Tanpa Garansi'].map((w) => `<option value="${w}" ${WO_FORM.warranty === w ? 'selected' : ''}>${w}</option>`).join('')}
                      </select>
                    </div>
                  </div>
                  <div class="sm:col-span-2">
                    <label class="block font-semibold text-slate-600 mb-1">Keluhan / Catatan Pengerjaan</label>
                    <input type="text" id="bkl-comp" value="${escapeHtml(WO_FORM.complaint)}" placeholder="Contoh: Tarikan berat, rem belakang bunyi, ganti oli rutin" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
                  </div>
                </div>

                <!-- Item WO -->
                <div class="divide-y divide-slate-100 border-y border-slate-100 max-h-48 overflow-y-auto">
                  ${
                    WO_ITEMS.length === 0
                      ? `<div class="py-6 text-center text-xs text-slate-400">Klik Jasa Servis atau Sparepart di sebelah kiri untuk dimasukkan ke WO.</div>`
                      : WO_ITEMS.map(
                          (it, idx) => `
                        <div class="py-2 flex items-center justify-between gap-2 text-xs">
                          <div class="min-w-0">
                            <div class="font-semibold text-slate-900 truncate">${escapeHtml(it.name)}</div>
                            <div class="text-[11px] text-slate-500">${it.kind === 'part' ? 'Sparepart' : 'Jasa'} · ${formatRp(it.price)}</div>
                          </div>
                          <div class="flex items-center gap-1.5 shrink-0">
                            <button type="button" data-bkl-dec="${idx}" class="w-6 h-6 rounded border border-slate-200 font-bold">−</button>
                            <span class="w-5 text-center font-mono font-bold">${it.qty}</span>
                            <button type="button" data-bkl-inc="${idx}" class="w-6 h-6 rounded border border-slate-200 font-bold">+</button>
                            <span class="font-mono font-bold w-20 text-right tabular-nums">${formatRp(it.subtotal)}</span>
                          </div>
                        </div>`
                        ).join('')
                  }
                </div>

                <!-- Pembayaran -->
                <div class="space-y-3 text-xs">
                  <div class="flex items-center justify-between font-bold text-base text-slate-900">
                    <span>Total Estimasi WO</span>
                    <span class="font-mono text-amber-700 tabular-nums">${formatRp(grandTotal)}</span>
                  </div>
                  ${
                    WO_ITEMS.length > 0
                      ? `<div class="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${estProfit < 0 ? 'bg-rose-50 border border-rose-200 text-rose-700 font-bold' : 'bg-emerald-50/70 border border-emerald-200 text-emerald-700 font-semibold'}">
                          <span>${estProfit < 0 ? 'Peringatan: WO Rugi (Minus)' : 'Estimasi Laba Kotor WO'}</span>
                          <span class="font-mono tabular-nums">${formatSignedRp(estProfit)}</span>
                        </div>`
                      : ''
                  }

                  <div class="grid grid-cols-3 gap-2">
                    ${[
                      { id: 'lunas', label: 'Bayar Lunas' },
                      { id: 'dp', label: 'DP Dulu' },
                      { id: 'nanti', label: 'Bayar Ambil' },
                    ]
                      .map(
                        (pm) => `
                      <button type="button" data-bkl-paymode="${pm.id}" class="py-2 rounded-lg font-bold border transition-colors ${
                        WO_FORM.pay_mode === pm.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                      }">${pm.label}</button>`
                      )
                      .join('')}
                  </div>

                  ${
                    WO_FORM.pay_mode === 'dp'
                      ? `
                    <div class="space-y-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      <div class="flex items-center justify-between gap-2">
                        <label class="font-semibold text-slate-700">Nominal DP (Rp)</label>
                        <input type="number" id="bkl-dp" min="0" max="${grandTotal}" step="5000" value="${Number(WO_FORM.dp_amount || 0)}" class="w-36 px-2.5 py-1.5 rounded border border-slate-200 bg-white text-right font-mono font-bold" />
                      </div>
                      <div class="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200">
                        <span class="text-slate-500">Dibayar Sekarang: <strong id="bkl-dp-paid" class="font-mono text-emerald-700">${formatRp(paidNow)}</strong></span>
                        <span class="text-slate-500">Sisa Tagihan: <strong id="bkl-dp-remaining" class="font-mono text-amber-700">${formatRp(remaining)}</strong></span>
                      </div>
                    </div>`
                      : ''
                  }

                  ${
                    WO_FORM.pay_mode !== 'nanti'
                      ? `
                    <div class="grid grid-cols-3 gap-2">
                      ${['Tunai', 'QRIS', 'Transfer']
                        .map(
                          (m) => `
                        <button type="button" data-bkl-method="${m}" class="py-1.5 rounded-lg font-semibold border ${
                          WO_FORM.payment_method === m ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700 border-slate-200'
                        }">${m}</button>`
                        )
                        .join('')}
                    </div>`
                      : ''
                  }

                  <button type="button" id="bkl-save-wo" ${WO_ITEMS.length === 0 || readOnly ? 'disabled' : ''} class="w-full py-3 rounded-xl bg-amber-600 text-white font-display font-bold text-sm hover:bg-amber-700 disabled:opacity-45 transition-colors flex items-center justify-center gap-2">
                    <i data-lucide="clipboard-check" class="w-4 h-4"></i>
                    Simpan Work Order &amp; Cetak Nota
                  </button>
                </div>
              </div>
            </div>
          </div>
        `;

        refreshIcons();

        const bind = (id, key, numeric) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', (e) => {
            WO_FORM[key] = numeric ? safeNonNegInt(e.target.value, 1000000000) : e.target.value;
            if (key === 'dp_amount') {
              const live = calcWo();
              const paidEl = document.getElementById('bkl-dp-paid');
              const remEl = document.getElementById('bkl-dp-remaining');
              if (paidEl) paidEl.textContent = formatRp(live.paidNow);
              if (remEl) remEl.textContent = formatRp(live.remaining);
            }
          });
        };
        bind('bkl-plate', 'plate_no', false);
        bind('bkl-vehicle', 'vehicle_model', false);
        bind('bkl-cust', 'customer_name', false);
        bind('bkl-wa', 'customer_wa', false);
        bind('bkl-odo', 'odometer', false);
        bind('bkl-mech', 'mechanic', false);
        bind('bkl-warr', 'warranty', false);
        bind('bkl-comp', 'complaint', false);
        bind('bkl-dp', 'dp_amount', true);

        container.querySelectorAll('[data-bkl-add-svc]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const sv = services.find((x) => x.id === btn.getAttribute('data-bkl-add-svc'));
            if (!sv) return;
            const existing = WO_ITEMS.find((i) => i.ref_id === sv.id && i.kind === 'service');
            if (existing) {
              existing.qty += 1;
              existing.subtotal = existing.qty * existing.price;
            } else {
              WO_ITEMS.push({ ref_id: sv.id, kind: 'service', name: sv.name, cost: 0, price: Number(sv.price || 0), qty: 1, subtotal: Number(sv.price || 0) });
            }
            draw();
          });
        });

        container.querySelectorAll('[data-bkl-add-part]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const pt = parts.find((x) => x.id === btn.getAttribute('data-bkl-add-part'));
            if (!pt) return;
            const existing = WO_ITEMS.find((i) => i.ref_id === pt.id && i.kind === 'part');
            if (existing) {
              if (existing.qty + 1 > pt.stock) {
                UI.toast(`Stok ${pt.name} tersisa ${pt.stock}.`, 'warning');
                return;
              }
              existing.qty += 1;
              existing.subtotal = existing.qty * existing.price;
            } else {
              WO_ITEMS.push({ ref_id: pt.id, kind: 'part', name: pt.name, cost: Number(pt.cost || 0), price: Number(pt.price || 0), qty: 1, subtotal: Number(pt.price || 0) });
            }
            draw();
          });
        });

        container.querySelectorAll('[data-bkl-inc]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const it = WO_ITEMS[Number(btn.getAttribute('data-bkl-inc'))];
            if (it.kind === 'part') {
              const pt = parts.find((x) => x.id === it.ref_id);
              if (pt && it.qty + 1 > pt.stock) {
                UI.toast(`Stok maksimal ${pt.stock}.`, 'warning');
                return;
              }
            }
            it.qty += 1;
            it.subtotal = it.qty * it.price;
            draw();
          });
        });

        container.querySelectorAll('[data-bkl-dec]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-bkl-dec'));
            WO_ITEMS[idx].qty -= 1;
            if (WO_ITEMS[idx].qty <= 0) WO_ITEMS.splice(idx, 1);
            else WO_ITEMS[idx].subtotal = WO_ITEMS[idx].qty * WO_ITEMS[idx].price;
            draw();
          });
        });

        container.querySelectorAll('[data-bkl-paymode]').forEach((btn) => {
          btn.addEventListener('click', () => {
            WO_FORM.pay_mode = btn.getAttribute('data-bkl-paymode');
            draw();
          });
        });

        container.querySelectorAll('[data-bkl-method]').forEach((btn) => {
          btn.addEventListener('click', () => {
            WO_FORM.payment_method = btn.getAttribute('data-bkl-method');
            draw();
          });
        });

        const clearBtn = document.getElementById('bkl-clear-wo');
        if (clearBtn) {
          clearBtn.addEventListener('click', () => {
            WO_ITEMS.length = 0;
            draw();
          });
        }

        const saveBtn = document.getElementById('bkl-save-wo');
        if (saveBtn) {
          saveBtn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin membuat Work Order.', 'error');
              return;
            }
            if (!String(WO_FORM.plate_no || '').trim() || !String(WO_FORM.customer_name || '').trim()) {
              UI.toast('Isi Nomor Polisi dan Nama Pemilik kendaraan terlebih dahulu.', 'error');
              return;
            }
            const commit = () => {
              const live = calcWo();
              const woNo = 'WO-' + String((tenant.data.orders || []).length + 1).padStart(3, '0');
              const wo = {
                id: 'wo-' + Date.now(),
                wo_no: woNo,
                date: todayISO(),
                plate_no: String(WO_FORM.plate_no).trim().toUpperCase(),
                vehicle_model: String(WO_FORM.vehicle_model || 'Kendaraan').trim(),
                odometer: String(WO_FORM.odometer || '').trim(),
                customer_name: String(WO_FORM.customer_name).trim(),
                customer_wa: String(WO_FORM.customer_wa || '').trim(),
                mechanic: WO_FORM.mechanic || mechanics[0] || 'Mekanik',
                warranty: WO_FORM.warranty || '7 Hari',
                complaint: String(WO_FORM.complaint || '').trim(),
                items: WO_ITEMS.map((it) => ({ ...it })),
                total: live.grandTotal,
                cost_total: live.costTotal,
                profit: live.estProfit,
                paid: live.paidNow,
                payment_method: WO_FORM.pay_mode === 'nanti' ? 'Bayar Nanti' : WO_FORM.payment_method,
                status: 'Antrean',
              };

              API.updateTenant(tenant.id, (t) => {
                t.data.orders = t.data.orders || [];
                t.data.orders.unshift(wo);
                (wo.items || []).forEach((it) => {
                  if (it.kind === 'part') {
                    const p = (t.data.parts || []).find((x) => x.id === it.ref_id);
                    if (p) p.stock = Math.max(0, Number(p.stock || 0) - Number(it.qty || 0));
                  }
                });
              });

              if (live.paidNow > 0) {
                API.addCashflow(tenant.id, {
                  date: wo.date,
                  type: 'in',
                  category: live.paidNow >= live.grandTotal ? 'Servis & Sparepart Bengkel' : 'DP Servis Bengkel',
                  description: `${wo.wo_no} - ${wo.plate_no} (${wo.customer_name}, ${wo.payment_method})${wo.profit < 0 ? ' [Rugi ' + formatRp(wo.profit) + ']' : ''}`,
                  amount: live.paidNow,
                  ref: wo.wo_no,
                });
              }

              const latest = API.getTenant(tenant.id);
              resetWoDraft(tenant.id);
              UI.toast(
                wo.profit < 0
                  ? `Work Order ${wo.wo_no} tersimpan dengan catatan RUGI ${formatRp(wo.profit)}.`
                  : `Work Order ${wo.wo_no} berhasil disimpan!`,
                wo.profit < 0 ? 'warning' : 'success'
              );
              if (onRefresh) onRefresh();

              UI.openPrintModal({
                title: `Nota Servis ${wo.wo_no}`,
                formats: ['58mm', 'A5'],
                defaultFormat: '58mm',
                htmlByFormat: buildBengkelNoteHtml(latest, wo),
              });
            };

            const liveCheck = calcWo();
            if (liveCheck.paidNow > 0 && WO_FORM.payment_method === 'QRIS') {
              UI.openQrisModal({
                tenant,
                amount: liveCheck.paidNow,
                title: `QRIS Dinamis — ${WO_FORM.plate_no.toUpperCase()}`,
                subtitle: `${WO_FORM.pay_mode === 'dp' ? 'DP Servis' : 'Lunas Servis'} · 0% potongan`,
                onConfirmPaid: () => {
                  UI.closeModal();
                  commit();
                },
              });
            } else {
              commit();
            }
          });
        }
      };

      draw();
    },

    renderTrackingView(container, tenant, { isMechanic, readOnly, onRefresh }) {
      const orders = tenant.data.orders || [];
      let filterSt = 'all';

      const draw = () => {
        const list = filterSt === 'all' ? orders : orders.filter((o) => o.status === filterSt);
        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-bold text-xl text-slate-900">Papan Tracking Servis &amp; Pelunasan</h1>
                <p class="text-sm text-slate-500">Update progres pengerjaan unit, kabari WA saat kendaraan siap diambil, dan lunasi sisa tagihan.</p>
              </div>
              <div class="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg text-xs">
                ${[{ id: 'all', label: `Semua (${orders.length})` }, ...BENGKEL_STATUSES.map((s) => ({ id: s, label: s }))]
                  .map(
                    (f) => `
                  <button type="button" data-bkl-tr-filter="${f.id}" class="px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    filterSt === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${f.label}</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="space-y-3">
              ${
                list.length === 0
                  ? `<div class="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">Tidak ada kendaraan pada tahap ini.</div>`
                  : list
                      .map((wo) => {
                        const remaining = Math.max(0, Number(wo.total || 0) - Number(wo.paid || 0));
                        const idx = BENGKEL_STATUSES.indexOf(wo.status);
                        const nextStatus = idx >= 0 && idx < BENGKEL_STATUSES.length - 1 ? BENGKEL_STATUSES[idx + 1] : null;
                        return `
                          <div class="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div class="space-y-1.5 min-w-0">
                              <div class="flex flex-wrap items-center gap-2 text-xs">
                                <span class="font-mono font-extrabold text-amber-700">${escapeHtml(wo.wo_no)}</span>
                                <span class="text-slate-300">·</span>
                                <span class="font-bold text-slate-900">${escapeHtml(wo.status)}</span>
                                <span class="text-slate-300">·</span>
                                <span class="text-slate-500">${formatDateID(wo.date)} · Mekanik: ${escapeHtml(wo.mechanic || '-')}</span>
                              </div>
                              <div class="font-display font-bold text-base text-slate-900">
                                <span class="font-mono">${escapeHtml(wo.plate_no)}</span> — ${escapeHtml(wo.vehicle_model)}
                                <span class="text-xs font-normal text-slate-500 ml-1">(${escapeHtml(wo.customer_name)})</span>
                              </div>
                              <div class="text-xs text-slate-600">
                                ${(wo.items || []).map((i) => `${escapeHtml(i.name)} (${i.qty}x)`).join(' · ')}
                              </div>
                            </div>

                            <div class="flex flex-wrap items-center gap-2 shrink-0">
                              ${
                                !isMechanic
                                  ? `
                                <div class="text-right mr-2">
                                  <div class="font-mono font-bold text-base text-slate-900 tabular-nums">${formatRp(wo.total)}</div>
                                  <div class="text-[11px] font-semibold ${remaining === 0 ? 'text-emerald-700' : 'text-amber-700'}">${remaining === 0 ? 'LUNAS' : 'Sisa ' + formatRp(remaining)}</div>
                                </div>`
                                  : ''
                              }
                              ${
                                nextStatus && !readOnly && !wo.voided
                                  ? `<button type="button" data-bkl-next="${wo.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap">
                                      → ${escapeHtml(nextStatus)}
                                    </button>`
                                  : ''
                              }
                              ${
                                !isMechanic && !readOnly && !wo.voided && remaining > 0
                                  ? `<button type="button" data-bkl-settle="${wo.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                                      Lunasi
                                    </button>`
                                  : ''
                              }
                              ${
                                !isMechanic
                                  ? `
                                <button type="button" data-bkl-wa="${wo.id}" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                                </button>
                                <button type="button" data-bkl-print="${wo.id}" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Nota
                                </button>
                                ${
                                  !wo.voided && !readOnly
                                    ? `<button type="button" data-bkl-void="${wo.id}" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100">
                                        <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Retur
                                      </button>`
                                    : ''
                                }`
                                  : ''
                              }
                            </div>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>
          </div>
        `;

        refreshIcons();

        container.querySelectorAll('[data-bkl-void]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const wo = orders.find((x) => x.id === btn.getAttribute('data-bkl-void'));
            if (!wo || !global.EnterpriseSuite) return;
            global.EnterpriseSuite.openVoidModal(tenant.id, {
              sourceType: 'bengkel',
              recordId: wo.id,
              refNo: wo.wo_no,
              amount: wo.paid || 0,
              onDone: () => {
                if (onRefresh) onRefresh();
              },
            });
          });
        });

        container.querySelectorAll('[data-bkl-tr-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            filterSt = btn.getAttribute('data-bkl-tr-filter');
            draw();
          });
        });

        container.querySelectorAll('[data-bkl-next]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin mengubah status servis.', 'error');
              return;
            }
            const wo = orders.find((x) => x.id === btn.getAttribute('data-bkl-next'));
            if (!wo) return;
            const idx = BENGKEL_STATUSES.indexOf(wo.status);
            const nextStatus = BENGKEL_STATUSES[idx + 1];
            if (!nextStatus) return;
            API.updateTenant(tenant.id, (t) => {
              const target = (t.data.orders || []).find((x) => x.id === wo.id);
              if (target) target.status = nextStatus;
            });
            UI.toast(`${wo.plate_no} diperbarui ke tahap "${nextStatus}".`, 'success');
            if (onRefresh) onRefresh();
          });
        });

        container.querySelectorAll('[data-bkl-settle]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (readOnly || isMechanic) {
              UI.toast('Akses ditolak: Anda tidak memiliki izin memproses pelunasan.', 'error');
              return;
            }
            const wo = orders.find((x) => x.id === btn.getAttribute('data-bkl-settle'));
            if (!wo) return;
            const remaining = Math.max(0, Number(wo.total || 0) - Number(wo.paid || 0));
            const finishSettle = (method) => {
              API.updateTenant(tenant.id, (t) => {
                const target = (t.data.orders || []).find((x) => x.id === wo.id);
                if (target) {
                  target.paid = Number(target.total || 0);
                  target.payment_method = method;
                }
              });
              API.addCashflow(tenant.id, {
                date: todayISO(),
                type: 'in',
                category: 'Pelunasan Servis Bengkel',
                description: `Pelunasan ${wo.wo_no} - ${wo.plate_no} (${method})`,
                amount: remaining,
                ref: wo.wo_no,
              });
              UI.closeModal();
              UI.toast(`Pelunasan ${wo.wo_no} sebesar ${formatRp(remaining)} (${method}) dicatat.`, 'success');
              if (onRefresh) onRefresh();
            };

            UI.openModal(`
              <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
                <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 class="font-display font-bold text-base text-slate-900">Pelunasan Work Order</h3>
                  <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>
                <div class="p-6 space-y-4">
                  <div class="bg-slate-50 rounded-xl border border-slate-200 p-4 text-center">
                    <div class="text-xs text-slate-500">${escapeHtml(wo.plate_no)} · ${escapeHtml(wo.customer_name)}</div>
                    <div class="font-mono text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">${formatRp(remaining)}</div>
                  </div>
                  <div class="grid grid-cols-1 gap-2">
                    <button type="button" id="bkl-settle-tunai" class="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-bold">Lunas Tunai</button>
                    <button type="button" id="bkl-settle-qris" class="w-full py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-bold">Lunas via QRIS Dinamis (0%)</button>
                    <button type="button" id="bkl-settle-trf" class="w-full py-2.5 rounded-lg border border-slate-200 text-slate-700 text-sm font-bold">Lunas Transfer Bank</button>
                  </div>
                </div>
              </div>
            `);

            document.getElementById('bkl-settle-tunai').addEventListener('click', () => finishSettle('Tunai'));
            document.getElementById('bkl-settle-trf').addEventListener('click', () => finishSettle('Transfer'));
            document.getElementById('bkl-settle-qris').addEventListener('click', () => {
              UI.openQrisModal({
                tenant,
                amount: remaining,
                title: `Pelunasan QRIS — ${wo.plate_no}`,
                subtitle: `${wo.wo_no} · ${wo.vehicle_model}`,
                onConfirmPaid: () => finishSettle('QRIS'),
              });
            });
          });
        });

        container.querySelectorAll('[data-bkl-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const wo = orders.find((x) => x.id === btn.getAttribute('data-bkl-wa'));
            if (!wo) return;
            const isReady = wo.status === 'Siap Diambil' || wo.status === 'Selesai / Diambil';
            UI.openWaModal({
              phone: wo.customer_wa || tenant.settings.admin_wa,
              recipientName: wo.customer_name,
              title: isReady ? `Kabari Kendaraan Siap Diambil (${wo.plate_no})` : `Kirim Nota WO (${wo.wo_no})`,
              message: buildBengkelWaMessage(tenant, wo, isReady),
            });
          });
        });

        container.querySelectorAll('[data-bkl-print]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const wo = orders.find((x) => x.id === btn.getAttribute('data-bkl-print'));
            if (!wo) return;
            UI.openPrintModal({
              title: `Nota Servis ${wo.wo_no}`,
              formats: ['58mm', 'A5'],
              defaultFormat: '58mm',
              htmlByFormat: buildBengkelNoteHtml(tenant, wo),
            });
          });
        });
      };

      draw();
    },

    renderStokView(container, tenant, { readOnly, onRefresh }) {
      const services = tenant.data.services || [];
      const parts = tenant.data.parts || [];

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Jasa Servis &amp; Stok Sparepart</h1>
              <p class="text-sm text-slate-500">Atur daftar tarif jasa bengkel serta kelola harga modal, jual, dan stok oli/onderdil.</p>
            </div>
            ${
              !readOnly
                ? `<div class="flex items-center gap-2">
                    <button type="button" id="bkl-add-svc-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 whitespace-nowrap">+ Jasa Servis</button>
                    <button type="button" id="bkl-add-part-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 whitespace-nowrap">+ Sparepart</button>
                  </div>`
                : ''
            }
          </div>

          <!-- Tabel Sparepart -->
          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 font-display font-bold text-sm text-slate-900">Stok Oli &amp; Sparepart (${parts.length} SKU)</div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th class="py-3 px-4">SKU &amp; Nama Sparepart</th>
                    <th class="py-3 px-4 text-right">Modal</th>
                    <th class="py-3 px-4 text-right">Harga Jual</th>
                    <th class="py-3 px-4 text-right">Stok</th>
                    ${!readOnly ? '<th class="py-3 px-4 text-right">Aksi</th>' : ''}
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${parts
                    .map(
                      (p) => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-3 px-4">
                        <div class="font-semibold text-slate-900">${escapeHtml(p.name)}</div>
                        <div class="text-xs font-mono text-slate-500">${escapeHtml(p.sku)}</div>
                      </td>
                      <td class="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">${formatRp(p.cost)}</td>
                      <td class="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">${formatRp(p.price)}</td>
                      <td class="py-3 px-4 text-right font-mono font-bold tabular-nums ${Number(p.stock) <= 5 ? 'text-rose-600' : 'text-slate-900'}">${p.stock} pcs</td>
                      ${
                        !readOnly
                          ? `<td class="py-3 px-4 text-right whitespace-nowrap">
                              <button type="button" data-bkl-restock="${p.id}" class="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 mr-1">+5 Stok</button>
                              <button type="button" data-bkl-del-part="${p.id}" class="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100">Hapus</button>
                            </td>`
                          : ''
                      }
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>

          <!-- Tabel Jasa Servis -->
          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 font-display font-bold text-sm text-slate-900">Daftar Tarif Jasa Servis (${services.length} layanan)</div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th class="py-3 px-4">Nama Jasa</th>
                    <th class="py-3 px-4 text-right">Tarif</th>
                    ${!readOnly ? '<th class="py-3 px-4 text-right">Aksi</th>' : ''}
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${services
                    .map(
                      (sv) => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-3 px-4 font-semibold text-slate-900">${escapeHtml(sv.name)}</td>
                      <td class="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">${formatRp(sv.price)}</td>
                      ${
                        !readOnly
                          ? `<td class="py-3 px-4 text-right">
                              <button type="button" data-bkl-del-svc="${sv.id}" class="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100">Hapus</button>
                            </td>`
                          : ''
                      }
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      const addSvcBtn = document.getElementById('bkl-add-svc-btn');
      if (addSvcBtn) {
        addSvcBtn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin menambah jasa servis.', 'error');
            return;
          }
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Jasa Servis</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bkl-svc-form" class="p-6 space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Jasa</label>
                  <input type="text" name="name" required placeholder="Contoh: Servis CVT &amp; Pembersihan Injektor" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Tarif Jasa (Rp)</label>
                  <input type="number" name="price" min="0" step="1000" required placeholder="65000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div class="flex justify-end gap-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold">Simpan</button>
                </div>
              </form>
            </div>
          `);
          document.getElementById('bkl-svc-form').addEventListener('submit', (e) => {
            e.preventDefault();
            if (readOnly) return;
            const fd = new FormData(e.target);
            API.updateTenant(tenant.id, (t) => {
              t.data.services = t.data.services || [];
              t.data.services.push({ id: 'bsv-' + Date.now(), name: String(fd.get('name') || '').trim(), price: safeNonNegInt(fd.get('price'), 1000000000) });
            });
            UI.closeModal();
            UI.toast('Jasa servis ditambahkan.', 'success');
            if (onRefresh) onRefresh();
          });
        });
      }

      const addPartBtn = document.getElementById('bkl-add-part-btn');
      if (addPartBtn) {
        addPartBtn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin menambah sparepart.', 'error');
            return;
          }
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Sparepart / Oli</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bkl-part-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Sparepart / Oli</label>
                  <input type="text" name="name" required placeholder="Contoh: Oli Shell Advance AX7 0.8L" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">SKU</label>
                    <input type="text" name="sku" required placeholder="PRT-009" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Stok Awal</label>
                    <input type="number" name="stock" min="0" value="12" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Modal (Rp)</label>
                    <input type="number" name="cost" min="0" required placeholder="48000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Jual (Rp)</label>
                    <input type="number" name="price" min="0" required placeholder="65000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold">Simpan</button>
                </div>
              </form>
            </div>
          `);
          document.getElementById('bkl-part-form').addEventListener('submit', (e) => {
            e.preventDefault();
            if (readOnly) return;
            const fd = new FormData(e.target);
            API.updateTenant(tenant.id, (t) => {
              t.data.parts = t.data.parts || [];
              t.data.parts.unshift({
                id: 'prt-' + Date.now(),
                sku: String(fd.get('sku') || '').trim().toUpperCase(),
                name: String(fd.get('name') || '').trim(),
                cost: safeNonNegInt(fd.get('cost'), 1000000000),
                price: safeNonNegInt(fd.get('price'), 1000000000),
                stock: safeNonNegInt(fd.get('stock'), 10000000),
              });
            });
            UI.closeModal();
            UI.toast('Sparepart baru ditambahkan.', 'success');
            if (onRefresh) onRefresh();
          });
        });
      }

      container.querySelectorAll('[data-bkl-restock]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin menambah stok.', 'error');
            return;
          }
          const id = btn.getAttribute('data-bkl-restock');
          API.updateTenant(tenant.id, (t) => {
            const target = (t.data.parts || []).find((p) => p.id === id);
            if (target) target.stock = Number(target.stock || 0) + 5;
          });
          UI.toast('Stok sparepart bertambah +5 pcs.', 'success');
          if (onRefresh) onRefresh();
        });
      });

      container.querySelectorAll('[data-bkl-del-part]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin menghapus sparepart.', 'error');
            return;
          }
          const id = btn.getAttribute('data-bkl-del-part');
          API.updateTenant(tenant.id, (t) => {
            t.data.parts = (t.data.parts || []).filter((p) => p.id !== id);
          });
          UI.toast('Sparepart dihapus.', 'warning');
          if (onRefresh) onRefresh();
        });
      });

      container.querySelectorAll('[data-bkl-del-svc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin menghapus jasa servis.', 'error');
            return;
          }
          const id = btn.getAttribute('data-bkl-del-svc');
          API.updateTenant(tenant.id, (t) => {
            t.data.services = (t.data.services || []).filter((s) => s.id !== id);
          });
          UI.toast('Jasa servis dihapus.', 'warning');
          if (onRefresh) onRefresh();
        });
      });
    },
  };

  global.AppBengkel = AppBengkel;
})(window);
