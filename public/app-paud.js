/* ==========================================================================
   mdigi.my.id — app-paud.js
   Modul Lengkap: MDIGI PAUD & DAYCARE (app_type: 'paud')
   - Dashboard PAUD & Daycare (+ Owner Visual Analytics otomatis)
   - Buku Penghubung Digital Harian (Mood, Makan, Tidur Siang, Suhu °C, Aktivitas + 1-Klik WA Ortu)
   - Absensi Antar-Jemput Aman & Hitung Denda Telat Otomatis (Nama Pengantar/Penjemput)
   - Tagihan SPP, Catering & Denda Telat (Tunai/Transfer/QRIS Dinamis 0%, BKU, Kuitansi 58mm/A5)
   - Data Anak Didik, Info Alergi & Daftar Penjemput Resmi
   ========================================================================== */

(function (global) {
  'use strict';

  const AppPaud = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard PAUD', icon: 'layout-dashboard' },
        { id: 'penghubung', label: 'Buku Penghubung', icon: 'heart-handshake' },
        { id: 'antarjemput', label: 'Antar-Jemput & Denda', icon: 'clock' },
        { id: 'tagihan', label: 'SPP & Catering', icon: 'receipt' },
        { id: 'anak', label: 'Data Anak Didik', icon: 'smile' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('paud', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      if (!Array.isArray(tenant.data.children)) tenant.data.children = [];
      if (!Array.isArray(tenant.data.daily_logs)) tenant.data.daily_logs = [];
      if (!Array.isArray(tenant.data.pickups)) tenant.data.pickups = [];
      if (!Array.isArray(tenant.data.bills)) tenant.data.bills = [];
      if (!tenant.data.pickup_cutoff) tenant.data.pickup_cutoff = '17:00';
      if (tenant.data.late_fee_per_hour === undefined) tenant.data.late_fee_per_hour = 25000;
      if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
      return tenant.data;
    },

    calcLateFee(checkOutTime, cutoffTime, feePerHour) {
      if (!checkOutTime || !cutoffTime) return { lateMinutes: 0, fee: 0 };
      const toMin = (hhmm) => {
        const parts = String(hhmm).split(':');
        if (parts.length < 2) return 0;
        return (Number(parts[0]) || 0) * 60 + (Number(parts[1]) || 0);
      };
      const diff = toMin(checkOutTime) - toMin(cutoffTime);
      if (diff <= 0) return { lateMinutes: 0, fee: 0 };
      const billedHours = Math.ceil(diff / 60);
      return { lateMinutes: diff, fee: billedHours * Math.max(0, Number(feePerHour) || 0) };
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('paud', role, 'can_edit', tenant);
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
      if (tab === 'penghubung') {
        this.renderPenghubungView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'antarjemput') {
        this.renderAntarJemputView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'tagihan') {
        this.renderTagihanView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'anak') {
        this.renderAnakView(container, tenant, { readOnly, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD PAUD & DAYCARE ---------------- */
    renderDashboard(container, tenant, { readOnly, onNavigate }) {
      const data = this.ensureData(tenant);
      const children = data.children;
      const bills = data.bills;
      const today = todayISO();
      const curMonth = currentMonthISO();

      const totalKasIn = tenant.cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalKasOut = tenant.cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
      const saldoKas = totalKasIn - totalKasOut;

      const monthIn = tenant.cashflow.filter((c) => c.type === 'in' && String(c.date || '').startsWith(curMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthOut = tenant.cashflow.filter((c) => c.type === 'out' && String(c.date || '').startsWith(curMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const surplusBulanIni = monthIn - monthOut;

      const todayLogs = data.daily_logs.filter((l) => l.date === today);
      const todayPickups = data.pickups.filter((p) => p.date === today);
      const stillInCare = todayPickups.filter((p) => !p.check_out);

      const totalBill = bills.reduce((s, b) => s + Number(b.amount || 0), 0);
      const paidBill = bills.filter((b) => b.status === 'lunas').reduce((s, b) => s + Number(b.amount || 0), 0);
      const unpaidBills = bills.filter((b) => b.status !== 'lunas');
      const totalTunggakan = unpaidBills.reduce((s, b) => s + Number(b.amount || 0), 0);
      const pctLunas = totalBill > 0 ? Math.round((paidBill / totalBill) * 100) : 100;

      const cMap = Object.fromEntries(children.map((c) => [c.id, c]));
      const listHtml =
        children.length === 0
          ? ''
          : children
              .slice(0, 6)
              .map((ch) => {
                const log = todayLogs.find((l) => l.child_id === ch.id);
                const pk = todayPickups.find((p) => p.child_id === ch.id);
                const statusText = pk ? (pk.check_out ? `Dijemput ${pk.check_out}` : `Di Kelas (Masuk ${pk.check_in})`) : 'Belum Check-In';
                return `
                  <div class="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <div class="min-w-0">
                      <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(ch.name)}</div>
                      <div class="text-xs text-slate-500 truncate">${escapeHtml(ch.group || 'Daycare')} · ${statusText} · ${log ? 'Laporan: ' + escapeHtml(log.mood) : 'Laporan belum diisi'}</div>
                    </div>
                    <div class="shrink-0">
                      ${
                        log
                          ? `<button type="button" data-paud-dash-wa="${log.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> Kirim WA
                            </button>`
                          : `<button type="button" data-seller-nav="penghubung" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">Isi Laporan</button>`
                      }
                    </div>
                  </div>
                `;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda PAUD & Daycare — ${tenant.name}`,
        subtitle: `${children.length} anak didik aktif · Batas jemput ${data.pickup_cutoff} · Periode ${curMonth}`,
        primaryAction: !readOnly ? { id: 'paud-goto-log', label: 'Buku Penghubung', icon: 'heart-handshake', tab: 'penghubung' } : null,
        secondaryAction: !readOnly ? { id: 'paud-goto-pickup', label: 'Antar-Jemput', icon: 'clock', tab: 'antarjemput' } : null,
        todoTitle: 'Aktivitas Harian PAUD & Daycare',
        todos: [
          { label: 'Anak Hadir Hari Ini', value: todayPickups.length, tone: 'cyan', tab: 'antarjemput', hint: `${stillInCare.length} masih di daycare` },
          { label: 'Buku Penghubung Terisi', value: todayLogs.length, tone: todayLogs.length >= children.length ? 'emerald' : 'amber', tab: 'penghubung', hint: `dari ${children.length} anak` },
          { label: 'Tunggakan SPP/Catering', value: unpaidBills.length, tone: unpaidBills.length > 0 ? 'rose' : 'emerald', tab: 'tagihan', hint: `${pctLunas}% lunas` },
          { label: 'Anak Didik Aktif', value: children.length, tone: 'neutral', tab: 'anak', hint: 'Profil & alergi' },
        ],
        shortcuts: !readOnly
          ? [
              { label: 'Buku Penghubung', sub: 'Mood, makan & WA', icon: 'heart-handshake', tab: 'penghubung', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Antar-Jemput', sub: 'Check-in & denda telat', icon: 'clock', tab: 'antarjemput', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'SPP & Catering', sub: 'QRIS & kuitansi', icon: 'receipt', tab: 'tagihan', accent: 'bg-amber-50 text-amber-700' },
              { label: 'Data Anak Didik', sub: 'Alergi & penjemput', icon: 'smile', tab: 'anak', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [],
        kpis: [
          {
            label: saldoKas < 0 ? 'Saldo Kas PAUD (Minus)' : 'Saldo Kas Operasional',
            value: formatRp(saldoKas),
            sub: `Masuk ${formatRp(totalKasIn)} · Keluar ${formatRp(totalKasOut)}`,
            tone: saldoKas < 0 ? 'rose' : 'neutral',
          },
          {
            label: surplusBulanIni < 0 ? 'Defisit Bulan Ini' : 'Surplus / Laba Bln Ini',
            value: formatSignedRp(surplusBulanIni),
            sub: `Masuk ${formatRp(monthIn)} · Keluar ${formatRp(monthOut)}`,
            tone: surplusBulanIni >= 0 ? 'emerald' : 'rose',
          },
          {
            label: 'Anak Sedang di Daycare',
            value: `${stillInCare.length} Anak`,
            sub: `Batas jemput ${data.pickup_cutoff} (denda ${formatRp(data.late_fee_per_hour)}/jam)`,
            tone: stillInCare.length > 0 ? 'cyan' : 'emerald',
          },
          {
            label: 'Tunggakan SPP & Catering',
            value: formatRp(totalTunggakan),
            metaRight: `${pctLunas}% Lunas`,
            progressPct: pctLunas,
            sub: `${unpaidBills.length} tagihan menunggu`,
            tone: totalTunggakan > 0 ? 'rose' : 'emerald',
          },
        ],
        chart: {
          id: 'paud-dash-chart',
          title: 'Arus Kas PAUD & Daycare',
          subtitle: 'Pemasukan SPP, Catering & Denda vs Operasional Dapur & Gaji Bunda',
        },
        list: {
          title: 'Pantauan Anak Hari Ini',
          subtitle: 'Status kehadiran & laporan buku penghubung WA orang tua',
          actionLabel: 'Buka Buku Penghubung →',
          actionTab: 'penghubung',
          countLabel: `${todayLogs.length}/${children.length} terisi`,
          emptyText: 'Belum ada data anak didik.',
          bodyHtml: listHtml,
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
      ChartRegistry.register('paud-dash-chart', {
        type: 'bar',
        data: {
          labels: dates.length ? dates.map(formatDateID) : ['Belum ada mutasi'],
          datasets: [
            { label: 'Pemasukan SPP & Catering', data: dates.length ? dates.map((d) => byDate[d].in) : [0], backgroundColor: '#10b981', borderRadius: 6 },
            { label: 'Pengeluaran Operasional', data: dates.length ? dates.map((d) => byDate[d].out) : [0], backgroundColor: '#f43f5e', borderRadius: 6 },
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

      container.querySelectorAll('[data-paud-dash-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const log = data.daily_logs.find((l) => l.id === btn.getAttribute('data-paud-dash-wa'));
          if (log && cMap[log.child_id]) this.openDailyLogWa(tenant, cMap[log.child_id], log);
        });
      });
    },

    /* ---------------- 2. BUKU PENGHUBUNG DIGITAL HARIAN ---------------- */
    renderPenghubungView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const children = data.children;
      const selectedDate = container.dataset.paudLogDate || todayISO();
      const logsForDate = data.daily_logs.filter((l) => l.date === selectedDate);
      const logMap = Object.fromEntries(logsForDate.map((l) => [l.child_id, l]));

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Buku Penghubung Digital Harian</h2>
              <p class="text-sm text-slate-500 mt-0.5">Catat mood, porsi makan, tidur siang, suhu tubuh & aktivitas anak — lalu kirim laporan hangat 1-klik ke WA orang tua.</p>
            </div>
            <div class="flex items-center gap-2">
              <label class="text-xs font-semibold text-slate-600">Tanggal:</label>
              <input type="date" id="paud-log-date" value="${escapeHtml(selectedDate)}" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono" />
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${
              children.length === 0
                ? '<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-400">Belum ada data anak didik.</div>'
                : children
                    .map((ch) => {
                      const log = logMap[ch.id];
                      const tempVal = log ? Number(log.temp_c || 36.5) : 0;
                      const fever = log && tempVal >= 37.5;
                      return `
                        <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
                          <div>
                            <div class="flex items-start justify-between gap-3">
                              <div>
                                <div class="font-display font-bold text-base text-slate-900">${escapeHtml(ch.name)}</div>
                                <div class="text-xs text-slate-500">${escapeHtml(ch.group || 'Daycare')} · Usia ${escapeHtml(ch.age || '-')} · Ortu: ${escapeHtml(ch.parent_name || '-')}</div>
                              </div>
                              <span class="text-xs font-semibold ${log ? 'text-emerald-700' : 'text-amber-700'} shrink-0">
                                ${log ? 'Laporan Terisi' : 'Belum Diisi'}
                              </span>
                            </div>

                            ${
                              ch.allergies && ch.allergies !== 'Tidak ada'
                                ? `<div class="mt-2.5 text-xs text-rose-700 font-semibold bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                                    Alergi: ${escapeHtml(ch.allergies)}
                                  </div>`
                                : ''
                            }

                            ${
                              log
                                ? `<div class="mt-3.5 grid grid-cols-2 gap-2.5 text-xs bg-slate-50 rounded-xl border border-slate-200/80 p-3.5">
                                    <div><span class="text-slate-500">Mood:</span> <strong class="text-slate-900">${escapeHtml(log.mood)}</strong></div>
                                    <div><span class="text-slate-500">Suhu:</span> <strong class="font-mono ${fever ? 'text-rose-600' : 'text-slate-900'}">${escapeHtml(String(log.temp_c))}°C${fever ? ' (Demam!)' : ''}</strong></div>
                                    <div><span class="text-slate-500">Makan:</span> <strong class="text-slate-900">${escapeHtml(log.meal)}</strong></div>
                                    <div><span class="text-slate-500">Tidur:</span> <strong class="text-slate-900">${escapeHtml(log.nap)}</strong></div>
                                    <div class="col-span-2 pt-1 border-t border-slate-200/70">
                                      <div class="text-slate-500">Aktivitas: <span class="text-slate-800 font-medium">${escapeHtml(log.activity)}</span></div>
                                      ${log.note ? `<div class="text-slate-500 mt-1">Catatan Bunda: <span class="text-slate-800">${escapeHtml(log.note)}</span></div>` : ''}
                                    </div>
                                  </div>`
                                : `<div class="mt-3.5 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                                    Belum ada catatan harian untuk tanggal ${formatDateID(selectedDate)}.
                                  </div>`
                            }
                          </div>

                          <div class="flex items-center gap-2 pt-1">
                            ${
                              !readOnly
                                ? `<button type="button" data-edit-log="${ch.id}" class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                                    <i data-lucide="edit-3" class="w-3.5 h-3.5"></i> ${log ? 'Edit Laporan' : 'Isi Buku Penghubung'}
                                  </button>`
                                : ''
                            }
                            ${
                              log
                                ? `<button type="button" data-wa-log="${log.id}" class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                                    <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> Kirim WA Ortu
                                  </button>`
                                : ''
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      `;

      refreshIcons();

      const dateInput = document.getElementById('paud-log-date');
      if (dateInput) {
        dateInput.addEventListener('change', () => {
          container.dataset.paudLogDate = dateInput.value || todayISO();
          this.renderPenghubungView(container, API.getTenant(tenant.id), { readOnly, onMutate });
        });
      }

      container.querySelectorAll('[data-wa-log]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const log = data.daily_logs.find((l) => l.id === btn.getAttribute('data-wa-log'));
          const ch = log && children.find((c) => c.id === log.child_id);
          if (log && ch) this.openDailyLogWa(tenant, ch, log);
        });
      });

      container.querySelectorAll('[data-edit-log]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.getAttribute('data-edit-log');
          const ch = children.find((c) => c.id === cid);
          if (!ch || readOnly) return;
          const existing = logMap[cid] || {};
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">Buku Penghubung — ${escapeHtml(ch.name)}</h3>
                  <p class="text-xs text-slate-500">Tanggal ${formatDateID(selectedDate)}</p>
                </div>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="paud-log-form" class="p-6 space-y-3.5">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Mood / Suasana Hati</label>
                    <select name="mood" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      ${['Ceria & Aktif', 'Tenang & Nyaman', 'Agak Mengantuk', 'Rewel / Butuh Pelukan']
                        .map((m) => `<option value="${m}" ${existing.mood === m ? 'selected' : ''}>${m}</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Suhu Tubuh (°C)</label>
                    <input type="number" name="temp_c" step="0.1" min="34" max="42" value="${escapeHtml(String(existing.temp_c || '36.5'))}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Porsi Makan & Snack</label>
                    <select name="meal" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      ${['Habis 100% (Lahap)', 'Habis 75%', 'Separuh (50%)', 'Sedikit / Pilih-pilih']
                        .map((m) => `<option value="${m}" ${existing.meal === m ? 'selected' : ''}>${m}</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Tidur Siang</label>
                    <input type="text" name="nap" value="${escapeHtml(existing.nap || '13:00 - 14:30 (Pulas)')}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Aktivitas Belajar & Motorik</label>
                  <input type="text" name="activity" value="${escapeHtml(existing.activity || 'Bermain balok warna, mewarnai & bernyanyi bersama')}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Catatan Bunda untuk Orang Tua</label>
                  <input type="text" name="note" value="${escapeHtml(existing.note || '')}" placeholder="Misal: Mohon bawakan baju ganti & popok cadangan besok" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Simpan Laporan</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('paud-log-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                const idx = d.daily_logs.findIndex((l) => l.date === selectedDate && l.child_id === cid);
                const rec = {
                  id: existing.id || 'log-' + Date.now(),
                  date: selectedDate,
                  child_id: cid,
                  mood: String(fd.get('mood') || 'Ceria & Aktif'),
                  temp_c: Number(fd.get('temp_c') || 36.5),
                  meal: String(fd.get('meal') || 'Habis 100% (Lahap)'),
                  nap: String(fd.get('nap') || '-').trim(),
                  activity: String(fd.get('activity') || '-').trim(),
                  note: String(fd.get('note') || '').trim(),
                };
                if (idx >= 0) d.daily_logs[idx] = rec;
                else d.daily_logs.unshift(rec);
              });
              UI.closeModal();
              UI.toast(`Buku penghubung ${ch.name} berhasil disimpan.`, 'success');
              if (onMutate) onMutate();
              this.renderPenghubungView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      });
    },

    /* ---------------- 3. ANTAR-JEMPUT AMAN & DENDA TELAT OTOMATIS ---------------- */
    renderAntarJemputView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const children = data.children;
      const today = todayISO();
      const todayPickups = data.pickups.filter((p) => p.date === today);
      const cMap = Object.fromEntries(children.map((c) => [c.id, c]));

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Absensi Antar-Jemput & Denda Telat</h2>
              <p class="text-sm text-slate-500 mt-0.5">Catat nama pengantar & penjemput resmi untuk keamanan anak. Sistem otomatis menghitung denda keterlambatan lewat jam batas.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="paud-checkin-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
                    <i data-lucide="log-in" class="w-4 h-4"></i> Check-In Anak Datang
                  </button>`
                : ''
            }
          </div>

          <!-- Aturan Jam Batas & Denda -->
          <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
            <div class="text-xs sm:text-sm text-slate-700">
              Batas Jam Jemput: <strong class="font-mono text-slate-900">${escapeHtml(data.pickup_cutoff)} WIB</strong> · Tarif Denda Keterlambatan: <strong class="font-mono text-rose-600">${formatRp(data.late_fee_per_hour)} / jam</strong>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="paud-edit-cutoff-btn" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100">Ubah Aturan Denda</button>`
                : ''
            }
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-sm text-slate-900">Catatan Antar-Jemput Hari Ini (${formatDateID(today)})</h3>
              <span class="font-mono text-xs text-slate-500">${todayPickups.length} catatan</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Anak & Kelompok</th>
                    <th class="py-3 px-4">Masuk & Pengantar</th>
                    <th class="py-3 px-4">Pulang & Penjemput</th>
                    <th class="py-3 px-4 text-right">Denda Telat</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    todayPickups.length === 0
                      ? '<tr><td colspan="5" class="py-10 text-center text-slate-400">Belum ada catatan check-in anak hari ini.</td></tr>'
                      : todayPickups
                          .map((pk) => {
                            const ch = cMap[pk.child_id] || { name: 'Anak', group: '-', authorized_pickups: '-' };
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(ch.name)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(ch.group || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4">
                                  <div class="font-mono text-xs font-bold text-emerald-700">${escapeHtml(pk.check_in || '-')} WIB</div>
                                  <div class="text-xs text-slate-500">Oleh: ${escapeHtml(pk.dropped_by || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4">
                                  ${
                                    pk.check_out
                                      ? `<div class="font-mono text-xs font-bold text-slate-900">${escapeHtml(pk.check_out)} WIB</div>
                                         <div class="text-xs text-slate-500">Dijemput: ${escapeHtml(pk.picked_by || '-')}</div>`
                                      : '<span class="text-xs font-semibold text-cyan-700">Masih di Daycare</span>'
                                  }
                                </td>
                                <td class="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                  ${
                                    Number(pk.late_fee || 0) > 0
                                      ? `<div class="font-bold text-rose-600">${formatRp(pk.late_fee)}</div>
                                         <div class="text-[11px] text-slate-500">Telat ${Number(pk.late_minutes || 0)} mnt${pk.billed ? ' · Ditagihkan' : ''}</div>`
                                      : '<span class="text-xs text-slate-400">Tepat Waktu</span>'
                                  }
                                </td>
                                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                                  ${
                                    !pk.check_out && !readOnly
                                      ? `<button type="button" data-checkout-pk="${pk.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                                          <i data-lucide="log-out" class="w-3.5 h-3.5"></i> Check-Out Jemput
                                        </button>`
                                      : `<span class="text-xs text-emerald-700 font-semibold">${pk.check_out ? 'Selesai' : 'Read-Only'}</span>`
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
        </div>
      `;

      refreshIcons();

      // Edit cutoff & late fee
      const editCutoffBtn = document.getElementById('paud-edit-cutoff-btn');
      if (editCutoffBtn && !readOnly) {
        editCutoffBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Aturan Batas Jemput & Denda</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="paud-cutoff-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Batas Jam Jemput (WIB)</label>
                  <input type="time" name="cutoff" value="${escapeHtml(data.pickup_cutoff)}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Denda Keterlambatan per Jam (Rp)</label>
                  <input type="number" name="fee" value="${Number(data.late_fee_per_hour || 25000)}" min="0" step="5000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold">Simpan</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('paud-cutoff-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.pickup_cutoff = String(fd.get('cutoff') || '17:00');
                d.late_fee_per_hour = Math.max(0, Number(fd.get('fee')) || 0);
              });
              UI.closeModal();
              UI.toast('Aturan jam batas & denda keterlambatan diperbarui.', 'success');
              if (onMutate) onMutate();
              this.renderAntarJemputView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }

      // Check-in modal
      const checkinBtn = document.getElementById('paud-checkin-btn');
      if (checkinBtn && !readOnly) {
        checkinBtn.addEventListener('click', () => {
          const now = new Date();
          const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Check-In Anak Datang</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="paud-checkin-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Anak Didik</label>
                  <select name="child_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    ${children.map((c) => `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(c.group || '-')})</option>`).join('')}
                  </select>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jam Datang</label>
                    <input type="time" name="check_in" value="${hhmm}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Pengantar</label>
                    <input type="text" name="dropped_by" required placeholder="Mama / Papa" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">Simpan Check-In</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('paud-checkin-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.pickups.unshift({
                  id: 'pk-' + Date.now(),
                  date: today,
                  child_id: String(fd.get('child_id')),
                  check_in: String(fd.get('check_in') || hhmm),
                  dropped_by: String(fd.get('dropped_by')).trim(),
                  check_out: '',
                  picked_by: '',
                  late_minutes: 0,
                  late_fee: 0,
                  billed: false,
                });
              });
              UI.closeModal();
              UI.toast('Check-in anak berhasil dicatat.', 'success');
              if (onMutate) onMutate();
              this.renderAntarJemputView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }

      // Check-out modal (auto calculate late fee)
      container.querySelectorAll('[data-checkout-pk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pkId = btn.getAttribute('data-checkout-pk');
          const pk = todayPickups.find((p) => p.id === pkId);
          const ch = pk && cMap[pk.child_id];
          if (!pk || !ch || readOnly) return;
          const now = new Date();
          const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">Check-Out Jemput — ${escapeHtml(ch.name)}</h3>
                  <p class="text-xs text-slate-500">Penjemput Resmi: ${escapeHtml(ch.authorized_pickups || ch.parent_name || '-')}</p>
                </div>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="paud-checkout-form" class="p-6 space-y-3.5">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jam Jemput (Batas ${escapeHtml(data.pickup_cutoff)})</label>
                    <input type="time" name="check_out" id="paud-co-time" value="${hhmm}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Penjemput</label>
                    <input type="text" name="picked_by" value="${escapeHtml(ch.parent_name || '')}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div id="paud-co-preview" class="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700"></div>
                <label class="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" name="auto_bill" checked class="rounded border-slate-300 text-emerald-600" />
                  Jika terlambat, otomatis masukkan Denda Telat ke menu Tagihan SPP & Catering
                </label>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold">Konfirmasi Jemput</button>
                </div>
              </form>
            </div>
          `);

          const timeInput = document.getElementById('paud-co-time');
          const previewEl = document.getElementById('paud-co-preview');
          const updatePreview = () => {
            if (!timeInput || !previewEl) return;
            const res = this.calcLateFee(timeInput.value, data.pickup_cutoff, data.late_fee_per_hour);
            previewEl.innerHTML =
              res.fee > 0
                ? `<span class="text-rose-600 font-semibold">Terlambat ${res.lateMinutes} menit</span> lewat batas ${escapeHtml(data.pickup_cutoff)} WIB · Estimasi Denda: <strong class="font-mono text-rose-700">${formatRp(res.fee)}</strong>`
                : `<span class="text-emerald-700 font-semibold">Tepat waktu</span> (tidak ada denda keterlambatan).`;
          };
          updatePreview();
          if (timeInput) timeInput.addEventListener('input', updatePreview);

          const form = document.getElementById('paud-checkout-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const coTime = String(fd.get('check_out') || hhmm);
              const pickedBy = String(fd.get('picked_by') || '').trim();
              const autoBill = fd.get('auto_bill') === 'on';
              const res = this.calcLateFee(coTime, data.pickup_cutoff, data.late_fee_per_hour);

              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                const item = d.pickups.find((p) => p.id === pkId);
                if (!item) return;
                item.check_out = coTime;
                item.picked_by = pickedBy;
                item.late_minutes = res.lateMinutes;
                item.late_fee = res.fee;
                if (res.fee > 0 && autoBill) {
                  item.billed = true;
                  d.bills.unshift({
                    id: 'pb-' + Date.now(),
                    child_id: ch.id,
                    title: `Denda Telat Jemput (${formatDateID(today)} · ${coTime})`,
                    kind: 'Denda Telat Jemput',
                    amount: res.fee,
                    status: 'belum',
                    paid_at: null,
                    method: null,
                    receipt_no: null,
                  });
                }
              });

              UI.closeModal();
              UI.toast(
                res.fee > 0
                  ? `${ch.name} dijemput pukul ${coTime}. Denda ${formatRp(res.fee)} otomatis dicatat.`
                  : `${ch.name} selesai dijemput tepat waktu oleh ${pickedBy}.`,
                'success'
              );
              if (onMutate) onMutate();
              this.renderAntarJemputView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      });
    },

    /* ---------------- 4. TAGIHAN SPP, CATERING & DENDA ---------------- */
    renderTagihanView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const children = data.children;
      const bills = data.bills;
      const cMap = Object.fromEntries(children.map((c) => [c.id, c]));
      const filterStatus = container.dataset.paudBillStatus || 'all';
      const searchVal = (container.dataset.paudBillSearch || '').toLowerCase();

      const filtered = bills.filter((b) => {
        const ch = cMap[b.child_id] || { name: '', group: '' };
        const matchStatus = filterStatus === 'all' || (filterStatus === 'lunas' ? b.status === 'lunas' : b.status !== 'lunas');
        const matchText = !searchVal || String(ch.name).toLowerCase().includes(searchVal) || String(b.title).toLowerCase().includes(searchVal);
        return matchStatus && matchText;
      });

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Tagihan SPP, Catering & Denda</h2>
              <p class="text-sm text-slate-500 mt-0.5">Kelola tagihan bulanan PAUD/Daycare, catering makan siang, & denda telat jemput dengan QRIS 0% + kuitansi 58mm/A5.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="paud-add-bill-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
                    <i data-lucide="plus" class="w-4 h-4"></i> Buat Tagihan Baru
                  </button>`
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
                  (t) => `<button type="button" data-paud-filter="${t.id}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    filterStatus === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${t.label}</button>`
                )
                .join('')}
            </div>
            <div class="relative w-full sm:w-64">
              <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input type="text" id="paud-bill-search" value="${escapeHtml(container.dataset.paudBillSearch || '')}" placeholder="Cari nama anak, tagihan..." class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Anak & Kelompok</th>
                    <th class="py-3 px-4">Tagihan</th>
                    <th class="py-3 px-4 text-right">Nominal</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    filtered.length === 0
                      ? '<tr><td colspan="5" class="py-10 text-center text-slate-400">Tidak ada tagihan yang cocok.</td></tr>'
                      : filtered
                          .map((b) => {
                            const ch = cMap[b.child_id] || { name: 'Anak', group: '-', parent_name: '-' };
                            const isPaid = b.status === 'lunas';
                            return `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="py-3.5 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(ch.name)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(ch.group || '-')} · Ortu: ${escapeHtml(ch.parent_name || '-')}</div>
                                </td>
                                <td class="py-3.5 px-4">
                                  <div class="font-medium text-slate-800">${escapeHtml(b.title)}</div>
                                  <div class="text-xs text-slate-500">${escapeHtml(b.kind || 'SPP PAUD')}${isPaid ? ' · ' + escapeHtml(b.method) + ' · ' + formatDateID(b.paid_at) : ''}</div>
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
                                        ? `<button type="button" data-paud-print="${b.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
                                            <i data-lucide="printer" class="w-3.5 h-3.5"></i>Kuitansi
                                          </button>`
                                        : `
                                          <button type="button" data-paud-wa="${b.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                                            <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>Tagih WA
                                          </button>
                                          ${
                                            !readOnly
                                              ? `<button type="button" data-paud-qris="${b.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50 text-xs font-semibold text-cyan-800 hover:bg-cyan-100">
                                                  <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>QRIS
                                                </button>
                                                <button type="button" data-paud-pay="${b.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Bayar</button>`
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

      container.querySelectorAll('[data-paud-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.paudBillStatus = btn.getAttribute('data-paud-filter');
          this.renderTagihanView(container, API.getTenant(tenant.id), { readOnly, onMutate });
        });
      });

      const searchEl = document.getElementById('paud-bill-search');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          container.dataset.paudBillSearch = searchEl.value;
          this.renderTagihanView(container, API.getTenant(tenant.id), { readOnly, onMutate });
          const ref = document.getElementById('paud-bill-search');
          if (ref) {
            ref.focus();
            ref.setSelectionRange(ref.value.length, ref.value.length);
          }
        });
      }

      const settleBill = (billId, method) => {
        let paidBill = null;
        let childObj = null;
        API.updateTenant(tenant.id, (t) => {
          const d = this.ensureData(t);
          const b = d.bills.find((x) => x.id === billId);
          if (!b || b.status === 'lunas') return;
          childObj = d.children.find((c) => c.id === b.child_id);
          const recNo = 'PAUD-' + todayISO().replace(/-/g, '').slice(2) + '-' + String(d.bills.filter((x) => x.status === 'lunas').length + 1).padStart(3, '0');
          b.status = 'lunas';
          b.paid_at = todayISO();
          b.method = method;
          b.receipt_no = recNo;
          paidBill = Object.assign({}, b);
          t.cashflow.push({
            id: 'cf-' + Date.now(),
            date: todayISO(),
            type: 'in',
            category: b.kind || 'SPP PAUD & Daycare',
            description: `${b.title} - ${childObj ? childObj.name : 'Anak'} (${method})`,
            amount: Number(b.amount || 0),
            ref: recNo,
          });
        });
        if (paidBill && childObj) {
          UI.toast(`Tagihan ${childObj.name} lunas & otomatis masuk Arus Kas.`, 'success');
          if (onMutate) onMutate();
          this.renderTagihanView(container, API.getTenant(tenant.id), { readOnly, onMutate });
          this.openReceiptPrint(API.getTenant(tenant.id), childObj, paidBill);
        }
      };

      container.querySelectorAll('[data-paud-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-paud-wa'));
          const ch = b && cMap[b.child_id];
          if (!b || !ch) return;
          UI.openWaModal({
            phone: ch.parent_wa,
            recipientName: ch.parent_name || 'Ortu ' + ch.name,
            title: 'Kirim Tagihan ke WA Orang Tua',
            message:
              `Halo Bunda/Ayah *${ch.parent_name || ''}*,\n\n` +
              `Berikut rincian tagihan ananda *${ch.name}* di *${tenant.name}*:\n` +
              `• Tagihan: ${b.title}\n` +
              `• Nominal: *${formatRp(b.amount)}*\n\n` +
              `Pembayaran dapat dilakukan melalui loket, transfer, atau scan QRIS Dinamis. Terima kasih atas kerjasamanya.`,
          });
        });
      });

      container.querySelectorAll('[data-paud-print]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-paud-print'));
          if (b && cMap[b.child_id]) this.openReceiptPrint(tenant, cMap[b.child_id], b);
        });
      });

      container.querySelectorAll('[data-paud-qris]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-paud-qris'));
          const ch = b && cMap[b.child_id];
          if (!b || !ch) return;
          UI.openQrisModal({
            title: 'QRIS Dinamis — ' + b.title,
            subtitle: `${ch.name} (${ch.group || 'PAUD'})`,
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: Number(b.amount || 0),
            waPhone: ch.parent_wa,
            waName: ch.parent_name || 'Ortu ' + ch.name,
            waMessage: `Halo Bunda/Ayah ${ch.parent_name || ''}, tagihan ${b.title} ananda ${ch.name} sebesar ${formatRp(b.amount)} di ${tenant.name}.`,
            onConfirmPaid: () => settleBill(b.id, 'QRIS'),
          });
        });
      });

      container.querySelectorAll('[data-paud-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = bills.find((x) => x.id === btn.getAttribute('data-paud-pay'));
          const ch = b && cMap[b.child_id];
          if (!b || !ch) return;
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Terima Pembayaran</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="paud-pay-form" class="p-6 space-y-4">
                <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
                  <div class="font-bold text-slate-900 text-sm">${escapeHtml(ch.name)}</div>
                  <div class="text-slate-600">${escapeHtml(b.title)}</div>
                  <div class="font-mono text-base font-extrabold text-emerald-700 pt-1">${formatRp(b.amount)}</div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Metode Pembayaran</label>
                  <select name="method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="Tunai">Tunai</option>
                    <option value="Transfer">Transfer Rekening</option>
                    <option value="QRIS">QRIS Dinamis</option>
                  </select>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">Proses Lunas & Cetak</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('paud-pay-form');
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

      const addBillBtn = document.getElementById('paud-add-bill-btn');
      if (addBillBtn && !readOnly) {
        addBillBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Terbitkan Tagihan SPP / Catering</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="paud-bill-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Anak Didik</label>
                  <select name="child_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="ALL">Semua Anak (${children.length} anak)</option>
                    ${children.map((c) => `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(c.group || '-')})</option>`).join('')}
                  </select>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Kategori</label>
                    <select name="kind" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      <option value="SPP Bulanan">SPP Bulanan</option>
                      <option value="Catering Makan Siang">Catering Makan Siang</option>
                      <option value="Kegiatan & Seragam">Kegiatan & Seragam</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal (Rp)</label>
                    <input type="number" name="amount" value="850000" min="1000" step="5000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Tagihan</label>
                  <input type="text" name="title" required placeholder="Misal: SPP Daycare & Catering Bulan Ini" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">Terbitkan</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('paud-bill-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              const target = fd.get('child_id');
              const ids = target === 'ALL' ? children.map((c) => c.id) : [target];
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                ids.forEach((cid, idx) => {
                  d.bills.unshift({
                    id: 'pb-' + Date.now() + '-' + idx,
                    child_id: cid,
                    title: String(fd.get('title')).trim(),
                    kind: String(fd.get('kind') || 'SPP Bulanan'),
                    amount: Math.max(0, Number(fd.get('amount')) || 0),
                    status: 'belum',
                    paid_at: null,
                    method: null,
                    receipt_no: null,
                  });
                });
              });
              UI.closeModal();
              UI.toast(`${ids.length} tagihan berhasil diterbitkan.`, 'success');
              if (onMutate) onMutate();
              this.renderTagihanView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }
    },

    /* ---------------- 5. DATA ANAK DIDIK & PENJEMPUT RESMI ---------------- */
    renderAnakView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const children = data.children;

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Data Anak Didik, Alergi & Penjemput Resmi</h2>
              <p class="text-sm text-slate-500 mt-0.5">Simpan profil lengkap anak didik termasuk riwayat alergi makanan & daftar penjemput resmi agar pengasuhan aman.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="paud-add-child-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
                    <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Anak Didik
                  </button>`
                : ''
            }
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            ${children
              .map(
                (ch) => `
              <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="font-display font-bold text-base text-slate-900">${escapeHtml(ch.name)}</div>
                    <div class="text-xs text-slate-500">${escapeHtml(ch.group || 'Daycare')} · Usia ${escapeHtml(ch.age || '-')}</div>
                  </div>
                  <span class="font-mono text-xs font-semibold text-emerald-700">${formatRp(ch.monthly_fee || 0)}/bln</span>
                </div>
                <div class="text-xs space-y-1.5 pt-2 border-t border-slate-100">
                  <div><span class="text-slate-500">Orang Tua:</span> <strong class="text-slate-800">${escapeHtml(ch.parent_name || '-')}</strong> (<span class="font-mono">${escapeHtml(ch.parent_wa || '-')}</span>)</div>
                  <div><span class="text-slate-500">Penjemput Resmi:</span> <span class="text-slate-800">${escapeHtml(ch.authorized_pickups || '-')}</span></div>
                  <div>
                    <span class="text-slate-500">Alergi:</span>
                    <span class="font-semibold ${ch.allergies && ch.allergies !== 'Tidak ada' ? 'text-rose-600' : 'text-emerald-700'}">${escapeHtml(ch.allergies || 'Tidak ada')}</span>
                  </div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `;

      refreshIcons();

      const addBtn = document.getElementById('paud-add-child-btn');
      if (addBtn && !readOnly) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Daftar Anak Didik Baru</h3>
                <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="paud-child-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap Anak</label>
                  <input type="text" name="name" required placeholder="Misal: Arka Ramadhan" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Kelompok / Kelas</label>
                    <select name="group" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      <option value="Daycare Bayi (6-18 bln)">Daycare Bayi</option>
                      <option value="Toddler (1.5-3 thn)">Toddler</option>
                      <option value="Playgroup / KB">Playgroup / KB</option>
                      <option value="TK A / TK B">TK A / TK B</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Usia</label>
                    <input type="text" name="age" required placeholder="2.5 Tahun" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Orang Tua</label>
                    <input type="text" name="parent_name" required placeholder="Ibu Maya" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. WA Orang Tua</label>
                    <input type="text" name="parent_wa" required placeholder="0812xxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Daftar Penjemput Resmi</label>
                  <input type="text" name="authorized_pickups" required placeholder="Ibu Maya, Ayah Dimas, Nenek Ratna" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Riwayat Alergi</label>
                    <input type="text" name="allergies" value="Tidak ada" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">SPP Bulanan (Rp)</label>
                    <input type="number" name="monthly_fee" value="850000" min="0" step="10000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold">Simpan Data Anak</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('paud-child-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.updateTenant(tenant.id, (t) => {
                const d = this.ensureData(t);
                d.children.unshift({
                  id: 'ch-' + Date.now(),
                  name: String(fd.get('name')).trim(),
                  group: String(fd.get('group') || 'Daycare'),
                  age: String(fd.get('age')).trim(),
                  parent_name: String(fd.get('parent_name')).trim(),
                  parent_wa: String(fd.get('parent_wa')).trim(),
                  authorized_pickups: String(fd.get('authorized_pickups')).trim(),
                  allergies: String(fd.get('allergies') || 'Tidak ada').trim(),
                  monthly_fee: Math.max(0, Number(fd.get('monthly_fee')) || 0),
                });
              });
              UI.closeModal();
              UI.toast('Data anak didik baru berhasil ditambahkan.', 'success');
              if (onMutate) onMutate();
              this.renderAnakView(container, API.getTenant(tenant.id), { readOnly, onMutate });
            });
          }
        });
      }
    },

    /* ---------------- HELPERS: WA & PRINT ---------------- */
    openDailyLogWa(tenant, ch, log) {
      UI.openWaModal({
        phone: ch.parent_wa,
        recipientName: ch.parent_name || 'Orang Tua ' + ch.name,
        title: 'Kirim Buku Penghubung Harian ke WA Orang Tua',
        message:
          `Halo Bunda/Ayah *${ch.parent_name || ''}*,\n\n` +
          `Berikut *Laporan Buku Penghubung Harian* ananda *${ch.name}* (${formatDateID(log.date)}) di *${tenant.name}*:\n` +
          `• Suasana Hati: *${log.mood}*\n` +
          `• Suhu Tubuh: *${log.temp_c}°C*\n` +
          `• Makan & Snack: ${log.meal}\n` +
          `• Tidur Siang: ${log.nap}\n` +
          `• Aktivitas Hari Ini: ${log.activity}\n` +
          (log.note ? `• Pesan Bunda: ${log.note}\n` : '') +
          `\nTerima kasih telah mempercayakan tumbuh kembang ananda bersama kami.`,
      });
    },

    openReceiptPrint(tenant, ch, b) {
      const html58 = `
        <div class="font-mono text-[11px] text-slate-900 space-y-2">
          <div class="text-center border-b border-dashed border-slate-400 pb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px]">KUITANSI PAUD & DAYCARE</div>
          </div>
          <div class="space-y-0.5 text-[10px]">
            <div>No: ${escapeHtml(b.receipt_no || '-')}</div>
            <div>Tgl: ${formatDateID(b.paid_at)}</div>
            <div>Anak: ${escapeHtml(ch.name)}</div>
            <div>Metode: ${escapeHtml(b.method || 'Tunai')}</div>
          </div>
          <div class="border-t border-b border-dashed border-slate-400 py-2">
            <div class="font-bold">${escapeHtml(b.title)}</div>
            <div class="flex justify-between font-bold text-xs pt-1"><span>LUNAS</span><span>${formatRp(b.amount)}</span></div>
          </div>
          <div class="text-center text-[10px] text-slate-500">Terima kasih Bunda & Ayah!</div>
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
              <div class="font-display font-bold text-sm">KUITANSI PAUD & DAYCARE</div>
              <div class="font-mono text-xs text-slate-500">${escapeHtml(b.receipt_no || '-')} · ${formatDateID(b.paid_at)}</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div><span class="text-slate-500">Nama Anak:</span> <strong>${escapeHtml(ch.name)} (${escapeHtml(ch.group || '-')})</strong></div>
            <div><span class="text-slate-500">Orang Tua:</span> <strong>${escapeHtml(ch.parent_name || '-')}</strong></div>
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
        title: 'Kuitansi PAUD — ' + (b.receipt_no || ''),
        paper: '58mm',
        htmlByPaper: { '58mm': html58, a5: htmlA5 },
        waPhone: ch.parent_wa,
        waName: ch.parent_name || 'Ortu ' + ch.name,
        waSummary: `Halo Bunda/Ayah *${ch.parent_name}*, pembayaran *${b.title}* ananda *${ch.name}* di *${tenant.name}* telah *LUNAS* (${formatRp(b.amount)}, No. ${b.receipt_no}). Terima kasih!`,
      });
    },
  };

  global.AppPaud = AppPaud;
})(window);
