/* ==========================================================================
   bukas.id — app-toko.js
   Modul Lengkap Bukas Toko Umum (app_type: 'toko')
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
        this.renderPosView(container, tenant, { onRefresh });
      } else if (tab === 'produk') {
        this.renderProdukView(container, tenant, { onRefresh });
      } else if (tab === 'riwayat') {
        this.renderRiwayatView(container, tenant);
      } else if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate: onRefresh });
      } else if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate: onRefresh });
      }
    },

    renderDashboard(container, tenant, { onRefresh }) {
      const { products, transactions } = tenant.data;
      const today = todayISO();

      const txToday = transactions.filter((tx) => tx.date === today);
      const omzetHariIni = txToday.reduce((s, tx) => s + Number(tx.total), 0);
      const labaHariIni = txToday.reduce((s, tx) => s + Number(tx.profit || 0), 0);
      const totalLabaAll = transactions.reduce((s, tx) => s + Number(tx.profit || 0), 0);
      const lowStockProducts = products.filter((p) => Number(p.stock) < 5);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Dashboard Penjualan & Laba Toko</h2>
              <p class="text-sm text-slate-500 mt-0.5">Ringkasan omzet harian, estimasi laba kotor otomatis (Harga Jual − Harga Modal), dan peringatan stok.</p>
            </div>
            <button type="button" id="toko-goto-pos" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 whitespace-nowrap shrink-0">
              <i data-lucide="shopping-cart" class="w-4 h-4"></i>
              Buka Kasir POS
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Omzet Hari Ini</div>
              <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${formatRp(omzetHariIni)}</div>
              <div class="text-xs text-slate-500 mt-1.5">${txToday.length} struk selesai hari ini</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Estimasi Laba Kotor (Hari Ini)</div>
              <div class="font-mono text-2xl font-bold text-emerald-600 tabular-nums mt-2">${formatRp(labaHariIni)}</div>
              <div class="text-xs text-slate-500 mt-1.5">Total akumulasi laba: <span class="font-mono font-semibold text-slate-700">${formatRp(totalLabaAll)}</span></div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Total Transaksi Tercatat</div>
              <div class="font-mono text-2xl font-bold text-cyan-700 tabular-nums mt-2">${transactions.length} Transaksi</div>
              <div class="text-xs text-slate-500 mt-1.5">${products.length} SKU produk aktif</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Peringatan Stok Menipis (&lt; 5 pcs)</div>
              <div class="font-mono text-2xl font-bold ${lowStockProducts.length > 0 ? 'text-amber-600' : 'text-emerald-600'} tabular-nums mt-2">${lowStockProducts.length} Produk</div>
              <div class="text-xs text-slate-500 mt-1.5">${lowStockProducts.length > 0 ? 'Segera lakukan restok kulakan' : 'Seluruh stok produk aman'}</div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div class="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
              <div class="mb-4">
                <h3 class="font-display font-bold text-sm text-slate-900">Grafik Omzet & Laba Kotor Harian</h3>
                <p class="text-xs text-slate-500">Perbandingan total penjualan kasir dengan margin laba kotor bersih</p>
              </div>
              <div class="h-64 w-full">
                <canvas id="toko-dash-chart"></canvas>
              </div>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
              <div class="flex items-center justify-between mb-3">
                <h3 class="font-display font-bold text-sm text-slate-900">Stok Menipis (&lt; 5 pcs)</h3>
                <span class="font-mono text-xs font-semibold text-amber-600">${lowStockProducts.length} item</span>
              </div>
              <div class="divide-y divide-slate-100 flex-1">
                ${
                  lowStockProducts.length === 0
                    ? `<div class="py-10 text-center text-xs text-emerald-700 font-medium">Semua stok produk berada di level aman (≥ 5 pcs).</div>`
                    : lowStockProducts
                        .map(
                          (p) => `
                        <div class="py-3 flex items-center justify-between gap-3">
                          <div class="min-w-0">
                            <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(p.name)}</div>
                            <div class="text-xs text-slate-500 font-mono">${escapeHtml(p.sku)} · Modal ${formatRp(p.cost)}</div>
                          </div>
                          <div class="text-right shrink-0">
                            <div class="font-mono text-xs font-bold ${p.stock <= 0 ? 'text-rose-600' : 'text-amber-600'}">Sisa ${p.stock} pcs</div>
                            <button type="button" data-quick-restock="${p.id}" class="text-xs font-semibold text-cyan-700 hover:underline mt-0.5">+10 Stok</button>
                          </div>
                        </div>`
                        )
                        .join('')
                }
              </div>
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      const byDate = {};
      transactions.forEach((tx) => {
        if (!byDate[tx.date]) byDate[tx.date] = { sales: 0, profit: 0 };
        byDate[tx.date].sales += Number(tx.total);
        byDate[tx.date].profit += Number(tx.profit || 0);
      });
      const labels = Object.keys(byDate).sort();
      ChartRegistry.register('toko-dash-chart', {
        type: 'bar',
        data: {
          labels: labels.length ? labels.map(formatDateID) : ['Belum ada penjualan'],
          datasets: [
            { label: 'Omzet Penjualan', data: labels.length ? labels.map((d) => byDate[d].sales) : [0], backgroundColor: '#0f172a', borderRadius: 6 },
            { label: 'Laba Kotor', data: labels.length ? labels.map((d) => byDate[d].profit) : [0], backgroundColor: '#10b981', borderRadius: 6 },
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

      document.getElementById('toko-goto-pos').addEventListener('click', () => {
        if (window.BukasApp) window.BukasApp.setActiveTab('pos');
      });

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

    renderPosView(container, tenant, { onRefresh }) {
      const { products } = tenant.data;
      if (POS_CART_STATE.tenantId !== tenant.id) {
        POS_CART_STATE.tenantId = tenant.id;
        POS_CART_STATE.items = [];
        POS_CART_STATE.discount = 0;
        POS_CART_STATE.method = 'Tunai';
        POS_CART_STATE.cashReceived = 0;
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
        return { ci, prod };
      });
      const subtotal = cartDetailed.reduce((s, x) => s + x.ci.qty * Number(x.prod.price), 0);
      const costTotal = cartDetailed.reduce((s, x) => s + x.ci.qty * Number(x.prod.cost), 0);
      const discount = Math.min(subtotal, Math.max(0, Number(POS_CART_STATE.discount) || 0));
      const grandTotal = Math.max(0, subtotal - discount);
      const cashReceived = Number(POS_CART_STATE.cashReceived) || 0;
      const change = Math.max(0, cashReceived - grandTotal);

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
                <p class="text-xs text-slate-500">${cartDetailed.reduce((s, x) => s + x.ci.qty, 0)} item dipilih</p>
              </div>
              ${
                cartDetailed.length > 0
                  ? `<button type="button" id="pos-clear-cart" class="text-xs font-semibold text-rose-600 hover:underline">Kosongkan</button>`
                  : ''
              }
            </div>

            <div class="p-5 space-y-4">
              <div class="max-h-64 overflow-y-auto divide-y divide-slate-100 pr-1">
                ${
                  cartDetailed.length === 0
                    ? `<div class="py-10 text-center text-xs text-slate-400">Klik produk di sebelah kiri untuk mulai transaksi kasir.</div>`
                    : cartDetailed
                        .map(
                          ({ ci, prod }) => `
                        <div class="py-2.5 flex items-center justify-between gap-2">
                          <div class="min-w-0 flex-1">
                            <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(prod.name)}</div>
                            <div class="text-xs font-mono text-slate-500">${formatRp(prod.price)} × ${ci.qty} = <strong class="text-slate-800">${formatRp(ci.qty * prod.price)}</strong></div>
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

              <div class="border-t border-slate-200 pt-3 space-y-2.5 text-sm">
                <div class="flex items-center justify-between gap-3">
                  <label for="pos-discount-input" class="text-xs font-semibold text-slate-600">Diskon (Rp)</label>
                  <input type="number" id="pos-discount-input" value="${POS_CART_STATE.discount}" min="0" step="500" class="w-36 px-3 py-1.5 rounded-lg border border-slate-200 text-right font-mono text-xs" />
                </div>
                <div class="flex justify-between text-xs text-slate-500">
                  <span>Subtotal</span>
                  <span class="font-mono tabular-nums">${formatRp(subtotal)}</span>
                </div>
                <div class="flex justify-between items-baseline pt-1">
                  <span class="font-display font-bold text-slate-900">TOTAL BAYAR</span>
                  <span class="font-mono text-2xl font-bold text-slate-900 tabular-nums">${formatRp(grandTotal)}</span>
                </div>
              </div>

              <div class="space-y-3 pt-2 border-t border-slate-200">
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" id="pos-method-tunai" class="py-2.5 rounded-lg text-xs font-bold border-2 transition-colors ${
                    POS_CART_STATE.method === 'Tunai' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'
                  }">Tunai (Cash)</button>
                  <button type="button" id="pos-method-qris" class="py-2.5 rounded-lg text-xs font-bold border-2 transition-colors ${
                    POS_CART_STATE.method === 'QRIS' ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-slate-200 bg-white text-slate-700'
                  }">QRIS Dinamis</button>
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
                          <span class="text-slate-600 font-semibold">Kembalian</span>
                          <span class="font-mono text-base font-bold ${cashReceived >= grandTotal && grandTotal > 0 ? 'text-emerald-700' : 'text-slate-400'} tabular-nums">${
                            cashReceived >= grandTotal ? formatRp(change) : 'Rp 0'
                          }</span>
                        </div>
                      </div>`
                    : `<div class="bg-cyan-50/70 border border-cyan-200 rounded-xl p-3.5 text-xs text-slate-700">
                        Klik tombol di bawah untuk menampilkan <strong>QRIS Dinamis (${formatRp(grandTotal)})</strong> lalu konfirmasi setelah pembayaran diterima.
                      </div>`
                }

                <button type="button" id="pos-checkout-btn" ${cartDetailed.length === 0 ? 'disabled' : ''} class="w-full py-3 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2">
                  <i data-lucide="${POS_CART_STATE.method === 'QRIS' ? 'qr-code' : 'check-circle-2'}" class="w-4 h-4"></i>
                  ${POS_CART_STATE.method === 'QRIS' ? 'Tampilkan QRIS Dinamis & Bayar' : 'Selesaikan Transaksi & Cetak Struk'}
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

      const discInput = document.getElementById('pos-discount-input');
      if (discInput) {
        discInput.addEventListener('change', () => {
          POS_CART_STATE.discount = Math.max(0, Number(discInput.value) || 0);
          AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
        });
      }

      document.getElementById('pos-method-tunai').addEventListener('click', () => {
        POS_CART_STATE.method = 'Tunai';
        AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
      });

      document.getElementById('pos-method-qris').addEventListener('click', () => {
        POS_CART_STATE.method = 'QRIS';
        AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
      });

      const cashInput = document.getElementById('pos-cash-input');
      if (cashInput) {
        cashInput.addEventListener('change', () => {
          POS_CART_STATE.cashReceived = Math.max(0, Number(cashInput.value) || 0);
          AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
        });
      }

      container.querySelectorAll('[data-quick-cash]').forEach((btn) => {
        btn.addEventListener('click', () => {
          POS_CART_STATE.cashReceived = Number(btn.getAttribute('data-quick-cash')) || 0;
          AppToko.renderPosView(container, API.getTenant(tenant.id), { onRefresh });
        });
      });

      const finalizeSale = (paidMethod) => {
        const receiptNo = 'TRX-' + String(1001 + tenant.data.transactions.length);
        const now = new Date();
        const timeStr = now.toTimeString().slice(0, 5);
        const finalCash = paidMethod === 'Tunai' ? Math.max(grandTotal, Number(POS_CART_STATE.cashReceived) || grandTotal) : grandTotal;
        const finalChange = paidMethod === 'Tunai' ? Math.max(0, finalCash - grandTotal) : 0;

        const txRecord = {
          id: 'tx-' + Date.now(),
          receipt_no: receiptNo,
          date: todayISO(),
          time: timeStr,
          method: paidMethod,
          discount,
          subtotal,
          total: grandTotal,
          cost_total: costTotal,
          profit: grandTotal - costTotal,
          cash_received: finalCash,
          change: finalChange,
          items: cartDetailed.map(({ ci, prod }) => ({
            product_id: prod.id,
            sku: prod.sku,
            name: prod.name,
            qty: ci.qty,
            price: Number(prod.price),
            cost: Number(prod.cost),
          })),
        };

        API.updateTenant(tenant.id, (t) => {
          txRecord.items.forEach((it) => {
            const p = t.data.products.find((x) => x.id === it.product_id);
            if (p) p.stock = Math.max(0, Number(p.stock) - Number(it.qty));
          });
          t.data.transactions.unshift(txRecord);
          t.cashflow.push({
            id: 'cf-' + Date.now(),
            date: todayISO(),
            type: 'in',
            category: 'Penjualan POS',
            description: `Struk #${receiptNo} (${paidMethod}) · ${txRecord.items.length} item`,
            amount: grandTotal,
            ref: receiptNo,
          });
        });

        POS_CART_STATE.items = [];
        POS_CART_STATE.discount = 0;
        POS_CART_STATE.cashReceived = 0;

        UI.toast(`Transaksi #${receiptNo} (${formatRp(grandTotal)}) berhasil! Stok dipotong & kas bertambah.`, 'success');
        if (onRefresh) onRefresh();

        const freshTenant = API.getTenant(tenant.id);
        UI.openPrintModal({
          title: 'Struk Belanja #' + receiptNo,
          paper: '58mm',
          htmlContent: buildPosReceiptHtml(freshTenant, txRecord),
          waPhone: freshTenant.settings.admin_wa,
          waName: 'Pelanggan ' + freshTenant.name,
          waSummary: buildPosWaSummary(freshTenant, txRecord),
        });
      };

      const checkoutBtn = document.getElementById('pos-checkout-btn');
      if (checkoutBtn) {
        checkoutBtn.addEventListener('click', () => {
          if (cartDetailed.length === 0) return;
          if (POS_CART_STATE.method === 'QRIS') {
            UI.openQrisModal({
              title: 'Pembayaran Kasir POS',
              subtitle: `${cartDetailed.reduce((s, x) => s + x.ci.qty, 0)} item belanja`,
              merchantName: tenant.name,
              staticQris: tenant.settings.qris_static,
              amount: grandTotal,
              waPhone: tenant.settings.admin_wa,
              waName: 'Kasir ' + tenant.name,
              onConfirmPaid: () => finalizeSale('QRIS'),
            });
          } else {
            const cashInputEl = document.getElementById('pos-cash-input');
            const enteredCash = cashInputEl ? Number(cashInputEl.value) || 0 : POS_CART_STATE.cashReceived;
            if (enteredCash > 0 && enteredCash < grandTotal) {
              UI.toast(`Uang diterima (${formatRp(enteredCash)}) kurang dari total belanja (${formatRp(grandTotal)}).`, 'error');
              return;
            }
            POS_CART_STATE.cashReceived = enteredCash || grandTotal;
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
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">${formatRp(p.price)}</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">+${formatRp(margin)}</td>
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
            cost: Number(fd.get('cost')) || 0,
            price: Number(fd.get('price')) || 0,
            stock: Number(fd.get('stock')) || 0,
          };
          API.updateTenant(tenant.id, (t) => {
            if (isEdit) {
              const idx = t.data.products.findIndex((x) => x.id === existing.id);
              if (idx !== -1) Object.assign(t.data.products[idx], payload);
            } else {
              t.data.products.push(Object.assign({ id: 'prd-' + Date.now() }, payload));
            }
          });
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

    renderRiwayatView(container, tenant) {
      const { transactions } = tenant.data;
      container.innerHTML = `
        <div class="space-y-6">
          <div>
            <h2 class="font-display text-xl font-bold text-slate-900">Riwayat Transaksi Kasir POS</h2>
            <p class="text-sm text-slate-500 mt-0.5">Cetak ulang struk Thermal 58mm atau kirim ringkasan belanja pelanggan ke WhatsApp.</p>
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
                    <th class="py-3 px-4 text-right">Est. Laba</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    transactions.length === 0
                      ? '<tr><td colspan="6" class="py-10 text-center text-slate-400">Belum ada transaksi POS tercatat.</td></tr>'
                      : transactions
                          .map(
                            (tx) => `
                          <tr class="hover:bg-slate-50/70">
                            <td class="py-3.5 px-4 whitespace-nowrap">
                              <div class="font-mono font-bold text-slate-900">${escapeHtml(tx.receipt_no)}</div>
                              <div class="text-xs text-slate-500">${formatDateID(tx.date)} · ${escapeHtml(tx.time || '')}</div>
                            </td>
                            <td class="py-3.5 px-4 text-xs text-slate-700">
                              ${tx.items.map((it) => `${escapeHtml(it.name)} (${it.qty})`).join(', ')}
                            </td>
                            <td class="py-3.5 px-4 text-xs font-semibold text-slate-700">${escapeHtml(tx.method)}</td>
                            <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">${formatRp(tx.total)}</td>
                            <td class="py-3.5 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">+${formatRp(tx.profit)}</td>
                            <td class="py-3.5 px-4 text-right whitespace-nowrap">
                              <div class="inline-flex items-center gap-1.5">
                                <button type="button" data-reprint-tx="${tx.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Struk 58mm
                                </button>
                                <button type="button" data-wa-tx="${tx.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                                </button>
                              </div>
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
