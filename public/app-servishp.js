/* ==========================================================================
   mdigi.my.id — app-servishp.js
   Modul Lengkap: MDIGI SERVIS HP, LAPTOP & ELEKTRONIK (app_type: 'servishp')
   - Dashboard Servis & Grafik Analitik Owner otomatis
   - Terima Servis Baru (Merk/Tipe, IMEI/SN, Keluhan, Kelengkapan, DP,
     Estimasi Biaya, Garansi 7/30/90 Hari + Cetak Tanda Terima 58mm/A5)
   - Papan Progres 5 Tahap (Cek → Konfirmasi Biaya WA → Pengerjaan →
     Siap Ambil → Selesai & Garansi) + Kalkulator Laba Bersih Otomatis
     (Biaya Servis - Modal Sparepart - Komisi Teknisi)
   - Manajemen Stok Sparepart (LCD, Baterai, IC, SSD) & Komisi Teknisi
   - Arus Kas (BKU) & Pengaturan Konter Servis
   ========================================================================== */

(function (global) {
  'use strict';

  const STAGES = ['Cek Kerusakan', 'Konfirmasi Biaya', 'Pengerjaan', 'Siap Ambil', 'Selesai'];

  const AppServisHp = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Servis', icon: 'layout-dashboard' },
        { id: 'terima', label: 'Terima Servis', icon: 'smartphone' },
        { id: 'progres', label: 'Progres & Garansi', icon: 'wrench' },
        { id: 'sparepart', label: 'Stok Sparepart', icon: 'cpu' },
        { id: 'teknisi', label: 'Teknisi & Komisi', icon: 'user-cog' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('servishp', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      if (!Array.isArray(tenant.data.technicians)) tenant.data.technicians = [];
      if (!Array.isArray(tenant.data.parts)) tenant.data.parts = [];
      if (!Array.isArray(tenant.data.tickets)) tenant.data.tickets = [];
      if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
      return tenant.data;
    },

    calcNetProfit(ticket) {
      const rev = Number(ticket.final_cost || ticket.estimated_cost || 0);
      const partCost = Number(ticket.part_cost || 0);
      const techComm = Number(ticket.tech_commission || 0);
      return rev - partCost - techComm;
    },

    calcWarrantyDaysLeft(ticket) {
      if (!ticket || !ticket.warranty_until) return 0;
      const diff = new Date(ticket.warranty_until + 'T23:59:59').getTime() - Date.now();
      return Math.ceil(diff / 86400000);
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('servishp', role, 'can_edit', tenant);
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
      if (tab === 'terima') {
        this.renderTerimaView(container, tenant, { readOnly, onMutate, onNavigate });
        return;
      }
      if (tab === 'progres') {
        this.renderProgresView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'sparepart') {
        this.renderSparepartView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'teknisi') {
        this.renderTeknisiView(container, tenant, { readOnly, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, onMutate, onNavigate });
    },

    renderDashboard(container, tenant, { readOnly, onNavigate }) {
      const data = this.ensureData(tenant);
      const curMonth = currentMonthISO();
      const tickets = data.tickets.filter((x) => !x.voided);

      const activeTickets = tickets.filter((x) => x.stage !== 'Selesai');
      const waitingConfirm = tickets.filter((x) => x.stage === 'Konfirmasi Biaya');
      const readyPickup = tickets.filter((x) => x.stage === 'Siap Ambil');
      const lowParts = data.parts.filter((p) => Number(p.stock || 0) <= 3);
      const completedMonth = tickets.filter((x) => x.stage === 'Selesai' && String(x.completed_at || x.date || '').startsWith(curMonth));
      const netProfitMonth = completedMonth.reduce((s, x) => s + this.calcNetProfit(x), 0);

      const totalIn = tenant.cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalOut = tenant.cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
      const saldoKas = totalIn - totalOut;
      const pendingComm = tickets
        .filter((x) => x.stage === 'Selesai' && !x.commission_paid && Number(x.tech_commission || 0) > 0)
        .reduce((s, x) => s + Number(x.tech_commission || 0), 0);

      const rowsHtml =
        activeTickets.length === 0
          ? ''
          : activeTickets
              .slice(0, 6)
              .map((tk) => {
                const net = this.calcNetProfit(tk);
                return `
                  <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold bg-slate-100 text-slate-900 px-2 py-0.5 rounded">${escapeHtml(tk.ticket_no)}</span>
                        <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(tk.device_model)}</span>
                        <span class="text-xs font-semibold ${tk.stage === 'Siap Ambil' ? 'text-emerald-700' : tk.stage === 'Konfirmasi Biaya' ? 'text-amber-700' : 'text-cyan-700'}">· ${escapeHtml(tk.stage)}</span>
                      </div>
                      <div class="text-xs text-slate-500 mt-0.5 truncate">
                        ${escapeHtml(tk.customer_name)} · Keluhan: ${escapeHtml(tk.issue)} · Est. Laba: <span class="font-mono ${net < 0 ? 'text-rose-600 font-bold' : 'text-emerald-700'}">${formatSignedRp(net)}</span>
                      </div>
                    </div>
                    <div class="shrink-0 flex items-center gap-2">
                      ${
                        tk.customer_wa
                          ? `<button type="button" data-sh-wa="${tk.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                            </button>`
                          : ''
                      }
                    </div>
                  </div>
                `;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Servis Center — ${tenant.name}`,
        subtitle: `${activeTickets.length} unit di meja teknisi · ${data.technicians.length} teknisi · ${data.parts.length} SKU sparepart`,
        primaryAction: !readOnly ? { id: 'sh-go-terima', label: 'Terima Unit Servis', icon: 'plus', tab: 'terima' } : null,
        secondaryAction: { id: 'sh-go-progres', label: 'Papan Progres & Garansi', icon: 'wrench', tab: 'progres' },
        todoTitle: 'Meja Kerja Teknisi Hari Ini',
        todos: [
          { label: 'Unit Aktif', value: activeTickets.length, tone: 'cyan', tab: 'progres', hint: `${readyPickup.length} siap diambil` },
          { label: 'Tunggu ACC Biaya', value: waitingConfirm.length, tone: waitingConfirm.length > 0 ? 'amber' : 'emerald', tab: 'progres', hint: 'Konfirmasi WA pelanggan' },
          { label: 'Sparepart Menipis', value: lowParts.length, tone: lowParts.length > 0 ? 'rose' : 'emerald', tab: 'sparepart', hint: 'Stok ≤ 3 pcs' },
          { label: 'Garansi Aktif', value: tickets.filter((x) => this.calcWarrantyDaysLeft(x) > 0).length, tone: 'neutral', tab: 'progres', hint: 'Terpantau otomatis' },
        ],
        shortcuts: !readOnly
          ? [
              { label: 'Terima Servis', sub: 'IMEI, kelengkapan & DP', icon: 'smartphone', tab: 'terima', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Progres & Garansi', sub: 'Update & WA konfirmasi', icon: 'wrench', tab: 'progres', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Stok Sparepart', sub: 'LCD, baterai & modal', icon: 'cpu', tab: 'sparepart', accent: 'bg-amber-50 text-amber-700' },
              { label: 'Komisi Teknisi', sub: 'Hitung bagi hasil', icon: 'user-cog', tab: 'teknisi', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [],
        kpis: [
          { label: netProfitMonth < 0 ? 'Rugi Servis Bln Ini' : 'Laba Bersih Servis', value: formatSignedRp(netProfitMonth), tone: netProfitMonth < 0 ? 'rose' : 'emerald', sub: `${completedMonth.length} unit selesai` },
          { label: 'Saldo Kas (BKU)', value: formatSignedRp(saldoKas), tone: saldoKas < 0 ? 'rose' : 'default', sub: `Masuk ${formatRp(totalIn)}` },
          { label: 'Komisi Pending', value: formatRp(pendingComm), tone: pendingComm > 0 ? 'amber' : 'default', sub: 'Menunggu cairkan' },
          { label: 'Siap Diambil', value: `${readyPickup.length} Unit`, tone: 'emerald', sub: 'Kabari via WhatsApp' },
        ],
        listSection: {
          title: 'Unit Servis Dalam Proses',
          subtitle: `${activeTickets.length} tiket aktif`,
          actionLabel: 'Buka Papan Progres',
          actionTab: 'progres',
          emptyText: 'Tidak ada unit dalam antrean perbaikan.',
          rowsHtml,
        },
        tenant,
        onNavigate,
      });

      container.querySelectorAll('[data-sh-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tk = data.tickets.find((x) => x.id === btn.getAttribute('data-sh-wa'));
          if (tk) this.sendWaUpdate(tenant, tk);
        });
      });
    },

    renderTerimaView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      container.innerHTML = `
        <div class="space-y-5">
          <div>
            <h1 class="font-display font-extrabold text-xl text-slate-900">Terima Servis HP, Laptop & Elektronik</h1>
            <p class="text-xs text-slate-500 mt-0.5">Catat IMEI/Serial, kelengkapan & keluhan agar terhindar dari komplain unit tertukar. Langsung cetak tanda terima 58mm/A5.</p>
          </div>
          <form id="sh-intake-form" class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 max-w-4xl">
            <div class="grid sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pelanggan *</label>
                <input type="text" name="customer_name" required placeholder="Nama pemilik unit" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp *</label>
                <input type="text" name="customer_wa" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori Perangkat</label>
                <select name="category" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
                  <option value="Smartphone">Smartphone / HP</option>
                  <option value="Laptop">Laptop / MacBook</option>
                  <option value="Tablet">Tablet / iPad</option>
                  <option value="Elektronik">TV / Printer / Elektronik Lain</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Merk & Tipe Perangkat *</label>
                <input type="text" name="device_model" required placeholder="contoh: iPhone 13 Pro / Asus ROG G14" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">IMEI / Serial Number</label>
                <input type="text" name="serial_no" placeholder="Opsional untuk keamanan unit" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kelengkapan Unit</label>
                <input type="text" name="accessories" value="Unit Saja (Tanpa SIM/Charger)" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div class="sm:col-span-2">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Keluhan / Kerusakan *</label>
                <input type="text" name="issue" required placeholder="contoh: LCD retak bergaris, baterai kembung, mati total kena air" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Teknisi Penanggung Jawab</label>
                <select name="tech_id" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
                  ${data.technicians.map((tc) => `<option value="${escapeHtml(tc.id)}">${escapeHtml(tc.name)} (Komisi ${tc.comm_pct}%)</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Masa Garansi Servis</label>
                <select name="warranty_days" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
                  <option value="30">30 Hari (Standar)</option>
                  <option value="14">14 Hari</option>
                  <option value="7">7 Hari</option>
                  <option value="90">90 Hari (Premium)</option>
                  <option value="0">Tanpa Garansi (Unit Kena Air/Mati Total)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Estimasi Biaya Servis (Rp)</label>
                <input type="number" name="estimated_cost" min="0" step="5000" value="250000" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Uang Muka / DP (Rp)</label>
                <input type="number" name="dp_amount" min="0" step="5000" value="0" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm" />
              </div>
            </div>
            <div class="flex justify-end pt-2 border-t border-slate-100">
              <button type="submit" ${readOnly ? 'disabled' : ''} class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50">
                <i data-lucide="file-check" class="w-4 h-4"></i> Buat Tiket & Cetak Tanda Terima
              </button>
            </div>
          </form>
        </div>
      `;
      refreshIcons();

      const form = document.getElementById('sh-intake-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          if (readOnly) return;
          const fd = new FormData(form);
          const tech = data.technicians.find((x) => x.id === fd.get('tech_id')) || data.technicians[0] || null;
          const est = Math.max(0, Number(fd.get('estimated_cost') || 0));
          const dp = Math.min(est || 99999999, Math.max(0, Number(fd.get('dp_amount') || 0)));
          const ticketNo = 'SRV-' + String(Date.now()).slice(-5);

          const ticket = {
            id: 'srv-' + Date.now(),
            ticket_no: ticketNo,
            date: todayISO(),
            customer_name: String(fd.get('customer_name') || '').trim(),
            customer_wa: normalizePhone(fd.get('customer_wa') || ''),
            category: String(fd.get('category') || 'Smartphone'),
            device_model: String(fd.get('device_model') || '').trim(),
            serial_no: String(fd.get('serial_no') || '-').trim(),
            accessories: String(fd.get('accessories') || 'Unit Saja').trim(),
            issue: String(fd.get('issue') || '').trim(),
            tech_id: tech ? tech.id : '',
            tech_name: tech ? tech.name : '-',
            tech_comm_pct: tech ? Number(tech.comm_pct || 0) : 0,
            estimated_cost: est,
            final_cost: est,
            part_id: '',
            part_name: '',
            part_cost: 0,
            tech_commission: 0,
            commission_paid: false,
            dp_amount: dp,
            paid: dp,
            method: dp > 0 ? 'Tunai' : 'Belum Bayar',
            stage: 'Cek Kerusakan',
            warranty_days: Math.max(0, Number(fd.get('warranty_days') || 30)),
            warranty_until: '',
            completed_at: '',
          };

          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            t.data.tickets.unshift(ticket);
            if (dp > 0) {
              t.cashflow.unshift({
                id: 'cf-' + Date.now(),
                date: todayISO(),
                type: 'in',
                category: 'DP Servis Elektronik',
                desc: `DP ${ticketNo} · ${ticket.device_model} (${ticket.customer_name})`,
                amount: dp,
              });
            }
          });
          UI.toast(`Tiket ${ticketNo} berhasil dibuat.`, 'success');
          this.openTicketReceipt(API.getTenant(tenant.id), ticket);
          if (typeof onMutate === 'function') onMutate();
        });
      }
    },

    renderProgresView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      let filter = 'aktif';
      let searchQ = '';

      const draw = () => {
        const tickets = data.tickets.filter((x) => !x.voided);
        const list = tickets.filter((tk) => {
          if (filter === 'aktif' && tk.stage === 'Selesai') return false;
          if (filter === 'garansi' && this.calcWarrantyDaysLeft(tk) <= 0) return false;
          if (STAGES.includes(filter) && tk.stage !== filter) return false;
          if (searchQ) {
            const hay = `${tk.ticket_no} ${tk.device_model} ${tk.serial_no} ${tk.customer_name} ${tk.issue}`.toLowerCase();
            if (!hay.includes(searchQ)) return false;
          }
          return true;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Papan Progres Teknisi & Garansi</h1>
                <p class="text-xs text-slate-500 mt-0.5">Kelola diagnosa, pasang sparepart, kirim konfirmasi biaya via WA, hitung laba bersih & pantau masa garansi.</p>
              </div>
              <input type="search" id="sh-search" value="${escapeHtml(searchQ)}" placeholder="Cari tiket / IMEI / tipe HP..." class="px-3.5 py-2 rounded-xl border border-slate-300 text-xs w-full sm:w-64" />
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${[
                { id: 'aktif', label: `Dalam Proses (${tickets.filter((t) => t.stage !== 'Selesai').length})` },
                ...STAGES.map((st) => ({ id: st, label: `${st} (${tickets.filter((t) => t.stage === st).length})` })),
                { id: 'garansi', label: `Garansi Aktif (${tickets.filter((t) => this.calcWarrantyDaysLeft(t) > 0).length})` },
              ]
                .map(
                  (f) => `
                    <button type="button" data-sh-filter="${escapeHtml(f.id)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      filter === f.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }">${escapeHtml(f.label)}</button>
                  `
                )
                .join('')}
            </div>

            <div class="grid md:grid-cols-2 gap-4">
              ${
                list.length === 0
                  ? '<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Tidak ada tiket servis pada filter ini.</div>'
                  : list
                      .map((tk) => {
                        const finalCost = Number(tk.final_cost || tk.estimated_cost || 0);
                        const sisa = Math.max(0, finalCost - Number(tk.paid || 0));
                        const netProfit = this.calcNetProfit(tk);
                        const wLeft = this.calcWarrantyDaysLeft(tk);
                        return `
                          <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div class="flex items-start justify-between gap-2">
                              <div>
                                <div class="flex items-center gap-2 flex-wrap">
                                  <span class="font-mono text-xs font-extrabold bg-slate-100 text-slate-900 px-2 py-0.5 rounded">${escapeHtml(tk.ticket_no)}</span>
                                  <span class="text-sm font-bold text-slate-900">${escapeHtml(tk.device_model)}</span>
                                </div>
                                <div class="text-xs text-slate-500 mt-1">
                                  ${escapeHtml(tk.customer_name)} · Teknisi: <strong class="text-slate-700">${escapeHtml(tk.tech_name)}</strong> · SN/IMEI: ${escapeHtml(tk.serial_no || '-')}
                                </div>
                              </div>
                              <span class="text-xs font-bold shrink-0 ${
                                tk.stage === 'Selesai' ? 'text-emerald-700' : tk.stage === 'Konfirmasi Biaya' ? 'text-amber-700' : 'text-cyan-700'
                              }">${escapeHtml(tk.stage)}</span>
                            </div>

                            <div class="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-xl p-2.5 space-y-1">
                              <div><strong>Keluhan:</strong> ${escapeHtml(tk.issue)}</div>
                              <div><strong>Sparepart:</strong> ${escapeHtml(tk.part_name || 'Belum ada part terpasang')} ${Number(tk.part_cost || 0) > 0 ? `(Modal ${formatRp(tk.part_cost)})` : ''}</div>
                              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] font-mono">
                                <span>Biaya: <strong>${formatRp(finalCost)}</strong></span>
                                <span>DP/Bayar: <strong>${formatRp(tk.paid || 0)}</strong></span>
                                <span class="${netProfit < 0 ? 'text-rose-600 font-bold' : 'text-emerald-700 font-bold'}">Laba: ${formatSignedRp(netProfit)}</span>
                              </div>
                            </div>

                            ${
                              tk.warranty_until
                                ? `<div class="text-xs font-semibold ${wLeft > 0 ? 'text-emerald-700' : 'text-slate-500'}">
                                    Garansi ${tk.warranty_days} hari s/d ${formatDateID(tk.warranty_until)} ${wLeft > 0 ? `(Sisa ${wLeft} hari)` : '(Masa garansi habis)'}
                                  </div>`
                                : ''
                            }

                            <div class="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                              <div class="flex items-center gap-1.5">
                                <button type="button" data-sh-print="${tk.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Nota
                                </button>
                                ${
                                  tk.customer_wa
                                    ? `<button type="button" data-sh-wa="${tk.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                        <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                                      </button>`
                                    : ''
                                }
                              </div>
                              <div class="flex items-center gap-1.5">
                                ${
                                  !readOnly && tk.stage !== 'Selesai'
                                    ? `<button type="button" data-sh-edit="${tk.id}" class="px-2.5 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs font-bold hover:bg-cyan-100">
                                        Update & Part
                                      </button>
                                      <button type="button" data-sh-finish="${tk.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                                        ${sisa > 0 ? 'Lunas & Serahkan' : 'Selesaikan'}
                                      </button>`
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

        const sEl = document.getElementById('sh-search');
        if (sEl) {
          sEl.addEventListener('input', (e) => {
            searchQ = (e.target.value || '').trim().toLowerCase();
            draw();
          });
        }
        container.querySelectorAll('[data-sh-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            filter = btn.getAttribute('data-sh-filter');
            draw();
          });
        });
        container.querySelectorAll('[data-sh-print]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tk = data.tickets.find((x) => x.id === btn.getAttribute('data-sh-print'));
            if (tk) this.openTicketReceipt(tenant, tk);
          });
        });
        container.querySelectorAll('[data-sh-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tk = data.tickets.find((x) => x.id === btn.getAttribute('data-sh-wa'));
            if (tk) this.sendWaUpdate(tenant, tk);
          });
        });
        container.querySelectorAll('[data-sh-edit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tk = data.tickets.find((x) => x.id === btn.getAttribute('data-sh-edit'));
            if (tk) this.openUpdateTicketModal(tenant, tk, onMutate);
          });
        });
        container.querySelectorAll('[data-sh-finish]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tk = data.tickets.find((x) => x.id === btn.getAttribute('data-sh-finish'));
            if (tk) this.openCompleteTicketModal(tenant, tk, onMutate);
          });
        });
      };
      draw();
    },

    openUpdateTicketModal(tenant, tk, onMutate) {
      const data = this.ensureData(tenant);
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">Update ${escapeHtml(tk.ticket_no)}</h3>
              <p class="text-xs text-slate-500">${escapeHtml(tk.device_model)} · ${escapeHtml(tk.customer_name)}</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="sh-upd-form" class="p-5 space-y-3.5">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tahap Pengerjaan</label>
              <select name="stage" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                ${STAGES.filter((s) => s !== 'Selesai')
                  .map((s) => `<option value="${escapeHtml(s)}" ${tk.stage === s ? 'selected' : ''}>${escapeHtml(s)}</option>`)
                  .join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Pasang Sparepart dari Stok (Potong Stok Otomatis)</label>
              <select name="part_id" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                <option value="">-- Tidak ganti part / Manual --</option>
                ${data.parts
                  .map(
                    (p) =>
                      `<option value="${escapeHtml(p.id)}" ${tk.part_id === p.id ? 'selected' : ''}>${escapeHtml(p.name)} (Modal ${formatRp(p.cost)} · Stok ${p.stock})</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya Servis Final (Rp)</label>
                <input type="number" name="final_cost" required min="0" value="${Number(tk.final_cost || tk.estimated_cost || 0)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Modal Part Manual (Rp)</label>
                <input type="number" name="part_cost" min="0" value="${Number(tk.part_cost || 0)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
              </div>
            </div>
            <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800">Simpan Progres</button>
          </form>
        </div>
      `);
      const f = document.getElementById('sh-upd-form');
      if (f) {
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(f);
          const stage = String(fd.get('stage') || tk.stage);
          const partId = String(fd.get('part_id') || '');
          const finalCost = Math.max(0, Number(fd.get('final_cost') || 0));
          let partCost = Math.max(0, Number(fd.get('part_cost') || 0));

          API.updateTenant(tenant.id, (t) => {
            const target = (t.data.tickets || []).find((x) => x.id === tk.id);
            if (!target) return;
            target.stage = stage;
            target.final_cost = finalCost;
            if (partId && partId !== target.part_id) {
              const p = (t.data.parts || []).find((x) => x.id === partId);
              if (p && Number(p.stock || 0) > 0) {
                p.stock = Math.max(0, Number(p.stock) - 1);
                target.part_id = p.id;
                target.part_name = p.name;
                partCost = Number(p.cost || 0);
              }
            }
            target.part_cost = partCost;
            const grossMargin = Math.max(0, finalCost - partCost);
            target.tech_commission = Math.round((grossMargin * Number(target.tech_comm_pct || 0)) / 100);
          });
          UI.closeModal();
          UI.toast(`Progres ${tk.ticket_no} diperbarui.`, 'success');
          if (typeof onMutate === 'function') onMutate();
        });
      }
    },

    openCompleteTicketModal(tenant, tk, onMutate) {
      const finalCost = Number(tk.final_cost || tk.estimated_cost || 0);
      const sisa = Math.max(0, finalCost - Number(tk.paid || 0));
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">Serah Terima & Garansi</h3>
              <p class="text-xs text-slate-500">${escapeHtml(tk.ticket_no)} · ${escapeHtml(tk.device_model)}</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="sh-fin-form" class="p-5 space-y-4">
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1 text-xs">
              <div class="flex justify-between"><span>Total Biaya Servis</span><strong class="font-mono">${formatRp(finalCost)}</strong></div>
              <div class="flex justify-between"><span>Sudah Dibayar (DP)</span><strong class="font-mono">${formatRp(tk.paid || 0)}</strong></div>
              <div class="flex justify-between pt-1.5 border-t border-slate-200 text-sm font-bold text-emerald-700">
                <span>Sisa Pembayaran</span><span class="font-mono">${formatRp(sisa)}</span>
              </div>
            </div>
            ${
              sisa > 0
                ? `<div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pelunasan</label>
                    <select name="method" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
                      <option value="Tunai">Tunai</option>
                      <option value="QRIS">QRIS Dinamis 0%</option>
                      <option value="Transfer">Transfer Bank</option>
                    </select>
                  </div>`
                : ''
            }
            <div class="text-xs text-slate-600">
              Garansi servis <strong>${Number(tk.warranty_days || 0)} hari</strong> akan aktif otomatis mulai hari ini.
            </div>
            <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">
              Konfirmasi Selesai & Cetak Nota Garansi
            </button>
          </form>
        </div>
      `);

      const f = document.getElementById('sh-fin-form');
      if (f) {
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const method = String(new FormData(f).get('method') || 'Tunai');
          const commit = () => {
            const wDays = Number(tk.warranty_days || 0);
            const warrantyUntil = wDays > 0 ? offsetDateISO(wDays) : '';
            API.updateTenant(tenant.id, (t) => {
              const target = (t.data.tickets || []).find((x) => x.id === tk.id);
              if (!target) return;
              target.stage = 'Selesai';
              target.paid = finalCost;
              target.method = sisa > 0 ? method : target.method || 'Tunai';
              target.completed_at = todayISO();
              target.warranty_until = warrantyUntil;
              const grossMargin = Math.max(0, finalCost - Number(target.part_cost || 0));
              if (!(Number(target.tech_commission) > 0)) {
                target.tech_commission = Math.round((grossMargin * Number(target.tech_comm_pct || 0)) / 100);
              }
              if (sisa > 0) {
                t.cashflow.unshift({
                  id: 'cf-' + Date.now(),
                  date: todayISO(),
                  type: 'in',
                  category: 'Pelunasan Servis',
                  desc: `${target.ticket_no} · ${target.device_model} (${target.customer_name}) [${method}]`,
                  amount: sisa,
                });
              }
            });
            UI.closeModal();
            UI.toast(`${tk.ticket_no} selesai diserahkan! Garansi aktif.`, 'success');
            const updatedTenant = API.getTenant(tenant.id);
            const updatedTk = updatedTenant.data.tickets.find((x) => x.id === tk.id);
            if (updatedTk) this.openTicketReceipt(updatedTenant, updatedTk);
            if (typeof onMutate === 'function') onMutate();
          };

          if (sisa > 0 && method === 'QRIS') {
            UI.closeModal();
            UI.openDynamicQrisModal({
              title: `QRIS Pelunasan ${tk.ticket_no}`,
              subtitle: `${tk.device_model} · ${tk.customer_name}`,
              amount: sisa,
              qrisStatic: tenant.settings && tenant.settings.qris_static,
              onConfirm: commit,
            });
          } else {
            commit();
          }
        });
      }
    },

    renderSparepartView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Stok Sparepart & Modal</h1>
              <p class="text-xs text-slate-500 mt-0.5">Kelola LCD, baterai, IC, dan suku cadang untuk kalkulasi laba bersih servis yang akurat.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="sh-add-part" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                    <i data-lucide="plus" class="w-4 h-4"></i> Tambah Sparepart
                  </button>`
                : ''
            }
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th class="px-5 py-3">SKU & Nama Sparepart</th>
                    <th class="px-4 py-3 text-right">Harga Modal</th>
                    <th class="px-4 py-3 text-right">Harga Pasang</th>
                    <th class="px-4 py-3 text-right">Stok</th>
                    <th class="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${data.parts
                    .map(
                      (p) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-5 py-3">
                            <div class="font-bold text-slate-900">${escapeHtml(p.name)}</div>
                            <div class="font-mono text-[11px] text-slate-500">${escapeHtml(p.sku || '-')}</div>
                          </td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums text-slate-500">${formatRp(p.cost)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700">${formatRp(p.price)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums ${Number(p.stock || 0) <= 3 ? 'text-rose-600 font-bold' : 'text-slate-800'}">${Number(p.stock || 0)} pcs</td>
                          <td class="px-5 py-3 text-right">
                            ${!readOnly ? `<button type="button" data-sh-restock="${p.id}" class="text-cyan-700 font-bold hover:underline">+5 Stok</button>` : '-'}
                          </td>
                        </tr>
                      `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
      refreshIcons();

      const addBtn = document.getElementById('sh-add-part');
      if (addBtn) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Sparepart Baru</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="sh-part-form" class="p-5 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Sparepart *</label>
                  <input type="text" name="name" required placeholder="contoh: LCD OLED iPhone 12 Original" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div class="grid grid-cols-3 gap-2.5">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Modal</label>
                    <input type="number" name="cost" required min="0" value="450000" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Pasang</label>
                    <input type="number" name="price" required min="0" value="750000" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Stok</label>
                    <input type="number" name="stock" required min="0" value="5" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                </div>
                <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Simpan Sparepart</button>
              </form>
            </div>
          `);
          const f = document.getElementById('sh-part-form');
          if (f) {
            f.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(f);
              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.parts.push({
                  id: 'prt-' + Date.now(),
                  sku: 'SP-' + String(Date.now()).slice(-4),
                  name: String(fd.get('name') || '').trim(),
                  cost: Math.max(0, Number(fd.get('cost') || 0)),
                  price: Math.max(0, Number(fd.get('price') || 0)),
                  stock: Math.max(0, Number(fd.get('stock') || 0)),
                });
              });
              UI.closeModal();
              UI.toast('Sparepart ditambahkan.', 'success');
              if (typeof onMutate === 'function') onMutate();
            });
          }
        });
      }

      container.querySelectorAll('[data-sh-restock]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-sh-restock');
          API.updateTenant(tenant.id, (t) => {
            const p = (t.data.parts || []).find((x) => x.id === id);
            if (p) p.stock = Number(p.stock || 0) + 5;
          });
          UI.toast('Stok ditambah +5 pcs.', 'success');
          if (typeof onMutate === 'function') onMutate();
        });
      });
    },

    renderTeknisiView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const tickets = data.tickets.filter((x) => !x.voided && x.stage === 'Selesai');

      const stats = data.technicians.map((tc) => {
        const done = tickets.filter((x) => x.tech_id === tc.id);
        const unpaid = done.filter((x) => !x.commission_paid && Number(x.tech_commission || 0) > 0);
        const pendingAmt = unpaid.reduce((s, x) => s + Number(x.tech_commission || 0), 0);
        return { tech: tc, doneCount: done.length, unpaidCount: unpaid.length, pendingAmt };
      });

      container.innerHTML = `
        <div class="space-y-5">
          <div>
            <h1 class="font-display font-extrabold text-xl text-slate-900">Teknisi & Rekap Komisi</h1>
            <p class="text-xs text-slate-500 mt-0.5">Komisi teknisi dihitung otomatis dari margin jasa (Biaya Servis − Modal Sparepart) dan langsung masuk pengeluaran BKU saat dicairkan.</p>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th class="px-5 py-3">Nama Teknisi</th>
                    <th class="px-4 py-3">Persentase Komisi</th>
                    <th class="px-4 py-3 text-right">Unit Selesai</th>
                    <th class="px-4 py-3 text-right">Komisi Pending</th>
                    <th class="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${stats
                    .map(
                      ({ tech, doneCount, unpaidCount, pendingAmt }) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-5 py-3">
                            <div class="font-bold text-slate-900">${escapeHtml(tech.name)}</div>
                            <div class="text-[11px] text-slate-500">${escapeHtml(tech.specialty || 'Teknisi Hardware/Software')}</div>
                          </td>
                          <td class="px-4 py-3 font-mono">${tech.comm_pct}% dari laba jasa</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums">${doneCount} unit</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums font-bold ${pendingAmt > 0 ? 'text-amber-700' : 'text-slate-400'}">
                            ${formatRp(pendingAmt)} ${unpaidCount > 0 ? `(${unpaidCount})` : ''}
                          </td>
                          <td class="px-5 py-3 text-right">
                            ${
                              !readOnly && pendingAmt > 0
                                ? `<button type="button" data-sh-payout="${tech.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">Cairkan ke BKU</button>`
                                : '<span class="text-slate-400 text-[11px]">Lunas</span>'
                            }
                          </td>
                        </tr>
                      `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      container.querySelectorAll('[data-sh-payout]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-sh-payout');
          const st = stats.find((x) => x.tech.id === id);
          if (!st || st.pendingAmt <= 0) return;
          API.updateTenant(tenant.id, (t) => {
            (t.data.tickets || []).forEach((x) => {
              if (!x.voided && x.stage === 'Selesai' && x.tech_id === id && !x.commission_paid) {
                x.commission_paid = true;
              }
            });
            t.cashflow.unshift({
              id: 'cf-' + Date.now(),
              date: todayISO(),
              type: 'out',
              category: 'Komisi Teknisi',
              desc: `Komisi Teknisi ${st.tech.name} (${st.unpaidCount} unit selesai)`,
              amount: st.pendingAmt,
            });
          });
          UI.toast(`Komisi ${st.tech.name} sebesar ${formatRp(st.pendingAmt)} dicairkan ke BKU.`, 'success');
          if (typeof onMutate === 'function') onMutate();
        });
      });
    },

    sendWaUpdate(tenant, tk) {
      const finalCost = Number(tk.final_cost || tk.estimated_cost || 0);
      const sisa = Math.max(0, finalCost - Number(tk.paid || 0));
      let body = `Status saat ini: *${tk.stage}*.`;
      if (tk.stage === 'Konfirmasi Biaya') {
        body = `Hasil pengecekan selesai. Estimasi total perbaikan *${formatRp(finalCost)}*${tk.part_name ? ` (ganti ${tk.part_name})` : ''}. Mohon balas *SETUJU* agar teknisi segera mengerjakan.`;
      } else if (tk.stage === 'Siap Ambil') {
        body = `Perangkat Anda sudah *SELESAI & SIAP DIAMBIL*! Total: ${formatRp(finalCost)}${sisa > 0 ? ` (Sisa bayar: *${formatRp(sisa)}*)` : ' (LUNAS)'}. Garansi servis: ${tk.warranty_days} hari.`;
      }
      UI.openWaModal({
        phone: tk.customer_wa,
        title: `WA Update ${tk.ticket_no}`,
        message: `Halo Kak *${tk.customer_name}*,\nUpdate tiket servis *${tk.ticket_no}* (${tk.device_model}) di *${tenant.name}*:\n${body}`,
      });
    },

    openTicketReceipt(tenant, tk) {
      const finalCost = Number(tk.final_cost || tk.estimated_cost || 0);
      const sisa = Math.max(0, finalCost - Number(tk.paid || 0));
      UI.openPrintPreview({
        tenant,
        defaultPaper: '58mm',
        title: `Tanda Terima ${tk.ticket_no}`,
        html58: `
          <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px]">${tk.stage === 'Selesai' ? 'NOTA SERVIS & GARANSI' : 'TANDA TERIMA SERVIS'}</div>
          </div>
          <div class="space-y-0.5 text-[11px] mb-2">
            <div>Tiket  : <strong>${escapeHtml(tk.ticket_no)}</strong></div>
            <div>Tanggal: ${formatDateID(tk.date)}</div>
            <div>Pemilik: ${escapeHtml(tk.customer_name)}</div>
            <div>Unit   : ${escapeHtml(tk.device_model)}</div>
            <div>SN/IMEI: ${escapeHtml(tk.serial_no || '-')}</div>
            <div>Keluhan: ${escapeHtml(tk.issue)}</div>
            <div>Lengkap: ${escapeHtml(tk.accessories || 'Unit Saja')}</div>
            ${tk.part_name ? `<div>Part   : ${escapeHtml(tk.part_name)}</div>` : ''}
          </div>
          <div class="border-t border-dashed border-slate-400 pt-2 space-y-1 text-[11px]">
            <div class="flex justify-between font-bold"><span>BIAYA SERVIS</span><span>${formatRp(finalCost)}</span></div>
            <div class="flex justify-between"><span>Dibayar / DP</span><span>${formatRp(tk.paid || 0)}</span></div>
            ${sisa > 0 ? `<div class="flex justify-between font-bold"><span>SISA BAYAR</span><span>${formatRp(sisa)}</span></div>` : ''}
            <div class="pt-1 text-[10px]">Garansi: ${Number(tk.warranty_days || 0)} hari ${tk.warranty_until ? `(s/d ${formatDateID(tk.warranty_until)})` : '(aktif saat diambil)'}</div>
          </div>
          <div class="text-center text-[10px] mt-3 pt-2 border-t border-dashed border-slate-400">
            Harap bawa nota ini saat pengambilan & klaim garansi.
          </div>
        `,
      });
    },
  };

  global.AppServisHp = AppServisHp;
})(window);
