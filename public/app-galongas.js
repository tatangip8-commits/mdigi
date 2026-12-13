/**
 * ============================================================================
 * mdigi Depot Air Galon & Pangkalan Gas LPG — Lacak Wadah & Kupon (Modul #35)
 * - Kasir cepat & Papan Delivery Kurir (Harga Eceran Rumah Tangga vs Warung/Grosir)
 * - Pelacakan Galon & Tabung Gas Kosong yang dipinjam pelanggan + 1-klik kembali & WA
 * - Kartu Loyalitas Digital otomatis "10x Isi Ulang Gratis 1x"
 * - Kontrol Stok Isi vs Wadah Kosong di gudang + Piutang Warung + QRIS 0% & Struk 58mm
 * ============================================================================
 */
(function (global) {
  'use strict';

  const Utils = {
    escapeHtml: (s) => (typeof global.escapeHtml === 'function' ? global.escapeHtml(s) : String(s == null ? '' : s)),
    formatRp: (n) => (typeof global.formatRp === 'function' ? global.formatRp(n) : 'Rp ' + Number(n || 0).toLocaleString('id-ID')),
    formatDate: (d) => (typeof global.formatDateID === 'function' ? global.formatDateID(d) : String(d || '-')),
    todayISO: () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10)),
    nowTime: () => new Date().toTimeString().slice(0, 5),
    openWhatsApp: (phone, message, recipientName) => {
      if (global.UI && typeof global.UI.openWaModal === 'function') {
        global.UI.openWaModal({ phone: phone || '', recipientName: recipientName || 'Pelanggan', title: 'Kirim Pesan WhatsApp', message: message || '' });
      }
    },
  };

  let activeChart = null;

  function saveData(tenantId, d) {
    if (global.API && typeof global.API.updateTenant === 'function') {
      global.API.updateTenant(tenantId, (t) => { t.data = d; });
    }
  }

  function appendCashflow(tenantId, entry) {
    if (global.API && typeof global.API.addCashflow === 'function') {
      global.API.addCashflow(tenantId, {
        date: entry.date,
        type: entry.type,
        category: entry.category,
        amount: entry.amount,
        description: entry.description || '-',
        ref: entry.ref || '-',
      });
    }
  }

  function ensureData(tenant) {
    if (!tenant.data || typeof tenant.data !== 'object') tenant.data = {};
    const d = tenant.data;
    if (!d.gg_config) d.gg_config = { loyalty_target: 10, courier_default: 'Kurir 1', wa_footer: 'Kumpulkan 10x isi ulang galon dapatkan GRATIS 1x isi!' };
    if (!Array.isArray(d.gg_products)) d.gg_products = [];
    if (!Array.isArray(d.gg_customers)) d.gg_customers = [];
    if (!Array.isArray(d.gg_orders)) d.gg_orders = [];
    return d;
  }

  function openOrderReceipt(tenant, ord, cust, d) {
    const cfg = d.gg_config || {};
    const target = Number(cfg.loyalty_target || 10);
    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'DEPOT GALON & GAS')}</div>
          <div style="font-size:10px;">NOTA PESAN ANTAR &amp; KUPON</div>
        </div>
        <div>No: ${Utils.escapeHtml(ord.order_no)} • ${Utils.formatDate(ord.trans_date)} ${Utils.escapeHtml(ord.time || '')}</div>
        <div>Pelanggan: <strong>${Utils.escapeHtml(ord.customer_name)}</strong></div>
        <div>Alamat: ${Utils.escapeHtml(ord.address || '-')}</div>
        <div>Kurir: ${Utils.escapeHtml(ord.courier || '-')} (${Utils.escapeHtml(ord.delivery_status)})</div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          <div style="font-weight:700;">${Utils.escapeHtml(ord.product_name)}</div>
          <div style="display:flex;justify-content:space-between;"><span>${ord.qty} × ${Utils.formatRp(ord.unit_price)}</span><strong>${ord.is_free_redeem ? 'GRATIS KUPON' : Utils.formatRp(ord.total)}</strong></div>
          ${Number(ord.borrow_container || 0) > 0 ? `<div style="font-size:10px;color:#be123c;margin-top:3px;">*Pinjam Wadah (${Utils.escapeHtml(ord.container_type)}): ${ord.borrow_container} unit</div>` : ''}
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;"><span>TOTAL (${Utils.escapeHtml(ord.payment_method)})</span><span>${Utils.formatRp(ord.total)}</span></div>
        ${cust ? `<div style="font-size:10px;margin-top:4px;">Kupon Loyalitas Anda: <strong>${cust.loyalty_stamps}/${target}</strong></div>` : ''}
        <div style="text-align:center;font-size:10px;color:#475569;border-top:1px dashed #94a3b8;padding-top:6px;margin-top:6px;">${Utils.escapeHtml(cfg.wa_footer || '')}</div>
      </div>`;
    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Struk ${ord.order_no}`,
        paper: '58mm',
        html58,
        htmlA5: html58,
        tenant,
        waPhone: (cust && cust.phone_wa) || '',
        waName: ord.customer_name,
        waSummary: `Struk *${tenant.name}* (${ord.order_no}):\n${ord.qty}× ${ord.product_name} = *${ord.is_free_redeem ? 'GRATIS (Tukar Kupon)' : Utils.formatRp(ord.total)}*\nMetode: ${ord.payment_method}${cust ? `\nKupon Loyalitas Anda: ${cust.loyalty_stamps}/${target}` : ''}`,
      });
    }
  }

  function getNavItems(role) {
    if (role === 'kurir') {
      return [
        { id: 'dashboard', label: 'Dashboard Depot', icon: 'layout-dashboard' },
        { id: 'kasir', label: 'Kasir & Delivery', icon: 'truck' },
        { id: 'pinjaman', label: 'Galon/Tabung Pinjam', icon: 'package-check' },
        { id: 'pelanggan', label: 'Pelanggan & Kupon', icon: 'users' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard Depot', icon: 'layout-dashboard' },
      { id: 'kasir', label: 'Kasir & Delivery', icon: 'truck' },
      { id: 'pinjaman', label: 'Galon/Tabung Pinjam', icon: 'package-check' },
      { id: 'pelanggan', label: 'Pelanggan & Kupon', icon: 'users' },
      { id: 'stok', label: 'Stok Isi & Kosong', icon: 'boxes' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan Depot', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'owner';
    const rerender = typeof opts.onMutate === 'function' ? opts.onMutate : typeof opts.onRefresh === 'function' ? opts.onRefresh : () => {};
    const activeTab = opts.activeTab || 'dashboard';
    const d = ensureData(tenant);

    if (activeTab === 'aruskas') { UI.renderCashflowView(container, tenant, { readOnly: role === 'kurir', onMutate: rerender }); return; }
    if (activeTab === 'kasir') { renderKasir(container, tenant, d, rerender); return; }
    if (activeTab === 'pinjaman') { renderPinjaman(container, tenant, d, rerender); return; }
    if (activeTab === 'pelanggan') { renderPelanggan(container, tenant, d, rerender); return; }
    if (activeTab === 'stok') { renderStok(container, tenant, d, rerender); return; }
    if (activeTab === 'pengaturan') { renderPengaturan(container, tenant, d, rerender); return; }
    renderDashboard(container, tenant, d, rerender);
  }

  function renderDashboard(container, tenant, d, rerender) {
    const today = Utils.todayISO();
    const todayOmzet = d.gg_orders.filter((o) => o.trans_date === today).reduce((s, o) => s + Number(o.total || 0), 0);
    const totalBorrowedGalon = d.gg_customers.reduce((s, c) => s + Number(c.borrowed_galon || 0), 0);
    const totalBorrowedLpg = d.gg_customers.reduce((s, c) => s + Number(c.borrowed_lpg3 || 0) + Number(c.borrowed_lpg12 || 0), 0);
    const activeDelivery = d.gg_orders.filter((o) => o.delivery_status !== 'Selesai').length;
    const target = Number(d.gg_config.loyalty_target || 10);
    const readyFree = d.gg_customers.filter((c) => Number(c.loyalty_stamps || 0) >= target).length;

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Dashboard Depot Air Galon &amp; Pangkalan Gas</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(tenant.name)} • Promo Kupon: ${target}x Isi Gratis 1x</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="gg-go-kasir" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">+ Order Kasir / Delivery</button>
            <button type="button" id="gg-go-pinjam" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap">Lacak Wadah Dipinjam</button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Omzet Hari Ini</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-emerald-700 mt-2 tabular-nums">${Utils.formatRp(todayOmzet)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${d.gg_orders.filter((o) => o.trans_date === today).length} pesanan masuk</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Wadah Dipinjam Pelanggan</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-rose-600 mt-2 tabular-nums">${totalBorrowedGalon} Galon · ${totalBorrowedLpg} LPG</div>
            <div class="text-[11px] text-slate-500 mt-1">Aset wadah di luar depot</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Antrean Kurir Delivery</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-cyan-700 mt-2 tabular-nums">${activeDelivery} Order</div>
            <div class="text-[11px] text-slate-500 mt-1">Menunggu / sedang diantar</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Siap Tukar Kupon Gratis</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-amber-700 mt-2 tabular-nums">${readyFree} Pelanggan</div>
            <div class="text-[11px] text-slate-500 mt-1">Mencapai ${target}x isi ulang</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Stok Berisi Siap Jual vs Wadah Kosong di Gudang</h2>
          <div class="h-60"><canvas id="gg-stock-chart"></canvas></div>
        </div>
      </div>`;

    container.querySelector('#gg-go-kasir')?.addEventListener('click', () => renderKasir(container, tenant, d, rerender));
    container.querySelector('#gg-go-pinjam')?.addEventListener('click', () => renderPinjaman(container, tenant, d, rerender));

    if (global.Chart) {
      if (activeChart) { try { activeChart.destroy(); } catch (_) {} activeChart = null; }
      const canvas = container.querySelector('#gg-stock-chart');
      if (canvas) {
        activeChart = new global.Chart(canvas.getContext('2d'), {
          type: 'bar',
          data: {
            labels: d.gg_products.map((p) => p.name.slice(0, 22)),
            datasets: [
              { label: 'Stok Isi Siap Jual', data: d.gg_products.map((p) => p.stock_full), backgroundColor: '#0891b2', borderRadius: 6 },
              { label: 'Wadah Kosong di Gudang', data: d.gg_products.map((p) => p.stock_empty), backgroundColor: '#94a3b8', borderRadius: 6 },
            ],
          },
          options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
        });
      }
    }
  }

  function renderKasir(container, tenant, d, rerender) {
    const target = Number(d.gg_config.loyalty_target || 10);
    container.innerHTML = `
      <div class="space-y-5">
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form id="gg-order-form" class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3.5 text-xs">
            <div>
              <h1 class="font-display text-xl font-extrabold text-slate-900">Kasir Depot Galon &amp; Order Delivery Kurir</h1>
              <p class="text-xs text-slate-500 mt-0.5">Harga otomatis menyesuaikan tipe pelanggan (Eceran vs Warung/Grosir), lacak pinjam wadah &amp; kupon ${target}x gratis 1x.</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Pelanggan</label>
                <select id="gg-cust-sel" name="customer_id" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold">
                  ${d.gg_customers.map((c) => `<option value="${Utils.escapeHtml(c.id)}">${Utils.escapeHtml(c.name)} (${Utils.escapeHtml(c.customer_type)} · Kupon ${c.loyalty_stamps}/${target})</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Produk Air / Gas LPG</label>
                <select id="gg-prod-sel" name="product_id" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold">
                  ${d.gg_products.map((p) => `<option value="${Utils.escapeHtml(p.id)}">${Utils.escapeHtml(p.name)} (Stok: ${p.stock_full})</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Jumlah</label><input id="gg-qty" name="qty" type="number" min="1" value="2" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">Pinjam Wadah (Unit)</label><input id="gg-borrow" name="borrow_container" type="number" min="0" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">Pembayaran</label><select name="payment_method" class="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-semibold"><option>Tunai</option><option>QRIS Dinamis 0%</option><option>Kasbon Warung</option></select></div>
              <div><label class="block font-bold text-slate-700 mb-1">Kurir Pengantar</label><input name="courier" value="${Utils.escapeHtml(d.gg_config.courier_default || 'Kurir 1')}" class="w-full px-3 py-2 rounded-xl border border-slate-300" /></div>
            </div>
            <label id="gg-free-wrap" class="hidden items-center gap-2 p-3 rounded-xl bg-amber-50 border border-amber-300 font-bold text-amber-900 cursor-pointer">
              <input id="gg-free-chk" name="redeem_free" type="checkbox" class="rounded" />
              <span>Tukar Kupon Loyalitas (${target}x isi → GRATIS 1x isi sekarang!)</span>
            </label>
            <div id="gg-price-preview" class="p-3.5 rounded-xl bg-cyan-50 border border-cyan-200 flex items-center justify-between"></div>
            <button type="submit" class="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-sm shadow-sm">Simpan Pesanan &amp; Cetak Struk 58mm</button>
          </form>

          <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
            <h2 class="font-display font-bold text-base text-slate-900">Antrean Delivery Kurir</h2>
            <div class="space-y-2.5 text-xs">
              ${d.gg_orders.slice(0, 6).map((o) => `
                <div class="p-3 rounded-xl border border-slate-200 space-y-1.5">
                  <div class="flex items-center justify-between">
                    <span class="font-mono font-bold text-cyan-700">${Utils.escapeHtml(o.order_no)}</span>
                    <span class="font-bold ${o.delivery_status === 'Selesai' ? 'text-emerald-700' : 'text-amber-700'}">${Utils.escapeHtml(o.delivery_status)}</span>
                  </div>
                  <div class="font-bold text-slate-900">${Utils.escapeHtml(o.customer_name)} — ${o.qty}× ${Utils.escapeHtml(o.product_name)}</div>
                  <div class="text-[11px] text-slate-500">${Utils.escapeHtml(o.address)} • Kurir: ${Utils.escapeHtml(o.courier)}</div>
                  <div class="flex items-center justify-between pt-1">
                    <span class="font-mono font-bold">${Utils.formatRp(o.total)}</span>
                    <div class="inline-flex gap-1">
                      ${o.delivery_status !== 'Selesai' ? `<button type="button" data-ord-done="${Utils.escapeHtml(o.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold">Selesai</button>` : ''}
                      <button type="button" data-ord-print="${Utils.escapeHtml(o.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 font-bold text-slate-700">Struk</button>
                    </div>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </div>`;

    const custSel = container.querySelector('#gg-cust-sel');
    const prodSel = container.querySelector('#gg-prod-sel');
    const qtyEl = container.querySelector('#gg-qty');
    const freeWrap = container.querySelector('#gg-free-wrap');
    const freeChk = container.querySelector('#gg-free-chk');
    const prevEl = container.querySelector('#gg-price-preview');

    const updatePreview = () => {
      const cust = d.gg_customers.find((c) => c.id === custSel.value);
      const prod = d.gg_products.find((p) => p.id === prodSel.value);
      if (!cust || !prod) return;
      const isWarung = cust.customer_type !== 'Rumah Tangga';
      const unitPrice = isWarung ? Number(prod.price_warung) : Number(prod.price_retail);
      const canRedeem = prod.counts_loyalty && Number(cust.loyalty_stamps || 0) >= target;
      freeWrap.classList.toggle('hidden', !canRedeem);
      freeWrap.classList.toggle('flex', canRedeem);
      if (!canRedeem) freeChk.checked = false;
      const qty = Math.max(1, Number(qtyEl.value || 1));
      const chargeableQty = freeChk.checked ? Math.max(0, qty - 1) : qty;
      const total = chargeableQty * unitPrice;
      prevEl.innerHTML = `
        <div><div class="font-bold text-cyan-900">Tarif ${isWarung ? 'Warung / Grosir' : 'Eceran Rumah Tangga'}: ${Utils.formatRp(unitPrice)}</div><div class="text-[11px] text-cyan-700">${freeChk.checked ? 'Potongan 1x isi GRATIS kupon loyalitas aktif!' : `Kupon pelanggan: ${cust.loyalty_stamps}/${target}`}</div></div>
        <div class="font-mono text-lg font-extrabold text-cyan-900">${Utils.formatRp(total)}</div>`;
    };
    custSel.addEventListener('change', updatePreview);
    prodSel.addEventListener('change', updatePreview);
    qtyEl.addEventListener('input', updatePreview);
    freeChk.addEventListener('change', updatePreview);
    updatePreview();

    container.querySelector('#gg-order-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const cust = d.gg_customers.find((c) => c.id === fd.get('customer_id'));
      const prod = d.gg_products.find((p) => p.id === fd.get('product_id'));
      if (!cust || !prod) return;
      const qty = Math.max(1, Number(fd.get('qty') || 1));
      const borrow = Math.max(0, Math.min(qty, Number(fd.get('borrow_container') || 0)));
      const method = String(fd.get('payment_method') || 'Tunai');
      const isWarung = cust.customer_type !== 'Rumah Tangga';
      const unitPrice = isWarung ? Number(prod.price_warung) : Number(prod.price_retail);
      const isFree = Boolean(freeChk.checked && prod.counts_loyalty && cust.loyalty_stamps >= target);
      const total = (isFree ? Math.max(0, qty - 1) : qty) * unitPrice;

      const finalizeOrder = () => {
        prod.stock_full = Math.max(0, Number(prod.stock_full || 0) - qty);
        if (prod.container_type !== 'Non-Wadah') {
          const returnedEmpty = qty - borrow;
          prod.stock_empty = Number(prod.stock_empty || 0) + returnedEmpty;
          if (borrow > 0) {
            if (prod.container_type === 'Galon') cust.borrowed_galon = Number(cust.borrowed_galon || 0) + borrow;
            else if (prod.container_type === 'Tabung LPG 3kg') cust.borrowed_lpg3 = Number(cust.borrowed_lpg3 || 0) + borrow;
            else if (prod.container_type === 'Tabung LPG 12kg') cust.borrowed_lpg12 = Number(cust.borrowed_lpg12 || 0) + borrow;
          }
        }
        if (isFree) cust.loyalty_stamps = Math.max(0, Number(cust.loyalty_stamps || 0) - target);
        else if (prod.counts_loyalty) cust.loyalty_stamps = Number(cust.loyalty_stamps || 0) + qty;
        if (method === 'Kasbon Warung') cust.debt = Number(cust.debt || 0) + total;

        const orderNo = 'GG-' + new Date().getFullYear() + '-' + String(d.gg_orders.length + 1).padStart(3, '0');
        const ord = {
          id: 'ggo-' + Date.now(),
          order_no: orderNo,
          trans_date: Utils.todayISO(),
          time: Utils.nowTime(),
          customer_id: cust.id,
          customer_name: cust.name,
          address: cust.address,
          product_id: prod.id,
          product_name: prod.name,
          qty,
          unit_price: unitPrice,
          total,
          is_free_redeem: isFree,
          borrow_container: borrow,
          container_type: prod.container_type,
          payment_method: method,
          delivery_status: 'Diantar Kurir',
          courier: String(fd.get('courier') || 'Kurir 1').trim(),
        };
        d.gg_orders.unshift(ord);
        saveData(tenant.id, d);
        if (method !== 'Kasbon Warung' && total > 0) {
          appendCashflow(tenant.id, { date: ord.trans_date, type: 'in', category: 'Penjualan Galon & Gas', amount: total, description: `${qty}× ${prod.name} — ${cust.name} (${method})`, ref: orderNo });
        }
        UI.toast(`Order ${orderNo} tercatat!`, 'success');
        rerender();
        openOrderReceipt(tenant, ord, cust, d);
      };

      if (method === 'QRIS Dinamis 0%' && total > 0 && global.UI && typeof global.UI.openQrisModal === 'function') {
        global.UI.openQrisModal({ tenant, merchantName: tenant.name, staticQris: (tenant.settings && tenant.settings.qris_static) || '', amount: total, title: `Bayar ${prod.name}`, subtitle: cust.name, onConfirmPaid: finalizeOrder });
      } else {
        finalizeOrder();
      }
    });

    container.querySelectorAll('[data-ord-done]').forEach((b) => b.addEventListener('click', () => {
      const o = d.gg_orders.find((x) => x.id === b.dataset.ordDone);
      if (o) { o.delivery_status = 'Selesai'; saveData(tenant.id, d); UI.toast(`Pengantaran ${o.order_no} selesai.`, 'success'); rerender(); }
    }));
    container.querySelectorAll('[data-ord-print]').forEach((b) => b.addEventListener('click', () => {
      const o = d.gg_orders.find((x) => x.id === b.dataset.ordPrint);
      if (o) openOrderReceipt(tenant, o, d.gg_customers.find((c) => c.id === o.customer_id), d);
    }));
  }

  function renderPinjaman(container, tenant, d, rerender) {
    const borrowers = d.gg_customers.filter((c) => Number(c.borrowed_galon || 0) + Number(c.borrowed_lpg3 || 0) + Number(c.borrowed_lpg12 || 0) > 0);
    container.innerHTML = `
      <div class="space-y-5">
        <div>
          <h1 class="font-display text-xl font-extrabold text-slate-900">Pelacakan Galon &amp; Tabung Gas Kosong Dipinjam Pelanggan</h1>
          <p class="text-xs text-slate-500 mt-0.5">Jaga aset wadah depot agar tidak hilang — klik 1 tombol saat kurir menarik kembali galon/tabung kosong.</p>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${borrowers.map((c) => `
            <div class="bg-white rounded-2xl border border-rose-200 p-4 text-xs space-y-3">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="font-display font-bold text-base text-slate-900">${Utils.escapeHtml(c.name)}</div>
                  <div class="text-slate-500">${Utils.escapeHtml(c.customer_type)} • ${Utils.escapeHtml(c.address)}</div>
                </div>
                <button type="button" data-pinjam-wa="${Utils.escapeHtml(c.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-bold whitespace-nowrap">Ingatkan WA</button>
              </div>
              <div class="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                ${Number(c.borrowed_galon || 0) > 0 ? `<button type="button" data-ret-galon="${Utils.escapeHtml(c.id)}" class="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold">Galon: ${c.borrowed_galon} (Kembali -1)</button>` : ''}
                ${Number(c.borrowed_lpg3 || 0) > 0 ? `<button type="button" data-ret-lpg3="${Utils.escapeHtml(c.id)}" class="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">LPG 3kg: ${c.borrowed_lpg3} (Kembali -1)</button>` : ''}
                ${Number(c.borrowed_lpg12 || 0) > 0 ? `<button type="button" data-ret-lpg12="${Utils.escapeHtml(c.id)}" class="px-3 py-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white font-bold">LPG 12kg: ${c.borrowed_lpg12} (Kembali -1)</button>` : ''}
              </div>
            </div>`).join('') || '<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Semua galon &amp; tabung gas kosong sudah kembali di gudang!</div>'}
        </div>
      </div>`;

    const returnUnit = (custId, field, containerType) => {
      const c = d.gg_customers.find((x) => x.id === custId);
      if (!c || Number(c[field] || 0) <= 0) return;
      c[field] -= 1;
      const p = d.gg_products.find((x) => x.container_type === containerType);
      if (p) p.stock_empty = Number(p.stock_empty || 0) + 1;
      saveData(tenant.id, d);
      UI.toast(`1 unit ${containerType} dikembalikan oleh ${c.name} ke stok gudang.`, 'success');
      rerender();
    };
    container.querySelectorAll('[data-ret-galon]').forEach((b) => b.addEventListener('click', () => returnUnit(b.dataset.retGalon, 'borrowed_galon', 'Galon')));
    container.querySelectorAll('[data-ret-lpg3]').forEach((b) => b.addEventListener('click', () => returnUnit(b.dataset.retLpg3, 'borrowed_lpg3', 'Tabung LPG 3kg')));
    container.querySelectorAll('[data-ret-lpg12]').forEach((b) => b.addEventListener('click', () => returnUnit(b.dataset.retLpg12, 'borrowed_lpg12', 'Tabung LPG 12kg')));
    container.querySelectorAll('[data-pinjam-wa]').forEach((b) => b.addEventListener('click', () => {
      const c = d.gg_customers.find((x) => x.id === b.dataset.pinjamWa);
      if (!c) return;
      Utils.openWhatsApp(c.phone_wa, `Halo Bapak/Ibu *${c.name}*, kami dari *${tenant.name}* mengkonfirmasi catatan pinjaman wadah kosong saat ini: ${c.borrowed_galon ? `${c.borrowed_galon} Galon` : ''} ${c.borrowed_lpg3 ? `${c.borrowed_lpg3} Tabung LPG 3kg` : ''} ${c.borrowed_lpg12 ? `${c.borrowed_lpg12} Tabung LPG 12kg` : ''}. Jika sudah kosong bisa kami jemput bersamaan pengiriman berikutnya. Terima kasih!`, c.name);
    }));
  }

  function renderPelanggan(container, tenant, d, rerender) {
    const target = Number(d.gg_config.loyalty_target || 10);
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div><h1 class="font-display text-xl font-extrabold text-slate-900">Pelanggan, Kupon Loyalitas &amp; Piutang Warung</h1><p class="text-xs text-slate-500 mt-0.5">Pantau progres kupon ${target}x isi gratis 1x dan tagih kasbon warung langganan.</p></div>
          <button type="button" id="gg-add-cust" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-cyan-600 text-white text-xs font-bold whitespace-nowrap">+ Tambah Pelanggan</button>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead><tr class="border-b border-slate-200 text-slate-500"><th class="py-2 pr-3">Nama &amp; Tipe</th><th class="py-2 px-2">Alamat</th><th class="py-2 px-2 text-center">Kupon Isi Ulang</th><th class="py-2 px-2 text-right">Piutang Warung</th><th class="py-2 pl-2 text-right">Aksi</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${d.gg_customers.map((c) => `
                <tr>
                  <td class="py-2.5 pr-3"><div class="font-bold text-slate-900">${Utils.escapeHtml(c.name)}</div><div class="text-[11px] text-cyan-700 font-semibold">${Utils.escapeHtml(c.customer_type)} • ${Utils.escapeHtml(c.phone_wa || '-')}</div></td>
                  <td class="py-2.5 px-2 text-slate-600">${Utils.escapeHtml(c.address || '-')}</td>
                  <td class="py-2.5 px-2 text-center font-mono font-extrabold ${c.loyalty_stamps >= target ? 'text-amber-600' : 'text-slate-800'}">${c.loyalty_stamps} / ${target} ${c.loyalty_stamps >= target ? '(SIAP GRATIS!)' : ''}</td>
                  <td class="py-2.5 px-2 text-right font-mono font-bold ${Number(c.debt) > 0 ? 'text-rose-600' : 'text-slate-400'}">${Utils.formatRp(c.debt || 0)}</td>
                  <td class="py-2.5 pl-2 text-right">${Number(c.debt || 0) > 0 ? `<button type="button" data-pay-debt="${Utils.escapeHtml(c.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold whitespace-nowrap">Lunasi Piutang</button>` : '<span class="text-emerald-700 font-bold">Lancar</span>'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#gg-add-cust')?.addEventListener('click', () => {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between"><h3 class="font-display font-bold text-base text-slate-900">Tambah Pelanggan Depot / Warung</h3><button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button></div>
          <form id="gg-nc-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Nama Pelanggan / Warung</label><input name="name" required class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Tipe Harga</label><select name="customer_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"><option>Rumah Tangga</option><option>Warung / Grosir</option><option>Kantor / Usaha</option></select></div>
              <div><label class="block font-bold text-slate-700 mb-1">No. WhatsApp</label><input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Alamat Antar</label><input name="address" required class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-cyan-600 text-white font-bold">Simpan</button></div>
          </form>
        </div>`);
      document.getElementById('gg-nc-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        d.gg_customers.push({ id: 'ggc-' + Date.now(), name: String(fd.get('name')).trim(), customer_type: String(fd.get('customer_type')), address: String(fd.get('address')).trim(), phone_wa: String(fd.get('phone_wa') || '').trim(), loyalty_stamps: 0, borrowed_galon: 0, borrowed_lpg3: 0, borrowed_lpg12: 0, debt: 0 });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Pelanggan baru ditambahkan.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });

    container.querySelectorAll('[data-pay-debt]').forEach((b) => b.addEventListener('click', () => {
      const c = d.gg_customers.find((x) => x.id === b.dataset.payDebt);
      if (!c || !c.debt) return;
      const amt = Number(c.debt);
      c.debt = 0;
      saveData(tenant.id, d);
      appendCashflow(tenant.id, { date: Utils.todayISO(), type: 'in', category: 'Pelunasan Piutang Warung', amount: amt, description: `Pelunasan kasbon — ${c.name}`, ref: 'PIU-' + Date.now().toString().slice(-4) });
      UI.toast(`Piutang ${c.name} (${Utils.formatRp(amt)}) lunas & masuk BKU.`, 'success');
      rerender();
    }));
  }

  function renderStok(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <h1 class="font-display text-xl font-extrabold text-slate-900">Stok Isi Siap Jual vs Wadah Kosong &amp; Dual Harga</h1>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${d.gg_products.map((p) => `
            <div class="bg-white rounded-2xl border border-slate-200/80 p-4 text-xs space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div><div class="font-display font-bold text-sm text-slate-900">${Utils.escapeHtml(p.name)}</div><div class="text-slate-500">Wadah: ${Utils.escapeHtml(p.container_type)}</div></div>
                <button type="button" data-restock="${Utils.escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white font-bold whitespace-nowrap">+10 Isi Ulang</button>
              </div>
              <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                <div>Eceran: <strong class="font-mono">${Utils.formatRp(p.price_retail)}</strong></div>
                <div>Warung: <strong class="font-mono text-emerald-700">${Utils.formatRp(p.price_warung)}</strong></div>
                <div>Stok Isi: <strong class="font-mono text-cyan-700 text-sm">${p.stock_full} unit</strong></div>
                <div>Wadah Kosong: <strong class="font-mono text-slate-700 text-sm">${p.stock_empty} unit</strong></div>
              </div>
            </div>`).join('')}
        </div>
      </div>`;
    container.querySelectorAll('[data-restock]').forEach((b) => b.addEventListener('click', () => {
      const p = d.gg_products.find((x) => x.id === b.dataset.restock);
      if (!p) return;
      p.stock_full = Number(p.stock_full || 0) + 10;
      p.stock_empty = Math.max(0, Number(p.stock_empty || 0) - 10);
      saveData(tenant.id, d);
      UI.toast(`Stok isi ${p.name} bertambah +10 unit.`, 'success');
      rerender();
    }));
  }

  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.gg_config;
    container.innerHTML = `
      <div class="space-y-5">
        <h1 class="font-display text-xl font-extrabold text-slate-900">Pengaturan Depot Air &amp; Pangkalan Gas</h1>
        <form id="gg-cfg-form" class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs max-w-2xl">
          <div class="grid grid-cols-2 gap-3">
            <div><label class="block font-bold text-slate-700 mb-1">Target Kupon Gratis (Kali Isi)</label><input name="loyalty_target" type="number" min="3" max="50" value="${Number(cfg.loyalty_target || 10)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">Nama Kurir Default</label><input name="courier_default" value="${Utils.escapeHtml(cfg.courier_default || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          </div>
          <div><label class="block font-bold text-slate-700 mb-1">Catatan Kaki Struk &amp; Promo</label><textarea name="wa_footer" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-200">${Utils.escapeHtml(cfg.wa_footer || '')}</textarea></div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-bold">Simpan Pengaturan</button>
        </form>
        <div id="gg-shared-settings"></div>
      </div>`;
    container.querySelector('#gg-cfg-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      cfg.loyalty_target = Number(fd.get('loyalty_target') || 10);
      cfg.courier_default = String(fd.get('courier_default') || '').trim();
      cfg.wa_footer = String(fd.get('wa_footer') || '').trim();
      saveData(tenant.id, d);
      UI.toast('Pengaturan depot disimpan.', 'success');
      rerender();
    });
    const sharedHost = container.querySelector('#gg-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  global.AppGalongas = { getNavItems, render };
})(window);
