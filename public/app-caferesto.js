/**
 * mdigi Cafe & Resto — Kasir F&B POS, Denah Meja, QR Self-Order, Layar Dapur (KDS) & Stok Bahan Baku
 * Modul lengkap untuk Cafe, Coffee Shop, Restoran, Rumah Makan, Kedai & Cloud Kitchen.
 * Fitur utama:
 * - Kasir F&B POS: Dine-In (Denah Meja), Takeaway, Delivery + Varian/Topping/Level Pedas + Catatan Dapur
 * - Split Bill (bagi rata / bayar sebagian), Pajak PB1 & Service Charge opsional, QRIS Dinamis 0% & Struk 58mm
 * - Denah Meja Interaktif & Open Bill (Indoor/Outdoor/VIP, pindah meja, tambah item, bayar langsung)
 * - Layar Dapur & Barista (Kitchen Display System / KDS) dengan filter stasiun Dapur/Bar & status 1-klik
 * - QR Self-Order Meja: cetak kartu QR per meja + simulasi pemesanan mandiri pelanggan langsung masuk KDS
 * - Manajemen Menu, Resep (BOM) & Stok Bahan Baku otomatis terpotong setiap pesanan masuk
 * - Buku Kas Umum (BKU) terintegrasi otomatis & Pengaturan PB1/Service/WiFi Struk
 */
