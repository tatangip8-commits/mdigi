/**
 * ============================================================================
 * mdigi PAMSIMAS & HIPPAM — Manajemen Air Bersih Desa (Modul #30)
 * - Catat Meter Air m³ lapangan per Blok/Dusun (validasi meter akhir >= awal)
 * - Kalkulator Tarif Progresif 3 lapis + Biaya Beban & Denda Keterlambatan
 * - Tagihan bulanan, tunggakan, bayar Tunai / QRIS Dinamis 0% & Struk 58mm/A5
 * - Pengingat & struk tagihan WhatsApp 1-klik + Portal Pelanggan Cek No. SR
 * - Buku Kas Umum (BKU) & Pengaturan KPSPAMS / HIPPAM / BUMDes
 * ============================================================================
 */
(function (global) {
  'use strict';

  const Utils = {
    escapeHtml: (s) => (typeof global.escapeHtml === 'function' ? global.escapeHtml(s) : String(s == null ? '' : s)),
    formatRp: (n) => (typeof global.formatRp === 'function' ? global.formatRp(n) : 'Rp ' + Number(n || 0).toLocaleString('id-ID')),
    formatDate: (d) => (typeof global.formatDateID === 'function' ? global.formatDateID(d) : String(d || '-')),
    todayISO: () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10)),
    monthISO: () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10)).slice(0, 7),
    openWhatsApp: (phone, message, recipientName) => {
      if (global.UI && typeof global.UI.openWaModal === 'function') {
        global.UI.openWaModal({ phone: phone || '', recipientName: recipientName || 'Pelanggan', title: 'Kirim Pesan WhatsApp', message: message || '' });
      }
    },
  };

  const uiState = {
    period: Utils.monthISO(),
    blockFilter: 'Semua',
    billStatus: 'Semua',
    search: '',
    portalQuery: '',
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
    if (!d.pamsimas_config) {
      d.pamsimas_config = {
        chairman_name: 'Ketua KPSPAMS',
        treasurer_name: 'Bendahara Air',
        due_day: 20,
        late_fee: 5000,
        wa_footer: 'Terima kasih telah membayar tagihan air bersih tepat waktu.',
      };
    }
    if (!Array.isArray(d.pamsimas_tariffs) || d.pamsimas_tariffs.length === 0) {
      d.pamsimas_tariffs = [
        { id: 'trf-rt', code: 'RT', name: 'Rumah Tangga', admin_fee: 5000, tier1_max: 10, tier1_rate: 2000, tier2_max: 20, tier2_rate: 2500, tier3_rate: 3500 },
        { id: 'trf-sos', code: 'SOS', name: 'Sosial / Masjid', admin_fee: 0, tier1_max: 15, tier1_rate: 1000, tier2_max: 30, tier2_rate: 1500, tier3_rate: 2000 },
        { id: 'trf-nia', code: 'NIA', name: 'Niaga / Usaha', admin_fee: 10000, tier1_max: 10, tier1_rate: 2500, tier2_max: 20, tier2_rate: 3000, tier3_rate: 4000 },
      ];
    }
    if (!Array.isArray(d.pamsimas_customers)) d.pamsimas_customers = [];
    if (!Array.isArray(d.pamsimas_readings)) d.pamsimas_readings = [];
    return d;
  }

  function calcProgressiveCost(usageM3, tariff) {
    const u = Math.max(0, Number(usageM3 || 0));
    const t = tariff || { admin_fee: 5000, tier1_max: 10, tier1_rate: 2000, tier2_max: 20, tier2_rate: 2500, tier3_rate: 3500 };
    const t1Max = Number(t.tier1_max || 10);
    const t2Max = Number(t.tier2_max || 20);
    const q1 = Math.min(u, t1Max);
    const q2 = Math.max(0, Math.min(u, t2Max) - t1Max);
    const q3 = Math.max(0, u - t2Max);
    const usageCost = q1 * Number(t.tier1_rate || 0) + q2 * Number(t.tier2_rate || 0) + q3 * Number(t.tier3_rate || 0);
    const adminFee = Number(t.admin_fee || 0);
    return { usageCost, adminFee, total: usageCost + adminFee, breakdown: { q1, q2, q3 } };
  }

  function openBillReceipt(tenant, r, cust) {
    const cfg = (tenant.data && tenant.data.pamsimas_config) || {};
    const addr = (tenant.settings && tenant.settings.address) || '';
    const statusLabel = r.status === 'Lunas' ? 'LUNAS' : 'BELUM LUNAS';
    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'KPSPAMS')}</div>
          ${addr ? `<div style="font-size:10px;color:#475569;">${Utils.escapeHtml(addr)}</div>` : ''}
        </div>
        <div style="margin-bottom:6px;">
          <div><strong>STRUK REKENING AIR (${statusLabel})</strong></div>
          <div>No: ${Utils.escapeHtml(r.bill_no)} • Periode: ${Utils.escapeHtml(r.period)}</div>
          <div>No. SR: ${Utils.escapeHtml(r.sr_no)} (${Utils.escapeHtml(r.tariff_code)})</div>
          <div>Nama: ${Utils.escapeHtml(r.customer_name)}</div>
          <div>Blok: ${Utils.escapeHtml(r.block || '-')}</div>
        </div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          <div style="display:flex;justify-content:space-between;"><span>Meter Lalu</span><span>${r.prev_meter} m³</span></div>
          <div style="display:flex;justify-content:space-between;"><span>Meter Kini</span><span>${r.curr_meter} m³</span></div>
          <div style="display:flex;justify-content:space-between;font-weight:700;"><span>Pemakaian</span><span>${r.usage_m3} m³</span></div>
          <div style="display:flex;justify-content:space-between;margin-top:4px;"><span>Biaya Pemakaian</span><span>${Utils.formatRp(r.usage_cost)}</span></div>
          <div style="display:flex;justify-content:space-between;"><span>Biaya Beban</span><span>${Utils.formatRp(r.admin_fee)}</span></div>
          ${Number(r.late_fee || 0) > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Denda Telat</span><span>${Utils.formatRp(r.late_fee)}</span></div>` : ''}
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;margin-bottom:6px;">
          <span>TOTAL TAGIHAN</span>
          <span>${Utils.formatRp(r.total)}</span>
        </div>
        ${r.status === 'Lunas' ? `<div style="font-size:10px;">Dibayar: ${Utils.formatDate(r.paid_date)} (${Utils.escapeHtml(r.method || 'Tunai')})</div>` : `<div style="font-size:10px;">Jatuh tempo tgl ${cfg.due_day || 20} setiap bulan.</div>`}
        <div style="text-align:center;font-size:10px;color:#475569;border-top:1px dashed #94a3b8;padding-top:6px;margin-top:6px;">
          ${Utils.escapeHtml(cfg.wa_footer || 'Hemat Air untuk Masa Depan Desa.')}
        </div>
      </div>`;

    const waText = `Halo Bapak/Ibu *${r.customer_name}* (${r.sr_no}),\n\nInformasi Rekening Air *${tenant.name}* periode *${r.period}*:\n• Meter Lalu: ${r.prev_meter} m³\n• Meter Kini: ${r.curr_meter} m³\n• Pemakaian: *${r.usage_m3} m³*\n• Total Tagihan: *${Utils.formatRp(r.total)}*\n• Status: *${statusLabel}*\n\n${cfg.wa_footer || ''}`;
    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Struk Air ${r.bill_no}`,
        paper: '58mm',
        html58,
        htmlA5: html58,
        tenant,
        waPhone: (cust && cust.phone_wa) || '',
        waName: r.customer_name,
        waSummary: waText,
      });
    }
  }

  function getNavItems(role) {
    if (role === 'pelanggan') {
      return [{ id: 'portal', label: 'Portal Pelanggan (Cek SR)', icon: 'search' }];
    }
    if (role === 'petugas') {
      return [
        { id: 'dashboard', label: 'Dashboard Air', icon: 'layout-dashboard' },
        { id: 'catat', label: 'Catat Meter m³', icon: 'gauge' },
        { id: 'tagihan', label: 'Tagihan & Lunas', icon: 'receipt' },
        { id: 'pelanggan', label: 'Pelanggan SR', icon: 'users' },
        { id: 'portal', label: 'Portal Pelanggan', icon: 'search' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard Air', icon: 'layout-dashboard' },
      { id: 'catat', label: 'Catat Meter m³', icon: 'gauge' },
      { id: 'tagihan', label: 'Tagihan & Lunas', icon: 'receipt' },
      { id: 'pelanggan', label: 'Pelanggan SR', icon: 'users' },
      { id: 'tarif', label: 'Tarif Progresif', icon: 'sliders' },
      { id: 'portal', label: 'Portal Pelanggan', icon: 'search' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan KPSPAMS', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'pengurus';
    const rerender = typeof opts.onMutate === 'function' ? opts.onMutate : typeof opts.onRefresh === 'function' ? opts.onRefresh : () => {};
    let activeTab = opts.activeTab || (role === 'pelanggan' ? 'portal' : 'dashboard');
    if (role === 'pelanggan') activeTab = 'portal';

    const d = ensureData(tenant);
    if (activeTab === 'aruskas') { UI.renderCashflowView(container, tenant, { readOnly: role === 'petugas', onMutate: rerender }); return; }
    if (activeTab === 'catat') { renderCatatMeter(container, tenant, d, rerender); return; }
    if (activeTab === 'tagihan') { renderTagihan(container, tenant, d, rerender, role); return; }
    if (activeTab === 'pelanggan') { renderPelanggan(container, tenant, d, rerender); return; }
    if (activeTab === 'tarif') { renderTarif(container, tenant, d, rerender); return; }
    if (activeTab === 'portal') { renderPortal(container, tenant, d, rerender); return; }
    if (activeTab === 'pengaturan') { renderPengaturan(container, tenant, d, rerender); return; }
    renderDashboard(container, tenant, d, rerender);
  }

  function renderDashboard(container, tenant, d, rerender) {
    const monthBills = d.pamsimas_readings.filter((r) => r.period === uiState.period);
    const totalM3 = monthBills.reduce((s, r) => s + Number(r.usage_m3 || 0), 0);
    const totalPaid = monthBills.filter((r) => r.status === 'Lunas').reduce((s, r) => s + Number(r.total || 0), 0);
    const unpaidBills = d.pamsimas_readings.filter((r) => r.status !== 'Lunas');
    const totalUnpaid = unpaidBills.reduce((s, r) => s + Number(r.total || 0), 0);
    const activeSR = d.pamsimas_customers.filter((c) => c.status === 'Aktif').length;
    const blocks = Array.from(new Set(d.pamsimas_customers.map((c) => c.block).filter(Boolean)));

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Dashboard PAMSIMAS &amp; HIPPAM</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(tenant.name)} • Periode ${Utils.escapeHtml(uiState.period)}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <input id="pam-dash-period" type="month" value="${Utils.escapeHtml(uiState.period)}" class="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-bold" />
            <button type="button" id="pam-dash-quick-read" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
              <i data-lucide="gauge" class="w-4 h-4"></i> Catat Meter Air
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="flex items-center justify-between text-xs text-slate-500 font-semibold"><span>Pemakaian Air (${uiState.period})</span><i data-lucide="droplets" class="w-4 h-4 text-sky-600"></i></div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-sky-700 mt-2 tabular-nums">${totalM3.toLocaleString('id-ID')} m³</div>
            <div class="text-[11px] text-slate-500 mt-1">${monthBills.length} / ${activeSR} SR sudah dicatat</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="flex items-center justify-between text-xs text-slate-500 font-semibold"><span>Penerimaan Lunas</span><i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600"></i></div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-emerald-700 mt-2 tabular-nums">${Utils.formatRp(totalPaid)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${monthBills.filter((r) => r.status === 'Lunas').length} tagihan lunas</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="flex items-center justify-between text-xs text-slate-500 font-semibold"><span>Tunggakan Aktif</span><i data-lucide="alert-circle" class="w-4 h-4 text-rose-600"></i></div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-rose-600 mt-2 tabular-nums">${Utils.formatRp(totalUnpaid)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${unpaidBills.length} rekening belum dibayar</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="flex items-center justify-between text-xs text-slate-500 font-semibold"><span>Sambungan Rumah (SR)</span><i data-lucide="home" class="w-4 h-4 text-slate-600"></i></div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${activeSR} SR</div>
            <div class="text-[11px] text-slate-500 mt-1">Tersebar di ${blocks.length} Blok/Dusun</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Distribusi Kubikasi Air (m³) per Blok / Dusun</h2>
            <div class="h-60"><canvas id="pam-usage-chart"></canvas></div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between">
            <div>
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Tunggakan Prioritas Tagih WA</h2>
              <p class="text-xs text-slate-500 mt-0.5">Kirim pengingat WhatsApp langsung ke warga.</p>
              <div class="mt-3 space-y-2.5">
                ${unpaidBills.slice(0, 4).map((r) => `
                  <div class="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                      <div class="font-bold text-slate-900 truncate">${Utils.escapeHtml(r.customer_name)}</div>
                      <div class="text-[11px] text-slate-500">${Utils.escapeHtml(r.sr_no)} • ${r.usage_m3} m³ • <strong class="text-rose-600">${Utils.formatRp(r.total)}</strong></div>
                    </div>
                    <button type="button" data-pam-wa="${Utils.escapeHtml(r.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold whitespace-nowrap">WA</button>
                  </div>`).join('') || '<div class="text-xs text-slate-400 py-6 text-center">Semua rekening air lunas!</div>'}
              </div>
            </div>
          </div>
        </div>
      </div>`;

    container.querySelector('#pam-dash-period')?.addEventListener('change', (e) => {
      uiState.period = e.target.value || Utils.monthISO();
      renderDashboard(container, tenant, d, rerender);
    });
    container.querySelector('#pam-dash-quick-read')?.addEventListener('click', () => {
      renderCatatMeter(container, tenant, d, rerender);
    });
    container.querySelectorAll('[data-pam-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = d.pamsimas_readings.find((x) => x.id === btn.dataset.pamWa);
        if (!r) return;
        const cust = d.pamsimas_customers.find((c) => c.id === r.customer_id);
        Utils.openWhatsApp(
          cust ? cust.phone_wa : '',
          `Halo Bapak/Ibu *${r.customer_name}* (${r.sr_no}), tagihan air *${tenant.name}* periode *${r.period}* pemakaian *${r.usage_m3} m³* sebesar *${Utils.formatRp(r.total)}* belum terbayar. Mohon segera dilakukan pelunasan. Terima kasih.`,
          r.customer_name
        );
      });
    });

    if (global.Chart) {
      if (activeChart) { try { activeChart.destroy(); } catch (_) {} activeChart = null; }
      const canvas = container.querySelector('#pam-usage-chart');
      if (canvas) {
        const labels = blocks.length ? blocks : ['Belum ada blok'];
        const values = labels.map((b) => monthBills.filter((r) => r.block === b).reduce((s, r) => s + Number(r.usage_m3 || 0), 0));
        activeChart = new global.Chart(canvas.getContext('2d'), {
          type: 'bar',
          data: { labels, datasets: [{ label: 'Pemakaian (m³)', data: values, backgroundColor: '#0284c7', borderRadius: 8 }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
        });
      }
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderCatatMeter(container, tenant, d, rerender) {
    const blocks = ['Semua', ...Array.from(new Set(d.pamsimas_customers.map((c) => c.block).filter(Boolean)))];
    const recordedIds = new Set(d.pamsimas_readings.filter((r) => r.period === uiState.period).map((r) => r.customer_id));
    const list = d.pamsimas_customers.filter((c) => c.status === 'Aktif' && (uiState.blockFilter === 'Semua' || c.block === uiState.blockFilter));

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Catat Meter Air Lapangan (m³)</h1>
            <p class="text-xs text-slate-500 mt-0.5">Input angka meteran terbaru di rumah warga — kubikasi &amp; tarif progresif otomatis terhitung menjadi tagihan.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <input id="pam-read-period" type="month" value="${Utils.escapeHtml(uiState.period)}" class="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-bold" />
            <select id="pam-read-block" class="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-bold">
              ${blocks.map((b) => `<option value="${Utils.escapeHtml(b)}" ${uiState.blockFilter === b ? 'selected' : ''}>Blok: ${Utils.escapeHtml(b)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500">
                <th class="py-2 pr-3">No. SR &amp; Pelanggan</th>
                <th class="py-2 px-2">Blok / Golongan</th>
                <th class="py-2 px-2 text-right">Meter Lalu</th>
                <th class="py-2 px-2">Status ${Utils.escapeHtml(uiState.period)}</th>
                <th class="py-2 pl-2 text-right">Aksi Catat</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${list.map((c) => {
                const existing = d.pamsimas_readings.find((r) => r.period === uiState.period && r.customer_id === c.id);
                return `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-2.5 pr-3">
                      <div class="font-bold text-slate-900">${Utils.escapeHtml(c.full_name)}</div>
                      <div class="font-mono text-[11px] text-sky-700 font-bold">${Utils.escapeHtml(c.sr_no)}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="text-slate-700">${Utils.escapeHtml(c.block)}</div>
                      <div class="text-[11px] text-slate-500">Golongan ${Utils.escapeHtml(c.tariff_code)}</div>
                    </td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold text-slate-800 tabular-nums">${Number(c.last_meter || 0)} m³</td>
                    <td class="py-2.5 px-2">
                      ${existing
                        ? `<span class="font-bold text-emerald-700">Tercatat (${existing.usage_m3} m³ · ${Utils.formatRp(existing.total)})</span>`
                        : `<span class="font-semibold text-amber-700">Belum Dicatat</span>`}
                    </td>
                    <td class="py-2.5 pl-2 text-right">
                      <button type="button" data-open-meter="${Utils.escapeHtml(c.id)}" class="px-3 py-2 rounded-xl ${recordedIds.has(c.id) ? 'border border-slate-200 text-slate-700 hover:bg-slate-50' : 'bg-sky-600 hover:bg-sky-700 text-white'} font-bold whitespace-nowrap">
                        ${recordedIds.has(c.id) ? 'Lihat Struk' : 'Input Meter'}
                      </button>
                    </td>
                  </tr>`;
              }).join('') || '<tr><td colspan="5" class="py-8 text-center text-slate-400">Belum ada pelanggan SR aktif.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#pam-read-period')?.addEventListener('change', (e) => {
      uiState.period = e.target.value || Utils.monthISO();
      renderCatatMeter(container, tenant, d, rerender);
    });
    container.querySelector('#pam-read-block')?.addEventListener('change', (e) => {
      uiState.blockFilter = e.target.value;
      renderCatatMeter(container, tenant, d, rerender);
    });
    container.querySelectorAll('[data-open-meter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = d.pamsimas_customers.find((x) => x.id === btn.dataset.openMeter);
        if (!c) return;
        const existing = d.pamsimas_readings.find((r) => r.period === uiState.period && r.customer_id === c.id);
        if (existing) { openBillReceipt(tenant, existing, c); return; }
        openMeterInputModal(tenant, d, c, rerender);
      });
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function openMeterInputModal(tenant, d, cust, rerender) {
    const tariff = d.pamsimas_tariffs.find((t) => t.code === cust.tariff_code) || d.pamsimas_tariffs[0];
    const prev = Number(cust.last_meter || 0);
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Catat Meter: ${Utils.escapeHtml(cust.full_name)}</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="pam-meter-form" class="p-5 space-y-3.5 text-xs">
          <div class="p-3 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between">
            <div>
              <div class="font-mono font-bold text-sky-800">${Utils.escapeHtml(cust.sr_no)} • ${Utils.escapeHtml(cust.block)}</div>
              <div class="text-slate-600">Golongan: ${Utils.escapeHtml(tariff.name)} (Beban ${Utils.formatRp(tariff.admin_fee)})</div>
            </div>
            <div class="text-right">
              <div class="text-[11px] text-slate-500">Meter Lalu</div>
              <div class="font-mono font-extrabold text-base text-slate-900">${prev} m³</div>
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Angka Meter Air Terbaru (m³)</label>
            <input id="pam-curr-input" name="curr_meter" type="number" min="${prev}" step="1" required value="${prev + 12}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-base font-bold" />
          </div>
          <div id="pam-calc-preview" class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1"></div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold">Simpan &amp; Terbitkan Tagihan</button>
          </div>
        </form>
      </div>`);

    const currEl = document.getElementById('pam-curr-input');
    const prevBox = document.getElementById('pam-calc-preview');
    const updatePrev = () => {
      const curr = Number(currEl.value || prev);
      const usage = Math.max(0, curr - prev);
      const calc = calcProgressiveCost(usage, tariff);
      prevBox.innerHTML = `
        <div class="flex justify-between"><span>Pemakaian Air</span><strong class="font-mono">${usage} m³</strong></div>
        <div class="flex justify-between"><span>Tarif Progresif</span><strong class="font-mono">${Utils.formatRp(calc.usageCost)}</strong></div>
        <div class="flex justify-between"><span>Biaya Beban</span><strong class="font-mono">${Utils.formatRp(calc.adminFee)}</strong></div>
        <div class="flex justify-between pt-1.5 border-t border-slate-200 text-sm font-extrabold text-sky-700"><span>TOTAL TAGIHAN</span><span class="font-mono">${Utils.formatRp(calc.total)}</span></div>`;
    };
    updatePrev();
    currEl.addEventListener('input', updatePrev);

    document.getElementById('pam-meter-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const curr = Number(currEl.value || 0);
      if (curr < prev) { UI.toast('Meter kini tidak boleh lebih kecil dari meter lalu!', 'error'); return; }
      const usage = curr - prev;
      const calc = calcProgressiveCost(usage, tariff);
      const billNo = 'PAM-' + new Date().getFullYear() + '-' + String(d.pamsimas_readings.length + 1).padStart(3, '0');
      const rec = {
        id: 'rd-' + Date.now(),
        bill_no: billNo,
        period: uiState.period,
        customer_id: cust.id,
        sr_no: cust.sr_no,
        customer_name: cust.full_name,
        block: cust.block,
        tariff_code: cust.tariff_code,
        prev_meter: prev,
        curr_meter: curr,
        usage_m3: usage,
        usage_cost: calc.usageCost,
        admin_fee: calc.adminFee,
        late_fee: 0,
        total: calc.total,
        status: 'Belum Lunas',
        read_date: Utils.todayISO(),
        paid_date: '',
        method: '',
        officer: 'Petugas Meter',
      };
      d.pamsimas_readings.unshift(rec);
      cust.last_meter = curr;
      saveData(tenant.id, d);
      UI.closeModal();
      UI.toast(`Tagihan ${billNo} (${usage} m³) diterbitkan.`, 'success');
      rerender();
      openBillReceipt(tenant, rec, cust);
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderTagihan(container, tenant, d, rerender, role) {
    const q = uiState.search.trim().toLowerCase();
    const list = d.pamsimas_readings.filter((r) => {
      if (uiState.billStatus !== 'Semua' && r.status !== uiState.billStatus) return false;
      if (!q) return true;
      return String(r.customer_name || '').toLowerCase().includes(q) || String(r.sr_no || '').toLowerCase().includes(q) || String(r.bill_no || '').toLowerCase().includes(q);
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Tagihan Rekening Air &amp; Pelunasan</h1>
            <p class="text-xs text-slate-500 mt-0.5">Terima pembayaran Tunai atau QRIS Dinamis 0%, cetak struk thermal 58mm &amp; kirim tagihan WA 1-klik.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <input id="pam-bill-search" type="search" value="${Utils.escapeHtml(uiState.search)}" placeholder="Cari No. SR atau nama warga..." class="px-3.5 py-2 rounded-xl border border-slate-200 text-xs" />
            <select id="pam-bill-status" class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold">
              <option value="Semua" ${uiState.billStatus === 'Semua' ? 'selected' : ''}>Semua Status</option>
              <option value="Belum Lunas" ${uiState.billStatus === 'Belum Lunas' ? 'selected' : ''}>Belum Lunas</option>
              <option value="Lunas" ${uiState.billStatus === 'Lunas' ? 'selected' : ''}>Lunas</option>
            </select>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500">
                <th class="py-2 pr-3">No. Tagihan / Periode</th>
                <th class="py-2 px-2">Pelanggan &amp; SR</th>
                <th class="py-2 px-2 text-right">Meter (m³)</th>
                <th class="py-2 px-2 text-right">Total</th>
                <th class="py-2 px-2">Status</th>
                <th class="py-2 pl-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${list.map((r) => `
                <tr class="hover:bg-slate-50/70">
                  <td class="py-2.5 pr-3">
                    <div class="font-mono font-bold text-slate-800">${Utils.escapeHtml(r.bill_no)}</div>
                    <div class="text-[11px] text-slate-500">${Utils.escapeHtml(r.period)}</div>
                  </td>
                  <td class="py-2.5 px-2">
                    <div class="font-bold text-slate-900">${Utils.escapeHtml(r.customer_name)}</div>
                    <div class="text-[11px] text-slate-500">${Utils.escapeHtml(r.sr_no)} • ${Utils.escapeHtml(r.block)}</div>
                  </td>
                  <td class="py-2.5 px-2 text-right font-mono tabular-nums">${r.prev_meter}→${r.curr_meter} (<strong>${r.usage_m3} m³</strong>)</td>
                  <td class="py-2.5 px-2 text-right font-mono font-extrabold text-slate-900 tabular-nums">${Utils.formatRp(r.total)}</td>
                  <td class="py-2.5 px-2">
                    <span class="font-bold ${r.status === 'Lunas' ? 'text-emerald-700' : 'text-rose-600'}">${Utils.escapeHtml(r.status)}</span>
                    ${r.method ? `<div class="text-[10px] text-slate-500">${Utils.escapeHtml(r.method)}</div>` : ''}
                  </td>
                  <td class="py-2.5 pl-2 text-right">
                    <div class="inline-flex items-center gap-1.5">
                      ${r.status !== 'Lunas' ? `<button type="button" data-pay-cash="${Utils.escapeHtml(r.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap">Lunasi</button>` : ''}
                      ${r.status !== 'Lunas' ? `<button type="button" data-pay-qris="${Utils.escapeHtml(r.id)}" class="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold whitespace-nowrap">QRIS 0%</button>` : ''}
                      <button type="button" data-print-bill="${Utils.escapeHtml(r.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold whitespace-nowrap">Struk</button>
                      <button type="button" data-wa-bill="${Utils.escapeHtml(r.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold whitespace-nowrap">WA</button>
                      ${role === 'pengurus' ? `<button type="button" data-del-bill="${Utils.escapeHtml(r.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ''}
                    </div>
                  </td>
                </tr>`).join('') || '<tr><td colspan="6" class="py-8 text-center text-slate-400">Belum ada data tagihan.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    const settleBill = (r, method) => {
      r.status = 'Lunas';
      r.paid_date = Utils.todayISO();
      r.method = method;
      saveData(tenant.id, d);
      appendCashflow(tenant.id, {
        date: r.paid_date,
        type: 'in',
        category: 'Tagihan Air SR',
        amount: r.total,
        description: `Pelunasan Air ${r.sr_no} (${r.customer_name}) — ${r.usage_m3} m³ [${method}]`,
        ref: r.bill_no,
      });
      UI.toast(`Tagihan ${r.bill_no} lunas (${method}) & masuk BKU.`, 'success');
      rerender();
      const cust = d.pamsimas_customers.find((c) => c.id === r.customer_id);
      openBillReceipt(tenant, r, cust);
    };

    container.querySelector('#pam-bill-search')?.addEventListener('input', (e) => { uiState.search = e.target.value; renderTagihan(container, tenant, d, rerender, role); });
    container.querySelector('#pam-bill-status')?.addEventListener('change', (e) => { uiState.billStatus = e.target.value; renderTagihan(container, tenant, d, rerender, role); });
    container.querySelectorAll('[data-pay-cash]').forEach((b) => b.addEventListener('click', () => {
      const r = d.pamsimas_readings.find((x) => x.id === b.dataset.payCash);
      if (r) settleBill(r, 'Tunai Loket');
    }));
    container.querySelectorAll('[data-pay-qris]').forEach((b) => b.addEventListener('click', () => {
      const r = d.pamsimas_readings.find((x) => x.id === b.dataset.payQris);
      if (!r) return;
      if (global.UI && typeof global.UI.openQrisModal === 'function') {
        global.UI.openQrisModal({
          tenant,
          merchantName: tenant.name,
          staticQris: (tenant.settings && tenant.settings.qris_static) || '',
          amount: Number(r.total || 0),
          title: `Bayar Rekening Air ${r.sr_no}`,
          subtitle: `${r.customer_name} • ${r.usage_m3} m³ (${r.period})`,
          onConfirmPaid: () => settleBill(r, 'QRIS Dinamis 0%'),
        });
      } else {
        settleBill(r, 'QRIS Dinamis 0%');
      }
    }));
    container.querySelectorAll('[data-print-bill]').forEach((b) => b.addEventListener('click', () => {
      const r = d.pamsimas_readings.find((x) => x.id === b.dataset.printBill);
      if (r) openBillReceipt(tenant, r, d.pamsimas_customers.find((c) => c.id === r.customer_id));
    }));
    container.querySelectorAll('[data-wa-bill]').forEach((b) => b.addEventListener('click', () => {
      const r = d.pamsimas_readings.find((x) => x.id === b.dataset.waBill);
      if (!r) return;
      const cust = d.pamsimas_customers.find((c) => c.id === r.customer_id);
      Utils.openWhatsApp(cust ? cust.phone_wa : '', `Halo *${r.customer_name}* (${r.sr_no}), tagihan air *${tenant.name}* periode *${r.period}* pemakaian *${r.usage_m3} m³* sebesar *${Utils.formatRp(r.total)}* (${r.status}). Terima kasih.`, r.customer_name);
    }));
    container.querySelectorAll('[data-del-bill]').forEach((b) => b.addEventListener('click', () => {
      d.pamsimas_readings = d.pamsimas_readings.filter((x) => x.id !== b.dataset.delBill);
      saveData(tenant.id, d);
      UI.toast('Tagihan dihapus.', 'info');
      rerender();
    }));
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderPelanggan(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Database Pelanggan Sambungan Rumah (SR)</h1>
            <p class="text-xs text-slate-500 mt-0.5">Kelola nomor SR, meteran terakhir, golongan tarif &amp; status sambungan aktif/segel.</p>
          </div>
          <button type="button" id="pam-add-cust" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold whitespace-nowrap">
            <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Pelanggan SR
          </button>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500">
                <th class="py-2 pr-3">No. SR &amp; Nama</th>
                <th class="py-2 px-2">Blok / Dusun</th>
                <th class="py-2 px-2">Golongan</th>
                <th class="py-2 px-2 text-right">Meter Akhir</th>
                <th class="py-2 px-2">Status</th>
                <th class="py-2 pl-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${d.pamsimas_customers.map((c) => `
                <tr class="hover:bg-slate-50/70">
                  <td class="py-2.5 pr-3">
                    <div class="font-bold text-slate-900">${Utils.escapeHtml(c.full_name)}</div>
                    <div class="font-mono text-[11px] text-sky-700">${Utils.escapeHtml(c.sr_no)} • ${Utils.escapeHtml(c.phone_wa || '-')}</div>
                  </td>
                  <td class="py-2.5 px-2 text-slate-700">${Utils.escapeHtml(c.block)}</td>
                  <td class="py-2.5 px-2 font-bold text-slate-800">${Utils.escapeHtml(c.tariff_code)}</td>
                  <td class="py-2.5 px-2 text-right font-mono font-bold">${Number(c.last_meter || 0)} m³</td>
                  <td class="py-2.5 px-2"><span class="font-bold ${c.status === 'Aktif' ? 'text-emerald-700' : 'text-rose-600'}">${Utils.escapeHtml(c.status)}</span></td>
                  <td class="py-2.5 pl-2 text-right">
                    <button type="button" data-toggle-sr="${Utils.escapeHtml(c.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold whitespace-nowrap">${c.status === 'Aktif' ? 'Segel' : 'Aktifkan'}</button>
                  </td>
                </tr>`).join('') || '<tr><td colspan="6" class="py-8 text-center text-slate-400">Belum ada pelanggan terdaftar.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#pam-add-cust')?.addEventListener('click', () => {
      const nextNo = 'SR-' + String(d.pamsimas_customers.length + 1).padStart(3, '0');
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Pelanggan Sambungan Rumah (SR)</h3>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="pam-cust-form" class="p-5 space-y-3 text-xs">
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Nomor SR</label><input name="sr_no" required value="${nextNo}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">Golongan Tarif</label><select name="tariff_code" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">${d.pamsimas_tariffs.map((t) => `<option value="${Utils.escapeHtml(t.code)}">${Utils.escapeHtml(t.code)} — ${Utils.escapeHtml(t.name)}</option>`).join('')}</select></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Nama Kepala Keluarga / Pelanggan</label><input name="full_name" required placeholder="Contoh: Bpk. Ahmad Suryadi" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Blok / Dusun / RT</label><input name="block" required placeholder="Dusun 1 - RT 02" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">No. WhatsApp</label><input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Angka Meter Awal (m³)</label><input name="last_meter" type="number" min="0" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
              <button type="submit" class="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold">Simpan Pelanggan</button>
            </div>
          </form>
        </div>`);
      document.getElementById('pam-cust-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        d.pamsimas_customers.push({
          id: 'sr-' + Date.now(),
          sr_no: String(fd.get('sr_no') || nextNo).trim(),
          full_name: String(fd.get('full_name') || '').trim(),
          block: String(fd.get('block') || '').trim(),
          phone_wa: String(fd.get('phone_wa') || '').trim(),
          tariff_code: String(fd.get('tariff_code') || 'RT'),
          last_meter: Number(fd.get('last_meter') || 0),
          status: 'Aktif',
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Pelanggan SR baru berhasil ditambahkan.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });

    container.querySelectorAll('[data-toggle-sr]').forEach((btn) => btn.addEventListener('click', () => {
      const c = d.pamsimas_customers.find((x) => x.id === btn.dataset.toggleSr);
      if (c) {
        c.status = c.status === 'Aktif' ? 'Segel' : 'Aktif';
        saveData(tenant.id, d);
        UI.toast(`Status ${c.sr_no} diubah ke ${c.status}.`, 'info');
        rerender();
      }
    }));
    if (global.refreshIcons) global.refreshIcons();
  }

  function renderTarif(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div>
          <h1 class="font-display text-xl font-extrabold text-slate-900">Skema Tarif Progresif &amp; Biaya Beban</h1>
          <p class="text-xs text-slate-500 mt-0.5">Sesuaikan tarif per m³ setiap lapisan kubikasi sesuai keputusan musyawarah KPSPAMS / BUMDes.</p>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          ${d.pamsimas_tariffs.map((t) => `
            <form data-tariff-form="${Utils.escapeHtml(t.id)}" class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs">
              <div class="flex items-center justify-between">
                <h2 class="font-display font-bold text-base text-slate-900">${Utils.escapeHtml(t.name)}</h2>
                <span class="font-mono font-bold text-sky-700">${Utils.escapeHtml(t.code)}</span>
              </div>
              <div><label class="block text-slate-600 font-semibold mb-1">Biaya Beban / Abonemen (Rp)</label><input name="admin_fee" type="number" min="0" value="${t.admin_fee}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <div class="grid grid-cols-2 gap-2">
                <div><label class="block text-slate-600 font-semibold mb-1">0–${t.tier1_max} m³ (Rp)</label><input name="tier1_rate" type="number" min="0" value="${t.tier1_rate}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
                <div><label class="block text-slate-600 font-semibold mb-1">${t.tier1_max + 1}–${t.tier2_max} m³ (Rp)</label><input name="tier2_rate" type="number" min="0" value="${t.tier2_rate}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              </div>
              <div><label class="block text-slate-600 font-semibold mb-1">&gt; ${t.tier2_max} m³ (Rp/m³)</label><input name="tier3_rate" type="number" min="0" value="${t.tier3_rate}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <button type="submit" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold">Simpan Tarif ${Utils.escapeHtml(t.code)}</button>
            </form>`).join('')}
        </div>
      </div>`;

    container.querySelectorAll('[data-tariff-form]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const t = d.pamsimas_tariffs.find((x) => x.id === form.dataset.tariffForm);
        if (!t) return;
        const fd = new FormData(form);
        t.admin_fee = Number(fd.get('admin_fee') || 0);
        t.tier1_rate = Number(fd.get('tier1_rate') || 0);
        t.tier2_rate = Number(fd.get('tier2_rate') || 0);
        t.tier3_rate = Number(fd.get('tier3_rate') || 0);
        saveData(tenant.id, d);
        UI.toast(`Tarif ${t.name} berhasil diperbarui.`, 'success');
        rerender();
      });
    });
  }

  function renderPortal(container, tenant, d, rerender) {
    const q = uiState.portalQuery.trim().toLowerCase();
    const matched = q ? d.pamsimas_readings.filter((r) => String(r.sr_no || '').toLowerCase().includes(q) || String(r.customer_name || '').toLowerCase().includes(q)) : [];

    container.innerHTML = `
      <div class="space-y-5">
        <div class="bg-sky-900 text-white rounded-2xl p-5 sm:p-6">
          <div class="text-xs font-bold text-sky-200 uppercase tracking-wider">Portal Pelanggan Air Bersih</div>
          <h1 class="font-display text-xl sm:text-2xl font-extrabold mt-1">${Utils.escapeHtml(tenant.name)}</h1>
          <p class="text-xs sm:text-sm text-sky-100 mt-1">Masukkan Nomor Sambungan Rumah (contoh: SR-001 atau SR-003) untuk cek pemakaian air m³ &amp; bayar QRIS 0%.</p>
          <div class="mt-4 flex flex-col sm:flex-row gap-2 max-w-lg">
            <input id="pam-portal-q" type="search" value="${Utils.escapeHtml(uiState.portalQuery)}" placeholder="Ketik No. SR (mis. SR-003) atau Nama..." class="flex-1 px-4 py-2.5 rounded-xl bg-white text-slate-900 text-xs font-semibold" />
            <button type="button" id="pam-portal-btn" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold whitespace-nowrap">Cek Tagihan Air</button>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
          ${q ? (matched.length ? `
            <div class="space-y-3">
              ${matched.map((r) => `
                <div class="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <div class="font-mono font-bold text-sky-700">${Utils.escapeHtml(r.bill_no)} • Periode ${Utils.escapeHtml(r.period)}</div>
                    <div class="font-bold text-sm text-slate-900 mt-0.5">${Utils.escapeHtml(r.customer_name)} (${Utils.escapeHtml(r.sr_no)})</div>
                    <div class="text-slate-600 mt-0.5">Meter: ${r.prev_meter} → ${r.curr_meter} m³ (Pemakaian <strong>${r.usage_m3} m³</strong>) • Status: <strong class="${r.status === 'Lunas' ? 'text-emerald-700' : 'text-rose-600'}">${Utils.escapeHtml(r.status)}</strong></div>
                  </div>
                  <div class="flex items-center gap-2">
                    <div class="font-mono font-extrabold text-base text-slate-900">${Utils.formatRp(r.total)}</div>
                    <button type="button" data-portal-print="${Utils.escapeHtml(r.id)}" class="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 whitespace-nowrap">Cetak Struk</button>
                  </div>
                </div>`).join('')}
            </div>` : `<div class="py-8 text-center text-xs text-slate-500">Data No. SR "${Utils.escapeHtml(uiState.portalQuery)}" tidak ditemukan.</div>`) : `<div class="py-8 text-center text-xs text-slate-500">Ketik Nomor SR atau nama pelanggan di kolom pencarian di atas untuk melihat rincian tagihan air.</div>`}
        </div>
      </div>`;

    const doSearch = () => { uiState.portalQuery = container.querySelector('#pam-portal-q').value; renderPortal(container, tenant, d, rerender); };
    container.querySelector('#pam-portal-btn')?.addEventListener('click', doSearch);
    container.querySelector('#pam-portal-q')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
    container.querySelectorAll('[data-portal-print]').forEach((b) => b.addEventListener('click', () => {
      const r = d.pamsimas_readings.find((x) => x.id === b.dataset.portalPrint);
      if (r) openBillReceipt(tenant, r, d.pamsimas_customers.find((c) => c.id === r.customer_id));
    }));
  }

  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.pamsimas_config;
    container.innerHTML = `
      <div class="space-y-5">
        <div>
          <h1 class="font-display text-xl font-extrabold text-slate-900">Pengaturan KPSPAMS / HIPPAM</h1>
          <p class="text-xs text-slate-500 mt-0.5">Atur nama pengurus, tanggal jatuh tempo, denda keterlambatan &amp; pesan kaki struk.</p>
        </div>
        <form id="pam-cfg-form" class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3.5 text-xs max-w-2xl">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label class="block font-bold text-slate-700 mb-1">Ketua KPSPAMS / HIPPAM</label><input name="chairman_name" value="${Utils.escapeHtml(cfg.chairman_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">Bendahara Air</label><input name="treasurer_name" value="${Utils.escapeHtml(cfg.treasurer_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div><label class="block font-bold text-slate-700 mb-1">Tanggal Jatuh Tempo (1–28)</label><input name="due_day" type="number" min="1" max="28" value="${Number(cfg.due_day || 20)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">Denda Telat (Rp)</label><input name="late_fee" type="number" min="0" value="${Number(cfg.late_fee || 5000)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
          </div>
          <div><label class="block font-bold text-slate-700 mb-1">Catatan Kaki Struk &amp; WhatsApp</label><textarea name="wa_footer" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-200">${Utils.escapeHtml(cfg.wa_footer || '')}</textarea></div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold">Simpan Pengaturan</button>
        </form>
        <div id="pam-shared-settings"></div>
      </div>`;
    container.querySelector('#pam-cfg-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      cfg.chairman_name = String(fd.get('chairman_name') || '').trim();
      cfg.treasurer_name = String(fd.get('treasurer_name') || '').trim();
      cfg.due_day = Number(fd.get('due_day') || 20);
      cfg.late_fee = Number(fd.get('late_fee') || 0);
      cfg.wa_footer = String(fd.get('wa_footer') || '').trim();
      saveData(tenant.id, d);
      UI.toast('Pengaturan KPSPAMS disimpan.', 'success');
      rerender();
    });
    const sharedHost = container.querySelector('#pam-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  global.AppPamsimas = { getNavItems, render };
})(window);
