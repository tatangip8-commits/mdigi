/**
 * ============================================================================
 * mdigi Bank Sampah Digital (BSU) — Timbang Kg & Tabungan Nasabah (Modul #32)
 * - Kasir Timbang Sampah multi-jenis → auto kredit Tabungan Nasabah & Stok Gudang
 * - Buku Tabungan Nasabah, No. Rekening BSU & Pencairan Tunai / Tukar Sembako
 * - Stok Gudang Sampah (kg) & Penjualan ke Pengepul / BSI + Hitung Laba BSU
 * - Katalog Harga Beli Nasabah vs Harga Jual Pengepul + Portal Cek Saldo Nasabah
 * - Cetak Bukti Timbang & Penarikan 58mm + WhatsApp 1-klik + Laporan DLH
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
        global.UI.openWaModal({ phone: phone || '', recipientName: recipientName || 'Nasabah', title: 'Kirim WhatsApp Nasabah', message: message || '' });
      }
    },
  };

  const uiState = {
    search: '',
    portalQuery: '',
    weighItems: [],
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
    if (!d.bs_config) {
      d.bs_config = { director_name: 'Ketua BSU', sk_dlh: 'SK Bank Sampah Unit', unit_label: 'kg', wa_footer: 'Terima kasih telah memilah sampah dari rumah!' };
    }
    if (!Array.isArray(d.bs_categories) || d.bs_categories.length === 0) {
      d.bs_categories = [
        { id: 'cat-pet', code: 'PL-PET', name: 'Botol Plastik PET', unit: 'kg', buy_price: 4500, sell_price: 6000, stock_kg: 0 },
        { id: 'cat-kds', code: 'KR-KDS', name: 'Kardus / Karton', unit: 'kg', buy_price: 2200, sell_price: 3000, stock_kg: 0 },
      ];
    }
    if (!Array.isArray(d.bs_members)) d.bs_members = [];
    if (!Array.isArray(d.bs_deposits)) d.bs_deposits = [];
    if (!Array.isArray(d.bs_withdrawals)) d.bs_withdrawals = [];
    if (!Array.isArray(d.bs_sales)) d.bs_sales = [];
    return d;
  }

  function openWeighReceipt(tenant, dep, member) {
    const cfg = (tenant.data && tenant.data.bs_config) || {};
    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'BANK SAMPAH')}</div>
          <div style="font-size:9px;color:#047857;">${Utils.escapeHtml(cfg.sk_dlh || '')}</div>
        </div>
        <div style="margin-bottom:6px;">
          <div><strong>BUKTI SETOR TIMBANG SAMPAH</strong></div>
          <div>No: ${Utils.escapeHtml(dep.receipt_no)} • ${Utils.formatDate(dep.trans_date)}</div>
          <div>Nasabah: ${Utils.escapeHtml(dep.member_name)}</div>
          <div>No. Rek: ${Utils.escapeHtml(dep.account_no)}</div>
        </div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          ${(dep.items || []).map((it) => `
            <div style="margin-bottom:3px;">
              <div>${Utils.escapeHtml(it.name)}</div>
              <div style="display:flex;justify-content:space-between;"><span>${it.weight} kg × ${Utils.formatRp(it.price)}</span><strong>${Utils.formatRp(it.subtotal)}</strong></div>
            </div>`).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;"><span>Total Berat</span><span>${Number(dep.total_kg || 0).toFixed(1)} kg</span></div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;margin-bottom:6px;"><span>MASUK TABUNGAN</span><span>+${Utils.formatRp(dep.total_amount)}</span></div>
        ${member ? `<div style="font-size:10px;">Saldo Tabungan Kini: <strong>${Utils.formatRp(member.balance)}</strong></div>` : ''}
        <div style="text-align:center;font-size:10px;color:#475569;border-top:1px dashed #94a3b8;padding-top:6px;margin-top:6px;">${Utils.escapeHtml(cfg.wa_footer || '')}</div>
      </div>`;

    const waMsg = `Halo *${dep.member_name}* (${dep.account_no}), setoran sampah Anda di *${tenant.name}* (${dep.receipt_no}) telah tercatat:\n• Total Berat: *${Number(dep.total_kg || 0).toFixed(1)} kg*\n• Tambahan Tabungan: *+${Utils.formatRp(dep.total_amount)}*\n${member ? `• Total Saldo Kini: *${Utils.formatRp(member.balance)}*\n` : ''}\n${cfg.wa_footer || ''}`;
    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Bukti Timbang ${dep.receipt_no}`,
        paper: '58mm',
        html58,
        htmlA5: html58,
        tenant,
        waPhone: (member && member.phone_wa) || '',
        waName: dep.member_name,
        waSummary: waMsg,
      });
    }
  }

  function getNavItems(role) {
    if (role === 'nasabah') return [{ id: 'portal', label: 'Portal Tabungan Nasabah', icon: 'search' }];
    if (role === 'petugas') {
      return [
        { id: 'dashboard', label: 'Dashboard BSU', icon: 'layout-dashboard' },
        { id: 'timbang', label: 'Kasir Timbang Kg', icon: 'scale' },
        { id: 'nasabah', label: 'Buku Tabungan', icon: 'users' },
        { id: 'gudang', label: 'Stok & Pengepul', icon: 'warehouse' },
        { id: 'portal', label: 'Portal Nasabah', icon: 'search' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard BSU', icon: 'layout-dashboard' },
      { id: 'timbang', label: 'Kasir Timbang Kg', icon: 'scale' },
      { id: 'nasabah', label: 'Buku Tabungan', icon: 'users' },
      { id: 'gudang', label: 'Stok & Pengepul', icon: 'warehouse' },
      { id: 'katalog', label: 'Katalog Harga', icon: 'tags' },
      { id: 'portal', label: 'Portal Nasabah', icon: 'search' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan BSU', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'pengurus';
    const rerender = typeof opts.onMutate === 'function' ? opts.onMutate : typeof opts.onRefresh === 'function' ? opts.onRefresh : () => {};
    let activeTab = opts.activeTab || (role === 'nasabah' ? 'portal' : 'dashboard');
    if (role === 'nasabah') activeTab = 'portal';
    const d = ensureData(tenant);

    if (activeTab === 'aruskas') { UI.renderCashflowView(container, tenant, { readOnly: role === 'petugas', onMutate: rerender }); return; }
    if (activeTab === 'timbang') { renderTimbang(container, tenant, d, rerender); return; }
    if (activeTab === 'nasabah') { renderNasabah(container, tenant, d, rerender); return; }
    if (activeTab === 'gudang') { renderGudang(container, tenant, d, rerender); return; }
    if (activeTab === 'katalog') { renderKatalog(container, tenant, d, rerender); return; }
    if (activeTab === 'portal') { renderPortal(container, tenant, d, rerender); return; }
    if (activeTab === 'pengaturan') { renderPengaturan(container, tenant, d, rerender); return; }
    renderDashboard(container, tenant, d, rerender);
  }

  function renderDashboard(container, tenant, d, rerender) {
    const totalKgSaved = d.bs_members.reduce((s, m) => s + Number(m.total_kg || 0), 0);
    const totalSavings = d.bs_members.reduce((s, m) => s + Number(m.balance || 0), 0);
    const warehouseKg = d.bs_categories.reduce((s, c) => s + Number(c.stock_kg || 0), 0);
    const totalProfit = d.bs_sales.reduce((s, x) => s + Number(x.profit || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Dashboard Bank Sampah Digital (BSU)</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(tenant.name)} • ${Utils.escapeHtml(d.bs_config.sk_dlh || '')}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="bs-go-timbang" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
              <i data-lucide="scale" class="w-4 h-4"></i> Mulai Timbang Sampah
            </button>
            <button type="button" id="bs-go-jual" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap">
              <i data-lucide="truck" class="w-4 h-4"></i> Jual ke Pengepul
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Sampah Terdaur Ulang (DLH)</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-emerald-700 mt-2 tabular-nums">${totalKgSaved.toFixed(1)} kg</div>
            <div class="text-[11px] text-slate-500 mt-1">${d.bs_members.length} nasabah aktif</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Total Saldo Tabungan Warga</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(totalSavings)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Siap cair tunai / sembako</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Stok Gudang Saat Ini</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-teal-700 mt-2 tabular-nums">${warehouseKg.toFixed(1)} kg</div>
            <div class="text-[11px] text-slate-500 mt-1">${d.bs_categories.length} jenis sampah terpilah</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Laba Operasional BSU</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-emerald-700 mt-2 tabular-nums">${Utils.formatRp(totalProfit)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Selisih jual pengepul vs nasabah</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Stok Gudang per Jenis Sampah (kg / liter)</h2>
            <div class="h-60"><canvas id="bs-stock-chart"></canvas></div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Setoran Timbang Terbaru</h2>
            <div class="space-y-2.5 text-xs">
              ${d.bs_deposits.slice(0, 5).map((dep) => `
                <div class="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-bold text-slate-900 truncate">${Utils.escapeHtml(dep.member_name)}</div>
                    <div class="text-[11px] text-slate-500">${Utils.escapeHtml(dep.receipt_no)} • ${Number(dep.total_kg || 0).toFixed(1)} kg</div>
                  </div>
                  <div class="font-mono font-extrabold text-emerald-700 whitespace-nowrap">+${Utils.formatRp(dep.total_amount)}</div>
                </div>`).join('') || '<div class="text-slate-400 text-center py-6">Belum ada setoran.</div>'}
            </div>
          </div>
        </div>
      </div>`;

    container.querySelector('#bs-go-timbang')?.addEventListener('click', () => renderTimbang(container, tenant, d, rerender));
    container.querySelector('#bs-go-jual')?.addEventListener('click', () => renderGudang(container, tenant, d, rerender));

    if (global.Chart) {
      if (activeChart) { try { activeChart.destroy(); } catch (_) {} activeChart = null; }
      const canvas = container.querySelector('#bs-stock-chart');
      if (canvas) {
        activeChart = new global.Chart(canvas.getContext('2d'), {
          type: 'bar',
          data: {
            labels: d.bs_categories.map((c) => c.name),
            datasets: [{ label: 'Stok Gudang (kg)', data: d.bs_categories.map((c) => Number(c.stock_kg || 0)), backgroundColor: '#059669', borderRadius: 8 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
        });
      }
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderTimbang(container, tenant, d, rerender) {
    const totalKg = uiState.weighItems.reduce((s, it) => s + Number(it.weight || 0), 0);
    const totalRp = uiState.weighItems.reduce((s, it) => s + Number(it.subtotal || 0), 0);

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Kasir Timbang Setor Sampah</h1>
            <p class="text-xs text-slate-500 mt-0.5">Tambahkan beberapa jenis sampah sekaligus → saldo tabungan nasabah &amp; stok gudang otomatis bertambah.</p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div class="sm:col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Pilih Jenis Sampah</label>
              <select id="bs-cat-select" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold">
                ${d.bs_categories.map((c) => `<option value="${Utils.escapeHtml(c.id)}">${Utils.escapeHtml(c.name)} — ${Utils.formatRp(c.buy_price)}/${Utils.escapeHtml(c.unit || 'kg')}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Berat (kg / liter)</label>
              <div class="flex gap-1.5">
                <input id="bs-weight-input" type="number" step="0.1" min="0.1" value="2.5" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono font-bold" />
                <button type="button" id="bs-add-line" class="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap">+ Tambah</button>
              </div>
            </div>
          </div>

          <div class="border border-slate-200 rounded-xl overflow-hidden">
            <table class="w-full text-left text-xs border-collapse">
              <thead class="bg-slate-50 text-slate-500">
                <tr><th class="py-2 px-3">Jenis Sampah</th><th class="py-2 px-2 text-right">Berat</th><th class="py-2 px-2 text-right">Harga Beli</th><th class="py-2 px-2 text-right">Subtotal</th><th class="py-2 px-2 text-right"></th></tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${uiState.weighItems.map((it, idx) => `
                  <tr>
                    <td class="py-2 px-3 font-bold text-slate-800">${Utils.escapeHtml(it.name)}</td>
                    <td class="py-2 px-2 text-right font-mono">${it.weight} kg</td>
                    <td class="py-2 px-2 text-right font-mono">${Utils.formatRp(it.price)}</td>
                    <td class="py-2 px-2 text-right font-mono font-bold text-emerald-700">${Utils.formatRp(it.subtotal)}</td>
                    <td class="py-2 px-2 text-right"><button type="button" data-rm-line="${idx}" class="text-rose-600 font-bold">×</button></td>
                  </tr>`).join('') || '<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada item ditimbang. Pilih jenis sampah lalu klik + Tambah.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <form id="bs-save-deposit" class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs flex flex-col justify-between">
          <div class="space-y-3">
            <h2 class="font-display font-bold text-base text-slate-900">Ringkasan Setoran Tabungan</h2>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Pilih Nasabah Penyetor</label>
              <select name="member_id" required class="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold">
                ${d.bs_members.map((m) => `<option value="${Utils.escapeHtml(m.id)}">${Utils.escapeHtml(m.account_no)} — ${Utils.escapeHtml(m.full_name)}</option>`).join('') || '<option value="">Belum ada nasabah</option>'}
              </select>
            </div>
            <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
              <div class="flex justify-between"><span>Total Berat</span><strong class="font-mono">${totalKg.toFixed(1)} kg</strong></div>
              <div class="flex justify-between text-base font-extrabold text-emerald-700 pt-1 border-t border-emerald-200"><span>Masuk Tabungan</span><span class="font-mono">${Utils.formatRp(totalRp)}</span></div>
            </div>
          </div>
          <button type="submit" ${uiState.weighItems.length === 0 || d.bs_members.length === 0 ? 'disabled' : ''} class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-sm">Simpan Setoran &amp; Cetak Bukti 58mm</button>
        </form>
      </div>`;

    container.querySelector('#bs-add-line')?.addEventListener('click', () => {
      const catId = container.querySelector('#bs-cat-select').value;
      const weight = Number(container.querySelector('#bs-weight-input').value || 0);
      const cat = d.bs_categories.find((c) => c.id === catId);
      if (!cat || weight <= 0) return;
      uiState.weighItems.push({ cat_id: cat.id, name: cat.name, weight, price: Number(cat.buy_price), subtotal: Math.round(weight * Number(cat.buy_price)) });
      renderTimbang(container, tenant, d, rerender);
    });
    container.querySelectorAll('[data-rm-line]').forEach((b) => b.addEventListener('click', () => {
      uiState.weighItems.splice(Number(b.dataset.rmLine), 1);
      renderTimbang(container, tenant, d, rerender);
    }));
    container.querySelector('#bs-save-deposit')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (uiState.weighItems.length === 0) return;
      const memberId = String(new FormData(e.target).get('member_id') || '');
      const member = d.bs_members.find((m) => m.id === memberId);
      if (!member) return;
      const receiptNo = 'TMB-' + new Date().getFullYear() + '-' + String(d.bs_deposits.length + 1).padStart(3, '0');
      const itemsCopy = uiState.weighItems.map((x) => Object.assign({}, x));
      itemsCopy.forEach((it) => {
        const cat = d.bs_categories.find((c) => c.id === it.cat_id);
        if (cat) cat.stock_kg = Number((Number(cat.stock_kg || 0) + Number(it.weight || 0)).toFixed(2));
      });
      member.balance = Number(member.balance || 0) + totalRp;
      member.total_kg = Number((Number(member.total_kg || 0) + totalKg).toFixed(2));
      const dep = {
        id: 'dep-' + Date.now(),
        receipt_no: receiptNo,
        trans_date: Utils.todayISO(),
        member_id: member.id,
        account_no: member.account_no,
        member_name: member.full_name,
        items: itemsCopy,
        total_kg: totalKg,
        total_amount: totalRp,
      };
      d.bs_deposits.unshift(dep);
      uiState.weighItems = [];
      saveData(tenant.id, d);
      UI.toast(`Setoran ${receiptNo} berhasil masuk tabungan ${member.full_name}!`, 'success');
      rerender();
      openWeighReceipt(tenant, dep, member);
    });
  }

  function renderNasabah(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Buku Tabungan Nasabah Bank Sampah</h1>
            <p class="text-xs text-slate-500 mt-0.5">Kelola nomor rekening warga, saldo tabungan &amp; pencairan tunai / tukar paket sembako.</p>
          </div>
          <button type="button" id="bs-add-member" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap">
            <i data-lucide="user-plus" class="w-4 h-4"></i> Daftar Nasabah Baru
          </button>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500">
                <th class="py-2 pr-3">No. Rek &amp; Nama Nasabah</th>
                <th class="py-2 px-2">RT / RW</th>
                <th class="py-2 px-2 text-right">Total Sampah</th>
                <th class="py-2 px-2 text-right">Saldo Tabungan</th>
                <th class="py-2 pl-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${d.bs_members.map((m) => `
                <tr class="hover:bg-slate-50/70">
                  <td class="py-2.5 pr-3"><div class="font-bold text-slate-900">${Utils.escapeHtml(m.full_name)}</div><div class="font-mono text-[11px] text-emerald-700">${Utils.escapeHtml(m.account_no)} • ${Utils.escapeHtml(m.phone_wa || '-')}</div></td>
                  <td class="py-2.5 px-2 text-slate-700">${Utils.escapeHtml(m.rt_rw || '-')}</td>
                  <td class="py-2.5 px-2 text-right font-mono font-semibold">${Number(m.total_kg || 0).toFixed(1)} kg</td>
                  <td class="py-2.5 px-2 text-right font-mono font-extrabold text-emerald-700 tabular-nums">${Utils.formatRp(m.balance)}</td>
                  <td class="py-2.5 pl-2 text-right">
                    <div class="inline-flex items-center gap-1.5">
                      <button type="button" data-bs-wd="${Utils.escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold whitespace-nowrap">Cairkan / Sembako</button>
                      <button type="button" data-bs-wa="${Utils.escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold whitespace-nowrap">WA</button>
                    </div>
                  </td>
                </tr>`).join('') || '<tr><td colspan="5" class="py-8 text-center text-slate-400">Belum ada nasabah terdaftar.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#bs-add-member')?.addEventListener('click', () => {
      const nextNo = 'BSU-' + String(d.bs_members.length + 1).padStart(4, '0');
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Daftar Nasabah Bank Sampah</h3>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="bs-nm-form" class="p-5 space-y-3 text-xs">
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">No. Rekening</label><input name="account_no" required value="${nextNo}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">RT / RW / Blok</label><input name="rt_rw" required placeholder="RT 02 / RW 05" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Nama Lengkap Nasabah</label><input name="full_name" required placeholder="Contoh: Ibu Kartini" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">No. WhatsApp</label><input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold">Simpan</button></div>
          </form>
        </div>`);
      document.getElementById('bs-nm-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        d.bs_members.push({ id: 'bsm-' + Date.now(), account_no: String(fd.get('account_no')).trim(), full_name: String(fd.get('full_name')).trim(), rt_rw: String(fd.get('rt_rw')).trim(), phone_wa: String(fd.get('phone_wa') || '').trim(), balance: 0, total_kg: 0, join_date: Utils.todayISO() });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Nasabah baru terdaftar.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });

    container.querySelectorAll('[data-bs-wd]').forEach((b) => b.addEventListener('click', () => {
      const m = d.bs_members.find((x) => x.id === b.dataset.bsWd);
      if (!m) return;
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Pencairan Tabungan: ${Utils.escapeHtml(m.full_name)}</h3>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="bs-wd-form" class="p-5 space-y-3 text-xs">
            <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex justify-between"><span>Saldo Tersedia</span><strong class="font-mono text-emerald-700">${Utils.formatRp(m.balance)}</strong></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Jenis Pencairan</label><select name="type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"><option>Tarik Tunai</option><option>Tukar Sembako</option><option>Tabungan Emas</option></select></div>
              <div><label class="block font-bold text-slate-700 mb-1">Nominal (Rp)</label><input name="amount" type="number" min="1000" max="${m.balance}" required value="${Math.min(50000, m.balance)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Catatan</label><input name="note" placeholder="Tukar Beras 5kg / Cair Lebaran" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold">Proses Pencairan</button></div>
          </form>
        </div>`);
      document.getElementById('bs-wd-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const amt = Number(fd.get('amount') || 0);
        if (amt <= 0 || amt > Number(m.balance || 0)) { UI.toast('Nominal melebihi saldo nasabah.', 'error'); return; }
        const recNo = 'TRK-' + new Date().getFullYear() + '-' + String(d.bs_withdrawals.length + 1).padStart(3, '0');
        m.balance -= amt;
        d.bs_withdrawals.unshift({ id: 'wd-' + Date.now(), receipt_no: recNo, trans_date: Utils.todayISO(), member_id: m.id, account_no: m.account_no, member_name: m.full_name, type: String(fd.get('type')), amount: amt, note: String(fd.get('note') || '').trim() });
        saveData(tenant.id, d);
        appendCashflow(tenant.id, { date: Utils.todayISO(), type: 'out', category: 'Pencairan Tabungan Nasabah', amount: amt, description: `${fd.get('type')} — ${m.full_name} (${m.account_no})`, ref: recNo });
        UI.closeModal();
        UI.toast(`Pencairan ${Utils.formatRp(amt)} berhasil & masuk BKU.`, 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    }));

    container.querySelectorAll('[data-bs-wa]').forEach((b) => b.addEventListener('click', () => {
      const m = d.bs_members.find((x) => x.id === b.dataset.bsWa);
      if (m) Utils.openWhatsApp(m.phone_wa, `Halo *${m.full_name}* (${m.account_no}), saldo tabungan Anda di *${tenant.name}* saat ini *${Utils.formatRp(m.balance)}* dari total *${Number(m.total_kg || 0).toFixed(1)} kg* sampah terpilah. Terima kasih!`, m.full_name);
    }));
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderGudang(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Stok Gudang &amp; Penjualan ke Pengepul / BSI</h1>
            <p class="text-xs text-slate-500 mt-0.5">Pantau tumpukan stok per jenis (kg) dan catat penjualan keluar untuk menghitung laba operasional BSU.</p>
          </div>
          <button type="button" id="bs-btn-sell" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap">+ Catat Jual ke Pengepul</button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          ${d.bs_categories.map((c) => `
            <div class="bg-white rounded-2xl border border-slate-200/80 p-4 text-xs">
              <div class="flex items-center justify-between"><span class="font-mono font-bold text-emerald-700">${Utils.escapeHtml(c.code)}</span><span class="text-slate-500">Margin +${Utils.formatRp(c.sell_price - c.buy_price)}/${c.unit || 'kg'}</span></div>
              <div class="font-display font-bold text-sm text-slate-900 mt-1">${Utils.escapeHtml(c.name)}</div>
              <div class="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                <span class="font-mono text-lg font-extrabold text-slate-900">${Number(c.stock_kg || 0).toFixed(1)} ${Utils.escapeHtml(c.unit || 'kg')}</span>
                <span class="text-emerald-700 font-bold">Est. ${Utils.formatRp(Math.round(Number(c.stock_kg || 0) * Number(c.sell_price || 0)))}</span>
              </div>
            </div>`).join('')}
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Riwayat Penjualan ke Pengepul / BSI</h2>
          <table class="w-full text-left text-xs border-collapse">
            <thead><tr class="border-b border-slate-200 text-slate-500"><th class="py-2 pr-3">No / Tgl</th><th class="py-2 px-2">Pengepul &amp; Jenis</th><th class="py-2 px-2 text-right">Berat</th><th class="py-2 px-2 text-right">Omzet Jual</th><th class="py-2 pl-2 text-right">Laba BSU</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${d.bs_sales.map((s) => `
                <tr>
                  <td class="py-2.5 pr-3"><div class="font-mono font-bold">${Utils.escapeHtml(s.sale_no)}</div><div class="text-[11px] text-slate-500">${Utils.formatDate(s.trans_date)}</div></td>
                  <td class="py-2.5 px-2"><div class="font-bold text-slate-900">${Utils.escapeHtml(s.buyer_name)}</div><div class="text-[11px] text-slate-500">${Utils.escapeHtml(s.cat_name)}</div></td>
                  <td class="py-2.5 px-2 text-right font-mono">${s.weight_kg} kg</td>
                  <td class="py-2.5 px-2 text-right font-mono font-bold">${Utils.formatRp(s.revenue)}</td>
                  <td class="py-2.5 pl-2 text-right font-mono font-extrabold text-emerald-700">+${Utils.formatRp(s.profit)}</td>
                </tr>`).join('') || '<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada penjualan ke pengepul.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#bs-btn-sell')?.addEventListener('click', () => {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Catat Penjualan Sampah ke Pengepul</h3>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="bs-sell-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Nama Pengepul / BSI</label><input name="buyer_name" required placeholder="Bank Sampah Induk / CV Daur Ulang" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">Jenis Sampah</label><select name="cat_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">${d.bs_categories.map((c) => `<option value="${Utils.escapeHtml(c.id)}">${Utils.escapeHtml(c.name)} (Stok: ${c.stock_kg} kg · Jual ${Utils.formatRp(c.sell_price)})</option>`).join('')}</select></div>
            <div><label class="block font-bold text-slate-700 mb-1">Berat Dijual (kg)</label><input name="weight_kg" type="number" step="0.1" min="0.1" required value="10" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold" /></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold">Simpan Penjualan</button></div>
          </form>
        </div>`);
      document.getElementById('bs-sell-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const cat = d.bs_categories.find((c) => c.id === fd.get('cat_id'));
        const w = Number(fd.get('weight_kg') || 0);
        if (!cat || w <= 0) return;
        const revenue = Math.round(w * Number(cat.sell_price || 0));
        const profit = Math.round(w * (Number(cat.sell_price || 0) - Number(cat.buy_price || 0)));
        cat.stock_kg = Math.max(0, Number((Number(cat.stock_kg || 0) - w).toFixed(2)));
        const saleNo = 'JUAL-BS-' + String(d.bs_sales.length + 1).padStart(3, '0');
        d.bs_sales.unshift({ id: 'sal-' + Date.now(), sale_no: saleNo, trans_date: Utils.todayISO(), buyer_name: String(fd.get('buyer_name')).trim(), cat_id: cat.id, cat_name: cat.name, weight_kg: w, sell_price: cat.sell_price, buy_cost: cat.buy_price, revenue, profit });
        saveData(tenant.id, d);
        appendCashflow(tenant.id, { date: Utils.todayISO(), type: 'in', category: 'Penjualan Pengepul / BSI', amount: revenue, description: `Jual ${cat.name} ${w} kg ke ${fd.get('buyer_name')}`, ref: saleNo });
        UI.closeModal();
        UI.toast(`Penjualan ${saleNo} tercatat (+${Utils.formatRp(revenue)} masuk BKU).`, 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });
  }

  function renderKatalog(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex items-center justify-between gap-3">
          <div><h1 class="font-display text-xl font-extrabold text-slate-900">Katalog Harga Beli Nasabah vs Jual Pengepul</h1><p class="text-xs text-slate-500 mt-0.5">Ubah harga sewaktu-waktu mengikuti kurs pengepul / BSI.</p></div>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          ${d.bs_categories.map((c) => `
            <form data-cat-form="${Utils.escapeHtml(c.id)}" class="p-3.5 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
              <div><div class="font-bold text-slate-900">${Utils.escapeHtml(c.name)}</div><div class="text-[11px] text-emerald-700 font-semibold">Margin +${Utils.formatRp(c.sell_price - c.buy_price)}/${c.unit || 'kg'}</div></div>
              <div><label class="block text-slate-600 mb-1">Harga Beli Nasabah</label><input name="buy_price" type="number" min="0" value="${c.buy_price}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <div><label class="block text-slate-600 mb-1">Harga Jual Pengepul</label><input name="sell_price" type="number" min="0" value="${c.sell_price}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <button type="submit" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold">Simpan Harga</button>
            </form>`).join('')}
        </div>
      </div>`;
    container.querySelectorAll('[data-cat-form]').forEach((f) => f.addEventListener('submit', (e) => {
      e.preventDefault();
      const c = d.bs_categories.find((x) => x.id === f.dataset.catForm);
      if (!c) return;
      const fd = new FormData(f);
      c.buy_price = Number(fd.get('buy_price') || 0);
      c.sell_price = Number(fd.get('sell_price') || 0);
      saveData(tenant.id, d);
      UI.toast(`Harga ${c.name} diperbarui.`, 'success');
      rerender();
    }));
  }

  function renderPortal(container, tenant, d, rerender) {
    const q = uiState.portalQuery.trim().toLowerCase();
    const matched = q ? d.bs_members.filter((m) => String(m.account_no || '').toLowerCase().includes(q) || String(m.full_name || '').toLowerCase().includes(q)) : [];
    container.innerHTML = `
      <div class="space-y-5">
        <div class="bg-emerald-900 text-white rounded-2xl p-5 sm:p-6">
          <div class="text-xs font-bold text-emerald-200 uppercase">Portal Cek Tabungan Nasabah</div>
          <h1 class="font-display text-xl sm:text-2xl font-extrabold mt-1">${Utils.escapeHtml(tenant.name)}</h1>
          <p class="text-xs sm:text-sm text-emerald-100 mt-1">Masukkan No. Rekening BSU (contoh: BSU-0001) atau nama Anda untuk mengecek saldo tabungan sampah.</p>
          <div class="mt-4 flex flex-col sm:flex-row gap-2 max-w-lg">
            <input id="bs-portal-q" type="search" value="${Utils.escapeHtml(uiState.portalQuery)}" placeholder="Ketik BSU-0001 atau Nama..." class="flex-1 px-4 py-2.5 rounded-xl bg-white text-slate-900 text-xs font-semibold" />
            <button type="button" id="bs-portal-btn" class="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold whitespace-nowrap">Cek Saldo</button>
          </div>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
          ${q ? (matched.length ? matched.map((m) => `
            <div class="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div class="font-mono text-xs font-bold text-emerald-700">${Utils.escapeHtml(m.account_no)} • ${Utils.escapeHtml(m.rt_rw)}</div>
                <div class="font-display text-lg font-extrabold text-slate-900">${Utils.escapeHtml(m.full_name)}</div>
                <div class="text-xs text-slate-600">Kontribusi Daur Ulang: <strong>${Number(m.total_kg || 0).toFixed(1)} kg sampah</strong></div>
              </div>
              <div class="text-left sm:text-right">
                <div class="text-xs text-slate-500">Saldo Tabungan Aktif</div>
                <div class="font-mono text-2xl font-extrabold text-emerald-700">${Utils.formatRp(m.balance)}</div>
              </div>
            </div>`).join('') : `<div class="py-8 text-center text-xs text-slate-500">Nasabah "${Utils.escapeHtml(uiState.portalQuery)}" tidak ditemukan.</div>`) : `<div class="py-8 text-center text-xs text-slate-500">Ketik nomor rekening atau nama nasabah di atas untuk cek saldo tabungan sampah.</div>`}
        </div>
      </div>`;
    const go = () => { uiState.portalQuery = container.querySelector('#bs-portal-q').value; renderPortal(container, tenant, d, rerender); };
    container.querySelector('#bs-portal-btn')?.addEventListener('click', go);
    container.querySelector('#bs-portal-q')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }

  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.bs_config;
    container.innerHTML = `
      <div class="space-y-5">
        <h1 class="font-display text-xl font-extrabold text-slate-900">Pengaturan Bank Sampah Unit (BSU)</h1>
        <form id="bs-cfg-form" class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs max-w-2xl">
          <div><label class="block font-bold text-slate-700 mb-1">Direktur / Ketua BSU</label><input name="director_name" value="${Utils.escapeHtml(cfg.director_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          <div><label class="block font-bold text-slate-700 mb-1">Nomor SK RW / DLH</label><input name="sk_dlh" value="${Utils.escapeHtml(cfg.sk_dlh || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          <div><label class="block font-bold text-slate-700 mb-1">Catatan Kaki Bukti Timbang &amp; WA</label><textarea name="wa_footer" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-200">${Utils.escapeHtml(cfg.wa_footer || '')}</textarea></div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold">Simpan Pengaturan</button>
        </form>
        <div id="bs-shared-settings"></div>
      </div>`;
    container.querySelector('#bs-cfg-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      cfg.director_name = String(fd.get('director_name') || '').trim();
      cfg.sk_dlh = String(fd.get('sk_dlh') || '').trim();
      cfg.wa_footer = String(fd.get('wa_footer') || '').trim();
      saveData(tenant.id, d);
      UI.toast('Pengaturan BSU disimpan.', 'success');
      rerender();
    });
    const sharedHost = container.querySelector('#bs-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  global.AppBanksampah = { getNavItems, render };
})(window);
