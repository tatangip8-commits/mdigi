/**
 * ============================================================================
 * mdigi Catering, Bakery PO & Dapur MBG — Jadwal PO & Belanja Bahan (Modul #33)
 * - Jadwal Produksi & Pengiriman PO (5 Tahap: PO Diterima → Belanja → Dimasak → Dikirim → Selesai)
 * - Kalkulator Daftar Belanja Bahan (Shopping List) & HPP otomatis dari Resep
 * - Manajemen DP & Pelunasan QRIS Dinamis 0% + Cetak Surat Jalan A5 & Label Box 58mm
 * - Database Pelanggan/Instansi, Buku Kas Umum (BKU) & WhatsApp 1-klik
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
        global.UI.openWaModal({ phone: phone || '', recipientName: recipientName || 'Pelanggan', title: 'Kirim Konfirmasi PO WhatsApp', message: message || '' });
      }
    },
  };

  const STAGES = ['PO Diterima', 'Belanja', 'Dimasak', 'Dikirim', 'Selesai'];

  const uiState = {
    statusFilter: 'Semua',
    shopDate: 'ALL_ACTIVE',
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
    if (!d.cat_config) d.cat_config = { kitchen_lead: 'Kepala Dapur', default_dp_pct: 50, wa_footer: 'Pesanan PO Anda telah tercatat di jadwal dapur kami.' };
    if (!Array.isArray(d.cat_menus)) d.cat_menus = [];
    if (!Array.isArray(d.cat_orders)) d.cat_orders = [];
    return d;
  }

  function openDeliveryNote(tenant, po) {
    const sisa = Math.max(0, Number(po.total || 0) - Number(po.dp_paid || 0));
    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'CATERING')}</div>
          <div style="font-size:10px;font-weight:700;">LABEL BOX &amp; SURAT JALAN PO</div>
        </div>
        <div><strong>${Utils.escapeHtml(po.po_no)}</strong></div>
        <div>Kirim: <strong>${Utils.formatDate(po.delivery_date)} ${Utils.escapeHtml(po.delivery_time || '')}</strong></div>
        <div>Pemesan: <strong>${Utils.escapeHtml(po.customer_name)}</strong></div>
        <div>Alamat: ${Utils.escapeHtml(po.address || '-')}</div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          <div style="font-weight:700;">${Utils.escapeHtml(po.menu_name)}</div>
          <div style="display:flex;justify-content:space-between;"><span>${po.qty} porsi × ${Utils.formatRp(po.unit_price)}</span><strong>${Utils.formatRp(po.total)}</strong></div>
          ${po.notes ? `<div style="font-size:10px;margin-top:4px;">Catatan: ${Utils.escapeHtml(po.notes)}</div>` : ''}
        </div>
        <div style="display:flex;justify-content:space-between;"><span>Sudah Bayar (DP)</span><span>${Utils.formatRp(po.dp_paid)}</span></div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;"><span>${sisa > 0 ? 'SISA PELUNASAN' : 'STATUS'}</span><span>${sisa > 0 ? Utils.formatRp(sisa) : 'LUNAS'}</span></div>
      </div>`;

    const waMsg = `Halo *${po.customer_name}*,\nKonfirmasi pesanan *${tenant.name}* (${po.po_no}):\n• Menu: ${po.menu_name} (${po.qty} porsi)\n• Jadwal Kirim: *${Utils.formatDate(po.delivery_date)} jam ${po.delivery_time}*\n• Status Dapur: *${po.status}*\n• Total: ${Utils.formatRp(po.total)} | Sudah bayar: ${Utils.formatRp(po.dp_paid)}${sisa > 0 ? `\n• Sisa pelunasan: *${Utils.formatRp(sisa)}*` : ' (*LUNAS*)'}`;
    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Surat Jalan ${po.po_no}`,
        paper: '58mm',
        html58,
        htmlA5: html58,
        tenant,
        waPhone: po.phone_wa || '',
        waName: po.customer_name,
        waSummary: waMsg,
      });
    }
  }

  function getNavItems(role) {
    if (role === 'dapur') {
      return [
        { id: 'dashboard', label: 'Dashboard Dapur', icon: 'layout-dashboard' },
        { id: 'orders', label: 'Jadwal PO & Kirim', icon: 'calendar-clock' },
        { id: 'belanja', label: 'Daftar Belanja Bahan', icon: 'shopping-basket' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard Dapur', icon: 'layout-dashboard' },
      { id: 'orders', label: 'Jadwal PO & Kirim', icon: 'calendar-clock' },
      { id: 'belanja', label: 'Daftar Belanja Bahan', icon: 'shopping-basket' },
      { id: 'menu', label: 'Menu, Resep & HPP', icon: 'utensils' },
      { id: 'pelanggan', label: 'Pelanggan & Instansi', icon: 'users' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan Dapur', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'owner';
    const rerender = typeof opts.onMutate === 'function' ? opts.onMutate : typeof opts.onRefresh === 'function' ? opts.onRefresh : () => {};
    const activeTab = opts.activeTab || 'dashboard';
    const d = ensureData(tenant);

    if (activeTab === 'aruskas') { UI.renderCashflowView(container, tenant, { readOnly: role === 'dapur', onMutate: rerender }); return; }
    if (activeTab === 'orders') { renderOrders(container, tenant, d, rerender, role); return; }
    if (activeTab === 'belanja') { renderBelanja(container, tenant, d); return; }
    if (activeTab === 'menu') { renderMenu(container, tenant, d, rerender); return; }
    if (activeTab === 'pelanggan') { renderPelanggan(container, tenant, d); return; }
    if (activeTab === 'pengaturan') { renderPengaturan(container, tenant, d, rerender); return; }
    renderDashboard(container, tenant, d, rerender);
  }

  function renderDashboard(container, tenant, d, rerender) {
    const today = Utils.todayISO();
    const activePO = d.cat_orders.filter((o) => o.status !== 'Selesai');
    const todayPorsi = d.cat_orders.filter((o) => o.delivery_date === today).reduce((s, o) => s + Number(o.qty || 0), 0);
    const totalOmzet = d.cat_orders.reduce((s, o) => s + Number(o.total || 0), 0);
    const totalSisa = d.cat_orders.reduce((s, o) => s + Math.max(0, Number(o.total || 0) - Number(o.dp_paid || 0)), 0);
    const estHpp = d.cat_orders.reduce((s, o) => {
      const m = d.cat_menus.find((x) => x.id === o.menu_id);
      return s + Number(o.qty || 0) * Number(m ? m.hpp : 0);
    }, 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Dashboard Catering, Bakery PO &amp; Dapur</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(tenant.name)} • Kepala Dapur: ${Utils.escapeHtml(d.cat_config.kitchen_lead || '-')}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="cat-add-po" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
              <i data-lucide="plus" class="w-4 h-4"></i> Input Pesanan PO Baru
            </button>
            <button type="button" id="cat-go-shop" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap">
              <i data-lucide="shopping-basket" class="w-4 h-4"></i> Kalkulator Belanja Bahan
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Pesanan PO Aktif</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-amber-700 mt-2 tabular-nums">${activePO.length} PO</div>
            <div class="text-[11px] text-slate-500 mt-1">${todayPorsi} porsi/box kirim hari ini</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Total Nilai PO</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(totalOmzet)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Est. Margin Laba: <strong class="text-emerald-700">${Utils.formatRp(Math.max(0, totalOmzet - estHpp))}</strong></div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Sisa Pelunasan (Piutang)</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-rose-600 mt-2 tabular-nums">${Utils.formatRp(totalSisa)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Tagih pelunasan sebelum kirim</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Estimasi Modal Bahan (HPP)</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(estHpp)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Otomatis dari resep menu</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Jadwal Produksi &amp; Kirim Terdekat</h2>
            <div class="space-y-2.5 text-xs">
              ${activePO.slice(0, 5).map((o) => `
                <div class="p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div class="font-mono font-bold text-amber-700">${Utils.formatDate(o.delivery_date)} ${Utils.escapeHtml(o.delivery_time)} • ${Utils.escapeHtml(o.po_no)}</div>
                    <div class="font-bold text-slate-900">${Utils.escapeHtml(o.customer_name)} — ${Utils.escapeHtml(o.menu_name)} (${o.qty} porsi)</div>
                    <div class="text-[11px] text-slate-500">${Utils.escapeHtml(o.address || '-')}</div>
                  </div>
                  <div class="font-bold text-emerald-700 whitespace-nowrap">${Utils.escapeHtml(o.status)}</div>
                </div>`).join('') || '<div class="py-6 text-center text-slate-400">Belum ada jadwal PO aktif.</div>'}
            </div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Omzet per Paket Menu</h2>
            <div class="h-56"><canvas id="cat-menu-chart"></canvas></div>
          </div>
        </div>
      </div>`;

    container.querySelector('#cat-add-po')?.addEventListener('click', () => openAddOrderModal(tenant, d, rerender));
    container.querySelector('#cat-go-shop')?.addEventListener('click', () => renderBelanja(container, tenant, d));

    if (global.Chart) {
      if (activeChart) { try { activeChart.destroy(); } catch (_) {} activeChart = null; }
      const canvas = container.querySelector('#cat-menu-chart');
      if (canvas) {
        activeChart = new global.Chart(canvas.getContext('2d'), {
          type: 'doughnut',
          data: {
            labels: d.cat_menus.map((m) => m.name.slice(0, 22)),
            datasets: [{ data: d.cat_menus.map((m) => d.cat_orders.filter((o) => o.menu_id === m.id).reduce((s, o) => s + Number(o.total || 0), 0)), backgroundColor: ['#d97706', '#059669', '#0284c7', '#7c3aed'] }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } } },
        });
      }
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddOrderModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Input Pesanan Pre-Order (PO) Catering</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="cat-po-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label class="block font-bold text-slate-700 mb-1">Nama Pemesan / Instansi</label><input name="customer_name" required placeholder="PT Maju / Ibu Ani" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">No. WhatsApp</label><input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div><label class="block font-bold text-slate-700 mb-1">Tanggal Kirim</label><input name="delivery_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">Jam Kirim / Acara</label><input name="delivery_time" type="time" required value="11:00" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div class="sm:col-span-2"><label class="block font-bold text-slate-700 mb-1">Pilih Paket Menu</label><select name="menu_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">${d.cat_menus.map((m) => `<option value="${Utils.escapeHtml(m.id)}">${Utils.escapeHtml(m.name)} (${Utils.formatRp(m.price)})</option>`).join('')}</select></div>
            <div><label class="block font-bold text-slate-700 mb-1">Jumlah Porsi/Box</label><input name="qty" type="number" min="1" required value="50" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold" /></div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label class="block font-bold text-slate-700 mb-1">DP Dibayar Sekarang (Rp)</label><input name="dp_paid" type="number" min="0" value="500000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">Alamat Pengiriman</label><input name="address" required placeholder="Jl. Merdeka No. 10" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          </div>
          <div><label class="block font-bold text-slate-700 mb-1">Catatan Dapur (Pedas / Alergi / Stiker)</label><input name="notes" placeholder="Sambal dipisah, 5 box tanpa pedas" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold">Simpan PO &amp; Cetak Surat Jalan</button>
          </div>
        </form>
      </div>`);
    document.getElementById('cat-po-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const menu = d.cat_menus.find((m) => m.id === fd.get('menu_id')) || d.cat_menus[0];
      if (!menu) return;
      const qty = Number(fd.get('qty') || 1);
      const total = qty * Number(menu.price || 0);
      const dpPaid = Math.min(total, Number(fd.get('dp_paid') || 0));
      const poNo = 'PO-' + new Date().getFullYear() + '-' + String(d.cat_orders.length + 1).padStart(3, '0');
      const po = {
        id: 'po-' + Date.now(),
        po_no: poNo,
        delivery_date: String(fd.get('delivery_date') || Utils.todayISO()),
        delivery_time: String(fd.get('delivery_time') || '11:00'),
        customer_name: String(fd.get('customer_name') || '').trim(),
        phone_wa: String(fd.get('phone_wa') || '').trim(),
        address: String(fd.get('address') || '').trim(),
        menu_id: menu.id,
        menu_name: menu.name,
        qty,
        unit_price: Number(menu.price || 0),
        total,
        dp_paid: dpPaid,
        status: 'PO Diterima',
        notes: String(fd.get('notes') || '').trim(),
      };
      d.cat_orders.unshift(po);
      saveData(tenant.id, d);
      if (dpPaid > 0) {
        appendCashflow(tenant.id, { date: Utils.todayISO(), type: 'in', category: 'DP / Pelunasan PO Catering', amount: dpPaid, description: `DP ${poNo} — ${po.customer_name} (${qty} ${menu.name})`, ref: poNo });
      }
      UI.closeModal();
      UI.toast(`Pesanan ${poNo} tersimpan!`, 'success');
      rerender();
      openDeliveryNote(tenant, po);
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderOrders(container, tenant, d, rerender, role) {
    const list = [...d.cat_orders]
      .filter((o) => uiState.statusFilter === 'Semua' || o.status === uiState.statusFilter)
      .sort((a, b) => String(a.delivery_date).localeCompare(String(b.delivery_date)));

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Papan Jadwal Pre-Order (PO) &amp; Pengiriman</h1>
            <p class="text-xs text-slate-500 mt-0.5">Pantau progres 5 tahap dapur, terima pelunasan QRIS 0% &amp; cetak Surat Jalan / Label Box 58mm.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <select id="cat-ord-filter" class="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-bold">
              <option value="Semua">Semua Tahap</option>
              ${STAGES.map((st) => `<option value="${st}" ${uiState.statusFilter === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
            <button type="button" id="cat-ord-add" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold whitespace-nowrap">+ Input PO Baru</button>
          </div>
        </div>

        <div class="space-y-3">
          ${list.map((o) => {
            const sisa = Math.max(0, Number(o.total) - Number(o.dp_paid));
            const idx = STAGES.indexOf(o.status);
            const nextStage = idx >= 0 && idx < STAGES.length - 1 ? STAGES[idx + 1] : null;
            return `
              <div class="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono font-bold text-amber-700">${Utils.escapeHtml(o.po_no)}</span>
                    <span class="font-bold text-slate-800">Kirim: ${Utils.formatDate(o.delivery_date)} ${Utils.escapeHtml(o.delivery_time)}</span>
                    <span class="font-bold text-emerald-700">• ${Utils.escapeHtml(o.status)}</span>
                  </div>
                  <div class="font-display font-bold text-sm text-slate-900">${Utils.escapeHtml(o.customer_name)} — ${Utils.escapeHtml(o.menu_name)} (${o.qty} porsi)</div>
                  <div class="text-slate-600">${Utils.escapeHtml(o.address || '-')}${o.notes ? ' • Catatan: ' + Utils.escapeHtml(o.notes) : ''}</div>
                  <div class="font-mono text-[11px]">Total: <strong>${Utils.formatRp(o.total)}</strong> | DP/Masuk: <strong class="text-emerald-700">${Utils.formatRp(o.dp_paid)}</strong> | Sisa: <strong class="${sisa > 0 ? 'text-rose-600' : 'text-emerald-700'}">${sisa > 0 ? Utils.formatRp(sisa) : 'LUNAS'}</strong></div>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  ${nextStage ? `<button type="button" data-po-next="${Utils.escapeHtml(o.id)}" class="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold whitespace-nowrap">→ ${Utils.escapeHtml(nextStage)}</button>` : ''}
                  ${sisa > 0 && role === 'owner' ? `<button type="button" data-po-pay="${Utils.escapeHtml(o.id)}" class="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap">Lunasi (${Utils.formatRp(sisa)})</button>` : ''}
                  <button type="button" data-po-print="${Utils.escapeHtml(o.id)}" class="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold whitespace-nowrap">Surat Jalan</button>
                  <button type="button" data-po-wa="${Utils.escapeHtml(o.id)}" class="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold whitespace-nowrap">WA</button>
                </div>
              </div>`;
          }).join('') || '<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Tidak ada pesanan PO pada filter ini.</div>'}
        </div>
      </div>`;

    container.querySelector('#cat-ord-filter')?.addEventListener('change', (e) => { uiState.statusFilter = e.target.value; renderOrders(container, tenant, d, rerender, role); });
    container.querySelector('#cat-ord-add')?.addEventListener('click', () => openAddOrderModal(tenant, d, rerender));
    container.querySelectorAll('[data-po-next]').forEach((b) => b.addEventListener('click', () => {
      const po = d.cat_orders.find((x) => x.id === b.dataset.poNext);
      if (!po) return;
      const idx = STAGES.indexOf(po.status);
      if (idx < STAGES.length - 1) {
        po.status = STAGES[idx + 1];
        saveData(tenant.id, d);
        UI.toast(`${po.po_no} diperbarui ke tahap "${po.status}".`, 'success');
        rerender();
      }
    }));
    container.querySelectorAll('[data-po-pay]').forEach((b) => b.addEventListener('click', () => {
      const po = d.cat_orders.find((x) => x.id === b.dataset.poPay);
      if (!po) return;
      const sisa = Math.max(0, Number(po.total) - Number(po.dp_paid));
      if (sisa <= 0) return;
      const donePay = () => {
        po.dp_paid = Number(po.total);
        saveData(tenant.id, d);
        appendCashflow(tenant.id, { date: Utils.todayISO(), type: 'in', category: 'DP / Pelunasan PO Catering', amount: sisa, description: `Pelunasan ${po.po_no} — ${po.customer_name}`, ref: po.po_no });
        UI.toast(`${po.po_no} LUNAS & masuk Buku Kas.`, 'success');
        rerender();
      };
      if (global.UI && typeof global.UI.openQrisModal === 'function') {
        global.UI.openQrisModal({ tenant, merchantName: tenant.name, staticQris: (tenant.settings && tenant.settings.qris_static) || '', amount: sisa, title: `Pelunasan ${po.po_no}`, subtitle: po.customer_name, onConfirmPaid: donePay });
      } else {
        donePay();
      }
    }));
    container.querySelectorAll('[data-po-print]').forEach((b) => b.addEventListener('click', () => {
      const po = d.cat_orders.find((x) => x.id === b.dataset.poPrint);
      if (po) openDeliveryNote(tenant, po);
    }));
    container.querySelectorAll('[data-po-wa]').forEach((b) => b.addEventListener('click', () => {
      const po = d.cat_orders.find((x) => x.id === b.dataset.poWa);
      if (!po) return;
      const sisa = Math.max(0, Number(po.total) - Number(po.dp_paid));
      Utils.openWhatsApp(po.phone_wa, `Halo *${po.customer_name}*, update pesanan *${po.po_no}* (${po.qty} ${po.menu_name}) di *${tenant.name}*: status saat ini *${po.status}*, jadwal kirim ${Utils.formatDate(po.delivery_date)} jam ${po.delivery_time}.${sisa > 0 ? ` Sisa pelunasan: *${Utils.formatRp(sisa)}*.` : ' Status bayar: *LUNAS*.'}`, po.customer_name);
    }));
  }

  function renderBelanja(container, tenant, d) {
    const dates = Array.from(new Set(d.cat_orders.filter((o) => o.status !== 'Selesai').map((o) => o.delivery_date))).sort();
    const targetOrders = d.cat_orders.filter((o) => o.status !== 'Selesai' && (uiState.shopDate === 'ALL_ACTIVE' || o.delivery_date === uiState.shopDate));
    const map = {};
    targetOrders.forEach((o) => {
      const m = d.cat_menus.find((x) => x.id === o.menu_id);
      if (!m || !Array.isArray(m.ingredients)) return;
      m.ingredients.forEach((ing) => {
        const key = ing.name + '||' + ing.unit;
        if (!map[key]) map[key] = { name: ing.name, unit: ing.unit, qty: 0, cost: 0 };
        map[key].qty += Number(ing.qty || 0) * Number(o.qty || 0);
        map[key].cost += Number(ing.cost || 0) * Number(o.qty || 0);
      });
    });
    const shoppingList = Object.values(map);
    const totalEstCost = shoppingList.reduce((s, it) => s + it.cost, 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Kalkulator Daftar Belanja Bahan (Shopping List)</h1>
            <p class="text-xs text-slate-500 mt-0.5">Otomatis menjumlahkan takaran resep dari seluruh PO aktif agar belanja pasar pas dan anti kurang bahan.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <select id="cat-shop-date" class="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-bold">
              <option value="ALL_ACTIVE" ${uiState.shopDate === 'ALL_ACTIVE' ? 'selected' : ''}>Semua PO Aktif (${d.cat_orders.filter((o) => o.status !== 'Selesai').length} PO)</option>
              ${dates.map((dt) => `<option value="${dt}" ${uiState.shopDate === dt ? 'selected' : ''}>Kirim Tgl ${Utils.formatDate(dt)}</option>`).join('')}
            </select>
            <button type="button" id="cat-print-shop" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap">Cetak Daftar Belanja</button>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="font-bold text-slate-700">Akumulasi dari ${targetOrders.length} PO (${targetOrders.reduce((s, o) => s + Number(o.qty || 0), 0)} total porsi)</span>
            <span class="font-mono font-extrabold text-amber-700 text-sm">Estimasi Biaya Pasar: ${Utils.formatRp(totalEstCost)}</span>
          </div>
          <table class="w-full text-left text-xs border-collapse">
            <thead><tr class="border-b border-slate-200 text-slate-500"><th class="py-2 pr-3">Nama Bahan Baku / Kemasan</th><th class="py-2 px-2 text-right">Total Kebutuhan</th><th class="py-2 pl-2 text-right">Estimasi Biaya</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${shoppingList.map((it) => `
                <tr>
                  <td class="py-2.5 pr-3 font-bold text-slate-900">${Utils.escapeHtml(it.name)}</td>
                  <td class="py-2.5 px-2 text-right font-mono font-extrabold text-amber-700">${Number(it.qty).toFixed(2).replace(/\.00$/, '')} ${Utils.escapeHtml(it.unit)}</td>
                  <td class="py-2.5 pl-2 text-right font-mono font-bold text-slate-800">${Utils.formatRp(Math.round(it.cost))}</td>
                </tr>`).join('') || '<tr><td colspan="3" class="py-8 text-center text-slate-400">Tidak ada kebutuhan bahan untuk tanggal terpilih.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#cat-shop-date')?.addEventListener('change', (e) => { uiState.shopDate = e.target.value; renderBelanja(container, tenant, d); });
    container.querySelector('#cat-print-shop')?.addEventListener('click', () => {
      const html58 = `<div style="font-family:monospace;font-size:11px;line-height:1.45;"><div style="text-align:center;font-weight:700;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">DAFTAR BELANJA PASAR<br/>${Utils.escapeHtml(tenant.name)}</div>${shoppingList.map((it) => `<div style="display:flex;justify-content:space-between;margin-bottom:3px;"><span>[ ] ${Utils.escapeHtml(it.name)}</span><strong>${Number(it.qty).toFixed(2).replace(/\.00$/, '')} ${Utils.escapeHtml(it.unit)}</strong></div>`).join('')}<div style="border-top:1px dashed #94a3b8;margin-top:6px;padding-top:6px;display:flex;justify-content:space-between;font-weight:700;"><span>EST. BIAYA</span><span>${Utils.formatRp(totalEstCost)}</span></div></div>`;
      if (global.UI && typeof global.UI.openPrintPreview === 'function') {
        global.UI.openPrintPreview({ title: 'Daftar Belanja Bahan', paper: '58mm', html58, htmlA5: html58, tenant, waPhone: (tenant.settings && tenant.settings.admin_wa) || '', waName: 'Tim Belanja', waSummary: `Daftar Belanja ${tenant.name}:\n` + shoppingList.map((it) => `- ${it.name}: ${Number(it.qty).toFixed(2).replace(/\.00$/, '')} ${it.unit}`).join('\n') + `\nEstimasi: ${Utils.formatRp(totalEstCost)}` });
      }
    });
  }

  function renderMenu(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div><h1 class="font-display text-xl font-extrabold text-slate-900">Katalog Menu Paket, Resep &amp; HPP per Porsi</h1><p class="text-xs text-slate-500 mt-0.5">Setiap resep langsung terhubung ke Kalkulator Daftar Belanja Bahan.</p></div>
          <button type="button" id="cat-add-menu" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold whitespace-nowrap">+ Tambah Paket Menu</button>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${d.cat_menus.map((m) => {
            const margin = Number(m.price || 0) - Number(m.hpp || 0);
            const pct = Number(m.price) > 0 ? Math.round((margin / Number(m.price)) * 100) : 0;
            return `
              <div class="bg-white rounded-2xl border border-slate-200/80 p-5 text-xs space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="text-[11px] font-bold text-amber-700 uppercase">${Utils.escapeHtml(m.category)}</div>
                    <h3 class="font-display font-bold text-base text-slate-900">${Utils.escapeHtml(m.name)}</h3>
                  </div>
                  <div class="text-right">
                    <div class="font-mono font-extrabold text-sm text-slate-900">${Utils.formatRp(m.price)}</div>
                    <div class="text-[11px] text-emerald-700 font-bold">HPP ${Utils.formatRp(m.hpp)} (Margin ${pct}%)</div>
                  </div>
                </div>
                <div class="pt-2 border-t border-slate-100 space-y-1 text-slate-600">
                  <div class="font-bold text-slate-800">Komposisi Resep per 1 Porsi:</div>
                  ${(m.ingredients || []).map((i) => `<div class="flex justify-between"><span>• ${Utils.escapeHtml(i.name)}</span><span class="font-mono">${i.qty} ${Utils.escapeHtml(i.unit)} (${Utils.formatRp(i.cost)})</span></div>`).join('')}
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>`;

    container.querySelector('#cat-add-menu')?.addEventListener('click', () => {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Menu Paket Catering / Bakery</h3>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="cat-nm-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Nama Paket Menu</label><input name="name" required placeholder="Nasi Box Empal Gentong / Kue Nastar 500gr" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="grid grid-cols-3 gap-2">
              <div><label class="block font-bold text-slate-700 mb-1">Kategori</label><select name="category" class="w-full px-2 py-2 rounded-xl border border-slate-200 bg-white"><option>Nasi Box</option><option>Bakery / Snack Box</option><option>Tumpeng</option><option>Dapur MBG</option></select></div>
              <div><label class="block font-bold text-slate-700 mb-1">Harga Jual</label><input name="price" type="number" min="1000" required value="35000" class="w-full px-2 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">Est. HPP</label><input name="hpp" type="number" min="0" required value="20000" class="w-full px-2 py-2 rounded-xl border border-slate-200 font-mono" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Bahan Utama per Porsi (contoh: Beras 0.15 kg)</label><input name="main_ing" placeholder="Beras Pandan Wangi" value="Bahan Pokok Paket" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold">Simpan Menu</button></div>
          </form>
        </div>`);
      document.getElementById('cat-nm-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const hpp = Number(fd.get('hpp') || 0);
        d.cat_menus.push({ id: 'mn-' + Date.now(), name: String(fd.get('name')).trim(), category: String(fd.get('category')), price: Number(fd.get('price') || 0), hpp, ingredients: [{ name: String(fd.get('main_ing') || 'Bahan Paket').trim(), qty: 1, unit: 'porsi', cost: hpp }] });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Menu paket baru disimpan.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });
  }

  function renderPelanggan(container, tenant, d) {
    const map = {};
    d.cat_orders.forEach((o) => {
      const k = o.customer_name || 'Umum';
      if (!map[k]) map[k] = { name: k, phone_wa: o.phone_wa, address: o.address, count: 0, total: 0 };
      map[k].count += 1;
      map[k].total += Number(o.total || 0);
    });
    const list = Object.values(map);
    container.innerHTML = `
      <div class="space-y-5">
        <h1 class="font-display text-xl font-extrabold text-slate-900">Database Pelanggan &amp; Instansi Catering</h1>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead><tr class="border-b border-slate-200 text-slate-500"><th class="py-2 pr-3">Nama Pelanggan / Instansi</th><th class="py-2 px-2">Alamat</th><th class="py-2 px-2 text-right">Order PO</th><th class="py-2 px-2 text-right">Total Belanja</th><th class="py-2 pl-2 text-right">Aksi</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${list.map((c) => `
                <tr>
                  <td class="py-2.5 pr-3 font-bold text-slate-900">${Utils.escapeHtml(c.name)}<div class="text-[11px] text-slate-500 font-normal">${Utils.escapeHtml(c.phone_wa || '-')}</div></td>
                  <td class="py-2.5 px-2 text-slate-600">${Utils.escapeHtml(c.address || '-')}</td>
                  <td class="py-2.5 px-2 text-right font-mono">${c.count}×</td>
                  <td class="py-2.5 px-2 text-right font-mono font-bold text-emerald-700">${Utils.formatRp(c.total)}</td>
                  <td class="py-2.5 pl-2 text-right"><button type="button" data-cust-wa="${Utils.escapeHtml(c.phone_wa || '')}" data-cust-nm="${Utils.escapeHtml(c.name)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-bold">Sapa WA</button></td>
                </tr>`).join('') || '<tr><td colspan="5" class="py-8 text-center text-slate-400">Belum ada data pelanggan.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
    container.querySelectorAll('[data-cust-wa]').forEach((b) => b.addEventListener('click', () => {
      Utils.openWhatsApp(b.dataset.custWa, `Halo Bapak/Ibu *${b.dataset.custNm}*, terima kasih telah mempercayakan konsumsi acara bersama *${tenant.name}*. Siap melayani pesanan PO berikutnya!`, b.dataset.custNm);
    }));
  }

  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.cat_config;
    container.innerHTML = `
      <div class="space-y-5">
        <h1 class="font-display text-xl font-extrabold text-slate-900">Pengaturan Dapur Catering &amp; Bakery</h1>
        <form id="cat-cfg-form" class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs max-w-2xl">
          <div><label class="block font-bold text-slate-700 mb-1">Nama Kepala Dapur / Chef</label><input name="kitchen_lead" value="${Utils.escapeHtml(cfg.kitchen_lead || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          <div><label class="block font-bold text-slate-700 mb-1">Minimal DP Standar (%)</label><input name="default_dp_pct" type="number" min="0" max="100" value="${Number(cfg.default_dp_pct || 50)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
          <div><label class="block font-bold text-slate-700 mb-1">Catatan Kaki Surat Jalan &amp; WA</label><textarea name="wa_footer" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-200">${Utils.escapeHtml(cfg.wa_footer || '')}</textarea></div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-amber-600 text-white font-bold">Simpan Pengaturan</button>
        </form>
        <div id="cat-shared-settings"></div>
      </div>`;
    container.querySelector('#cat-cfg-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      cfg.kitchen_lead = String(fd.get('kitchen_lead') || '').trim();
      cfg.default_dp_pct = Number(fd.get('default_dp_pct') || 50);
      cfg.wa_footer = String(fd.get('wa_footer') || '').trim();
      saveData(tenant.id, d);
      UI.toast('Pengaturan dapur disimpan.', 'success');
      rerender();
    });
    const sharedHost = container.querySelector('#cat-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  global.AppCatering = { getNavItems, render };
})(window);
