/* ==========================================================================
   mdigi.my.id — app-pesantren.js
   Modul Lengkap: MDIGI PESANTREN & TAHFIDZ (app_type: 'pesantren')
   - Dashboard Pondok (+ Owner Visual Analytics otomatis untuk Pengasuh)
   - Syahriah / SPP Pondok (Tagihan Bulanan & Insidental, QRIS 0%, BKU, Kuitansi 58mm/A5)
   - Buku Mutaba'ah Tahfidz (Setoran Ziyadah / Muraja'ah, Predikat & Laporan WA Wali)
   - Dompet Uang Saku Cashless Santri (Terpisah dari Kas Pondok: Top-Up Wali & Jajan Kantin)
   - Perizinan & Kedisiplinan Santri (Izin Pulang/Sakit + Surat Izin WA)
   - Portal Wali Santri Read-Only (Cek NIS: Tagihan + QRIS, Mutaba'ah, Saldo Saku & Izin)
   ========================================================================== */

(function (global) {
  'use strict';

  const AppPesantren = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Pondok', icon: 'layout-dashboard' },
        { id: 'syahriah', label: 'Syahriah & SPP', icon: 'receipt' },
        { id: 'tahfidz', label: 'Mutabaah Tahfidz', icon: 'book-marked' },
        { id: 'saku', label: 'Uang Saku Santri', icon: 'wallet' },
        { id: 'izin', label: 'Izin & Disiplin', icon: 'shield-check' },
        { id: 'wali', label: 'Portal Wali & PSB', icon: role === 'wali' ? 'graduation-cap' : 'user-check' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('pesantren', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      if (!Array.isArray(tenant.data.santri)) tenant.data.santri = [];
      if (!Array.isArray(tenant.data.bills)) tenant.data.bills = [];
      if (!Array.isArray(tenant.data.tahfidz)) tenant.data.tahfidz = [];
      if (!Array.isArray(tenant.data.wallet_tx)) tenant.data.wallet_tx = [];
      if (!Array.isArray(tenant.data.permits)) tenant.data.permits = [];
      if (!Array.isArray(tenant.data.psb_applicants)) tenant.data.psb_applicants = [];
      if (!tenant.data.psb_config || typeof tenant.data.psb_config !== 'object') {
        tenant.data.psb_config = {
          is_open: true,
          academic_year: '2026/2027',
          reg_fee: 200000,
          quota: 100,
          default_kamar: 'Asrama Baru',
        };
      }
      if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
      return tenant.data;
    },

    computeWalletMap(tenant) {
      const data = this.ensureData(tenant);
      const map = {};
      data.santri.forEach((s) => {
        map[s.id] = 0;
      });
      data.wallet_tx.forEach((tx) => {
        if (map[tx.santri_id] === undefined) map[tx.santri_id] = 0;
        map[tx.santri_id] += tx.type === 'topup' ? Number(tx.amount || 0) : -Number(tx.amount || 0);
      });
      return map;
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('pesantren', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'dashboard';

      if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'syahriah') {
        this.renderSyahriahView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'tahfidz') {
        this.renderTahfidzView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'saku') {
        this.renderSakuView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'izin') {
        this.renderIzinView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'wali') {
        this.renderWaliPortal(container, tenant, { readOnly, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD PONDOK ---------------- */
    renderDashboard(container, tenant, { readOnly, onNavigate }) {
      const data = this.ensureData(tenant);
      const santri = data.santri;
      const bills = data.bills;
      const tahfidz = data.tahfidz;
      const permits = data.permits;
      const walletMap = this.computeWalletMap(tenant);

      const totalKasIn = tenant.cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalKasOut = tenant.cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
      const saldoKas = totalKasIn - totalKasOut;

      const curMonth = currentMonthISO();
      const monthIn = tenant.cashflow.filter((c) => c.type === 'in' && String(c.date || '').startsWith(curMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthOut = tenant.cashflow.filter((c) => c.type === 'out' && String(c.date || '').startsWith(curMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const surplusBulanIni = monthIn - monthOut;

      const totalUangSaku = Object.values(walletMap).reduce((s, v) => s + v, 0);
      const totalBill = bills.reduce((s, b) => s + Number(b.amount || 0), 0);
      const paidBill = bills.filter((b) => b.status === 'lunas').reduce((s, b) => s + Number(b.amount || 0), 0);
      const unpaidBills = bills.filter((b) => b.status !== 'lunas');
      const totalTunggakan = unpaidBills.reduce((s, b) => s + Number(b.amount || 0), 0);
      const pctLunas = totalBill > 0 ? Math.round((paidBill / totalBill) * 100) : 100;
      const activePermits = permits.filter((p) => p.status === 'Di Luar Pondok');

      const sMap = Object.fromEntries(santri.map((s) => [s.id, s]));
      const unpaidHtml =
        unpaidBills.length === 0
          ? ''
          : unpaidBills
              .slice(0, 6)
              .map((b) => {
                const st = sMap[b.santri_id] || { name: 'Santri', kamar: '-' };
                return `
                  <div class="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <div class="min-w-0">
                      <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(st.name)}</div>
                      <div class="text-xs text-slate-500 truncate">${escapeHtml(st.kamar || 'Asrama')} · ${escapeHtml(b.title)}</div>
                    </div>
                    <div class="shrink-0 flex items-center gap-2.5">
                      <span class="font-mono text-xs font-bold text-rose-600 tabular-nums">${formatRp(b.amount)}</span>
                      <button type="button" data-pes-wa-bill="${b.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                        <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Pondok — ${tenant.name}`,
        subtitle: `${santri.length} santri mukim · ${tahfidz.length} catatan tahfidz · Periode ${curMonth}`,
        primaryAction: !readOnly ? { id: 'pes-goto-syahriah', label: 'Loket Syahriah', icon: 'receipt', tab: 'syahriah' } : null,
        secondaryAction: !readOnly ? { id: 'pes-goto-tahfidz', label: 'Catat Tahfidz', icon: 'book-marked', tab: 'tahfidz' } : null,
        todoTitle: 'Pantauan Pondok Hari Ini',
        todos: [
          { label: 'Tunggakan Syahriah', value: unpaidBills.length, tone: unpaidBills.length > 0 ? 'rose' : 'emerald', tab: 'syahriah', hint: `${pctLunas}% tertagih` },
          { label: 'Setoran Tahfidz', value: tahfidz.length, tone: 'cyan', tab: 'tahfidz', hint: 'Buku Mutabaah' },
          { label: 'Santri Izin Keluar', value: activePermits.length, tone: activePermits.length > 0 ? 'amber' : 'emerald', tab: 'izin', hint: 'Belum kembali' },
          { label: 'Dana Uang Saku', value: santri.length, tone: 'neutral', tab: 'saku', hint: formatRp(totalUangSaku) },
        ],
        shortcuts: !readOnly
          ? [
              { label: 'Syahriah Pondok', sub: 'Tagih WA & QRIS', icon: 'receipt', tab: 'syahriah', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Setoran Tahfidz', sub: 'Ziyadah & Murajaah', icon: 'book-marked', tab: 'tahfidz', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Uang Saku', sub: 'Top-up & Kantin', icon: 'wallet', tab: 'saku', accent: 'bg-amber-50 text-amber-700' },
              { label: 'Portal Wali', sub: 'Cek NIS Santri', icon: 'user-check', tab: 'wali', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [],
        kpis: [
          {
            label: saldoKas < 0 ? 'Saldo Kas Pondok (Minus)' : 'Saldo Kas Operasional',
            value: formatRp(saldoKas),
            sub: `Masuk ${formatRp(totalKasIn)} · Keluar ${formatRp(totalKasOut)}`,
            tone: saldoKas < 0 ? 'rose' : 'neutral',
          },
          {
            label: 'Titipan Uang Saku Santri',
            value: formatRp(totalUangSaku),
            sub: `Terpisah dari kas pondok (${santri.length} santri)`,
            tone: 'cyan',
          },
          {
            label: surplusBulanIni < 0 ? 'Defisit Bulan Ini' : 'Surplus Bulan Ini',
            value: formatSignedRp(surplusBulanIni),
            sub: `Masuk ${formatRp(monthIn)} · Keluar ${formatRp(monthOut)}`,
            tone: surplusBulanIni >= 0 ? 'emerald' : 'rose',
          },
          {
            label: 'Total Tunggakan Syahriah',
            value: formatRp(totalTunggakan),
            metaRight: `${pctLunas}% Lunas`,
            progressPct: pctLunas,
            sub: `${unpaidBills.length} tagihan belum lunas`,
            tone: totalTunggakan > 0 ? 'rose' : 'emerald',
          },
        ],
        chart: {
          id: 'pesantren-dash-chart',
          title: 'Arus Kas Operasional Pondok',
          subtitle: 'Pemasukan Syahriah & Infaq vs Pengeluaran Dapur, Listrik & Bisaroh',
        },
        list: {
          title: 'Tunggakan Syahriah Aktif',
          subtitle: 'Kirim pengingat tagihan santun ke WA wali santri',
          actionLabel: 'Kelola Semua →',
          actionTab: 'syahriah',
          countLabel: `${unpaidBills.length} tagihan`,
          emptyText: 'Alhamdulillah, seluruh tagihan syahriah saat ini lunas.',
          bodyHtml: unpaidHtml,
        },
        onNavigate,
      });

      refreshIcons();

      const byDate = {};
      tenant.cashflow.forEach((c) => {
        if (!byDate[c.date]) byDate[c.date] = { in: 0, out: 0 };
        byDate[c.date][c.type] += Number(c.amount || 0);
      });
      const dates = Object.keys(byDate).sort();
      ChartRegistry.register('pesantren-dash-chart', {
        type: 'bar',
        data: {
          labels: dates.length ? dates.map(formatDateID) : ['Belum ada mutasi'],
          datasets: [
            { label: 'Pemasukan Pondok', data: dates.length ? dates.map((d) => byDate[d].in) : [0], backgroundColor: '#10b981', borderRadius: 6 },
            { label: 'Pengeluaran Pondok', data: dates.length ? dates.map((d) => byDate[d].out) : [0], backgroundColor: '#f43f5e', borderRadius: 6 },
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

      container.querySelectorAll('[data-pes-wa-bill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-pes-wa-bill'));
          if (b && sMap[b.santri_id]) this.openBillWaReminder(tenant, sMap[b.santri_id], b);
        });
      });
    },

    /* ---------------- 2. SYAHRIAH & SPP PONDOK ---------------- */
    renderSyahriahView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const santri = data.santri;
      const bills = data.bills;
      const sMap = Object.fromEntries(santri.map((s) => [s.id, s]));
      const filterStatus = container.dataset.pesBillStatus || 'all';
      const searchVal = (container.dataset.pesBillSearch || '').toLowerCase();

      const filtered = bills.filter((b) => {
        const st = sMap[b.santri_id] || { name: '', nis: '', kamar: '' };
        const matchStatus = filterStatus === 'all' || (filterStatus === 'lunas' ? b.status === 'lunas' : b.status !== 'lunas');
        const matchText =
          !searchVal ||
          String(st.name).toLowerCase().includes(searchVal) ||
          String(st.nis).toLowerCase().includes(searchVal) ||
          String(b.title).toLowerCase().includes(searchVal);
        return matchStatus && matchText;
      });

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Syahriah & Tagihan Pondok</h2>
              <p class="text-sm text-slate-500 mt-0.5">Kelola santri mukim, tagihan syahriah bulanan/kitab, pembayaran QRIS 0% otomatis masuk BKU, & kuitansi 58mm/A5.</p>
            </div>
            ${
              !readOnly
                ? `<div class="flex flex-wrap items-center gap-2">
                    <button type="button" id="pes-add-santri-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50">
                      <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Santri
                    </button>
                    <button type="button" id="pes-add-bill-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
                      <i data-lucide="plus" class="w-4 h-4"></i> Terbitkan Tagihan
                    </button>
                  </div>`
                : ''
            }
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              ${[
                { id: 'all', label: 'Semua (' + bills.length + ')' },
                { id: 'belum', label: 'Tunggakan (' + bills.filter((b) => b.status !== 'lunas').length + ')' },
                { id: 'lunas', label: 'Lunas (' + bills.filter((b) => b.status === 'lunas').length + ')' },
              ]
                .map(
                  (t) => `<button type="button" data-pes-filter="${t.id}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    filterStatus === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${t.label}</button>`
                )
                .join('')}
            </div>
            <div class="relative w-full sm:w-64">
              <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input type="text" id="pes-bill-search" value="${escapeHtml(container.dataset.pesBillSearch || '')}" placeholder="Cari NIS, santri, tagihan..." class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Santri & Kamar</th>
                    <th class="py-3 px-4">Tagihan</th>
                    <th class="py-3 px-4 text-right">Nominal</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    filtered.length === 0
                      ? '<tr><td colspan="5" class="py-10 text-center text-slate-400">Tidak ada tagihan syahriah yang cocok.</td></tr>'
                      : filtered
                          .map((b) => {
                            const st = sMap[b.santri_id] || { name: 'Santri', nis: '-', kamar: '-', wali: '-' };
                            const isPaid = b.status === 'lunas';
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                                  <div class="text-xs text-slate-500 font-mono">${escapeHtml(st.nis)} · ${escapeHtml(st.kamar || '-')} · Wali: ${escapeHtml(st.wali || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4">
                                  <div class="font-medium text-slate-800">${escapeHtml(b.title)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(b.kind || 'Syahriah')}${isPaid ? ' · ' + escapeHtml(b.method) + ' · ' + formatDateID(b.paid_at) : ''}</div>
                                </td>
                                <td class="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">${formatRp(b.amount)}</td>
                                <td class="py-3.5 px-4 whitespace-nowrap">
                                  ${
                                    isPaid
                                      ? '<span class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>Lunas</span>'
                                      : '<span class="inline-flex items-center gap-1 text-xs font-semibold text-rose-600"><i data-lucide="clock" class="w-3.5 h-3.5"></i>Belum Lunas</span>'
                                  }
                                </td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  <div class="inline-flex items-center gap-1.5">
                                    ${
                                      isPaid
                                        ? `<button type="button" data-pes-print="${b.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
                                            <i data-lucide="printer" class="w-3.5 h-3.5"></i>Kuitansi
                                          </button>`
                                        : `
                                          <button type="button" data-pes-wa="${b.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                                            <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>Tagih WA
                                          </button>
                                          ${
                                            !readOnly
                                              ? `<button type="button" data-pes-qris="${b.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50 text-xs font-semibold text-cyan-800 hover:bg-cyan-100">
                                                  <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>QRIS
                                                </button>
                                                <button type="button" data-pes-pay="${b.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Bayar</button>`
                                              : ''
                                          }
                                        `
                                    }
                                  </div>
                                </td>
                              </tr>
                            `;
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

      container.querySelectorAll('[data-pes-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.pesBillStatus = btn.getAttribute('data-pes-filter');
          this.renderSyahriahView(container, API.getTenant(tenant.id), { readOnly, onMutate });
        });
      });

      const searchEl = document.getElementById('pes-bill-search');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          container.dataset.pesBillSearch = searchEl.value;
          this.renderSyahriahView(container, API.getTenant(tenant.id), { readOnly, onMutate });
          const ref = document.getElementById('pes-bill-search');
          if (ref) {
            ref.focus();
            ref.setSelectionRange(ref.value.length, ref.value.length);
          }
        });
      }

      const settleBill = (billId, method) => {
        let paidBill = null;
        let stObj = null;
        API.updateTenant(tenant.id, (t) => {
          const d = this.ensureData(t);
          const b = d.bills.find((x) => x.id === billId);
          if (!b || b.status === 'lunas') return;
          stObj = d.santri.find((s) => s.id === b.santri_id);
          const recNo = 'SYH-' + todayISO().replace(/-/g, '').slice(2) + '-' + String(d.bills.filter((x) => x.status === 'lunas').length + 1).padStart(3, '0');
          b.status = 'lunas';
          b.paid_at = todayISO();
          b.method = method;
          b.receipt_no = recNo;
          paidBill = Object.assign({}, b);
          t.cashflow.push({
            id: 'cf-' + Date.now(),
            date: todayISO(),
            type: 'in',
            category: b.kind || 'Syahriah Pondok',
            description: `${b.title} - ${stObj ? stObj.name : 'Santri'} (${method})`,
            amount: Number(b.amount || 0),
            ref: recNo,
          });
        });
        if (paidBill && stObj) {
          UI.toast(`Pembayaran syahriah ${stObj.name} lunas & masuk BKU.`, 'success');
          if (onMutate) onMutate();
          this.renderSyahriahView(container, API.getTenant(tenant.id), { readOnly, onMutate });
          this.openReceiptPrint(API.getTenant(tenant.id), stObj, paidBill);
        }
      };

      container.querySelectorAll('[data-pes-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-pes-wa'));
          if (b && sMap[b.santri_id]) this.openBillWaReminder(tenant, sMap[b.santri_id], b);
        });
      });

      container.querySelectorAll('[data-pes-print]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-pes-print'));
          if (b && sMap[b.santri_id]) this.openReceiptPrint(tenant, sMap[b.santri_id], b);
        });
      });

      container.querySelectorAll('[data-pes-qris]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-pes-qris'));
          const st = b && sMap[b.santri_id];
          if (!b || !st) return;
          UI.openQrisModal({
            title: 'QRIS Dinamis — ' + b.title,
            subtitle: `${st.name} (NIS ${st.nis})`,
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: Number(b.amount || 0),
            waPhone: st.wa,
            waName: st.wali || 'Wali ' + st.name,
            waMessage: `Assalamu'alaikum ${st.wali}, berikut tagihan ${b.title} ananda ${st.name} (NIS ${st.nis}) di ${tenant.name} sebesar ${formatRp(b.amount)}.`,
            onConfirmPaid: () => settleBill(b.id, 'QRIS'),
          });
        });
      });

      container.querySelectorAll('[data-pes-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-pes-pay'));
          const st = b && sMap[b.santri_id];
          if (!b || !st) return;
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Terima Pembayaran Syahriah</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="pes-pay-form" class="p-6 space-y-4">
                <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
                  <div class="font-bold text-slate-900 text-sm">${escapeHtml(st.name)} (NIS ${escapeHtml(st.nis)})</div>
                  <div class="text-slate-600">${escapeHtml(b.title)}</div>
                  <div class="font-mono text-base font-extrabold text-emerald-700 pt-1">${formatRp(b.amount)}</div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Metode Pembayaran</label>
                  <select name="method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="Tunai">Tunai di Bendahara</option>
                    <option value="Transfer">Transfer Rekening Pondok</option>
                    <option value="QRIS">QRIS Pondok</option>
                  </select>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Proses Lunas & Cetak</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('pes-pay-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const method = String(new FormData(form).get('method') || 'Tunai');
              UI.closeModal();
              settleBill(b.id, method);
            });
          }
        });
      });

      const addSantriBtn = document.getElementById('pes-add-santri-btn');
      if (addSantriBtn && !readOnly) {
        addSantriBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Santri Baru</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="pes-santri-form" class="p-6 space-y-3.5">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">NIS Santri</label>
                    <input type="text" name="nis" value="SNT-0${santri.length + 1}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Kamar / Asrama</label>
                    <input type="text" name="kamar" placeholder="Asrama Abu Bakar 2" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap Santri</label>
                  <input type="text" name="name" required placeholder="Misal: Muhammad Zaidan" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Halaqah / Musyrif</label>
                    <input type="text" name="halaqah" placeholder="Ust. Ahmad" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Capaian Juz Awal</label>
                    <input type="number" name="current_juz" value="1" min="0" max="30" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Wali Santri</label>
                    <input type="text" name="wali" required placeholder="Bpk. Hendra" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. WA Wali</label>
                    <input type="text" name="wa" required placeholder="0812xxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Santri</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('pes-santri-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.santri.unshift({
                  id: 'snt-' + Date.now(),
                  nis: String(fd.get('nis')).trim(),
                  name: String(fd.get('name')).trim(),
                  kamar: String(fd.get('kamar')).trim(),
                  halaqah: String(fd.get('halaqah')).trim(),
                  current_juz: Math.max(0, Math.min(30, Number(fd.get('current_juz')) || 0)),
                  wali: String(fd.get('wali')).trim(),
                  wa: String(fd.get('wa')).trim(),
                });
              });
              UI.closeModal();
              UI.toast('Data santri baru berhasil ditambahkan.', 'success');
              if (onMutate) onMutate();
              this.renderSyahriahView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }

      const addBillBtn = document.getElementById('pes-add-bill-btn');
      if (addBillBtn && !readOnly) {
        addBillBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Terbitkan Tagihan Syahriah / Pondok</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="pes-bill-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Santri</label>
                  <select name="santri_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="ALL">Semua Santri (${santri.length} santri)</option>
                    ${santri.map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.nis)})</option>`).join('')}
                  </select>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Kategori</label>
                    <select name="kind" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      <option value="Syahriah Bulanan">Syahriah Bulanan</option>
                      <option value="Uang Makan & Asrama">Uang Makan & Asrama</option>
                      <option value="Kitab & Seragam">Kitab & Seragam</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal (Rp)</label>
                    <input type="number" name="amount" value="750000" min="1000" step="5000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Judul Tagihan</label>
                  <input type="text" name="title" required placeholder="Misal: Syahriah & Makan Bulan Ini" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Terbitkan</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('pes-bill-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const target = fd.get('santri_id');
              const ids = target === 'ALL' ? santri.map((s) => s.id) : [target];
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                ids.forEach((sid, idx) => {
                  d.bills.unshift({
                    id: 'pbill-' + Date.now() + '-' + idx,
                    santri_id: sid,
                    title: String(fd.get('title')).trim(),
                    kind: String(fd.get('kind') || 'Syahriah Bulanan'),
                    amount: Math.max(0, Number(fd.get('amount')) || 0),
                    status: 'belum',
                    paid_at: null,
                    method: null,
                    receipt_no: null,
                  });
                });
              });
              UI.closeModal();
              UI.toast(`${ids.length} tagihan syahriah berhasil diterbitkan.`, 'success');
              if (onMutate) onMutate();
              this.renderSyahriahView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }
    },

    /* ---------------- 3. BUKU MUTABA'AH TAHFIDZ ---------------- */
    renderTahfidzView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const santri = data.santri;
      const tahfidz = data.tahfidz;
      const sMap = Object.fromEntries(santri.map((s) => [s.id, s]));

      const todayCount = tahfidz.filter((x) => x.date === todayISO()).length;
      const mumtazCount = tahfidz.filter((x) => x.grade === 'Mumtaz').length;

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Buku Mutaba'ah Tahfidz Digital</h2>
              <p class="text-sm text-slate-500 mt-0.5">Catat setoran Ziyadah (hafalan baru) & Muraja'ah santri, lalu kirim laporan perkembangan 1-klik ke WA wali santri.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="pes-add-tahfidz-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
                    <i data-lucide="book-plus" class="w-4 h-4"></i> Catat Setoran Hafalan
                  </button>`
                : ''
            }
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500">Total Catatan Setoran</div>
              <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">${tahfidz.length}</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500">Setoran Hari Ini</div>
              <div class="font-mono text-2xl font-bold text-cyan-700 tabular-nums mt-1">${todayCount}</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500">Predikat Mumtaz (Lancar)</div>
              <div class="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">${mumtazCount}</div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Tanggal</th>
                    <th class="py-3 px-4">Santri & Halaqah</th>
                    <th class="py-3 px-4">Setoran (Juz · Surat & Ayat)</th>
                    <th class="py-3 px-4">Jenis & Predikat</th>
                    <th class="py-3 px-4 text-right">Lapor WA Wali</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    tahfidz.length === 0
                      ? '<tr><td colspan="5" class="py-10 text-center text-slate-400">Belum ada setoran tahfidz tercatat.</td></tr>'
                      : tahfidz
                          .map((r) => {
                            const st = sMap[r.santri_id] || { name: 'Santri', halaqah: '-' };
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">${formatDateID(r.date)}</td>
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(r.ustadz || st.halaqah || 'Musyrif')}</div>
                                </td>
                                <td class="py-3.5 px-4">
                                  <div class="font-medium text-slate-800">Juz ${Number(r.juz || 30)} · ${escapeHtml(r.surah)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(r.note || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4 whitespace-nowrap">
                                  <div class="text-xs font-semibold ${r.type === 'Ziyadah' ? 'text-cyan-700' : 'text-slate-700'}">${escapeHtml(r.type)}</div>
                                  <div class="text-xs font-bold ${
                                    r.grade === 'Mumtaz' ? 'text-emerald-700' : r.grade === 'Perlu Diulang' ? 'text-rose-600' : 'text-amber-700'
                                  }">${escapeHtml(r.grade)}</div>
                                </td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  <button type="button" data-wa-tahfidz="${r.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                    <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> Kirim WA
                                  </button>
                                </td>
                              </tr>
                            `;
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

      const addBtn = document.getElementById('pes-add-tahfidz-btn');
      if (addBtn && !readOnly) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Catat Setoran Hafalan Santri</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="pes-tahfidz-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Santri</label>
                  <select name="santri_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    ${santri.map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (Capaian: ${Number(s.current_juz || 0)} Juz)</option>`).join('')}
                  </select>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jenis Setoran</label>
                    <select name="type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      <option value="Ziyadah">Ziyadah (Hafalan Baru)</option>
                      <option value="Muraja'ah">Muraja'ah (Ulang Hafalan)</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Juz (1–30)</label>
                    <input type="number" name="juz" value="30" min="1" max="30" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Surat & Ayat</label>
                  <input type="text" name="surah" required placeholder="Misal: QS. An-Naba ayat 1–20" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Predikat Kelancaran</label>
                    <select name="grade" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      <option value="Mumtaz">Mumtaz (Sangat Lancar)</option>
                      <option value="Jayyid Jiddan">Jayyid Jiddan (Baik Sekali)</option>
                      <option value="Jayyid">Jayyid (Baik)</option>
                      <option value="Perlu Diulang">Perlu Diulang</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Ustadz Penyimak</label>
                    <input type="text" name="ustadz" value="Ust. Ahmad" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Catatan Tajwid / Makhroj</label>
                  <input type="text" name="note" placeholder="Misal: Mad thabi'i sudah rapi, tingkatkan ghunnah" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Simpan Setoran</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('pes-tahfidz-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const sid = String(fd.get('santri_id'));
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.tahfidz.unshift({
                  id: 'thf-' + Date.now(),
                  date: todayISO(),
                  santri_id: sid,
                  type: String(fd.get('type') || 'Ziyadah'),
                  juz: Math.max(1, Math.min(30, Number(fd.get('juz')) || 30)),
                  surah: String(fd.get('surah')).trim(),
                  grade: String(fd.get('grade') || 'Mumtaz'),
                  ustadz: String(fd.get('ustadz')).trim(),
                  note: String(fd.get('note') || '').trim(),
                });
              });
              UI.closeModal();
              UI.toast('Setoran tahfidz santri berhasil dicatat.', 'success');
              if (onMutate) onMutate();
              this.renderTahfidzView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }

      container.querySelectorAll('[data-wa-tahfidz]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = tahfidz.find((x) => x.id === btn.getAttribute('data-wa-tahfidz'));
          const st = r && sMap[r.santri_id];
          if (!r || !st) return;
          UI.openWaModal({
            phone: st.wa,
            recipientName: st.wali || 'Wali ' + st.name,
            title: 'Kirim Laporan Mutabaah Tahfidz ke WA Wali',
            message:
              `Assalamu'alaikum Bpk/Ibu *${st.wali || 'Wali Santri'}*,\n\n` +
              `Berikut laporan setoran tahfidz ananda *${st.name}* di *${tenant.name}*:\n` +
              `• Tanggal: ${formatDateID(r.date)}\n` +
              `• Jenis: *${r.type}*\n` +
              `• Hafalan: *Juz ${r.juz} — ${r.surah}*\n` +
              `• Predikat: *${r.grade}*\n` +
              `• Penyimak: ${r.ustadz}\n` +
              (r.note ? `• Catatan: ${r.note}\n` : '') +
              `\nSemoga Allah memudahkan hafalan ananda & menjadikannya hafidz Qur'an. Aamiin.`,
          });
        });
      });
    },

    /* ---------------- 4. DOMPET UANG SAKU CASHLESS SANTRI ---------------- */
    renderSakuView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const santri = data.santri;
      const walletTx = data.wallet_tx;
      const walletMap = this.computeWalletMap(tenant);
      const totalTitipan = Object.values(walletMap).reduce((s, v) => s + v, 0);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Dompet Uang Saku Cashless Santri</h2>
              <p class="text-sm text-slate-500 mt-0.5">Santri tidak perlu pegang uang tunai di asrama. Dana titipan wali dicatat terpisah dari kas operasional pondok.</p>
            </div>
            <div class="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-right">
              <div class="text-xs text-slate-500">Total Dana Titipan Uang Saku</div>
              <div class="font-mono text-lg font-bold text-cyan-700 tabular-nums">${formatRp(totalTitipan)}</div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">NIS</th>
                    <th class="py-3 px-4">Nama Santri & Asrama</th>
                    <th class="py-3 px-4 text-right">Transaksi</th>
                    <th class="py-3 px-4 text-right">Saldo Uang Saku</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${santri
                    .map((st) => {
                      const bal = walletMap[st.id] || 0;
                      const cnt = walletTx.filter((x) => x.santri_id === st.id).length;
                      return `
                        <tr class="hover:bg-slate-50/70 transition-colors">
                          <td class="py-3.5 px-4 font-mono text-xs text-slate-600">${escapeHtml(st.nis)}</td>
                          <td class="py-3.5 px-4">
                            <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                            <div class="text-xs text-slate-500">${escapeHtml(st.kamar || '-')} · Wali: ${escapeHtml(st.wali || '-')}</div>
                          </td>
                          <td class="py-3.5 px-4 text-right font-mono text-xs text-slate-500">${cnt} mutasi</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums font-bold ${bal < 20000 ? 'text-amber-700' : 'text-cyan-700'}">${formatRp(bal)}</td>
                          <td class="py-3.5 px-4 text-right whitespace-nowrap">
                            <div class="inline-flex items-center gap-1.5">
                              ${
                                !readOnly
                                  ? `<button type="button" data-saku-tx="topup:${st.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Top-Up</button>
                                     <button type="button" data-saku-tx="spend:${st.id}" class="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100">Jajan / Tarik</button>`
                                  : ''
                              }
                              <button type="button" data-saku-wa="${st.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                              </button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      container.querySelectorAll('[data-saku-tx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const [mode, sid] = btn.getAttribute('data-saku-tx').split(':');
          const st = santri.find((x) => x.id === sid);
          if (!st || readOnly) return;
          const bal = walletMap[sid] || 0;
          const isTopup = mode === 'topup';
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">${isTopup ? 'Top-Up Uang Saku Santri' : 'Catat Jajan / Penarikan Santri'}</h3>
                  <p class="text-xs text-slate-500">${escapeHtml(st.name)} · Saldo saat ini: ${formatRp(bal)}</p>
                </div>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="pes-saku-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal (Rp)</label>
                  <input type="number" name="amount" value="${isTopup ? 100000 : 15000}" min="1000" step="1000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Keterangan</label>
                  <input type="text" name="note" value="${isTopup ? 'Titipan uang saku dari wali' : 'Belanja kantin pondok'}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg ${isTopup ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'} text-white text-sm font-semibold">Simpan Transaksi</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('pes-saku-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const amt = Math.max(0, Math.round(Number(fd.get('amount')) || 0));
              if (amt <= 0) {
                UI.toast('Nominal harus lebih dari Rp 0.', 'warning');
                return;
              }
              if (!isTopup && amt > bal) {
                UI.toast(`Saldo uang saku ${st.name} tidak mencukupi (tersedia ${formatRp(bal)}).`, 'warning');
                return;
              }
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.wallet_tx.unshift({
                  id: 'wtx-' + Date.now(),
                  date: todayISO(),
                  santri_id: sid,
                  type: isTopup ? 'topup' : 'spend',
                  amount: amt,
                  note: String(fd.get('note') || '').trim(),
                });
              });
              UI.closeModal();
              UI.toast(`${isTopup ? 'Top-up' : 'Pengeluaran'} uang saku ${st.name} (${formatRp(amt)}) tercatat.`, 'success');
              if (onMutate) onMutate();
              this.renderSakuView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      });

      container.querySelectorAll('[data-saku-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = santri.find((x) => x.id === btn.getAttribute('data-saku-wa'));
          if (!st) return;
          const bal = walletMap[st.id] || 0;
          UI.openWaModal({
            phone: st.wa,
            recipientName: st.wali || 'Wali ' + st.name,
            title: 'Kirim Info Saldo Uang Saku ke WA Wali',
            message:
              `Assalamu'alaikum Bpk/Ibu *${st.wali || 'Wali Santri'}*,\n\n` +
              `Berikut informasi saldo uang saku cashless ananda *${st.name}* (NIS ${st.nis}) di *${tenant.name}*:\n` +
              `• Saldo Saat Ini: *${formatRp(bal)}*\n\n` +
              (bal < 25000 ? `Saldo uang saku ananda mulai menipis. Bpk/Ibu dapat melakukan top-up via transfer/QRIS pondok.` : `Terima kasih atas perhatian Bpk/Ibu.`),
          });
        });
      });
    },

    /* ---------------- 5. IZIN & KEDISIPLINAN SANTRI ---------------- */
    renderIzinView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const santri = data.santri;
      const permits = data.permits;
      const sMap = Object.fromEntries(santri.map((s) => [s.id, s]));

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Perizinan & Kedisiplinan Santri</h2>
              <p class="text-sm text-slate-500 mt-0.5">Pantau santri izin pulang/sakit, catat penjemput, jadwal kembali, & kirim surat izin digital via WhatsApp.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="pes-add-permit-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
                    <i data-lucide="file-plus" class="w-4 h-4"></i> Catat Izin Santri
                  </button>`
                : ''
            }
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Santri & Kamar</th>
                    <th class="py-3 px-4">Alasan & Penjemput</th>
                    <th class="py-3 px-4">Jadwal Keluar – Kembali</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    permits.length === 0
                      ? '<tr><td colspan="5" class="py-10 text-center text-slate-400">Belum ada catatan perizinan santri.</td></tr>'
                      : permits
                          .map((p) => {
                            const st = sMap[p.santri_id] || { name: 'Santri', kamar: '-' };
                            const isOut = p.status === 'Di Luar Pondok';
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(st.kamar || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4">
                                  <div class="font-medium text-slate-800">${escapeHtml(p.reason)}</div>
                                  <div class="text-xs text-slate-500">Penjemput: ${escapeHtml(p.picker || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                                  ${formatDateID(p.date_out)} → ${formatDateID(p.date_return)}
                                </td>
                                <td class="py-3.5 px-4 whitespace-nowrap">
                                  <span class="text-xs font-semibold ${isOut ? 'text-amber-700' : 'text-emerald-700'}">${escapeHtml(p.status)}</span>
                                </td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  <div class="inline-flex items-center gap-1.5">
                                    <button type="button" data-permit-wa="${p.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                      <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> Surat WA
                                    </button>
                                    ${
                                      isOut && !readOnly
                                        ? `<button type="button" data-permit-back="${p.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Sudah Kembali</button>`
                                        : ''
                                    }
                                  </div>
                                </td>
                              </tr>
                            `;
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

      const addBtn = document.getElementById('pes-add-permit-btn');
      if (addBtn && !readOnly) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Buat Surat Izin Santri</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="pes-permit-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Santri</label>
                  <select name="santri_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    ${santri.map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.kamar || '-')})</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Keperluan / Alasan Izin</label>
                  <input type="text" name="reason" required placeholder="Misal: Izin pulang acara keluarga / kontrol dokter" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Penjemput</label>
                  <input type="text" name="picker" required placeholder="Misal: Ayah Kandung (Bpk. Ridwan)" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Tanggal Keluar</label>
                    <input type="date" name="date_out" value="${todayISO()}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Wajib Kembali</label>
                    <input type="date" name="date_return" value="${offsetDateISO(2)}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Izin</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('pes-permit-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.permits.unshift({
                  id: 'prm-' + Date.now(),
                  santri_id: String(fd.get('santri_id')),
                  reason: String(fd.get('reason')).trim(),
                  picker: String(fd.get('picker')).trim(),
                  date_out: String(fd.get('date_out') || todayISO()),
                  date_return: String(fd.get('date_return') || offsetDateISO(2)),
                  status: 'Di Luar Pondok',
                });
              });
              UI.closeModal();
              UI.toast('Surat izin santri berhasil dicatat.', 'success');
              if (onMutate) onMutate();
              this.renderIzinView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }

      container.querySelectorAll('[data-permit-back]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pid = btn.getAttribute('data-permit-back');
          API.updateTenant(tenant.id, (t) => {
            const d = this.ensureData(t);
            const p = d.permits.find((x) => x.id === pid);
            if (p) p.status = 'Sudah Kembali';
          });
          UI.toast('Status santri diperbarui: Sudah Kembali ke Pondok.', 'success');
          if (onMutate) onMutate();
          this.renderIzinView(container, API.getTenant(tenant.id), { readOnly, onMutate });
        });
      });

      container.querySelectorAll('[data-permit-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = permits.find((x) => x.id === btn.getAttribute('data-permit-wa'));
          const st = p && sMap[p.santri_id];
          if (!p || !st) return;
          UI.openWaModal({
            phone: st.wa,
            recipientName: st.wali || 'Wali ' + st.name,
            title: 'Kirim Surat Izin Resmi ke WA Wali Santri',
            message:
              `Assalamu'alaikum Bpk/Ibu *${st.wali || 'Wali Santri'}*,\n\n` +
              `Berikut konfirmasi *SURAT IZIN SANTRI* dari *${tenant.name}*:\n` +
              `• Nama Santri: *${st.name}* (NIS ${st.nis})\n` +
              `• Keperluan: ${p.reason}\n` +
              `• Penjemput: ${p.picker}\n` +
              `• Keluar: ${formatDateID(p.date_out)}\n` +
              `• Wajib Kembali: *${formatDateID(p.date_return)}*\n` +
              `• Status: ${p.status}\n\n` +
              `Mohon hadir tepat waktu saat pengembalian santri ke pondok. Terima kasih.`,
          });
        });
      });
    },

    /* ---------------- 6. PORTAL WALI SANTRI & PSB ONLINE ---------------- */
    renderWaliPortal(container, tenant, opts) {
      const o = opts || {};
      const readOnly = o.readOnly !== undefined ? Boolean(o.readOnly) : true;
      const onMutate = typeof o.onMutate === 'function' ? o.onMutate : null;
      const freshTenant = (global.API && global.API.getTenant && global.API.getTenant(tenant.id)) || tenant;
      const data = this.ensureData(freshTenant);
      const psbCfg = data.psb_config;
      const psbList = data.psb_applicants;
      const subMode = container.dataset.pesWaliSubMode || 'cek_nis'; // 'cek_nis' | 'psb_form' | 'psb_admin'
      const psbStatusFilter = container.dataset.psbStatusFilter || 'Semua';

      const santri = data.santri;
      const defaultNis = container.dataset.pesWaliNis || (santri[0] ? santri[0].nis : '');
      const selected = santri.find((s) => String(s.nis).toLowerCase() === String(defaultNis).toLowerCase()) || null;
      const walletMap = this.computeWalletMap(freshTenant);

      const bills = selected ? data.bills.filter((b) => b.santri_id === selected.id) : [];
      const unpaid = bills.filter((b) => b.status !== 'lunas');
      const unpaidTotal = unpaid.reduce((s, b) => s + Number(b.amount || 0), 0);
      const tahfidzRows = selected ? data.tahfidz.filter((r) => r.santri_id === selected.id) : [];
      const sakuBal = selected ? walletMap[selected.id] || 0 : 0;

      const navTabs = [
        { id: 'cek_nis', label: 'Cek Data Santri', icon: 'search' },
        { id: 'psb_form', label: 'Form PSB Online', icon: 'file-pen-line' },
      ];
      if (!readOnly) {
        navTabs.push({ id: 'psb_admin', label: `Kelola PSB (${psbList.length})`, icon: 'clipboard-check' });
      }
      const activeSub = navTabs.some((t) => t.id === subMode) ? subMode : 'cek_nis';

      const switcherHtml = `
        <div class="w-full overflow-x-auto no-scrollbar">
          <div class="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-xs min-w-max">
            ${navTabs
              .map(
                (tb) => `
              <button type="button" data-pes-wali-sub="${tb.id}" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  activeSub === tb.id ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }">
                <i data-lucide="${tb.icon}" class="w-3.5 h-3.5"></i>
                <span>${tb.label}</span>
              </button>`
              )
              .join('')}
          </div>
        </div>
      `;

      const openPsbReceiptPrint = (app) => {
        const htmlA5 = `
          <div style="font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;padding:8px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #047857;padding-bottom:10px;margin-bottom:14px;">
              <div>
                <div style="font-size:16px;font-weight:800;">BUKTI PENDAFTARAN SANTRI BARU (PSB)</div>
                <div style="font-size:13px;font-weight:700;color:#334155;">${escapeHtml(freshTenant.name)}</div>
                <div style="font-size:11px;color:#64748b;">Tahun Ajaran ${escapeHtml(psbCfg.academic_year || '2026/2027')}</div>
              </div>
              <div style="text-align:right;">
                <div style="font-family:monospace;font-size:14px;font-weight:800;color:#047857;">${escapeHtml(app.reg_no)}</div>
                <div style="font-size:11px;color:#64748b;">Tgl Daftar: ${formatDateID(app.created_at)}</div>
              </div>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
              <tr><td style="padding:6px;border:1px solid #cbd5e1;width:38%;background:#f8fafc;"><strong>Nama Calon Santri</strong></td><td style="padding:6px;border:1px solid #cbd5e1;font-weight:700;">${escapeHtml(app.name)}</td></tr>
              <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;"><strong>Putra / Putri · Tgl Lahir</strong></td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(app.gender || '-')} · ${escapeHtml(app.birth_date || '-')}</td></tr>
              <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;"><strong>Asal Sekolah / Madrasah</strong></td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(app.prev_school || '-')}</td></tr>
              <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;"><strong>Program Pilihan</strong></td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(app.program || 'Tahfidz 30 Juz')} · Hafalan Awal: ${Number(app.initial_juz || 0)} Juz</td></tr>
              <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;"><strong>Nama Wali &amp; No. WA</strong></td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(app.wali_name)} (${escapeHtml(app.wali_wa)})</td></tr>
              <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;"><strong>Status Seleksi</strong></td><td style="padding:6px;border:1px solid #cbd5e1;font-weight:700;color:#047857;">${escapeHtml(app.status)}</td></tr>
            </table>
            <div style="font-size:11px;color:#475569;border-top:1px dashed #cbd5e1;padding-top:8px;">
              Harap bawa kartu ini saat jadwal tes baca Al-Qur'an &amp; wawancara calon santri di sekretariat ${escapeHtml(freshTenant.name)}.
            </div>
          </div>`;
        UI.openPrintModal({
          title: `Bukti PSB — ${app.reg_no}`,
          formats: ['A5', 'A4'],
          defaultFormat: 'A5',
          htmlByFormat: { A5: htmlA5, A4: htmlA5 },
        });
      };

      if (activeSub === 'psb_form') {
        const lastReg = container._lastPsbReg || null;
        container.innerHTML = `
          <div class="space-y-5">
            ${switcherHtml}
            <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div class="text-xs font-semibold text-emerald-700">PSB Online TA ${escapeHtml(psbCfg.academic_year || '2026/2027')} · ${escapeHtml(freshTenant.name)}</div>
                  <h2 class="font-display text-xl font-bold text-slate-900 mt-1">Formulir Penerimaan Santri Baru (PSB)</h2>
                  <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Daftar santri baru secara online dari rumah. Kartu nomor pendaftaran &amp; jadwal tes langsung diterbitkan.</p>
                </div>
                <span class="px-3 py-1 rounded-lg text-xs font-bold ${psbCfg.is_open ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}">
                  ${psbCfg.is_open ? `Dibuka · Sisa ${Math.max(0, Number(psbCfg.quota || 100) - psbList.filter((x) => x.status === 'Diterima').length)} kuota` : 'Pendaftaran Ditutup'}
                </span>
              </div>

              ${
                lastReg
                  ? `
                <div class="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div class="text-xs font-bold text-emerald-800">Pendaftaran Santri Baru Berhasil!</div>
                    <div class="font-display font-extrabold text-base text-slate-900 mt-0.5">${escapeHtml(lastReg.name)} — <span class="font-mono text-emerald-700">${escapeHtml(lastReg.reg_no)}</span></div>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <button type="button" id="psb-print-last" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">Cetak Bukti A5</button>
                    <button type="button" id="psb-wa-last" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">Konfirmasi WA Panitia</button>
                  </div>
                </div>`
                  : ''
              }

              ${
                !psbCfg.is_open
                  ? '<div class="p-8 text-center text-sm text-slate-500">Pendaftaran PSB Online saat ini sedang ditutup oleh panitia pondok.</div>'
                  : `
                <form id="pes-psb-form" class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap Calon Santri *</label>
                      <input type="text" name="name" required placeholder="Contoh: Ahmad Zaki Al-Hafidz" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">NISN / NIK Calon Santri</label>
                      <input type="text" name="nisn" placeholder="0012345678" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori Asrama</label>
                      <select name="gender" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white">
                        <option value="Putra">Santri Putra</option>
                        <option value="Putri">Santri Putri</option>
                      </select>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Lahir</label>
                      <input type="date" name="birth_date" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Program Pondok Pilihan</label>
                      <select name="program" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white">
                        <option value="Tahfidz Al-Qur'an 30 Juz">Tahfidz Al-Qur'an 30 Juz</option>
                        <option value="Reguler MTs / SMP Islam">Reguler MTs / SMP Islam</option>
                        <option value="Reguler MA / SMA Islam">Reguler MA / SMA Islam</option>
                        <option value="Takhassus Kitab Kuning">Takhassus Kitab Kuning</option>
                      </select>
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                      <div>
                        <label class="block text-xs font-semibold text-slate-700 mb-1">Hafalan Awal (Juz)</label>
                        <input type="number" name="initial_juz" min="0" max="30" value="0" class="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-slate-700 mb-1">Asal Sekolah</label>
                        <input type="text" name="prev_school" placeholder="SD / MI / SMP" class="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
                      </div>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Wali Santri *</label>
                      <input type="text" name="wali_name" required placeholder="Bapak / Ibu ..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Wali *</label>
                      <input type="tel" name="wali_wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
                    </div>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Alamat &amp; Catatan Kesehatan / Khusus</label>
                    <textarea name="notes" rows="2" placeholder="Alamat asal, riwayat kesehatan, atau catatan wali..." class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"></textarea>
                  </div>
                  <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    <div class="text-xs text-slate-500">Biaya Pendaftaran PSB: <strong class="font-mono text-slate-900">${Number(psbCfg.reg_fee || 0) > 0 ? formatRp(psbCfg.reg_fee) : 'Gratis'}</strong></div>
                    <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 shadow-xs">
                      <i data-lucide="send" class="w-4 h-4"></i> Kirim Pendaftaran PSB
                    </button>
                  </div>
                </form>`
              }
            </div>
          </div>
        `;
        refreshIcons();
        container.querySelectorAll('[data-pes-wali-sub]').forEach((b) => {
          b.addEventListener('click', () => {
            container.dataset.pesWaliSubMode = b.getAttribute('data-pes-wali-sub');
            this.renderWaliPortal(container, freshTenant, o);
          });
        });
        const printLastBtn = document.getElementById('psb-print-last');
        if (printLastBtn && lastReg) printLastBtn.addEventListener('click', () => openPsbReceiptPrint(lastReg));
        const waLastBtn = document.getElementById('psb-wa-last');
        if (waLastBtn && lastReg) {
          waLastBtn.addEventListener('click', () => {
            UI.openWaModal({
              phone: freshTenant.settings.admin_wa,
              recipientName: 'Panitia PSB ' + freshTenant.name,
              title: 'Konfirmasi PSB Online ke Panitia Pondok',
              message: `Assalamu'alaikum Panitia PSB ${freshTenant.name},\n\nSaya *${lastReg.wali_name}* telah mendaftarkan calon santri:\n• No. Reg: *${lastReg.reg_no}*\n• Nama: *${lastReg.name}* (${lastReg.gender})\n• Program: ${lastReg.program}\n\nMohon info jadwal tes & wawancara selanjutnya. Jazakumullahu khairan.`,
            });
          });
        }
        const psbForm = document.getElementById('pes-psb-form');
        if (psbForm) {
          psbForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(psbForm);
            const regNo = `PSB-${new Date().getFullYear()}-${String(psbList.length + 1).padStart(3, '0')}`;
            const rec = {
              id: 'psb-' + Date.now(),
              reg_no: regNo,
              created_at: todayISO(),
              name: String(fd.get('name') || '').trim(),
              nisn: String(fd.get('nisn') || '').trim(),
              gender: String(fd.get('gender') || 'Putra'),
              birth_date: String(fd.get('birth_date') || ''),
              program: String(fd.get('program') || "Tahfidz Al-Qur'an 30 Juz"),
              initial_juz: Math.max(0, Math.min(30, Number(fd.get('initial_juz')) || 0)),
              prev_school: String(fd.get('prev_school') || '').trim(),
              wali_name: String(fd.get('wali_name') || '').trim(),
              wali_wa: normalizePhone(fd.get('wali_wa')),
              notes: String(fd.get('notes') || '').trim(),
              status: 'Baru',
              enrolled: false,
            };
            API.updateTenant(freshTenant.id, (t) => {
              const d = this.ensureData(t);
              d.psb_applicants.unshift(rec);
            });
            container._lastPsbReg = rec;
            UI.toast(`Pendaftaran PSB ${regNo} berhasil dicatat!`, 'success');
            if (onMutate) onMutate();
            this.renderWaliPortal(container, API.getTenant(freshTenant.id) || freshTenant, o);
          });
        }
        return;
      }

      if (activeSub === 'psb_admin' && !readOnly) {
        const filteredPsb = psbStatusFilter === 'Semua' ? psbList : psbList.filter((x) => x.status === psbStatusFilter);
        const acceptedCount = psbList.filter((x) => x.status === 'Diterima').length;
        const pendingCount = psbList.filter((x) => x.status === 'Baru' || x.status === 'Tes / Wawancara').length;
        container.innerHTML = `
          <div class="space-y-5">
            ${switcherHtml}
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-xl font-bold text-slate-900">Manajemen PSB Online — TA ${escapeHtml(psbCfg.academic_year || '2026/2027')}</h2>
                <p class="text-xs text-slate-500 mt-0.5">Kelola calon santri baru, jadwalkan tes hafalan, dan masukkan ke data santri aktif 1-klik.</p>
              </div>
              <button type="button" id="pes-psb-toggle-open" class="px-3.5 py-2 rounded-xl text-xs font-bold border ${psbCfg.is_open ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}">
                Status Form: ${psbCfg.is_open ? 'DIBUKA (Klik Tutup)' : 'DITUTUP (Klik Buka)'}
              </button>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Total Pendaftar</div>
                <div class="font-mono text-xl font-extrabold text-slate-900 mt-1 tabular-nums">${psbList.length}</div>
              </div>
              <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Proses / Tes</div>
                <div class="font-mono text-xl font-extrabold text-amber-600 mt-1 tabular-nums">${pendingCount}</div>
              </div>
              <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Diterima</div>
                <div class="font-mono text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">${acceptedCount}</div>
              </div>
              <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Sisa Kuota</div>
                <div class="font-mono text-xl font-extrabold text-cyan-700 mt-1 tabular-nums">${Math.max(0, Number(psbCfg.quota || 100) - acceptedCount)}</div>
              </div>
            </div>

            <form id="pes-psb-cfg-form" class="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label class="block text-[11px] font-semibold text-slate-600 mb-1">Tahun Ajaran</label>
                <input type="text" name="academic_year" value="${escapeHtml(psbCfg.academic_year || '2026/2027')}" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono" />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-600 mb-1">Kuota Santri</label>
                <input type="number" name="quota" min="1" value="${Number(psbCfg.quota || 100)}" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono" />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-600 mb-1">Biaya Daftar (Rp)</label>
                <input type="number" name="reg_fee" min="0" step="10000" value="${Number(psbCfg.reg_fee || 200000)}" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono" />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-600 mb-1">Asrama Default</label>
                <input type="text" name="default_kamar" value="${escapeHtml(psbCfg.default_kamar || 'Asrama Baru')}" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs" />
              </div>
              <button type="submit" class="col-span-2 sm:col-span-1 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">Simpan Info</button>
            </form>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                  ${['Semua', 'Baru', 'Tes / Wawancara', 'Diterima', 'Cadangan', 'Ditolak']
                    .map(
                      (st) => `<button type="button" data-psb-filter="${st}" class="px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap ${
                        psbStatusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }">${st}</button>`
                    )
                    .join('')}
                </div>
                <button type="button" id="pes-psb-goto-form" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">+ Input Pendaftar</button>
              </div>
              <div class="overflow-x-auto">
                ${
                  filteredPsb.length === 0
                    ? '<div class="p-8 text-center text-xs text-slate-400">Belum ada calon santri pendaftar PSB pada filter ini.</div>'
                    : `
                  <table class="w-full text-xs">
                    <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th class="text-left px-4 py-2.5">Calon Santri &amp; No. Reg</th>
                        <th class="text-left px-3 py-2.5">Program &amp; Hafalan</th>
                        <th class="text-left px-3 py-2.5">Wali &amp; WA</th>
                        <th class="text-left px-3 py-2.5">Status Seleksi</th>
                        <th class="text-right px-4 py-2.5">Aksi</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${filteredPsb
                        .map(
                          (a) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-4 py-3">
                            <div class="font-bold text-slate-900">${escapeHtml(a.name)}</div>
                            <div class="font-mono text-[11px] text-emerald-700">${escapeHtml(a.reg_no)} · ${escapeHtml(a.gender || 'Putra')} · ${formatDateID(a.created_at)}</div>
                          </td>
                          <td class="px-3 py-3">
                            <div class="font-semibold text-slate-800">${escapeHtml(a.program || '-')}</div>
                            <div class="text-[11px] text-slate-500">Hafalan awal: ${Number(a.initial_juz || 0)} Juz · Asal: ${escapeHtml(a.prev_school || '-')}</div>
                          </td>
                          <td class="px-3 py-3">
                            <div class="font-medium text-slate-800">${escapeHtml(a.wali_name)}</div>
                            <div class="font-mono text-[11px] text-slate-500">${escapeHtml(a.wali_wa)}</div>
                          </td>
                          <td class="px-3 py-3">
                            <select data-psb-status="${escapeHtml(a.id)}" class="px-2 py-1 rounded-lg border border-slate-200 text-xs font-semibold bg-white">
                              ${['Baru', 'Tes / Wawancara', 'Diterima', 'Cadangan', 'Ditolak']
                                .map((st) => `<option value="${st}"${a.status === st ? ' selected' : ''}>${st}</option>`)
                                .join('')}
                            </select>
                            ${a.enrolled ? '<div class="text-[10px] font-bold text-emerald-700 mt-1">✓ Sudah Masuk Data Santri</div>' : ''}
                          </td>
                          <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            ${
                              !a.enrolled
                                ? `<button type="button" data-psb-enroll="${escapeHtml(a.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700">Terima &amp; Masuk Santri</button>`
                                : ''
                            }
                            <button type="button" data-psb-print="${escapeHtml(a.id)}" class="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">Bukti</button>
                            <button type="button" data-psb-wa="${escapeHtml(a.id)}" class="px-2 py-1.5 rounded-lg border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-50">WA</button>
                          </td>
                        </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>`
                }
              </div>
            </div>
          </div>
        `;
        refreshIcons();
        container.querySelectorAll('[data-pes-wali-sub]').forEach((b) => {
          b.addEventListener('click', () => {
            container.dataset.pesWaliSubMode = b.getAttribute('data-pes-wali-sub');
            this.renderWaliPortal(container, freshTenant, o);
          });
        });
        const toggleOpenBtn = document.getElementById('pes-psb-toggle-open');
        if (toggleOpenBtn) {
          toggleOpenBtn.addEventListener('click', () => {
            API.updateTenant(freshTenant.id, (t) => {
              const d = this.ensureData(t);
              d.psb_config.is_open = !psbCfg.is_open;
            });
            UI.toast(`Form PSB Online ${!psbCfg.is_open ? 'DIBUKA' : 'DITUTUP'}.`, 'success');
            if (onMutate) onMutate();
            this.renderWaliPortal(container, API.getTenant(freshTenant.id) || freshTenant, o);
          });
        }
        const cfgForm = document.getElementById('pes-psb-cfg-form');
        if (cfgForm) {
          cfgForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(cfgForm);
            API.updateTenant(freshTenant.id, (t) => {
              const d = this.ensureData(t);
              d.psb_config = Object.assign({}, psbCfg, {
                academic_year: String(fd.get('academic_year') || '2026/2027').trim(),
                quota: Math.max(1, Number(fd.get('quota')) || 100),
                reg_fee: Math.max(0, Number(fd.get('reg_fee')) || 0),
                default_kamar: String(fd.get('default_kamar') || 'Asrama Baru').trim(),
              });
            });
            UI.toast('Pengaturan PSB Online tersimpan.', 'success');
            if (onMutate) onMutate();
            this.renderWaliPortal(container, API.getTenant(freshTenant.id) || freshTenant, o);
          });
        }
        container.querySelectorAll('[data-psb-filter]').forEach((b) => {
          b.addEventListener('click', () => {
            container.dataset.psbStatusFilter = b.getAttribute('data-psb-filter') || 'Semua';
            this.renderWaliPortal(container, freshTenant, o);
          });
        });
        const gotoFormBtn = document.getElementById('pes-psb-goto-form');
        if (gotoFormBtn) {
          gotoFormBtn.addEventListener('click', () => {
            container.dataset.pesWaliSubMode = 'psb_form';
            this.renderWaliPortal(container, freshTenant, o);
          });
        }
        container.querySelectorAll('[data-psb-status]').forEach((sel) => {
          sel.addEventListener('change', () => {
            const aid = sel.getAttribute('data-psb-status');
            API.updateTenant(freshTenant.id, (t) => {
              const target = (this.ensureData(t).psb_applicants || []).find((x) => x.id === aid);
              if (target) target.status = sel.value;
            });
            UI.toast(`Status calon santri diperbarui ke ${sel.value}.`, 'success');
            if (onMutate) onMutate();
            this.renderWaliPortal(container, API.getTenant(freshTenant.id) || freshTenant, o);
          });
        });
        container.querySelectorAll('[data-psb-enroll]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const aid = btn.getAttribute('data-psb-enroll');
            const app = psbList.find((x) => x.id === aid);
            if (!app || app.enrolled) return;
            const newNis = 'SNT-' + String(new Date().getFullYear()).slice(-2) + String(santri.length + 1).padStart(3, '0');
            const regFee = Number(psbCfg.reg_fee || 0);
            API.updateTenant(freshTenant.id, (t) => {
              const d = this.ensureData(t);
              const target = d.psb_applicants.find((x) => x.id === aid);
              if (target) {
                target.status = 'Diterima';
                target.enrolled = true;
                target.assigned_nis = newNis;
              }
              d.santri.unshift({
                id: 'snt-' + Date.now(),
                nis: newNis,
                name: app.name,
                kamar: `${psbCfg.default_kamar || 'Asrama Baru'} (${app.gender || 'Putra'})`,
                halaqah: app.program || 'Halaqah Baru',
                current_juz: Number(app.initial_juz || 0),
                wali: app.wali_name,
                wa: app.wali_wa,
              });
              if (regFee > 0) {
                t.cashflow = t.cashflow || [];
                t.cashflow.unshift({
                  id: 'cf-psb-' + Date.now(),
                  date: todayISO(),
                  type: 'in',
                  category: 'Biaya Pendaftaran PSB',
                  description: `PSB ${app.reg_no} — ${app.name} (NIS ${newNis})`,
                  amount: regFee,
                  ref: app.reg_no,
                });
              }
            });
            UI.toast(`${app.name} resmi diterima & masuk Data Santri dengan NIS ${newNis}!`, 'success');
            if (onMutate) onMutate();
            this.renderWaliPortal(container, API.getTenant(freshTenant.id) || freshTenant, o);
          });
        });
        container.querySelectorAll('[data-psb-print]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const app = psbList.find((x) => x.id === btn.getAttribute('data-psb-print'));
            if (app) openPsbReceiptPrint(app);
          });
        });
        container.querySelectorAll('[data-psb-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const app = psbList.find((x) => x.id === btn.getAttribute('data-psb-wa'));
            if (!app) return;
            UI.openWaModal({
              phone: app.wali_wa,
              recipientName: app.wali_name,
              title: 'Kirim Pengumuman PSB ke Wali Santri',
              message: `Assalamu'alaikum Bapak/Ibu *${app.wali_name}*,\n\nInformasi seleksi PSB Online *${freshTenant.name}* untuk ananda *${app.name}* (${app.reg_no}):\n• Status: *${app.status.toUpperCase()}*${app.assigned_nis ? `\n• NIS Santri: *${app.assigned_nis}*` : ''}\n• Program: ${app.program}\n\nJazakumullahu khairan.`,
            });
          });
        });
        return;
      }

      container.innerHTML = `
        <div class="space-y-6">
          ${switcherHtml}
          <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-lg font-bold text-slate-900">Portal Wali Santri — ${escapeHtml(freshTenant.name)}</h2>
                <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Masukkan NIS santri untuk memantau syahriah, bayar QRIS Dinamis 0%, hafalan tahfidz, &amp; saldo uang saku.</p>
              </div>
              <button type="button" id="pes-open-psb-cta" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 whitespace-nowrap">
                <i data-lucide="file-pen-line" class="w-3.5 h-3.5"></i> Daftar Santri Baru (PSB)
              </button>
            </div>
            <form id="pes-wali-form" class="flex flex-wrap gap-2">
              <input type="text" id="pes-wali-nis" value="${escapeHtml(defaultNis)}" placeholder="Masukkan NIS Santri..." class="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              <button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Cek Data Santri</button>
            </form>
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <span class="text-slate-500">Contoh NIS:</span>
              ${santri
                .slice(0, 5)
                .map(
                  (s) => `<button type="button" data-pick-pes-nis="${escapeHtml(s.nis)}" class="px-2.5 py-1 rounded-md border font-mono ${
                    selected && selected.id === s.id ? 'border-cyan-600 bg-cyan-50 text-cyan-800 font-semibold' : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }">${escapeHtml(s.nis)} (${escapeHtml(s.name.split(' ')[0])})</button>`
                )
                .join('')}
            </div>
          </div>

          ${
            !selected
              ? `<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">NIS "${escapeHtml(defaultNis)}" tidak ditemukan.</div>`
              : `
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div class="bg-white rounded-xl border border-slate-200 p-5">
                    <div class="text-xs text-slate-500">Profil Santri</div>
                    <div class="font-display font-bold text-base text-slate-900 mt-1">${escapeHtml(selected.name)}</div>
                    <div class="text-xs text-slate-500 font-mono mt-1">NIS ${escapeHtml(selected.nis)} · ${escapeHtml(selected.kamar || '-')}</div>
                    <div class="text-xs text-emerald-700 font-semibold mt-1">Capaian Hafalan: ${Number(selected.current_juz || 0)} Juz</div>
                  </div>
                  <div class="bg-white rounded-xl border border-slate-200 p-5">
                    <div class="text-xs text-slate-500">Tunggakan Syahriah</div>
                    <div class="font-mono text-2xl font-bold tabular-nums mt-1.5 ${unpaidTotal > 0 ? 'text-rose-600' : 'text-emerald-600'}">${formatRp(unpaidTotal)}</div>
                    <div class="text-xs text-slate-500 mt-1">${unpaid.length > 0 ? unpaid.length + ' tagihan menunggu' : 'Semua syahriah lunas'}</div>
                  </div>
                  <div class="bg-white rounded-xl border border-slate-200 p-5">
                    <div class="text-xs text-slate-500">Saldo Uang Saku Cashless</div>
                    <div class="font-mono text-2xl font-bold text-cyan-700 tabular-nums mt-1.5">${formatRp(sakuBal)}</div>
                    <div class="text-xs text-slate-500 mt-1">Halaqah: ${escapeHtml(selected.halaqah || '-')}</div>
                  </div>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                      <h3 class="font-display font-bold text-sm text-slate-900">Tagihan Syahriah</h3>
                      ${
                        unpaidTotal > 0
                          ? `<button type="button" id="pes-wali-qris-all" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                              <i data-lucide="qr-code" class="w-3.5 h-3.5"></i> Bayar QRIS (${formatRp(unpaidTotal)})
                            </button>`
                          : '<span class="text-xs font-semibold text-emerald-700">Lunas</span>'
                      }
                    </div>
                    <div class="divide-y divide-slate-100 text-sm">
                      ${
                        bills.length === 0
                          ? '<div class="p-6 text-center text-xs text-slate-400">Belum ada tagihan.</div>'
                          : bills
                              .map(
                                (b) => `
                              <div class="px-5 py-3 flex items-center justify-between gap-3">
                                <div>
                                  <div class="font-medium text-slate-900">${escapeHtml(b.title)}</div>
                                  <div class="text-xs text-slate-500">${b.status === 'lunas' ? 'Lunas ' + formatDateID(b.paid_at) : 'Belum lunas'}</div>
                                </div>
                                <div class="font-mono font-bold tabular-nums ${b.status === 'lunas' ? 'text-emerald-700' : 'text-rose-600'}">${formatRp(b.amount)}</div>
                              </div>
                            `
                              )
                              .join('')
                      }
                    </div>
                  </div>

                  <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                      <h3 class="font-display font-bold text-sm text-slate-900">Mutaba'ah Tahfidz Terbaru</h3>
                      <span class="font-mono text-xs text-slate-500">${tahfidzRows.length} setoran</span>
                    </div>
                    <div class="divide-y divide-slate-100 text-sm">
                      ${
                        tahfidzRows.length === 0
                          ? '<div class="p-6 text-center text-xs text-slate-400">Belum ada setoran hafalan.</div>'
                          : tahfidzRows
                              .slice(0, 6)
                              .map(
                                (r) => `
                              <div class="px-5 py-3 flex items-center justify-between gap-3">
                                <div>
                                  <div class="font-medium text-slate-900">Juz ${Number(r.juz || 30)} · ${escapeHtml(r.surah)}</div>
                                  <div class="text-xs text-slate-500">${formatDateID(r.date)} · ${escapeHtml(r.type)} · ${escapeHtml(r.ustadz)}</div>
                                </div>
                                <span class="text-xs font-bold ${r.grade === 'Mumtaz' ? 'text-emerald-700' : 'text-amber-700'}">${escapeHtml(r.grade)}</span>
                              </div>
                            `
                              )
                              .join('')
                      }
                    </div>
                  </div>
                </div>
              `
          }
        </div>
      `;

      refreshIcons();

      container.querySelectorAll('[data-pes-wali-sub]').forEach((b) => {
        b.addEventListener('click', () => {
          container.dataset.pesWaliSubMode = b.getAttribute('data-pes-wali-sub');
          this.renderWaliPortal(container, freshTenant, o);
        });
      });
      const psbCta = document.getElementById('pes-open-psb-cta');
      if (psbCta) {
        psbCta.addEventListener('click', () => {
          container.dataset.pesWaliSubMode = 'psb_form';
          this.renderWaliPortal(container, freshTenant, o);
        });
      }

      const form = document.getElementById('pes-wali-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          container.dataset.pesWaliNis = document.getElementById('pes-wali-nis').value.trim();
          this.renderWaliPortal(container, freshTenant, o);
        });
      }

      container.querySelectorAll('[data-pick-pes-nis]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.pesWaliNis = btn.getAttribute('data-pick-pes-nis');
          this.renderWaliPortal(container, freshTenant, o);
        });
      });

      const qrisAllBtn = document.getElementById('pes-wali-qris-all');
      if (qrisAllBtn && selected && unpaidTotal > 0) {
        qrisAllBtn.addEventListener('click', () => {
          UI.openQrisModal({
            title: 'QRIS Dinamis — Syahriah Pondok',
            subtitle: `${selected.name} (NIS ${selected.nis})`,
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: unpaidTotal,
            waPhone: tenant.settings.admin_wa,
            waName: 'Bendahara ' + tenant.name,
            waMessage: `Assalamu'alaikum Bendahara ${tenant.name}, saya ${selected.wali} sudah membayar syahriah ananda ${selected.name} (NIS ${selected.nis}) via QRIS Dinamis sebesar ${formatRp(unpaidTotal)}. Mohon verifikasinya.`,
          });
        });
      }
    },

    /* ---------------- HELPERS: WA & PRINT ---------------- */
    openBillWaReminder(tenant, st, b) {
      UI.openWaModal({
        phone: st.wa,
        recipientName: st.wali || 'Wali ' + st.name,
        title: 'Kirim Tagihan Syahriah ke WA Wali Santri',
        message:
          `Assalamu'alaikum Bpk/Ibu *${st.wali || 'Wali Santri'}*,\n\n` +
          `Kami dari Bendahara *${tenant.name}* menginformasikan tagihan syahriah ananda:\n` +
          `• Santri: *${st.name}* (NIS ${st.nis})\n` +
          `• Tagihan: ${b.title}\n` +
          `• Nominal: *${formatRp(b.amount)}*\n\n` +
          `Pembayaran dapat dilakukan melalui Bendahara Pondok, Transfer, atau scan QRIS Dinamis di Portal Wali Santri. Jazakumullahu khairan.`,
      });
    },

    openReceiptPrint(tenant, st, b) {
      const html58 = `
        <div class="font-mono text-[11px] text-slate-900 space-y-2">
          <div class="text-center border-b border-dashed border-slate-400 pb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px]">KUITANSI SYAHRIAH PONDOK</div>
          </div>
          <div class="space-y-0.5 text-[10px]">
            <div>No: ${escapeHtml(b.receipt_no || '-')}</div>
            <div>Tgl: ${formatDateID(b.paid_at)}</div>
            <div>Santri: ${escapeHtml(st.name)} (${escapeHtml(st.nis)})</div>
            <div>Metode: ${escapeHtml(b.method || 'Tunai')}</div>
          </div>
          <div class="border-t border-b border-dashed border-slate-400 py-2">
            <div class="font-bold">${escapeHtml(b.title)}</div>
            <div class="flex justify-between font-bold text-xs pt-1"><span>LUNAS</span><span>${formatRp(b.amount)}</span></div>
          </div>
          <div class="text-center text-[10px] text-slate-500">Jazakumullahu khairan katsiran.</div>
        </div>
      `;
      const htmlA5 = `
        <div class="space-y-4 text-sm text-slate-900">
          <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
            <div>
              <div class="font-display font-bold text-lg">${escapeHtml(tenant.name)}</div>
              <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
            </div>
            <div class="text-right">
              <div class="font-display font-bold text-sm">KUITANSI PEMBAYARAN SYAHRIAH</div>
              <div class="font-mono text-xs text-slate-500">${escapeHtml(b.receipt_no || '-')} · ${formatDateID(b.paid_at)}</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div><span class="text-slate-500">Santri:</span> <strong>${escapeHtml(st.name)} (NIS ${escapeHtml(st.nis)})</strong></div>
            <div><span class="text-slate-500">Asrama:</span> <strong>${escapeHtml(st.kamar || '-')}</strong></div>
            <div><span class="text-slate-500">Uraian:</span> <strong>${escapeHtml(b.title)}</strong></div>
            <div><span class="text-slate-500">Metode:</span> <strong>${escapeHtml(b.method || 'Tunai')}</strong></div>
          </div>
          <div class="flex items-center justify-between border-t border-slate-200 pt-3">
            <span class="text-xs font-semibold text-slate-600">TOTAL PEMBAYARAN LUNAS</span>
            <span class="font-mono text-xl font-extrabold text-emerald-700">${formatRp(b.amount)}</span>
          </div>
        </div>
      `;
      UI.openPrintModal({
        title: 'Kuitansi Syahriah — ' + (b.receipt_no || ''),
        paper: '58mm',
        htmlByPaper: { '58mm': html58, a5: htmlA5 },
        waPhone: st.wa,
        waName: st.wali || 'Wali ' + st.name,
        waSummary: `Assalamu'alaikum Bpk/Ibu *${st.wali}*, pembayaran *${b.title}* ananda *${st.name}* di *${tenant.name}* telah *LUNAS* (${formatRp(b.amount)}, No. ${b.receipt_no}). Jazakumullahu khairan.`,
      });
    },
  };

  global.AppPesantren = AppPesantren;
})(window);
