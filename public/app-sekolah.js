/* ==========================================================================
   bukas.id — app-sekolah.js
   Modul Lengkap: BUKAS SEKOLAH (app_type: 'sekolah')
   - Dashboard Eksekutif (4 KPI + Progress Bar Tunggakan + Chart.js + Laporan PDF)
   - Mode Kepala Sekolah Read-Only
   - SPP & Loket Kasir (Tagihan Rutin/Bebas, Tagih WA 1-klik, Bayar auto BKU, Kuitansi 58mm/A4)
   - Tabungan Siswa terpisah (Setor/Tarik validasi saldo, Buku Tabungan Digital)
   - Penggajian Guru & Staf (Proses & Bayar auto Pengeluaran BKU, Slip Gaji 58mm/A5)
   - Portal Wali Murid (Cek NIS, QRIS Dinamis CRC16, Konfirmasi WA Bendahara)
   ========================================================================== */

(function (global) {
  'use strict';

  const AppSekolah = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Eksekutif', icon: 'layout-dashboard' },
        { id: 'spp', label: 'SPP & Loket Kasir', icon: 'receipt' },
        { id: 'tabungan', label: 'Tabungan Siswa', icon: 'piggy-bank' },
        { id: 'gaji', label: 'Penggajian Guru', icon: 'wallet' },
        { id: 'wali', label: 'Portal Wali Murid', icon: role === 'wali' ? 'graduation-cap' : 'user-check' },
        { id: 'cashflow', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'settings', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('sekolah', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    computeSavingsMap(tenant) {
      const map = {};
      (tenant.data.students || []).forEach((s) => {
        map[s.id] = 0;
      });
      (tenant.data.savings || []).forEach((m) => {
        if (map[m.student_id] === undefined) map[m.student_id] = 0;
        map[m.student_id] += m.type === 'setor' ? Number(m.amount) : -Number(m.amount);
      });
      return map;
    },

    computeTeacherNet(t) {
      const honorTotal = (Number(t.honor_per_jam) || 0) * (Number(t.jam_mengajar) || 0);
      return (Number(t.gaji_pokok) || 0) + (Number(t.tunjangan) || 0) + honorTotal - (Number(t.potongan) || 0);
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      const readOnly = !API.hasPermission('sekolah', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'dashboard';

      if (tab === 'cashflow') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'settings') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'spp') {
        this.renderSppView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'tabungan') {
        this.renderTabunganView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'gaji') {
        this.renderGajiView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'wali') {
        this.renderWaliPortal(container, tenant, { onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD EKSEKUTIF ---------------- */
    renderDashboard(container, tenant, { readOnly, onNavigate }) {
      const students = tenant.data.students || [];
      const bills = tenant.data.bills || [];
      const savingsMap = this.computeSavingsMap(tenant);

      const totalKasIn = tenant.cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount), 0);
      const totalKasOut = tenant.cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount), 0);
      const saldoKas = totalKasIn - totalKasOut;

      const curMonth = currentMonthISO();
      const monthIn = tenant.cashflow.filter((c) => c.type === 'in' && (c.date || '').startsWith(curMonth)).reduce((s, c) => s + Number(c.amount), 0);
      const monthOut = tenant.cashflow.filter((c) => c.type === 'out' && (c.date || '').startsWith(curMonth)).reduce((s, c) => s + Number(c.amount), 0);
      const surplusBulanIni = monthIn - monthOut;

      const totalTabungan = Object.values(savingsMap).reduce((s, v) => s + v, 0);

      const totalTagihan = bills.reduce((s, b) => s + Number(b.amount), 0);
      const totalLunas = bills.filter((b) => b.status === 'lunas').reduce((s, b) => s + Number(b.amount), 0);
      const totalTunggakan = bills.filter((b) => b.status !== 'lunas').reduce((s, b) => s + Number(b.amount), 0);
      const pctLunas = totalTagihan > 0 ? Math.round((totalLunas / totalTagihan) * 100) : 100;

      const unpaidBills = bills.filter((b) => b.status !== 'lunas');
      const stuMap = Object.fromEntries(students.map((s) => [s.id, s]));

      container.innerHTML = `
        <div class="space-y-6">
          ${
            readOnly
              ? `<div class="bg-cyan-50 border border-cyan-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div class="flex items-center gap-2.5 text-sm text-slate-800">
                    <i data-lucide="eye" class="w-4 h-4 text-cyan-700 shrink-0"></i>
                    <span><strong>Mode Kepala Sekolah (Read-Only):</strong> Anda dapat memantau seluruh indikator keuangan, grafik, dan mencetak laporan PDF tanpa risiko mengubah data transaksi.</span>
                  </div>
                  <button type="button" id="sek-print-exec-btn-top" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0">
                    <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
                    Cetak Laporan Eksekutif PDF
                  </button>
                </div>`
              : ''
          }

          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Dashboard Eksekutif Keuangan Sekolah</h2>
              <p class="text-sm text-slate-500 mt-0.5">${escapeHtml(tenant.name)} · ${students.length} siswa terdaftar · Periode ${curMonth}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2.5">
              <button type="button" id="sek-print-exec-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="printer" class="w-4 h-4"></i>
                Cetak Laporan PDF (A4)
              </button>
              ${
                !readOnly
                  ? `<button type="button" id="sek-goto-spp-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                      <i data-lucide="receipt" class="w-4 h-4"></i>
                      Buka Loket SPP
                    </button>`
                  : ''
              }
            </div>
          </div>

          <!-- 4 KPI UTAMA -->
          <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Saldo Kas Operasional</div>
              <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">${formatRp(saldoKas)}</div>
              <div class="text-xs text-slate-500 mt-1.5">Masuk ${formatRp(totalKasIn)} · Keluar ${formatRp(totalKasOut)}</div>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Dana Tabungan Siswa (Terpisah)</div>
              <div class="font-mono text-2xl font-bold text-cyan-700 tabular-nums mt-2">${formatRp(totalTabungan)}</div>
              <div class="text-xs text-slate-500 mt-1.5">Liabilitas titipan ${students.length} rekening siswa</div>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Surplus / Defisit Bulan Ini</div>
              <div class="font-mono text-2xl font-bold ${surplusBulanIni >= 0 ? 'text-emerald-600' : 'text-rose-600'} tabular-nums mt-2">
                ${surplusBulanIni >= 0 ? '+' : ''}${formatRp(surplusBulanIni)}
              </div>
              <div class="text-xs text-slate-500 mt-1.5">${surplusBulanIni >= 0 ? 'Kondisi kas surplus' : 'Pengeluaran melebihi pemasukan'}</div>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Tunggakan SPP</span>
                <span class="font-mono font-semibold text-slate-700">${pctLunas}% Lunas</span>
              </div>
              <div class="font-mono text-2xl font-bold ${totalTunggakan > 0 ? 'text-rose-600' : 'text-emerald-600'} tabular-nums mt-2">${formatRp(totalTunggakan)}</div>
              <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden mt-3">
                <div class="h-full bg-emerald-500 rounded-full transition-all" style="width: ${pctLunas}%"></div>
              </div>
              <div class="text-xs text-slate-500 mt-1.5">${unpaidBills.length} tagihan belum lunas</div>
            </div>
          </div>

          <!-- Chart + Tunggakan Prioritas -->
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div class="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
              <div class="flex items-center justify-between mb-4">
                <div>
                  <h3 class="font-display font-bold text-sm text-slate-900">Arus Kas Operasional Sekolah</h3>
                  <p class="text-xs text-slate-500">Pemasukan SPP/Donasi vs Pengeluaran Operasional & Gaji</p>
                </div>
              </div>
              <div class="h-64">
                <canvas id="sekolah-dash-chart"></canvas>
              </div>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
              <div class="flex items-center justify-between mb-3">
                <h3 class="font-display font-bold text-sm text-slate-900">Tunggakan Aktif</h3>
                <span class="text-xs font-mono text-rose-600 font-semibold">${unpaidBills.length} tagihan</span>
              </div>
              <div class="divide-y divide-slate-100 flex-1">
                ${
                  unpaidBills.length === 0
                    ? `<div class="py-10 text-center text-sm text-emerald-600 font-medium">Seluruh tagihan SPP saat ini sudah lunas.</div>`
                    : unpaidBills
                        .slice(0, 5)
                        .map((b) => {
                          const st = stuMap[b.student_id] || { name: 'Siswa', kelas: '-', wa: '' };
                          return `
                            <div class="py-3 flex items-center justify-between gap-3">
                              <div class="min-w-0">
                                <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(st.name)}</div>
                                <div class="text-xs text-slate-500 truncate">Kelas ${escapeHtml(st.kelas)} · ${escapeHtml(b.title)}</div>
                              </div>
                              <div class="text-right shrink-0">
                                <div class="font-mono text-sm font-bold text-rose-600 tabular-nums">${formatRp(b.amount)}</div>
                                <button type="button" data-quick-wa-bill="${b.id}" class="text-xs font-semibold text-cyan-700 hover:underline mt-0.5">Tagih WA</button>
                              </div>
                            </div>
                          `;
                        })
                        .join('')
                }
              </div>
              ${
                !readOnly
                  ? `<button type="button" id="sek-see-all-spp" class="mt-4 w-full py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors">Kelola Semua Tagihan SPP</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      // Render Chart.js
      const byDate = {};
      tenant.cashflow.forEach((c) => {
        if (!byDate[c.date]) byDate[c.date] = { in: 0, out: 0 };
        byDate[c.date][c.type] += Number(c.amount);
      });
      const dates = Object.keys(byDate).sort();
      ChartRegistry.register('sekolah-dash-chart', {
        type: 'bar',
        data: {
          labels: dates.length ? dates.map(formatDateID) : ['Belum ada mutasi'],
          datasets: [
            { label: 'Pemasukan Kas', data: dates.length ? dates.map((d) => byDate[d].in) : [0], backgroundColor: '#10b981', borderRadius: 6 },
            { label: 'Pengeluaran Kas', data: dates.length ? dates.map((d) => byDate[d].out) : [0], backgroundColor: '#f43f5e', borderRadius: 6 },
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

      const openExecReport = () => {
        const htmlA4 = `
          <div class="space-y-5">
            <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
              <div>
                <div class="font-display font-bold text-lg text-slate-900">${escapeHtml(tenant.name)}</div>
                <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
              </div>
              <div class="text-right">
                <div class="font-display font-bold text-sm text-slate-900">LAPORAN EKSEKUTIF KEUANGAN SEKOLAH</div>
                <div class="text-xs text-slate-500">Tanggal Cetak: ${formatDateID(todayISO())}</div>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3 text-xs">
              <div class="border border-slate-300 rounded p-3">
                <div class="text-slate-500">Saldo Kas Operasional</div>
                <div class="font-mono font-bold text-base text-slate-900 mt-1">${formatRp(saldoKas)}</div>
              </div>
              <div class="border border-slate-300 rounded p-3">
                <div class="text-slate-500">Total Dana Tabungan Siswa (Terpisah)</div>
                <div class="font-mono font-bold text-base text-cyan-700 mt-1">${formatRp(totalTabungan)}</div>
              </div>
              <div class="border border-slate-300 rounded p-3">
                <div class="text-slate-500">Surplus / Defisit Periode ${curMonth}</div>
                <div class="font-mono font-bold text-base ${surplusBulanIni >= 0 ? 'text-emerald-700' : 'text-rose-700'} mt-1">${formatRp(surplusBulanIni)}</div>
              </div>
              <div class="border border-slate-300 rounded p-3">
                <div class="text-slate-500">Total Tunggakan SPP (${pctLunas}% Lunas)</div>
                <div class="font-mono font-bold text-base text-rose-700 mt-1">${formatRp(totalTunggakan)}</div>
              </div>
            </div>
            <div>
              <div class="font-display font-bold text-xs text-slate-800 mb-2">Daftar Tagihan Belum Lunas (${unpaidBills.length})</div>
              <table class="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr class="bg-slate-100">
                    <th class="border border-slate-300 p-2 text-left">NIS</th>
                    <th class="border border-slate-300 p-2 text-left">Nama Siswa</th>
                    <th class="border border-slate-300 p-2 text-left">Tagihan</th>
                    <th class="border border-slate-300 p-2 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    unpaidBills.length === 0
                      ? '<tr><td colspan="4" class="border border-slate-300 p-3 text-center text-slate-500">Tidak ada tunggakan.</td></tr>'
                      : unpaidBills
                          .map((b) => {
                            const st = stuMap[b.student_id] || { nis: '-', name: '-' };
                            return `
                              <tr>
                                <td class="border border-slate-300 p-2 font-mono">${escapeHtml(st.nis)}</td>
                                <td class="border border-slate-300 p-2">${escapeHtml(st.name)}</td>
                                <td class="border border-slate-300 p-2">${escapeHtml(b.title)}</td>
                                <td class="border border-slate-300 p-2 text-right font-mono font-semibold">${formatRp(b.amount)}</td>
                              </tr>
                            `;
                          })
                          .join('')
                  }
                </tbody>
              </table>
            </div>
            <div class="pt-8 grid grid-cols-2 gap-6 text-xs text-center">
              <div>
                <div>Bendahara Sekolah</div>
                <div class="h-14"></div>
                <div class="font-semibold border-t border-slate-400 pt-1 inline-block px-6">${escapeHtml(tenant.settings.treasurer_name || 'Bendahara')}</div>
              </div>
              <div>
                <div>Mengetahui, Kepala Sekolah</div>
                <div class="h-14"></div>
                <div class="font-semibold border-t border-slate-400 pt-1 inline-block px-6">${escapeHtml(tenant.settings.principal_name || 'Kepala Sekolah')}</div>
              </div>
            </div>
          </div>
        `;
        UI.openPrintModal({
          title: 'Laporan Eksekutif Keuangan — ' + tenant.name,
          paper: 'A4',
          htmlContent: htmlA4,
          waPhone: tenant.settings.admin_wa,
          waName: 'Kepala Sekolah / Yayasan',
          waSummary: `Laporan Keuangan ${tenant.name} (${formatDateID(todayISO())}):\n- Saldo Kas Operasional: ${formatRp(saldoKas)}\n- Dana Tabungan Siswa: ${formatRp(totalTabungan)}\n- Surplus Bulan Ini: ${formatRp(surplusBulanIni)}\n- Total Tunggakan SPP: ${formatRp(totalTunggakan)} (${pctLunas}% lunas)`,
        });
      };

      const pBtn = document.getElementById('sek-print-exec-btn');
      if (pBtn) pBtn.addEventListener('click', openExecReport);
      const pBtnTop = document.getElementById('sek-print-exec-btn-top');
      if (pBtnTop) pBtnTop.addEventListener('click', openExecReport);

      const gotoSpp = document.getElementById('sek-goto-spp-btn');
      if (gotoSpp && onNavigate) gotoSpp.addEventListener('click', () => onNavigate('spp'));
      const seeAll = document.getElementById('sek-see-all-spp');
      if (seeAll && onNavigate) seeAll.addEventListener('click', () => onNavigate('spp'));

      container.querySelectorAll('[data-quick-wa-bill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bill = bills.find((b) => b.id === btn.getAttribute('data-quick-wa-bill'));
          if (!bill) return;
          const st = stuMap[bill.student_id];
          if (!st) return;
          this.openReminderWa(tenant, st, bill);
        });
      });
    },

    openReminderWa(tenant, student, bill) {
      const msg =
        `Assalamu'alaikum Wr. Wb. ${student.wali},\n\n` +
        `Menginformasikan rincian tagihan sekolah dari *${tenant.name}*:\n` +
        `- Nama Siswa: ${student.name} (NIS: ${student.nis}, Kelas ${student.kelas})\n` +
        `- Tagihan: ${bill.title}\n` +
        `- Nominal: *${formatRp(bill.amount)}*\n\n` +
        `Pembayaran dapat dilakukan di Loket Tata Usaha, transfer ke ${tenant.settings.bank_account}, atau via QRIS Dinamis di Portal Wali Murid (${tenant.subdomain}.mdigi.my.id).\n` +
        `Terima kasih atas perhatian Bapak/Ibu.`;

      UI.openWaModal({
        phone: student.wa,
        recipientName: student.wali + ' (Wali ' + student.name + ')',
        title: 'Tagih SPP 1-Klik via WhatsApp',
        message: msg,
      });
    },

    openReceiptPrint(tenant, student, bill) {
      const html58 = `
        <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
          ${sanitizeLogoUrl(tenant.settings.logo) ? `<img src="${escapeHtml(sanitizeLogoUrl(tenant.settings.logo))}" alt="Logo" class="w-10 h-10 object-contain mx-auto mb-1" />` : ''}
          <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
          <div class="text-[10px] text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
        </div>
        <div class="text-center font-bold mb-2">KUITANSI PEMBAYARAN SPP</div>
        <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
          <div class="flex justify-between"><span>No. Kuitansi</span><span>${escapeHtml(bill.receipt_no || '-')}</span></div>
          <div class="flex justify-between"><span>Tanggal</span><span>${formatDateID(bill.paid_at || todayISO())}</span></div>
          <div class="flex justify-between"><span>NIS / Kelas</span><span>${escapeHtml(student.nis)} / ${escapeHtml(student.kelas)}</span></div>
          <div class="flex justify-between"><span>Siswa</span><span class="text-right font-semibold">${escapeHtml(student.name)}</span></div>
          <div class="flex justify-between"><span>Metode</span><span>${escapeHtml(bill.method || 'Tunai')}</span></div>
        </div>
        <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
          <div class="font-semibold">${escapeHtml(bill.title)}</div>
          <div class="flex justify-between font-bold text-xs pt-1">
            <span>TOTAL LUNAS</span>
            <span>${formatRp(bill.amount)}</span>
          </div>
        </div>
        <div class="text-center text-[10px] text-slate-600 pt-1">
          Terima kasih. Simpan kuitansi ini sebagai bukti pembayaran sah.<br/>
          Powered by mdigi.my.id
        </div>
      `;

      const htmlA4 = `
        <div class="space-y-4">
          <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
            <div class="flex items-center gap-3">
              ${sanitizeLogoUrl(tenant.settings.logo) ? `<img src="${escapeHtml(sanitizeLogoUrl(tenant.settings.logo))}" alt="Logo" class="w-12 h-12 object-contain" />` : ''}
              <div>
                <div class="font-display font-bold text-lg text-slate-900">${escapeHtml(tenant.name)}</div>
                <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
              </div>
            </div>
            <div class="text-right">
              <div class="font-display font-bold text-base text-emerald-700">KUITANSI LUNAS</div>
              <div class="font-mono text-xs text-slate-600">${escapeHtml(bill.receipt_no || '-')}</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div><span class="text-slate-500">Nama Siswa:</span> <strong class="text-slate-900">${escapeHtml(student.name)}</strong></div>
            <div><span class="text-slate-500">Tanggal Bayar:</span> <strong class="font-mono">${formatDateID(bill.paid_at || todayISO())}</strong></div>
            <div><span class="text-slate-500">NIS / Kelas:</span> <strong class="font-mono">${escapeHtml(student.nis)}</strong> · Kelas ${escapeHtml(student.kelas)}</div>
            <div><span class="text-slate-500">Metode Bayar:</span> <strong>${escapeHtml(bill.method || 'Tunai')}</strong></div>
          </div>
          <table class="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr class="bg-slate-100">
                <th class="border border-slate-300 p-2.5 text-left">Uraian Pembayaran</th>
                <th class="border border-slate-300 p-2.5 text-left">Jenis</th>
                <th class="border border-slate-300 p-2.5 text-right">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="border border-slate-300 p-2.5 font-medium">${escapeHtml(bill.title)}</td>
                <td class="border border-slate-300 p-2.5">${bill.kind === 'rutin' ? 'SPP Rutin' : 'Tagihan Bebas'}</td>
                <td class="border border-slate-300 p-2.5 text-right font-mono font-bold">${formatRp(bill.amount)}</td>
              </tr>
            </tbody>
          </table>
          <div class="pt-6 flex justify-between items-end text-xs">
            <div class="text-slate-500">Kuitansi sah diterbitkan secara digital melalui mdigi.my.id</div>
            <div class="text-center">
              <div>Bendahara ${escapeHtml(tenant.name)}</div>
              <div class="h-12"></div>
              <div class="font-semibold border-t border-slate-400 pt-1 px-6">${escapeHtml(tenant.settings.treasurer_name || 'Bendahara')}</div>
            </div>
          </div>
        </div>
      `;

      UI.openPrintModal({
        title: 'Kuitansi Pembayaran — ' + student.name,
        paper: '58mm',
        htmlByPaper: { '58mm': html58, A4: htmlA4 },
        waPhone: student.wa,
        waName: student.wali,
        waSummary:
          `Kuitansi Pembayaran LUNAS - ${tenant.name}\n` +
          `No: ${bill.receipt_no}\n` +
          `Siswa: ${student.name} (${student.nis})\n` +
          `Pembayaran: ${bill.title}\n` +
          `Nominal: ${formatRp(bill.amount)} (${bill.method})\n` +
          `Tanggal: ${formatDateID(bill.paid_at)}\nTerima kasih.`,
      });
    },

    /* ---------------- 2. SPP & LOKET KASIR ---------------- */
    renderSppView(container, tenant, { readOnly, onMutate }) {
      const students = tenant.data.students || [];
      const bills = tenant.data.bills || [];
      const stuMap = Object.fromEntries(students.map((s) => [s.id, s]));

      const filterStatus = container.dataset.sppStatus || 'all';
      const searchVal = (container.dataset.sppSearch || '').toLowerCase();

      const filtered = bills.filter((b) => {
        const st = stuMap[b.student_id] || { name: '', nis: '', kelas: '' };
        const matchStatus = filterStatus === 'all' || (filterStatus === 'lunas' ? b.status === 'lunas' : b.status !== 'lunas');
        const matchText =
          !searchVal ||
          st.name.toLowerCase().includes(searchVal) ||
          st.nis.toLowerCase().includes(searchVal) ||
          b.title.toLowerCase().includes(searchVal);
        return matchStatus && matchText;
      });

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">SPP & Loket Kasir Sekolah</h2>
              <p class="text-sm text-slate-500 mt-0.5">Kelola data siswa, tagihan rutin/bebas, pembayaran otomatis masuk BKU, & tagih WA 1-klik.</p>
            </div>
            ${
              !readOnly
                ? `<div class="flex flex-wrap items-center gap-2">
                    <button type="button" id="spp-add-student-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0">
                      <i data-lucide="user-plus" class="w-4 h-4"></i>
                      Tambah Siswa
                    </button>
                    <button type="button" id="spp-add-bill-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0">
                      <i data-lucide="plus" class="w-4 h-4"></i>
                      Buat Tagihan Baru
                    </button>
                  </div>`
                : ''
            }
          </div>

          <!-- Filter Bar -->
          <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              ${[
                { id: 'all', label: 'Semua (' + bills.length + ')' },
                { id: 'belum', label: 'Tunggakan (' + bills.filter((b) => b.status !== 'lunas').length + ')' },
                { id: 'lunas', label: 'Lunas (' + bills.filter((b) => b.status === 'lunas').length + ')' },
              ]
                .map(
                  (t) => `
                <button type="button" data-spp-filter="${t.id}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterStatus === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">${t.label}</button>`
                )
                .join('')}
            </div>
            <div class="relative w-full sm:w-64">
              <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input type="text" id="spp-search-input" value="${escapeHtml(container.dataset.sppSearch || '')}" placeholder="Cari NIS, nama siswa, tagihan..." class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
          </div>

          <!-- Tabel Tagihan SPP -->
          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Siswa & NIS</th>
                    <th class="py-3 px-4">Tagihan</th>
                    <th class="py-3 px-4 text-right">Nominal</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-4 text-right">Aksi Loket</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    filtered.length === 0
                      ? '<tr><td colspan="5" class="py-10 text-center text-slate-400">Tidak ada data tagihan yang cocok.</td></tr>'
                      : filtered
                          .map((b) => {
                            const st = stuMap[b.student_id] || { name: 'Siswa', nis: '-', kelas: '-', wali: '-' };
                            const isPaid = b.status === 'lunas';
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                                  <div class="text-xs text-slate-500 font-mono">${escapeHtml(st.nis)} · Kelas ${escapeHtml(st.kelas)} · ${escapeHtml(st.wali)}</div>
                                </td>
                                <td class="py-3.5 px-4">
                                  <div class="font-medium text-slate-800">${escapeHtml(b.title)}</div>
                                  <div class="text-xs text-slate-500">${b.kind === 'rutin' ? 'SPP Rutin' : 'Tagihan Bebas'}${isPaid ? ' · ' + escapeHtml(b.method) + ' · ' + formatDateID(b.paid_at) : ''}</div>
                                </td>
                                <td class="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">${formatRp(b.amount)}</td>
                                <td class="py-3.5 px-4 whitespace-nowrap">
                                  ${
                                    isPaid
                                      ? `<span class="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700"><i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>Lunas</span>`
                                      : `<span class="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600"><i data-lucide="clock" class="w-3.5 h-3.5"></i>Belum Lunas</span>`
                                  }
                                </td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  <div class="inline-flex items-center gap-1.5">
                                    ${
                                      isPaid
                                        ? `<button type="button" data-print-bill="${b.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
                                            <i data-lucide="printer" class="w-3.5 h-3.5"></i>Kuitansi
                                          </button>`
                                        : `
                                          <button type="button" data-wa-bill="${b.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                                            <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>Tagih WA
                                          </button>
                                          ${
                                            !readOnly
                                              ? `<button type="button" data-qris-bill="${b.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50 text-xs font-semibold text-cyan-800 hover:bg-cyan-100">
                                                  <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>QRIS
                                                </button>
                                                <button type="button" data-pay-bill="${b.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                                                  Bayar
                                                </button>`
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

      // Filters
      container.querySelectorAll('[data-spp-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.sppStatus = btn.getAttribute('data-spp-filter');
          this.renderSppView(container, API.getTenant(tenant.id), { readOnly, onMutate });
        });
      });

      const searchEl = document.getElementById('spp-search-input');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          container.dataset.sppSearch = searchEl.value;
          this.renderSppView(container, API.getTenant(tenant.id), { readOnly, onMutate });
          const refocused = document.getElementById('spp-search-input');
          if (refocused) {
            refocused.focus();
            refocused.setSelectionRange(refocused.value.length, refocused.value.length);
          }
        });
      }

      // Pay action helper
      const settleBill = (billId, method) => {
        let paidBill = null;
        let stu = null;
        API.updateTenant(tenant.id, (t) => {
          const b = t.data.bills.find((x) => x.id === billId);
          if (!b || b.status === 'lunas') return;
          stu = t.data.students.find((s) => s.id === b.student_id);
          const recNo = 'KWT-' + todayISO().slice(0, 4) + '-' + String(t.data.bills.filter((x) => x.status === 'lunas').length + 1).padStart(3, '0');
          b.status = 'lunas';
          b.paid_at = todayISO();
          b.method = method;
          b.receipt_no = recNo;
          paidBill = Object.assign({}, b);

          t.cashflow.push({
            id: 'cf-' + Date.now(),
            date: todayISO(),
            type: 'in',
            category: b.kind === 'rutin' ? 'SPP Rutin' : 'Tagihan Bebas',
            description: `${b.title} - ${stu ? stu.name : 'Siswa'} (${method})`,
            amount: Number(b.amount),
            ref: recNo,
          });
        });

        if (paidBill && stu) {
          UI.toast(`Pembayaran ${stu.name} lunas & otomatis masuk Arus Kas.`, 'success');
          if (onMutate) onMutate();
          this.openReceiptPrint(API.getTenant(tenant.id), stu, paidBill);
        }
      };

      // Row action buttons
      container.querySelectorAll('[data-wa-bill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-wa-bill'));
          if (b && stuMap[b.student_id]) this.openReminderWa(tenant, stuMap[b.student_id], b);
        });
      });

      container.querySelectorAll('[data-print-bill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-print-bill'));
          if (b && stuMap[b.student_id]) this.openReceiptPrint(tenant, stuMap[b.student_id], b);
        });
      });

      container.querySelectorAll('[data-qris-bill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-qris-bill'));
          if (!b || !stuMap[b.student_id]) return;
          const st = stuMap[b.student_id];
          UI.openQrisModal({
            title: 'QRIS Dinamis — ' + b.title,
            subtitle: `${st.name} (NIS ${st.nis})`,
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: b.amount,
            waPhone: tenant.settings.admin_wa,
            waName: 'Bendahara ' + tenant.name,
            onConfirmPaid: () => settleBill(b.id, 'QRIS'),
          });
        });
      });

      container.querySelectorAll('[data-pay-bill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-pay-bill'));
          if (!b || !stuMap[b.student_id]) return;
          const st = stuMap[b.student_id];
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Terima Pembayaran SPP</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="spp-pay-form" class="p-6 space-y-4">
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1 text-sm">
                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)} <span class="font-mono text-xs text-slate-500">(${escapeHtml(st.nis)})</span></div>
                  <div class="text-xs text-slate-600">${escapeHtml(b.title)}</div>
                  <div class="font-mono text-xl font-bold text-emerald-700 pt-1">${formatRp(b.amount)}</div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1.5">Metode Pembayaran</label>
                  <select name="method" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">
                    <option value="Tunai">Tunai di Loket</option>
                    <option value="Transfer">Transfer Rekening Sekolah</option>
                    <option value="QRIS">QRIS Sekolah</option>
                  </select>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Proses Lunas & Cetak Kuitansi</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('spp-pay-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const method = new FormData(form).get('method');
              UI.closeModal();
              settleBill(b.id, method);
            });
          }
        });
      });

      // Add Student Modal
      const addStuBtn = document.getElementById('spp-add-student-btn');
      if (addStuBtn && !readOnly) {
        addStuBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Siswa Baru</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="add-stu-form" class="p-6 space-y-3.5">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">NIS</label>
                    <input type="text" name="nis" value="202400${students.length + 1}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Kelas</label>
                    <input type="text" name="kelas" placeholder="4A" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap Siswa</label>
                  <input type="text" name="name" required placeholder="Misal: Bilal Al-Fatih" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Wali Murid</label>
                    <input type="text" name="wali" required placeholder="Bpk./Ibu..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. WA Wali</label>
                    <input type="text" name="wa" required placeholder="0812xxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal SPP Bulanan (Rp)</label>
                  <input type="number" name="spp_amount" value="350000" min="0" step="5000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Siswa</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('add-stu-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const newStuId = 'stu-' + Date.now();
              const sppAmt = Number(fd.get('spp_amount')) || 350000;
              API.updateTenant(tenant.id, (t) => {
                t.data.students.push({
                  id: newStuId,
                  nis: String(fd.get('nis')).trim(),
                  name: String(fd.get('name')).trim(),
                  kelas: String(fd.get('kelas')).trim(),
                  wali: String(fd.get('wali')).trim(),
                  wa: normalizePhone(fd.get('wa')),
                  spp_amount: sppAmt,
                });
                t.data.bills.unshift({
                  id: 'bill-' + Date.now(),
                  student_id: newStuId,
                  title: 'SPP Bulan ' + currentMonthISO(),
                  kind: 'rutin',
                  amount: sppAmt,
                  status: 'belum',
                  paid_at: null,
                  method: null,
                  receipt_no: null,
                });
              });
              UI.closeModal();
              UI.toast('Siswa baru & tagihan SPP bulan ini berhasil ditambahkan.', 'success');
              if (onMutate) onMutate();
            });
          }
        });
      }

      // Add Bill Modal
      const addBillBtn = document.getElementById('spp-add-bill-btn');
      if (addBillBtn && !readOnly) {
        addBillBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Buat Tagihan SPP / Tagihan Bebas</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="add-bill-form" class="p-6 space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Siswa</label>
                  <select name="student_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="ALL">Semua Siswa (${students.length} siswa)</option>
                    ${students.map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.nis)} · ${escapeHtml(s.kelas)})</option>`).join('')}
                  </select>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jenis Tagihan</label>
                    <select name="kind" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      <option value="rutin">SPP Rutin</option>
                      <option value="bebas">Tagihan Bebas</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal (Rp)</label>
                    <input type="number" name="amount" value="350000" min="1000" step="1000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Tagihan</label>
                  <input type="text" name="title" placeholder="Misal: Uang Seragam / Buku LKS Semester 2" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Terbitkan Tagihan</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('add-bill-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const target = fd.get('student_id');
              const ids = target === 'ALL' ? students.map((s) => s.id) : [target];
              API.updateTenant(tenant.id, (t) => {
                ids.forEach((sid, idx) => {
                  t.data.bills.unshift({
                    id: 'bill-' + Date.now() + '-' + idx,
                    student_id: sid,
                    title: String(fd.get('title')).trim(),
                    kind: fd.get('kind'),
                    amount: Number(fd.get('amount')),
                    status: 'belum',
                    paid_at: null,
                    method: null,
                    receipt_no: null,
                  });
                });
              });
              UI.closeModal();
              UI.toast(`${ids.length} tagihan baru berhasil diterbitkan.`, 'success');
              if (onMutate) onMutate();
            });
          }
        });
      }
    },

    /* ---------------- 3. TABUNGAN SISWA (TERPISAH DARI KAS OPERASIONAL) ---------------- */
    renderTabunganView(container, tenant, { readOnly, onMutate }) {
      const students = tenant.data.students || [];
      const savings = tenant.data.savings || [];
      const savingsMap = this.computeSavingsMap(tenant);
      const totalDana = Object.values(savingsMap).reduce((s, v) => s + v, 0);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Tabungan Siswa & Buku Tabungan Digital</h2>
              <p class="text-sm text-slate-500 mt-0.5">Dana tabungan dicatat terpisah dari kas operasional sekolah agar pembukuan tetap akuntabel.</p>
            </div>
            <div class="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-right">
              <div class="text-xs text-slate-500">Total Dana Titipan Tabungan</div>
              <div class="font-mono text-lg font-bold text-cyan-700 tabular-nums">${formatRp(totalDana)}</div>
            </div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">NIS</th>
                    <th class="py-3 px-4">Nama Siswa & Kelas</th>
                    <th class="py-3 px-4 text-right">Total Mutasi</th>
                    <th class="py-3 px-4 text-right">Saldo Tabungan</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${students
                    .map((st) => {
                      const bal = savingsMap[st.id] || 0;
                      const count = savings.filter((m) => m.student_id === st.id).length;
                      return `
                        <tr class="hover:bg-slate-50/70 transition-colors">
                          <td class="py-3.5 px-4 font-mono text-xs text-slate-600">${escapeHtml(st.nis)}</td>
                          <td class="py-3.5 px-4">
                            <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                            <div class="text-xs text-slate-500">Kelas ${escapeHtml(st.kelas)} · Wali: ${escapeHtml(st.wali)}</div>
                          </td>
                          <td class="py-3.5 px-4 text-right font-mono text-xs text-slate-500">${count} transaksi</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-cyan-700">${formatRp(bal)}</td>
                          <td class="py-3.5 px-4 text-right whitespace-nowrap">
                            <div class="inline-flex items-center gap-1.5">
                              ${
                                !readOnly
                                  ? `<button type="button" data-sav-tx="setor:${st.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Setor</button>
                                     <button type="button" data-sav-tx="tarik:${st.id}" class="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100">Tarik</button>`
                                  : ''
                              }
                              <button type="button" data-sav-book="${st.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
                                <i data-lucide="book-open" class="w-3.5 h-3.5"></i>Buku Tabungan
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

      // Setor / Tarik Modal with Balance Validation
      container.querySelectorAll('[data-sav-tx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const [txType, stuId] = btn.getAttribute('data-sav-tx').split(':');
          const st = students.find((s) => s.id === stuId);
          if (!st) return;
          const currentBal = savingsMap[st.id] || 0;
          const isSetor = txType === 'setor';

          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">${isSetor ? 'Setor Tabungan Siswa' : 'Tarik Tabungan Siswa'}</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="sav-tx-form" class="p-6 space-y-4">
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm">
                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)} (${escapeHtml(st.kelas)})</div>
                  <div class="text-xs text-slate-500 mt-1">Saldo saat ini: <strong class="font-mono text-cyan-700">${formatRp(currentBal)}</strong></div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal ${isSetor ? 'Setoran' : 'Penarikan'} (Rp)</label>
                  <input type="number" name="amount" min="1000" step="1000" ${!isSetor ? `max="${currentBal}"` : ''} required placeholder="50000" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Keterangan</label>
                  <input type="text" name="note" value="${isSetor ? 'Setoran tabungan siswa' : 'Penarikan tabungan siswa'}" required class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg ${isSetor ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'} text-white text-sm font-semibold">
                    ${isSetor ? 'Simpan Setoran' : 'Proses Penarikan'}
                  </button>
                </div>
              </form>
            </div>
          `);

          const form = document.getElementById('sav-tx-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const amt = Number(fd.get('amount')) || 0;
              if (amt <= 0) {
                UI.toast('Nominal harus lebih dari Rp 0.', 'error');
                return;
              }
              if (!isSetor && amt > currentBal) {
                UI.toast('Penarikan ditolak: Saldo tabungan siswa tidak mencukupi!', 'error');
                return;
              }
              API.updateTenant(tenant.id, (t) => {
                t.data.savings.push({
                  id: 'sav-' + Date.now(),
                  student_id: st.id,
                  date: todayISO(),
                  type: txType,
                  amount: amt,
                  note: String(fd.get('note')).trim(),
                });
              });
              UI.closeModal();
              UI.toast(`${isSetor ? 'Setoran' : 'Penarikan'} ${formatRp(amt)} untuk ${st.name} berhasil dicatat.`, 'success');
              if (onMutate) onMutate();
            });
          }
        });
      });

      // Buku Tabungan Digital (Print Preview A5)
      container.querySelectorAll('[data-sav-book]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = students.find((s) => s.id === btn.getAttribute('data-sav-book'));
          if (!st) return;
          const rows = savings.filter((m) => m.student_id === st.id);
          let run = 0;
          const computed = rows.map((r) => {
            run += r.type === 'setor' ? Number(r.amount) : -Number(r.amount);
            return Object.assign({}, r, { balance: run });
          });

          const htmlA5 = `
            <div class="space-y-4">
              <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div>
                  <div class="font-display font-bold text-base text-slate-900">BUKU TABUNGAN DIGITAL SISWA</div>
                  <div class="text-xs text-slate-600">${escapeHtml(tenant.name)}</div>
                </div>
                <div class="text-right text-xs">
                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                  <div class="font-mono text-slate-500">NIS ${escapeHtml(st.nis)} · Kelas ${escapeHtml(st.kelas)}</div>
                </div>
              </div>
              <table class="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr class="bg-slate-100">
                    <th class="border border-slate-300 p-2 text-left">Tanggal</th>
                    <th class="border border-slate-300 p-2 text-left">Keterangan</th>
                    <th class="border border-slate-300 p-2 text-right">Setor</th>
                    <th class="border border-slate-300 p-2 text-right">Tarik</th>
                    <th class="border border-slate-300 p-2 text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    computed.length === 0
                      ? '<tr><td colspan="5" class="border border-slate-300 p-4 text-center text-slate-500">Belum ada mutasi tabungan.</td></tr>'
                      : computed
                          .map(
                            (r) => `
                          <tr>
                            <td class="border border-slate-300 p-2 font-mono whitespace-nowrap">${formatDateID(r.date)}</td>
                            <td class="border border-slate-300 p-2">${escapeHtml(r.note)}</td>
                            <td class="border border-slate-300 p-2 text-right font-mono text-emerald-700">${r.type === 'setor' ? formatRp(r.amount) : '-'}</td>
                            <td class="border border-slate-300 p-2 text-right font-mono text-rose-700">${r.type === 'tarik' ? formatRp(r.amount) : '-'}</td>
                            <td class="border border-slate-300 p-2 text-right font-mono font-bold">${formatRp(r.balance)}</td>
                          </tr>`
                          )
                          .join('')
                  }
                </tbody>
              </table>
              <div class="flex justify-between items-center text-xs pt-2">
                <span class="text-slate-500">Dicetak: ${formatDateID(todayISO())}</span>
                <span class="font-mono font-bold text-sm text-cyan-800">Saldo Akhir: ${formatRp(run)}</span>
              </div>
            </div>
          `;

          UI.openPrintModal({
            title: 'Buku Tabungan Digital — ' + st.name,
            paper: 'A5',
            htmlContent: htmlA5,
            waPhone: st.wa,
            waName: st.wali,
            waSummary: `Rekap Tabungan Siswa ${tenant.name}:\nSiswa: ${st.name} (NIS ${st.nis})\nSaldo Terakhir: ${formatRp(run)} (${computed.length} mutasi).`,
          });
        });
      });
    },

    /* ---------------- 4. PENGGAJIAN GURU & STAF ---------------- */
    renderGajiView(container, tenant, { readOnly, onMutate }) {
      const teachers = tenant.data.teachers || [];
      const curMonth = currentMonthISO();
      const totalBeban = teachers.reduce((s, t) => s + this.computeTeacherNet(t), 0);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Penggajian Guru & Staf</h2>
              <p class="text-sm text-slate-500 mt-0.5">Hitung otomatis Gaji Pokok + Tunjangan + Honor Jam Mengajar - Potongan. Bayar gaji otomatis tercatat di BKU.</p>
            </div>
            <div class="flex items-center gap-3">
              <div class="bg-white border border-slate-200 rounded-xl px-4 py-2 text-right">
                <div class="text-xs text-slate-500">Total Estimasi Gaji (${curMonth})</div>
                <div class="font-mono text-base font-bold text-slate-900 tabular-nums">${formatRp(totalBeban)}</div>
              </div>
              ${
                !readOnly
                  ? `<button type="button" id="gaji-add-teacher-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0">
                      <i data-lucide="user-plus" class="w-4 h-4"></i>
                      Tambah Guru / Staf
                    </button>`
                  : ''
              }
            </div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Guru / Staf</th>
                    <th class="py-3 px-4 text-right">Gaji Pokok</th>
                    <th class="py-3 px-4 text-right">Tunjangan</th>
                    <th class="py-3 px-4 text-right">Honor Mengajar</th>
                    <th class="py-3 px-4 text-right">Potongan</th>
                    <th class="py-3 px-4 text-right">Total Diterima</th>
                    <th class="py-3 px-4">Status (${curMonth})</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${teachers
                    .map((t) => {
                      const honorTot = (Number(t.honor_per_jam) || 0) * (Number(t.jam_mengajar) || 0);
                      const net = this.computeTeacherNet(t);
                      const isPaid = t.last_paid_month === curMonth;
                      return `
                        <tr class="hover:bg-slate-50/70 transition-colors">
                          <td class="py-3.5 px-4">
                            <div class="font-semibold text-slate-900">${escapeHtml(t.name)}</div>
                            <div class="text-xs text-slate-500">${escapeHtml(t.role)}</div>
                          </td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">${formatRp(t.gaji_pokok)}</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">${formatRp(t.tunjangan)}</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            <div>${formatRp(honorTot)}</div>
                            <div class="text-[11px] text-slate-400">${t.jam_mengajar} jam × ${formatRp(t.honor_per_jam)}</div>
                          </td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">-${formatRp(t.potongan)}</td>
                          <td class="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">${formatRp(net)}</td>
                          <td class="py-3.5 px-4 whitespace-nowrap">
                            ${
                              isPaid
                                ? `<span class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>Sudah Dibayar</span>`
                                : `<span class="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><i data-lucide="clock" class="w-3.5 h-3.5"></i>Belum Diproses</span>`
                            }
                          </td>
                          <td class="py-3.5 px-4 text-right whitespace-nowrap">
                            <div class="inline-flex items-center gap-1.5">
                              ${
                                !isPaid && !readOnly
                                  ? `<button type="button" data-pay-salary="${t.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Proses & Bayar Gaji</button>`
                                  : ''
                              }
                              <button type="button" data-slip-salary="${t.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
                                <i data-lucide="printer" class="w-3.5 h-3.5"></i>Slip Gaji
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

      const openSlipModal = (teacher) => {
        const honorTot = (Number(teacher.honor_per_jam) || 0) * (Number(teacher.jam_mengajar) || 0);
        const net = this.computeTeacherNet(teacher);
        const slipNo = teacher.last_slip_no || 'SLIP-' + curMonth.replace('-', '') + '-' + teacher.id.slice(-3).toUpperCase();

        const html58 = `
          <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px] text-slate-600">SLIP GAJI GURU & STAF</div>
          </div>
          <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
            <div class="flex justify-between"><span>No. Slip</span><span>${escapeHtml(slipNo)}</span></div>
            <div class="flex justify-between"><span>Periode</span><span>${curMonth}</span></div>
            <div class="flex justify-between"><span>Nama</span><span class="font-semibold text-right">${escapeHtml(teacher.name)}</span></div>
            <div class="flex justify-between"><span>Jabatan</span><span class="text-right">${escapeHtml(teacher.role)}</span></div>
          </div>
          <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
            <div class="flex justify-between"><span>Gaji Pokok</span><span>${formatRp(teacher.gaji_pokok)}</span></div>
            <div class="flex justify-between"><span>Tunjangan</span><span>${formatRp(teacher.tunjangan)}</span></div>
            <div class="flex justify-between"><span>Honor (${teacher.jam_mengajar}j)</span><span>${formatRp(honorTot)}</span></div>
            <div class="flex justify-between"><span>Potongan</span><span>-${formatRp(teacher.potongan)}</span></div>
            <div class="flex justify-between font-bold text-xs pt-1 border-t border-dashed border-slate-300">
              <span>GAJI BERSIH</span><span>${formatRp(net)}</span>
            </div>
          </div>
          <div class="text-center text-[10px] text-slate-500">Bendahara ${escapeHtml(tenant.name)}<br/>mdigi.my.id</div>
        `;

        const htmlA5 = `
          <div class="space-y-4">
            <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
              <div>
                <div class="font-display font-bold text-base text-slate-900">${escapeHtml(tenant.name)}</div>
                <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
              </div>
              <div class="text-right">
                <div class="font-display font-bold text-sm text-slate-900">SLIP GAJI BULANAN</div>
                <div class="font-mono text-xs text-slate-500">${escapeHtml(slipNo)} · Periode ${curMonth}</div>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded p-3">
              <div><span class="text-slate-500">Nama Pegawai:</span> <strong class="text-slate-900">${escapeHtml(teacher.name)}</strong></div>
              <div><span class="text-slate-500">Jabatan:</span> <strong>${escapeHtml(teacher.role)}</strong></div>
            </div>
            <table class="w-full text-xs border-collapse border border-slate-300">
              <tbody>
                <tr><td class="border border-slate-300 p-2">Gaji Pokok</td><td class="border border-slate-300 p-2 text-right font-mono">${formatRp(teacher.gaji_pokok)}</td></tr>
                <tr><td class="border border-slate-300 p-2">Tunjangan Jabatan / Transport</td><td class="border border-slate-300 p-2 text-right font-mono">${formatRp(teacher.tunjangan)}</td></tr>
                <tr><td class="border border-slate-300 p-2">Honor Jam Mengajar (${teacher.jam_mengajar} jam × ${formatRp(teacher.honor_per_jam)})</td><td class="border border-slate-300 p-2 text-right font-mono">${formatRp(honorTot)}</td></tr>
                <tr><td class="border border-slate-300 p-2 text-rose-700">Potongan / Iuran</td><td class="border border-slate-300 p-2 text-right font-mono text-rose-700">-${formatRp(teacher.potongan)}</td></tr>
                <tr class="bg-slate-100 font-bold"><td class="border border-slate-300 p-2.5">TOTAL GAJI BERSIH DITERIMA</td><td class="border border-slate-300 p-2.5 text-right font-mono text-sm">${formatRp(net)}</td></tr>
              </tbody>
            </table>
            <div class="pt-6 grid grid-cols-2 gap-6 text-xs text-center">
              <div><div>Penerima,</div><div class="h-12"></div><div class="font-semibold border-t border-slate-400 pt-1 inline-block px-4">${escapeHtml(teacher.name)}</div></div>
              <div><div>Bendahara Sekolah,</div><div class="h-12"></div><div class="font-semibold border-t border-slate-400 pt-1 inline-block px-4">${escapeHtml(tenant.settings.treasurer_name || 'Bendahara')}</div></div>
            </div>
          </div>
        `;

        UI.openPrintModal({
          title: 'Slip Gaji — ' + teacher.name,
          paper: 'A5',
          htmlByPaper: { '58mm': html58, A5: htmlA5 },
          waPhone: tenant.settings.admin_wa,
          waName: teacher.name,
          waSummary: `Slip Gaji ${tenant.name} (${curMonth})\nNama: ${teacher.name}\nTotal Diterima: ${formatRp(net)}\nNo. Slip: ${slipNo}`,
        });
      };

      // Process & Pay Salary -> automatically adds Cashflow OUT
      container.querySelectorAll('[data-pay-salary]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tid = btn.getAttribute('data-pay-salary');
          let paidTeacher = null;
          API.updateTenant(tenant.id, (t) => {
            const tch = t.data.teachers.find((x) => x.id === tid);
            if (!tch) return;
            const net = this.computeTeacherNet(tch);
            const slipNo = 'SLIP-' + curMonth.replace('-', '') + '-' + String(Date.now()).slice(-3);
            tch.last_paid_month = curMonth;
            tch.last_slip_no = slipNo;
            paidTeacher = Object.assign({}, tch);

            t.cashflow.push({
              id: 'cf-' + Date.now(),
              date: todayISO(),
              type: 'out',
              category: 'Penggajian Guru & Staf',
              description: `Gaji ${curMonth} - ${tch.name} (${tch.role})`,
              amount: net,
              ref: slipNo,
            });
          });

          if (paidTeacher) {
            UI.toast(`Gaji ${paidTeacher.name} diproses & otomatis tercatat sebagai Pengeluaran di BKU.`, 'success');
            if (onMutate) onMutate();
            openSlipModal(paidTeacher);
          }
        });
      });

      container.querySelectorAll('[data-slip-salary]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tch = teachers.find((x) => x.id === btn.getAttribute('data-slip-salary'));
          if (tch) openSlipModal(tch);
        });
      });

      const addTchBtn = document.getElementById('gaji-add-teacher-btn');
      if (addTchBtn && !readOnly) {
        addTchBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Guru / Staf</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="add-tch-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Guru / Staf</label>
                  <input type="text" name="name" required placeholder="Misal: Ahmad Zaki, S.Pd" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Jabatan / Mapel</label>
                  <input type="text" name="role" required placeholder="Guru Bahasa Inggris" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Gaji Pokok (Rp)</label>
                    <input type="number" name="gaji_pokok" value="2000000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Tunjangan (Rp)</label>
                    <input type="number" name="tunjangan" value="300000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="grid grid-cols-3 gap-2.5">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Honor/Jam</label>
                    <input type="number" name="honor_per_jam" value="25000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jam/Bln</label>
                    <input type="number" name="jam_mengajar" value="16" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Potongan</label>
                    <input type="number" name="potongan" value="0" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Data</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('add-tch-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                t.data.teachers.push({
                  id: 'tch-' + Date.now(),
                  name: String(fd.get('name')).trim(),
                  role: String(fd.get('role')).trim(),
                  gaji_pokok: Number(fd.get('gaji_pokok')) || 0,
                  tunjangan: Number(fd.get('tunjangan')) || 0,
                  honor_per_jam: Number(fd.get('honor_per_jam')) || 0,
                  jam_mengajar: Number(fd.get('jam_mengajar')) || 0,
                  potongan: Number(fd.get('potongan')) || 0,
                  last_paid_month: '',
                  last_slip_no: '',
                });
              });
              UI.closeModal();
              UI.toast('Data guru/staf baru ditambahkan.', 'success');
              if (onMutate) onMutate();
            });
          }
        });
      }
    },

    /* ---------------- 5. PORTAL WALI MURID (NIS -> SPP + TABUNGAN + QRIS DINAMIS + WA) ---------------- */
    renderWaliPortal(container, tenant) {
      const students = tenant.data.students || [];
      const defaultNis = container.dataset.waliNis || (students.find((s) => s.nis === '2024004')?.nis || students[0]?.nis || '');
      const selectedStudent = students.find((s) => s.nis.toLowerCase() === defaultNis.toLowerCase()) || null;

      const bills = selectedStudent ? (tenant.data.bills || []).filter((b) => b.student_id === selectedStudent.id) : [];
      const unpaid = bills.filter((b) => b.status !== 'lunas');
      const unpaidTotal = unpaid.reduce((s, b) => s + Number(b.amount), 0);
      const savingsMap = this.computeSavingsMap(tenant);
      const stuSavingBal = selectedStudent ? savingsMap[selectedStudent.id] || 0 : 0;
      const stuSavingsRows = selectedStudent ? (tenant.data.savings || []).filter((m) => m.student_id === selectedStudent.id) : [];

      container.innerHTML = `
        <div class="max-w-4xl mx-auto space-y-6">
          <div class="bg-white rounded-2xl border border-slate-200 p-6">
            <div class="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
              <div>
                <div class="text-xs font-semibold text-cyan-700">Portal Resmi Wali Murid · ${escapeHtml(tenant.subdomain)}.mdigi.my.id</div>
                <h2 class="font-display text-2xl font-bold text-slate-900 mt-1">${escapeHtml(tenant.name)}</h2>
                <p class="text-sm text-slate-500 mt-0.5">Masukkan Nomor Induk Siswa (NIS) untuk melihat status SPP, saldo tabungan, dan bayar via QRIS Dinamis.</p>
              </div>
            </div>

            <form id="wali-nis-form" class="mt-5 flex flex-wrap gap-2.5">
              <input type="text" id="wali-nis-input" value="${escapeHtml(defaultNis)}" placeholder="Masukkan NIS Siswa (contoh: 2024004)" required class="flex-1 min-w-[220px] px-4 py-2.5 rounded-xl border border-slate-200 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
              <button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0">Cek Data Siswa</button>
            </form>

            <!-- Pintasan NIS Demo agar mudah diuji -->
            <div class="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Uji cepat NIS:</span>
              ${students
                .map(
                  (s) => `
                <button type="button" data-pick-nis="${escapeHtml(s.nis)}" class="px-2.5 py-1 rounded-md border ${
                  selectedStudent && selectedStudent.id === s.id
                    ? 'border-cyan-600 bg-cyan-50 text-cyan-800 font-semibold'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                } font-mono transition-colors">${escapeHtml(s.nis)} (${escapeHtml(s.name.split(' ')[0])})</button>`
                )
                .join('')}
            </div>
          </div>

          ${
            !selectedStudent
              ? `<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                  <div class="text-sm font-semibold text-slate-700">NIS "${escapeHtml(defaultNis)}" tidak ditemukan.</div>
                  <p class="text-xs text-slate-500 mt-1">Periksa kembali NIS pada kartu pelajar anak atau pilih contoh NIS di atas.</p>
                </div>`
              : `
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div class="bg-white rounded-xl border border-slate-200 p-5">
                    <div class="text-xs text-slate-500">Identitas Siswa</div>
                    <div class="font-display font-bold text-base text-slate-900 mt-1">${escapeHtml(selectedStudent.name)}</div>
                    <div class="text-xs text-slate-500 font-mono mt-1">NIS ${escapeHtml(selectedStudent.nis)} · Kelas ${escapeHtml(selectedStudent.kelas)}</div>
                    <div class="text-xs text-slate-500 mt-0.5">Wali: ${escapeHtml(selectedStudent.wali)}</div>
                  </div>
                  <div class="bg-white rounded-xl border border-slate-200 p-5">
                    <div class="text-xs text-slate-500">Total Tagihan Belum Lunas</div>
                    <div class="font-mono text-2xl font-bold ${unpaidTotal > 0 ? 'text-rose-600' : 'text-emerald-600'} tabular-nums mt-1.5">${formatRp(unpaidTotal)}</div>
                    <div class="text-xs text-slate-500 mt-1">${unpaid.length > 0 ? unpaid.length + ' tagihan menunggu pembayaran' : 'Semua tagihan sudah lunas'}</div>
                  </div>
                  <div class="bg-white rounded-xl border border-slate-200 p-5">
                    <div class="text-xs text-slate-500">Saldo Tabungan Anak</div>
                    <div class="font-mono text-2xl font-bold text-cyan-700 tabular-nums mt-1.5">${formatRp(stuSavingBal)}</div>
                    <div class="text-xs text-slate-500 mt-1">${stuSavingsRows.length} catatan mutasi tabungan</div>
                  </div>
                </div>

                <!-- Rincian Tagihan & Bayar QRIS Dinamis -->
                <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div class="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <h3 class="font-display font-bold text-sm text-slate-900">Status Tagihan SPP & Kegiatan</h3>
                    ${
                      unpaidTotal > 0
                        ? `<div class="flex flex-wrap items-center gap-2">
                            <button type="button" id="wali-pay-all-qris" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                              <i data-lucide="qr-code" class="w-4 h-4"></i>
                              Bayar Semua via QRIS Dinamis (${formatRp(unpaidTotal)})
                            </button>
                            <button type="button" id="wali-confirm-wa" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
                              <i data-lucide="message-circle" class="w-4 h-4 text-emerald-600"></i>
                              Konfirmasi ke WA Bendahara
                            </button>
                          </div>`
                        : `<button type="button" id="wali-confirm-wa" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
                            <i data-lucide="message-circle" class="w-4 h-4 text-emerald-600"></i>
                            Hubungi WA Bendahara
                          </button>`
                    }
                  </div>
                  <div class="divide-y divide-slate-100">
                    ${bills
                      .map((b) => {
                        const isPaid = b.status === 'lunas';
                        return `
                          <div class="p-4 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div class="font-semibold text-sm text-slate-900">${escapeHtml(b.title)}</div>
                              <div class="text-xs text-slate-500 mt-0.5">${b.kind === 'rutin' ? 'SPP Rutin' : 'Tagihan Bebas'}${isPaid ? ' · Lunas ' + formatDateID(b.paid_at) + ' (' + escapeHtml(b.method) + ')' : ' · Menunggu pembayaran'}</div>
                            </div>
                            <div class="flex items-center gap-3">
                              <div class="font-mono font-bold text-sm text-slate-900 tabular-nums">${formatRp(b.amount)}</div>
                              ${
                                isPaid
                                  ? `<span class="text-xs font-semibold text-emerald-700">Lunas</span>`
                                  : `<button type="button" data-wali-qris-one="${b.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700">
                                      <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>Bayar QRIS
                                    </button>`
                              }
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                </div>

                <!-- Riwayat Tabungan Anak -->
                <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h3 class="font-display font-bold text-sm text-slate-900">Riwayat Tabungan Anak</h3>
                    <span class="font-mono text-xs font-bold text-cyan-700">Saldo: ${formatRp(stuSavingBal)}</span>
                  </div>
                  <div class="divide-y divide-slate-100 text-sm">
                    ${
                      stuSavingsRows.length === 0
                        ? '<div class="p-6 text-center text-xs text-slate-400">Belum ada transaksi tabungan.</div>'
                        : [...stuSavingsRows]
                            .reverse()
                            .map(
                              (r) => `
                            <div class="px-5 py-3 flex items-center justify-between gap-3">
                              <div>
                                <div class="font-medium text-slate-800">${escapeHtml(r.note)}</div>
                                <div class="text-xs text-slate-500 font-mono">${formatDateID(r.date)}</div>
                              </div>
                              <div class="font-mono font-semibold tabular-nums ${r.type === 'setor' ? 'text-emerald-600' : 'text-rose-600'}">
                                ${r.type === 'setor' ? '+' : '-'}${formatRp(r.amount)}
                              </div>
                            </div>`
                            )
                            .join('')
                    }
                  </div>
                </div>
              `
          }
        </div>
      `;

      refreshIcons();

      const nisForm = document.getElementById('wali-nis-form');
      if (nisForm) {
        nisForm.addEventListener('submit', (e) => {
          e.preventDefault();
          container.dataset.waliNis = document.getElementById('wali-nis-input').value.trim();
          this.renderWaliPortal(container, tenant);
        });
      }

      container.querySelectorAll('[data-pick-nis]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.waliNis = btn.getAttribute('data-pick-nis');
          this.renderWaliPortal(container, tenant);
        });
      });

      const openWaliWa = (nominalLabel) => {
        if (!selectedStudent) return;
        UI.openWaModal({
          phone: tenant.settings.admin_wa,
          recipientName: 'Bendahara ' + tenant.name,
          title: 'Konfirmasi Pembayaran ke WA Bendahara',
          message:
            `Assalamu'alaikum Bendahara ${tenant.name},\n\n` +
            `Saya ${selectedStudent.wali} (Wali dari *${selectedStudent.name}*, NIS: ${selectedStudent.nis}, Kelas ${selectedStudent.kelas}) ingin mengonfirmasi pembayaran SPP sebesar *${nominalLabel}*.\n` +
            `Mohon bantuannya untuk verifikasi dan pembaruan status tagihan. Terima kasih.`,
        });
      };

      const confirmWaBtn = document.getElementById('wali-confirm-wa');
      if (confirmWaBtn) {
        confirmWaBtn.addEventListener('click', () => openWaliWa(formatRp(unpaidTotal || 0)));
      }

      const payAllBtn = document.getElementById('wali-pay-all-qris');
      if (payAllBtn && selectedStudent) {
        payAllBtn.addEventListener('click', () => {
          UI.openQrisModal({
            title: 'QRIS Dinamis — Pelunasan SPP',
            subtitle: `${selectedStudent.name} (NIS ${selectedStudent.nis})`,
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: unpaidTotal,
            waPhone: tenant.settings.admin_wa,
            waName: 'Bendahara ' + tenant.name,
            waMessage: `Assalamu'alaikum Bendahara ${tenant.name}, saya ${selectedStudent.wali} sudah membayar tagihan SPP ananda ${selectedStudent.name} (NIS ${selectedStudent.nis}) via QRIS Dinamis sebesar ${formatRp(unpaidTotal)}. Mohon dicek. Terima kasih.`,
          });
        });
      }

      container.querySelectorAll('[data-wali-qris-one]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-wali-qris-one'));
          if (!b || !selectedStudent) return;
          UI.openQrisModal({
            title: 'QRIS Dinamis — ' + b.title,
            subtitle: `${selectedStudent.name} (NIS ${selectedStudent.nis})`,
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: b.amount,
            waPhone: tenant.settings.admin_wa,
            waName: 'Bendahara ' + tenant.name,
            waMessage: `Assalamu'alaikum Bendahara ${tenant.name}, saya ${selectedStudent.wali} sudah membayar ${b.title} ananda ${selectedStudent.name} (NIS ${selectedStudent.nis}) via QRIS Dinamis sebesar ${formatRp(b.amount)}. Terima kasih.`,
          });
        });
      });
    },
  };

  global.AppSekolah = AppSekolah;
})(window);
