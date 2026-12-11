/* ==========================================================================
   mdigi.my.id — app-percetakan.js
   Modul Lengkap mdigi Percetakan (app_type: 'percetakan')
   Fitur: Dashboard Percetakan (Omzet, Piutang Sisa DP, Diproses, Chart.js),
          Kasir Kalkulator Cetak (Per m² PxL & Per Lembar/Pcs + Finishing + DP/Lunas),
          Papan Tracking Produksi & Pelunasan (Desain -> Cetak -> Siap Diambil -> Selesai),
          Pelunasan DP otomatis masuk Arus Kas, QRIS Dinamis sisa tagihan,
          Kabari WA Pelanggan otomatis, Cetak Nota Order Thermal 58mm / A5,
          serta Daftar Bahan Cetak.
   ========================================================================== */

(function (global) {
  'use strict';

  const ORDER_STATUSES = ['Antrean Desain', 'Proses Cetak', 'Siap Diambil', 'Selesai'];

  function buildOrderNoteHtml(tenant, order) {
    const remaining = Math.max(0, Number(order.total) - Number(order.paid));
    const dimText =
      order.mode === 'area'
        ? `${order.length}m × ${order.width}m (${(Number(order.length) * Number(order.width)).toFixed(2)} m²) × ${order.qty} pcs`
        : `${order.qty} lembar/pcs`;
    const isLunas = remaining <= 0;

    const html58 = `
      <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
        ${sanitizeLogoUrl(tenant.settings.logo) ? `<img src="${escapeHtml(sanitizeLogoUrl(tenant.settings.logo))}" alt="Logo" class="w-10 h-10 object-contain mx-auto mb-1" />` : ''}
        <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
        <div class="text-[10px] text-slate-500">WA: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
      </div>
      <div class="text-center font-bold text-[11px] mb-2">NOTA ORDER CETAK</div>
      <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between"><span>No. Nota</span><span class="font-bold">${escapeHtml(order.order_no)}</span></div>
        <div class="flex justify-between"><span>Tanggal</span><span>${formatDateID(order.date)}</span></div>
        <div class="flex justify-between"><span>Pelanggan</span><span class="font-bold">${escapeHtml(order.customer_name)}</span></div>
        <div class="flex justify-between"><span>Status</span><span>${escapeHtml(order.status)}</span></div>
      </div>
      <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="font-bold">${escapeHtml(order.material_name)}</div>
        <div class="text-slate-600">${escapeHtml(dimText)} @ ${formatRp(order.unit_price)}</div>
        ${order.finishing_notes ? `<div class="text-slate-600">Finishing: ${escapeHtml(order.finishing_notes)} (${formatRp(order.finishing_cost)})</div>` : ''}
      </div>
      <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between font-bold text-xs"><span>TOTAL</span><span>${formatRp(order.total)}</span></div>
        <div class="flex justify-between"><span>Dibayar (${escapeHtml(order.payment_method || 'Tunai')})</span><span>${formatRp(order.paid)}</span></div>
        <div class="flex justify-between font-bold ${isLunas ? 'text-emerald-700' : 'text-amber-700'}">
          <span>${isLunas ? 'STATUS' : 'SISA PELUNASAN'}</span>
          <span>${isLunas ? 'LUNAS' : formatRp(remaining)}</span>
        </div>
      </div>
      <div class="text-center text-[10px] text-slate-600">
        <div>Harap bawa nota ini saat pengambilan barang.</div>
        <div class="text-[9px] text-slate-400 mt-1">mdigi.my.id · mdigi Percetakan</div>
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
              <div class="text-xs text-slate-500">WA Order: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
            </div>
          </div>
          <div class="text-right">
            <div class="font-display font-bold text-sm">NOTA ORDER PERCETAKAN</div>
            <div class="font-mono text-xs font-bold text-slate-800">${escapeHtml(order.order_no)}</div>
            <div class="text-xs text-slate-500">${formatDateID(order.date)}</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div>
            <div><span class="text-slate-500">Pelanggan:</span> <strong>${escapeHtml(order.customer_name)}</strong></div>
            <div><span class="text-slate-500">WhatsApp:</span> <span class="font-mono">+${escapeHtml(order.customer_wa)}</span></div>
          </div>
          <div class="text-right">
            <div><span class="text-slate-500">Status Produksi:</span> <strong>${escapeHtml(order.status)}</strong></div>
            <div><span class="text-slate-500">Pembayaran:</span> <strong class="${isLunas ? 'text-emerald-700' : 'text-amber-700'}">${isLunas ? 'LUNAS' : 'DP / BELUM LUNAS'}</strong></div>
          </div>
        </div>

        <table class="w-full text-xs border-collapse border border-slate-300">
          <thead>
            <tr class="bg-slate-100">
              <th class="border border-slate-300 p-2 text-left">Item & Spesifikasi Cetak</th>
              <th class="border border-slate-300 p-2 text-right">Ukuran / Qty</th>
              <th class="border border-slate-300 p-2 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="border border-slate-300 p-2">
                <div class="font-semibold">${escapeHtml(order.material_name)}</div>
                <div class="text-slate-500">Harga satuan: ${formatRp(order.unit_price)} / ${order.mode === 'area' ? 'm²' : 'lembar'}</div>
              </td>
              <td class="border border-slate-300 p-2 text-right font-mono">${escapeHtml(dimText)}</td>
              <td class="border border-slate-300 p-2 text-right font-mono">${formatRp(Number(order.total) - Number(order.finishing_cost || 0))}</td>
            </tr>
            ${
              Number(order.finishing_cost) > 0
                ? `<tr>
                    <td class="border border-slate-300 p-2" colspan="2">Finishing: ${escapeHtml(order.finishing_notes || 'Biaya Finishing')}</td>
                    <td class="border border-slate-300 p-2 text-right font-mono">${formatRp(order.finishing_cost)}</td>
                  </tr>`
                : ''
            }
          </tbody>
          <tfoot>
            <tr class="bg-slate-50 font-bold">
              <td colspan="2" class="border border-slate-300 p-2 text-right">TOTAL ORDER</td>
              <td class="border border-slate-300 p-2 text-right font-mono">${formatRp(order.total)}</td>
            </tr>
            <tr>
              <td colspan="2" class="border border-slate-300 p-2 text-right">Sudah Dibayar (${escapeHtml(order.payment_method || 'Tunai')})</td>
              <td class="border border-slate-300 p-2 text-right font-mono text-emerald-700 font-semibold">${formatRp(order.paid)}</td>
            </tr>
            <tr class="bg-slate-100 font-bold">
              <td colspan="2" class="border border-slate-300 p-2 text-right">${isLunas ? 'STATUS' : 'SISA PELUNASAN'}</td>
              <td class="border border-slate-300 p-2 text-right font-mono text-sm ${isLunas ? 'text-emerald-700' : 'text-amber-700'}">${isLunas ? 'LUNAS' : formatRp(remaining)}</td>
            </tr>
          </tfoot>
        </table>

        <div class="text-xs text-slate-600 flex justify-between pt-3">
          <div>Transfer pelunasan: <strong>${escapeHtml(tenant.settings.bank_account)}</strong></div>
          <div>Nota sah digital · <strong>mdigi.my.id</strong></div>
        </div>
      </div>
    `;

    return { '58mm': html58, A5: htmlA5 };
  }

  function buildOrderWaMessage(tenant, order) {
    const remaining = Math.max(0, Number(order.total) - Number(order.paid));
    const statusPhrase =
      order.status === 'Siap Diambil'
        ? 'sudah *SIAP DIAMBIL*'
        : order.status === 'Selesai'
        ? 'telah *SELESAI*'
        : `saat ini berstatus *${order.status}*`;
    return `Halo Kak ${order.customer_name},\n\nPesanan cetak *${order.material_name}* (Nota #${order.order_no}) di *${tenant.name}* ${statusPhrase}.\n\nRincian Pembayaran:\n- Total Order: ${formatRp(order.total)}\n- Sudah Dibayar: ${formatRp(order.paid)}\n- Sisa Tagihan: *${remaining > 0 ? formatRp(remaining) : 'LUNAS (Rp 0)'}*\n${remaining > 0 ? `\nPelunasan bisa via QRIS saat pengambilan atau transfer ke ${tenant.settings.bank_account}.` : ''}\n\nTerima kasih!`;
  }

  const AppPercetakan = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: role === 'operator' ? 'Ringkasan Order' : 'Dashboard Percetakan', icon: 'layout-dashboard' },
        { id: 'kalkulator', label: 'Kasir Kalkulator Cetak', icon: 'calculator' },
        { id: 'tracking', label: role === 'operator' ? 'Papan Produksi' : 'Tracking & Pelunasan', icon: role === 'operator' ? 'kanban' : 'layers' },
        { id: 'bahan', label: 'Daftar Bahan & Harga', icon: 'package' },
        { id: 'aruskas', label: 'Arus Kas / BKU', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan Usaha', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('percetakan', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    render(container, tenant, { activeTab, role, onRefresh }) {
      const isOperator = role === 'operator';
      const readOnly = !API.hasPermission('percetakan', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'dashboard';

      if (tab === 'dashboard') {
        this.renderDashboard(container, tenant, { isOperator, onRefresh });
      } else if (tab === 'kalkulator') {
        this.renderKalkulatorView(container, tenant, { onRefresh });
      } else if (tab === 'tracking') {
        this.renderTrackingView(container, tenant, { isOperator, onRefresh });
      } else if (tab === 'bahan') {
        this.renderBahanView(container, tenant, { onRefresh });
      } else if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate: onRefresh });
      } else if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate: onRefresh });
      }
    },

    renderDashboard(container, tenant, { isOperator }) {
      const orders = (tenant.data.orders || []).filter((o) => !o.voided);
      const today = todayISO();
      const thisMonth = currentMonthISO();

      const omzetBulan = orders.filter((o) => (o.date || '').startsWith(thisMonth)).reduce((s, o) => s + Number(o.total), 0);
      const omzetHari = orders.filter((o) => o.date === today).reduce((s, o) => s + Number(o.total), 0);
      const monthCashIn = (tenant.cashflow || []).filter((c) => c.type === 'in' && (c.date || '').startsWith(thisMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthCashOut = (tenant.cashflow || []).filter((c) => c.type === 'out' && (c.date || '').startsWith(thisMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthNetCash = monthCashIn - monthCashOut;
      const totalPiutang = orders.reduce((s, o) => s + Math.max(0, Number(o.total) - Number(o.paid)), 0);
      const orderDiproses = orders.filter((o) => o.status !== 'Selesai').length;
      const countByStatus = ORDER_STATUSES.map((st) => orders.filter((o) => o.status === st).length);

      const activeOrders = orders.filter((o) => o.status !== 'Selesai');
      const unpaidCount = orders.filter((o) => Number(o.total) - Number(o.paid) > 0).length;

      const orderListHtml =
        activeOrders.length === 0
          ? ''
          : activeOrders
              .slice(0, 6)
              .map((o) => {
                const sisa = Math.max(0, Number(o.total) - Number(o.paid));
                return `
                  <div class="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <div class="min-w-0">
                      <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(o.customer_name)}</div>
                      <div class="text-xs text-slate-500 truncate">${escapeHtml(o.order_no)} · ${escapeHtml(o.material_name)} · <span class="${o.status === 'Siap Diambil' ? 'text-emerald-700 font-semibold' : 'text-cyan-700'}">${escapeHtml(o.status)}</span></div>
                    </div>
                    <div class="text-right shrink-0 flex items-center gap-2.5">
                      <div class="font-mono text-xs font-bold tabular-nums ${sisa > 0 ? 'text-amber-600' : 'text-emerald-600'}">${sisa > 0 ? 'Sisa ' + formatRp(sisa) : 'Lunas'}</div>
                      <button type="button" data-dash-wa="${o.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors">
                        <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                      </button>
                    </div>
                  </div>`;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda — ${tenant.name}`,
        subtitle: `${orders.length} nota order · ${orderDiproses} antrean produksi aktif`,
        primaryAction: !isOperator ? { id: 'prc-goto-calc', label: 'Order Cetak Baru', icon: 'plus', tab: 'kalkulator' } : null,
        todoTitle: 'Antrean Produksi & Tagihan',
        todos: [
          { label: 'Antrean Desain', value: countByStatus[0], tone: countByStatus[0] > 0 ? 'amber' : 'neutral', tab: 'tracking', hint: 'Perlu ACC desain' },
          { label: 'Sedang Cetak', value: countByStatus[1], tone: countByStatus[1] > 0 ? 'cyan' : 'neutral', tab: 'tracking', hint: 'Di mesin cetak' },
          { label: 'Siap Diambil', value: countByStatus[2], tone: countByStatus[2] > 0 ? 'emerald' : 'neutral', tab: 'tracking', hint: 'Kabari pelanggan' },
          { label: 'Belum Lunas (DP)', value: unpaidCount, tone: unpaidCount > 0 ? 'rose' : 'emerald', tab: 'tracking', hint: formatRp(totalPiutang) },
        ],
        shortcuts: !isOperator
          ? [
              { label: 'Kalkulator Cetak', sub: 'Hitung P×L / Pcs', icon: 'calculator', tab: 'kalkulator', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Tracking Order', sub: `${orderDiproses} diproses`, icon: 'list-checks', tab: 'tracking', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Harga Bahan', sub: 'Media & Finishing', icon: 'layers', tab: 'bahan', accent: 'bg-slate-100 text-slate-700' },
              { label: 'Arus Kas', sub: 'DP & Pengeluaran', icon: 'wallet', tab: 'aruskas', accent: 'bg-amber-50 text-amber-700' },
            ]
          : [],
        kpis: [
          { label: 'Omzet Bulan Ini', value: formatRp(omzetBulan), sub: `Hari ini: ${formatRp(omzetHari)} · ${orders.length} nota`, tone: 'neutral' },
          {
            label: monthNetCash < 0 ? 'Rugi Kas Bulan Ini (Minus)' : 'Laba Kas Bulan Ini',
            value: formatSignedRp(monthNetCash),
            sub: `Masuk ${formatRp(monthCashIn)} · Keluar ${formatRp(monthCashOut)}`,
            tone: monthNetCash < 0 ? 'rose' : 'emerald',
          },
          { label: 'Piutang Sisa DP', value: formatRp(totalPiutang), sub: `${unpaidCount} nota belum lunas`, tone: totalPiutang > 0 ? 'amber' : 'emerald' },
          { label: 'Order Diproses', value: `${orderDiproses} Order`, sub: `Siap ambil: ${countByStatus[2]}`, tone: 'cyan' },
        ],
        chart: {
          id: 'prc-dash-chart',
          title: 'Omzet & Arus Kas Percetakan',
          subtitle: 'Uang masuk (DP/Pelunasan) vs Pengeluaran bahan',
        },
        list: {
          title: 'Order Aktif & Siap Diambil',
          subtitle: 'Klik WA untuk kabari status & sisa tagihan',
          actionLabel: 'Buka Tracking →',
          actionTab: 'tracking',
          emptyText: 'Semua antrean produksi sudah selesai.',
          bodyHtml: orderListHtml,
        },
      });

      refreshIcons();

      const byDate = {};
      tenant.cashflow.forEach((c) => {
        if (!byDate[c.date]) byDate[c.date] = { in: 0, out: 0 };
        byDate[c.date][c.type] += Number(c.amount);
      });
      const labels = Object.keys(byDate).sort();
      ChartRegistry.register('prc-dash-chart', {
        type: 'bar',
        data: {
          labels: labels.length ? labels.map(formatDateID) : ['Belum ada data'],
          datasets: [
            { label: 'Kas Masuk (DP/Lunas)', data: labels.length ? labels.map((d) => byDate[d].in) : [0], backgroundColor: '#06b6d4', borderRadius: 6 },
            { label: 'Pengeluaran Bahan/Ops', data: labels.length ? labels.map((d) => byDate[d].out) : [0], backgroundColor: '#f43f5e', borderRadius: 6 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } } },
          scales: {
            y: { beginAtZero: true, ticks: { callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID') }, grid: { color: '#f1f5f9' } },
            x: { grid: { display: false } },
          },
        },
      });

      const gotoCalc = document.getElementById('prc-goto-calc');
      if (gotoCalc) {
        gotoCalc.addEventListener('click', () => {
          if (window.BukasApp) window.BukasApp.setActiveTab('kalkulator');
        });
      }

      container.querySelectorAll('[data-dash-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ord = orders.find((o) => o.id === btn.getAttribute('data-dash-wa'));
          if (!ord) return;
          UI.openWaModal({
            phone: ord.customer_wa,
            recipientName: ord.customer_name,
            title: 'Kabari Status Order via WA',
            message: buildOrderWaMessage(tenant, ord),
          });
        });
      });
    },

    renderKalkulatorView(container, tenant, { onRefresh }) {
      const { materials, finishings } = tenant.data;
      const defaultMat = materials[0] || { id: '', name: 'Banner Flexi 280gr', mode: 'area', price: 25000 };

      container.innerHTML = `
        <div class="space-y-6">
          <div>
            <h2 class="font-display text-xl font-bold text-slate-900">Kasir Kalkulator Cetak (Order Baru)</h2>
            <p class="text-sm text-slate-500 mt-0.5">Hitung otomatis berdasarkan luas meter persegi (P × L × Harga × Qty) atau per lembar/pcs, lengkap dengan finishing dan sistem DP.</p>
          </div>

          <form id="prc-order-form" class="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div class="lg:col-span-2 space-y-5">
              <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <h3 class="font-display font-bold text-base text-slate-900">1. Spesifikasi Bahan & Ukuran</h3>
                  <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button type="button" data-calc-mode="area" id="mode-btn-area" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors bg-white text-slate-900 shadow-sm whitespace-nowrap shrink-0">Per Meter Persegi (P × L)</button>
                    <button type="button" data-calc-mode="sheet" id="mode-btn-sheet" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors text-slate-600 whitespace-nowrap shrink-0">Per Lembar / Pcs</button>
                  </div>
                </div>
                <input type="hidden" name="mode" id="calc-mode-input" value="${defaultMat.mode}" />

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Bahan Cetak</label>
                    <select id="calc-material-sel" name="material_id" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm">
                      ${materials
                        .map(
                          (m) =>
                            `<option value="${m.id}" data-mode="${m.mode}" data-price="${m.price}">${escapeHtml(m.name)} — ${formatRp(m.price)}/${escapeHtml(m.unit)}</option>`
                        )
                        .join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Satuan (Rp / <span id="calc-unit-label">${defaultMat.mode === 'area' ? 'm²' : 'lembar'}</span>)</label>
                    <input type="number" id="calc-unit-price" name="unit_price" value="${defaultMat.price}" min="100" required class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>

                <div id="calc-area-fields" class="grid grid-cols-3 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Panjang (meter)</label>
                    <input type="number" id="calc-length" name="length" value="2" min="0.1" step="0.1" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Lebar (meter)</label>
                    <input type="number" id="calc-width" name="width" value="1" min="0.1" step="0.1" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Qty (Jumlah)</label>
                    <input type="number" id="calc-qty" name="qty" value="1" min="1" step="1" required class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>

                <div class="pt-2 border-t border-slate-100">
                  <div class="text-xs font-semibold text-slate-600 mb-2">Biaya Finishing & Jasa Tambahan</div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    ${finishings
                      .map(
                        (f) => `
                      <label class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs">
                        <span class="flex items-center gap-2">
                          <input type="checkbox" class="calc-fin-check rounded border-slate-300" data-fin-name="${escapeHtml(f.name)}" data-fin-price="${f.price}" />
                          <span class="font-medium text-slate-800">${escapeHtml(f.name)}</span>
                        </span>
                        <span class="font-mono text-slate-600">+${formatRp(f.price)}</span>
                      </label>`
                      )
                      .join('')}
                  </div>
                  <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Biaya Finishing Tambahan (Manual Rp)</label>
                      <input type="number" id="calc-extra-fin" value="0" min="0" step="1000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Catatan Cetak / Finishing</label>
                      <input type="text" id="calc-fin-note" name="extra_note" placeholder="Misal: Lipat pinggir 2cm" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                    </div>
                  </div>
                </div>
              </div>

              <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                <h3 class="font-display font-bold text-base text-slate-900">2. Data Pelanggan & Status Awal</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Pelanggan / Instansi</label>
                    <input type="text" name="customer_name" required placeholder="Contoh: Warung Bu Sari" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. WhatsApp Pelanggan</label>
                    <input type="text" name="customer_wa" required placeholder="0812xxxx" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Status Awal Produksi</label>
                    <select name="status" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm">
                      <option value="Antrean Desain">Antrean Desain</option>
                      <option value="Proses Cetak">Langsung Proses Cetak</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 p-5 h-fit space-y-4">
              <h3 class="font-display font-bold text-base text-slate-900">Ringkasan Biaya & Pembayaran</h3>

              <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <div class="flex justify-between text-slate-600">
                  <span>Formula Hitungan</span>
                  <span id="sum-formula" class="font-mono font-medium text-slate-800">2 × 1 × Rp 25.000 × 1</span>
                </div>
                <div class="flex justify-between text-slate-600">
                  <span>Subtotal Cetak</span>
                  <span id="sum-print-cost" class="font-mono font-semibold text-slate-900">Rp 50.000</span>
                </div>
                <div class="flex justify-between text-slate-600">
                  <span>Total Finishing</span>
                  <span id="sum-fin-cost" class="font-mono font-semibold text-slate-900">Rp 0</span>
                </div>
                <div class="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                  <span class="font-bold text-slate-900 text-sm">TOTAL ORDER</span>
                  <span id="sum-grand-total" class="font-mono text-xl font-bold text-slate-900 tabular-nums">Rp 50.000</span>
                </div>
              </div>

              <div class="space-y-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1.5">Skema Pembayaran</label>
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" id="pay-type-lunas" class="py-2 px-3 rounded-lg border-2 border-emerald-600 bg-emerald-50 text-emerald-800 text-xs font-bold">Bayar Lunas</button>
                    <button type="button" id="pay-type-dp" class="py-2 px-3 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50">Bayar DP (Uang Muka)</button>
                  </div>
                </div>

                <div id="dp-input-wrap" class="hidden">
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal DP Dibayar Sekarang (Rp)</label>
                  <input type="number" id="calc-dp-amount" min="0" step="1000" value="0" class="w-full px-3 py-2 rounded-lg border border-amber-300 bg-amber-50/40 text-sm font-mono font-bold text-slate-900" />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Metode Pembayaran</label>
                  <select name="payment_method" id="calc-pay-method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="Tunai">Tunai</option>
                    <option value="QRIS">QRIS Dinamis</option>
                    <option value="Transfer">Transfer Rekening</option>
                  </select>
                </div>

                <div class="bg-slate-50 rounded-lg p-3 space-y-1 text-xs border border-slate-200">
                  <div class="flex justify-between">
                    <span class="text-slate-600">Dibayar Sekarang (Masuk Kas)</span>
                    <span id="sum-paid-now" class="font-mono font-bold text-emerald-700">Rp 50.000</span>
                  </div>
                  <div class="flex justify-between">
                    <span class="text-slate-600">Sisa Pelunasan (Piutang)</span>
                    <span id="sum-remaining" class="font-mono font-bold text-amber-600">Rp 0</span>
                  </div>
                </div>
              </div>

              <button type="submit" class="w-full py-3 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2">
                <i data-lucide="printer" class="w-4 h-4"></i>
                Simpan Order & Cetak Nota
              </button>
            </div>
          </form>
        </div>
      `;

      refreshIcons();

      let payType = 'lunas';
      const modeInput = document.getElementById('calc-mode-input');
      const matSel = document.getElementById('calc-material-sel');
      const unitPriceEl = document.getElementById('calc-unit-price');
      const lengthEl = document.getElementById('calc-length');
      const widthEl = document.getElementById('calc-width');
      const qtyEl = document.getElementById('calc-qty');
      const extraFinEl = document.getElementById('calc-extra-fin');
      const dpEl = document.getElementById('calc-dp-amount');

      const setModeUI = (mode) => {
        modeInput.value = mode;
        const btnArea = document.getElementById('mode-btn-area');
        const btnSheet = document.getElementById('mode-btn-sheet');
        const unitLabel = document.getElementById('calc-unit-label');
        const areaWrap = document.getElementById('calc-area-fields');
        if (mode === 'area') {
          if (btnArea) btnArea.className = 'px-3 py-1.5 text-xs font-semibold rounded-md transition-colors bg-white text-slate-900 shadow-sm whitespace-nowrap shrink-0';
          if (btnSheet) btnSheet.className = 'px-3 py-1.5 text-xs font-semibold rounded-md transition-colors text-slate-600 whitespace-nowrap shrink-0';
          if (unitLabel) unitLabel.textContent = 'm²';
          if (lengthEl && lengthEl.parentElement) lengthEl.parentElement.classList.remove('hidden');
          if (widthEl && widthEl.parentElement) widthEl.parentElement.classList.remove('hidden');
          if (areaWrap) areaWrap.className = 'grid grid-cols-3 gap-3';
        } else {
          if (btnSheet) btnSheet.className = 'px-3 py-1.5 text-xs font-semibold rounded-md transition-colors bg-white text-slate-900 shadow-sm whitespace-nowrap shrink-0';
          if (btnArea) btnArea.className = 'px-3 py-1.5 text-xs font-semibold rounded-md transition-colors text-slate-600 whitespace-nowrap shrink-0';
          if (unitLabel) unitLabel.textContent = 'lembar/pcs';
          if (lengthEl && lengthEl.parentElement) lengthEl.parentElement.classList.add('hidden');
          if (widthEl && widthEl.parentElement) widthEl.parentElement.classList.add('hidden');
          if (areaWrap) areaWrap.className = 'grid grid-cols-1 gap-3';
        }
        recalc();
      };

      const computeTotals = () => {
        const mode = modeInput.value;
        const unitPrice = Math.max(0, Number.isFinite(Number(unitPriceEl.value)) ? Number(unitPriceEl.value) : 0);
        const len = Math.max(0, Number.isFinite(Number(lengthEl.value)) ? Number(lengthEl.value) : 0);
        const wid = Math.max(0, Number.isFinite(Number(widthEl.value)) ? Number(widthEl.value) : 0);
        const qty = Math.max(1, Math.round(Number.isFinite(Number(qtyEl.value)) ? Number(qtyEl.value) || 1 : 1));
        const area = Math.round(len * wid * 100) / 100;

        const printCost = mode === 'area' ? Math.round(len * wid * unitPrice * qty) : Math.round(unitPrice * qty);
        let finCost = Math.max(0, Math.round(Number.isFinite(Number(extraFinEl.value)) ? Number(extraFinEl.value) : 0));
        const finNames = [];
        container.querySelectorAll('.calc-fin-check:checked').forEach((cb) => {
          finCost += Number(cb.getAttribute('data-fin-price')) || 0;
          finNames.push(cb.getAttribute('data-fin-name'));
        });
        const extraNote = document.getElementById('calc-fin-note').value.trim();
        if (extraNote) finNames.push(extraNote);

        const grandTotal = printCost + finCost;
        const rawDp = Number.isFinite(Number(dpEl.value)) ? Math.round(Number(dpEl.value)) : 0;
        const paidNow = payType === 'lunas' ? grandTotal : Math.min(grandTotal, Math.max(0, rawDp));
        const remaining = Math.max(0, grandTotal - paidNow);

        return { mode, unitPrice, len, wid, area, qty, printCost, finCost, finNames, grandTotal, paidNow, remaining };
      };

      const recalc = () => {
        const t = computeTotals();
        document.getElementById('sum-formula').textContent =
          t.mode === 'area'
            ? `${t.len}m × ${t.wid}m (${t.area} m²) × ${formatRp(t.unitPrice)} × ${t.qty}`
            : `${t.qty} pcs × ${formatRp(t.unitPrice)}`;
        document.getElementById('sum-print-cost').textContent = formatRp(t.printCost);
        document.getElementById('sum-fin-cost').textContent = formatRp(t.finCost);
        document.getElementById('sum-grand-total').textContent = formatRp(t.grandTotal);
        document.getElementById('sum-paid-now').textContent = formatRp(t.paidNow);
        document.getElementById('sum-remaining').textContent = formatRp(t.remaining);
      };

      document.getElementById('mode-btn-area').addEventListener('click', () => setModeUI('area'));
      document.getElementById('mode-btn-sheet').addEventListener('click', () => setModeUI('sheet'));

      matSel.addEventListener('change', () => {
        const opt = matSel.options[matSel.selectedIndex];
        if (!opt) return;
        unitPriceEl.value = opt.getAttribute('data-price') || 0;
        setModeUI(opt.getAttribute('data-mode') || 'area');
      });

      [unitPriceEl, lengthEl, widthEl, qtyEl, extraFinEl, dpEl].forEach((el) => el.addEventListener('input', recalc));
      container.querySelectorAll('.calc-fin-check').forEach((cb) => cb.addEventListener('change', recalc));

      const btnLunas = document.getElementById('pay-type-lunas');
      const btnDp = document.getElementById('pay-type-dp');
      const dpWrap = document.getElementById('dp-input-wrap');

      btnLunas.addEventListener('click', () => {
        payType = 'lunas';
        btnLunas.className = 'py-2 px-3 rounded-lg border-2 border-emerald-600 bg-emerald-50 text-emerald-800 text-xs font-bold';
        btnDp.className = 'py-2 px-3 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50';
        dpWrap.classList.add('hidden');
        recalc();
      });

      btnDp.addEventListener('click', () => {
        payType = 'dp';
        btnDp.className = 'py-2 px-3 rounded-lg border-2 border-amber-500 bg-amber-50 text-amber-800 text-xs font-bold';
        btnLunas.className = 'py-2 px-3 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50';
        dpWrap.classList.remove('hidden');
        const t = computeTotals();
        if (!Number(dpEl.value) || Number(dpEl.value) >= t.grandTotal) {
          dpEl.value = Math.round(t.grandTotal * 0.5);
        }
        recalc();
      });

      setModeUI(defaultMat.mode);

      document.getElementById('prc-order-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const calc = computeTotals();
        const mat = materials.find((m) => m.id === fd.get('material_id')) || { name: 'Cetak Kustom' };
        const prefix = tenant.id === 'tenant-bintang-printing' ? 'BDP' : (tenant.subdomain || 'PRC').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'PRC';
        const orderNo = prefix + '-' + String(tenant.data.orders.length + 1).padStart(3, '0');
        const payMethod = fd.get('payment_method');

        const newOrder = {
          id: 'ord-' + Date.now(),
          order_no: orderNo,
          date: todayISO(),
          customer_name: String(fd.get('customer_name')).trim(),
          customer_wa: normalizePhone(fd.get('customer_wa')),
          material_name: mat.name,
          mode: calc.mode,
          length: calc.mode === 'area' ? calc.len : 0,
          width: calc.mode === 'area' ? calc.wid : 0,
          qty: calc.qty,
          unit_price: calc.unitPrice,
          finishing_notes: calc.finNames.join(', '),
          finishing_cost: calc.finCost,
          total: calc.grandTotal,
          paid: calc.paidNow,
          status: fd.get('status') || 'Antrean Desain',
          payment_method: payMethod,
        };

        const commitPrintOrder = () => {
          API.updateTenant(tenant.id, (t) => {
            t.data.orders.unshift(newOrder);
            if (newOrder.paid > 0) {
              t.cashflow.push({
                id: 'cf-' + Date.now(),
                date: todayISO(),
                type: 'in',
                category: calc.remaining > 0 ? 'DP Order Cetak' : 'Pelunasan Cetak',
                description: `${calc.remaining > 0 ? 'DP' : 'Lunas'} Order #${orderNo} - ${newOrder.customer_name} (${newOrder.material_name})`,
                amount: newOrder.paid,
                ref: orderNo,
              });
            }
          });

          UI.toast(`Order #${orderNo} disimpan & pembayaran ${formatRp(newOrder.paid)} otomatis masuk Arus Kas.`, 'success');
          if (onRefresh) onRefresh();

          const freshTenant = API.getTenant(tenant.id);
          UI.openPrintModal({
            title: 'Nota Order Cetak #' + orderNo,
            paper: '58mm',
            htmlByPaper: buildOrderNoteHtml(freshTenant, newOrder),
            waPhone: newOrder.customer_wa,
            waName: newOrder.customer_name,
            waSummary: buildOrderWaMessage(freshTenant, newOrder),
          });
        };

        if (payMethod === 'QRIS' && calc.paidNow > 0) {
          UI.openQrisModal({
            title: `QRIS Dinamis Order #${orderNo}`,
            subtitle: `${newOrder.customer_name} · ${calc.remaining > 0 ? 'Uang Muka (DP)' : 'Pelunasan'}`,
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: calc.paidNow,
            waPhone: newOrder.customer_wa,
            waName: newOrder.customer_name,
            waMessage: buildOrderWaMessage(tenant, newOrder),
            onConfirmPaid: commitPrintOrder,
          });
        } else {
          commitPrintOrder();
        }
      });
    },

    renderTrackingView(container, tenant, { isOperator, onRefresh }) {
      const { orders } = tenant.data;
      const filterStatus = container.dataset.prcStatus || 'all';
      const searchQ = (container.dataset.prcSearch || '').toLowerCase();

      const filtered = orders.filter((o) => {
        if (filterStatus !== 'all' && o.status !== filterStatus) return false;
        if (searchQ) {
          const hay = `${o.order_no} ${o.customer_name} ${o.material_name}`.toLowerCase();
          if (!hay.includes(searchQ)) return false;
        }
        return true;
      });

      container.innerHTML = `
        <div class="space-y-6">
          <div>
            <h2 class="font-display text-xl font-bold text-slate-900">Papan Tracking Produksi & Pelunasan DP</h2>
            <p class="text-sm text-slate-500 mt-0.5">Ubah status antrean 1-klik, lunasi sisa DP ke Arus Kas, tampilkan QRIS Dinamis, atau kabari WA pelanggan.</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="relative flex-1 min-w-[200px]">
              <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input type="text" id="prc-search-input" value="${escapeHtml(container.dataset.prcSearch || '')}" placeholder="Cari No. Nota, nama pelanggan, atau bahan..." class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <div class="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              ${['all', ...ORDER_STATUSES]
                .map((st) => {
                  const cnt = st === 'all' ? orders.length : orders.filter((o) => o.status === st).length;
                  return `<button type="button" data-prc-filter="${st}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filterStatus === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${st === 'all' ? 'Semua' : st} (${cnt})</button>`;
                })
                .join('')}
            </div>
          </div>

          <div class="space-y-3">
            ${
              filtered.length === 0
                ? `<div class="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">Belum ada order pada status ini.</div>`
                : filtered
                    .map((o) => {
                      const remaining = Math.max(0, Number(o.total) - Number(o.paid));
                      const isLunas = remaining <= 0;
                      const isVoid = Boolean(o.voided);
                      const dimLabel =
                        o.mode === 'area' ? `${o.length}×${o.width}m · ${o.qty} pcs` : `${o.qty} lembar/pcs`;
                      const stIdx = ORDER_STATUSES.indexOf(o.status);
                      const nextStatus = stIdx >= 0 && stIdx < ORDER_STATUSES.length - 1 ? ORDER_STATUSES[stIdx + 1] : null;

                      return `
                        <div class="bg-white rounded-xl border ${isVoid ? 'border-rose-200 bg-slate-50/70 opacity-75' : 'border-slate-200'} p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div class="space-y-1.5 min-w-0 flex-1">
                            <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span class="font-mono font-bold ${isVoid ? 'line-through text-slate-500' : 'text-slate-900'}">#${escapeHtml(o.order_no)}</span>
                              ${isVoid ? '<span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">VOID / BATAL</span>' : ''}
                              <span aria-hidden="true">·</span>
                              <span>${formatDateID(o.date)}</span>
                              <span aria-hidden="true">·</span>
                              <span class="font-semibold ${isVoid ? 'text-rose-600' : isLunas ? 'text-emerald-700' : 'text-amber-600'}">${isVoid ? 'Dibatalkan' : isLunas ? 'Lunas' : 'DP / Sisa ' + formatRp(remaining)}</span>
                            </div>
                            <div class="font-display font-bold text-base text-slate-900">${escapeHtml(o.customer_name)} <span class="font-normal text-sm text-slate-500">— ${escapeHtml(o.material_name)}</span></div>
                            <div class="text-xs text-slate-600">
                              Ukuran/Qty: <strong class="font-mono">${escapeHtml(dimLabel)}</strong>
                              ${o.finishing_notes ? ` · Finishing: ${escapeHtml(o.finishing_notes)}` : ''}
                            </div>
                            <div class="text-xs text-slate-500 font-mono tabular-nums ${isVoid ? 'line-through' : ''}">
                              Total: <strong class="text-slate-900">${formatRp(o.total)}</strong> · Dibayar: <strong class="text-emerald-700">${formatRp(o.paid)}</strong>${remaining > 0 ? ` · Sisa: <strong class="text-amber-600">${formatRp(remaining)}</strong>` : ''}
                            </div>
                            ${isVoid && o.void_reason ? `<div class="text-[11px] text-rose-600">Alasan Batal: ${escapeHtml(o.void_reason)}</div>` : ''}
                          </div>

                          <div class="flex flex-wrap items-center gap-2 shrink-0">
                            ${
                              !isVoid
                                ? `<select data-status-select="${o.id}" class="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800">
                                    ${ORDER_STATUSES.map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                                  </select>`
                                : ''
                            }

                            ${
                              !isVoid && nextStatus
                                ? `<button type="button" data-next-status="${o.id}" data-target-status="${nextStatus}" class="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0">
                                    <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                                    ${nextStatus}
                                  </button>`
                                : ''
                            }

                            ${
                              !isVoid && remaining > 0 && !isOperator
                                ? `<button type="button" data-lunasi-dp="${o.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap shrink-0">
                                    <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
                                    Lunasi Sisa DP
                                  </button>
                                  <button type="button" data-qris-order="${o.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs font-semibold hover:bg-cyan-100 whitespace-nowrap shrink-0">
                                    <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
                                    QRIS Sisa
                                  </button>`
                                : ''
                            }

                            <button type="button" data-wa-order="${o.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 whitespace-nowrap shrink-0">
                              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                              Kabari WA
                            </button>

                            <button type="button" data-print-order="${o.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0">
                              <i data-lucide="printer" class="w-3.5 h-3.5"></i>
                              Nota
                            </button>

                            ${
                              !isVoid && !isOperator
                                ? `<button type="button" data-prc-void="${o.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 whitespace-nowrap shrink-0">
                                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                                    Retur
                                  </button>`
                                : ''
                            }
                          </div>
                        </div>`;
                    })
                    .join('')
            }
          </div>
        </div>
      `;

      refreshIcons();

      const searchEl = document.getElementById('prc-search-input');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          container.dataset.prcSearch = searchEl.value;
          AppPercetakan.renderTrackingView(container, API.getTenant(tenant.id), { isOperator, onRefresh });
          const refocused = document.getElementById('prc-search-input');
          if (refocused) {
            refocused.focus();
            refocused.setSelectionRange(refocused.value.length, refocused.value.length);
          }
        });
      }

      container.querySelectorAll('[data-prc-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.prcStatus = btn.getAttribute('data-prc-filter');
          AppPercetakan.renderTrackingView(container, API.getTenant(tenant.id), { isOperator, onRefresh });
        });
      });

      const updateStatus = (orderId, newStatus) => {
        API.updateTenant(tenant.id, (t) => {
          const ord = t.data.orders.find((x) => x.id === orderId);
          if (ord) ord.status = newStatus;
        });
        UI.toast(`Status order diperbarui menjadi "${newStatus}".`, 'success');
        if (onRefresh) onRefresh();
      };

      container.querySelectorAll('[data-status-select]').forEach((sel) => {
        sel.addEventListener('change', () => updateStatus(sel.getAttribute('data-status-select'), sel.value));
      });

      container.querySelectorAll('[data-next-status]').forEach((btn) => {
        btn.addEventListener('click', () => updateStatus(btn.getAttribute('data-next-status'), btn.getAttribute('data-target-status')));
      });

      const settleOrderDp = (orderId, method) => {
        let settled = null;
        let sisaPaid = 0;
        API.updateTenant(tenant.id, (t) => {
          const ord = t.data.orders.find((x) => x.id === orderId);
          if (!ord) return;
          sisaPaid = Math.max(0, Number(ord.total) - Number(ord.paid));
          if (sisaPaid <= 0) return;
          ord.paid = Number(ord.total);
          ord.payment_method = method || 'Tunai';
          settled = Object.assign({}, ord);

          t.cashflow.push({
            id: 'cf-' + Date.now(),
            date: todayISO(),
            type: 'in',
            category: 'Pelunasan Sisa DP',
            description: `Pelunasan Sisa DP #${ord.order_no} - ${ord.customer_name} (${method || 'Tunai'})`,
            amount: sisaPaid,
            ref: ord.order_no,
          });
        });

        if (settled && sisaPaid > 0) {
          UI.toast(`Sisa DP #${settled.order_no} (${formatRp(sisaPaid)}) lunas & otomatis masuk Arus Kas.`, 'success');
          if (onRefresh) onRefresh();
          const fresh = API.getTenant(tenant.id);
          UI.openPrintModal({
            title: 'Nota Pelunasan #' + settled.order_no,
            paper: '58mm',
            htmlByPaper: buildOrderNoteHtml(fresh, settled),
            waPhone: settled.customer_wa,
            waName: settled.customer_name,
            waSummary: buildOrderWaMessage(fresh, settled),
          });
        }
      };

      container.querySelectorAll('[data-lunasi-dp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ord = orders.find((o) => o.id === btn.getAttribute('data-lunasi-dp'));
          if (!ord) return;
          const sisa = Math.max(0, Number(ord.total) - Number(ord.paid));
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Pelunasan Sisa DP #${escapeHtml(ord.order_no)}</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="lunasi-dp-form" class="p-6 space-y-4">
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1 text-xs">
                  <div class="font-bold text-sm text-slate-900">${escapeHtml(ord.customer_name)}</div>
                  <div class="text-slate-600">${escapeHtml(ord.material_name)}</div>
                  <div class="font-mono text-xl font-bold text-emerald-700 pt-1">Sisa Tagihan: ${formatRp(sisa)}</div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Metode Pelunasan</label>
                  <select name="method" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm">
                    <option value="Tunai">Tunai</option>
                    <option value="QRIS">QRIS Dinamis</option>
                    <option value="Transfer">Transfer Rekening</option>
                  </select>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Catat Lunas & Cetak</button>
                </div>
              </form>
            </div>
          `);
          document.getElementById('lunasi-dp-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const method = new FormData(e.target).get('method');
            UI.closeModal();
            settleOrderDp(ord.id, method);
          });
        });
      });

      container.querySelectorAll('[data-qris-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ord = orders.find((o) => o.id === btn.getAttribute('data-qris-order'));
          if (!ord) return;
          const sisa = Math.max(0, Number(ord.total) - Number(ord.paid));
          UI.openQrisModal({
            title: `Pelunasan Order #${ord.order_no}`,
            subtitle: `${ord.customer_name} · ${ord.material_name}`,
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: sisa,
            waPhone: ord.customer_wa,
            waName: ord.customer_name,
            waMessage: buildOrderWaMessage(tenant, ord),
            onConfirmPaid: () => settleOrderDp(ord.id, 'QRIS'),
          });
        });
      });

      container.querySelectorAll('[data-wa-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ord = orders.find((o) => o.id === btn.getAttribute('data-wa-order'));
          if (!ord) return;
          UI.openWaModal({
            phone: ord.customer_wa,
            recipientName: ord.customer_name,
            title: 'Kabari Pelanggan via WhatsApp',
            message: buildOrderWaMessage(tenant, ord),
          });
        });
      });

      container.querySelectorAll('[data-print-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ord = orders.find((o) => o.id === btn.getAttribute('data-print-order'));
          if (!ord) return;
          UI.openPrintModal({
            title: 'Nota Order Cetak #' + ord.order_no,
            paper: '58mm',
            htmlByPaper: buildOrderNoteHtml(tenant, ord),
            waPhone: ord.customer_wa,
            waName: ord.customer_name,
            waSummary: buildOrderWaMessage(tenant, ord),
          });
        });
      });

      container.querySelectorAll('[data-prc-void]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (isOperator) return;
          const ord = orders.find((o) => o.id === btn.getAttribute('data-prc-void'));
          if (!ord || ord.voided) return;
          if (window.EnterpriseSuite && typeof window.EnterpriseSuite.openVoidModal === 'function') {
            window.EnterpriseSuite.openVoidModal(tenant.id, {
              sourceType: 'percetakan',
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
    },

    renderBahanView(container, tenant, { onRefresh }) {
      const { materials } = tenant.data;
      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Daftar Bahan & Tarif Cetak</h2>
              <p class="text-sm text-slate-500 mt-0.5">Atur katalog bahan untuk mempermudah hitungan otomatis di Kasir Kalkulator Cetak.</p>
            </div>
            <button type="button" id="prc-add-mat-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0">
              <i data-lucide="plus" class="w-4 h-4"></i>
              Tambah Bahan Baru
            </button>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
            <table class="w-full min-w-[540px] text-left border-collapse">
              <thead>
                <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th class="py-3 px-4">Nama Bahan Cetak</th>
                  <th class="py-3 px-4">Mode Hitung</th>
                  <th class="py-3 px-4 text-right">Harga Satuan</th>
                  <th class="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 text-sm">
                ${materials
                  .map(
                    (m) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-3.5 px-4 font-semibold text-slate-900">${escapeHtml(m.name)}</td>
                    <td class="py-3.5 px-4 text-slate-600">${m.mode === 'area' ? 'Per Meter Persegi (P × L)' : 'Per Lembar / Pcs'}</td>
                    <td class="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">${formatRp(m.price)} / ${escapeHtml(m.unit)}</td>
                    <td class="py-3.5 px-4 text-right">
                      <button type="button" data-del-mat="${m.id}" class="text-xs text-slate-400 hover:text-rose-600 p-1.5 rounded-md hover:bg-rose-50">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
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

      document.getElementById('prc-add-mat-btn').addEventListener('click', () => {
        UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Tambah Bahan Cetak</h3>
              <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="mat-form" class="p-6 space-y-4">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Bahan</label>
                <input type="text" name="name" required placeholder="Contoh: Albatros + Laminasi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Mode Hitung</label>
                  <select name="mode" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="area">Per m² (P × L)</option>
                    <option value="sheet">Per Lembar / Pcs</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Satuan (Rp)</label>
                  <input type="number" name="price" min="100" required placeholder="35000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Bahan</button>
              </div>
            </form>
          </div>
        `);
        document.getElementById('mat-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const mode = fd.get('mode');
          API.updateTenant(tenant.id, (t) => {
            t.data.materials.push({
              id: 'mat-' + Date.now(),
              name: String(fd.get('name')).trim(),
              mode,
              price: Number(fd.get('price')),
              unit: mode === 'area' ? 'm²' : 'lembar',
            });
          });
          UI.closeModal();
          UI.toast('Bahan cetak baru ditambahkan.', 'success');
          if (onRefresh) onRefresh();
        });
      });

      container.querySelectorAll('[data-del-mat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del-mat');
          API.updateTenant(tenant.id, (t) => {
            t.data.materials = t.data.materials.filter((m) => m.id !== id);
          });
          UI.toast('Bahan cetak dihapus.', 'warning');
          if (onRefresh) onRefresh();
        });
      });
    },
  };

  global.AppPercetakan = AppPercetakan;
})(window);
