/* ==========================================================================
   mdigi.my.id — app-laundry.js
   Modul Lengkap mdigi Laundry (app_type: 'laundry')
   Fitur: Dashboard Laundry (Omzet Bulan Ini, Berat & Order Hari Ini,
          Piutang Belum Lunas, Cucian Diproses, Chart.js),
          Kasir Timbang & Order Multi-Item (Kiloan desimal & Satuan/Pcs,
          Pilihan Parfum, Estimasi Selesai, Lunas / DP / Bayar Nanti,
          QRIS Dinamis CRC16-CCITT, Auto masuk Arus Kas BKU),
          Papan Tracking Cucian & Pelunasan (Antrean Cuci -> Proses Cuci ->
          Setrika & Packing -> Siap Diambil -> Selesai / Diambil),
          Kabari WA Pelanggan otomatis, Cetak Nota Thermal 58mm & A5,
          serta Manajemen Layanan & Tarif Laundry.
   ========================================================================== */

(function (global) {
  'use strict';

  const LAUNDRY_STATUSES = [
    'Antrean Cuci',
    'Proses Cuci',
    'Setrika & Packing',
    'Siap Diambil',
    'Selesai / Diambil',
  ];

  let DRAFT_TENANT_ID = '';
  const DRAFT_ORDER_ITEMS = [];
  const DRAFT_FORM_STATE = {
    customer_name: '',
    customer_wa: '',
    parfum: '',
    est_date: '',
    notes: '',
    pay_mode: 'lunas',
    payment_method: 'Tunai',
  };

  function resetLaundryDraft(tenantId) {
    DRAFT_TENANT_ID = tenantId || '';
    DRAFT_ORDER_ITEMS.length = 0;
    DRAFT_FORM_STATE.customer_name = '';
    DRAFT_FORM_STATE.customer_wa = '';
    DRAFT_FORM_STATE.parfum = '';
    DRAFT_FORM_STATE.est_date = '';
    DRAFT_FORM_STATE.notes = '';
    DRAFT_FORM_STATE.pay_mode = 'lunas';
    DRAFT_FORM_STATE.payment_method = 'Tunai';
  }

  function formatQtyUnit(qty, unit) {
    const n = Number(qty) || 0;
    const formatted = Number.isInteger(n) ? String(n) : n.toFixed(1);
    return `${formatted} ${unit || 'kg'}`;
  }

  function buildLaundryNoteHtml(tenant, order) {
    const remaining = Math.max(0, Number(order.total) - Number(order.paid));
    const isLunas = remaining <= 0;
    const items = order.items || [];

    const html58 = `
      <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
        ${sanitizeLogoUrl(tenant.settings.logo) ? `<img src="${escapeHtml(sanitizeLogoUrl(tenant.settings.logo))}" alt="Logo" class="w-10 h-10 object-contain mx-auto mb-1" />` : ''}
        <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
        <div class="text-[10px] text-slate-500">WA: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
      </div>
      <div class="text-center font-bold text-[11px] mb-2">NOTA LAUNDRY</div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between"><span>No. Nota</span><span class="font-bold">${escapeHtml(order.order_no)}</span></div>
        <div class="flex justify-between"><span>Masuk</span><span>${formatDateID(order.date)}</span></div>
        <div class="flex justify-between"><span>Est. Selesai</span><span class="font-semibold">${formatDateID(order.est_date)}</span></div>
        <div class="flex justify-between"><span>Pelanggan</span><span class="font-bold">${escapeHtml(order.customer_name)}</span></div>
        <div class="flex justify-between"><span>Parfum</span><span>${escapeHtml(order.parfum || '-')}</span></div>
        <div class="flex justify-between"><span>Status</span><span>${escapeHtml(order.status)}</span></div>
      </div>
      <div class="space-y-1.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        ${items
          .map(
            (it) => `
          <div>
            <div class="font-semibold">${escapeHtml(it.service_name)}</div>
            <div class="flex justify-between text-slate-600">
              <span>${escapeHtml(formatQtyUnit(it.qty, it.unit))} × ${formatRp(it.price)}</span>
              <span class="text-slate-900">${formatRp(it.subtotal)}</span>
            </div>
          </div>`
          )
          .join('')}
        ${order.notes ? `<div class="text-[9px] text-slate-600 pt-1">Catatan: ${escapeHtml(order.notes)}</div>` : ''}
      </div>
      <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between font-bold text-xs"><span>TOTAL</span><span>${formatRp(order.total)}</span></div>
        <div class="flex justify-between"><span>Dibayar (${escapeHtml(order.payment_method || '-')})</span><span>${formatRp(order.paid)}</span></div>
        <div class="flex justify-between font-bold ${isLunas ? 'text-emerald-700' : 'text-amber-700'}">
          <span>${isLunas ? 'STATUS BAYAR' : 'SISA TAGIHAN'}</span>
          <span>${isLunas ? 'LUNAS' : formatRp(remaining)}</span>
        </div>
      </div>
      <div class="text-center text-[10px] text-slate-600">
        <div>Harap tunjukkan nota ini saat pengambilan cucian.</div>
        <div>Klaim luntur/hilang maks. 24 jam setelah diambil.</div>
        <div class="text-[9px] text-slate-400 mt-1">mdigi.my.id · mdigi Laundry</div>
      </div>
    `;

    const htmlA5 = `
      <div class="space-y-4">
        <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
          <div class="flex items-center gap-3">
            ${sanitizeLogoUrl(tenant.settings.logo) ? `<img src="${escapeHtml(sanitizeLogoUrl(tenant.settings.logo))}" alt="Logo" class="w-12 h-12 object-contain" />` : ''}
            <div>
              <div class="font-display font-bold text-lg text-slate-900">${escapeHtml(tenant.name)}</div>
              <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
              <div class="text-xs text-slate-500">WA Laundry: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
            </div>
          </div>
          <div class="text-right">
            <div class="font-display font-bold text-sm">NOTA TERIMA LAUNDRY</div>
            <div class="font-mono text-sm font-bold text-cyan-700">${escapeHtml(order.order_no)}</div>
            <div class="text-xs text-slate-500">Masuk: ${formatDateID(order.date)}</div>
            <div class="text-xs font-semibold text-slate-800">Est. Selesai: ${formatDateID(order.est_date)}</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div>
            <div class="text-slate-500">Pelanggan</div>
            <div class="font-bold text-slate-900 text-sm">${escapeHtml(order.customer_name)}</div>
            <div class="font-mono text-slate-600">+${escapeHtml(normalizePhone(order.customer_wa))}</div>
          </div>
          <div class="text-right">
            <div class="text-slate-500">Parfum &amp; Status Cucian</div>
            <div class="font-bold text-slate-900">${escapeHtml(order.parfum || 'Standar')}</div>
            <div class="text-cyan-700 font-semibold">${escapeHtml(order.status)}</div>
          </div>
        </div>

        <table class="w-full text-xs border border-slate-200">
          <thead class="bg-slate-100 text-slate-600">
            <tr>
              <th class="py-2 px-3 text-left">Layanan Laundry</th>
              <th class="py-2 px-3 text-right">Berat / Qty</th>
              <th class="py-2 px-3 text-right">Harga Satuan</th>
              <th class="py-2 px-3 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            ${items
              .map(
                (it) => `
              <tr>
                <td class="py-2.5 px-3 font-medium text-slate-900">${escapeHtml(it.service_name)}</td>
                <td class="py-2.5 px-3 text-right font-mono">${escapeHtml(formatQtyUnit(it.qty, it.unit))}</td>
                <td class="py-2.5 px-3 text-right font-mono">${formatRp(it.price)}</td>
                <td class="py-2.5 px-3 text-right font-mono font-semibold">${formatRp(it.subtotal)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>

        ${order.notes ? `<div class="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"><strong>Catatan Khusus:</strong> ${escapeHtml(order.notes)}</div>` : ''}

        <div class="flex justify-between items-end pt-2">
          <div class="text-xs text-slate-500 max-w-xs">
            <div class="font-semibold text-slate-700">Rekening Pembayaran:</div>
            <div>${escapeHtml(tenant.settings.bank_account || '-')}</div>
            <div class="mt-1">Harap bawa nota ini saat pengambilan cucian.</div>
          </div>
          <div class="w-56 space-y-1 text-xs border-t border-slate-200 pt-2">
            <div class="flex justify-between font-bold text-sm text-slate-900">
              <span>TOTAL</span>
              <span class="font-mono">${formatRp(order.total)}</span>
            </div>
            <div class="flex justify-between text-slate-600">
              <span>Dibayar (${escapeHtml(order.payment_method || '-')})</span>
              <span class="font-mono">${formatRp(order.paid)}</span>
            </div>
            <div class="flex justify-between font-bold text-sm pt-1 border-t border-slate-200 ${isLunas ? 'text-emerald-700' : 'text-amber-700'}">
              <span>${isLunas ? 'STATUS' : 'SISA BAYAR'}</span>
              <span class="font-mono">${isLunas ? 'LUNAS' : formatRp(remaining)}</span>
            </div>
          </div>
        </div>
      </div>
    `;

    return { '58mm': html58, A5: htmlA5 };
  }

  function buildLaundryWaMessage(tenant, order, isReadyNotif) {
    const remaining = Math.max(0, Number(order.total) - Number(order.paid));
    const itemLines = (order.items || [])
      .map((it) => `• ${it.service_name} (${formatQtyUnit(it.qty, it.unit)}) = ${formatRp(it.subtotal)}`)
      .join('\n');

    if (isReadyNotif) {
      return [
        `Halo Kak *${order.customer_name}*, cucian Anda di *${tenant.name}* sudah *SIAP DIAMBIL*!`,
        '',
        `No. Nota: *${order.order_no}*`,
        `Parfum: ${order.parfum || 'Standar'}`,
        itemLines,
        '',
        `Total: ${formatRp(order.total)}`,
        remaining > 0
          ? `Status Bayar: *Belum Lunas (Sisa ${formatRp(remaining)})*`
          : 'Status Bayar: *LUNAS*',
        remaining > 0 ? `Bisa bayar Tunai / QRIS saat pengambilan atau transfer ke ${tenant.settings.bank_account || '-'}.` : '',
        '',
        `Terima kasih telah menggunakan *${tenant.name}*!`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    return [
      `Nota Laundry *${tenant.name}*`,
      `No: *${order.order_no}* · Masuk: ${formatDateID(order.date)}`,
      `Pelanggan: ${order.customer_name}`,
      `Estimasi Selesai: *${formatDateID(order.est_date)}*`,
      `Parfum: ${order.parfum || 'Standar'}`,
      '',
      itemLines,
      '',
      `Total: *${formatRp(order.total)}*`,
      `Dibayar: ${formatRp(order.paid)} (${order.payment_method || '-'})`,
      remaining > 0 ? `Sisa Tagihan: *${formatRp(remaining)}*` : 'Status: *LUNAS*',
      '',
      'Terima kasih, kami akan mengabari via WA saat cucian selesai & siap diambil.',
    ].join('\n');
  }

  const AppLaundry = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: role === 'operator' ? 'Ringkasan Order' : 'Dashboard Laundry', icon: 'layout-dashboard' },
        { id: 'kasir', label: 'Kasir Timbang & Order', icon: 'scale' },
        { id: 'tracking', label: role === 'operator' ? 'Antrean & Tracking Cucian' : 'Tracking & Pelunasan', icon: 'washing-machine' },
        { id: 'layanan', label: 'Daftar Layanan & Tarif', icon: 'sparkles' },
        { id: 'aruskas', label: 'Arus Kas / BKU', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan Laundry', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('laundry', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    render(container, tenant, { activeTab, role, onRefresh }) {
      const isOperator = role === 'operator';
      const readOnly = !API.hasPermission('laundry', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'dashboard';

      if (tab === 'dashboard') {
        this.renderDashboard(container, tenant, { isOperator, onRefresh });
      } else if (tab === 'kasir') {
        this.renderKasirView(container, tenant, { onRefresh });
      } else if (tab === 'tracking') {
        this.renderTrackingView(container, tenant, { isOperator, onRefresh });
      } else if (tab === 'layanan') {
        this.renderLayananView(container, tenant, { onRefresh });
      } else if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate: onRefresh });
      } else if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate: onRefresh });
      }
    },

    /* ---------------- 1. DASHBOARD LAUNDRY ---------------- */
    renderDashboard(container, tenant, { isOperator }) {
      const orders = (tenant.data.orders || []).filter((o) => !o.voided);
      const today = todayISO();
      const thisMonth = currentMonthISO();

      const omzetBulan = orders.filter((o) => (o.date || '').startsWith(thisMonth)).reduce((s, o) => s + Number(o.total), 0);
      const monthCashIn = (tenant.cashflow || []).filter((c) => c.type === 'in' && (c.date || '').startsWith(thisMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthCashOut = (tenant.cashflow || []).filter((c) => c.type === 'out' && (c.date || '').startsWith(thisMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthNetCash = monthCashIn - monthCashOut;
      const ordersToday = orders.filter((o) => o.date === today);
      const totalKgToday = ordersToday.reduce(
        (s, o) => s + (o.items || []).filter((i) => i.unit === 'kg').reduce((k, i) => k + Number(i.qty || 0), 0),
        0
      );
      const totalPiutang = orders.reduce((s, o) => s + Math.max(0, Number(o.total) - Number(o.paid)), 0);
      const activeOrders = orders.filter((o) => o.status !== 'Selesai / Diambil');
      const readyCount = orders.filter((o) => o.status === 'Siap Diambil').length;
      const countByStatus = LAUNDRY_STATUSES.map((st) => orders.filter((o) => o.status === st).length);

      const unpaidOrdersCount = orders.filter((o) => Number(o.total) - Number(o.paid) > 0).length;
      const activeListHtml =
        activeOrders.length === 0
          ? ''
          : activeOrders
              .slice(0, 6)
              .map((o) => {
                const rem = Math.max(0, Number(o.total) - Number(o.paid));
                return `
                  <div class="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <div class="min-w-0">
                      <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(o.customer_name)} <span class="font-mono text-xs text-slate-400 font-normal">· ${escapeHtml(o.order_no)}</span></div>
                      <div class="text-xs text-slate-500 truncate">${escapeHtml(o.status)} · ${(o.items || []).map((i) => `${escapeHtml(i.service_name)} (${formatQtyUnit(i.qty, i.unit)})`).join(', ')}</div>
                    </div>
                    <div class="text-right shrink-0 flex items-center gap-2.5">
                      <span class="font-mono text-xs font-bold tabular-nums ${rem > 0 ? 'text-amber-600' : 'text-emerald-700'}">${rem > 0 ? formatRp(rem) : 'LUNAS'}</span>
                      <button type="button" data-dash-wa="${o.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors">
                        <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                      </button>
                    </div>
                  </div>`;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Laundry — ${tenant.name}`,
        subtitle: `${activeOrders.length} cucian aktif · ${totalKgToday.toFixed(1)} kg masuk hari ini`,
        primaryAction: !isOperator ? { id: 'lnd-goto-kasir', label: 'Terima Cucian', icon: 'plus', tab: 'kasir' } : null,
        todoTitle: 'Status Cucian Hari Ini',
        todos: [
          { label: 'Sedang Diproses', value: activeOrders.length, tone: activeOrders.length > 0 ? 'cyan' : 'neutral', tab: 'tracking', hint: 'Cuci & setrika' },
          { label: 'Siap Diambil', value: readyCount, tone: readyCount > 0 ? 'emerald' : 'neutral', tab: 'tracking', hint: 'Kabari via WA' },
          { label: 'Menunggu Pelunasan', value: unpaidOrdersCount, tone: unpaidOrdersCount > 0 ? 'amber' : 'emerald', tab: 'tracking', hint: formatRp(totalPiutang) },
          { label: 'Masuk Hari Ini', value: `${ordersToday.length} Nota`, tone: 'neutral', tab: 'kasir', hint: `${totalKgToday.toFixed(1)} kg` },
        ],
        shortcuts: !isOperator
          ? [
              { label: 'Terima Cucian', sub: 'Timbang & Nota', icon: 'scale', tab: 'kasir', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Tracking Cuci', sub: `${activeOrders.length} aktif`, icon: 'list-checks', tab: 'tracking', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Tarif Layanan', sub: 'Kiloan & Satuan', icon: 'tags', tab: 'layanan', accent: 'bg-slate-100 text-slate-700' },
              { label: 'Arus Kas', sub: 'Kas & Pengeluaran', icon: 'wallet', tab: 'aruskas', accent: 'bg-amber-50 text-amber-700' },
            ]
          : [],
        kpis: [
          { label: 'Omzet Bulan Ini', value: formatRp(omzetBulan), sub: `${orders.length} nota · ${totalKgToday.toFixed(1)} kg hari ini`, tone: 'neutral' },
          {
            label: monthNetCash < 0 ? 'Rugi Kas Bulan Ini (Minus)' : 'Laba Kas Bulan Ini',
            value: formatSignedRp(monthNetCash),
            sub: `Masuk ${formatRp(monthCashIn)} · Keluar ${formatRp(monthCashOut)}`,
            tone: monthNetCash < 0 ? 'rose' : 'emerald',
          },
          { label: 'Piutang Belum Lunas', value: formatRp(totalPiutang), sub: `${unpaidOrdersCount} nota menunggu lunas`, tone: totalPiutang > 0 ? 'amber' : 'emerald' },
          { label: 'Cucian Siap Diambil', value: `${readyCount} Nota`, sub: `${activeOrders.length} total dalam proses`, tone: readyCount > 0 ? 'emerald' : 'neutral' },
        ],
        chart: {
          id: 'lnd-status-chart',
          title: 'Distribusi Status Antrean Cucian',
          subtitle: 'Jumlah nota dari timbangan hingga selesai diambil',
        },
        list: {
          title: 'Cucian Aktif & Siap Diambil',
          subtitle: 'Klik WA untuk kabari pelanggan',
          actionLabel: 'Buka Tracking →',
          actionTab: 'tracking',
          emptyText: 'Semua cucian sudah selesai diambil.',
          bodyHtml: activeListHtml,
        },
      });

      refreshIcons();

      ChartRegistry.register('lnd-status-chart', {
        type: 'bar',
        data: {
          labels: ['Antrean', 'Cuci', 'Setrika', 'Siap Ambil', 'Selesai'],
          datasets: [
            {
              label: 'Jumlah Nota',
              data: countByStatus,
              backgroundColor: ['#94a3b8', '#06b6d4', '#0284c7', '#f59e0b', '#10b981'],
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true, ticks: { stepSize: 1, precision: 0 } },
            x: { grid: { display: false } },
          },
        },
      });

      const gotoKasir = document.getElementById('lnd-goto-kasir');
      if (gotoKasir) {
        gotoKasir.addEventListener('click', () => {
          if (window.BukasApp) window.BukasApp.setActiveTab('kasir');
        });
      }
      const gotoTrack = document.getElementById('lnd-goto-tracking');
      if (gotoTrack) {
        gotoTrack.addEventListener('click', () => {
          if (window.BukasApp) window.BukasApp.setActiveTab('tracking');
        });
      }

      container.querySelectorAll('[data-dash-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const order = orders.find((x) => x.id === btn.getAttribute('data-dash-wa'));
          if (!order) return;
          UI.openWaModal({
            phone: order.customer_wa,
            recipientName: order.customer_name,
            title: `Kabari Cucian #${order.order_no}`,
            message: buildLaundryWaMessage(tenant, order, order.status === 'Siap Diambil'),
          });
        });
      });
    },

    /* ---------------- 2. KASIR TIMBANG & ORDER LAUNDRY ---------------- */
    renderKasirView(container, tenant, { onRefresh }) {
      const services = tenant.data.services || [];
      const parfums = tenant.data.parfums || ['Sakura Fresh', 'Downy Mistique', 'Ocean Breeze', 'Lavender Soft', 'Tanpa Parfum'];

      if (DRAFT_TENANT_ID !== tenant.id) {
        resetLaundryDraft(tenant.id);
      }

      if (DRAFT_ORDER_ITEMS.length === 0 && services.length > 0) {
        DRAFT_ORDER_ITEMS.push({
          service_id: services[0].id,
          service_name: services[0].name,
          unit: services[0].unit,
          price: Number(services[0].price),
          qty: services[0].unit === 'kg' ? 3.5 : 1,
          subtotal: Math.round((services[0].unit === 'kg' ? 3.5 : 1) * Number(services[0].price)),
        });
      }

      const estDefault = new Date();
      estDefault.setDate(estDefault.getDate() + 2);
      const estDefaultISO = estDefault.toISOString().slice(0, 10);

      const syncFormDraftFromDOM = () => {
        const form = document.getElementById('lnd-order-form');
        if (!form) return;
        const fd = new FormData(form);
        DRAFT_FORM_STATE.customer_name = String(fd.get('customer_name') || '');
        DRAFT_FORM_STATE.customer_wa = String(fd.get('customer_wa') || '');
        DRAFT_FORM_STATE.parfum = String(fd.get('parfum') || '');
        DRAFT_FORM_STATE.est_date = String(fd.get('est_date') || '');
        DRAFT_FORM_STATE.notes = String(fd.get('notes') || '');
        DRAFT_FORM_STATE.pay_mode = String(fd.get('pay_mode') || 'lunas');
        DRAFT_FORM_STATE.payment_method = String(fd.get('payment_method') || 'Tunai');
      };

      const renderForm = () => {
        const grandTotal = DRAFT_ORDER_ITEMS.reduce((s, it) => s + Number(it.subtotal), 0);
        const curParfum = DRAFT_FORM_STATE.parfum || parfums[0] || '';
        const curEst = DRAFT_FORM_STATE.est_date || estDefaultISO;
        const curPayMode = DRAFT_FORM_STATE.pay_mode || 'lunas';
        const curPayMethod = DRAFT_FORM_STATE.payment_method || 'Tunai';

        container.innerHTML = `
          <div class="space-y-6">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Kasir Timbang &amp; Order Laundry</h2>
              <p class="text-sm text-slate-500 mt-0.5">Gabungkan cucian kiloan (desimal) dan satuan (bed cover, sepatu, jas) dalam satu nota. Pembayaran langsung masuk Arus Kas BKU.</p>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <!-- Kiri: Tambah Item Cucian -->
              <div class="lg:col-span-7 space-y-5">
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h3 class="font-display font-bold text-sm text-slate-900">1. Tambah Item Cucian ke Nota</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div class="sm:col-span-6">
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Layanan</label>
                      <select id="lnd-add-service" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                        ${services
                          .map(
                            (sv) =>
                              `<option value="${sv.id}">${escapeHtml(sv.name)} — ${formatRp(sv.price)}/${escapeHtml(sv.unit)}</option>`
                          )
                          .join('')}
                      </select>
                    </div>
                    <div class="sm:col-span-3">
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Berat / Qty</label>
                      <input type="number" id="lnd-add-qty" step="0.1" min="0.5" value="3.0" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                    </div>
                    <div class="sm:col-span-3">
                      <button type="button" id="lnd-add-item-btn" class="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap">
                        <i data-lucide="plus" class="w-4 h-4"></i> Tambah
                      </button>
                    </div>
                  </div>

                  <!-- Daftar Item di Keranjang Nota -->
                  <div class="border border-slate-200 rounded-xl overflow-hidden">
                    <div class="overflow-x-auto">
                    <table class="w-full min-w-[420px] text-left text-xs">
                      <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                        <tr>
                          <th class="py-2.5 px-3">Layanan</th>
                          <th class="py-2.5 px-3 text-right">Berat / Qty</th>
                          <th class="py-2.5 px-3 text-right">Subtotal</th>
                          <th class="py-2.5 px-3 text-right"></th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-100">
                        ${
                          DRAFT_ORDER_ITEMS.length === 0
                            ? `<tr><td colspan="4" class="py-6 text-center text-slate-400">Belum ada item cucian ditambahkan.</td></tr>`
                            : DRAFT_ORDER_ITEMS.map(
                                (it, idx) => `
                              <tr>
                                <td class="py-2.5 px-3 font-semibold text-slate-900">
                                  ${escapeHtml(it.service_name)}
                                  <div class="text-[11px] font-normal text-slate-500 font-mono">${formatRp(it.price)}/${escapeHtml(it.unit)}</div>
                                </td>
                                <td class="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">${escapeHtml(formatQtyUnit(it.qty, it.unit))}</td>
                                <td class="py-2.5 px-3 text-right font-mono font-bold text-slate-900">${formatRp(it.subtotal)}</td>
                                <td class="py-2.5 px-3 text-right">
                                  <button type="button" data-remove-draft="${idx}" class="p-1 rounded text-rose-500 hover:bg-rose-50" aria-label="Hapus item">
                                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                                  </button>
                                </td>
                              </tr>`
                              ).join('')
                        }
                      </tbody>
                    </table>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Kanan: Data Pelanggan & Pembayaran -->
              <form id="lnd-order-form" class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <h3 class="font-display font-bold text-sm text-slate-900">2. Data Pelanggan &amp; Pembayaran</h3>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Pelanggan</label>
                    <input type="text" name="customer_name" required value="${escapeHtml(DRAFT_FORM_STATE.customer_name)}" placeholder="Contoh: Ibu Rina" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. WA Pelanggan</label>
                    <input type="tel" name="customer_wa" required value="${escapeHtml(DRAFT_FORM_STATE.customer_wa)}" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Pilihan Parfum</label>
                    <select name="parfum" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                      ${parfums.map((p) => `<option value="${escapeHtml(p)}" ${p === curParfum ? 'selected' : ''}>${escapeHtml(p)}</option>`).join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Estimasi Selesai</label>
                    <input type="date" name="est_date" value="${escapeHtml(curEst)}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Catatan Khusus Cucian (Opsional)</label>
                  <input type="text" name="notes" value="${escapeHtml(DRAFT_FORM_STATE.notes)}" placeholder="Misal: Pisahkan baju putih, lipat rapi tanpa hanger" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>

                <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-semibold text-slate-600">Total Tagihan Nota</span>
                    <span class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">${formatRp(grandTotal)}</span>
                  </div>

                  <div class="grid grid-cols-3 gap-2 text-xs">
                    <label class="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white cursor-pointer has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800 font-semibold">
                      <input type="radio" name="pay_mode" value="lunas" ${curPayMode === 'lunas' ? 'checked' : ''} class="sr-only" />
                      Lunas
                    </label>
                    <label class="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white cursor-pointer has-[:checked]:border-amber-500 has-[:checked]:bg-amber-50 has-[:checked]:text-amber-800 font-semibold">
                      <input type="radio" name="pay_mode" value="dp" ${curPayMode === 'dp' ? 'checked' : ''} class="sr-only" />
                      Bayar DP
                    </label>
                    <label class="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white cursor-pointer has-[:checked]:border-slate-800 has-[:checked]:bg-slate-900 has-[:checked]:text-white font-semibold">
                      <input type="radio" name="pay_mode" value="nanti" ${curPayMode === 'nanti' ? 'checked' : ''} class="sr-only" />
                      Bayar Nanti
                    </label>
                  </div>

                  <div id="lnd-dp-wrap" class="${curPayMode === 'dp' ? '' : 'hidden'} space-y-1.5">
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal DP Dibayar (Rp)</label>
                    <input type="number" name="dp_amount" id="lnd-dp-input" min="0" max="${grandTotal}" value="${Math.round(grandTotal / 2)}" ${curPayMode !== 'dp' ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono" />
                    <div class="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                      <span>Dibayar DP: <strong id="lnd-dp-paid" class="font-mono text-emerald-700">${formatRp(Math.round(grandTotal / 2))}</strong></span>
                      <span>Sisa Tagihan: <strong id="lnd-dp-remaining" class="font-mono text-amber-700">${formatRp(Math.max(0, grandTotal - Math.round(grandTotal / 2)))}</strong></span>
                    </div>
                  </div>

                  <div id="lnd-method-wrap" class="${curPayMode === 'nanti' ? 'hidden' : ''}">
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Metode Pembayaran</label>
                    <select name="payment_method" id="lnd-method-select" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm">
                      <option value="Tunai" ${curPayMethod === 'Tunai' ? 'selected' : ''}>Tunai</option>
                      <option value="QRIS" ${curPayMethod === 'QRIS' ? 'selected' : ''}>QRIS Dinamis (0% Potongan)</option>
                      <option value="Transfer" ${curPayMethod === 'Transfer' ? 'selected' : ''}>Transfer Bank</option>
                    </select>
                  </div>
                </div>

                <button type="submit" class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                  <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                  Simpan Nota &amp; Cetak Struk 58mm
                </button>
              </form>
            </div>
          </div>
        `;

        refreshIcons();

        document.getElementById('lnd-add-item-btn').addEventListener('click', () => {
          syncFormDraftFromDOM();
          const svId = document.getElementById('lnd-add-service').value;
          const qty = Number(document.getElementById('lnd-add-qty').value) || 0;
          const sv = services.find((x) => x.id === svId);
          if (!sv || qty <= 0) {
            UI.toast('Pilih layanan dan masukkan berat/jumlah yang valid.', 'error');
            return;
          }
          DRAFT_ORDER_ITEMS.push({
            service_id: sv.id,
            service_name: sv.name,
            unit: sv.unit,
            price: Number(sv.price),
            qty,
            subtotal: Math.round(qty * Number(sv.price)),
          });
          renderForm();
        });

        container.querySelectorAll('[data-remove-draft]').forEach((btn) => {
          btn.addEventListener('click', () => {
            syncFormDraftFromDOM();
            const idx = Number(btn.getAttribute('data-remove-draft'));
            DRAFT_ORDER_ITEMS.splice(idx, 1);
            renderForm();
          });
        });

        const dpWrap = document.getElementById('lnd-dp-wrap');
        const dpInput = document.getElementById('lnd-dp-input');
        const methodWrap = document.getElementById('lnd-method-wrap');
        const updateLaundryDpPreview = () => {
          if (!dpInput) return;
          const rawDp = Number.isFinite(Number(dpInput.value)) ? Math.round(Number(dpInput.value)) : 0;
          const clamped = Math.min(grandTotal, Math.max(0, rawDp));
          const rem = Math.max(0, grandTotal - clamped);
          const paidEl = document.getElementById('lnd-dp-paid');
          const remEl = document.getElementById('lnd-dp-remaining');
          if (paidEl) paidEl.textContent = formatRp(clamped);
          if (remEl) remEl.textContent = formatRp(rem);
        };
        if (dpInput) {
          dpInput.addEventListener('input', updateLaundryDpPreview);
          updateLaundryDpPreview();
        }
        container.querySelectorAll('input[name="pay_mode"]').forEach((r) => {
          r.addEventListener('change', () => {
            DRAFT_FORM_STATE.pay_mode = r.value;
            dpWrap.classList.toggle('hidden', r.value !== 'dp');
            if (dpInput) dpInput.disabled = r.value !== 'dp';
            methodWrap.classList.toggle('hidden', r.value === 'nanti');
            if (r.value === 'dp') updateLaundryDpPreview();
          });
        });

        document.getElementById('lnd-order-form').addEventListener('submit', (e) => {
          e.preventDefault();
          if (DRAFT_ORDER_ITEMS.length === 0) {
            UI.toast('Tambahkan minimal 1 layanan cucian terlebih dahulu.', 'error');
            return;
          }
          const fd = new FormData(e.target);
          const payMode = String(fd.get('pay_mode') || 'lunas');
          const method = payMode === 'nanti' ? 'Bayar Nanti' : String(fd.get('payment_method') || 'Tunai');
          const total = DRAFT_ORDER_ITEMS.reduce((s, it) => s + Number(it.subtotal), 0);
          let paid = total;
          if (payMode === 'dp') {
            paid = Math.min(total, Math.max(0, Number(fd.get('dp_amount')) || 0));
          } else if (payMode === 'nanti') {
            paid = 0;
          }

          const orderNo = 'LND-' + String((tenant.data.orders || []).length + 1).padStart(3, '0');
          const newOrder = {
            id: 'lnd-ord-' + Date.now(),
            order_no: orderNo,
            date: todayISO(),
            est_date: String(fd.get('est_date') || estDefaultISO),
            customer_name: String(fd.get('customer_name') || '').trim(),
            customer_wa: normalizePhone(fd.get('customer_wa')),
            parfum: String(fd.get('parfum') || 'Sakura Fresh'),
            notes: String(fd.get('notes') || '').trim(),
            items: DRAFT_ORDER_ITEMS.map((x) => Object.assign({}, x)),
            total,
            paid,
            payment_method: method,
            status: 'Antrean Cuci',
          };

          const commitOrder = () => {
            API.updateTenant(tenant.id, (t) => {
              t.data.orders.unshift(newOrder);
            });
            if (newOrder.paid > 0) {
              API.addCashflow(tenant.id, {
                date: newOrder.date,
                type: 'in',
                category: newOrder.paid >= newOrder.total ? 'Pendapatan Laundry' : 'DP Laundry',
                description: `${newOrder.paid >= newOrder.total ? 'Lunas' : 'DP'} Nota #${newOrder.order_no} - ${newOrder.customer_name}`,
                amount: newOrder.paid,
                ref: newOrder.order_no,
              });
            }
            resetLaundryDraft(tenant.id);
            const latestTenant = API.getTenant(tenant.id);
            UI.toast(`Nota Laundry #${newOrder.order_no} tersimpan${newOrder.paid > 0 ? ' & tercatat ke Arus Kas.' : '.'}`, 'success');
            UI.openPrintModal({
              title: `Nota Laundry #${newOrder.order_no}`,
              paper: '58mm',
              htmlByPaper: buildLaundryNoteHtml(latestTenant, newOrder),
              waPhone: newOrder.customer_wa,
              waName: newOrder.customer_name,
              waSummary: buildLaundryWaMessage(latestTenant, newOrder, false),
            });
            if (onRefresh) onRefresh();
          };

          if (method === 'QRIS' && paid > 0) {
            UI.openQrisModal({
              title: `QRIS Dinamis Nota #${orderNo}`,
              subtitle: `${newOrder.customer_name} · ${payMode === 'dp' ? 'Uang Muka (DP)' : 'Pelunasan'}`,
              merchantName: tenant.name,
              staticQris: tenant.settings.qris_static,
              amount: paid,
              waPhone: newOrder.customer_wa,
              waName: newOrder.customer_name,
              waMessage: buildLaundryWaMessage(tenant, newOrder, false),
              onConfirmPaid: commitOrder,
            });
          } else {
            commitOrder();
          }
        });
      };

      renderForm();
    },

    /* ---------------- 3. PAPAN TRACKING CUCIAN & PELUNASAN ---------------- */
    renderTrackingView(container, tenant, { isOperator, onRefresh }) {
      const orders = tenant.data.orders || [];
      let statusFilter = 'Semua';
      let query = '';

      const renderList = () => {
        const filtered = orders.filter((o) => {
          const matchSt = statusFilter === 'Semua' || o.status === statusFilter;
          const q = query.trim().toLowerCase();
          const matchQ =
            !q ||
            (o.order_no || '').toLowerCase().includes(q) ||
            (o.customer_name || '').toLowerCase().includes(q);
          return matchSt && matchQ;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-xl font-bold text-slate-900">Tracking Cucian &amp; Pelunasan</h2>
                <p class="text-sm text-slate-500 mt-0.5">Ubah progres cucian 1-klik, lunasi sisa tagihan via Tunai/QRIS Dinamis, dan kabari pelanggan ke WhatsApp.</p>
              </div>
              <div class="w-full sm:w-64">
                <input type="search" id="lnd-track-search" value="${escapeHtml(query)}" placeholder="Cari No. Nota / Pelanggan..." class="w-full px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
            </div>

            <!-- Filter Status -->
            <div class="flex flex-wrap items-center gap-2">
              ${['Semua'].concat(LAUNDRY_STATUSES)
                .map((st) => {
                  const count = st === 'Semua' ? orders.length : orders.filter((o) => o.status === st).length;
                  const active = statusFilter === st;
                  return `
                    <button type="button" data-lnd-filter="${escapeHtml(st)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }">
                      ${escapeHtml(st)} <span class="font-mono opacity-75">(${count})</span>
                    </button>
                  `;
                })
                .join('')}
            </div>

            <!-- Kartu Order -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
              ${
                filtered.length === 0
                  ? `<div class="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">Tidak ada nota cucian pada filter ini.</div>`
                  : filtered
                      .map((o) => {
                        const remaining = Math.max(0, Number(o.total) - Number(o.paid));
                        const isLunas = remaining <= 0;
                        const isVoid = Boolean(o.voided);
                        const curIdx = LAUNDRY_STATUSES.indexOf(o.status);
                        const nextStatus = curIdx >= 0 && curIdx < LAUNDRY_STATUSES.length - 1 ? LAUNDRY_STATUSES[curIdx + 1] : null;
                        const badgeClass = isVoid
                          ? 'text-rose-700 bg-rose-50 border-rose-200'
                          : o.status === 'Selesai / Diambil'
                          ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                          : o.status === 'Siap Diambil'
                          ? 'text-amber-800 bg-amber-50 border-amber-300'
                          : 'text-cyan-700 bg-cyan-50 border-cyan-200';

                        return `
                          <div class="bg-white rounded-xl border ${isVoid ? 'border-rose-200 bg-slate-50/70 opacity-75' : 'border-slate-200'} p-5 flex flex-col justify-between gap-4">
                            <div class="space-y-3">
                              <div class="flex items-start justify-between gap-3">
                                <div>
                                  <div class="flex items-center gap-2 flex-wrap">
                                    <span class="font-mono text-xs font-bold ${isVoid ? 'line-through text-slate-400' : 'text-cyan-700'}">${escapeHtml(o.order_no)}</span>
                                    <span class="text-slate-300">·</span>
                                    <span class="font-display font-bold text-base text-slate-900">${escapeHtml(o.customer_name)}</span>
                                  </div>
                                  <div class="text-xs text-slate-500 mt-0.5">
                                    Masuk ${formatDateID(o.date)} · Est. Selesai <strong class="text-slate-700">${formatDateID(o.est_date)}</strong> · Parfum ${escapeHtml(o.parfum || '-')}
                                  </div>
                                  ${isVoid && o.void_reason ? `<div class="text-[11px] text-rose-600 mt-0.5">Alasan Batal: ${escapeHtml(o.void_reason)}</div>` : ''}
                                </div>
                                <span class="px-2.5 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap shrink-0 ${badgeClass}">${isVoid ? 'VOID / BATAL' : escapeHtml(o.status)}</span>
                              </div>

                              <div class="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-1 text-xs">
                                ${(o.items || [])
                                  .map(
                                    (it) => `
                                  <div class="flex justify-between gap-2">
                                    <span class="text-slate-700 font-medium">${escapeHtml(it.service_name)} <span class="font-mono text-slate-500">(${escapeHtml(formatQtyUnit(it.qty, it.unit))})</span></span>
                                    <span class="font-mono font-semibold text-slate-900">${formatRp(it.subtotal)}</span>
                                  </div>`
                                  )
                                  .join('')}
                                ${o.notes ? `<div class="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">Catatan: ${escapeHtml(o.notes)}</div>` : ''}
                              </div>

                              <div class="flex items-center justify-between text-xs pt-1 ${isVoid ? 'line-through text-slate-400' : ''}">
                                <div>
                                  <span class="text-slate-500">Total:</span>
                                  <span class="font-mono font-bold text-slate-900 ml-1">${formatRp(o.total)}</span>
                                  <span class="text-slate-400 mx-1">·</span>
                                  <span class="text-slate-500">Dibayar:</span>
                                  <span class="font-mono font-semibold text-slate-700 ml-1">${formatRp(o.paid)}</span>
                                </div>
                                <div class="font-mono font-bold ${isVoid ? 'text-rose-600' : isLunas ? 'text-emerald-700' : 'text-amber-600'}">
                                  ${isVoid ? 'BATAL' : isLunas ? 'LUNAS' : 'Sisa ' + formatRp(remaining)}
                                </div>
                              </div>
                            </div>

                            <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                              ${
                                !isVoid && nextStatus
                                  ? `<button type="button" data-lnd-advance="${o.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap">
                                      <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                                      ${escapeHtml(nextStatus)}
                                    </button>`
                                  : ''
                              }
                              ${
                                !isVoid && !isLunas && !isOperator
                                  ? `<button type="button" data-lnd-settle-cash="${o.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                                      <i data-lucide="banknote" class="w-3.5 h-3.5"></i> Lunasi Tunai
                                    </button>
                                    <button type="button" data-lnd-settle-qris="${o.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs font-semibold hover:bg-cyan-100 whitespace-nowrap">
                                      <i data-lucide="qr-code" class="w-3.5 h-3.5"></i> QRIS Sisa
                                    </button>`
                                  : ''
                              }
                              <button type="button" data-lnd-wa="${o.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 whitespace-nowrap">
                                <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> Kabari WA
                              </button>
                              <button type="button" data-lnd-print="${o.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
                                <i data-lucide="printer" class="w-3.5 h-3.5"></i> Nota
                              </button>
                              ${
                                !isVoid && !isOperator
                                  ? `<button type="button" data-lnd-void="${o.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 whitespace-nowrap">
                                      <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Retur
                                    </button>`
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

        const searchEl = document.getElementById('lnd-track-search');
        if (searchEl) {
          searchEl.addEventListener('input', () => {
            query = searchEl.value;
            renderList();
            const again = document.getElementById('lnd-track-search');
            if (again) {
              again.focus();
              again.setSelectionRange(again.value.length, again.value.length);
            }
          });
        }

        container.querySelectorAll('[data-lnd-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            statusFilter = btn.getAttribute('data-lnd-filter');
            renderList();
          });
        });

        container.querySelectorAll('[data-lnd-advance]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-lnd-advance');
            let nextLabel = '';
            API.updateTenant(tenant.id, (t) => {
              const ord = t.data.orders.find((x) => x.id === id);
              if (!ord) return;
              const idx = LAUNDRY_STATUSES.indexOf(ord.status);
              if (idx >= 0 && idx < LAUNDRY_STATUSES.length - 1) {
                ord.status = LAUNDRY_STATUSES[idx + 1];
                nextLabel = ord.status;
              }
            });
            UI.toast(`Status cucian diperbarui ke "${nextLabel}".`, 'success');
            if (onRefresh) onRefresh();
          });
        });

        const settleOrder = (orderId, method) => {
          const ord = orders.find((x) => x.id === orderId);
          if (!ord) return;
          const rem = Math.max(0, Number(ord.total) - Number(ord.paid));
          if (rem <= 0) return;

          const finalizeSettle = () => {
            API.updateTenant(tenant.id, (t) => {
              const target = t.data.orders.find((x) => x.id === orderId);
              if (!target) return;
              target.paid = target.total;
              target.payment_method = method;
            });
            API.addCashflow(tenant.id, {
              date: todayISO(),
              type: 'in',
              category: 'Pelunasan Laundry',
              description: `Pelunasan Nota #${ord.order_no} - ${ord.customer_name} (${method})`,
              amount: rem,
              ref: ord.order_no,
            });
            UI.toast(`Pelunasan ${formatRp(rem)} berhasil & otomatis masuk Arus Kas BKU.`, 'success');
            if (onRefresh) onRefresh();
          };

          if (method === 'QRIS') {
            UI.openQrisModal({
              title: `QRIS Pelunasan #${ord.order_no}`,
              subtitle: `Sisa tagihan ${ord.customer_name}`,
              merchantName: tenant.name,
              staticQris: tenant.settings.qris_static,
              amount: rem,
              waPhone: ord.customer_wa,
              waName: ord.customer_name,
              waMessage: buildLaundryWaMessage(tenant, ord, true),
              onConfirmPaid: finalizeSettle,
            });
          } else {
            finalizeSettle();
          }
        };

        container.querySelectorAll('[data-lnd-settle-cash]').forEach((btn) => {
          btn.addEventListener('click', () => settleOrder(btn.getAttribute('data-lnd-settle-cash'), 'Tunai'));
        });
        container.querySelectorAll('[data-lnd-settle-qris]').forEach((btn) => {
          btn.addEventListener('click', () => settleOrder(btn.getAttribute('data-lnd-settle-qris'), 'QRIS'));
        });

        container.querySelectorAll('[data-lnd-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const ord = orders.find((x) => x.id === btn.getAttribute('data-lnd-wa'));
            if (!ord) return;
            UI.openWaModal({
              phone: ord.customer_wa,
              recipientName: ord.customer_name,
              title: `Kabari Pelanggan #${ord.order_no}`,
              message: buildLaundryWaMessage(tenant, ord, ord.status === 'Siap Diambil' || ord.status === 'Selesai / Diambil'),
            });
          });
        });

        container.querySelectorAll('[data-lnd-print]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const ord = orders.find((x) => x.id === btn.getAttribute('data-lnd-print'));
            if (!ord) return;
            UI.openPrintModal({
              title: `Nota Laundry #${ord.order_no}`,
              paper: '58mm',
              htmlByPaper: buildLaundryNoteHtml(tenant, ord),
              waPhone: ord.customer_wa,
              waName: ord.customer_name,
              waSummary: buildLaundryWaMessage(tenant, ord, ord.status === 'Siap Diambil'),
            });
          });
        });

        container.querySelectorAll('[data-lnd-void]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (isOperator) return;
            const ord = orders.find((x) => x.id === btn.getAttribute('data-lnd-void'));
            if (!ord || ord.voided) return;
            if (window.EnterpriseSuite && typeof window.EnterpriseSuite.openVoidModal === 'function') {
              window.EnterpriseSuite.openVoidModal(tenant.id, {
                sourceType: 'laundry',
                recordId: ord.id,
                refNo: ord.order_no,
                amount: Number(ord.paid || 0),
                onDone: () => {
                  if (onRefresh) onRefresh();
                },
              });
            }
          });
        });
      };

      renderList();
    },

    /* ---------------- 4. DAFTAR LAYANAN & TARIF LAUNDRY ---------------- */
    renderLayananView(container, tenant, { onRefresh }) {
      const services = tenant.data.services || [];

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Daftar Layanan &amp; Tarif Laundry</h2>
              <p class="text-sm text-slate-500 mt-0.5">Atur tarif cuci kiloan, express, satuan bed cover, sepatu, hingga dry clean.</p>
            </div>
            <button type="button" id="lnd-add-service-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0">
              <i data-lucide="plus" class="w-4 h-4"></i>
              Tambah Layanan
            </button>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th class="py-3.5 px-5">Nama Layanan</th>
                    <th class="py-3.5 px-4">Satuan</th>
                    <th class="py-3.5 px-4">Estimasi</th>
                    <th class="py-3.5 px-4 text-right">Tarif</th>
                    <th class="py-3.5 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${services
                    .map(
                      (sv) => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-3.5 px-5 font-semibold text-slate-900">${escapeHtml(sv.name)}</td>
                      <td class="py-3.5 px-4 font-mono text-xs text-slate-600">per ${escapeHtml(sv.unit)}</td>
                      <td class="py-3.5 px-4 text-xs text-slate-600">${escapeHtml(sv.est_label || '2 Hari')}</td>
                      <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">${formatRp(sv.price)}</td>
                      <td class="py-3.5 px-5 text-right whitespace-nowrap">
                        <button type="button" data-del-service="${sv.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100">
                          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Hapus
                        </button>
                      </td>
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

      document.getElementById('lnd-add-service-btn').addEventListener('click', () => {
        UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Tambah Layanan Laundry</h3>
              <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="lnd-service-form" class="p-6 space-y-4">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Layanan</label>
                <input type="text" name="name" required placeholder="Contoh: Cuci Karpet Masjid / Boneka Besar" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Satuan</label>
                  <select name="unit" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    <option value="kg">Per Kilogram (kg)</option>
                    <option value="pcs">Per Potong (pcs)</option>
                    <option value="pasang">Per Pasang</option>
                    <option value="m²">Per Meter (m²)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Tarif (Rp)</label>
                  <input type="number" name="price" min="500" required placeholder="12000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Estimasi Pengerjaan</label>
                <input type="text" name="est_label" value="2 Hari" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Layanan</button>
              </div>
            </form>
          </div>
        `);

        document.getElementById('lnd-service-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          API.updateTenant(tenant.id, (t) => {
            t.data.services.push({
              id: 'srv-' + Date.now(),
              name: String(fd.get('name')).trim(),
              unit: String(fd.get('unit') || 'kg'),
              price: Number(fd.get('price') || 0),
              est_label: String(fd.get('est_label') || '2 Hari').trim(),
            });
          });
          UI.closeModal();
          UI.toast('Layanan laundry baru ditambahkan.', 'success');
          if (onRefresh) onRefresh();
        });
      });

      container.querySelectorAll('[data-del-service]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del-service');
          API.updateTenant(tenant.id, (t) => {
            t.data.services = t.data.services.filter((s) => s.id !== id);
          });
          UI.toast('Layanan laundry dihapus.', 'warning');
          if (onRefresh) onRefresh();
        });
      });
    },
  };

  global.AppLaundry = AppLaundry;
})(window);
