/**
 * ============================================================================
 * mdigi Agen BRILink & Konter Pulsa — Multi-Dompet & Laba Admin (Modul #31)
 * - Saldo Multi-Dompet Real-Time (Laci Tunai, EDC BRI, BCA, Mandiri, E-Wallet, Pulsa)
 * - Kasir Tarik Tunai, Transfer, Setor Tunai, Top-Up E-Wallet, Pulsa/PLN
 *   otomatis menggeser saldo 2 dompet sekaligus & menghitung Laba Admin Bersih
 * - Skema Tarif Biaya Admin bertingkat otomatis + Struk Mini ATM 58mm & WA
 * - Balancing / Pindah Saldo antar dompet & Tutup Shift Anti Selisih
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
        global.UI.openWaModal({ phone: phone || '', recipientName: recipientName || 'Pelanggan', title: 'Kirim Struk WhatsApp', message: message || '' });
      }
    },
  };

  const SERVICES = ['Tarik Tunai', 'Transfer Bank', 'Setor Tunai', 'Top-Up E-Wallet', 'Pulsa / Token PLN'];

  const uiState = {
    search: '',
    serviceFilter: 'Semua',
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
    if (!d.brilink_config) {
      d.brilink_config = { agent_code: 'BRL-0001', owner_name: 'Pemilik Agen', cashier_name: 'Kasir', shift_open_cash: 0, wa_footer: 'Simpan struk ini sebagai bukti transaksi sah.' };
    }
    if (!Array.isArray(d.brilink_wallets) || d.brilink_wallets.length === 0) {
      d.brilink_wallets = [
        { id: 'w-tunai', name: 'Laci Uang Tunai', type: 'Tunai', account_no: 'Kasir Utama', balance: 5000000 },
        { id: 'w-bri', name: 'Rekening EDC BRI', type: 'Bank', account_no: '-', balance: 10000000 },
      ];
    }
    if (!Array.isArray(d.brilink_fee_rules)) {
      d.brilink_fee_rules = [
        { id: 'fr-1', label: 'Rp 10.000 – Rp 500.000', min_amount: 10000, max_amount: 500000, customer_fee: 5000, bank_cost: 1500 },
        { id: 'fr-2', label: 'Rp 500.001 – Rp 2.000.000', min_amount: 500001, max_amount: 2000000, customer_fee: 10000, bank_cost: 2500 },
      ];
    }
    if (!Array.isArray(d.brilink_transactions)) d.brilink_transactions = [];
    if (!Array.isArray(d.brilink_transfers)) d.brilink_transfers = [];
    return d;
  }

  function findCashWallet(d) {
    return d.brilink_wallets.find((w) => w.type === 'Tunai') || d.brilink_wallets[0];
  }

  function lookupFee(d, nominal, serviceType) {
    const n = Number(nominal || 0);
    if (serviceType === 'Pulsa / Token PLN') return { customer_fee: 3000, bank_cost: 1000 };
    if (serviceType === 'Top-Up E-Wallet' && n <= 300000) return { customer_fee: 5000, bank_cost: 1000 };
    const rule = d.brilink_fee_rules.find((r) => n >= Number(r.min_amount || 0) && n <= Number(r.max_amount || 0));
    if (rule) return { customer_fee: Number(rule.customer_fee || 0), bank_cost: Number(rule.bank_cost || 0) };
    return { customer_fee: 10000, bank_cost: 2500 };
  }

  function computeDeltas(serviceType, nominal, customerFee, bankCost) {
    const n = Number(nominal || 0);
    const cf = Number(customerFee || 0);
    const bc = Number(bankCost || 0);
    const netProfit = cf - bc;
    if (serviceType === 'Tarik Tunai') {
      // Customer swipes card (bank wallet +n +cf -bc) and receives cash (laci -n) — or customer pays admin cash (-n + cf)
      return { cashDelta: -(n - cf), walletDelta: n - bc, netProfit };
    }
    // Transfer / Setor / Top-Up / Pulsa: Customer hands cash (+n +cf), bank/server deducts (-n -bc)
    return { cashDelta: n + cf, walletDelta: -(n + bc), netProfit };
  }

  function openMiniAtmReceipt(tenant, tx, d) {
    const cfg = d.brilink_config || {};
    const w = d.brilink_wallets.find((x) => x.id === tx.wallet_id);
    const totalPay = tx.service_type === 'Tarik Tunai' ? Number(tx.nominal) : Number(tx.nominal) + Number(tx.customer_fee);
    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'AGEN BRILINK')}</div>
          <div style="font-size:10px;color:#1d4ed8;">KODE AGEN: ${Utils.escapeHtml(cfg.agent_code || '-')}</div>
        </div>
        <div style="margin-bottom:6px;">
          <div><strong>STRUK TRANSAKSI MINI ATM</strong></div>
          <div>Ref: ${Utils.escapeHtml(tx.ref_no)}</div>
          <div>Tgl: ${Utils.formatDate(tx.trans_date)} ${Utils.escapeHtml(tx.time || '')}</div>
          <div>Layanan: <strong>${Utils.escapeHtml(tx.service_type)}</strong></div>
          <div>Kanal: ${Utils.escapeHtml(w ? w.name : '-')}</div>
          <div>Pelanggan: ${Utils.escapeHtml(tx.customer_name || 'Umum')}</div>
          <div>Tujuan: ${Utils.escapeHtml(tx.target_info || '-')}</div>
        </div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          <div style="display:flex;justify-content:space-between;"><span>Nominal</span><span>${Utils.formatRp(tx.nominal)}</span></div>
          <div style="display:flex;justify-content:space-between;"><span>Biaya Admin</span><span>${Utils.formatRp(tx.customer_fee)}</span></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;margin-bottom:8px;">
          <span>${tx.service_type === 'Tarik Tunai' ? 'TUNAI DITERIMA' : 'TOTAL BAYAR'}</span>
          <span>${Utils.formatRp(totalPay)}</span>
        </div>
        <div style="text-align:center;font-size:10px;color:#475569;border-top:1px dashed #94a3b8;padding-top:6px;">
          STATUS: BERHASIL<br/>${Utils.escapeHtml(cfg.wa_footer || 'Terima kasih.')}
        </div>
      </div>`;

    const waMsg = `Struk Transaksi *${tenant.name}*\nRef: ${tx.ref_no}\nLayanan: *${tx.service_type}*\nTujuan: ${tx.target_info || '-'}\nNominal: *${Utils.formatRp(tx.nominal)}*\nBiaya Admin: ${Utils.formatRp(tx.customer_fee)}\nStatus: *BERHASIL*`;
    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Struk ${tx.ref_no}`,
        paper: '58mm',
        html58,
        htmlA5: html58,
        tenant,
        waPhone: tx.phone_wa || '',
        waName: tx.customer_name || 'Pelanggan',
        waSummary: waMsg,
      });
    }
  }

  function getNavItems(role) {
    if (role === 'kasir') {
      return [
        { id: 'dashboard', label: 'Dashboard Agen', icon: 'layout-dashboard' },
        { id: 'kasir', label: 'Kasir Loket', icon: 'calculator' },
        { id: 'dompet', label: 'Saldo Multi-Dompet', icon: 'wallet' },
        { id: 'riwayat', label: 'Riwayat & Shift', icon: 'history' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard Agen', icon: 'layout-dashboard' },
      { id: 'kasir', label: 'Kasir Loket', icon: 'calculator' },
      { id: 'dompet', label: 'Saldo Multi-Dompet', icon: 'wallet' },
      { id: 'tarif', label: 'Skema Tarif Admin', icon: 'percent' },
      { id: 'riwayat', label: 'Riwayat & Shift', icon: 'history' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan Loket', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'owner';
    const rerender = typeof opts.onMutate === 'function' ? opts.onMutate : typeof opts.onRefresh === 'function' ? opts.onRefresh : () => {};
    const activeTab = opts.activeTab || 'dashboard';
    const d = ensureData(tenant);

    if (activeTab === 'aruskas') { UI.renderCashflowView(container, tenant, { readOnly: role === 'kasir', onMutate: rerender }); return; }
    if (activeTab === 'kasir') { renderKasir(container, tenant, d, rerender); return; }
    if (activeTab === 'dompet') { renderDompet(container, tenant, d, rerender); return; }
    if (activeTab === 'tarif') { renderTarif(container, tenant, d, rerender); return; }
    if (activeTab === 'riwayat') { renderRiwayat(container, tenant, d, rerender, role); return; }
    if (activeTab === 'pengaturan') { renderPengaturan(container, tenant, d, rerender); return; }
    renderDashboard(container, tenant, d, rerender);
  }

  function renderDashboard(container, tenant, d, rerender) {
    const today = Utils.todayISO();
    const totalAssets = d.brilink_wallets.reduce((s, w) => s + Number(w.balance || 0), 0);
    const cashWallet = findCashWallet(d);
    const todayTx = d.brilink_transactions.filter((t) => t.trans_date === today);
    const todayProfit = todayTx.reduce((s, t) => s + Number(t.net_profit || 0), 0);
    const totalVolume = todayTx.reduce((s, t) => s + Number(t.nominal || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Dashboard Agen BRILink &amp; Konter</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(tenant.name)} • Kode Agen: <span class="font-mono font-bold text-blue-700">${Utils.escapeHtml(d.brilink_config.agent_code || '-')}</span></p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="bri-go-kasir" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
              <i data-lucide="plus-circle" class="w-4 h-4"></i> Transaksi Loket Baru
            </button>
            <button type="button" id="bri-go-balance" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold whitespace-nowrap">
              <i data-lucide="arrow-left-right" class="w-4 h-4 text-blue-600"></i> Balancing Saldo
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Total Aset Multi-Dompet</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(totalAssets)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${d.brilink_wallets.length} dompet aktif</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Saldo Laci Uang Tunai</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-blue-700 mt-2 tabular-nums">${Utils.formatRp(cashWallet ? cashWallet.balance : 0)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Wajib klop saat tutup shift</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Laba Admin Bersih Hari Ini</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-emerald-700 mt-2 tabular-nums">${Utils.formatRp(todayProfit)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${todayTx.length} transaksi hari ini</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Perputaran Nominal Hari Ini</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(totalVolume)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Tarik tunai, transfer &amp; PPOB</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Saldo Real-Time Semua Dompet &amp; Rekening</h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${d.brilink_wallets.map((w) => `
                <div class="p-3.5 rounded-xl border ${w.type === 'Tunai' ? 'border-blue-300 bg-blue-50/50' : 'border-slate-200 bg-slate-50/50'} flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-[11px] font-bold uppercase tracking-wide ${w.type === 'Tunai' ? 'text-blue-700' : 'text-slate-500'}">${Utils.escapeHtml(w.type)}</div>
                    <div class="font-bold text-xs sm:text-sm text-slate-900 truncate">${Utils.escapeHtml(w.name)}</div>
                    <div class="font-mono text-[11px] text-slate-500 truncate">${Utils.escapeHtml(w.account_no || '-')}</div>
                  </div>
                  <div class="font-mono text-sm font-extrabold text-slate-900 tabular-nums whitespace-nowrap">${Utils.formatRp(w.balance)}</div>
                </div>`).join('')}
            </div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Laba Admin per Jenis Layanan</h2>
            <div class="h-56"><canvas id="bri-profit-chart"></canvas></div>
          </div>
        </div>
      </div>`;

    container.querySelector('#bri-go-kasir')?.addEventListener('click', () => renderKasir(container, tenant, d, rerender));
    container.querySelector('#bri-go-balance')?.addEventListener('click', () => openTransferModal(tenant, d, rerender));

    if (global.Chart) {
      if (activeChart) { try { activeChart.destroy(); } catch (_) {} activeChart = null; }
      const canvas = container.querySelector('#bri-profit-chart');
      if (canvas) {
        const vals = SERVICES.map((svc) => d.brilink_transactions.filter((t) => t.service_type === svc).reduce((s, t) => s + Number(t.net_profit || 0), 0));
        activeChart = new global.Chart(canvas.getContext('2d'), {
          type: 'doughnut',
          data: { labels: SERVICES, datasets: [{ data: vals, backgroundColor: ['#2563eb', '#059669', '#0891b2', '#d97706', '#7c3aed'] }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } } },
        });
      }
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderKasir(container, tenant, d, rerender) {
    const nonCashWallets = d.brilink_wallets.filter((w) => w.type !== 'Tunai');
    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5">
          <h1 class="font-display text-xl font-extrabold text-slate-900">Kasir Loket BRILink &amp; Konter</h1>
          <p class="text-xs text-slate-500 mt-0.5">Otomatis mutasi saldo 2 dompet (Laci Tunai &amp; Rekening/Server) serta catat Laba Biaya Admin Bersih.</p>
          <form id="bri-tx-form" class="mt-4 space-y-3.5 text-xs">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Jenis Layanan</label>
                <select id="bri-svc" name="service_type" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                  ${SERVICES.map((s) => `<option value="${Utils.escapeHtml(s)}">${Utils.escapeHtml(s)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Dompet Bank / E-Wallet / Server</label>
                <select id="bri-wallet" name="wallet_id" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                  ${nonCashWallets.map((w) => `<option value="${Utils.escapeHtml(w.id)}">${Utils.escapeHtml(w.name)} (${Utils.formatRp(w.balance)})</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Nominal Transaksi (Rp)</label>
                <input id="bri-nominal" name="nominal" type="number" min="1000" required value="500000" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-base font-bold" />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div><label class="block font-bold text-slate-700 mb-1">Admin Pelanggan</label><input id="bri-cfee" name="customer_fee" type="number" min="0" required value="5000" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono font-bold" /></div>
                <div><label class="block font-bold text-slate-700 mb-1">Potongan Bank</label><input id="bri-bcost" name="bank_cost" type="number" min="0" required value="1500" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono" /></div>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Nama Pelanggan</label><input name="customer_name" placeholder="Umum / Nama" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">No. Rek / HP / ID Pelanggan</label><input name="target_info" required placeholder="Rek tujuan / No. HP / Meter PLN" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">WhatsApp (Opsional)</label><input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            </div>
            <div id="bri-tx-preview" class="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-1.5"></div>
            <button type="submit" class="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-sm">Proses Transaksi &amp; Cetak Struk 58mm</button>
          </form>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
          <h2 class="font-display font-bold text-base text-slate-900">Posisi Saldo Saat Ini</h2>
          ${d.brilink_wallets.map((w) => `
            <div class="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
              <span class="font-bold text-slate-700">${Utils.escapeHtml(w.name)}</span>
              <span class="font-mono font-extrabold text-slate-900 tabular-nums">${Utils.formatRp(w.balance)}</span>
            </div>`).join('')}
        </div>
      </div>`;

    const svcEl = container.querySelector('#bri-svc');
    const nomEl = container.querySelector('#bri-nominal');
    const cfEl = container.querySelector('#bri-cfee');
    const bcEl = container.querySelector('#bri-bcost');
    const prevEl = container.querySelector('#bri-tx-preview');

    const refreshFeeFromRule = () => {
      const rule = lookupFee(d, nomEl.value, svcEl.value);
      cfEl.value = rule.customer_fee;
      bcEl.value = rule.bank_cost;
      renderPreview();
    };
    const renderPreview = () => {
      const delta = computeDeltas(svcEl.value, nomEl.value, cfEl.value, bcEl.value);
      prevEl.innerHTML = `
        <div class="font-bold text-blue-900">Simulasi Mutasi Otomatis 2 Dompet:</div>
        <div class="flex justify-between"><span>Mutasi Laci Uang Tunai</span><strong class="font-mono ${delta.cashDelta >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${delta.cashDelta >= 0 ? '+' : ''}${Utils.formatRp(delta.cashDelta)}</strong></div>
        <div class="flex justify-between"><span>Mutasi Rekening / Server</span><strong class="font-mono ${delta.walletDelta >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${delta.walletDelta >= 0 ? '+' : ''}${Utils.formatRp(delta.walletDelta)}</strong></div>
        <div class="flex justify-between pt-1.5 border-t border-blue-200 text-sm font-extrabold text-emerald-700"><span>Laba Bersih Biaya Admin</span><span class="font-mono">${Utils.formatRp(delta.netProfit)}</span></div>`;
    };
    svcEl.addEventListener('change', refreshFeeFromRule);
    nomEl.addEventListener('input', refreshFeeFromRule);
    cfEl.addEventListener('input', renderPreview);
    bcEl.addEventListener('input', renderPreview);
    renderPreview();

    container.querySelector('#bri-tx-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const serviceType = String(fd.get('service_type') || 'Tarik Tunai');
      const walletId = String(fd.get('wallet_id') || '');
      const nominal = Number(fd.get('nominal') || 0);
      const customerFee = Number(fd.get('customer_fee') || 0);
      const bankCost = Number(fd.get('bank_cost') || 0);
      const targetWallet = d.brilink_wallets.find((w) => w.id === walletId);
      const cashWallet = findCashWallet(d);
      if (!targetWallet || !cashWallet) return;

      const delta = computeDeltas(serviceType, nominal, customerFee, bankCost);
      cashWallet.balance = Number(cashWallet.balance || 0) + delta.cashDelta;
      targetWallet.balance = Number(targetWallet.balance || 0) + delta.walletDelta;

      const refNo = 'BRL-' + new Date().getFullYear() + '-' + String(d.brilink_transactions.length + 1).padStart(4, '0');
      const tx = {
        id: 'bt-' + Date.now(),
        ref_no: refNo,
        trans_date: Utils.todayISO(),
        time: Utils.nowTime(),
        service_type: serviceType,
        customer_name: String(fd.get('customer_name') || 'Pelanggan Umum').trim(),
        target_info: String(fd.get('target_info') || '-').trim(),
        wallet_id: walletId,
        nominal,
        customer_fee: customerFee,
        bank_cost: bankCost,
        net_profit: delta.netProfit,
        cash_delta: delta.cashDelta,
        wallet_delta: delta.walletDelta,
        phone_wa: String(fd.get('phone_wa') || '').trim(),
      };
      d.brilink_transactions.unshift(tx);
      saveData(tenant.id, d);
      if (delta.netProfit > 0) {
        appendCashflow(tenant.id, {
          date: tx.trans_date,
          type: 'in',
          category: 'Laba Biaya Admin Loket',
          amount: delta.netProfit,
          description: `${tx.service_type} ${Utils.formatRp(tx.nominal)} — ${tx.customer_name}`,
          ref: refNo,
        });
      }
      UI.toast(`Transaksi ${refNo} berhasil! Laba admin +${Utils.formatRp(delta.netProfit)}.`, 'success');
      rerender();
      openMiniAtmReceipt(tenant, tx, d);
    });
  }

  function openTransferModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Balancing / Pindah Saldo Antar Dompet</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="bri-bal-form" class="p-5 space-y-3 text-xs">
          <div><label class="block font-bold text-slate-700 mb-1">Dari Dompet</label><select name="from_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">${d.brilink_wallets.map((w) => `<option value="${Utils.escapeHtml(w.id)}">${Utils.escapeHtml(w.name)} (${Utils.formatRp(w.balance)})</option>`).join('')}</select></div>
          <div><label class="block font-bold text-slate-700 mb-1">Ke Dompet Tujuan</label><select name="to_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">${d.brilink_wallets.map((w, i) => `<option value="${Utils.escapeHtml(w.id)}" ${i === 1 ? 'selected' : ''}>${Utils.escapeHtml(w.name)} (${Utils.formatRp(w.balance)})</option>`).join('')}</select></div>
          <div><label class="block font-bold text-slate-700 mb-1">Nominal Pindah Saldo (Rp)</label><input name="amount" type="number" min="1000" required placeholder="5000000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold" /></div>
          <div><label class="block font-bold text-slate-700 mb-1">Keterangan</label><input name="note" required placeholder="Setor laci tunai ke teller BRI" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold">Proses Balancing</button>
          </div>
        </form>
      </div>`);
    document.getElementById('bri-bal-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const fromId = String(fd.get('from_id'));
      const toId = String(fd.get('to_id'));
      const amount = Number(fd.get('amount') || 0);
      if (fromId === toId) { UI.toast('Dompet asal dan tujuan tidak boleh sama.', 'error'); return; }
      const wf = d.brilink_wallets.find((x) => x.id === fromId);
      const wt = d.brilink_wallets.find((x) => x.id === toId);
      if (!wf || !wt) return;
      wf.balance = Number(wf.balance || 0) - amount;
      wt.balance = Number(wt.balance || 0) + amount;
      d.brilink_transfers.unshift({ id: 'btr-' + Date.now(), trans_date: Utils.todayISO(), from_wallet_id: fromId, to_wallet_id: toId, amount, note: String(fd.get('note') || '').trim() });
      saveData(tenant.id, d);
      UI.closeModal();
      UI.toast('Balancing saldo berhasil dicatat.', 'success');
      rerender();
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderDompet(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Saldo Multi-Dompet &amp; Balancing Kas</h1>
            <p class="text-xs text-slate-500 mt-0.5">Kelola rekening EDC BRI, bank lain, E-Wallet, Server Pulsa &amp; riwayat pindah saldo.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="bri-add-wallet" class="px-3.5 py-2.5 min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold whitespace-nowrap">+ Tambah Dompet</button>
            <button type="button" id="bri-do-bal" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold whitespace-nowrap">Balancing Pindah Saldo</button>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          ${d.brilink_wallets.map((w) => `
            <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold uppercase text-blue-700">${Utils.escapeHtml(w.type)}</span>
                <button type="button" data-edit-bal="${Utils.escapeHtml(w.id)}" class="text-xs font-bold text-slate-500 hover:text-blue-700">Koreksi Saldo</button>
              </div>
              <div class="font-display font-bold text-base text-slate-900">${Utils.escapeHtml(w.name)}</div>
              <div class="font-mono text-xs text-slate-500">${Utils.escapeHtml(w.account_no || '-')}</div>
              <div class="font-mono text-xl font-extrabold text-slate-900 pt-2 border-t border-slate-100 tabular-nums">${Utils.formatRp(w.balance)}</div>
            </div>`).join('')}
        </div>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
          <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Riwayat Balancing / Pindah Saldo</h2>
          <div class="space-y-2 text-xs">
            ${d.brilink_transfers.map((tr) => {
              const wf = d.brilink_wallets.find((x) => x.id === tr.from_wallet_id);
              const wt = d.brilink_wallets.find((x) => x.id === tr.to_wallet_id);
              return `<div class="p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div><strong>${Utils.escapeHtml(wf ? wf.name : '-')} → ${Utils.escapeHtml(wt ? wt.name : '-')}</strong><div class="text-slate-500">${Utils.formatDate(tr.trans_date)} • ${Utils.escapeHtml(tr.note)}</div></div>
                <div class="font-mono font-extrabold text-blue-700">${Utils.formatRp(tr.amount)}</div>
              </div>`;
            }).join('') || '<div class="text-slate-400 text-center py-4">Belum ada riwayat balancing.</div>'}
          </div>
        </div>
      </div>`;

    container.querySelector('#bri-do-bal')?.addEventListener('click', () => openTransferModal(tenant, d, rerender));
    container.querySelector('#bri-add-wallet')?.addEventListener('click', () => {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Rekening / Dompet Digital</h3>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="bri-nw-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Nama Dompet / Bank</label><input name="name" required placeholder="Contoh: Rekening BNI Agen46" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Kategori</label><select name="type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"><option>Bank</option><option>E-Wallet</option><option>PPOB</option></select></div>
              <div><label class="block font-bold text-slate-700 mb-1">Saldo Awal (Rp)</label><input name="balance" type="number" min="0" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">No. Rekening / ID</label><input name="account_no" placeholder="0421-xxxx" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
              <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold">Simpan Dompet</button>
            </div>
          </form>
        </div>`);
      document.getElementById('bri-nw-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        d.brilink_wallets.push({ id: 'w-' + Date.now(), name: String(fd.get('name')).trim(), type: String(fd.get('type')), account_no: String(fd.get('account_no') || '-').trim(), balance: Number(fd.get('balance') || 0) });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Dompet baru ditambahkan.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });
    container.querySelectorAll('[data-edit-bal]').forEach((b) => b.addEventListener('click', () => {
      const w = d.brilink_wallets.find((x) => x.id === b.dataset.editBal);
      if (!w) return;
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-sm text-slate-900">Koreksi Saldo: ${Utils.escapeHtml(w.name)}</h3>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="bri-cor-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Saldo Aktual Terbaru (Rp)</label><input name="balance" type="number" required value="${w.balance}" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono font-bold" /></div>
            <div class="flex justify-end gap-2"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold">Simpan</button></div>
          </form>
        </div>`);
      document.getElementById('bri-cor-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        w.balance = Number(new FormData(e.target).get('balance') || 0);
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Saldo dompet diperbarui.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    }));
  }

  function renderTarif(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div>
          <h1 class="font-display text-xl font-extrabold text-slate-900">Skema Tarif Biaya Admin Otomatis</h1>
          <p class="text-xs text-slate-500 mt-0.5">Kasir otomatis mengisi Biaya Admin Pelanggan &amp; Potongan Bank berdasarkan rentang nominal transaksi.</p>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          ${d.brilink_fee_rules.map((r) => `
            <form data-rule-form="${Utils.escapeHtml(r.id)}" class="p-3.5 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
              <div><div class="font-bold text-slate-900">${Utils.escapeHtml(r.label)}</div><div class="text-[11px] text-slate-500">Laba bersih: <strong class="text-emerald-700">${Utils.formatRp(Number(r.customer_fee) - Number(r.bank_cost))}</strong></div></div>
              <div><label class="block text-slate-600 font-semibold mb-1">Admin Pelanggan (Rp)</label><input name="customer_fee" type="number" min="0" value="${r.customer_fee}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold" /></div>
              <div><label class="block text-slate-600 font-semibold mb-1">Potongan Bank (Rp)</label><input name="bank_cost" type="number" min="0" value="${r.bank_cost}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <button type="submit" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold">Simpan</button>
            </form>`).join('')}
        </div>
      </div>`;
    container.querySelectorAll('[data-rule-form]').forEach((f) => f.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = d.brilink_fee_rules.find((x) => x.id === f.dataset.ruleForm);
      if (!r) return;
      const fd = new FormData(f);
      r.customer_fee = Number(fd.get('customer_fee') || 0);
      r.bank_cost = Number(fd.get('bank_cost') || 0);
      saveData(tenant.id, d);
      UI.toast('Tarif admin diperbarui.', 'success');
      rerender();
    }));
  }

  function renderRiwayat(container, tenant, d, rerender, role) {
    const q = uiState.search.trim().toLowerCase();
    const list = d.brilink_transactions.filter((t) => {
      if (uiState.serviceFilter !== 'Semua' && t.service_type !== uiState.serviceFilter) return false;
      if (!q) return true;
      return String(t.customer_name || '').toLowerCase().includes(q) || String(t.target_info || '').toLowerCase().includes(q) || String(t.ref_no || '').toLowerCase().includes(q);
    });
    const cashWallet = findCashWallet(d);
    const expectedCash = Number(cashWallet ? cashWallet.balance : 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="bg-slate-900 text-white rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div class="text-xs font-bold text-blue-300 uppercase">Rekonsiliasi Tutup Shift Anti Selisih</div>
            <div class="text-sm mt-1">Saldo Laci Tunai Sistem: <strong class="font-mono text-lg text-emerald-300">${Utils.formatRp(expectedCash)}</strong></div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="bri-phys-cash" type="number" value="${expectedCash}" class="px-3.5 py-2 rounded-xl bg-white text-slate-900 font-mono text-xs font-bold w-44" placeholder="Uang fisik laci..." />
            <button type="button" id="bri-check-shift" class="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold whitespace-nowrap">Cek Selisih &amp; Kirim WA Owner</button>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4">
          <div class="flex flex-col sm:flex-row gap-2.5">
            <input id="bri-hist-q" type="search" value="${Utils.escapeHtml(uiState.search)}" placeholder="Cari pelanggan, tujuan, atau nomor ref..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-xs" />
            <select id="bri-hist-svc" class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold">
              <option value="Semua">Semua Layanan</option>
              ${SERVICES.map((s) => `<option value="${Utils.escapeHtml(s)}" ${uiState.serviceFilter === s ? 'selected' : ''}>${Utils.escapeHtml(s)}</option>`).join('')}
            </select>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-2 pr-3">Ref / Waktu</th>
                  <th class="py-2 px-2">Layanan &amp; Pelanggan</th>
                  <th class="py-2 px-2 text-right">Nominal</th>
                  <th class="py-2 px-2 text-right">Laba Admin</th>
                  <th class="py-2 pl-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${list.map((t) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-2.5 pr-3"><div class="font-mono font-bold text-slate-800">${Utils.escapeHtml(t.ref_no)}</div><div class="text-[11px] text-slate-500">${Utils.formatDate(t.trans_date)} ${Utils.escapeHtml(t.time || '')}</div></td>
                    <td class="py-2.5 px-2"><div class="font-bold text-blue-700">${Utils.escapeHtml(t.service_type)} — ${Utils.escapeHtml(t.customer_name)}</div><div class="text-[11px] text-slate-500">${Utils.escapeHtml(t.target_info)}</div></td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">${Utils.formatRp(t.nominal)}</td>
                    <td class="py-2.5 px-2 text-right font-mono font-extrabold text-emerald-700 tabular-nums">+${Utils.formatRp(t.net_profit)}</td>
                    <td class="py-2.5 pl-2 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        <button type="button" data-bri-print="${Utils.escapeHtml(t.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold text-slate-700 whitespace-nowrap">Struk</button>
                        ${role === 'owner' ? `<button type="button" data-bri-del="${Utils.escapeHtml(t.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600" title="Batalkan &amp; Rollback Saldo"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i></button>` : ''}
                      </div>
                    </td>
                  </tr>`).join('') || '<tr><td colspan="5" class="py-8 text-center text-slate-400">Belum ada riwayat transaksi.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    container.querySelector('#bri-check-shift')?.addEventListener('click', () => {
      const phys = Number(container.querySelector('#bri-phys-cash').value || 0);
      const diff = phys - expectedCash;
      const status = diff === 0 ? 'KLOP (Selisih Rp 0)' : diff > 0 ? `LEBIH +${Utils.formatRp(diff)}` : `KURANG ${Utils.formatRp(diff)}`;
      const todayProfit = d.brilink_transactions.filter((t) => t.trans_date === Utils.todayISO()).reduce((s, t) => s + Number(t.net_profit || 0), 0);
      Utils.openWhatsApp(
        (tenant.settings && tenant.settings.admin_wa) || '',
        `Laporan Tutup Shift *${tenant.name}* (${Utils.formatDate(Utils.todayISO())}):\n• Saldo Laci Sistem: ${Utils.formatRp(expectedCash)}\n• Uang Fisik Laci: ${Utils.formatRp(phys)}\n• Status: *${status}*\n• Laba Admin Hari Ini: *${Utils.formatRp(todayProfit)}*`,
        'Owner Agen'
      );
    });
    container.querySelector('#bri-hist-q')?.addEventListener('input', (e) => { uiState.search = e.target.value; renderRiwayat(container, tenant, d, rerender, role); });
    container.querySelector('#bri-hist-svc')?.addEventListener('change', (e) => { uiState.serviceFilter = e.target.value; renderRiwayat(container, tenant, d, rerender, role); });
    container.querySelectorAll('[data-bri-print]').forEach((b) => b.addEventListener('click', () => {
      const tx = d.brilink_transactions.find((x) => x.id === b.dataset.briPrint);
      if (tx) openMiniAtmReceipt(tenant, tx, d);
    }));
    container.querySelectorAll('[data-bri-del]').forEach((b) => b.addEventListener('click', () => {
      const tx = d.brilink_transactions.find((x) => x.id === b.dataset.briDel);
      if (!tx) return;
      const cw = findCashWallet(d);
      const tw = d.brilink_wallets.find((x) => x.id === tx.wallet_id);
      if (cw) cw.balance = Number(cw.balance || 0) - Number(tx.cash_delta || 0);
      if (tw) tw.balance = Number(tw.balance || 0) - Number(tx.wallet_delta || 0);
      d.brilink_transactions = d.brilink_transactions.filter((x) => x.id !== tx.id);
      saveData(tenant.id, d);
      UI.toast(`Transaksi ${tx.ref_no} dibatalkan & saldo dompet dikembalikan.`, 'info');
      rerender();
    }));
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.brilink_config;
    container.innerHTML = `
      <div class="space-y-5">
        <h1 class="font-display text-xl font-extrabold text-slate-900">Pengaturan Loket Agen BRILink</h1>
        <form id="bri-cfg-form" class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs max-w-2xl">
          <div><label class="block font-bold text-slate-700 mb-1">Kode Resmi Agen BRILink / Mini ATM</label><input name="agent_code" value="${Utils.escapeHtml(cfg.agent_code || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
          <div class="grid grid-cols-2 gap-3">
            <div><label class="block font-bold text-slate-700 mb-1">Nama Pemilik</label><input name="owner_name" value="${Utils.escapeHtml(cfg.owner_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">Nama Kasir Aktif</label><input name="cashier_name" value="${Utils.escapeHtml(cfg.cashier_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          </div>
          <div><label class="block font-bold text-slate-700 mb-1">Catatan Kaki Struk 58mm</label><textarea name="wa_footer" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-200">${Utils.escapeHtml(cfg.wa_footer || '')}</textarea></div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold">Simpan Pengaturan</button>
        </form>
        <div id="bri-shared-settings"></div>
      </div>`;
    container.querySelector('#bri-cfg-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      cfg.agent_code = String(fd.get('agent_code') || '').trim();
      cfg.owner_name = String(fd.get('owner_name') || '').trim();
      cfg.cashier_name = String(fd.get('cashier_name') || '').trim();
      cfg.wa_footer = String(fd.get('wa_footer') || '').trim();
      saveData(tenant.id, d);
      UI.toast('Pengaturan loket disimpan.', 'success');
      rerender();
    });
    const sharedHost = container.querySelector('#bri-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  global.AppBrilink = { getNavItems, render };
})(window);