(function (global) {
  'use strict';

  const DEFAULT_CATEGORIES = ['Kopi & Espresso', 'Non-Kopi', 'Makanan Utama', 'Snack & Pastry'];

  const DEFAULT_MODIFIERS = [
    { id: 'mod-ice', label: 'Ice / Dingin', price: 0 },
    { id: 'mod-hot', label: 'Hot / Panas', price: 0 },
    { id: 'mod-less-sugar', label: 'Less Sugar', price: 0 },
    { id: 'mod-extra-shot', label: 'Extra Espresso Shot', price: 6000 },
    { id: 'mod-oat', label: 'Ganti Oat Milk', price: 8000 },
    { id: 'mod-cheese', label: 'Extra Keju / Mozzarella', price: 7000 },
    { id: 'mod-egg', label: 'Tambah Telur Mata Sapi', price: 5000 },
    { id: 'mod-spicy', label: 'Level Pedas Extra', price: 0 },
  ];

  // Ephemeral UI state per tenant (POS cart, active filters, selected table)
  const VIEW_STATE = {
    orderType: 'Dine-In',
    tableId: '',
    customerName: '',
    customerWa: '',
    category: 'Semua',
    search: '',
    discount: 0,
    splitWays: 1,
    cart: [],
    kdsStation: 'Semua',
    kdsShowDone: false,
    menuSubTab: 'menu',
    qrTableId: '',
    qrCart: [],
    qrCustomerName: '',
    qrCustomerNote: '',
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
    const num = Number(n) || 0;
    return 'Rp ' + Math.round(num).toLocaleString('id-ID');
  }

  function safeNum(v, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb || 0;
  }

  function todayStr() {
    if (typeof global.todayISO === 'function') return global.todayISO();
    return new Date().toISOString().slice(0, 10);
  }

  function nowTimeStr() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function genId(prefix) {
    return (prefix || 'cr') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function ensureData(tenant) {
    if (!tenant.data) tenant.data = {};
    const d = tenant.data;
    if (!d.cafe_config) {
      d.cafe_config = {
        pb1_enabled: true,
        pb1_pct: 10,
        service_enabled: true,
        service_pct: 5,
        wifi_name: 'KopiSenja_FreeWiFi',
        wifi_pass: 'kopisenja2026',
        kitchen_auto_print: true,
        qr_self_order_enabled: true,
      };
    }
    if (!Array.isArray(d.cafe_tables) || !d.cafe_tables.length) {
      d.cafe_tables = [
        { id: 'tbl-1', code: 'M-01', name: 'Meja 01', zone: 'Indoor', capacity: 2, status: 'Kosong', active_order_id: '' },
        { id: 'tbl-2', code: 'M-02', name: 'Meja 02', zone: 'Indoor', capacity: 4, status: 'Kosong', active_order_id: '' },
        { id: 'tbl-3', code: 'M-03', name: 'Meja 03', zone: 'Indoor', capacity: 4, status: 'Kosong', active_order_id: '' },
        { id: 'tbl-4', code: 'M-04', name: 'Meja 04', zone: 'Indoor', capacity: 6, status: 'Kosong', active_order_id: '' },
        { id: 'tbl-5', code: 'O-01', name: 'Teras 01', zone: 'Outdoor', capacity: 4, status: 'Kosong', active_order_id: '' },
        { id: 'tbl-6', code: 'O-02', name: 'Teras 02', zone: 'Outdoor', capacity: 4, status: 'Kosong', active_order_id: '' },
        { id: 'tbl-7', code: 'V-01', name: 'Ruang VIP 1', zone: 'VIP', capacity: 8, status: 'Kosong', active_order_id: '' },
      ];
    }
    if (!Array.isArray(d.cafe_ingredients)) {
      d.cafe_ingredients = [];
    }
    if (!Array.isArray(d.cafe_menus)) {
      d.cafe_menus = [];
    }
    if (!Array.isArray(d.cafe_orders)) {
      d.cafe_orders = [];
    }
    return d;
  }

  function saveTenant(tenant) {
    if (global.API && typeof global.API.updateTenant === 'function') {
      global.API.updateTenant(tenant.id, { data: tenant.data, cashflow: tenant.cashflow });
    }
  }

  function getNavItems(role, tenant) {
    const all = [
      { id: 'dashboard', label: 'Ringkasan F&B', icon: 'layout-dashboard' },
      { id: 'pos', label: 'Kasir POS', icon: 'shopping-bag' },
      { id: 'meja', label: 'Denah Meja', icon: 'grid-2x2' },
      { id: 'kds', label: 'Layar Dapur (KDS)', icon: 'flame' },
      { id: 'qrorder', label: 'QR Self-Order', icon: 'qr-code' },
      { id: 'menu', label: 'Menu & Bahan Baku', icon: 'utensils' },
      { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'wallet' },
      { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
    ];
    if (global.API && typeof global.API.hasPermission === 'function') {
      return all.filter((item) => global.API.hasPermission('caferesto', role, item.id, tenant));
    }
    if (role === 'dapur') return all.filter((i) => ['dashboard', 'kds', 'menu'].includes(i.id));
    if (role === 'kasir') return all.filter((i) => ['dashboard', 'pos', 'meja', 'kds', 'qrorder'].includes(i.id));
    return all;
  }

  function getDefaultTab(role, tenant) {
    const nav = getNavItems(role, tenant);
    if (role === 'dapur' && nav.some((n) => n.id === 'kds')) return 'kds';
    if (role === 'kasir' && nav.some((n) => n.id === 'pos')) return 'pos';
    return nav[0] ? nav[0].id : 'dashboard';
  }

  function generateOrderNo(d) {
    const today = todayStr().replace(/-/g, '').slice(2);
    const countToday = (d.cafe_orders || []).filter((o) => o.order_date === todayStr()).length + 1;
    return `FB-${today}-${String(countToday).padStart(3, '0')}`;
  }

  function computeCartTotals(items, cfg, discount) {
    const subtotal = (items || []).reduce((acc, it) => acc + safeNum(it.unit_price) * safeNum(it.qty, 1), 0);
    const costTotal = (items || []).reduce((acc, it) => acc + safeNum(it.cost) * safeNum(it.qty, 1), 0);
    const disc = Math.min(subtotal, Math.max(0, safeNum(discount, 0)));
    const afterDisc = Math.max(0, subtotal - disc);
    const serviceFee = cfg && cfg.service_enabled ? Math.round((afterDisc * safeNum(cfg.service_pct, 5)) / 100) : 0;
    const taxAmount = cfg && cfg.pb1_enabled ? Math.round(((afterDisc + serviceFee) * safeNum(cfg.pb1_pct, 10)) / 100) : 0;
    const total = afterDisc + serviceFee + taxAmount;
    const profit = afterDisc - costTotal;
    return { subtotal, discount: disc, serviceFee, taxAmount, total, costTotal, profit };
  }

  function deductIngredients(d, cartItems) {
    if (!Array.isArray(d.cafe_ingredients) || !d.cafe_ingredients.length) return;
    (cartItems || []).forEach((item) => {
      const menu = (d.cafe_menus || []).find((m) => m.id === item.menu_id);
      if (!menu || !Array.isArray(menu.recipe)) return;
      const qty = safeNum(item.qty, 1);
      menu.recipe.forEach((rec) => {
        const ing = d.cafe_ingredients.find((x) => x.id === rec.ingredient_id);
        if (ing) {
          ing.stock = Math.max(0, Number((safeNum(ing.stock) - safeNum(rec.qty) * qty).toFixed(2)));
        }
      });
    });
  }

  function recordCashflowPaid(tenant, order) {
    if (order.cashflow_logged) return;
    if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
    tenant.cashflow.unshift({
      id: genId('cf-fb'),
      date: order.order_date || todayStr(),
      type: 'in',
      category: 'Penjualan Cafe & Resto',
      description: `${order.order_no} (${order.order_type}${order.table_name ? ' · ' + order.table_name : ''}) — ${order.customer_name || 'Tamu'}`,
      amount: safeNum(order.total),
      method: order.payment_method || 'Tunai',
    });
    order.cashflow_logged = true;
  }

  function syncTableState(d, tableId, order) {
    if (!tableId) return;
    const tbl = (d.cafe_tables || []).find((t) => t.id === tableId);
    if (!tbl) return;
    if (order && order.payment_status !== 'lunas' && order.kds_status !== 'Batal') {
      tbl.status = 'Terisi';
      tbl.active_order_id = order.id;
    } else {
      const stillOpen = (d.cafe_orders || []).find(
        (o) => o.table_id === tableId && o.payment_status !== 'lunas' && o.kds_status !== 'Batal'
      );
      if (stillOpen) {
        tbl.status = 'Terisi';
        tbl.active_order_id = stillOpen.id;
      } else {
        tbl.status = 'Kosong';
        tbl.active_order_id = '';
      }
    }
  }

  function buildReceiptHtml(tenant, order, isKitchenTicket) {
    const cfg = ensureData(tenant).cafe_config;
    const s = tenant.settings || {};
    const itemsHtml = (order.items || [])
      .map((it) => {
        const mods = Array.isArray(it.modifiers) && it.modifiers.length ? it.modifiers.map((m) => m.label).join(', ') : '';
        return `
          <div style="margin-bottom:6px;">
            <div style="display:flex;justify-content:space-between;font-weight:600;">
              <span>${safeNum(it.qty, 1)}x ${esc(it.name)}</span>
              ${isKitchenTicket ? `<span style="font-size:10px;text-transform:uppercase;">${esc(it.station || 'Dapur')}</span>` : `<span>${rp(safeNum(it.unit_price) * safeNum(it.qty, 1))}</span>`}
            </div>
            ${mods ? `<div style="font-size:10px;color:#475569;padding-left:10px;">+ ${esc(mods)}</div>` : ''}
            ${it.note ? `<div style="font-size:10px;color:#b45309;padding-left:10px;">Catatan: ${esc(it.note)}</div>` : ''}
          </div>
        `;
      })
      .join('');

    if (isKitchenTicket) {
      return `
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#0f172a;line-height:1.45;">
          <div style="text-align:center;border-bottom:1px dashed #334155;padding-bottom:8px;margin-bottom:8px;">
            <div style="font-weight:800;font-size:14px;">TIKET DAPUR / BARISTA</div>
            <div style="font-size:11px;">${esc(tenant.name)}</div>
          </div>
          <div style="margin-bottom:8px;font-size:11px;">
            <div><strong>No Order:</strong> ${esc(order.order_no)}</div>
            <div><strong>Tipe / Meja:</strong> ${esc(order.order_type)}${order.table_name ? ' · ' + esc(order.table_name) : ''}</div>
            <div><strong>Tamu:</strong> ${esc(order.customer_name || 'Tamu')} · ${esc(order.order_time || '')}</div>
          </div>
          <div style="border-top:1px dashed #334155;border-bottom:1px dashed #334155;padding:8px 0;margin-bottom:8px;">
            ${itemsHtml}
          </div>
          <div style="text-align:center;font-size:10px;color:#475569;">Dicetak otomatis oleh mdigi Cafe &amp; Resto</div>
        </div>
      `;
    }

    return `
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:#0f172a;line-height:1.45;">
        <div style="text-align:center;border-bottom:1px dashed #334155;padding-bottom:8px;margin-bottom:8px;">
          <div style="font-weight:800;font-size:14px;">${esc(tenant.name)}</div>
          ${s.address ? `<div style="font-size:10px;color:#475569;">${esc(s.address)}</div>` : ''}
          ${s.admin_wa ? `<div style="font-size:10px;color:#475569;">WA: ${esc(s.admin_wa)}</div>` : ''}
        </div>
        <div style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;"><span>No: ${esc(order.order_no)}</span><span>${esc(order.order_date)} ${esc(order.order_time || '')}</span></div>
          <div style="display:flex;justify-content:space-between;"><span>Tipe: ${esc(order.order_type)}</span><span>${order.table_name ? esc(order.table_name) : '-'}</span></div>
          <div>Tamu: ${esc(order.customer_name || 'Walk-in Guest')}</div>
        </div>
        <div style="border-top:1px dashed #334155;border-bottom:1px dashed #334155;padding:8px 0;margin-bottom:8px;">
          ${itemsHtml}
        </div>
        <div style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><span>${rp(order.subtotal)}</span></div>
          ${safeNum(order.discount) > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Diskon</span><span>-${rp(order.discount)}</span></div>` : ''}
          ${safeNum(order.service_fee) > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Service (${safeNum(cfg.service_pct, 5)}%)</span><span>${rp(order.service_fee)}</span></div>` : ''}
          ${safeNum(order.tax_amount) > 0 ? `<div style="display:flex;justify-content:space-between;"><span>PB1 (${safeNum(cfg.pb1_pct, 10)}%)</span><span>${rp(order.tax_amount)}</span></div>` : ''}
          <div style="display:flex;justify-content:space-between;font-weight:800;font-size:13px;border-top:1px solid #0f172a;padding-top:4px;margin-top:4px;">
            <span>TOTAL</span><span>${rp(order.total)}</span>
          </div>
          ${safeNum(order.split_ways, 1) > 1 ? `<div style="display:flex;justify-content:space-between;font-size:10px;color:#047857;"><span>Split Bill (${order.split_ways} org)</span><span>${rp(Math.ceil(safeNum(order.total) / order.split_ways))}/org</span></div>` : ''}
          <div style="display:flex;justify-content:space-between;margin-top:4px;"><span>Status / Metode</span><span>${order.payment_status === 'lunas' ? 'LUNAS · ' + esc(order.payment_method || 'Tunai') : 'OPEN BILL'}</span></div>
        </div>
        ${cfg.wifi_name ? `<div style="text-align:center;border-top:1px dashed #94a3b8;padding-top:6px;font-size:10px;">WiFi: <strong>${esc(cfg.wifi_name)}</strong> · Pass: <strong>${esc(cfg.wifi_pass || '-')}</strong></div>` : ''}
        <div style="text-align:center;margin-top:6px;font-size:10px;color:#475569;">${esc(s.footer_note || 'Terima kasih telah berkunjung!')}</div>
      </div>
    `;
  }

  function openReceiptPrint(tenant, order, isKitchen) {
    if (global.UI && typeof global.UI.openPrintModal === 'function') {
      global.UI.openPrintModal({
        title: isKitchen ? `Tiket Dapur ${order.order_no}` : `Struk ${order.order_no}`,
        paper: '58mm',
        html: buildReceiptHtml(tenant, order, isKitchen),
      });
    }
  }

  function openWaReceipt(tenant, order) {
    const itemsText = (order.items || [])
      .map((it) => `• ${safeNum(it.qty, 1)}x ${it.name} (${rp(safeNum(it.unit_price) * safeNum(it.qty, 1))})`)
      .join('\n');
    const msg =
      `Halo Kak ${order.customer_name || ''}, terima kasih sudah berkunjung ke *${tenant.name}*!\n\n` +
      `Struk Digital: *${order.order_no}*\n` +
      `Tipe: ${order.order_type}${order.table_name ? ' (' + order.table_name + ')' : ''}\n` +
      `Tanggal: ${order.order_date} ${order.order_time || ''}\n\n` +
      `${itemsText}\n\n` +
      `Total: *${rp(order.total)}*\n` +
      `Status: *${order.payment_status === 'lunas' ? 'LUNAS (' + (order.payment_method || 'Tunai') + ')' : 'OPEN BILL'}*\n\n` +
      `Sampai jumpa kembali!`;
    if (global.UI && typeof global.UI.openWaModal === 'function') {
      global.UI.openWaModal(order.customer_wa || (tenant.settings && tenant.settings.admin_wa) || '', msg, `Kirim Struk ${order.order_no}`);
    }
  }

  function openModifierModal(menu, onAdd) {
    if (!global.UI || typeof global.UI.openModal !== 'function') {
      onAdd({ menu_id: menu.id, name: menu.name, station: menu.station || 'Dapur', cost: safeNum(menu.cost), base_price: safeNum(menu.price), unit_price: safeNum(menu.price), qty: 1, modifiers: [], note: '' });
      return;
    }
    const availableMods = Array.isArray(menu.modifiers) && menu.modifiers.length ? menu.modifiers : DEFAULT_MODIFIERS.slice(0, 6);
    const html = `
      <form id="cr-mod-form" class="space-y-4">
        <div class="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
          <div>
            <div class="font-bold text-slate-900 dark:text-slate-100">${esc(menu.name)}</div>
            <div class="text-xs text-slate-500 dark:text-slate-400">${esc(menu.category)} · Stasiun ${esc(menu.station || 'Dapur')}</div>
          </div>
          <div class="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">${rp(menu.price)}</div>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Varian / Topping Opsional</label>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            ${availableMods
              .map(
                (m, idx) => `
              <label class="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-xs">
                <span class="flex items-center gap-2">
                  <input type="checkbox" name="mod_idx" value="${idx}" class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                  <span class="font-medium text-slate-800 dark:text-slate-200">${esc(m.label)}</span>
                </span>
                <span class="text-slate-500 dark:text-slate-400 tabular-nums">${safeNum(m.price) > 0 ? '+' + rp(m.price) : 'Gratis'}</span>
              </label>
            `
              )
              .join('')}
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Jumlah (Qty)</label>
            <input type="number" name="qty" min="1" max="99" value="1" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 tabular-nums" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Catatan Dapur / Barista</label>
            <input type="text" name="note" placeholder="Contoh: Tanpa bawang, es dipisah, sedotan 2..." class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100" />
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" data-close-modal class="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">Batal</button>
          <button type="submit" class="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white">Tambah ke Pesanan</button>
        </div>
      </form>
    `;
    global.UI.openModal({ title: 'Pilih Varian & Catatan Menu', bodyHtml: html, size: 'md' });
    const form = document.getElementById('cr-mod-form');
    if (form) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const pickedIdx = fd.getAll('mod_idx').map((x) => Number(x));
        const mods = pickedIdx.map((i) => availableMods[i]).filter(Boolean);
        const extra = mods.reduce((a, m) => a + safeNum(m.price), 0);
        const qty = Math.max(1, safeNum(fd.get('qty'), 1));
        const note = String(fd.get('note') || '').trim();
        onAdd({
          uid: genId('ci'),
          menu_id: menu.id,
          name: menu.name,
          station: menu.station || 'Dapur',
          cost: safeNum(menu.cost),
          base_price: safeNum(menu.price),
          unit_price: safeNum(menu.price) + extra,
          qty,
          modifiers: mods,
          note,
        });
        if (global.UI && typeof global.UI.closeModal === 'function') global.UI.closeModal();
      });
    }
  }

  /* ========================================================================
     1. DASHBOARD RINGKASAN F&B
     ======================================================================== */
  function renderDashboard(container, tenant, role, onMutate) {
    const d = ensureData(tenant);
    const today = todayStr();
    const orders = d.cafe_orders || [];
    const todayOrders = orders.filter((o) => o.order_date === today && o.kds_status !== 'Batal');
    const paidToday = todayOrders.filter((o) => o.payment_status === 'lunas');
    const omzetToday = paidToday.reduce((a, o) => a + safeNum(o.total), 0);
    const openBills = orders.filter((o) => o.payment_status !== 'lunas' && o.kds_status !== 'Batal');
    const activeKitchen = orders.filter((o) => ['Menunggu', 'Dimasak'].includes(o.kds_status));
    const occupiedTables = (d.cafe_tables || []).filter((t) => t.status === 'Terisi').length;
    const totalTables = (d.cafe_tables || []).length;
    const lowStock = (d.cafe_ingredients || []).filter((ing) => safeNum(ing.stock) <= safeNum(ing.min_stock, 5));

    // Top selling menu calculation
    const menuCounts = {};
    orders
      .filter((o) => o.kds_status !== 'Batal')
      .forEach((o) => {
        (o.items || []).forEach((it) => {
          const key = it.name;
          if (!menuCounts[key]) menuCounts[key] = { name: key, qty: 0, rev: 0, station: it.station || 'Dapur' };
          menuCounts[key].qty += safeNum(it.qty, 1);
          menuCounts[key].rev += safeNum(it.unit_price) * safeNum(it.qty, 1);
        });
      });
    const topMenus = Object.values(menuCounts)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-slate-100">Ringkasan Operasional Cafe &amp; Resto</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Pantau omzet harian, antrean dapur (KDS), okupansi meja, dan stok bahan baku secara real-time.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" data-go-tab="pos" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap">Buka Kasir POS</button>
            <button type="button" data-go-tab="kds" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap">Layar Dapur (${activeKitchen.length})</button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div class="text-xs text-slate-500 dark:text-slate-400">Omzet Lunas Hari Ini</div>
            <div class="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">${rp(omzetToday)}</div>
            <div class="mt-1 text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">${paidToday.length} transaksi lunas · ${todayOrders.length} total order</div>
          </div>
          <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div class="text-xs text-slate-500 dark:text-slate-400">Okupansi Meja &amp; Open Bill</div>
            <div class="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">${occupiedTables} / ${totalTables} Meja</div>
            <div class="mt-1 text-xs text-amber-700 dark:text-amber-400 tabular-nums">${openBills.length} tagihan belum dibayar (${rp(openBills.reduce((a, o) => a + safeNum(o.total), 0))})</div>
          </div>
          <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div class="text-xs text-slate-500 dark:text-slate-400">Antrean Dapur &amp; Bar (KDS)</div>
            <div class="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">${activeKitchen.length} Pesanan</div>
            <div class="mt-1 text-xs text-slate-500 dark:text-slate-400">Menunggu &amp; sedang diracik sekarang</div>
          </div>
          <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div class="text-xs text-slate-500 dark:text-slate-400">Stok Bahan Baku Kritis</div>
            <div class="mt-1 text-2xl font-bold ${lowStock.length ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'} tabular-nums">${lowStock.length} Bahan</div>
            <div class="mt-1 text-xs text-slate-500 dark:text-slate-400">${lowStock.length ? esc(lowStock[0].name) + ' perlu restok' : 'Semua bahan baku aman'}</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-2 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">Pesanan Terbaru</h3>
              <button type="button" data-go-tab="meja" class="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">Lihat Denah Meja</button>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead>
                  <tr class="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th class="py-2 pr-3 font-semibold">Order</th>
                    <th class="py-2 px-3 font-semibold">Tipe / Meja</th>
                    <th class="py-2 px-3 font-semibold">Dapur</th>
                    <th class="py-2 px-3 font-semibold">Bayar</th>
                    <th class="py-2 pl-3 font-semibold text-right">Total</th>
                    <th class="py-2 pl-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                  ${orders.slice(0, 8).map((o) => `
                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td class="py-2.5 pr-3">
                        <div class="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">${esc(o.order_no)}</div>
                        <div class="text-[11px] text-slate-500 dark:text-slate-400">${esc(o.customer_name || 'Walk-in')} · ${esc(o.order_time || '')}</div>
                      </td>
                      <td class="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                        ${esc(o.order_type)}${o.table_name ? ' · ' + esc(o.table_name) : ''}
                        ${o.source === 'qr_self_order' ? '<div class="text-[11px] text-cyan-700 dark:text-cyan-400">Via QR Self-Order</div>' : ''}
                      </td>
                      <td class="py-2.5 px-3 font-medium ${o.kds_status === 'Disajikan' ? 'text-emerald-700 dark:text-emerald-400' : o.kds_status === 'Siap Saji' ? 'text-cyan-700 dark:text-cyan-400' : 'text-amber-700 dark:text-amber-400'}">${esc(o.kds_status)}</td>
                      <td class="py-2.5 px-3 font-medium ${o.payment_status === 'lunas' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">${o.payment_status === 'lunas' ? 'Lunas · ' + esc(o.payment_method || 'Tunai') : 'Open Bill'}</td>
                      <td class="py-2.5 pl-3 text-right font-bold text-slate-900 dark:text-slate-100 tabular-nums">${rp(o.total)}</td>
                      <td class="py-2.5 pl-3 text-right whitespace-nowrap">
                        <button type="button" data-print-order="${esc(o.id)}" class="px-2 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200">Struk</button>
                        <button type="button" data-wa-order="${esc(o.id)}" class="ml-1 px-2 py-1 text-[11px] font-semibold rounded border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950">WA</button>
                      </td>
                    </tr>
                  `).join('')}
                  ${!orders.length ? '<tr><td colspan="6" class="py-8 text-center text-slate-400">Belum ada pesanan hari ini. Mulai transaksi di Kasir POS.</td></tr>' : ''}
                </tbody>
              </table>
            </div>
          </div>

          <div class="space-y-4">
            <div class="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">Menu Terlaris</h3>
              <div class="space-y-2.5">
                ${topMenus.map((m, i) => `
                  <div class="flex items-center justify-between gap-2 text-xs pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0">
                    <div class="min-w-0">
                      <div class="font-semibold text-slate-900 dark:text-slate-100 truncate">${i + 1}. ${esc(m.name)}</div>
                      <div class="text-[11px] text-slate-500 dark:text-slate-400">${esc(m.station)} · ${m.qty} porsi terjual</div>
                    </div>
                    <div class="font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">${rp(m.rev)}</div>
                  </div>
                `).join('')}
                ${!topMenus.length ? '<div class="text-xs text-slate-400">Belum ada data penjualan menu.</div>' : ''}
              </div>
            </div>

            ${lowStock.length ? `
              <div class="p-5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60">
                <div class="flex items-center justify-between mb-2">
                  <h3 class="text-sm font-bold text-rose-700 dark:text-rose-400">Peringatan Bahan Baku</h3>
                  <button type="button" data-go-tab="menu" class="text-xs font-semibold text-rose-700 dark:text-rose-400 hover:underline">Restok</button>
                </div>
                <div class="space-y-2">
                  ${lowStock.slice(0, 4).map((ing) => `
                    <div class="flex items-center justify-between text-xs">
                      <span class="text-slate-700 dark:text-slate-300 font-medium">${esc(ing.name)}</span>
                      <span class="font-bold text-rose-600 dark:text-rose-400 tabular-nums">${ing.stock} ${esc(ing.unit)} (min ${ing.min_stock})</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-go-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-go-tab');
        if (global.BukasApp && typeof global.BukasApp.setTenantTab === 'function') {
          global.BukasApp.setTenantTab(target);
        } else {
          render(container, tenant, { activeTab: target, role, onMutate });
        }
      });
    });
    container.querySelectorAll('[data-print-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const o = orders.find((x) => x.id === btn.getAttribute('data-print-order'));
        if (o) openReceiptPrint(tenant, o, false);
      });
    });
    container.querySelectorAll('[data-wa-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const o = orders.find((x) => x.id === btn.getAttribute('data-wa-order'));
        if (o) openWaReceipt(tenant, o);
      });
    });
  }

  /* ========================================================================
     2. KASIR POS F&B (DINE-IN / TAKEAWAY / DELIVERY + SPLIT BILL + QRIS 0%)
     ======================================================================== */
  function renderPos(container, tenant, role, readOnly, onMutate) {
    const d = ensureData(tenant);
    const cfg = d.cafe_config;
    const menus = d.cafe_menus || [];
    const tables = d.cafe_tables || [];

    const cats = ['Semua'].concat(
      Array.from(new Set(DEFAULT_CATEGORIES.concat(menus.map((m) => m.category).filter(Boolean))))
    );
    const q = VIEW_STATE.search.trim().toLowerCase();
    const filteredMenus = menus.filter((m) => {
      if (VIEW_STATE.category !== 'Semua' && m.category !== VIEW_STATE.category) return false;
      if (q && !String(m.name || '').toLowerCase().includes(q) && !String(m.category || '').toLowerCase().includes(q)) return false;
      return true;
    });

    const totals = computeCartTotals(VIEW_STATE.cart, cfg, VIEW_STATE.discount);
    const splitWays = Math.max(1, Math.min(12, safeNum(VIEW_STATE.splitWays, 1)));
    const perPerson = splitWays > 1 ? Math.ceil(totals.total / splitWays) : totals.total;

    container.innerHTML = `
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <!-- Katalog Menu F&B -->
        <div class="xl:col-span-7 space-y-4">
          <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="flex flex-col sm:flex-row gap-2.5">
              <input id="cr-pos-search" type="search" value="${esc(VIEW_STATE.search)}" placeholder="Cari kopi, makanan, snack..." class="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
              <div class="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                ${['Dine-In', 'Takeaway', 'Delivery']
                  .map(
                    (t) => `<button type="button" data-order-type="${t}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${VIEW_STATE.orderType === t ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}">${t}</button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${cats
                .map(
                  (c) => `<button type="button" data-cat-filter="${esc(c)}" class="px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${VIEW_STATE.category === c ? 'bg-slate-900 dark:bg-emerald-600 text-white border-slate-900 dark:border-emerald-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'}">${esc(c)}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            ${filteredMenus
              .map(
                (m) => `
              <div class="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3 ${m.available === false ? 'opacity-55' : ''}">
                <div>
                  <div class="text-[11px] text-slate-500 dark:text-slate-400">${esc(m.category)} · ${esc(m.station || 'Dapur')}</div>
                  <div class="mt-1 font-bold text-sm text-slate-900 dark:text-slate-100 leading-snug">${esc(m.name)}</div>
                  <div class="mt-1 text-base font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">${rp(m.price)}</div>
                </div>
                <div class="flex items-center gap-1.5">
                  <button type="button" data-quick-add="${esc(m.id)}" ${m.available === false || readOnly ? 'disabled' : ''} class="flex-1 px-2.5 py-2 text-xs font-bold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-40 whitespace-nowrap">+ Tambah</button>
                  <button type="button" data-mod-add="${esc(m.id)}" ${m.available === false || readOnly ? 'disabled' : ''} class="px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap">Varian</button>
                </div>
              </div>
            `
              )
              .join('')}
            ${!filteredMenus.length ? '<div class="col-span-full p-8 text-center text-sm text-slate-400 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">Tidak ada menu yang cocok dengan pencarian.</div>' : ''}
          </div>
        </div>

        <!-- Keranjang & Pembayaran -->
        <div class="xl:col-span-5 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 sticky top-4">
          <div class="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">Pesanan Aktif (${VIEW_STATE.orderType})</h3>
              <div class="text-xs text-slate-500 dark:text-slate-400">${VIEW_STATE.cart.reduce((a, i) => a + safeNum(i.qty, 1), 0)} item dipilih</div>
            </div>
            ${VIEW_STATE.cart.length ? '<button type="button" id="cr-clear-cart" class="text-xs font-semibold text-rose-600 hover:underline">Kosongkan</button>' : ''}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            ${VIEW_STATE.orderType === 'Dine-In' ? `
              <div>
                <label class="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Pilih Meja</label>
                <select id="cr-table-select" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                  <option value="">-- Tanpa Meja / Counter --</option>
                  ${tables.map((t) => `<option value="${esc(t.id)}" ${VIEW_STATE.tableId === t.id ? 'selected' : ''}>${esc(t.name)} (${esc(t.zone)} · ${t.capacity} org) — ${esc(t.status)}</option>`).join('')}
                </select>
              </div>
            ` : ''}
            <div class="${VIEW_STATE.orderType === 'Dine-In' ? '' : 'sm:col-span-2'}">
              <label class="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Nama Tamu / Pemesan</label>
              <input id="cr-cust-name" type="text" value="${esc(VIEW_STATE.customerName)}" placeholder="Contoh: Kak Rina / Meja 02" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Nomor WA Tamu (opsional, untuk kirim struk)</label>
              <input id="cr-cust-wa" type="text" value="${esc(VIEW_STATE.customerWa)}" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
          </div>

          <div class="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800 py-1">
            ${VIEW_STATE.cart.map((it, idx) => `
              <div class="py-2.5 flex items-start justify-between gap-2 text-xs">
                <div class="min-w-0 flex-1">
                  <div class="font-semibold text-slate-900 dark:text-slate-100">${esc(it.name)}</div>
                  ${it.modifiers && it.modifiers.length ? `<div class="text-[11px] text-slate-500 dark:text-slate-400">+ ${esc(it.modifiers.map((m) => m.label).join(', '))}</div>` : ''}
                  ${it.note ? `<div class="text-[11px] text-amber-700 dark:text-amber-400">Catatan: ${esc(it.note)}</div>` : ''}
                  <div class="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">${rp(it.unit_price)} × ${it.qty}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button type="button" data-cart-dec="${idx}" class="w-6 h-6 rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-bold">-</button>
                  <span class="w-5 text-center font-bold tabular-nums">${it.qty}</span>
                  <button type="button" data-cart-inc="${idx}" class="w-6 h-6 rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-bold">+</button>
                  <span class="w-20 text-right font-bold text-slate-900 dark:text-slate-100 tabular-nums">${rp(safeNum(it.unit_price) * safeNum(it.qty, 1))}</span>
                </div>
              </div>
            `).join('')}
            ${!VIEW_STATE.cart.length ? '<div class="py-8 text-center text-xs text-slate-400">Klik menu di sebelah kiri untuk mulai membuat pesanan.</div>' : ''}
          </div>

          <div class="space-y-2 text-xs">
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Diskon (Rp)</label>
                <input id="cr-discount" type="number" min="0" step="1000" value="${safeNum(VIEW_STATE.discount)}" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums" />
              </div>
              <div>
                <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Split Bill (Bagi Orang)</label>
                <select id="cr-split-ways" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                  ${[1, 2, 3, 4, 5, 6, 8].map((n) => `<option value="${n}" ${splitWays === n ? 'selected' : ''}>${n === 1 ? '1 Orang (Normal)' : `Bagi ${n} Orang`}</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="pt-2 space-y-1 text-slate-600 dark:text-slate-300">
              <div class="flex justify-between"><span>Subtotal</span><span class="tabular-nums">${rp(totals.subtotal)}</span></div>
              ${totals.discount > 0 ? `<div class="flex justify-between text-rose-600"><span>Diskon</span><span class="tabular-nums">-${rp(totals.discount)}</span></div>` : ''}
              ${totals.serviceFee > 0 ? `<div class="flex justify-between"><span>Service Charge (${safeNum(cfg.service_pct, 5)}%)</span><span class="tabular-nums">${rp(totals.serviceFee)}</span></div>` : ''}
              ${totals.taxAmount > 0 ? `<div class="flex justify-between"><span>Pajak PB1 (${safeNum(cfg.pb1_pct, 10)}%)</span><span class="tabular-nums">${rp(totals.taxAmount)}</span></div>` : ''}
              <div class="flex justify-between text-base font-extrabold text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-800">
                <span>Total Tagihan</span><span class="tabular-nums">${rp(totals.total)}</span>
              </div>
              ${splitWays > 1 ? `<div class="flex justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400"><span>Patungan (${splitWays} orang)</span><span class="tabular-nums">${rp(perPerson)} / orang</span></div>` : ''}
            </div>
          </div>

          <div class="space-y-2 pt-1">
            <div class="grid grid-cols-2 gap-2">
              <button type="button" id="cr-pay-cash" ${!VIEW_STATE.cart.length || readOnly ? 'disabled' : ''} class="px-3 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 whitespace-nowrap">Bayar Tunai / Lunas</button>
              <button type="button" id="cr-pay-qris" ${!VIEW_STATE.cart.length || readOnly ? 'disabled' : ''} class="px-3 py-2.5 rounded-lg bg-slate-900 dark:bg-cyan-600 hover:bg-slate-800 dark:hover:bg-cyan-700 text-white text-xs font-bold disabled:opacity-40 whitespace-nowrap">QRIS Dinamis 0%</button>
            </div>
            <button type="button" id="cr-save-openbill" ${!VIEW_STATE.cart.length || readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 text-xs font-bold disabled:opacity-40">
              Simpan Open Bill &amp; Kirim ke Dapur (Bayar Nanti)
            </button>
          </div>
        </div>
      </div>
    `;

    const rerenderPos = () => renderPos(container, tenant, role, readOnly, onMutate);

    const searchEl = container.querySelector('#cr-pos-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        VIEW_STATE.search = searchEl.value;
        rerenderPos();
      });
    }
    container.querySelectorAll('[data-order-type]').forEach((b) => {
      b.addEventListener('click', () => {
        VIEW_STATE.orderType = b.getAttribute('data-order-type');
        rerenderPos();
      });
    });
    container.querySelectorAll('[data-cat-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        VIEW_STATE.category = b.getAttribute('data-cat-filter');
        rerenderPos();
      });
    });
    container.querySelectorAll('[data-quick-add]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = menus.find((x) => x.id === b.getAttribute('data-quick-add'));
        if (!m) return;
        const existing = VIEW_STATE.cart.find((c) => c.menu_id === m.id && (!c.modifiers || !c.modifiers.length) && !c.note);
        if (existing) existing.qty += 1;
        else VIEW_STATE.cart.push({ uid: genId('ci'), menu_id: m.id, name: m.name, station: m.station || 'Dapur', cost: safeNum(m.cost), base_price: safeNum(m.price), unit_price: safeNum(m.price), qty: 1, modifiers: [], note: '' });
        rerenderPos();
      });
    });
    container.querySelectorAll('[data-mod-add]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = menus.find((x) => x.id === b.getAttribute('data-mod-add'));
        if (!m) return;
        openModifierModal(m, (item) => {
          VIEW_STATE.cart.push(item);
          rerenderPos();
        });
      });
    });

    const tblSel = container.querySelector('#cr-table-select');
    if (tblSel) tblSel.addEventListener('change', () => { VIEW_STATE.tableId = tblSel.value; });
    const nameEl = container.querySelector('#cr-cust-name');
    if (nameEl) nameEl.addEventListener('input', () => { VIEW_STATE.customerName = nameEl.value; });
    const waEl = container.querySelector('#cr-cust-wa');
    if (waEl) waEl.addEventListener('input', () => { VIEW_STATE.customerWa = waEl.value; });
    const discEl = container.querySelector('#cr-discount');
    if (discEl) discEl.addEventListener('change', () => { VIEW_STATE.discount = Math.max(0, safeNum(discEl.value)); rerenderPos(); });
    const splitEl = container.querySelector('#cr-split-ways');
    if (splitEl) splitEl.addEventListener('change', () => { VIEW_STATE.splitWays = safeNum(splitEl.value, 1); rerenderPos(); });
    const clearBtn = container.querySelector('#cr-clear-cart');
    if (clearBtn) clearBtn.addEventListener('click', () => { VIEW_STATE.cart = []; VIEW_STATE.discount = 0; rerenderPos(); });

    container.querySelectorAll('[data-cart-inc]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.getAttribute('data-cart-inc'));
        if (VIEW_STATE.cart[idx]) VIEW_STATE.cart[idx].qty += 1;
        rerenderPos();
      });
    });
    container.querySelectorAll('[data-cart-dec]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.getAttribute('data-cart-dec'));
        if (!VIEW_STATE.cart[idx]) return;
        VIEW_STATE.cart[idx].qty -= 1;
        if (VIEW_STATE.cart[idx].qty <= 0) VIEW_STATE.cart.splice(idx, 1);
        rerenderPos();
      });
    });

    function commitOrder(paymentStatus, paymentMethod) {
      if (!VIEW_STATE.cart.length) return null;
      const tbl = VIEW_STATE.orderType === 'Dine-In' ? tables.find((t) => t.id === VIEW_STATE.tableId) : null;
      const calc = computeCartTotals(VIEW_STATE.cart, cfg, VIEW_STATE.discount);
      const order = {
        id: genId('ord'),
        order_no: generateOrderNo(d),
        order_date: todayStr(),
        order_time: nowTimeStr(),
        order_type: VIEW_STATE.orderType,
        table_id: tbl ? tbl.id : '',
        table_name: tbl ? tbl.name : '',
        customer_name: VIEW_STATE.customerName.trim() || (tbl ? `Tamu ${tbl.name}` : 'Walk-in Guest'),
        customer_wa: VIEW_STATE.customerWa.trim(),
        items: JSON.parse(JSON.stringify(VIEW_STATE.cart)),
        subtotal: calc.subtotal,
        discount: calc.discount,
        service_fee: calc.serviceFee,
        tax_amount: calc.taxAmount,
        total: calc.total,
        cost_total: calc.costTotal,
        profit: calc.profit,
        split_ways: splitWays,
        payment_status: paymentStatus,
        payment_method: paymentStatus === 'lunas' ? paymentMethod : '',
        kds_status: 'Menunggu',
        source: 'pos',
        cashflow_logged: false,
      };
      deductIngredients(d, order.items);
      if (paymentStatus === 'lunas') {
        recordCashflowPaid(tenant, order);
      }
      d.cafe_orders.unshift(order);
      if (tbl) syncTableState(d, tbl.id, order);
      saveTenant(tenant);

      VIEW_STATE.cart = [];
      VIEW_STATE.discount = 0;
      VIEW_STATE.splitWays = 1;
      VIEW_STATE.customerName = '';
      VIEW_STATE.customerWa = '';
      if (paymentStatus === 'lunas') VIEW_STATE.tableId = '';

      if (global.UI && typeof global.UI.toast === 'function') {
        global.UI.toast(
          paymentStatus === 'lunas'
            ? `Order ${order.order_no} lunas & diteruskan ke Layar Dapur (KDS)!`
            : `Open Bill ${order.order_no} disimpan & dikirim ke Dapur (KDS).`,
          'success'
        );
      }
      if (onMutate) onMutate();
      return order;
    }

    const payCashBtn = container.querySelector('#cr-pay-cash');
    if (payCashBtn) {
      payCashBtn.addEventListener('click', () => {
        const order = commitOrder('lunas', 'Tunai');
        if (order) openReceiptPrint(tenant, order, false);
      });
    }

    const payQrisBtn = container.querySelector('#cr-pay-qris');
    if (payQrisBtn) {
      payQrisBtn.addEventListener('click', () => {
        const calc = computeCartTotals(VIEW_STATE.cart, cfg, VIEW_STATE.discount);
        const amountToCharge = splitWays > 1 ? Math.ceil(calc.total / splitWays) : calc.total;
        if (global.UI && typeof global.UI.openQrisModal === 'function') {
          global.UI.openQrisModal({
            title: splitWays > 1 ? `QRIS Dinamis Split Bill (1/${splitWays})` : 'QRIS Dinamis Cafe & Resto (0% Potongan)',
            amount: amountToCharge,
            staticQris: (tenant.settings && tenant.settings.qris_static) || (global.BUKAS_CONFIG && global.BUKAS_CONFIG.ownerQrisStatic) || '',
            merchantName: tenant.name,
            note: `Total pesanan ${rp(calc.total)} · Langsung masuk rekening usaha`,
            onConfirmPaid: () => {
              const order = commitOrder('lunas', 'QRIS Dinamis');
              if (order) openReceiptPrint(tenant, order, false);
            },
          });
        } else {
          const order = commitOrder('lunas', 'QRIS Dinamis');
          if (order) openReceiptPrint(tenant, order, false);
        }
      });
    }

    const openBillBtn = container.querySelector('#cr-save-openbill');
    if (openBillBtn) {
      openBillBtn.addEventListener('click', () => {
        const order = commitOrder('belum', '');
        if (order) openReceiptPrint(tenant, order, true);
      });
    }
  }

  /* ========================================================================
     3. DENAH MEJA & OPEN BILL
     ======================================================================== */
  function renderTables(container, tenant, role, readOnly, onMutate) {
    const d = ensureData(tenant);
    const tables = d.cafe_tables || [];
    const openOrders = (d.cafe_orders || []).filter((o) => o.payment_status !== 'lunas' && o.kds_status !== 'Batal');

    const zones = Array.from(new Set(tables.map((t) => t.zone || 'Indoor')));

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-slate-100">Denah Meja &amp; Tagihan Open Bill</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Pantau status meja kosong/terisi, selesaikan Open Bill, atau tambah meja baru.</p>
          </div>
          ${!readOnly ? '<button type="button" id="cr-add-table-btn" class="px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-90 whitespace-nowrap">+ Tambah Meja</button>' : ''}
        </div>

        ${zones.map((zone) => {
          const zTables = tables.filter((t) => (t.zone || 'Indoor') === zone);
          return `
            <div class="space-y-3">
              <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <h3 class="text-sm font-bold text-slate-800 dark:text-slate-200">Area ${esc(zone)}</h3>
                <span class="text-xs text-slate-500 dark:text-slate-400 tabular-nums">${zTables.filter((t) => t.status === 'Terisi').length} terisi · ${zTables.length} meja</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                ${zTables.map((t) => {
                  const bill = openOrders.find((o) => o.table_id === t.id);
                  const occupied = Boolean(bill) || t.status === 'Terisi';
                  return `
                    <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border ${occupied ? 'border-amber-300 dark:border-amber-700' : 'border-slate-200 dark:border-slate-800'} flex flex-col justify-between gap-3">
                      <div>
                        <div class="flex items-center justify-between">
                          <span class="font-extrabold text-base text-slate-900 dark:text-slate-100">${esc(t.name)}</span>
                          <span class="text-xs font-bold ${occupied ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}">${occupied ? 'Terisi' : 'Kosong'}</span>
                        </div>
                        <div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${esc(t.code)} · Kapasitas ${safeNum(t.capacity, 4)} kursi</div>
                        ${bill ? `
                          <div class="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1">
                            <div class="font-semibold text-slate-800 dark:text-slate-200">${esc(bill.order_no)} · ${esc(bill.customer_name || 'Tamu')}</div>
                            <div class="text-slate-500 dark:text-slate-400">${(bill.items || []).length} item · Dapur: ${esc(bill.kds_status)}</div>
                            <div class="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">${rp(bill.total)}</div>
                          </div>
                        ` : '<div class="mt-3 text-xs text-slate-400">Siap menerima tamu dine-in atau QR Self-Order.</div>'}
                      </div>
                      <div class="flex flex-wrap gap-1.5 pt-1">
                        ${bill ? `
                          <button type="button" data-settle-bill="${esc(bill.id)}" ${readOnly ? 'disabled' : ''} class="flex-1 px-2.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 whitespace-nowrap">Bayar Lunas</button>
                          <button type="button" data-qris-bill="${esc(bill.id)}" ${readOnly ? 'disabled' : ''} class="px-2.5 py-2 rounded-lg bg-slate-900 dark:bg-cyan-600 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap">QRIS</button>
                          <button type="button" data-print-bill="${esc(bill.id)}" class="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold">Struk</button>
                        ` : `
                          <button type="button" data-open-pos-table="${esc(t.id)}" ${readOnly ? 'disabled' : ''} class="flex-1 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold disabled:opacity-40 whitespace-nowrap">Buka Pesanan</button>
                          <button type="button" data-qr-table="${esc(t.id)}" class="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold">QR</button>
                        `}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    container.querySelectorAll('[data-open-pos-table]').forEach((btn) => {
      btn.addEventListener('click', () => {
        VIEW_STATE.orderType = 'Dine-In';
        VIEW_STATE.tableId = btn.getAttribute('data-open-pos-table');
        if (global.BukasApp && typeof global.BukasApp.setTenantTab === 'function') {
          global.BukasApp.setTenantTab('pos');
        } else {
          render(container, tenant, { activeTab: 'pos', role, onMutate });
        }
      });
    });

    container.querySelectorAll('[data-qr-table]').forEach((btn) => {
      btn.addEventListener('click', () => {
        VIEW_STATE.qrTableId = btn.getAttribute('data-qr-table');
        if (global.BukasApp && typeof global.BukasApp.setTenantTab === 'function') {
          global.BukasApp.setTenantTab('qrorder');
        } else {
          render(container, tenant, { activeTab: 'qrorder', role, onMutate });
        }
      });
    });

    function settleOrder(orderId, method) {
      const o = (d.cafe_orders || []).find((x) => x.id === orderId);
      if (!o) return;
      o.payment_status = 'lunas';
      o.payment_method = method;
      recordCashflowPaid(tenant, o);
      syncTableState(d, o.table_id, o);
      saveTenant(tenant);
      if (global.UI && typeof global.UI.toast === 'function') {
        global.UI.toast(`Tagihan ${o.order_no} (${o.table_name || 'Open Bill'}) berhasil dilunasi via ${method}.`, 'success');
      }
      openReceiptPrint(tenant, o, false);
      if (onMutate) onMutate();
    }

    container.querySelectorAll('[data-settle-bill]').forEach((btn) => {
      btn.addEventListener('click', () => settleOrder(btn.getAttribute('data-settle-bill'), 'Tunai'));
    });

    container.querySelectorAll('[data-qris-bill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const o = (d.cafe_orders || []).find((x) => x.id === btn.getAttribute('data-qris-bill'));
        if (!o) return;
        if (global.UI && typeof global.UI.openQrisModal === 'function') {
          global.UI.openQrisModal({
            title: `Bayar Open Bill ${o.table_name || o.order_no}`,
            amount: safeNum(o.total),
            staticQris: (tenant.settings && tenant.settings.qris_static) || (global.BUKAS_CONFIG && global.BUKAS_CONFIG.ownerQrisStatic) || '',
            merchantName: tenant.name,
            note: `Pelunasan ${o.order_no} (${o.customer_name || 'Tamu'})`,
            onConfirmPaid: () => settleOrder(o.id, 'QRIS Dinamis'),
          });
        } else {
          settleOrder(o.id, 'QRIS Dinamis');
        }
      });
    });

    container.querySelectorAll('[data-print-bill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const o = (d.cafe_orders || []).find((x) => x.id === btn.getAttribute('data-print-bill'));
        if (o) openReceiptPrint(tenant, o, false);
      });
    });

    const addTblBtn = container.querySelector('#cr-add-table-btn');
    if (addTblBtn && global.UI && typeof global.UI.openModal === 'function') {
      addTblBtn.addEventListener('click', () => {
        const nextIdx = tables.length + 1;
        global.UI.openModal({
          title: 'Tambah Meja Baru',
          size: 'sm',
          bodyHtml: `
            <form id="cr-new-table-form" class="space-y-3">
              <div>
                <label class="block text-xs font-semibold mb-1">Nama Meja</label>
                <input name="name" required value="Meja ${String(nextIdx).padStart(2, '0')}" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold mb-1">Kode</label>
                  <input name="code" required value="M-${String(nextIdx).padStart(2, '0')}" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900" />
                </div>
                <div>
                  <label class="block text-xs font-semibold mb-1">Kapasitas</label>
                  <input name="capacity" type="number" min="1" max="30" value="4" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Area / Zona</label>
                <select name="zone" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900">
                  <option value="Indoor">Indoor</option>
                  <option value="Outdoor">Outdoor</option>
                  <option value="VIP">VIP / Meeting</option>
                </select>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" data-close-modal class="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-600">Batal</button>
                <button type="submit" class="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white">Simpan Meja</button>
              </div>
            </form>
          `,
        });
        const form = document.getElementById('cr-new-table-form');
        if (form) {
          form.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(form);
            d.cafe_tables.push({
              id: genId('tbl'),
              code: String(fd.get('code') || '').trim().toUpperCase() || `M-${nextIdx}`,
              name: String(fd.get('name') || '').trim() || `Meja ${nextIdx}`,
              zone: String(fd.get('zone') || 'Indoor'),
              capacity: Math.max(1, safeNum(fd.get('capacity'), 4)),
              status: 'Kosong',
              active_order_id: '',
            });
            saveTenant(tenant);
            global.UI.closeModal();
            global.UI.toast('Meja baru berhasil ditambahkan.', 'success');
            if (onMutate) onMutate();
          });
        }
      });
    }
  }

  /* ========================================================================
     4. LAYAR DAPUR & BARISTA (KITCHEN DISPLAY SYSTEM / KDS)
     ======================================================================== */
  function renderKds(container, tenant, role, readOnly, onMutate) {
    const d = ensureData(tenant);
    const allOrders = (d.cafe_orders || []).filter((o) => o.kds_status !== 'Batal');
    const filtered = allOrders.filter((o) => {
      if (!VIEW_STATE.kdsShowDone && o.kds_status === 'Disajikan') return false;
      if (VIEW_STATE.kdsStation !== 'Semua') {
        return (o.items || []).some((it) => (it.station || 'Dapur') === VIEW_STATE.kdsStation);
      }
      return true;
    });

    const nextStatusMap = {
      Menunggu: 'Dimasak',
      Dimasak: 'Siap Saji',
      'Siap Saji': 'Disajikan',
    };

    const nextLabelMap = {
      Menunggu: 'Mulai Masak / Racik',
      Dimasak: 'Tandai Siap Saji',
      'Siap Saji': 'Selesai & Disajikan',
    };

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-slate-100">Layar Dapur &amp; Barista (KDS)</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Antrean pesanan masuk dari Kasir POS dan QR Self-Order meja secara berurutan.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              ${['Semua', 'Bar Kopi', 'Dapur']
                .map((st) => `<button type="button" data-kds-st="${st}" class="px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${VIEW_STATE.kdsStation === st ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}">${st}</button>`)
                .join('')}
            </div>
            <button type="button" id="cr-kds-toggle-done" class="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap">
              ${VIEW_STATE.kdsShowDone ? 'Sembunyikan Selesai' : 'Tampilkan Sudah Disajikan'}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          ${filtered.map((o) => {
            const visibleItems = VIEW_STATE.kdsStation === 'Semua'
              ? (o.items || [])
              : (o.items || []).filter((it) => (it.station || 'Dapur') === VIEW_STATE.kdsStation);
            const nextSt = nextStatusMap[o.kds_status];
            const statusColor =
              o.kds_status === 'Menunggu'
                ? 'text-rose-700 dark:text-rose-400'
                : o.kds_status === 'Dimasak'
                ? 'text-amber-700 dark:text-amber-400'
                : o.kds_status === 'Siap Saji'
                ? 'text-cyan-700 dark:text-cyan-400'
                : 'text-emerald-700 dark:text-emerald-400';

            return `
              <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                <div>
                  <div class="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <div class="font-extrabold text-sm text-slate-900 dark:text-slate-100 tabular-nums">${esc(o.order_no)}</div>
                      <div class="text-xs text-slate-500 dark:text-slate-400">${esc(o.order_type)}${o.table_name ? ' · ' + esc(o.table_name) : ''} · ${esc(o.order_time || '')}</div>
                      <div class="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">${esc(o.customer_name || 'Tamu')}${o.source === 'qr_self_order' ? ' · QR Self-Order' : ''}</div>
                    </div>
                    <div class="text-right">
                      <div class="text-xs font-extrabold ${statusColor}">${esc(o.kds_status)}</div>
                      <div class="text-[11px] text-slate-400">${o.payment_status === 'lunas' ? 'Lunas' : 'Open Bill'}</div>
                    </div>
                  </div>
                  <div class="py-2.5 space-y-2">
                    ${visibleItems.map((it) => `
                      <div class="text-xs">
                        <div class="flex items-center justify-between">
                          <span class="font-bold text-slate-900 dark:text-slate-100">${safeNum(it.qty, 1)}× ${esc(it.name)}</span>
                          <span class="text-[11px] text-slate-500 dark:text-slate-400">${esc(it.station || 'Dapur')}</span>
                        </div>
                        ${it.modifiers && it.modifiers.length ? `<div class="text-[11px] text-slate-500 dark:text-slate-400 pl-3">+ ${esc(it.modifiers.map((m) => m.label).join(', '))}</div>` : ''}
                        ${it.note ? `<div class="text-[11px] font-semibold text-amber-700 dark:text-amber-400 pl-3">Catatan: ${esc(it.note)}</div>` : ''}
                      </div>
                    `).join('')}
                  </div>
                </div>
                <div class="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  ${nextSt ? `
                    <button type="button" data-kds-next="${esc(o.id)}" data-next-val="${esc(nextSt)}" ${readOnly ? 'disabled' : ''} class="flex-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 whitespace-nowrap">${esc(nextLabelMap[o.kds_status])}</button>
                  ` : '<span class="flex-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">Sudah disajikan ke meja</span>'}
                  <button type="button" data-kds-print="${esc(o.id)}" class="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300">Tiket</button>
                </div>
              </div>
            `;
          }).join('')}
          ${!filtered.length ? '<div class="col-span-full p-10 text-center text-sm text-slate-400 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">Antrean dapur sedang bersih. Pesanan baru dari Kasir POS atau QR Self-Order akan muncul di sini.</div>' : ''}
        </div>
      </div>
    `;

    container.querySelectorAll('[data-kds-st]').forEach((b) => {
      b.addEventListener('click', () => {
        VIEW_STATE.kdsStation = b.getAttribute('data-kds-st');
        renderKds(container, tenant, role, readOnly, onMutate);
      });
    });
    const toggleDone = container.querySelector('#cr-kds-toggle-done');
    if (toggleDone) {
      toggleDone.addEventListener('click', () => {
        VIEW_STATE.kdsShowDone = !VIEW_STATE.kdsShowDone;
        renderKds(container, tenant, role, readOnly, onMutate);
      });
    }
    container.querySelectorAll('[data-kds-next]').forEach((b) => {
      b.addEventListener('click', () => {
        const o = (d.cafe_orders || []).find((x) => x.id === b.getAttribute('data-kds-next'));
        if (!o) return;
        o.kds_status = b.getAttribute('data-next-val');
        saveTenant(tenant);
        if (global.UI && typeof global.UI.toast === 'function') {
          global.UI.toast(`Order ${o.order_no} diperbarui menjadi "${o.kds_status}".`, 'success');
        }
        if (onMutate) onMutate();
      });
    });
    container.querySelectorAll('[data-kds-print]').forEach((b) => {
      b.addEventListener('click', () => {
        const o = (d.cafe_orders || []).find((x) => x.id === b.getAttribute('data-kds-print'));
        if (o) openReceiptPrint(tenant, o, true);
      });
    });
  }

  /* ========================================================================
     5. QR SELF-ORDER MEJA (CETAK KARTU QR + SIMULASI PEMESANAN TAMU)
     ======================================================================== */
  function renderQrSelfOrder(container, tenant, role, readOnly, onMutate) {
    const d = ensureData(tenant);
    const tables = d.cafe_tables || [];
    const menus = (d.cafe_menus || []).filter((m) => m.available !== false);
    if (!VIEW_STATE.qrTableId && tables[0]) VIEW_STATE.qrTableId = tables[0].id;
    const activeTable = tables.find((t) => t.id === VIEW_STATE.qrTableId) || tables[0];
    const origin = (typeof window !== 'undefined' && window.location && window.location.origin) || 'https://mdigi.my.id';
    const tableUrl = activeTable ? `${origin}/s/${encodeURIComponent(tenant.subdomain || 'kopisenja')}?meja=${encodeURIComponent(activeTable.code)}` : origin;
    const qrTotals = computeCartTotals(VIEW_STATE.qrCart, d.cafe_config, 0);

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Generator & Cetak Kartu QR Meja -->
        <div class="lg:col-span-5 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h2 class="text-lg font-bold text-slate-900 dark:text-slate-100">Kartu QR Self-Order Meja</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">Tempel QR di setiap meja agar pelanggan bisa scan, pilih menu sendiri, dan pesanan langsung masuk ke Layar Dapur (KDS).</p>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Pilih Meja</label>
            <select id="cr-qr-table-sel" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
              ${tables.map((t) => `<option value="${esc(t.id)}" ${activeTable && activeTable.id === t.id ? 'selected' : ''}>${esc(t.name)} (${esc(t.code)} · ${esc(t.zone)})</option>`).join('')}
            </select>
          </div>

          <div class="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-3">
            <div class="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Scan Untuk Pesan Menu</div>
            <div class="text-lg font-extrabold text-slate-900 dark:text-white">${esc(tenant.name)}</div>
            <div class="text-sm font-bold text-slate-700 dark:text-slate-300">${activeTable ? esc(activeTable.name) + ' (' + esc(activeTable.code) + ')' : 'Meja'}</div>
            <div id="cr-table-qr-canvas" class="mx-auto w-44 h-44 bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-center"></div>
            <div class="text-[11px] font-mono text-slate-500 break-all">${esc(tableUrl)}</div>
          </div>

          <button type="button" id="cr-print-qr-card" class="w-full px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-90">Cetak Kartu QR Meja (A5 / Akrilik)</button>
        </div>

        <!-- Simulasi Live Pemesanan Mandiri Pelanggan -->
        <div class="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div class="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 class="text-base font-bold text-slate-900 dark:text-slate-100">Pratinjau &amp; Uji Pesanan Mandiri (${activeTable ? esc(activeTable.name) : '-'})</h3>
              <p class="text-xs text-slate-500 dark:text-slate-400">Uji coba langsung alur pelanggan pesan dari HP meja hingga otomatis tampil di Layar Dapur &amp; Open Bill.</p>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            ${menus.slice(0, 8).map((m) => `
              <div class="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">${esc(m.name)}</div>
                  <div class="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">${rp(m.price)}</div>
                </div>
                <button type="button" data-qr-add="${esc(m.id)}" ${readOnly ? 'disabled' : ''} class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 disabled:opacity-40">+ Pilih</button>
              </div>
            `).join('')}
          </div>

          <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input id="cr-qr-guest" type="text" value="${esc(VIEW_STATE.qrCustomerName)}" placeholder="Nama Anda (contoh: Budi)" class="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100" />
              <input id="cr-qr-note" type="text" value="${esc(VIEW_STATE.qrCustomerNote)}" placeholder="Catatan pesanan (less sugar, dll)" class="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100" />
            </div>
            ${VIEW_STATE.qrCart.length ? `
              <div class="space-y-1.5 text-xs">
                ${VIEW_STATE.qrCart.map((it, idx) => `
                  <div class="flex items-center justify-between">
                    <span>${it.qty}× ${esc(it.name)}</span>
                    <div class="flex items-center gap-2">
                      <span class="font-semibold tabular-nums">${rp(safeNum(it.unit_price) * it.qty)}</span>
                      <button type="button" data-qr-rem="${idx}" class="text-rose-600 font-bold">×</button>
                    </div>
                  </div>
                `).join('')}
                <div class="flex justify-between font-extrabold text-sm pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span>Estimasi Total (termasuk PB1/Service)</span>
                  <span class="tabular-nums">${rp(qrTotals.total)}</span>
                </div>
              </div>
            ` : '<div class="text-xs text-slate-400">Pilih minimal 1 menu di atas untuk mengirim pesanan ke dapur.</div>'}

            <button type="button" id="cr-qr-submit" ${!VIEW_STATE.qrCart.length || readOnly ? 'disabled' : ''} class="w-full px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40">
              Kirim Pesanan Meja ke Layar Dapur (KDS)
            </button>
          </div>
        </div>
      </div>
    `;

    // Render QR Code via existing QRISUtil / QRCode helper
    const qrTarget = container.querySelector('#cr-table-qr-canvas');
    if (qrTarget) {
      if (global.QRISUtil && typeof global.QRISUtil.renderToElement === 'function') {
        global.QRISUtil.renderToElement(qrTarget, tableUrl, 152);
      } else if (typeof global.QRCode === 'function') {
        qrTarget.innerHTML = '';
        new global.QRCode(qrTarget, { text: tableUrl, width: 152, height: 152 });
      } else {
        qrTarget.innerHTML = '<div class="text-[11px] text-slate-400">QR siap dicetak</div>';
      }
    }

    const sel = container.querySelector('#cr-qr-table-sel');
    if (sel) sel.addEventListener('change', () => { VIEW_STATE.qrTableId = sel.value; renderQrSelfOrder(container, tenant, role, readOnly, onMutate); });
    const gIn = container.querySelector('#cr-qr-guest');
    if (gIn) gIn.addEventListener('input', () => { VIEW_STATE.qrCustomerName = gIn.value; });
    const nIn = container.querySelector('#cr-qr-note');
    if (nIn) nIn.addEventListener('input', () => { VIEW_STATE.qrCustomerNote = nIn.value; });

    container.querySelectorAll('[data-qr-add]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = menus.find((x) => x.id === b.getAttribute('data-qr-add'));
        if (!m) return;
        const ex = VIEW_STATE.qrCart.find((c) => c.menu_id === m.id);
        if (ex) ex.qty += 1;
        else VIEW_STATE.qrCart.push({ uid: genId('qi'), menu_id: m.id, name: m.name, station: m.station || 'Dapur', cost: safeNum(m.cost), base_price: safeNum(m.price), unit_price: safeNum(m.price), qty: 1, modifiers: [], note: '' });
        renderQrSelfOrder(container, tenant, role, readOnly, onMutate);
      });
    });

    container.querySelectorAll('[data-qr-rem]').forEach((b) => {
      b.addEventListener('click', () => {
        VIEW_STATE.qrCart.splice(Number(b.getAttribute('data-qr-rem')), 1);
        renderQrSelfOrder(container, tenant, role, readOnly, onMutate);
      });
    });

    const submitBtn = container.querySelector('#cr-qr-submit');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        if (!VIEW_STATE.qrCart.length || !activeTable) return;
        const itemsCopy = JSON.parse(JSON.stringify(VIEW_STATE.qrCart));
        if (VIEW_STATE.qrCustomerNote.trim() && itemsCopy[0]) {
          itemsCopy[0].note = VIEW_STATE.qrCustomerNote.trim();
        }
        const calc = computeCartTotals(itemsCopy, d.cafe_config, 0);
        const order = {
          id: genId('ord'),
          order_no: generateOrderNo(d),
          order_date: todayStr(),
          order_time: nowTimeStr(),
          order_type: 'Dine-In',
          table_id: activeTable.id,
          table_name: activeTable.name,
          customer_name: VIEW_STATE.qrCustomerName.trim() || `Tamu ${activeTable.name}`,
          customer_wa: '',
          items: itemsCopy,
          subtotal: calc.subtotal,
          discount: 0,
          service_fee: calc.serviceFee,
          tax_amount: calc.taxAmount,
          total: calc.total,
          cost_total: calc.costTotal,
          profit: calc.profit,
          split_ways: 1,
          payment_status: 'belum',
          payment_method: '',
          kds_status: 'Menunggu',
          source: 'qr_self_order',
          cashflow_logged: false,
        };
        deductIngredients(d, order.items);
        d.cafe_orders.unshift(order);
        syncTableState(d, activeTable.id, order);
        saveTenant(tenant);
        VIEW_STATE.qrCart = [];
        VIEW_STATE.qrCustomerName = '';
        VIEW_STATE.qrCustomerNote = '';
        if (global.UI && typeof global.UI.toast === 'function') {
          global.UI.toast(`Pesanan QR Self-Order ${order.order_no} dari ${activeTable.name} masuk ke Layar Dapur!`, 'success');
        }
        if (onMutate) onMutate();
      });
    }

    const printCardBtn = container.querySelector('#cr-print-qr-card');
    if (printCardBtn && global.UI && typeof global.UI.openPrintModal === 'function') {
      printCardBtn.addEventListener('click', () => {
        const qrInner = qrTarget ? qrTarget.innerHTML : '';
        global.UI.openPrintModal({
          title: `Kartu QR Meja ${activeTable ? activeTable.name : ''}`,
          paper: 'A5',
          html: `
            <div style="text-align:center;padding:24px;border:2px solid #0f172a;border-radius:18px;font-family:system-ui,sans-serif;">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.12em;color:#059669;text-transform:uppercase;">Self-Order Menu Digital</div>
              <h1 style="font-size:24px;font-weight:800;margin:8px 0 4px;color:#0f172a;">${esc(tenant.name)}</h1>
              <div style="font-size:18px;font-weight:700;color:#334155;margin-bottom:16px;">${activeTable ? esc(activeTable.name) + ' · ' + esc(activeTable.zone) : ''}</div>
              <div style="display:inline-block;padding:12px;background:#fff;border:1px solid #cbd5e1;border-radius:14px;">${qrInner}</div>
              <p style="font-size:12px;color:#475569;margin-top:16px;">Scan QR dengan kamera HP untuk melihat menu, memilih topping, dan memesan langsung dari meja Anda.</p>
              ${d.cafe_config.wifi_name ? `<div style="margin-top:12px;font-size:12px;color:#0f172a;">WiFi: <strong>${esc(d.cafe_config.wifi_name)}</strong> · Password: <strong>${esc(d.cafe_config.wifi_pass || '-')}</strong></div>` : ''}
            </div>
          `,
        });
      });
    }
  }

  /* ========================================================================
     6. MENU, RESEP & STOK BAHAN BAKU DAPUR
     ======================================================================== */
  function renderMenuAndIngredients(container, tenant, role, readOnly, onMutate) {
    const d = ensureData(tenant);
    const menus = d.cafe_menus || [];
    const ings = d.cafe_ingredients || [];

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-slate-100">Menu F&amp;B, Resep &amp; Stok Bahan Baku</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Kelola daftar menu cafe/resto beserta pemotongan stok bahan baku otomatis.</p>
          </div>
          <div class="flex items-center gap-2">
            <div class="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button type="button" data-msub="menu" class="px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${VIEW_STATE.menuSubTab === 'menu' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}">Daftar Menu (${menus.length})</button>
              <button type="button" data-msub="bahan" class="px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${VIEW_STATE.menuSubTab === 'bahan' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}">Stok Bahan Baku (${ings.length})</button>
            </div>
            ${!readOnly ? `<button type="button" id="cr-add-entry-btn" class="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap">${VIEW_STATE.menuSubTab === 'menu' ? '+ Menu Baru' : '+ Bahan Baku'}</button>` : ''}
          </div>
        </div>

        ${VIEW_STATE.menuSubTab === 'menu' ? `
          <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th class="py-2 pr-3 font-semibold">Menu</th>
                  <th class="py-2 px-3 font-semibold">Kategori · Stasiun</th>
                  <th class="py-2 px-3 font-semibold text-right">HPP / Modal</th>
                  <th class="py-2 px-3 font-semibold text-right">Harga Jual</th>
                  <th class="py-2 px-3 font-semibold text-right">Margin</th>
                  <th class="py-2 px-3 font-semibold">Status</th>
                  <th class="py-2 pl-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${menus.map((m) => {
                  const margin = safeNum(m.price) - safeNum(m.cost);
                  return `
                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td class="py-2.5 pr-3 font-bold text-slate-900 dark:text-slate-100">${esc(m.name)}</td>
                      <td class="py-2.5 px-3 text-slate-600 dark:text-slate-300">${esc(m.category)} · ${esc(m.station || 'Dapur')}</td>
                      <td class="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">${rp(m.cost)}</td>
                      <td class="py-2.5 px-3 text-right font-bold tabular-nums text-slate-900 dark:text-slate-100">${rp(m.price)}</td>
                      <td class="py-2.5 px-3 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">${rp(margin)}</td>
                      <td class="py-2.5 px-3 font-semibold ${m.available === false ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'}">${m.available === false ? 'Habis' : 'Tersedia'}</td>
                      <td class="py-2.5 pl-3 text-right whitespace-nowrap">
                        <button type="button" data-toggle-menu="${esc(m.id)}" ${readOnly ? 'disabled' : ''} class="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 disabled:opacity-40">${m.available === false ? 'Aktifkan' : 'Set Habis'}</button>
                        <button type="button" data-del-menu="${esc(m.id)}" ${readOnly ? 'disabled' : ''} class="ml-1 px-2 py-1 rounded border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-rose-600 disabled:opacity-40">Hapus</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th class="py-2 pr-3 font-semibold">Bahan Baku</th>
                  <th class="py-2 px-3 font-semibold text-right">Stok Saat Ini</th>
                  <th class="py-2 px-3 font-semibold text-right">Batas Minimum</th>
                  <th class="py-2 px-3 font-semibold text-right">Harga Beli / Satuan</th>
                  <th class="py-2 px-3 font-semibold">Status</th>
                  <th class="py-2 pl-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${ings.map((ing) => {
                  const low = safeNum(ing.stock) <= safeNum(ing.min_stock, 5);
                  return `
                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td class="py-2.5 pr-3 font-bold text-slate-900 dark:text-slate-100">${esc(ing.name)}</td>
                      <td class="py-2.5 px-3 text-right font-bold tabular-nums ${low ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}">${ing.stock} ${esc(ing.unit)}</td>
                      <td class="py-2.5 px-3 text-right tabular-nums text-slate-500">${ing.min_stock} ${esc(ing.unit)}</td>
                      <td class="py-2.5 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">${rp(ing.unit_cost)}</td>
                      <td class="py-2.5 px-3 font-semibold ${low ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}">${low ? 'Perlu Restok' : 'Aman'}</td>
                      <td class="py-2.5 pl-3 text-right whitespace-nowrap">
                        <button type="button" data-restock-ing="${esc(ing.id)}" ${readOnly ? 'disabled' : ''} class="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold disabled:opacity-40">+ Restok</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    container.querySelectorAll('[data-msub]').forEach((b) => {
      b.addEventListener('click', () => {
        VIEW_STATE.menuSubTab = b.getAttribute('data-msub');
        renderMenuAndIngredients(container, tenant, role, readOnly, onMutate);
      });
    });

    container.querySelectorAll('[data-toggle-menu]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = menus.find((x) => x.id === b.getAttribute('data-toggle-menu'));
        if (!m) return;
        m.available = m.available === false ? true : false;
        saveTenant(tenant);
        if (onMutate) onMutate();
      });
    });

    container.querySelectorAll('[data-del-menu]').forEach((b) => {
      b.addEventListener('click', () => {
        d.cafe_menus = menus.filter((x) => x.id !== b.getAttribute('data-del-menu'));
        saveTenant(tenant);
        if (global.UI && typeof global.UI.toast === 'function') global.UI.toast('Menu dihapus.', 'info');
        if (onMutate) onMutate();
      });
    });

    container.querySelectorAll('[data-restock-ing]').forEach((b) => {
      b.addEventListener('click', () => {
        const ing = ings.find((x) => x.id === b.getAttribute('data-restock-ing'));
        if (!ing || !global.UI || typeof global.UI.openModal !== 'function') return;
        global.UI.openModal({
          title: `Restok Bahan: ${ing.name}`,
          size: 'sm',
          bodyHtml: `
            <form id="cr-restock-form" class="space-y-3">
              <div>
                <label class="block text-xs font-semibold mb-1">Jumlah Tambahan (${esc(ing.unit)})</label>
                <input name="add_qty" type="number" min="1" step="any" value="1000" required class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 tabular-nums" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Total Biaya Belanja (Rp, catat ke BKU)</label>
                <input name="expense" type="number" min="0" value="${Math.round(safeNum(ing.unit_cost) * 100)}" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 tabular-nums" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" data-close-modal class="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-600">Batal</button>
                <button type="submit" class="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white">Simpan Restok</button>
              </div>
            </form>
          `,
        });
        const form = document.getElementById('cr-restock-form');
        if (form) {
          form.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(form);
            const addQty = safeNum(fd.get('add_qty'), 0);
            const exp = safeNum(fd.get('expense'), 0);
            ing.stock = Number((safeNum(ing.stock) + addQty).toFixed(2));
            if (exp > 0) {
              if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
              tenant.cashflow.unshift({
                id: genId('cf-ing'),
                date: todayStr(),
                type: 'out',
                category: 'Belanja Bahan Baku Dapur',
                description: `Restok ${ing.name} (+${addQty} ${ing.unit})`,
                amount: exp,
                method: 'Tunai',
              });
            }
            saveTenant(tenant);
            global.UI.closeModal();
            global.UI.toast(`Stok ${ing.name} ditambah +${addQty} ${ing.unit}.`, 'success');
            if (onMutate) onMutate();
          });
        }
      });
    });

    const addBtn = container.querySelector('#cr-add-entry-btn');
    if (addBtn && global.UI && typeof global.UI.openModal === 'function') {
      addBtn.addEventListener('click', () => {
        if (VIEW_STATE.menuSubTab === 'menu') {
          global.UI.openModal({
            title: 'Tambah Menu F&B Baru',
            size: 'md',
            bodyHtml: `
              <form id="cr-add-menu-form" class="space-y-3">
                <div>
                  <label class="block text-xs font-semibold mb-1">Nama Menu *</label>
                  <input name="name" required placeholder="Contoh: Es Kopi Susu Gula Aren" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold mb-1">Kategori</label>
                    <select name="category" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900">
                      ${DEFAULT_CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold mb-1">Stasiun KDS</label>
                    <select name="station" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900">
                      <option value="Bar Kopi">Bar Kopi</option>
                      <option value="Dapur">Dapur</option>
                    </select>
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold mb-1">Harga Modal / HPP (Rp)</label>
                    <input name="cost" type="number" min="0" value="10000" required class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 tabular-nums" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold mb-1">Harga Jual (Rp)</label>
                    <input name="price" type="number" min="0" value="25000" required class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 tabular-nums" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" data-close-modal class="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-600">Batal</button>
                  <button type="submit" class="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white">Simpan Menu</button>
                </div>
              </form>
            `,
          });
          const f = document.getElementById('cr-add-menu-form');
          if (f) {
            f.addEventListener('submit', (ev) => {
              ev.preventDefault();
              const fd = new FormData(f);
              d.cafe_menus.push({
                id: genId('mnu'),
                name: String(fd.get('name') || '').trim(),
                category: String(fd.get('category') || 'Kopi & Espresso'),
                station: String(fd.get('station') || 'Bar Kopi'),
                cost: safeNum(fd.get('cost'), 0),
                price: safeNum(fd.get('price'), 0),
                available: true,
                recipe: [],
              });
              saveTenant(tenant);
              global.UI.closeModal();
              global.UI.toast('Menu baru berhasil ditambahkan.', 'success');
              if (onMutate) onMutate();
            });
          }
        } else {
          global.UI.openModal({
            title: 'Tambah Bahan Baku Dapur',
            size: 'sm',
            bodyHtml: `
              <form id="cr-add-ing-form" class="space-y-3">
                <div>
                  <label class="block text-xs font-semibold mb-1">Nama Bahan Baku *</label>
                  <input name="name" required placeholder="Contoh: Sirup Vanilla" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold mb-1">Stok Awal</label>
                    <input name="stock" type="number" min="0" value="1000" required class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 tabular-nums" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold mb-1">Satuan</label>
                    <input name="unit" value="ml" required class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold mb-1">Batas Minimum</label>
                    <input name="min_stock" type="number" min="0" value="250" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 tabular-nums" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold mb-1">Harga / Satuan (Rp)</label>
                    <input name="unit_cost" type="number" min="0" value="120" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 tabular-nums" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" data-close-modal class="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-600">Batal</button>
                  <button type="submit" class="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white">Simpan Bahan</button>
                </div>
              </form>
            `,
          });
          const f = document.getElementById('cr-add-ing-form');
          if (f) {
            f.addEventListener('submit', (ev) => {
              ev.preventDefault();
              const fd = new FormData(f);
              d.cafe_ingredients.push({
                id: genId('ing'),
                name: String(fd.get('name') || '').trim(),
                stock: safeNum(fd.get('stock'), 0),
                unit: String(fd.get('unit') || 'gram').trim(),
                min_stock: safeNum(fd.get('min_stock'), 100),
                unit_cost: safeNum(fd.get('unit_cost'), 0),
              });
              saveTenant(tenant);
              global.UI.closeModal();
              global.UI.toast('Bahan baku berhasil ditambahkan.', 'success');
              if (onMutate) onMutate();
            });
          }
        }
      });
    }
  }

  /* ========================================================================
     7. PENGATURAN CAFE & RESTO (PB1, SERVICE CHARGE, WIFI STRUK)
     ======================================================================== */
  function renderSettings(container, tenant, opts) {
    const d = ensureData(tenant);
    const cfg = d.cafe_config;
    const readOnly = Boolean(opts && opts.readOnly);
    const onMutate = opts && opts.onMutate;

    container.innerHTML = `
      <div class="space-y-6">
        <div class="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 class="text-base font-bold text-slate-900 dark:text-slate-100 mb-1">Pengaturan Pajak Restoran (PB1), Service Charge &amp; WiFi Struk</h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 mb-4">Konfigurasi biaya otomatis pada Kasir POS dan informasi WiFi pada struk pelanggan.</p>
          <form id="cr-cfg-form" class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label class="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              <span class="font-semibold text-slate-800 dark:text-slate-200">Aktifkan Pajak Restoran (PB1)</span>
              <input type="checkbox" name="pb1_enabled" ${cfg.pb1_enabled ? 'checked' : ''} ${readOnly ? 'disabled' : ''} class="rounded text-emerald-600" />
            </label>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Tarif PB1 (%)</label>
              <input type="number" name="pb1_pct" min="0" max="25" step="0.5" value="${safeNum(cfg.pb1_pct, 10)}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
            </div>
            <label class="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              <span class="font-semibold text-slate-800 dark:text-slate-200">Aktifkan Service Charge</span>
              <input type="checkbox" name="service_enabled" ${cfg.service_enabled ? 'checked' : ''} ${readOnly ? 'disabled' : ''} class="rounded text-emerald-600" />
            </label>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Tarif Service Charge (%)</label>
              <input type="number" name="service_pct" min="0" max="20" step="0.5" value="${safeNum(cfg.service_pct, 5)}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Nama WiFi Pelanggan (tampil di Struk &amp; QR)</label>
              <input type="text" name="wifi_name" value="${esc(cfg.wifi_name || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Password WiFi Pelanggan</label>
              <input type="text" name="wifi_pass" value="${esc(cfg.wifi_pass || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            ${!readOnly ? '<div class="md:col-span-2 flex justify-end"><button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Simpan Pengaturan F&amp;B</button></div>' : ''}
          </form>
        </div>
        <div id="cr-shared-settings"></div>
      </div>
    `;

    const form = container.querySelector('#cr-cfg-form');
    if (form && !readOnly) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        cfg.pb1_enabled = fd.get('pb1_enabled') === 'on';
        cfg.pb1_pct = safeNum(fd.get('pb1_pct'), 10);
        cfg.service_enabled = fd.get('service_enabled') === 'on';
        cfg.service_pct = safeNum(fd.get('service_pct'), 5);
        cfg.wifi_name = String(fd.get('wifi_name') || '').trim();
        cfg.wifi_pass = String(fd.get('wifi_pass') || '').trim();
        saveTenant(tenant);
        if (global.UI && typeof global.UI.toast === 'function') global.UI.toast('Pengaturan Cafe & Resto disimpan.', 'success');
        if (onMutate) onMutate();
      });
    }

    const sharedHost = container.querySelector('#cr-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly, onMutate });
    }
  }

  /* ========================================================================
     ENTRYPOINT RENDER
     ======================================================================== */
  function render(container, tenant, optsOrTab, legacyRole, legacyCtx) {
    ensureData(tenant);
    const isOptsObj = optsOrTab && typeof optsOrTab === 'object';
    const role = isOptsObj ? optsOrTab.role || 'owner' : legacyRole || 'owner';
    const rawTab = isOptsObj ? optsOrTab.activeTab : optsOrTab;
    const onMutate = isOptsObj
      ? optsOrTab.onMutate || optsOrTab.onRefresh || (() => render(container, tenant, optsOrTab))
      : (legacyCtx && legacyCtx.rerender) || (() => render(container, tenant, rawTab, role, legacyCtx));
    const readOnly =
      global.API && typeof global.API.hasPermission === 'function'
        ? !global.API.hasPermission('caferesto', role, 'can_edit', tenant)
        : false;
    const allowedTabs = getNavItems(role, tenant).map((n) => n.id);
    const effectiveTab = rawTab && allowedTabs.includes(rawTab) ? rawTab : getDefaultTab(role, tenant);

    if (effectiveTab === 'dashboard') {
      renderDashboard(container, tenant, role, onMutate);
    } else if (effectiveTab === 'pos') {
      renderPos(container, tenant, role, readOnly, onMutate);
    } else if (effectiveTab === 'meja') {
      renderTables(container, tenant, role, readOnly, onMutate);
    } else if (effectiveTab === 'kds') {
      renderKds(container, tenant, role, readOnly, onMutate);
    } else if (effectiveTab === 'qrorder') {
      renderQrSelfOrder(container, tenant, role, readOnly, onMutate);
    } else if (effectiveTab === 'menu') {
      renderMenuAndIngredients(container, tenant, role, readOnly, onMutate);
    } else if (effectiveTab === 'aruskas') {
      global.UI.renderCashflowView(container, tenant, { readOnly, onMutate });
    } else if (effectiveTab === 'pengaturan') {
      renderSettings(container, tenant, { readOnly, onMutate });
    } else {
      renderDashboard(container, tenant, role, onMutate);
    }

    if (typeof global.refreshIcons === 'function') {
      global.refreshIcons();
    }
  }

  global.AppCafeResto = {
    getNavItems,
    getDefaultTab,
    ensureData,
    render,
  };
})(window);
