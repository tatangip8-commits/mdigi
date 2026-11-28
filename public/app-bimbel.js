/* ==========================================================================
   mdigi.my.id — app-bimbel.js
   Modul Lengkap: MDIGI BIMBEL & KURSUS (app_type: 'bimbel')
   - Dashboard Bimbel & Grafik Arus Kas (+ Owner Visual Analytics otomatis)
   - Absensi & Potong Kuota Otomatis (Paket 4x/8x/12x pertemuan + WA Sisa Kuota)
   - Data Siswa, Katalog Paket & Perpanjangan Paket (Tunai/Transfer/QRIS 0% + Struk 58mm/A5)
   - Manajemen Tentor & Hitung Honor Mengajar Otomatis (Bayar ke BKU + Slip Honor)
   - Arus Kas / BKU & Pengaturan Lembaga Bimbel
   ========================================================================== */

(function (global) {
  'use strict';

  const AppBimbel = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Bimbel', icon: 'layout-dashboard' },
        { id: 'absensi', label: 'Absensi & Kuota', icon: 'clipboard-check' },
        { id: 'siswa', label: 'Siswa & Paket', icon: 'users' },
        { id: 'tentor', label: 'Tentor & Honor', icon: 'award' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('bimbel', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      if (!Array.isArray(tenant.data.packages)) tenant.data.packages = [];
      if (!Array.isArray(tenant.data.students)) tenant.data.students = [];
      if (!Array.isArray(tenant.data.tutors)) tenant.data.tutors = [];
      if (!Array.isArray(tenant.data.sessions)) tenant.data.sessions = [];
      if (!Array.isArray(tenant.data.payments)) tenant.data.payments = [];
      if (!Array.isArray(tenant.data.tutor_payouts)) tenant.data.tutor_payouts = [];
      if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
      return tenant.data;
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('bimbel', role, 'can_edit', tenant);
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
      if (tab === 'absensi') {
        this.renderAbsensiView(container, tenant, { readOnly, role, onMutate });
        return;
      }
      if (tab === 'siswa') {
        this.renderSiswaView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'tentor') {
        this.renderTentorView(container, tenant, { readOnly, role, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, role, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD BIMBEL ---------------- */
    renderDashboard(container, tenant, { readOnly, onMutate, onNavigate }) {
      const data = this.ensureData(tenant);
      const students = data.students;
      const tutors = data.tutors;
      const sessions = data.sessions;
      const today = todayISO();
      const curMonth = currentMonthISO();

      const totalKasIn = tenant.cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalKasOut = tenant.cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
      const saldoKas = totalKasIn - totalKasOut;

      const monthIn = tenant.cashflow
        .filter((c) => c.type === 'in' && String(c.date || '').startsWith(curMonth))
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthOut = tenant.cashflow
        .filter((c) => c.type === 'out' && String(c.date || '').startsWith(curMonth))
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const surplusBulanIni = monthIn - monthOut;

      const lowQuotaStudents = students.filter((s) => Number(s.quota_remaining || 0) <= 2);
      const todaySessions = sessions.filter((s) => s.date === today);
      const unpaidSessions = sessions.filter((s) => s.status === 'Hadir' && !s.paid_to_tutor);
      const totalUnpaidHonor = unpaidSessions.reduce((s, x) => s + Number(x.tutor_fee || 0), 0);

      const lowQuotaHtml =
        lowQuotaStudents.length === 0
          ? ''
          : lowQuotaStudents
              .slice(0, 6)
              .map((st) => {
                const rem = Number(st.quota_remaining || 0);
                return `
                  <div class="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <div class="min-w-0">
                      <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(st.name)}</div>
                      <div class="text-xs text-slate-500 truncate">${escapeHtml(st.program || 'Reguler')} · ${escapeHtml(st.package_name || 'Paket Pertemuan')}</div>
                    </div>
                    <div class="shrink-0 flex items-center gap-2.5">
                      <span class="font-mono text-xs font-bold tabular-nums ${rem === 0 ? 'text-rose-600' : 'text-amber-700'}">Sisa ${rem}x</span>
                      <button type="button" data-dash-wa-quota="${st.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors">
                        <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Bimbel — ${tenant.name}`,
        subtitle: `${students.length} siswa aktif · ${tutors.length} tentor · Periode ${curMonth}`,
        primaryAction: !readOnly ? { id: 'bim-goto-absensi', label: 'Absen & Potong Kuota', icon: 'clipboard-check', tab: 'absensi' } : null,
        secondaryAction: !readOnly ? { id: 'bim-goto-siswa', label: 'Perpanjang Paket', icon: 'plus', tab: 'siswa' } : null,
        todoTitle: 'Operasional Bimbel Hari Ini',
        todos: [
          {
            label: 'Kuota Kritis (≤2x)',
            value: lowQuotaStudents.length,
            tone: lowQuotaStudents.length > 0 ? 'rose' : 'emerald',
            tab: 'siswa',
            hint: lowQuotaStudents.length > 0 ? 'Segera tawari perpanjang' : 'Semua kuota aman',
          },
          {
            label: 'Sesi Hari Ini',
            value: todaySessions.length,
            tone: 'cyan',
            tab: 'absensi',
            hint: `${sessions.length} total sesi`,
          },
          {
            label: 'Siswa Aktif',
            value: students.length,
            tone: 'neutral',
            tab: 'siswa',
            hint: `${data.packages.length} paket kursus`,
          },
          {
            label: 'Honor Belum Dibayar',
            value: unpaidSessions.length,
            tone: unpaidSessions.length > 0 ? 'amber' : 'emerald',
            tab: 'tentor',
            hint: formatRp(totalUnpaidHonor),
          },
        ],
        shortcuts: !readOnly
          ? [
              { label: 'Catat Absensi', sub: 'Potong kuota otomatis', icon: 'clipboard-check', tab: 'absensi', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Siswa & Paket', sub: 'Perpanjang & QRIS', icon: 'users', tab: 'siswa', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Honor Tentor', sub: 'Rekap & slip gaji', icon: 'award', tab: 'tentor', accent: 'bg-amber-50 text-amber-700' },
              { label: 'Arus Kas BKU', sub: 'Laba rugi bimbel', icon: 'book-open', tab: 'aruskas', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [],
        kpis: [
          {
            label: saldoKas < 0 ? 'Saldo Kas Bimbel (Minus)' : 'Saldo Kas Bimbel',
            value: formatRp(saldoKas),
            sub: `${saldoKas < 0 ? 'DEFISIT · ' : ''}Masuk ${formatRp(totalKasIn)} · Keluar ${formatRp(totalKasOut)}`,
            tone: saldoKas < 0 ? 'rose' : 'neutral',
          },
          {
            label: surplusBulanIni < 0 ? 'Defisit / Rugi Bln Ini' : 'Surplus / Laba Bln Ini',
            value: formatSignedRp(surplusBulanIni),
            sub: `Pemasukan ${formatRp(monthIn)} · Beban ${formatRp(monthOut)}`,
            tone: surplusBulanIni >= 0 ? 'emerald' : 'rose',
          },
          {
            label: 'Kuota Pertemuan Kritis',
            value: `${lowQuotaStudents.length} Siswa`,
            sub: 'Sisa ≤ 2 pertemuan (siap perpanjang)',
            tone: lowQuotaStudents.length > 0 ? 'amber' : 'emerald',
          },
          {
            label: 'Honor Tentor Terutang',
            value: formatRp(totalUnpaidHonor),
            sub: `${unpaidSessions.length} sesi mengajar belum dibayar`,
            tone: totalUnpaidHonor > 0 ? 'rose' : 'emerald',
          },
        ],
        chart: {
          id: 'bimbel-dash-chart',
          title: 'Arus Kas Bimbel & Kursus',
          subtitle: 'Pemasukan Paket Belajar vs Honor Tentor & Operasional',
        },
        list: {
          title: 'Siswa Kuota Hampir Habis (≤2x)',
          subtitle: 'Kirim pengingat perpanjangan paket 1-klik ke WA orang tua',
          actionLabel: 'Kelola Siswa →',
          actionTab: 'siswa',
          countLabel: `${lowQuotaStudents.length} siswa`,
          emptyText: 'Semua siswa masih memiliki kuota pertemuan cukup (>2x).',
          bodyHtml: lowQuotaHtml,
        },
        onNavigate,
      });

      refreshIcons();

      // Chart.js Arus Kas
      const byDate = {};
      tenant.cashflow.forEach((c) => {
        if (!byDate[c.date]) byDate[c.date] = { in: 0, out: 0 };
        byDate[c.date][c.type] += Number(c.amount || 0);
      });
      const dates = Object.keys(byDate).sort();
      ChartRegistry.register('bimbel-dash-chart', {
        type: 'bar',
        data: {
          labels: dates.length ? dates.map(formatDateID) : ['Belum ada mutasi'],
          datasets: [
            { label: 'Pemasukan Paket', data: dates.length ? dates.map((d) => byDate[d].in) : [0], backgroundColor: '#10b981', borderRadius: 6 },
            { label: 'Pengeluaran / Honor', data: dates.length ? dates.map((d) => byDate[d].out) : [0], backgroundColor: '#f43f5e', borderRadius: 6 },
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

      container.querySelectorAll('[data-dash-wa-quota]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = students.find((x) => x.id === btn.getAttribute('data-dash-wa-quota'));
          if (st) this.openQuotaWaReminder(tenant, st);
        });
      });
    },

    /* ---------------- 2. ABSENSI & POTONG KUOTA OTOMATIS ---------------- */
    renderAbsensiView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const students = data.students;
      const tutors = data.tutors;
      const sessions = data.sessions;
      const stuMap = Object.fromEntries(students.map((s) => [s.id, s]));
      const tutMap = Object.fromEntries(tutors.map((t) => [t.id, t]));
      const filterRange = container.dataset.bimAbsFilter || 'all';
      const today = todayISO();

      const filteredSessions = sessions.filter((s) => (filterRange === 'today' ? s.date === today : true));

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Absensi & Potong Kuota Otomatis</h2>
              <p class="text-sm text-slate-500 mt-0.5">Saat siswa dicatat Hadir, kuota paket otomatis terpotong 1 sesi & honor tentor otomatis terhitung.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="bim-new-session-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 whitespace-nowrap shrink-0">
                    <i data-lucide="check-square" class="w-4 h-4"></i> Catat Sesi Belajar
                  </button>`
                : ''
            }
          </div>

          <!-- Quick Attendance Grid per Siswa -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="font-display font-bold text-sm text-slate-900">Absen Cepat Siswa Hari Ini (${formatDateID(today)})</h3>
                <p class="text-xs text-slate-500">Klik "Hadir (-1 Kuota)" untuk memotong kuota pertemuan secara instan.</p>
              </div>
              <span class="font-mono text-xs font-semibold text-slate-500 tabular-nums">${students.length} siswa aktif</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 p-4">
              ${
                students.length === 0
                  ? '<div class="col-span-full py-8 text-center text-sm text-slate-400">Belum ada data siswa terdaftar.</div>'
                  : students
                      .map((st) => {
                        const rem = Number(st.quota_remaining || 0);
                        const tot = Math.max(1, Number(st.quota_total || rem || 8));
                        const pct = Math.min(100, Math.round((rem / tot) * 100));
                        const barColor = rem === 0 ? 'bg-rose-500' : rem <= 2 ? 'bg-amber-500' : 'bg-emerald-500';
                        return `
                          <div class="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
                            <div>
                              <div class="flex items-start justify-between gap-2">
                                <div class="min-w-0">
                                  <div class="font-semibold text-sm text-slate-900 truncate">${escapeHtml(st.name)}</div>
                                  <div class="text-xs text-slate-500 truncate">${escapeHtml(st.program || 'Reguler')} · ${escapeHtml(st.package_name || 'Paket')}</div>
                                </div>
                                <span class="font-mono text-xs font-bold tabular-nums shrink-0 ${rem === 0 ? 'text-rose-600' : rem <= 2 ? 'text-amber-700' : 'text-emerald-700'}">
                                  ${rem}/${tot}x
                                </span>
                              </div>
                              <div class="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                <div class="h-full ${barColor} rounded-full" style="width:${pct}%"></div>
                              </div>
                            </div>
                            <div class="flex items-center gap-2">
                              ${
                                !readOnly
                                  ? `<button type="button" data-quick-attend="${st.id}" ${rem <= 0 ? 'disabled' : ''} class="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                                      rem <= 0
                                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                        : 'bg-slate-900 text-white hover:bg-slate-800'
                                    }">
                                      <i data-lucide="check" class="w-3.5 h-3.5"></i> ${rem <= 0 ? 'Kuota Habis' : 'Hadir (-1 Kuota)'}
                                    </button>`
                                  : ''
                              }
                              <button type="button" data-abs-wa-stu="${st.id}" class="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100" title="Kirim Info Kuota ke WA Ortu">
                                <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                              </button>
                            </div>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>
          </div>

          <!-- Riwayat Sesi Belajar -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 class="font-display font-bold text-sm text-slate-900">Riwayat Sesi Mengajar & Kehadiran</h3>
              <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                ${[
                  { id: 'all', label: 'Semua (' + sessions.length + ')' },
                  { id: 'today', label: 'Hari Ini (' + sessions.filter((s) => s.date === today).length + ')' },
                ]
                  .map(
                    (f) => `<button type="button" data-bim-abs-filter="${f.id}" class="px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                      filterRange === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }">${f.label}</button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Tanggal</th>
                    <th class="py-3 px-4">Siswa & Program</th>
                    <th class="py-3 px-4">Tentor & Materi</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-4 text-right">Honor Sesi</th>
                    <th class="py-3 px-4 text-right">Laporan WA</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    filteredSessions.length === 0
                      ? '<tr><td colspan="6" class="py-10 text-center text-slate-400">Belum ada catatan sesi belajar.</td></tr>'
                      : filteredSessions
                          .map((s) => {
                            const st = stuMap[s.student_id] || { name: 'Siswa', program: '-' };
                            const tut = tutMap[s.tutor_id] || { name: s.tutor_name || 'Tentor' };
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">${formatDateID(s.date)}</td>
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(st.program || '-')} · Sisa kuota saat itu: ${Number(s.quota_after ?? 0)}x</div>
                                </td>
                                <td class="py-3.5 px-4">
                                  <div class="font-medium text-slate-800">${escapeHtml(tut.name)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(s.topic || 'Materi reguler')}</div>
                                </td>
                                <td class="py-3.5 px-4 whitespace-nowrap">
                                  <span class="text-xs font-semibold ${
                                    s.status === 'Hadir' ? 'text-emerald-700' : s.status === 'Izin' ? 'text-amber-700' : 'text-rose-600'
                                  }">${escapeHtml(s.status)}</span>
                                </td>
                                <td class="py-3.5 px-4 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                                  <div class="text-slate-900">${formatRp(s.tutor_fee || 0)}</div>
                                  <div class="text-[11px] font-normal ${s.paid_to_tutor ? 'text-emerald-700' : 'text-amber-700'}">${
                              s.status !== 'Hadir' ? '-' : s.paid_to_tutor ? 'Honor Lunas' : 'Belum Dibayar'
                            }</div>
                                </td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  <button type="button" data-wa-session="${s.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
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

      container.querySelectorAll('[data-bim-abs-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.bimAbsFilter = btn.getAttribute('data-bim-abs-filter');
          this.renderAbsensiView(container, API.getTenant(tenant.id), { readOnly, onMutate });
        });
      });

      const openSessionModal = (preselectedStudentId) => {
        if (students.length === 0) {
          UI.toast('Tambahkan data siswa terlebih dahulu di menu Siswa & Paket.', 'warning');
          return;
        }
        UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Catat Absensi & Materi Belajar</h3>
              <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="bim-session-form" class="p-6 space-y-3.5">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Siswa</label>
                <select name="student_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                  ${students
                    .map(
                      (s) =>
                        `<option value="${s.id}" ${s.id === preselectedStudentId ? 'selected' : ''}>${escapeHtml(s.name)} (Sisa Kuota: ${Number(s.quota_remaining || 0)}x)</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Tentor Pengajar</label>
                  <select name="tutor_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    ${tutors
                      .map((t) => `<option value="${t.id}">${escapeHtml(t.name)} (${formatRp(t.rate_per_session)}/sesi)</option>`)
                      .join('')}
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Tanggal Sesi</label>
                  <input type="date" name="date" value="${today}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Status Kehadiran</label>
                <select name="status" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                  <option value="Hadir">Hadir (Potong 1 Kuota + Hitung Honor Tentor)</option>
                  <option value="Izin">Izin / Reschedule (Tidak Potong Kuota)</option>
                  <option value="Alpha">Alpha / Tidak Hadir</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Materi / Perkembangan Siswa</label>
                <input type="text" name="topic" required placeholder="Misal: Aljabar & Latihan Soal UTBK (Nilai 85)" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Simpan Absensi</button>
              </div>
            </form>
          </div>
        `);

        const form = document.getElementById('bim-session-form');
        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const studentId = String(fd.get('student_id'));
            const tutorId = String(fd.get('tutor_id'));
            const date = String(fd.get('date') || today);
            const status = String(fd.get('status') || 'Hadir');
            const topic = String(fd.get('topic') || '').trim();

            let createdSession = null;
            let updatedStu = null;
            let errorMsg = '';

            API.updateTenant(tenant.id, (t) => {
              const d = this.ensureData(t);
              const stu = d.students.find((s) => s.id === studentId);
              const tut = d.tutors.find((x) => x.id === tutorId);
              if (!stu) {
                errorMsg = 'Siswa tidak ditemukan.';
                return;
              }
              if (status === 'Hadir' && Number(stu.quota_remaining || 0) <= 0) {
                errorMsg = `Kuota ${stu.name} sudah habis (0x). Perpanjang paket terlebih dahulu.`;
                return;
              }
              if (status === 'Hadir') {
                stu.quota_remaining = Math.max(0, Number(stu.quota_remaining || 0) - 1);
              }
              const fee = status === 'Hadir' && tut ? Math.max(0, Number(tut.rate_per_session || 0)) : 0;
              createdSession = {
                id: 'ses-' + Date.now(),
                date,
                student_id: stu.id,
                tutor_id: tut ? tut.id : '',
                tutor_name: tut ? tut.name : 'Tentor',
                status,
                topic: topic || 'Pertemuan reguler',
                quota_after: Number(stu.quota_remaining || 0),
                tutor_fee: fee,
                paid_to_tutor: false,
              };
              d.sessions.unshift(createdSession);
              updatedStu = Object.assign({}, stu);
            });

            if (errorMsg) {
              UI.toast(errorMsg, 'warning');
              return;
            }
            UI.closeModal();
            UI.toast(
              status === 'Hadir'
                ? `Absensi tersimpan! Sisa kuota ${updatedStu.name}: ${updatedStu.quota_remaining}x.`
                : `Catatan ${status} untuk ${updatedStu.name} tersimpan.`,
              'success'
            );
            if (onMutate) onMutate();
            this.renderAbsensiView(container, API.getTenant(tenant.id), { readOnly, onMutate });
          });
        }
      };

      const newBtn = document.getElementById('bim-new-session-btn');
      if (newBtn && !readOnly) {
        newBtn.addEventListener('click', () => openSessionModal(''));
      }

      container.querySelectorAll('[data-quick-attend]').forEach((btn) => {
        btn.addEventListener('click', () => openSessionModal(btn.getAttribute('data-quick-attend')));
      });

      container.querySelectorAll('[data-abs-wa-stu]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = students.find((x) => x.id === btn.getAttribute('data-abs-wa-stu'));
          if (st) this.openQuotaWaReminder(tenant, st);
        });
      });

      container.querySelectorAll('[data-wa-session]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ses = sessions.find((x) => x.id === btn.getAttribute('data-wa-session'));
          if (!ses) return;
          const st = stuMap[ses.student_id];
          if (!st) return;
          const lowNote =
            Number(st.quota_remaining || 0) <= 2
              ? `\n\n⚠️ *Info Penting:* Sisa kuota belajar ananda saat ini tinggal *${st.quota_remaining}x pertemuan*. Silakan hubungi kami untuk perpanjangan paket agar jadwal belajar tetap lancar.`
              : '';
          UI.openWaModal({
            phone: st.parent_wa,
            recipientName: st.parent_name || 'Orang Tua ' + st.name,
            title: 'Kirim Laporan Sesi Belajar ke WA Orang Tua',
            message:
              `Halo Bpk/Ibu *${st.parent_name || 'Wali Murid'}*,\n\n` +
              `Berikut laporan kehadiran belajar ananda *${st.name}* di *${tenant.name}*:\n` +
              `• Tanggal: ${formatDateID(ses.date)}\n` +
              `• Status: *${ses.status}*\n` +
              `• Tentor: ${ses.tutor_name || 'Tentor'}\n` +
              `• Materi: ${ses.topic}\n` +
              `• Sisa Kuota Paket: *${Number(st.quota_remaining || 0)}x pertemuan*` +
              lowNote +
              `\n\nTerima kasih atas kepercayaannya.`,
          });
        });
      });
    },

    /* ---------------- 3. SISWA & PAKET KURSUS ---------------- */
    renderSiswaView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const students = data.students;
      const packages = data.packages;
      const payments = data.payments;
      const searchVal = (container.dataset.bimStuSearch || '').toLowerCase();

      const filtered = students.filter(
        (s) =>
          !searchVal ||
          String(s.name || '').toLowerCase().includes(searchVal) ||
          String(s.program || '').toLowerCase().includes(searchVal) ||
          String(s.parent_name || '').toLowerCase().includes(searchVal)
      );

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Siswa & Paket Pertemuan</h2>
              <p class="text-sm text-slate-500 mt-0.5">Kelola data siswa, pantau sisa kuota paket, perpanjang kuota (Tunai/Transfer/QRIS 0%), & cetak struk.</p>
            </div>
            ${
              !readOnly
                ? `<div class="flex flex-wrap items-center gap-2">
                    <button type="button" id="bim-add-pkg-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50">
                      <i data-lucide="package-plus" class="w-4 h-4"></i> Tambah Paket
                    </button>
                    <button type="button" id="bim-add-stu-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
                      <i data-lucide="user-plus" class="w-4 h-4"></i> Daftar Siswa Baru
                    </button>
                  </div>`
                : ''
            }
          </div>

          <!-- Katalog Paket Kursus -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            ${packages
              .map(
                (p) => `
              <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
                <div>
                  <div class="text-xs font-semibold text-cyan-700">${escapeHtml(p.program || 'Program')} · ${Number(p.sessions || 8)}x Sesi</div>
                  <div class="font-display font-bold text-sm text-slate-900 mt-0.5">${escapeHtml(p.name)}</div>
                </div>
                <div class="mt-3 pt-2.5 border-t border-slate-100 flex items-baseline justify-between">
                  <span class="font-mono text-base font-extrabold text-slate-900 tabular-nums">${formatRp(p.price)}</span>
                  <span class="text-[11px] text-slate-500 font-mono">${formatRp(Math.round(Number(p.price || 0) / Math.max(1, Number(p.sessions || 1))))}/sesi</span>
                </div>
              </div>
            `
              )
              .join('')}
          </div>

          <!-- Pencarian -->
          <div class="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div class="text-xs font-semibold text-slate-600">Daftar Siswa Aktif (${filtered.length})</div>
            <div class="relative w-full sm:w-64">
              <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input type="text" id="bim-stu-search" value="${escapeHtml(container.dataset.bimStuSearch || '')}" placeholder="Cari nama siswa, program, wali..." class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
          </div>

          <!-- Tabel Siswa -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Siswa & Program</th>
                    <th class="py-3 px-4">Paket Aktif</th>
                    <th class="py-3 px-4">Orang Tua / WA</th>
                    <th class="py-3 px-4 text-right">Sisa Kuota</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    filtered.length === 0
                      ? '<tr><td colspan="5" class="py-10 text-center text-slate-400">Tidak ada data siswa yang cocok.</td></tr>'
                      : filtered
                          .map((st) => {
                            const rem = Number(st.quota_remaining || 0);
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(st.name)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(st.program || 'Reguler')} · ${escapeHtml(st.level || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4 text-xs text-slate-700">${escapeHtml(st.package_name || 'Paket Pertemuan')}</td>
                                <td class="py-3.5 px-4">
                                  <div class="text-xs font-medium text-slate-800">${escapeHtml(st.parent_name || '-')}</div>
                                  <div class="text-xs text-slate-500 font-mono">${escapeHtml(st.parent_wa || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  <span class="font-mono text-sm font-bold tabular-nums ${rem === 0 ? 'text-rose-600' : rem <= 2 ? 'text-amber-700' : 'text-emerald-700'}">${rem}x</span>
                                  <span class="text-xs text-slate-400 font-mono">/ ${Number(st.quota_total || 8)}x</span>
                                </td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  <div class="inline-flex items-center gap-1.5">
                                    <button type="button" data-stu-wa="${st.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                      <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                                    </button>
                                    ${
                                      !readOnly
                                        ? `<button type="button" data-renew-stu="${st.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                                            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Beli / Perpanjang
                                          </button>`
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

          <!-- Riwayat Pembayaran Paket -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-sm text-slate-900">Riwayat Pembayaran Paket Belajar</h3>
              <span class="font-mono text-xs text-slate-500">${payments.length} transaksi</span>
            </div>
            <div class="divide-y divide-slate-100 text-sm">
              ${
                payments.length === 0
                  ? '<div class="p-6 text-center text-xs text-slate-400">Belum ada riwayat pembelian paket.</div>'
                  : payments
                      .slice(0, 10)
                      .map(
                        (pay) => `
                      <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70">
                        <div>
                          <div class="font-semibold text-slate-900">${escapeHtml(pay.student_name)} — ${escapeHtml(pay.package_name)} (+${Number(pay.sessions || 0)}x)</div>
                          <div class="text-xs text-slate-500 font-mono">${escapeHtml(pay.receipt_no || '-')} · ${formatDateID(pay.date)} · ${escapeHtml(pay.method || 'Tunai')}</div>
                        </div>
                        <div class="flex items-center gap-3">
                          <span class="font-mono font-bold text-slate-900 tabular-nums">${formatRp(pay.amount)}</span>
                          <button type="button" data-print-bim-pay="${pay.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
                            <i data-lucide="printer" class="w-3.5 h-3.5"></i> Struk
                          </button>
                        </div>
                      </div>
                    `
                      )
                      .join('')
              }
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      const searchEl = document.getElementById('bim-stu-search');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          container.dataset.bimStuSearch = searchEl.value;
          this.renderSiswaView(container, API.getTenant(tenant.id), { readOnly, onMutate });
          const refocused = document.getElementById('bim-stu-search');
          if (refocused) {
            refocused.focus();
            refocused.setSelectionRange(refocused.value.length, refocused.value.length);
          }
        });
      }

      container.querySelectorAll('[data-stu-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = students.find((x) => x.id === btn.getAttribute('data-stu-wa'));
          if (st) this.openQuotaWaReminder(tenant, st);
        });
      });

      container.querySelectorAll('[data-print-bim-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pay = payments.find((x) => x.id === btn.getAttribute('data-print-bim-pay'));
          if (pay) this.openPaymentReceipt(tenant, pay);
        });
      });

      // Beli / Perpanjang Paket
      container.querySelectorAll('[data-renew-stu]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = students.find((x) => x.id === btn.getAttribute('data-renew-stu'));
          if (!st || readOnly) return;
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">Perpanjang Paket — ${escapeHtml(st.name)}</h3>
                  <p class="text-xs text-slate-500">Sisa kuota saat ini: ${Number(st.quota_remaining || 0)}x pertemuan</p>
                </div>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bim-renew-form" class="p-6 space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Paket Pertemuan</label>
                  <select name="package_id" id="bim-renew-pkg" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    ${packages
                      .map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (+${Number(p.sessions)}x · ${formatRp(p.price)})</option>`)
                      .join('')}
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Metode Pembayaran</label>
                  <select name="method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="Tunai">Tunai</option>
                    <option value="Transfer">Transfer Rekening</option>
                    <option value="QRIS">QRIS Dinamis 0% Potongan</option>
                  </select>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Proses & Tambah Kuota</button>
                </div>
              </form>
            </div>
          `);

          const form = document.getElementById('bim-renew-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const pkg = packages.find((p) => p.id === fd.get('package_id')) || packages[0];
              const method = String(fd.get('method') || 'Tunai');
              if (!pkg) return;

              const commitPayment = (payMethod) => {
                let rec = null;
                API.updateTenant(tenant.id, (t) => {
                  const d = this.ensureData(t);
                  const target = d.students.find((x) => x.id === st.id);
                  if (!target) return;
                  const addSesi = Math.max(1, Number(pkg.sessions || 8));
                  const amt = Math.max(0, Number(pkg.price || 0));
                  target.quota_remaining = Number(target.quota_remaining || 0) + addSesi;
                  target.quota_total = addSesi;
                  target.package_name = pkg.name;
                  const recNo = 'BIM-' + todayISO().replace(/-/g, '').slice(2) + '-' + String(d.payments.length + 1).padStart(3, '0');
                  rec = {
                    id: 'pay-' + Date.now(),
                    date: todayISO(),
                    receipt_no: recNo,
                    student_id: target.id,
                    student_name: target.name,
                    parent_wa: target.parent_wa,
                    package_name: pkg.name,
                    sessions: addSesi,
                    quota_after: target.quota_remaining,
                    amount: amt,
                    method: payMethod,
                  };
                  d.payments.unshift(rec);
                  t.cashflow.push({
                    id: 'cf-' + Date.now(),
                    date: todayISO(),
                    type: 'in',
                    category: 'Paket Bimbel',
                    description: `${pkg.name} - ${target.name} (${payMethod})`,
                    amount: amt,
                    ref: recNo,
                  });
                });
                if (rec) {
                  UI.toast(`Paket ${pkg.name} berhasil ditambahkan (+${pkg.sessions}x kuota) & masuk BKU.`, 'success');
                  if (onMutate) onMutate();
                  this.renderSiswaView(container, API.getTenant(tenant.id), { readOnly, onMutate });
                  this.openPaymentReceipt(API.getTenant(tenant.id), rec);
                }
              };

              UI.closeModal();
              if (method === 'QRIS') {
                UI.openQrisModal({
                  title: 'QRIS Dinamis — ' + pkg.name,
                  subtitle: `${st.name} (+${pkg.sessions}x pertemuan)`,
                  merchantName: tenant.name,
                  staticQris: tenant.settings.qris_static,
                  amount: Number(pkg.price || 0),
                  waPhone: st.parent_wa,
                  waName: st.parent_name || 'Orang Tua ' + st.name,
                  waMessage: `Halo Bpk/Ibu ${st.parent_name || ''}, berikut tagihan perpanjangan ${pkg.name} (${pkg.sessions}x pertemuan) untuk ${st.name} di ${tenant.name} sebesar ${formatRp(pkg.price)}.`,
                  onConfirmPaid: () => commitPayment('QRIS'),
                });
              } else {
                commitPayment(method);
              }
            });
          }
        });
      });

      // Tambah Paket Kursus
      const addPkgBtn = document.getElementById('bim-add-pkg-btn');
      if (addPkgBtn && !readOnly) {
        addPkgBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Paket Bimbel / Kursus</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bim-pkg-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Paket</label>
                  <input type="text" name="name" required placeholder="Misal: Paket 12x Intensif UTBK" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Program / Mapel</label>
                  <input type="text" name="program" required placeholder="Misal: Matematika & IPA / Bahasa Inggris" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jumlah Pertemuan</label>
                    <input type="number" name="sessions" value="8" min="1" max="100" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Harga Paket (Rp)</label>
                    <input type="number" name="price" value="450000" min="10000" step="5000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Paket</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('bim-pkg-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.packages.push({
                  id: 'pkg-' + Date.now(),
                  name: String(fd.get('name')).trim(),
                  program: String(fd.get('program')).trim(),
                  sessions: Math.max(1, Number(fd.get('sessions')) || 8),
                  price: Math.max(0, Number(fd.get('price')) || 0),
                });
              });
              UI.closeModal();
              UI.toast('Paket bimbel baru berhasil ditambahkan.', 'success');
              if (onMutate) onMutate();
              this.renderSiswaView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }

      // Daftar Siswa Baru
      const addStuBtn = document.getElementById('bim-add-stu-btn');
      if (addStuBtn && !readOnly) {
        addStuBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Daftar Siswa Bimbel Baru</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bim-new-stu-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap Siswa</label>
                  <input type="text" name="name" required placeholder="Misal: Rafi Pratama" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jenjang / Kelas</label>
                    <input type="text" name="level" required placeholder="SMP Kelas 9" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Paket Awal</label>
                    <select name="package_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      ${packages.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${formatRp(p.price)})</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Orang Tua</label>
                    <input type="text" name="parent_name" required placeholder="Ibu Rina" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. WA Orang Tua</label>
                    <input type="text" name="parent_wa" required placeholder="0812xxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <label class="flex items-center gap-2 text-xs text-slate-700 pt-1">
                  <input type="checkbox" name="paid_now" checked class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                  Langsung catat lunas paket awal ke Arus Kas (BKU)
                </label>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Siswa</button>
                </div>
              </form>
            </div>
          `);

          const form = document.getElementById('bim-new-stu-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const pkg = packages.find((p) => p.id === fd.get('package_id')) || packages[0] || { name: 'Paket 8x', program: 'Reguler', sessions: 8, price: 350000 };
              const paidNow = fd.get('paid_now') === 'on';
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                const newStu = {
                  id: 'bstu-' + Date.now(),
                  name: String(fd.get('name')).trim(),
                  level: String(fd.get('level')).trim(),
                  program: pkg.program || 'Reguler',
                  package_name: pkg.name,
                  quota_total: Number(pkg.sessions || 8),
                  quota_remaining: Number(pkg.sessions || 8),
                  parent_name: String(fd.get('parent_name')).trim(),
                  parent_wa: String(fd.get('parent_wa')).trim(),
                };
                d.students.unshift(newStu);
                if (paidNow && Number(pkg.price || 0) > 0) {
                  const recNo = 'BIM-' + todayISO().replace(/-/g, '').slice(2) + '-' + String(d.payments.length + 1).padStart(3, '0');
                  d.payments.unshift({
                    id: 'pay-' + Date.now(),
                    date: todayISO(),
                    receipt_no: recNo,
                    student_id: newStu.id,
                    student_name: newStu.name,
                    parent_wa: newStu.parent_wa,
                    package_name: pkg.name,
                    sessions: Number(pkg.sessions || 8),
                    quota_after: newStu.quota_remaining,
                    amount: Number(pkg.price),
                    method: 'Tunai',
                  });
                  t.cashflow.push({
                    id: 'cf-' + Date.now(),
                    date: todayISO(),
                    type: 'in',
                    category: 'Paket Bimbel',
                    description: `Pendaftaran ${pkg.name} - ${newStu.name}`,
                    amount: Number(pkg.price),
                    ref: recNo,
                  });
                }
              });
              UI.closeModal();
              UI.toast('Siswa baru berhasil didaftarkan.', 'success');
              if (onMutate) onMutate();
              this.renderSiswaView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }
    },

    /* ---------------- 4. TENTOR & HONOR OTOMATIS ---------------- */
    renderTentorView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const tutors = data.tutors;
      const sessions = data.sessions;
      const payouts = data.tutor_payouts;

      const totalUnpaidAll = sessions
        .filter((s) => s.status === 'Hadir' && !s.paid_to_tutor)
        .reduce((sum, s) => sum + Number(s.tutor_fee || 0), 0);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Tentor & Hitung Honor Otomatis</h2>
              <p class="text-sm text-slate-500 mt-0.5">Honor tentor dihitung otomatis dari sesi mengajar yang tercatat. Klik "Bayar Honor" untuk mencatat pengeluaran BKU & cetak slip.</p>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <div class="bg-white border border-slate-200 rounded-xl px-4 py-2 text-right">
                <div class="text-[11px] text-slate-500">Total Honor Belum Dibayar</div>
                <div class="font-mono text-base font-bold tabular-nums ${totalUnpaidAll > 0 ? 'text-rose-600' : 'text-emerald-700'}">${formatRp(totalUnpaidAll)}</div>
              </div>
              ${
                !readOnly
                  ? `<button type="button" id="bim-add-tutor-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
                      <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Tentor
                    </button>`
                  : ''
              }
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Nama Tentor & Mapel</th>
                    <th class="py-3 px-4 text-right">Tarif / Sesi</th>
                    <th class="py-3 px-4 text-right">Sesi Belum Dibayar</th>
                    <th class="py-3 px-4 text-right">Total Honor Terutang</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    tutors.length === 0
                      ? '<tr><td colspan="5" class="py-10 text-center text-slate-400">Belum ada data tentor.</td></tr>'
                      : tutors
                          .map((tut) => {
                            const tutUnpaid = sessions.filter((s) => s.tutor_id === tut.id && s.status === 'Hadir' && !s.paid_to_tutor);
                            const due = tutUnpaid.reduce((sum, s) => sum + Number(s.tutor_fee || 0), 0);
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(tut.name)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(tut.subject || 'Umum')} · WA: ${escapeHtml(tut.wa || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">${formatRp(tut.rate_per_session || 0)}</td>
                                <td class="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800">${tutUnpaid.length} sesi</td>
                                <td class="py-3.5 px-4 text-right font-mono tabular-nums font-bold ${due > 0 ? 'text-rose-600' : 'text-emerald-700'}">${formatRp(due)}</td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  ${
                                    due > 0 && !readOnly
                                      ? `<button type="button" data-pay-tutor="${tut.id}" class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                                          <i data-lucide="wallet" class="w-3.5 h-3.5"></i> Bayar Honor
                                        </button>`
                                      : `<span class="text-xs text-slate-400 font-medium">${due === 0 ? 'Sudah Lunas' : 'Read-Only'}</span>`
                                  }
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

          <!-- Riwayat Slip Honor -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-sm text-slate-900">Riwayat Pembayaran Honor Tentor</h3>
              <span class="font-mono text-xs text-slate-500">${payouts.length} slip</span>
            </div>
            <div class="divide-y divide-slate-100 text-sm">
              ${
                payouts.length === 0
                  ? '<div class="p-6 text-center text-xs text-slate-400">Belum ada pembayaran honor yang dicatat.</div>'
                  : payouts
                      .slice(0, 8)
                      .map(
                        (p) => `
                      <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div class="font-semibold text-slate-900">${escapeHtml(p.tutor_name)} (${Number(p.session_count || 0)} sesi)</div>
                          <div class="text-xs text-slate-500 font-mono">${escapeHtml(p.slip_no || '-')} · ${formatDateID(p.date)}</div>
                        </div>
                        <div class="flex items-center gap-3">
                          <span class="font-mono font-bold text-slate-900 tabular-nums">${formatRp(p.amount)}</span>
                          <button type="button" data-print-slip="${p.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
                            <i data-lucide="printer" class="w-3.5 h-3.5"></i> Slip Honor
                          </button>
                        </div>
                      </div>
                    `
                      )
                      .join('')
              }
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      // Tambah Tentor
      const addBtn = document.getElementById('bim-add-tutor-btn');
      if (addBtn && !readOnly) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Tentor / Pengajar</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bim-tutor-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Tentor</label>
                  <input type="text" name="name" required placeholder="Misal: Kak Nadia, S.Pd." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Mata Pelajaran</label>
                    <input type="text" name="subject" required placeholder="Matematika / English" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Tarif per Sesi (Rp)</label>
                    <input type="number" name="rate" value="50000" min="0" step="5000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nomor WA Tentor</label>
                  <input type="text" name="wa" placeholder="0812xxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Tentor</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('bim-tutor-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.tutors.push({
                  id: 'tut-' + Date.now(),
                  name: String(fd.get('name')).trim(),
                  subject: String(fd.get('subject')).trim(),
                  rate_per_session: Math.max(0, Number(fd.get('rate')) || 0),
                  wa: String(fd.get('wa') || '').trim(),
                });
              });
              UI.closeModal();
              UI.toast('Tentor baru berhasil ditambahkan.', 'success');
              if (onMutate) onMutate();
              this.renderTentorView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }

      // Bayar Honor Tentor
      container.querySelectorAll('[data-pay-tutor]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tutId = btn.getAttribute('data-pay-tutor');
          let slip = null;
          API.updateTenant(tenant.id, (t) => {
            const d = this.ensureData(t);
            const tut = d.tutors.find((x) => x.id === tutId);
            if (!tut) return;
            const unpaid = d.sessions.filter((s) => s.tutor_id === tutId && s.status === 'Hadir' && !s.paid_to_tutor);
            if (unpaid.length === 0) return;
            const total = unpaid.reduce((sum, s) => sum + Number(s.tutor_fee || 0), 0);
            unpaid.forEach((s) => {
              s.paid_to_tutor = true;
            });
            const slipNo = 'HNR-' + todayISO().replace(/-/g, '').slice(2) + '-' + String(d.tutor_payouts.length + 1).padStart(3, '0');
            slip = {
              id: 'payout-' + Date.now(),
              slip_no: slipNo,
              date: todayISO(),
              tutor_id: tut.id,
              tutor_name: tut.name,
              tutor_wa: tut.wa,
              subject: tut.subject,
              session_count: unpaid.length,
              amount: total,
            };
            d.tutor_payouts.unshift(slip);
            t.cashflow.push({
              id: 'cf-' + Date.now(),
              date: todayISO(),
              type: 'out',
              category: 'Honor Tentor',
              description: `Honor ${tut.name} (${unpaid.length} sesi mengajar)`,
              amount: total,
              ref: slipNo,
            });
          });
          if (slip) {
            UI.toast(`Honor ${slip.tutor_name} (${formatRp(slip.amount)}) dibayar & tercatat di BKU.`, 'success');
            if (onMutate) onMutate();
            this.renderTentorView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            this.openTutorSlip(API.getTenant(tenant.id), slip);
          }
        });
      });

      container.querySelectorAll('[data-print-slip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const slip = payouts.find((p) => p.id === btn.getAttribute('data-print-slip'));
          if (slip) this.openTutorSlip(tenant, slip);
        });
      });
    },

    /* ---------------- HELPERS: WA & PRINT ---------------- */
    openQuotaWaReminder(tenant, st) {
      const rem = Number(st.quota_remaining || 0);
      UI.openWaModal({
        phone: st.parent_wa,
        recipientName: st.parent_name || 'Orang Tua ' + st.name,
        title: 'Kirim Info Sisa Kuota ke WA Orang Tua',
        message:
          `Halo Bpk/Ibu *${st.parent_name || 'Wali Murid'}*,\n\n` +
          `Kami dari *${tenant.name}* menginformasikan status paket belajar ananda *${st.name}* (${st.program || 'Bimbel'}):\n` +
          `• Paket Aktif: ${st.package_name || 'Paket Pertemuan'}\n` +
          `• Sisa Kuota Pertemuan: *${rem}x sesi*\n\n` +
          (rem <= 2
            ? `Kuota pertemuan ananda hampir habis. Silakan konfirmasi perpanjangan paket agar jadwal belajar tidak terhenti. Pembayaran tersedia via Tunai, Transfer, maupun QRIS Dinamis.`
            : `Terima kasih atas kepercayaan Bpk/Ibu mendampingi belajar ananda bersama kami.`),
      });
    },

    openPaymentReceipt(tenant, pay) {
      const html58 = `
        <div class="font-mono text-[11px] text-slate-900 space-y-2">
          <div class="text-center border-b border-dashed border-slate-400 pb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px] text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
          </div>
          <div class="space-y-0.5 text-[10px]">
            <div>No: ${escapeHtml(pay.receipt_no || '-')}</div>
            <div>Tgl: ${formatDateID(pay.date)}</div>
            <div>Siswa: ${escapeHtml(pay.student_name)}</div>
            <div>Metode: ${escapeHtml(pay.method || 'Tunai')}</div>
          </div>
          <div class="border-t border-b border-dashed border-slate-400 py-2 space-y-1">
            <div class="font-bold">${escapeHtml(pay.package_name)}</div>
            <div class="flex justify-between"><span>Tambah Kuota</span><span>+${Number(pay.sessions || 0)}x sesi</span></div>
            <div class="flex justify-between"><span>Total Kuota Kini</span><span>${Number(pay.quota_after || 0)}x sesi</span></div>
            <div class="flex justify-between font-bold text-xs pt-1"><span>TOTAL BAYAR</span><span>${formatRp(pay.amount)}</span></div>
          </div>
          <div class="text-center text-[10px] text-slate-500 pt-1">Terima kasih! Semangat belajar.</div>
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
              <div class="font-display font-bold text-sm">KUITANSI PAKET BIMBEL</div>
              <div class="font-mono text-xs text-slate-500">${escapeHtml(pay.receipt_no || '-')} · ${formatDateID(pay.date)}</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div><span class="text-slate-500">Nama Siswa:</span> <strong>${escapeHtml(pay.student_name)}</strong></div>
            <div><span class="text-slate-500">Metode Bayar:</span> <strong>${escapeHtml(pay.method || 'Tunai')}</strong></div>
            <div><span class="text-slate-500">Paket Dipilih:</span> <strong>${escapeHtml(pay.package_name)}</strong></div>
            <div><span class="text-slate-500">Kuota Baru:</span> <strong>+${Number(pay.sessions || 0)}x (Sisa ${Number(pay.quota_after || 0)}x)</strong></div>
          </div>
          <div class="flex items-center justify-between border-t border-slate-200 pt-3">
            <span class="text-xs font-semibold text-slate-600">TOTAL PEMBAYARAN LUNAS</span>
            <span class="font-mono text-xl font-extrabold text-emerald-700">${formatRp(pay.amount)}</span>
          </div>
        </div>
      `;
      UI.openPrintModal({
        title: 'Kuitansi Paket Bimbel — ' + (pay.receipt_no || ''),
        paper: '58mm',
        htmlByPaper: { '58mm': html58, a5: htmlA5 },
        waPhone: pay.parent_wa,
        waName: 'Orang Tua ' + pay.student_name,
        waSummary: `Halo, pembayaran *${pay.package_name}* untuk *${pay.student_name}* di *${tenant.name}* telah *LUNAS* (${formatRp(pay.amount)}, No. ${pay.receipt_no}). Sisa kuota belajar kini *${pay.quota_after}x pertemuan*. Terima kasih!`,
      });
    },

    openTutorSlip(tenant, slip) {
      const html58 = `
        <div class="font-mono text-[11px] text-slate-900 space-y-2">
          <div class="text-center border-b border-dashed border-slate-400 pb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px]">SLIP HONOR TENTOR</div>
          </div>
          <div class="space-y-0.5 text-[10px]">
            <div>No: ${escapeHtml(slip.slip_no)}</div>
            <div>Tgl: ${formatDateID(slip.date)}</div>
            <div>Tentor: ${escapeHtml(slip.tutor_name)}</div>
            <div>Mapel: ${escapeHtml(slip.subject || '-')}</div>
          </div>
          <div class="border-t border-b border-dashed border-slate-400 py-2">
            <div class="flex justify-between"><span>Jumlah Sesi</span><span>${Number(slip.session_count || 0)} sesi</span></div>
            <div class="flex justify-between font-bold text-xs pt-1"><span>TOTAL HONOR</span><span>${formatRp(slip.amount)}</span></div>
          </div>
          <div class="text-center text-[10px] text-slate-500">Terima kasih atas dedikasinya!</div>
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
              <div class="font-display font-bold text-sm">SLIP HONOR PENGAJAR</div>
              <div class="font-mono text-xs text-slate-500">${escapeHtml(slip.slip_no)} · ${formatDateID(slip.date)}</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div><span class="text-slate-500">Nama Tentor:</span> <strong>${escapeHtml(slip.tutor_name)}</strong></div>
            <div><span class="text-slate-500">Mata Pelajaran:</span> <strong>${escapeHtml(slip.subject || '-')}</strong></div>
            <div><span class="text-slate-500">Total Sesi Mengajar:</span> <strong>${Number(slip.session_count || 0)} sesi</strong></div>
            <div><span class="text-slate-500">Status:</span> <strong class="text-emerald-700">DIBAYAR</strong></div>
          </div>
          <div class="flex items-center justify-between border-t border-slate-200 pt-3">
            <span class="text-xs font-semibold text-slate-600">TOTAL HONOR DITERIMA</span>
            <span class="font-mono text-xl font-extrabold text-slate-900">${formatRp(slip.amount)}</span>
          </div>
        </div>
      `;
      UI.openPrintModal({
        title: 'Slip Honor Tentor — ' + slip.tutor_name,
        paper: 'a5',
        htmlByPaper: { '58mm': html58, a5: htmlA5 },
        waPhone: slip.tutor_wa,
        waName: slip.tutor_name,
        waSummary: `Halo *${slip.tutor_name}*, honor mengajar di *${tenant.name}* untuk *${slip.session_count} sesi* sebesar *${formatRp(slip.amount)}* (No. ${slip.slip_no}) telah dibayarkan. Terima kasih atas dedikasinya!`,
      });
    },
  };

  global.AppBimbel = AppBimbel;
})(window);
