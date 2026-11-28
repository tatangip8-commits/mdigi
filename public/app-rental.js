/* ==========================================================================
   mdigi.my.id — app-rental.js
   Modul Lengkap: MDIGI RENTAL & SEWA (app_type: 'rental')
   - Dashboard Rental & Grafik Analitik Owner otomatis
   - Kasir Sewa & Anti Double-Booking (Cek bentrok jadwal otomatis per unit,
     Jaminan KTP/SIM, Uang Deposit, Durasi Hari/Jam, QRIS 0% & Nota Kontrak)
   - Tracking Unit Keluar & Pengembalian (Kalkulator Denda Keterlambatan
     Otomatis, Potong Deposit / Tambah Bayar, Pengingat WA Jatuh Tempo)
   - Katalog Unit Aset & Laporan ROI (Pendapatan & Frekuensi Sewa per Unit)
   - Arus Kas (BKU) & Pengaturan Usaha Rental
   ========================================================================== */

(function (global) {
  'use strict';

  const AppRental = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Rental', icon: 'layout-dashboard' },
        { id: 'sewa', label: 'Sewa Baru', icon: 'key-round' },
        { id: 'transaksi', label: 'Unit Keluar & Kembali', icon: 'calendar-range' },
        { id: 'unit', label: 'Aset Unit & ROI', icon: 'package' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('rental', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      if (!Array.isArray(tenant.data.units)) tenant.data.units = [];
      if (!Array.isArray(tenant.data.rentals)) tenant.data.rentals = [];
      if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
      return tenant.data;
    },

    isOverdue(rental) {
      if (!rental || rental.status === 'Selesai' || rental.status === 'Batal') return false;
      const dueTs = new Date((rental.end_date || todayISO()) + 'T' + (rental.end_time || '23:59') + ':00').getTime();
      return Number.isFinite(dueTs) && Date.now() > dueTs;
    },

    calcLateHours(rental) {
      if (!rental || rental.status === 'Selesai') return Number(rental && rental.late_hours) || 0;
      const dueTs = new Date((rental.end_date || todayISO()) + 'T' + (rental.end_time || '23:59') + ':00').getTime();
      if (!Number.isFinite(dueTs) || Date.now() <= dueTs) return 0;
      return Math.ceil((Date.now() - dueTs) / 3600000);
    },

    hasScheduleConflict(rentals, unitId, startDate, endDate, ignoreId) {
      const sA = new Date(startDate + 'T00:00:00').getTime();
      const eA = new Date(endDate + 'T23:59:59').getTime();
      return rentals.some((r) => {
        if (r.id === ignoreId || r.unit_id !== unitId || r.status === 'Selesai' || r.status === 'Batal') return false;
        const sB = new Date(r.start_date + 'T00:00:00').getTime();
        const eB = new Date(r.end_date + 'T23:59:59').getTime();
        return sA <= eB && eA >= sB;
      });
    },

    calcDaysInclusive(startDate, endDate) {
      const s = new Date(startDate + 'T00:00:00').getTime();
      const e = new Date(endDate + 'T00:00:00').getTime();
      if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return 1;
      return Math.max(1, Math.round((e - s) / 86400000));
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('rental', role, 'can_edit', tenant);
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
      if (tab === 'sewa') {
        this.renderSewaView(container, tenant, { readOnly, onMutate, onNavigate });
        return;
      }
      if (tab === 'transaksi') {
        this.renderTransaksiView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'unit') {
        this.renderUnitView(container, tenant, { readOnly, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD RENTAL ---------------- */
    renderDashboard(container, tenant, { readOnly, onMutate, onNavigate }) {
      const data = this.ensureData(tenant);
      const curMonth = currentMonthISO();
      const rentals = data.rentals;

      const activeRentals = rentals.filter((r) => r.status === 'Disewa' || r.status === 'Booking');
      const overdueRentals = activeRentals.filter((r) => this.isOverdue(r));
      const rentedUnitIds = new Set(rentals.filter((r) => r.status === 'Disewa').map((r) => r.unit_id));
      const availableUnits = data.units.filter((u) => u.status !== 'Servis' && !rentedUnitIds.has(u.id));
      const heldDeposits = activeRentals.reduce((s, r) => s + Number(r.deposit || 0), 0);

      const totalIn = tenant.cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalOut = tenant.cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
      const saldoKas = totalIn - totalOut;
      const monthIn = tenant.cashflow
        .filter((c) => c.type === 'in' && String(c.date || '').startsWith(curMonth))
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthOut = tenant.cashflow
        .filter((c) => c.type === 'out' && String(c.date || '').startsWith(curMonth))
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const labaBulan = monthIn - monthOut;

      const rowsHtml =
        activeRentals.length === 0
          ? ''
          : activeRentals
              .slice(0, 6)
              .map((r) => {
                const overdue = this.isOverdue(r);
                const lateHrs = overdue ? this.calcLateHours(r) : 0;
                return `
                  <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold bg-slate-100 text-slate-900 px-2 py-0.5 rounded">${escapeHtml(r.code)}</span>
                        <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(r.unit_name)}</span>
                        <span class="text-xs font-bold ${overdue ? 'text-rose-600' : r.status === 'Disewa' ? 'text-cyan-700' : 'text-amber-700'}">
                          · ${overdue ? `TELAT ${lateHrs} JAM` : escapeHtml(r.status)}
                        </span>
                      </div>
                      <div class="text-xs text-slate-500 mt-0.5 truncate">
                        Penyewa: ${escapeHtml(r.customer_name)} · Kembali: ${formatDateID(r.end_date)} ${escapeHtml(r.end_time || '')} · Deposit ${formatRp(r.deposit || 0)}
                      </div>
                    </div>
                    <div class="shrink-0 flex items-center gap-2">
                      ${
                        r.customer_wa
                          ? `<button type="button" data-rt-wa="${r.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                            </button>`
                          : ''
                      }
                      ${
                        !readOnly && r.status === 'Disewa'
                          ? `<button type="button" data-rt-return="${r.id}" class="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                              Kembalikan
                            </button>`
                          : ''
                      }
                    </div>
                  </div>
                `;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Rental & Sewa — ${tenant.name}`,
        subtitle: `${data.units.length} total unit aset · ${availableUnits.length} unit tersedia hari ini · Anti Double-Booking aktif`,
        primaryAction: !readOnly ? { id: 'rt-go-sewa', label: 'Buat Transaksi Sewa', icon: 'plus', tab: 'sewa' } : null,
        secondaryAction: { id: 'rt-go-trans', label: 'Unit Keluar & Kembali', icon: 'calendar-range', tab: 'transaksi' },
        todoTitle: 'Pantauan Armada & Unit Hari Ini',
        todos: [
          { label: 'Unit Telat Kembali', value: overdueRentals.length, tone: overdueRentals.length > 0 ? 'rose' : 'emerald', tab: 'transaksi', hint: overdueRentals.length > 0 ? 'Segera tagih & hitung denda' : 'Semua tepat waktu' },
          { label: 'Sedang Disewa', value: rentals.filter((r) => r.status === 'Disewa').length, tone: 'cyan', tab: 'transaksi', hint: `${rentals.filter((r) => r.status === 'Booking').length} booking aktif` },
          { label: 'Unit Tersedia', value: availableUnits.length, tone: 'emerald', tab: 'unit', hint: `Dari ${data.units.length} total unit` },
          { label: 'Deposit Ditahan', value: activeRentals.filter((r) => Number(r.deposit || 0) > 0).length, tone: 'amber', tab: 'transaksi', hint: formatRp(heldDeposits) },
        ],
        shortcuts: !readOnly
          ? [
              { label: 'Sewa Baru', sub: 'Anti bentrok jadwal', icon: 'key-round', tab: 'sewa', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Pengembalian', sub: 'Denda telat otomatis', icon: 'calendar-range', tab: 'transaksi', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Aset & ROI Unit', sub: 'Omzet per kendaraan/alat', icon: 'package', tab: 'unit', accent: 'bg-amber-50 text-amber-700' },
              { label: 'Arus Kas BKU', sub: 'Laporan laba rugi', icon: 'book-open', tab: 'aruskas', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [],
        kpis: [
          { label: labaBulan < 0 ? 'Rugi Bulan Ini' : 'Laba Bulan Ini', value: formatSignedRp(labaBulan), tone: labaBulan < 0 ? 'rose' : 'emerald', sub: `Masuk ${formatRp(monthIn)}` },
          { label: 'Saldo Kas (BKU)', value: formatSignedRp(saldoKas), tone: saldoKas < 0 ? 'rose' : 'default', sub: `Keluar ${formatRp(totalOut)}` },
          { label: 'Total Deposit Aktif', value: formatRp(heldDeposits), tone: 'amber', sub: 'Dikembalikan saat cek aman' },
          { label: 'Ketersediaan Unit', value: `${availableUnits.length}/${data.units.length}`, tone: 'emerald', sub: 'Siap disewakan sekarang' },
        ],
        listSection: {
          title: 'Unit Sedang Keluar & Booking Aktif',
          subtitle: `${activeRentals.length} kontrak berjalan`,
          actionLabel: 'Lihat Semua Kontrak',
          actionTab: 'transaksi',
          emptyText: 'Belum ada unit yang sedang disewa saat ini.',
          rowsHtml,
        },
        tenant,
        onNavigate,
      });

      container.querySelectorAll('[data-rt-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = data.rentals.find((x) => x.id === btn.getAttribute('data-rt-wa'));
          if (r) this.sendWaReminder(tenant, r);
        });
      });

      container.querySelectorAll('[data-rt-return]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = data.rentals.find((x) => x.id === btn.getAttribute('data-rt-return'));
          if (r) this.openReturnModal(tenant, r, onMutate);
        });
      });
    },

    /* ---------------- 2. KASIR SEWA & ANTI DOUBLE-BOOKING ---------------- */
    renderSewaView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const startDefault = todayISO();
      const endDefault = offsetDateISO(1);

      let unitId = data.units[0] ? data.units[0].id : '';
      let startDate = startDefault;
      let endDate = endDefault;

      const draw = () => {
        const unit = data.units.find((u) => u.id === unitId) || data.units[0] || null;
        const days = this.calcDaysInclusive(startDate, endDate);
        const conflict = unit ? this.hasScheduleConflict(data.rentals, unit.id, startDate, endDate, null) : false;
        const isMaintenance = unit && unit.status === 'Servis';
        const rentalTotal = unit ? Number(unit.daily_rate || 0) * days : 0;

        container.innerHTML = `
          <div class="space-y-5">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Buat Kontrak Sewa Baru</h1>
              <p class="text-xs text-slate-500 mt-0.5">Sistem otomatis mengecek bentrok jadwal (anti double-booking), mencatat jaminan & deposit, serta menerbitkan nota kontrak 58mm.</p>
            </div>

            <form id="rt-new-form" class="grid lg:grid-cols-12 gap-5">
              <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div class="text-sm font-bold text-slate-900">1. Pilih Unit & Jadwal Sewa</div>

                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Unit Aset Disewa *</label>
                  <select id="rt-unit-sel" name="unit_id" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
                    ${data.units
                      .map(
                        (u) =>
                          `<option value="${escapeHtml(u.id)}" ${u.id === unitId ? 'selected' : ''}>${escapeHtml(u.name)} (${escapeHtml(u.code)}) — ${formatRp(u.daily_rate)}/hari ${u.status === 'Servis' ? '[SERVIS]' : ''}</option>`
                      )
                      .join('')}
                  </select>
                </div>

                <div class="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Ambil *</label>
                    <input type="date" id="rt-start-date" name="start_date" required value="${escapeHtml(startDate)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Kembali *</label>
                    <input type="date" id="rt-end-date" name="end_date" required value="${escapeHtml(endDate)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Batas Kembali</label>
                    <input type="time" name="end_time" value="18:00" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs" />
                  </div>
                </div>

                ${
                  conflict || isMaintenance
                    ? `<div class="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-800 font-semibold">
                        ${isMaintenance ? 'Unit ini sedang dalam status Perawatan / Servis.' : 'JADWAL BENTROK (Double-Booking): Unit sudah dipesan atau sedang disewa pada rentang tanggal tersebut. Silakan pilih tanggal atau unit lain.'}
                      </div>`
                    : `<div class="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 font-semibold">
                        Unit tersedia untuk durasi ${days} hari (${formatDateID(startDate)} s/d ${formatDateID(endDate)}).
                      </div>`
                }

                <div class="pt-2 border-t border-slate-100 grid sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Penyewa *</label>
                    <input type="text" name="customer_name" required placeholder="Nama lengkap sesuai KTP" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp *</label>
                    <input type="text" name="customer_wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Jaminan Identitas *</label>
                    <input type="text" name="collateral" required value="E-KTP Asli" placeholder="KTP Asli / SIM / STNK" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Uang Deposit / Jaminan (Rp)</label>
                    <input type="number" name="deposit" min="0" step="50000" value="${unit ? Number(unit.default_deposit || 200000) : 200000}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                </div>
              </div>

              <div class="lg:col-span-5">
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 sticky top-20">
                  <div class="text-sm font-bold text-slate-900">2. Ringkasan Biaya & Pembayaran</div>
                  <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
                    <div class="flex justify-between"><span>Unit</span><strong class="text-slate-900">${escapeHtml(unit ? unit.name : '-')}</strong></div>
                    <div class="flex justify-between"><span>Tarif × Durasi</span><span class="font-mono">${formatRp(unit ? unit.daily_rate : 0)} × ${days} hr</span></div>
                    <div class="flex justify-between"><span>Tarif Denda Telat</span><span class="font-mono text-amber-700">${formatRp(unit ? unit.late_fee_per_hour : 25000)}/jam</span></div>
                    <div class="pt-2 border-t border-slate-200 flex justify-between items-center">
                      <span class="text-sm font-bold text-slate-900">Total Biaya Sewa</span>
                      <span class="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">${formatRp(rentalTotal)}</span>
                    </div>
                  </div>

                  <div class="grid grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Status Awal</label>
                      <select name="status" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white">
                        <option value="Disewa">Langsung Diambil (Disewa)</option>
                        <option value="Booking">Booking Jadwal</option>
                      </select>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Bayar</label>
                      <select name="method" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white">
                        <option value="Tunai">Tunai</option>
                        <option value="QRIS">QRIS Dinamis 0%</option>
                        <option value="Transfer">Transfer Bank</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Kondisi Awal Unit / Catatan</label>
                    <input type="text" name="condition_note" value="Unit bersih, lengkap, bensin/baterai penuh" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs" />
                  </div>

                  <button type="submit" ${readOnly || conflict || isMaintenance || !unit ? 'disabled' : ''} class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50">
                    <i data-lucide="key-round" class="w-4 h-4"></i>
                    Buat Kontrak & Cetak Nota
                  </button>
                </div>
              </div>
            </form>
          </div>
        `;

        refreshIcons();

        const uSel = document.getElementById('rt-unit-sel');
        if (uSel) uSel.addEventListener('change', (e) => { unitId = e.target.value; draw(); });
        const sIn = document.getElementById('rt-start-date');
        if (sIn) sIn.addEventListener('change', (e) => { startDate = e.target.value || startDefault; draw(); });
        const eIn = document.getElementById('rt-end-date');
        if (eIn) eIn.addEventListener('change', (e) => { endDate = e.target.value || endDefault; draw(); });

        const form = document.getElementById('rt-new-form');
        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (readOnly || conflict || isMaintenance || !unit) return;
            const fd = new FormData(form);
            const method = String(fd.get('method') || 'Tunai');
            const status = String(fd.get('status') || 'Disewa');
            const deposit = Math.max(0, Number(fd.get('deposit') || 0));
            const code = 'RNT-' + String(Date.now()).slice(-5);

            const commit = () => {
              const newRental = {
                id: 'rnt-' + Date.now(),
                code,
                date: todayISO(),
                unit_id: unit.id,
                unit_name: unit.name,
                unit_code: unit.code,
                category: unit.category,
                daily_rate: Number(unit.daily_rate || 0),
                late_fee_per_hour: Number(unit.late_fee_per_hour || 25000),
                start_date: startDate,
                end_date: endDate,
                end_time: String(fd.get('end_time') || '18:00'),
                days,
                customer_name: String(fd.get('customer_name') || '').trim(),
                customer_wa: normalizePhone(fd.get('customer_wa') || ''),
                collateral: String(fd.get('collateral') || 'E-KTP Asli').trim(),
                deposit,
                total: rentalTotal,
                paid: rentalTotal,
                late_hours: 0,
                late_fee: 0,
                damage_fee: 0,
                method,
                status,
                condition_note: String(fd.get('condition_note') || '').trim(),
                returned_at: '',
              };

              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.rentals.unshift(newRental);
                t.cashflow.unshift({
                  id: 'cf-' + Date.now(),
                  date: todayISO(),
                  type: 'in',
                  category: 'Pendapatan Sewa',
                  desc: `${code} · ${unit.name} (${days} hr) — ${newRental.customer_name} [${method}]`,
                  amount: rentalTotal,
                });
              });

              UI.toast(`Kontrak sewa ${code} berhasil diterbitkan.`, 'success');
              this.openContractReceipt(API.getTenant(tenant.id), newRental);
              if (typeof onMutate === 'function') onMutate();
            };

            if (method === 'QRIS') {
              UI.openDynamicQrisModal({
                title: `QRIS Sewa ${unit.name}`,
                subtitle: `${code} · ${days} hari`,
                amount: rentalTotal,
                qrisStatic: tenant.settings && tenant.settings.qris_static,
                onConfirm: commit,
              });
            } else {
              commit();
            }
          });
        }
      };

      draw();
    },

    /* ---------------- 3. TRACKING UNIT KELUAR & PENGEMBALIAN ---------------- */
    renderTransaksiView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      let filter = 'aktif';

      const draw = () => {
        const list = data.rentals.filter((r) => {
          if (filter === 'aktif') return r.status === 'Disewa' || r.status === 'Booking';
          if (filter === 'telat') return this.isOverdue(r);
          if (filter === 'Selesai') return r.status === 'Selesai';
          return true;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Tracking Unit Keluar & Pengembalian</h1>
              <p class="text-xs text-slate-500 mt-0.5">Pantau jatuh tempo pengembalian, kirim pengingat WA, dan proses pengembalian dengan hitung denda telat otomatis.</p>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${[
                { id: 'aktif', label: `Aktif / Booking (${data.rentals.filter((r) => r.status === 'Disewa' || r.status === 'Booking').length})` },
                { id: 'telat', label: `Telat Kembali (${data.rentals.filter((r) => this.isOverdue(r)).length})` },
                { id: 'Selesai', label: `Selesai (${data.rentals.filter((r) => r.status === 'Selesai').length})` },
                { id: 'all', label: `Semua (${data.rentals.length})` },
              ]
                .map(
                  (f) => `
                    <button type="button" data-rt-filter="${f.id}" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      filter === f.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }">${escapeHtml(f.label)}</button>
                  `
                )
                .join('')}
            </div>

            <div class="grid md:grid-cols-2 gap-4">
              ${
                list.length === 0
                  ? '<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Tidak ada kontrak sewa pada filter ini.</div>'
                  : list
                      .map((r) => {
                        const overdue = this.isOverdue(r);
                        const lateHrs = overdue ? this.calcLateHours(r) : Number(r.late_hours || 0);
                        const estLateFee = overdue ? lateHrs * Number(r.late_fee_per_hour || 25000) : Number(r.late_fee || 0);
                        return `
                          <div class="bg-white rounded-2xl border ${overdue ? 'border-rose-300' : 'border-slate-200'} p-4 space-y-3">
                            <div class="flex items-start justify-between gap-2">
                              <div>
                                <div class="flex items-center gap-2 flex-wrap">
                                  <span class="font-mono text-xs font-extrabold bg-slate-100 text-slate-900 px-2 py-0.5 rounded">${escapeHtml(r.code)}</span>
                                  <span class="text-sm font-bold text-slate-900">${escapeHtml(r.unit_name)}</span>
                                </div>
                                <div class="text-xs text-slate-500 mt-1">
                                  Penyewa: <strong class="text-slate-700">${escapeHtml(r.customer_name)}</strong> · Jaminan: ${escapeHtml(r.collateral)}
                                </div>
                              </div>
                              <span class="text-xs font-bold shrink-0 ${
                                overdue ? 'text-rose-600' : r.status === 'Selesai' ? 'text-emerald-700' : 'text-cyan-700'
                              }">${overdue ? `TELAT ${lateHrs} JAM` : escapeHtml(r.status)}</span>
                            </div>

                            <div class="text-xs bg-slate-50 border border-slate-100 rounded-xl p-2.5 space-y-1 text-slate-700">
                              <div>Jadwal: <strong>${formatDateID(r.start_date)}</strong> s/d <strong>${formatDateID(r.end_date)} ${escapeHtml(r.end_time || '')}</strong> (${r.days} hr)</div>
                              <div class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px]">
                                <span>Sewa: <strong>${formatRp(r.total)}</strong></span>
                                <span>Deposit: <strong>${formatRp(r.deposit || 0)}</strong></span>
                                ${estLateFee > 0 ? `<span class="text-rose-600 font-bold">Denda: ${formatRp(estLateFee)}</span>` : ''}
                              </div>
                            </div>

                            <div class="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                              <div class="flex items-center gap-1.5">
                                <button type="button" data-rt-print="${r.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Kontrak
                                </button>
                                ${
                                  r.customer_wa
                                    ? `<button type="button" data-rt-wa="${r.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                        <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                                      </button>`
                                    : ''
                                }
                              </div>
                              <div class="flex items-center gap-1.5">
                                ${
                                  !readOnly && r.status === 'Booking'
                                    ? `<button type="button" data-rt-handover="${r.id}" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-bold hover:bg-cyan-700">Serahkan Unit</button>`
                                    : ''
                                }
                                ${
                                  !readOnly && r.status === 'Disewa'
                                    ? `<button type="button" data-rt-ret="${r.id}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">Proses Pengembalian</button>`
                                    : ''
                                }
                              </div>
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

        container.querySelectorAll('[data-rt-filter]').forEach((btn) => {
          btn.addEventListener('click', () => { filter = btn.getAttribute('data-rt-filter'); draw(); });
        });
        container.querySelectorAll('[data-rt-print]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const r = data.rentals.find((x) => x.id === btn.getAttribute('data-rt-print'));
            if (r) this.openContractReceipt(tenant, r);
          });
        });
        container.querySelectorAll('[data-rt-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const r = data.rentals.find((x) => x.id === btn.getAttribute('data-rt-wa'));
            if (r) this.sendWaReminder(tenant, r);
          });
        });
        container.querySelectorAll('[data-rt-handover]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-rt-handover');
            API.updateTenant(tenant.id, (t) => {
              const target = (t.data.rentals || []).find((x) => x.id === id);
              if (target) target.status = 'Disewa';
            });
            UI.toast('Unit diserahkan ke penyewa (status Disewa).', 'success');
            if (typeof onMutate === 'function') onMutate();
          });
        });
        container.querySelectorAll('[data-rt-ret]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const r = data.rentals.find((x) => x.id === btn.getAttribute('data-rt-ret'));
            if (r) this.openReturnModal(tenant, r, onMutate);
          });
        });
      };

      draw();
    },

    openReturnModal(tenant, rental, onMutate) {
      const autoLateHours = this.calcLateHours(rental);
      const ratePerHour = Number(rental.late_fee_per_hour || 25000);
      const deposit = Number(rental.deposit || 0);

      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">Pengembalian Unit ${escapeHtml(rental.code)}</h3>
              <p class="text-xs text-slate-500">${escapeHtml(rental.unit_name)} · ${escapeHtml(rental.customer_name)}</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="rt-return-form" class="p-5 space-y-4">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Terlambat</label>
                <input type="number" id="rt-late-hrs" name="late_hours" min="0" value="${autoLateHours}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                <div class="text-[11px] text-slate-400 mt-0.5">${formatRp(ratePerHour)} / jam</div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya BBM / Kerusakan (Rp)</label>
                <input type="number" id="rt-dmg-fee" name="damage_fee" min="0" step="10000" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
              </div>
            </div>

            <div id="rt-settlement-box" class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs"></div>

            <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">
              Selesaikan Pengembalian & Bebaskan Unit
            </button>
          </form>
        </div>
      `);

      const updateSummary = () => {
        const hrs = Math.max(0, Number(document.getElementById('rt-late-hrs')?.value || 0));
        const dmg = Math.max(0, Number(document.getElementById('rt-dmg-fee')?.value || 0));
        const lateFee = hrs * ratePerHour;
        const totalExtra = lateFee + dmg;
        const refundDeposit = Math.max(0, deposit - totalExtra);
        const stillOwed = Math.max(0, totalExtra - deposit);
        const box = document.getElementById('rt-settlement-box');
        if (box) {
          box.innerHTML = `
            <div class="flex justify-between"><span>Denda Keterlambatan (${hrs} jam)</span><strong class="font-mono">${formatRp(lateFee)}</strong></div>
            <div class="flex justify-between"><span>Biaya Tambahan / BBM</span><strong class="font-mono">${formatRp(dmg)}</strong></div>
            <div class="flex justify-between"><span>Deposit Ditahan</span><strong class="font-mono">${formatRp(deposit)}</strong></div>
            <div class="pt-1.5 border-t border-slate-200 flex justify-between font-bold ${stillOwed > 0 ? 'text-rose-600' : 'text-emerald-700'}">
              <span>${stillOwed > 0 ? 'Penyewa Wajib Tambah Bayar' : 'Sisa Deposit Dikembalikan'}</span>
              <span class="font-mono">${formatRp(stillOwed > 0 ? stillOwed : refundDeposit)}</span>
            </div>
          `;
        }
      };

      updateSummary();
      document.getElementById('rt-late-hrs')?.addEventListener('input', updateSummary);
      document.getElementById('rt-dmg-fee')?.addEventListener('input', updateSummary);

      const f = document.getElementById('rt-return-form');
      if (f) {
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(f);
          const hrs = Math.max(0, Number(fd.get('late_hours') || 0));
          const dmg = Math.max(0, Number(fd.get('damage_fee') || 0));
          const lateFee = hrs * ratePerHour;
          const totalExtra = lateFee + dmg;

          API.updateTenant(tenant.id, (t) => {
            const target = (t.data.rentals || []).find((x) => x.id === rental.id);
            if (!target) return;
            target.status = 'Selesai';
            target.late_hours = hrs;
            target.late_fee = lateFee;
            target.damage_fee = dmg;
            target.returned_at = todayISO();
            if (totalExtra > 0) {
              t.cashflow.unshift({
                id: 'cf-' + Date.now(),
                date: todayISO(),
                type: 'in',
                category: 'Denda & Biaya Pengembalian',
                desc: `${target.code} · ${target.unit_name} (Telat ${hrs} jam + tambahan)`,
                amount: totalExtra,
              });
            }
          });
          UI.closeModal();
          UI.toast(`Unit ${rental.unit_name} kembali dan tersedia untuk disewakan lagi.`, 'success');
          if (typeof onMutate === 'function') onMutate();
        });
      }
    },

    /* ---------------- 4. KATALOG ASET UNIT & ROI ---------------- */
    renderUnitView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const rentedUnitIds = new Set(data.rentals.filter((r) => r.status === 'Disewa').map((r) => r.unit_id));

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Katalog Aset Unit & Laporan ROI</h1>
              <p class="text-xs text-slate-500 mt-0.5">Pantau status ketersediaan dan total pendapatan masing-masing kendaraan/kamera/alat sewa Anda.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="rt-add-unit" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                    <i data-lucide="plus" class="w-4 h-4"></i> Tambah Unit Aset
                  </button>`
                : ''
            }
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th class="px-5 py-3">Unit & Kode/Plat</th>
                    <th class="px-4 py-3">Kategori</th>
                    <th class="px-4 py-3 text-right">Tarif / Hari</th>
                    <th class="px-4 py-3 text-right">Denda / Jam</th>
                    <th class="px-4 py-3 text-right">Total Omzet Unit</th>
                    <th class="px-4 py-3">Status</th>
                    <th class="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${data.units
                    .map((u) => {
                      const uRentals = data.rentals.filter((r) => r.unit_id === u.id && r.status !== 'Batal');
                      const totalRev = uRentals.reduce((s, r) => s + Number(r.total || 0) + Number(r.late_fee || 0), 0);
                      const statusLabel = u.status === 'Servis' ? 'Servis' : rentedUnitIds.has(u.id) ? 'Disewa' : 'Tersedia';
                      const statusCls =
                        statusLabel === 'Tersedia' ? 'text-emerald-700' : statusLabel === 'Disewa' ? 'text-cyan-700' : 'text-amber-700';
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-5 py-3">
                            <div class="font-bold text-slate-900">${escapeHtml(u.name)}</div>
                            <div class="font-mono text-[11px] text-slate-500">${escapeHtml(u.code)} · ${uRentals.length}x disewa</div>
                          </td>
                          <td class="px-4 py-3 text-slate-600">${escapeHtml(u.category)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums font-semibold">${formatRp(u.daily_rate)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums text-slate-500">${formatRp(u.late_fee_per_hour)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700">${formatRp(totalRev)}</td>
                          <td class="px-4 py-3 font-bold ${statusCls}">${statusLabel}</td>
                          <td class="px-5 py-3 text-right">
                            ${
                              !readOnly && statusLabel !== 'Disewa'
                                ? `<button type="button" data-rt-toggle-maint="${u.id}" class="text-cyan-700 font-bold hover:underline">
                                    ${u.status === 'Servis' ? 'Set Tersedia' : 'Mode Servis'}
                                  </button>`
                                : '<span class="text-slate-400">-</span>'
                            }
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

      const addBtn = document.getElementById('rt-add-unit');
      if (addBtn) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Unit Aset Sewa</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="rt-unit-form" class="p-5 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Unit *</label>
                  <input type="text" name="name" required placeholder="contoh: Honda Brio RS AT / Sony A7 IV Kit" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Plat / Kode Aset *</label>
                    <input type="text" name="code" required placeholder="B 2290 KLA / CAM-02" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
                    <select name="category" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                      <option value="Mobil">Mobil</option>
                      <option value="Motor">Motor</option>
                      <option value="Kamera & Lensa">Kamera & Lensa</option>
                      <option value="Alat Pesta / Outdoor">Alat Pesta / Outdoor</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif / Hari (Rp)</label>
                    <input type="number" name="daily_rate" required min="10000" value="350000" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Denda Telat / Jam</label>
                    <input type="number" name="late_fee_per_hour" required min="0" value="35000" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                </div>
                <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Simpan Unit</button>
              </form>
            </div>
          `);
          const f = document.getElementById('rt-unit-form');
          if (f) {
            f.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(f);
              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.units.push({
                  id: 'unt-' + Date.now(),
                  code: String(fd.get('code') || '').toUpperCase().trim(),
                  name: String(fd.get('name') || '').trim(),
                  category: String(fd.get('category') || 'Mobil'),
                  daily_rate: Math.max(0, Number(fd.get('daily_rate') || 0)),
                  late_fee_per_hour: Math.max(0, Number(fd.get('late_fee_per_hour') || 0)),
                  default_deposit: 250000,
                  status: 'Tersedia',
                });
              });
              UI.closeModal();
              UI.toast('Unit aset baru ditambahkan.', 'success');
              if (typeof onMutate === 'function') onMutate();
            });
          }
        });
      }

      container.querySelectorAll('[data-rt-toggle-maint]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-rt-toggle-maint');
          API.updateTenant(tenant.id, (t) => {
            const u = (t.data.units || []).find((x) => x.id === id);
            if (u) u.status = u.status === 'Servis' ? 'Tersedia' : 'Servis';
          });
          UI.toast('Status perawatan unit diperbarui.', 'info');
          if (typeof onMutate === 'function') onMutate();
        });
      });
    },

    sendWaReminder(tenant, rental) {
      const overdue = this.isOverdue(rental);
      const lateHrs = overdue ? this.calcLateHours(rental) : 0;
      const msg = overdue
        ? `Halo Kak *${rental.customer_name}*, masa sewa *${rental.unit_name}* (${rental.code}) di *${tenant.name}* telah melewati batas kembali (${formatDateID(rental.end_date)} ${rental.end_time}, telat ~${lateHrs} jam). Mohon konfirmasi pengembalian atau perpanjangan sewa ya Kak.`
        : `Halo Kak *${rental.customer_name}*, pengingat ramah dari *${tenant.name}* untuk kontrak sewa *${rental.code}* (*${rental.unit_name}*). Jadwal pengembalian: *${formatDateID(rental.end_date)} pukul ${rental.end_time}*. Terima kasih!`;
      UI.openWaModal({ phone: rental.customer_wa, title: `Pengingat WA ${rental.code}`, message: msg });
    },

    openContractReceipt(tenant, r) {
      UI.openPrintPreview({
        tenant,
        defaultPaper: '58mm',
        title: `Kontrak Sewa ${r.code}`,
        html58: `
          <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px]">NOTA KONTRAK SEWA UNIT</div>
          </div>
          <div class="space-y-0.5 text-[11px] mb-2">
            <div>No. Sewa: <strong>${escapeHtml(r.code)}</strong></div>
            <div>Penyewa : ${escapeHtml(r.customer_name)}</div>
            <div>Unit    : ${escapeHtml(r.unit_name)} (${escapeHtml(r.unit_code)})</div>
            <div>Ambil   : ${formatDateID(r.start_date)}</div>
            <div>Kembali : ${formatDateID(r.end_date)} ${escapeHtml(r.end_time || '')}</div>
            <div>Durasi  : ${r.days} hari</div>
            <div>Jaminan : ${escapeHtml(r.collateral)}</div>
          </div>
          <div class="border-t border-dashed border-slate-400 pt-2 space-y-1 text-[11px]">
            <div class="flex justify-between font-bold"><span>BIAYA SEWA</span><span>${formatRp(r.total)}</span></div>
            <div class="flex justify-between"><span>Deposit Ditahan</span><span>${formatRp(r.deposit || 0)}</span></div>
            <div class="flex justify-between"><span>Denda Telat</span><span>${formatRp(r.late_fee_per_hour)}/jam</span></div>
          </div>
          <div class="text-center text-[10px] mt-3 pt-2 border-t border-dashed border-slate-400">
            Deposit dikembalikan penuh jika unit kembali tepat waktu & aman.
          </div>
        `,
      });
    },
  };

  global.AppRental = AppRental;
})(window);
