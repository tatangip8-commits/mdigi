/* ==========================================================================
   mdigi.my.id — app-toko.js
   Modul Lengkap mdigi Toko Umum (app_type: 'toko')
   Fitur: Dashboard Toko (Omzet Hari Ini, Estimasi Laba Kotor, Total Transaksi,
          Peringatan Stok Menipis < 5 pcs, Grafik Penjualan Chart.js),
          Kasir POS Cepat (Pencarian, Grid Produk, Keranjang, Diskon, Kembalian Tunai
          / QRIS Dinamis, Auto potong stok, Auto masuk Arus Kas, Struk Thermal 58mm + WA),
          Manajemen Produk & Stok (SKU, Nama, Kategori, Harga Modal, Harga Jual, Stok).
   ========================================================================== */

(function (global) {
  'use strict';

  const POS_CART_STATE = {
    tenantId: '',
    items: [],
    discount: 0,
    method: 'Tunai',
    cashReceived: 0,
    memberPhone: '',
    memberName: '',
    redeemPoints: false,
    dueDate: '',
  };

  function buildPosReceiptHtml(tenant, tx) {
    return `
      <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
        ${sanitizeLogoUrl(tenant.settings.logo) ? `<img src="${escapeHtml(sanitizeLogoUrl(tenant.settings.logo))}" alt="Logo" class="w-10 h-10 object-contain mx-auto mb-1" />` : ''}
        <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
        <div class="text-[10px] text-slate-500">WA: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
      </div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between"><span>No. Struk</span><span class="font-bold">${escapeHtml(tx.receipt_no)}</span></div>
        <div class="flex justify-between"><span>Waktu</span><span>${formatDateID(tx.date)} ${escapeHtml(tx.time || '')}</span></div>
        <div class="flex justify-between"><span>Bayar</span><span>${escapeHtml(tx.method)}</span></div>
      </div>
      <div class="space-y-1.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        ${tx.items
          .map(
            (it) => `
          <div>
            <div class="font-semibold">${escapeHtml(it.name)}</div>
            <div class="flex justify-between text-slate-600">
              <span>${it.qty} × ${formatRp(it.price)}</span>
              <span class="text-slate-900">${formatRp(it.qty * it.price)}</span>
            </div>
          </div>`
          )
          .join('')}
      </div>
      <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between"><span>Subtotal</span><span>${formatRp(tx.subtotal)}</span></div>
        ${Number(tx.discount) > 0 ? `<div class="flex justify-between text-rose-700"><span>Diskon</span><span>-${formatRp(tx.discount)}</span></div>` : ''}
        <div class="flex justify-between font-bold text-xs pt-0.5"><span>TOTAL</span><span>${formatRp(tx.total)}</span></div>
        ${
          tx.method === 'Tunai'
            ? `<div class="flex justify-between"><span>Tunai</span><span>${formatRp(tx.cash_received)}</span></div>
               <div class="flex justify-between font-semibold"><span>Kembalian</span><span>${formatRp(tx.change)}</span></div>`
            : `<div class="flex justify-between text-emerald-700 font-semibold"><span>Status QRIS</span><span>LUNAS</span></div>`
        }
      </div>
      <div class="text-center text-[10px] text-slate-600">
        <div>Terima kasih sudah berbelanja!</div>
        <div>Barang yang sudah dibeli tidak dapat ditukar.</div>
        <div class="text-[9px] text-slate-400 mt-1">mdigi.my.id · Kasir POS UMKM</div>
      </div>
    `;
  }

  function buildPosWaSummary(tenant, tx) {
    const lines = tx.items.map((it) => `- ${it.name} (${it.qty} × ${formatRp(it.price)}) = ${formatRp(it.qty * it.price)}`).join('\n');
    return `Struk Belanja *${tenant.name}*\nNo: ${tx.receipt_no} · ${formatDateID(tx.date)} ${tx.time || ''}\n\n${lines}\n\nSubtotal: ${formatRp(tx.subtotal)}${
      Number(tx.discount) > 0 ? `\nDiskon: -${formatRp(tx.discount)}` : ''
    }\n*TOTAL: ${formatRp(tx.total)}*\nMetode: ${tx.method}${tx.method === 'Tunai' ? ` (Kembalian ${formatRp(tx.change)})` : ' (Lunas)'}\n\nTerima kasih sudah berbelanja di ${tenant.name}!`;
  }

  const AppToko = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Toko', icon: 'layout-dashboard' },
        { id: 'pos', label: 'Kasir POS Cepat', icon: 'shopping-cart' },
        { id: 'produk', label: 'Produk & Stok', icon: 'boxes' },
        { id: 'riwayat', label: role === 'kasir' ? 'Riwayat Transaksi' : 'Riwayat Struk', icon: 'receipt' },
        { id: 'aruskas', label: 'Arus Kas / BKU', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan Toko', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('toko', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    render(container, tenant, { activeTab, role, onRefresh }) {
      const readOnly = !API.hasPermission('toko', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'pos';

      if (tab === 'dashboard') {
        this.renderDashboard(container, tenant, { onRefresh });
      } else if (tab === 'pos') {
        this.renderPosView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'produk') {
        this.renderProdukView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'riwayat') {
        this.renderRiwayatView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate: onRefresh });
      } else if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate: onRefresh });
      }
    },

    renderDashboard(container, tenant, { onRefresh }) {
      const { products, transactions } = tenant.data;
      const activeTransactions = (transactions || []).filter((tx) => !tx.voided);
      const today = todayISO();

      const txToday = activeTransactions.filter((tx) => tx.date === today);
      const omzetHariIni = txToday.reduce((s, tx) => s + Number(tx.total), 0);
      const labaHariIni = txToday.reduce((s, tx) => s + Number(tx.profit || 0), 0);
      const totalLabaAll = activeTransactions.reduce((s, tx) => s + Number(tx.profit || 0), 0);
      const lowStockProducts = products.filter((p) => Number(p.stock) < 5);

      const outOfStockCount = products.filter((p) => Number(p.stock) <= 0).length;
      const lowStockHtml =
        lowStockProducts.length === 0
          ? ''
          : lowStockProducts
              .map(
                (p) => `
              <div class="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                <div class="min-w-0">
                  <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(p.name)}</div>
                  <div class="text-xs text-slate-500 font-mono truncate">${escapeHtml(p.sku)} · Modal ${formatRp(p.cost)}</div>
                </div>
                <div class="text-right shrink-0 flex items-center gap-2.5">
                  <span class="font-mono text-xs font-bold tabular-nums ${p.stock <= 0 ? 'text-rose-600' : 'text-amber-600'}">Sisa ${p.stock}</span>
                  <button type="button" data-quick-restock="${p.id}" class="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors">+10 Stok</button>
                </div>
              </div>`
              )
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Toko — ${tenant.name}`,
        subtitle: `${products.length} SKU aktif · ${txToday.length} struk hari ini (${formatDateID(today)})`,
        primaryAction: { id: 'toko-goto-pos', label: 'Buka Kasir POS', icon: 'shopping-cart', tab: 'pos' },
        todoTitle: 'Yang Perlu Diperhatikan',
        todos: [
          { label: 'Transaksi Hari Ini', value: txToday.length, tone: 'emerald', tab: 'riwayat', hint: formatRp(omzetHariIni) },
          { label: 'Stok Menipis (<5)', value: lowStockProducts.length, tone: lowStockProducts.length > 0 ? 'amber' : 'emerald', tab: 'produk', hint: 'Perlu kulakan' },
          { label: 'Stok Habis', value: outOfStockCount, tone: outOfStockCount > 0 ? 'rose' : 'neutral', tab: 'produk', hint: 'Segera restok' },
          { label: 'Total SKU Produk', value: products.length, tone: 'neutral', tab: 'produk', hint: 'Katalog toko' },
        ],
        shortcuts: [
          { label: 'Kasir POS', sub: 'Scan & Cetak Struk', icon: 'shopping-cart', tab: 'pos', accent: 'bg-emerald-50 text-emerald-700' },
          { label: 'Stok Produk', sub: `${products.length} SKU`, icon: 'package', tab: 'produk', accent: 'bg-amber-50 text-amber-700' },
          { label: 'Riwayat Struk', sub: `${activeTransactions.length} aktif`, icon: 'receipt', tab: 'riwayat', accent: 'bg-cyan-50 text-cyan-700' },
          { label: 'Arus Kas', sub: 'Laba & BKU', icon: 'wallet', tab: 'aruskas', accent: 'bg-slate-100 text-slate-700' },
        ],
        kpis: [
          { label: 'Omzet Hari Ini', value: formatRp(omzetHariIni), sub: `${txToday.length} struk selesai`, tone: 'neutral' },
          {
            label: labaHariIni < 0 ? 'Rugi Kotor Hari Ini (Minus)' : 'Laba Kotor Hari Ini',
            value: formatSignedRp(labaHariIni),
            sub: `Akumulasi: ${formatSignedRp(totalLabaAll)}${totalLabaAll < 0 ? ' (Rugi)' : ''}`,
            tone: labaHariIni < 0 ? 'rose' : 'emerald',
          },
          { label: 'Transaksi Aktif', value: `${activeTransactions.length}`, sub: `${products.length} produk aktif`, tone: 'cyan' },
          { label: 'Peringatan Stok', value: `${lowStockProducts.length} SKU`, sub: lowStockProducts.length > 0 ? 'Segera restok barang' : 'Semua stok aman', tone: lowStockProducts.length > 0 ? 'amber' : 'emerald' },
        ],
        chart: {
          id: 'toko-dash-chart',
          title: 'Omzet & Laba / Rugi Kotor Harian',
          subtitle: 'Total penjualan kasir dibanding margin laba/rugi (merah jika rugi)',
        },
        list: {
          title: 'Stok Menipis (< 5 pcs)',
          subtitle: 'Klik +10 Stok untuk tambah cepat',
          actionLabel: 'Kelola Produk →',
          actionTab: 'produk',
          emptyText: 'Semua stok produk berada di level aman (≥ 5 pcs).',
          bodyHtml: lowStockHtml,
        },
      });

      refreshIcons();

      const byDate = {};
      activeTransactions.forEach((tx) => {
        if (!byDate[tx.date]) byDate[tx.date] = { sales: 0, profit: 0 };
        byDate[tx.date].sales += Number(tx.total);
        byDate[tx.date].profit += Number(tx.profit || 0);
      });
      const labels = Object.keys(byDate).sort();
      const profitSeries = labels.length ? labels.map((d) => byDate[d].profit) : [0];
      ChartRegistry.register('toko-dash-chart', {
        type: 'bar',
        data: {
          labels: labels.length ? labels.map(formatDateID) : ['Belum ada penjualan'],
          datasets: [
            { label: 'Omzet Penjualan', data: labels.length ? labels.map((d) => byDate[d].sales) : [0], backgroundColor: '#0f172a', borderRadius: 6 },
            {
              label: 'Laba / Rugi Kotor',
              data: profitSeries,
              backgroundColor: profitSeries.map((v) => (v < 0 ? '#f43f5e' : '#10b981')),
              borderRadius: 6,
            },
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

      const gotoPos = document.getElementById('toko-goto-pos');
      if (gotoPos) {
        gotoPos.addEventListener('click', () => {
          if (window.BukasApp) window.BukasApp.setActiveTab('pos');
        });
      }

      container.querySelectorAll('[data-quick-restock]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-quick-restock');
          API.updateTenant(tenant.id, (t) => {
            const p = t.data.products.find((x) => x.id === id);
            if (p) p.stock = Number(p.stock) + 10;
          });
          UI.toast('Stok produk berhasil ditambah +10 pcs.', 'success');
          if (onRefresh) onRefresh();
        });
      });
    },

    renderPosView(container, tenant, { readOnly, onRefresh }) {
      const { products } = tenant.data;
      if (POS_CART_STATE.tenantId !== tenant.id) {
        POS_CART_STATE.tenantId = tenant.id;
        POS_CART_STATE.items = [];
        POS_CART_STATE.discount = 0;
        POS_CART_STATE.method = 'Tunai';
        POS_CART_STATE.cashReceived = 0;
        POS_CART_STATE.memberPhone = '';
        POS_CART_STATE.memberName = '';
        POS_CART_STATE.redeemPoints = false;
        POS_CART_STATE.dueDate = offsetDateISO(14);
      }
      const searchQ = (container.dataset.posSearch || '').toLowerCase();
      const catFilter = container.dataset.posCat || 'all';
      const categories = Array.from(new Set(products.map((p) => p.category)));

      POS_CART_STATE.items = POS_CART_STATE.items.filter((ci) => products.some((p) => p.id === ci.product_id));

      const filteredProducts = products.filter((p) => {
        if (catFilter !== 'all' && p.category !== catFilter) return false;
        if (searchQ && !`${p.sku} ${p.name} ${p.category}`.toLowerCase().includes(searchQ)) return false;
        return true;
      });

      const cartDetailed = POS_CART_STATE.items.map((ci) => {
        const prod = products.find((p) => p.id === ci.product_id);
        const pricing = global.EnterpriseSuite
          ? global.EnterpriseSuite.getEffectiveUnitPrice(prod, ci.qty)
          : { unitPrice: Number(prod.price), basePrice: Number(prod.price), isWholesale: false, savedPerUnit: 0 };
        return { ci, prod, pricing };
      });
      const matchedMember = global.EnterpriseSuite && POS_CART_STATE.memberPhone
        ? global.EnterpriseSuite.findMemberByPhone(tenant, POS_CART_STATE.memberPhone)
        : null;
      const loyaltyCfg = global.EnterpriseSuite
        ? global.EnterpriseSuite.getLoyaltyConfig(tenant)
        : { earnPerRp: 10000, pointValueRp: 500 };

      const computePosTotals = () => {
        const sub = cartDetailed.reduce((s, x) => s + x.ci.qty * Number(x.pricing.unitPrice), 0);
        const wholesaleSaved = cartDetailed.reduce((s, x) => s + x.ci.qty * Number(x.pricing.savedPerUnit || 0), 0);
        const cost = cartDetailed.reduce((s, x) => s + x.ci.qty * Number(x.prod.cost), 0);
        const manualDisc = Math.min(sub, Math.max(0, Math.round(Number(POS_CART_STATE.discount) || 0)));
        const afterManual = Math.max(0, sub - manualDisc);
        const availPts = matchedMember ? Number(matchedMember.points || 0) : 0;
        const maxRedeemablePts = Math.min(availPts, Math.floor(afterManual / loyaltyCfg.pointValueRp));
        const redeemedPts = POS_CART_STATE.redeemPoints && maxRedeemablePts > 0 ? maxRedeemablePts : 0;
        const pointsDisc = redeemedPts * loyaltyCfg.pointValueRp;
        const disc = manualDisc + pointsDisc;
        const grand = Math.max(0, sub - disc);
        const estProf = grand - cost;
        const cash = Math.max(0, Math.round(Number(POS_CART_STATE.cashReceived) || 0));
        const diff = cash - grand;
        const earnPts = POS_CART_STATE.memberPhone ? Math.floor(grand / loyaltyCfg.earnPerRp) : 0;
        return { subtotal: sub, wholesaleSaved, costTotal: cost, manualDisc, redeemedPts, pointsDisc, discount: disc, grandTotal: grand, estProfit: estProf, cashReceived: cash, cashDiff: diff, earnPts };
      };
      const { subtotal, wholesaleSaved, costTotal, redeemedPts, pointsDisc, discount, grandTotal, estProfit, cashReceived, cashDiff, earnPts } = computePosTotals();

      container.innerHTML = `
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div class="xl:col-span-7 space-y-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div class="relative">
                <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input type="text" id="pos-search-input" value="${escapeHtml(container.dataset.posSearch || '')}" placeholder="Ketik nama barang atau kode SKU untuk tambah cepat..." class="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                ${['all', ...categories]
                  .map(
                    (c) => `
                  <button type="button" data-pos-cat="${escapeHtml(c)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      catFilter === c ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }">${c === 'all' ? 'Semua Produk' : escapeHtml(c)}</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              ${
                filteredProducts.length === 0
                  ? `<div class="col-span-full bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">Produk tidak ditemukan.</div>`
                  : filteredProducts
                      .map((p) => {
                        const inCart = POS_CART_STATE.items.find((x) => x.product_id === p.id);
                        const outOfStock = Number(p.stock) <= 0;
                        const lowStock = Number(p.stock) > 0 && Number(p.stock) < 5;
                        return `
                          <button type="button" data-pos-add="${p.id}" ${outOfStock ? 'disabled' : ''} class="text-left bg-white rounded-xl border p-4 transition-all flex flex-col justify-between gap-2 ${
                          outOfStock
                            ? 'border-slate-200 opacity-50 cursor-not-allowed'
                            : inCart
                            ? 'border-cyan-500 ring-1 ring-cyan-500 bg-cyan-50/20'
                            : 'border-slate-200 hover:border-slate-400'
                        }">
                            <div>
                              <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                <span class="font-mono">${escapeHtml(p.sku)}</span>
                                <span class="font-mono font-semibold ${outOfStock ? 'text-rose-600' : lowStock ? 'text-amber-600' : 'text-slate-500'}">Stok ${p.stock}</span>
                              </div>
                              <div class="font-semibold text-sm text-slate-900 mt-1 leading-snug">${escapeHtml(p.name)}</div>
                              ${
                                Number(p.wholesale_min_qty || 0) >= 2 && Number(p.wholesale_price || 0) > 0
                                  ? `<div class="text-[10px] font-mono font-semibold text-indigo-700 mt-1">Grosir ≥${p.wholesale_min_qty}: ${formatRp(p.wholesale_price)}</div>`
                                  : ''
                              }
                            </div>
                            <div class="flex items-center justify-between pt-2 border-t border-slate-100">
                              <span class="font-mono font-bold text-sm text-slate-900 tabular-nums">${formatRp(p.price)}</span>
                              ${
                                inCart
                                  ? `<span class="font-mono text-xs font-bold text-cyan-700">${inCart.qty} di keranjang</span>`
                                  : `<span class="text-xs font-semibold text-emerald-700">+ Tambah</span>`
                              }
                            </div>
                          </button>`;
                      })
                      .join('')
              }
            </div>
          </div>

          <div class="xl:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden sticky top-16">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 class="font-display font-bold text-base text-slate-900">Keranjang Kasir</h3>
                <p class="text-xs text-slate-500">${cartDetailed.reduce((s, x) => s + x.ci.qty, 0)} item dipilih${wholesaleSaved > 0 ? ' · Hemat grosir ' + formatRp(wholesaleSaved) : ''}</p>
              </div>
              ${
                cartDetailed.length > 0
                  ? `<button type="button" id="pos-clear-cart" class="text-xs font-semibold text-rose-600 hover:underline">Kosongkan</button>`
                  : ''
              }
            </div>

            <div class="p-5 space-y-4">
              <div class="max-h-60 overflow-y-auto divide-y divide-slate-100 pr-1">
                ${
                  cartDetailed.length === 0
                    ? `<div class="py-10 text-center text-xs text-slate-400">Klik produk di sebelah kiri untuk mulai transaksi kasir.</div>`
                    : cartDetailed
                        .map(
                          ({ ci, prod, pricing }) => `
                        <div class="py-2.5 flex items-center justify-between gap-2">
                          <div class="min-w-0 flex-1">
                            <div class="text-sm font-semibold text-slate-900 truncate flex items-center gap-1.5">
                              <span>${escapeHtml(prod.name)}</span>
                              ${pricing.isWholesale ? `<span class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">GROSIR</span>` : ''}
                            </div>
                            <div class="text-xs font-mono text-slate-500">
                              ${pricing.isWholesale ? `<span class="line-through text-slate-400 mr-1">${formatRp(pricing.basePrice)}</span>` : ''}${formatRp(pricing.unitPrice)} × ${ci.qty} = <strong class="text-slate-800">${formatRp(ci.qty * pricing.unitPrice)}</strong>
                            </div>
                          </div>
                          <div class="inline-flex items-center gap-1 shrink-0">
                            <button type="button" data-cart-dec="${prod.id}" class="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100 font-bold">−</button>
                            <span class="w-7 text-center font-mono text-xs font-bold">${ci.qty}</span>
                            <button type="button" data-cart-inc="${prod.id}" class="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100 font-bold">+</button>
                          </div>
                        </div>`
                        )
                        .join('')
                }
              </div>

              <!-- Member WA & Poin Loyalitas -->
              <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
                <div class="flex items-center justify-between">
                  <span class="font-semibold text-slate-700">Member WA &amp; Poin Loyalitas</span>
                  ${
                    matchedMember
                      ? `<span class="font-mono font-bold text-emerald-700">${matchedMember.points} Poin (${formatRp(matchedMember.points * loyaltyCfg.pointValueRp)})</span>`
                      : POS_CART_STATE.memberPhone
                      ? `<span class="text-cyan-700 font-semibold">Member Baru (+${earnPts} poin)</span>`
                      : `<span class="text-slate-400">Opsional</span>`
                  }
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <input type="tel" id="pos-member-phone" value="${escapeHtml(POS_CART_STATE.memberPhone)}" placeholder="No. WA (0812...)" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                  <input type="text" id="pos-member-name" value="${escapeHtml(POS_CART_STATE.memberName || (matchedMember ? matchedMember.name : ''))}" placeholder="Nama Pelanggan" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
                </div>
                ${
                  matchedMember && Number(matchedMember.points || 0) > 0
                    ? `<label class="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 cursor-pointer">
                        <span class="flex items-center gap-1.5 font-semibold text-emerald-800">
                          <input type="checkbox" id="pos-redeem-pts" ${POS_CART_STATE.redeemPoints ? 'checked' : ''} class="rounded border-emerald-400" />
                          Tukar Poin Loyalitas
                        </span>
                        <span class="font-mono font-bold text-emerald-700">${POS_CART_STATE.redeemPoints ? '-' + formatRp(pointsDisc) + ' (' + redeemedPts + ' pt)' : 'Maks ' + formatRp(matchedMember.points * loyaltyCfg.pointValueRp)}</span>
                      </label>`
                    : ''
                }
              </div>

              <div class="border-t border-slate-200 pt-3 space-y-2.5 text-sm">
                <div class="flex items-center justify-between gap-3">
                  <label for="pos-discount-input" class="text-xs font-semibold text-slate-600">Diskon Manual (Rp)</label>
                  <input type="number" id="pos-discount-input" value="${POS_CART_STATE.discount}" min="0" step="500" class="w-36 px-3 py-1.5 rounded-lg border border-slate-200 text-right font-mono text-xs" />
                </div>
                <div class="flex justify-between text-xs text-slate-500">
                  <span>Subtotal${pointsDisc > 0 ? ' · Potongan Poin -' + formatRp(pointsDisc) : ''}</span>
                  <span class="font-mono tabular-nums">${formatRp(subtotal)}</span>
                </div>
                <div class="flex justify-between items-baseline pt-1">
                  <span class="font-display font-bold text-slate-900">TOTAL BAYAR</span>
                  <span id="pos-grand-total" class="font-mono text-2xl font-bold text-slate-900 tabular-nums">${formatRp(grandTotal)}</span>
                </div>
                <div id="pos-profit-box" class="${cartDetailed.length === 0 ? 'hidden ' : ''}flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${estProfit < 0 ? 'bg-rose-50 border border-rose-200 text-rose-700 font-bold' : 'bg-emerald-50/70 border border-emerald-200 text-emerald-700 font-semibold'}">
                  <span id="pos-profit-label">${estProfit < 0 ? 'Peringatan: Transaksi Rugi (Minus)' : 'Estimasi Laba Transaksi'}</span>
                  <span id="pos-profit-value" class="font-mono tabular-nums">${formatSignedRp(estProfit)}</span>
                </div>
              </div>

              <div class="space-y-3 pt-2 border-t border-slate-200">
                <div class="grid grid-cols-3 gap-2">
                  <button type="button" id="pos-method-tunai" class="py-2 rounded-lg text-xs font-bold border-2 transition-colors ${
                    POS_CART_STATE.method === 'Tunai' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'
                  }">Tunai</button>
                  <button type="button" id="pos-method-qris" class="py-2 rounded-lg text-xs font-bold border-2 transition-colors ${
                    POS_CART_STATE.method === 'QRIS' ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-slate-200 bg-white text-slate-700'
                  }">QRIS Dinamis</button>
                  <button type="button" id="pos-method-kasbon" class="py-2 rounded-lg text-xs font-bold border-2 transition-colors ${
                    POS_CART_STATE.method === 'Kasbon' ? 'border-amber-600 bg-amber-600 text-white' : 'border-slate-200 bg-white text-slate-700'
                  }">Kasbon</button>
                </div>

                ${
                  POS_CART_STATE.method === 'Tunai'
                    ? `<div class="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <div class="flex items-center justify-between gap-2">
                          <label class="text-xs font-semibold text-slate-600">Uang Diterima</label>
                          <input type="number" id="pos-cash-input" value="${POS_CART_STATE.cashReceived || ''}" placeholder="${grandTotal}" min="0" step="500" class="w-40 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-right font-mono font-bold text-sm" />
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                          ${[grandTotal, 50000, 100000, 150000]
                            .filter((v, idx, arr) => v > 0 && arr.indexOf(v) === idx)
                            .map(
                              (v) => `<button type="button" data-quick-cash="${v}" class="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-mono font-semibold text-slate-700 hover:bg-slate-100">${v === grandTotal ? 'Uang Pas' : formatRp(v)}</button>`
                            )
                            .join('')}
                        </div>
                        <div class="flex justify-between items-center pt-1.5 border-t border-slate-200 text-xs">
                          <span id="pos-change-label" class="font-semibold ${cashReceived > 0 && cashDiff < 0 ? 'text-rose-600' : 'text-slate-600'}">${cashReceived > 0 && cashDiff < 0 ? 'Kurang Bayar' : 'Kembalian'}</span>
                          <span id="pos-change-value" class="font-mono text-base font-bold ${cashReceived > 0 && cashDiff < 0 ? 'text-rose-600' : cashReceived >= grandTotal && grandTotal > 0 ? 'text-emerald-700' : 'text-slate-400'} tabular-nums">${
                            cashReceived > 0 && cashDiff < 0 ? formatRp(cashDiff) : cashReceived >= grandTotal ? formatRp(Math.max(0, cashDiff)) : 'Rp 0'
                          }</span>
                        </div>
                      </div>`
                    : POS_CART_STATE.method === 'Kasbon'
                    ? `<div class="bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 text-xs space-y-2">
                        <div class="font-semibold text-amber-900">Pembayaran Kasbon / Tempo (Masuk Buku Kasbon)</div>
                        <div class="flex items-center justify-between gap-2">
                          <label class="text-amber-800 font-semibold">Jatuh Tempo</label>
                          <input type="date" id="pos-kasbon-due" value="${escapeHtml(POS_CART_STATE.dueDate || offsetDateISO(14))}" class="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-mono text-xs" />
                        </div>
                        <p class="text-[11px] text-amber-800">Isi <strong>Nama Pelanggan</strong> &amp; <strong>No. WA</strong> di kotak Member di atas. Stok langsung terpotong &amp; tercatat sebagai piutang kasbon.</p>
                      </div>`
                    : `<div class="bg-cyan-50/70 border border-cyan-200 rounded-xl p-3.5 text-xs text-slate-700">
                        Klik tombol di bawah untuk menampilkan <strong id="pos-qris-hint">QRIS Dinamis (${formatRp(grandTotal)})</strong> lalu konfirmasi setelah pembayaran diterima.
                      </div>`
                }

                <button type="button" id="pos-checkout-btn" ${cartDetailed.length === 0 || readOnly ? 'disabled' : ''} class="w-full py-3 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2">
                  <i data-lucide="${POS_CART_STATE.method === 'QRIS' ? 'qr-code' : POS_CART_STATE.method === 'Kasbon' ? 'hand-coins' : 'check-circle-2'}" class="w-4 h-4"></i>
                  ${POS_CART_STATE.method === 'QRIS' ? 'Tampilkan QRIS Dinamis & Bayar' : POS_CART_STATE.method === 'Kasbon' ? 'Simpan Transaksi Kasbon & Cetak Nota' : 'Selesaikan Transaksi & Cetak Struk'}
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      const searchEl = document.getElementById('pos-search-input');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          container.dataset.posSearch = searchEl.value;
          AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
          const refocused = document.getElementById('pos-search-input');
          if (refocused) {
            refocused.focus();
            refocused.setSelectionRange(refocused.value.length, refocused.value.length);
          }
        });
      }

      container.querySelectorAll('[data-pos-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.posCat = btn.getAttribute('data-pos-cat');
          AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
        });
      });

      const addToCart = (productId) => {
        const prod = products.find((p) => p.id === productId);
        if (!prod || prod.stock <= 0) return;
        const existing = POS_CART_STATE.items.find((x) => x.product_id === productId);
        if (existing) {
          if (existing.qty >= prod.stock) {
            UI.toast(`Stok ${prod.name} tersisa ${prod.stock} pcs.`, 'warning');
            return;
          }
          existing.qty += 1;
        } else {
          POS_CART_STATE.items.push({ product_id: productId, qty: 1 });
        }
        AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
      };

      container.querySelectorAll('[data-pos-add]').forEach((btn) => {
        btn.addEventListener('click', () => addToCart(btn.getAttribute('data-pos-add')));
      });

      container.querySelectorAll('[data-cart-inc]').forEach((btn) => {
        btn.addEventListener('click', () => addToCart(btn.getAttribute('data-cart-inc')));
      });

      container.querySelectorAll('[data-cart-dec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-cart-dec');
          const idx = POS_CART_STATE.items.findIndex((x) => x.product_id === id);
          if (idx === -1) return;
          if (POS_CART_STATE.items[idx].qty <= 1) {
            POS_CART_STATE.items.splice(idx, 1);
          } else {
            POS_CART_STATE.items[idx].qty -= 1;
          }
          AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
        });
      });

      const clearBtn = document.getElementById('pos-clear-cart');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          POS_CART_STATE.items = [];
          POS_CART_STATE.discount = 0;
          POS_CART_STATE.cashReceived = 0;
          AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
        });
      }

      const updateLivePosSummary = () => {
        const live = computePosTotals();
        const gtEl = document.getElementById('pos-grand-total');
        if (gtEl) gtEl.textContent = formatRp(live.grandTotal);
        const qrisHint = document.getElementById('pos-qris-hint');
        if (qrisHint) qrisHint.textContent = `QRIS Dinamis (${formatRp(live.grandTotal)})`;
        const prBox = document.getElementById('pos-profit-box');
        const prLbl = document.getElementById('pos-profit-label');
        const prVal = document.getElementById('pos-profit-value');
        if (prBox && prLbl && prVal) {
          prBox.className = `${cartDetailed.length === 0 ? 'hidden ' : ''}flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${
            live.estProfit < 0
              ? 'bg-rose-50 border border-rose-200 text-rose-700 font-bold'
              : 'bg-emerald-50/70 border border-emerald-200 text-emerald-700 font-semibold'
          }`;
          prLbl.textContent = live.estProfit < 0 ? 'Peringatan: Transaksi Rugi (Minus)' : 'Estimasi Laba Transaksi';
          prVal.textContent = formatSignedRp(live.estProfit);
        }
        const chLbl = document.getElementById('pos-change-label');
        const chVal = document.getElementById('pos-change-value');
        if (chLbl && chVal) {
          const isShort = live.cashReceived > 0 && live.cashDiff < 0;
          chLbl.className = `font-semibold ${isShort ? 'text-rose-600' : 'text-slate-600'}`;
          chLbl.textContent = isShort ? 'Kurang Bayar' : 'Kembalian';
          chVal.className = `font-mono text-base font-bold tabular-nums ${
            isShort ? 'text-rose-600' : live.cashReceived >= live.grandTotal && live.grandTotal > 0 ? 'text-emerald-700' : 'text-slate-400'
          }`;
          chVal.textContent = isShort
            ? formatRp(live.cashDiff)
            : live.cashReceived >= live.grandTotal
            ? formatRp(Math.max(0, live.cashDiff))
            : 'Rp 0';
        }
      };

      const discInput = document.getElementById('pos-discount-input');
      if (discInput) {
        discInput.addEventListener('input', () => {
          POS_CART_STATE.discount = Math.max(0, Math.round(Number(discInput.value) || 0));
          updateLivePosSummary();
        });
      }

      const memPhoneEl = document.getElementById('pos-member-phone');
      if (memPhoneEl) {
        memPhoneEl.addEventListener('change', () => {
          POS_CART_STATE.memberPhone = memPhoneEl.value.trim();
          const found = global.EnterpriseSuite ? global.EnterpriseSuite.findMemberByPhone(tenant, POS_CART_STATE.memberPhone) : null;
          if (found && !POS_CART_STATE.memberName) POS_CART_STATE.memberName = found.name;
          AppToko.renderPosView(container, API.getTenant(tenant.id), { readOnly, onRefresh });
        });
      }
      const memNameEl = document.getElementById('pos-member-name');
      if (memNameEl) {
        memNameEl.addEventListener('input', () => {
          POS_CART_STATE.memberName = memNameEl.value;
        });
      }
      const redeemEl = document.getElementById('pos-redeem-pts');
      if (redeemEl) {
        redeemEl.addEventListener('change', () => {
          POS_CART_STATE.redeemPoints = redeemEl.checked;
          AppToko.renderPosView(container, API.getTenant(tenant.id), { readOnly, onRefresh });
        });
      }
      const dueEl = document.getElementById('pos-kasbon-due');
      if (dueEl) {
        dueEl.addEventListener('change', () => {
          POS_CART_STATE.dueDate = dueEl.value;
        });
      }

      document.getElementById('pos-method-tunai').addEventListener('click', () => {
        POS_CART_STATE.method = 'Tunai';
        AppToko.renderPosView(container, API.getTenant(tenant.id), { readOnly, onRefresh });
      });

      document.getElementById('pos-method-qris').addEventListener('click', () => {
        POS_CART_STATE.method = 'QRIS';
        AppToko.renderPosView(container, API.getTenant(tenant.id), { readOnly, onRefresh });
      });

      const kasbonMethodBtn = document.getElementById('pos-method-kasbon');
      if (kasbonMethodBtn) {
        kasbonMethodBtn.addEventListener('click', () => {
          POS_CART_STATE.method = 'Kasbon';
          AppToko.renderPosView(container, API.getTenant(tenant.id), { readOnly, onRefresh });
        });
      }

      const cashInput = document.getElementById('pos-cash-input');
      if (cashInput) {
        cashInput.addEventListener('input', () => {
          POS_CART_STATE.cashReceived = Math.max(0, Math.round(Number(cashInput.value) || 0));
          updateLivePosSummary();
        });
      }

      container.querySelectorAll('[data-quick-cash]').forEach((btn) => {
        btn.addEventListener('click', () => {
          POS_CART_STATE.cashReceived = Number(btn.getAttribute('data-quick-cash')) || 0;
          AppToko.renderPosView(container, API.getTenant(tenant.id), { readOnly, onRefresh });
        });
      });

      const finalizeSale = (paidMethod) => {
        const fresh = computePosTotals();
        const receiptNo = 'TRX-' + String(1001 + tenant.data.transactions.length);
        const now = new Date();
        const timeStr = now.toTimeString().slice(0, 5);
        const finalCash =
          paidMethod === 'Tunai'
            ? Math.max(fresh.grandTotal, Number(POS_CART_STATE.cashReceived) || fresh.grandTotal)
            : paidMethod === 'Kasbon'
            ? 0
            : fresh.grandTotal;
        const finalChange = paidMethod === 'Tunai' ? Math.max(0, finalCash - fresh.grandTotal) : 0;

        const txRecord = {
          id: 'tx-' + Date.now(),
          receipt_no: receiptNo,
          date: todayISO(),
          time: timeStr,
          method: paidMethod,
          discount: fresh.discount,
          points_discount: fresh.pointsDisc,
          redeemed_points: fresh.redeemedPts,
          wholesale_saved: fresh.wholesaleSaved,
          member_phone: normalizePhone(POS_CART_STATE.memberPhone),
          member_name: String(POS_CART_STATE.memberName || (matchedMember ? matchedMember.name : '')).trim(),
          subtotal: fresh.subtotal,
          total: fresh.grandTotal,
          cost_total: fresh.costTotal,
          profit: fresh.grandTotal - fresh.costTotal,
          cash_received: finalCash,
          change: finalChange,
          items: cartDetailed.map(({ ci, prod, pricing }) => ({
            product_id: prod.id,
            sku: prod.sku,
            name: prod.name,
            qty: ci.qty,
            price: Number(pricing.unitPrice),
            is_wholesale: !!pricing.isWholesale,
            cost: Number(prod.cost),
          })),
        };

        API.updateTenant(tenant.id, (t) => {
          txRecord.items.forEach((it) => {
            const p = t.data.products.find((x) => x.id === it.product_id);
            if (p) p.stock = Math.max(0, Number(p.stock) - Number(it.qty));
          });
          t.data.transactions.unshift(txRecord);
          if (paidMethod !== 'Kasbon') {
            t.cashflow.push({
              id: 'cf-' + Date.now(),
              date: todayISO(),
              type: 'in',
              category: 'Penjualan POS',
              description: `Struk #${receiptNo} (${paidMethod}) · ${txRecord.items.length} item${txRecord.profit < 0 ? ' [Rugi ' + formatRp(txRecord.profit) + ']' : ''}`,
              amount: fresh.grandTotal,
              ref: receiptNo,
            });
          }
        });

        if (paidMethod === 'Kasbon' && global.EnterpriseSuite) {
          global.EnterpriseSuite.addDebtEntry(tenant.id, {
            kind: 'piutang',
            party_name: txRecord.member_name || 'Pelanggan Kasbon',
            party_wa: txRecord.member_phone,
            amount: fresh.grandTotal,
            due_date: POS_CART_STATE.dueDate || offsetDateISO(14),
            ref: receiptNo,
            notes: `Belanja Kasir POS (${txRecord.items.length} item)`,
          });
        }

        if (txRecord.member_phone && global.EnterpriseSuite) {
          global.EnterpriseSuite.recordMemberTransaction(tenant.id, {
            phone: txRecord.member_phone,
            name: txRecord.member_name,
            spentAmount: fresh.grandTotal,
            redeemedPoints: fresh.redeemedPts,
          });
        }

        if (txRecord.profit < 0 && global.EnterpriseSuite) {
          global.EnterpriseSuite.logAudit(tenant.id, {
            category: 'Penjualan Rugi',
            action: `Transaksi POS Rugi #${receiptNo}`,
            detail: `Omzet ${formatRp(fresh.grandTotal)} vs Modal ${formatRp(fresh.costTotal)} · Rugi ${formatRp(txRecord.profit)}`,
            severity: 'high',
          });
        }

        POS_CART_STATE.items = [];
        POS_CART_STATE.discount = 0;
        POS_CART_STATE.cashReceived = 0;
        POS_CART_STATE.memberPhone = '';
        POS_CART_STATE.memberName = '';
        POS_CART_STATE.redeemPoints = false;

        UI.toast(
          paidMethod === 'Kasbon'
            ? `Kasbon #${receiptNo} (${formatRp(fresh.grandTotal)}) tercatat di Buku Kasbon & stok dipotong.`
            : txRecord.profit < 0
            ? `Transaksi #${receiptNo} tersimpan dengan catatan RUGI ${formatRp(txRecord.profit)}.`
            : `Transaksi #${receiptNo} (${formatRp(fresh.grandTotal)}) berhasil! Stok dipotong & kas bertambah.`,
          txRecord.profit < 0 ? 'warning' : 'success'
        );
        if (onRefresh) onRefresh();

        const freshTenant = API.getTenant(tenant.id);
        UI.openPrintModal({
          title: 'Struk Belanja #' + receiptNo,
          paper: '58mm',
          htmlContent: buildPosReceiptHtml(freshTenant, txRecord),
          waPhone: txRecord.member_phone || freshTenant.settings.admin_wa,
          waName: txRecord.member_name || 'Pelanggan ' + freshTenant.name,
          waSummary: buildPosWaSummary(freshTenant, txRecord),
        });
      };

      const checkoutBtn = document.getElementById('pos-checkout-btn');
      if (checkoutBtn) {
        checkoutBtn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin melakukan transaksi.', 'error');
            return;
          }
          if (cartDetailed.length === 0) return;
          const live = computePosTotals();
          if (POS_CART_STATE.method === 'QRIS') {
            UI.openQrisModal({
              title: 'Pembayaran Kasir POS',
              subtitle: `${cartDetailed.reduce((s, x) => s + x.ci.qty, 0)} item belanja`,
              merchantName: tenant.name,
              staticQris: tenant.settings.qris_static,
              amount: live.grandTotal,
              waPhone: tenant.settings.admin_wa,
              waName: 'Kasir ' + tenant.name,
              onConfirmPaid: () => finalizeSale('QRIS'),
            });
          } else if (POS_CART_STATE.method === 'Kasbon') {
            const custName = String(POS_CART_STATE.memberName || (matchedMember ? matchedMember.name : '')).trim();
            if (!custName) {
              UI.toast('Isi Nama Pelanggan di kotak Member untuk mencatat transaksi Kasbon.', 'error');
              return;
            }
            finalizeSale('Kasbon');
          } else {
            const cashInputEl = document.getElementById('pos-cash-input');
            const enteredCash = cashInputEl ? Math.max(0, Math.round(Number(cashInputEl.value) || 0)) : POS_CART_STATE.cashReceived;
            if (enteredCash > 0 && enteredCash < live.grandTotal) {
              UI.toast(`Uang diterima (${formatRp(enteredCash)}) kurang ${formatRp(live.grandTotal - enteredCash)} dari total belanja (${formatRp(live.grandTotal)}).`, 'error');
              return;
            }
            POS_CART_STATE.cashReceived = enteredCash || live.grandTotal;
            finalizeSale('Tunai');
          }
        });
      }
    },

    renderProdukView(container, tenant, { onRefresh }) {
      const { products } = tenant.data;
      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Manajemen Produk & Stok Toko</h2>
              <p class="text-sm text-slate-500 mt-0.5">Kelola kode SKU, harga modal, harga jual, estimasi margin, dan jumlah stok barang.</p>
            </div>
            <button type="button" id="toko-add-prod-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0">
              <i data-lucide="plus" class="w-4 h-4"></i>
              Tambah Produk Baru
            </button>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">SKU & Nama Produk</th>
                    <th class="py-3 px-4">Kategori</th>
                    <th class="py-3 px-4 text-right">Harga Modal</th>
                    <th class="py-3 px-4 text-right">Harga Jual</th>
                    <th class="py-3 px-4 text-right">Laba / Unit</th>
                    <th class="py-3 px-4 text-right">Stok</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${products
                    .map((p) => {
                      const margin = Number(p.price) - Number(p.cost);
                      const isZero = Number(p.stock) <= 0;
                      const isLow = Number(p.stock) > 0 && Number(p.stock) < 5;
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-3.5 px-4">
                            <div class="font-semibold text-slate-900">${escapeHtml(p.name)}</div>
                            <div class="text-xs font-mono text-slate-500">${escapeHtml(p.sku)}</div>
                          </td>
                          <td class="py-3.5 px-4 text-slate-600">${escapeHtml(p.category)}</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600">${formatRp(p.cost)}</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                            <div>${formatRp(p.price)}</div>
                            ${Number(p.wholesale_min_qty || 0) >= 2 && Number(p.wholesale_price || 0) > 0 ? `<div class="text-[10px] font-semibold text-indigo-700">Grosir ≥${p.wholesale_min_qty}: ${formatRp(p.wholesale_price)}</div>` : ''}
                          </td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums font-medium ${margin < 0 ? 'text-rose-600 font-bold' : 'text-emerald-700'}">${formatSignedRp(margin)}${margin < 0 ? ' (Rugi)' : ''}</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums font-bold ${isZero ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-slate-900'}">
                            ${p.stock} pcs${isLow ? ' · Menipis' : isZero ? ' · Habis' : ''}
                          </td>
                          <td class="py-3.5 px-4 text-right whitespace-nowrap">
                            <div class="inline-flex items-center gap-1.5">
                              <button type="button" data-edit-prod="${p.id}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">Edit / Stok</button>
                              <button type="button" data-del-prod="${p.id}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Hapus">
                                <i data-lucide="trash-2" class="w-4 h-4"></i>
                              </button>
                            </div>
                          </td>
                        </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      const openProductModal = (existing) => {
        const isEdit = !!existing;
        const d = existing || {
          sku: 'SMB-' + String(products.length + 1).padStart(3, '0'),
          name: '',
          category: 'Bahan Pokok',
          cost: 10000,
          price: 13000,
          wholesale_min_qty: 0,
          wholesale_price: 0,
          stock: 15,
        };
        UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit Produk & Stok' : 'Tambah Produk Baru'}</h3>
              <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="prod-form" class="p-6 space-y-3.5">
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Kode / SKU</label>
                  <input type="text" name="sku" value="${escapeHtml(d.sku)}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Kategori</label>
                  <input type="text" name="category" value="${escapeHtml(d.category)}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Produk</label>
                <input type="text" name="name" value="${escapeHtml(d.name)}" required placeholder="Contoh: Sabun Cuci Piring 750ml" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div class="grid grid-cols-3 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Modal</label>
                  <input type="number" name="cost" value="${d.cost}" min="0" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Jual</label>
                  <input type="number" name="price" value="${d.price}" min="0" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Stok (pcs)</label>
                  <input type="number" name="stock" value="${d.stock}" min="0" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3 bg-indigo-50/60 border border-indigo-200 rounded-xl p-3">
                <div>
                  <label class="block text-[11px] font-semibold text-indigo-900 mb-1">Min. Qty Grosir (Opsional)</label>
                  <input type="number" name="wholesale_min_qty" value="${Number(d.wholesale_min_qty || 0)}" min="0" placeholder="cth: 6" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs font-mono" />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-indigo-900 mb-1">Harga Grosir / Pcs (Rp)</label>
                  <input type="number" name="wholesale_price" value="${Number(d.wholesale_price || 0)}" min="0" placeholder="cth: 11500" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs font-mono" />
                </div>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Produk</button>
              </div>
            </form>
          </div>
        `);
        document.getElementById('prod-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = {
            sku: String(fd.get('sku')).trim(),
            name: String(fd.get('name')).trim(),
            category: String(fd.get('category')).trim(),
            cost: Math.max(0, Number(fd.get('cost')) || 0),
            price: Math.max(0, Number(fd.get('price')) || 0),
            wholesale_min_qty: Math.max(0, Math.round(Number(fd.get('wholesale_min_qty')) || 0)),
            wholesale_price: Math.max(0, Math.round(Number(fd.get('wholesale_price')) || 0)),
            stock: Math.max(0, Number(fd.get('stock')) || 0),
          };
          const priceChanged = isEdit && (Number(existing.cost) !== payload.cost || Number(existing.price) !== payload.price);
          API.updateTenant(tenant.id, (t) => {
            if (isEdit) {
              const idx = t.data.products.findIndex((x) => x.id === existing.id);
              if (idx !== -1) Object.assign(t.data.products[idx], payload);
            } else {
              t.data.products.push(Object.assign({ id: 'prd-' + Date.now() }, payload));
            }
          });
          if (priceChanged && global.EnterpriseSuite) {
            global.EnterpriseSuite.logAudit(tenant.id, {
              category: 'Harga Produk',
              action: `Ubah Harga ${payload.name}`,
              detail: `Modal ${formatRp(existing.cost)}→${formatRp(payload.cost)} · Jual ${formatRp(existing.price)}→${formatRp(payload.price)}`,
              severity: 'medium',
            });
          }
          UI.closeModal();
          UI.toast(isEdit ? 'Data produk diperbarui.' : 'Produk baru ditambahkan.', 'success');
          if (onRefresh) onRefresh();
        });
      };

      document.getElementById('toko-add-prod-btn').addEventListener('click', () => openProductModal(null));
      container.querySelectorAll('[data-edit-prod]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = products.find((x) => x.id === btn.getAttribute('data-edit-prod'));
          if (p) openProductModal(p);
        });
      });
      container.querySelectorAll('[data-del-prod]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del-prod');
          API.updateTenant(tenant.id, (t) => {
            t.data.products = t.data.products.filter((x) => x.id !== id);
          });
          UI.toast('Produk dihapus dari katalog.', 'warning');
          if (onRefresh) onRefresh();
        });
      });
    },

    renderRiwayatView(container, tenant, { readOnly = false, onRefresh } = {}) {
      const { transactions } = tenant.data;
      container.innerHTML = `
        <div class="space-y-6">
          <div>
            <h2 class="font-display text-xl font-bold text-slate-900">Riwayat Transaksi Kasir POS</h2>
            <p class="text-sm text-slate-500 mt-0.5">Cetak ulang struk Thermal 58mm, kirim WA, atau proses Retur / Void dengan pengembalian stok otomatis.</p>
          </div>
          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">No. Struk & Waktu</th>
                    <th class="py-3 px-4">Rincian Item</th>
                    <th class="py-3 px-4">Metode</th>
                    <th class="py-3 px-4 text-right">Total</th>
                    <th class="py-3 px-4 text-right">Laba / Rugi</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    transactions.length === 0
                      ? '<tr><td colspan="6" class="py-10 text-center text-slate-400">Belum ada transaksi POS tercatat.</td></tr>'
                      : transactions
                          .map((tx) => {
                            const prof = Number(tx.profit || 0);
                            const isLoss = prof < 0;
                            const isVoid = !!tx.voided;
                            return `
                          <tr class="${isVoid ? 'bg-slate-100/70 opacity-75' : isLoss ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/70'}">
                            <td class="py-3.5 px-4 whitespace-nowrap">
                              <div class="font-mono font-bold text-slate-900 flex items-center gap-1.5">
                                <span class="${isVoid ? 'line-through text-slate-500' : ''}">${escapeHtml(tx.receipt_no)}</span>
                                ${isVoid ? '<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-sans font-bold uppercase">VOID/RETUR</span>' : ''}
                              </div>
                              <div class="text-xs text-slate-500">${formatDateID(tx.date)} · ${escapeHtml(tx.time || '')}</div>
                              ${isVoid && tx.void_reason ? `<div class="text-[11px] text-rose-600 mt-0.5">Alasan: ${escapeHtml(tx.void_reason)}</div>` : ''}
                            </td>
                            <td class="py-3.5 px-4 text-xs text-slate-700">
                              ${tx.items.map((it) => `${escapeHtml(it.name)} (${it.qty})`).join(', ')}
                            </td>
                            <td class="py-3.5 px-4 text-xs font-semibold text-slate-700">${escapeHtml(tx.method)}</td>
                            <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap ${isVoid ? 'line-through text-slate-400' : ''}">${formatRp(tx.total)}</td>
                            <td class="py-3.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${isVoid ? 'text-slate-400 line-through' : isLoss ? 'text-rose-600' : 'text-emerald-700'}">${formatSignedRp(prof)}${!isVoid && isLoss ? '<span class="ml-1 text-[10px] font-sans font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">Rugi</span>' : ''}</td>
                            <td class="py-3.5 px-4 text-right whitespace-nowrap">
                              <div class="inline-flex items-center gap-1.5">
                                <button type="button" data-reprint-tx="${tx.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Struk
                                </button>
                                <button type="button" data-wa-tx="${tx.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                                </button>
                                ${
                                  !isVoid && !readOnly
                                    ? `<button type="button" data-void-tx="${tx.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100" title="Retur / Batalkan transaksi">
                                        <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Retur
                                      </button>`
                                    : ''
                                }
                              </div>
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

      container.querySelectorAll('[data-reprint-tx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tx = transactions.find((x) => x.id === btn.getAttribute('data-reprint-tx'));
          if (!tx) return;
          UI.openPrintModal({
            title: 'Struk Belanja #' + tx.receipt_no,
            paper: '58mm',
            htmlContent: buildPosReceiptHtml(tenant, tx),
            waPhone: tenant.settings.admin_wa,
            waName: 'Pelanggan ' + tenant.name,
            waSummary: buildPosWaSummary(tenant, tx),
          });
        });
      });

      container.querySelectorAll('[data-void-tx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tx = transactions.find((x) => x.id === btn.getAttribute('data-void-tx'));
          if (!tx || !global.EnterpriseSuite) return;
          global.EnterpriseSuite.openVoidModal(tenant.id, {
            sourceType: 'toko',
            recordId: tx.id,
            refNo: tx.receipt_no,
            amount: tx.total,
            onDone: () => {
              if (onRefresh) onRefresh();
            },
          });
        });
      });

      container.querySelectorAll('[data-wa-tx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tx = transactions.find((x) => x.id === btn.getAttribute('data-wa-tx'));
          if (!tx) return;
          UI.openWaModal({
            phone: tenant.settings.admin_wa,
            recipientName: 'Pelanggan ' + tenant.name,
            title: 'Kirim Struk Digital ke WhatsApp',
            message: buildPosWaSummary(tenant, tx),
          });
        });
      });
    },
  };

  global.AppToko = AppToko;
})(window);
