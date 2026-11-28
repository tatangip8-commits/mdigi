/* ==========================================================================
   mdigi.my.id — app-cucimobil.js
   Modul Lengkap: MDIGI CUCI MOBIL & MOTOR (app_type: 'cucimobil')
   - Dashboard Doorsmeer & Grafik Analitik Owner otomatis
   - Kasir Masuk Cepat (Plat Nomor, Ukuran Kendaraan, Paket + Add-On,
     Kartu Loyalitas Cuci 5x Gratis 1x, Tukang Cuci, QRIS 0% & Struk 58mm)
   - Papan Antrean 4 Tahap (Antre → Dicuci → Vakum/Wax → Siap Ambil → Selesai)
     + Kabari WA Siap Ambil 1-Klik & Pelunasan
   - Komisi Tukang Cuci Otomatis (Persen % atau Flat per Unit) + Cairkan ke BKU
   - Kartu Member Loyalitas Berbasis Plat Nomor & Arus Kas (BKU)
   ========================================================================== */

(function (global) {
  'use strict';

  const STAGES = ['Antre', 'Dicuci', 'Vakum & Wax', 'Siap Ambil', 'Selesai'];
  const VEHICLE_SIZES = ['Motor', 'City Car / Small', 'MPV / Medium', 'SUV / Big'];

  const AppCuciMobil = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Cuci', icon: 'layout-dashboard' },
        { id: 'kasir', label: 'Kasir Masuk', icon: 'car' },
        { id: 'antrean', label: 'Papan Antrean', icon: 'list-checks' },
        { id: 'komisi', label: 'Komisi & Paket', icon: 'wallet' },
        { id: 'member', label: 'Member Loyalitas', icon: 'award' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('cucimobil', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      if (!Array.isArray(tenant.data.washers)) tenant.data.washers = [];
      if (!Array.isArray(tenant.data.services)) tenant.data.services = [];
      if (!Array.isArray(tenant.data.orders)) tenant.data.orders = [];
      if (!Array.isArray(tenant.data.members)) tenant.data.members = [];
      if (!Array.isArray(tenant.data.commission_payouts)) tenant.data.commission_payouts = [];
      if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
      if (!(Number(tenant.data.loyalty_target) >= 2)) tenant.data.loyalty_target = 5;
      return tenant.data;
    },

    normalizePlate(raw) {
      return String(raw || '')
        .toUpperCase()
        .replace(/[^A-Z0-9\s-]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    },

    calcCommission(washer, totalAmount) {
      if (!washer) return 0;
      const val = Number(washer.commission_value || 0);
      if (washer.commission_type === 'flat') return Math.max(0, Math.round(val));
      return Math.max(0, Math.round((Math.max(0, Number(totalAmount || 0)) * val) / 100));
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('cucimobil', role, 'can_edit', tenant);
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
      if (tab === 'kasir') {
        this.renderKasirView(container, tenant, { readOnly, onMutate, onNavigate });
        return;
      }
      if (tab === 'antrean') {
        this.renderAntreanView(container, tenant, { readOnly, role, onMutate });
        return;
      }
      if (tab === 'komisi') {
        this.renderKomisiView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'member') {
        this.renderMemberView(container, tenant, { readOnly, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD CUCI MOBIL ---------------- */
    renderDashboard(container, tenant, { readOnly, onMutate, onNavigate }) {
      const data = this.ensureData(tenant);
      const today = todayISO();
      const curMonth = currentMonthISO();
      const orders = data.orders.filter((o) => !o.voided);

      const activeQueue = orders.filter((o) => o.stage !== 'Selesai');
      const readyOrders = orders.filter((o) => o.stage === 'Siap Ambil');
      const todayOrders = orders.filter((o) => o.date === today);
      const todayOmzet = todayOrders.reduce((s, o) => s + Number(o.paid || 0), 0);
      const unpaidCommOrders = orders.filter((o) => !o.commission_paid && Number(o.commission_amount || 0) > 0);
      const pendingCommission = unpaidCommOrders.reduce((s, o) => s + Number(o.commission_amount || 0), 0);

      const totalIn = tenant.cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalOut = tenant.cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
      const saldoKas = totalIn - totalOut;
      const monthIn = tenant.cashflow
        .filter((c) => c.type === 'in' && String(c.date || '').startsWith(curMonth))
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthOut = tenant.cashflow
        .filter((c) => c.type === 'out' && String(c.date || '').startsWith(curMonth))
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const labaBulanIni = monthIn - monthOut;

      const queueRowsHtml =
        activeQueue.length === 0
          ? ''
          : activeQueue
              .slice(0, 6)
              .map((o) => {
                const sisa = Math.max(0, Number(o.total || 0) - Number(o.paid || 0));
                const stageCls =
                  o.stage === 'Siap Ambil'
                    ? 'text-emerald-700 font-bold'
                    : o.stage === 'Dicuci' || o.stage === 'Vakum & Wax'
                    ? 'text-cyan-700 font-semibold'
                    : 'text-amber-700 font-semibold';
                return `
                  <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">${escapeHtml(o.plate_no)}</span>
                        <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(o.vehicle_name || o.vehicle_size)}</span>
                        <span class="text-xs ${stageCls}">· ${escapeHtml(o.stage)}</span>
                      </div>
                      <div class="text-xs text-slate-500 mt-0.5 truncate">
                        ${escapeHtml(o.customer_name || 'Walk-in')} · Pencuci: ${escapeHtml(o.washer_name || '-')} · ${sisa > 0 ? 'Sisa ' + formatRp(sisa) : 'Lunas'}
                      </div>
                    </div>
                    <div class="shrink-0 flex items-center gap-2">
                      ${
                        o.customer_wa
                          ? `<button type="button" data-dash-wa="${o.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors">
                              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                            </button>`
                          : ''
                      }
                      ${
                        !readOnly && o.stage !== 'Selesai'
                          ? `<button type="button" data-dash-next="${o.id}" class="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors">
                              Maju Tahap
                            </button>`
                          : ''
                      }
                    </div>
                  </div>
                `;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Cuci Mobil — ${tenant.name}`,
        subtitle: `${todayOrders.length} unit hari ini · ${data.washers.length} pencuci · Target Member ${data.loyalty_target}x Gratis 1x`,
        primaryAction: !readOnly ? { id: 'cw-goto-kasir', label: 'Catat Kendaraan Masuk', icon: 'plus', tab: 'kasir' } : null,
        secondaryAction: { id: 'cw-goto-antrean', label: 'Papan Antrean', icon: 'list-checks', tab: 'antrean' },
        todoTitle: 'Operasional Doorsmeer Hari Ini',
        todos: [
          {
            label: 'Sedang Antre / Cuci',
            value: activeQueue.length,
            tone: activeQueue.length > 0 ? 'cyan' : 'emerald',
            tab: 'antrean',
            hint: `${readyOrders.length} unit siap ambil`,
          },
          {
            label: 'Unit Masuk Hari Ini',
            value: todayOrders.length,
            tone: 'emerald',
            tab: 'antrean',
            hint: `Omzet ${formatRp(todayOmzet)}`,
          },
          {
            label: 'Komisi Belum Cair',
            value: unpaidCommOrders.length,
            tone: unpaidCommOrders.length > 0 ? 'amber' : 'emerald',
            tab: 'komisi',
            hint: formatRp(pendingCommission),
          },
          {
            label: 'Member Loyalitas',
            value: data.members.length,
            tone: 'neutral',
            tab: 'member',
            hint: `${data.members.filter((m) => Number(m.stamps || 0) >= data.loyalty_target).length} siap tukar gratis`,
          },
        ],
        shortcuts: !readOnly
          ? [
              { label: 'Kasir Masuk', sub: 'Plat & paket cuci', icon: 'car', tab: 'kasir', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Papan Antrean', sub: 'Update & WA siap', icon: 'list-checks', tab: 'antrean', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Komisi Pencuci', sub: 'Bagi hasil otomatis', icon: 'wallet', tab: 'komisi', accent: 'bg-amber-50 text-amber-700' },
              { label: 'Kartu Member', sub: 'Kupon 5x gratis 1x', icon: 'award', tab: 'member', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [],
        kpis: [
          {
            label: 'Omzet Hari Ini',
            value: formatRp(todayOmzet),
            tone: 'emerald',
            sub: `${todayOrders.length} kendaraan masuk`,
          },
          {
            label: 'Saldo Kas (BKU)',
            value: formatSignedRp(saldoKas),
            tone: saldoKas < 0 ? 'rose' : 'default',
            sub: `Masuk ${formatRp(totalIn)}`,
          },
          {
            label: labaBulanIni < 0 ? 'Rugi Bulan Ini' : 'Laba Bulan Ini',
            value: formatSignedRp(labaBulanIni),
            tone: labaBulanIni < 0 ? 'rose' : 'emerald',
            sub: `Keluar ${formatRp(monthOut)}`,
          },
          {
            label: 'Komisi Pending',
            value: formatRp(pendingCommission),
            tone: pendingCommission > 0 ? 'amber' : 'default',
            sub: `${unpaidCommOrders.length} nota belum cair`,
          },
        ],
        listSection: {
          title: 'Antrean Kendaraan Aktif',
          subtitle: `${activeQueue.length} kendaraan sedang di lokasi`,
          actionLabel: 'Buka Papan Antrean',
          actionTab: 'antrean',
          emptyText: 'Belum ada kendaraan di antrean saat ini. Klik "Catat Kendaraan Masuk" untuk menerima cucian baru.',
          rowsHtml: queueRowsHtml,
        },
        tenant,
        onNavigate,
      });

      container.querySelectorAll('[data-dash-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const order = data.orders.find((o) => o.id === btn.getAttribute('data-dash-wa'));
          if (order) this.sendWaNotification(tenant, order);
        });
      });

      container.querySelectorAll('[data-dash-next]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-dash-next');
          const order = data.orders.find((o) => o.id === id);
          if (!order) return;
          const idx = STAGES.indexOf(order.stage);
          if (idx >= 0 && idx < STAGES.length - 1) {
            const nextStage = STAGES[idx + 1];
            API.updateTenant(tenant.id, (t) => {
              const target = (t.data.orders || []).find((o) => o.id === id);
              if (target) target.stage = nextStage;
            });
            UI.toast(`Status ${order.plate_no} diperbarui ke "${nextStage}".`, 'success');
            if (typeof onMutate === 'function') onMutate();
          }
        });
      });
    },

    /* ---------------- 2. KASIR MASUK & LOYALITAS ---------------- */
    renderKasirView(container, tenant, { readOnly, onMutate, onNavigate }) {
      const data = this.ensureData(tenant);
      let selectedSize = 'MPV / Medium';
      let selectedServiceIds = new Set();
      let useFreeWash = false;

      const defaultSvc = data.services.find((s) => s.size === selectedSize && !s.is_addon) || data.services[0];
      if (defaultSvc) selectedServiceIds.add(defaultSvc.id);

      const draw = () => {
        const plateEl = document.getElementById('cw-plate-input');
        const currentPlate = plateEl ? this.normalizePlate(plateEl.value) : '';
        const matchedMember = currentPlate
          ? data.members.find((m) => this.normalizePlate(m.plate_no) === currentPlate)
          : null;
        const canRedeem = matchedMember && Number(matchedMember.stamps || 0) >= data.loyalty_target;
        if (!canRedeem) useFreeWash = false;

        const matchingServices = data.services.filter((s) => !s.is_addon && (s.size === selectedSize || s.size === 'Semua'));
        const addons = data.services.filter((s) => s.is_addon);

        const pickedItems = data.services.filter((s) => selectedServiceIds.has(s.id));
        const mainItem = pickedItems.find((s) => !s.is_addon) || null;
        const discountFree = useFreeWash && mainItem ? Number(mainItem.price || 0) : 0;
        const subtotal = pickedItems.reduce((sum, s) => sum + Number(s.price || 0), 0);
        const total = Math.max(0, subtotal - discountFree);

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Kasir Kendaraan Masuk</h1>
                <p class="text-xs text-slate-500 mt-0.5">Input plat nomor, pilih ukuran & paket cuci, otomatis hitung komisi & stempel member (${data.loyalty_target}x gratis 1x).</p>
              </div>
              <button type="button" id="cw-go-queue" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50">
                <i data-lucide="list-checks" class="w-4 h-4"></i> Lihat Antrean (${data.orders.filter((o) => !o.voided && o.stage !== 'Selesai').length})
              </button>
            </div>

            <form id="cw-order-form" class="grid lg:grid-cols-12 gap-5">
              <!-- Left: Identitas Kendaraan & Layanan -->
              <div class="lg:col-span-7 space-y-4">
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div class="text-sm font-bold text-slate-900">1. Data Kendaraan & Pelanggan</div>
                  <div class="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Plat Nomor *</label>
                      <input type="text" id="cw-plate-input" name="plate_no" required value="${escapeHtml(currentPlate)}" placeholder="contoh: B 1234 ABC" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono font-bold uppercase text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Merk / Tipe Kendaraan</label>
                      <input type="text" id="cw-vehicle-input" name="vehicle_name" value="${escapeHtml(matchedMember ? matchedMember.vehicle_name || '' : '')}" placeholder="contoh: Avanza Putih / NMAX" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pemilik</label>
                      <input type="text" id="cw-cust-input" name="customer_name" value="${escapeHtml(matchedMember ? matchedMember.name || '' : '')}" placeholder="Nama pelanggan (opsional)" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp (untuk notif siap)</label>
                      <input type="text" id="cw-wa-input" name="customer_wa" value="${escapeHtml(matchedMember ? matchedMember.wa || '' : '')}" placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                  </div>

                  <div id="cw-member-banner">
                    ${
                      matchedMember
                        ? `
                          <div class="rounded-xl border ${canRedeem ? 'border-emerald-300 bg-emerald-50' : 'border-cyan-200 bg-cyan-50'} p-3.5 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div class="text-xs font-bold ${canRedeem ? 'text-emerald-800' : 'text-cyan-900'}">
                                Member Terdaftar: ${escapeHtml(matchedMember.name || matchedMember.plate_no)} · Stempel ${Number(matchedMember.stamps || 0)}/${data.loyalty_target}
                              </div>
                              <div class="text-[11px] ${canRedeem ? 'text-emerald-700' : 'text-cyan-800'} mt-0.5">
                                ${canRedeem ? 'Berhak menukar 1x Cuci Utama GRATIS pada kunjungan ini!' : `Kurang ${Math.max(0, data.loyalty_target - Number(matchedMember.stamps || 0))}x cuci lagi untuk gratis 1x.`}
                              </div>
                            </div>
                            ${
                              canRedeem
                                ? `<button type="button" id="cw-toggle-free" class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                    useFreeWash ? 'bg-emerald-700 text-white' : 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                                  }">
                                    ${useFreeWash ? 'Gratis Cuci Aktif ✓' : 'Tukar Gratis Cuci'}
                                  </button>`
                                : ''
                            }
                          </div>
                        `
                        : ''
                    }
                  </div>
                </div>

                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div class="text-sm font-bold text-slate-900">2. Pilih Ukuran & Paket Layanan</div>
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    ${VEHICLE_SIZES.map(
                      (sz) => `
                        <button type="button" data-cw-size="${escapeHtml(sz)}" class="px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                          selectedSize === sz
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }">
                          ${escapeHtml(sz)}
                        </button>
                      `
                    ).join('')}
                  </div>

                  <div class="space-y-2">
                    <div class="text-xs font-semibold text-slate-500">Paket Utama (${escapeHtml(selectedSize)})</div>
                    <div class="grid sm:grid-cols-2 gap-2.5">
                      ${
                        matchingServices.length > 0
                          ? matchingServices
                              .map((s) => {
                                const picked = selectedServiceIds.has(s.id);
                                return `
                                  <button type="button" data-cw-svc="${s.id}" class="p-3 rounded-xl border text-left transition-colors ${
                                    picked ? 'border-emerald-500 bg-emerald-50/70' : 'border-slate-200 hover:bg-slate-50'
                                  }">
                                    <div class="flex items-center justify-between gap-2">
                                      <span class="text-xs font-bold text-slate-900">${escapeHtml(s.name)}</span>
                                      <span class="font-mono text-xs font-bold text-emerald-700 tabular-nums">${formatRp(s.price)}</span>
                                    </div>
                                    <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(s.desc || s.size)}</div>
                                  </button>
                                `;
                              })
                              .join('')
                          : '<div class="text-xs text-slate-400">Belum ada paket untuk ukuran ini. Tambah di menu Komisi & Paket.</div>'
                      }
                    </div>
                  </div>

                  ${
                    addons.length > 0
                      ? `
                        <div class="space-y-2 pt-2 border-t border-slate-100">
                          <div class="text-xs font-semibold text-slate-500">Add-On / Perawatan Tambahan (Opsional)</div>
                          <div class="grid sm:grid-cols-2 gap-2">
                            ${addons
                              .map((a) => {
                                const picked = selectedServiceIds.has(a.id);
                                return `
                                  <button type="button" data-cw-addon="${a.id}" class="px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                                    picked ? 'border-cyan-500 bg-cyan-50/70' : 'border-slate-200 hover:bg-slate-50'
                                  }">
                                    <span class="text-xs font-semibold text-slate-800 truncate">${escapeHtml(a.name)}</span>
                                    <span class="font-mono text-xs font-bold text-cyan-700 tabular-nums shrink-0">+${formatRp(a.price)}</span>
                                  </button>
                                `;
                              })
                              .join('')}
                          </div>
                        </div>
                      `
                      : ''
                  }
                </div>
              </div>

              <!-- Right: Ringkasan, Tukang Cuci & Pembayaran -->
              <div class="lg:col-span-5">
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 sticky top-20">
                  <div class="text-sm font-bold text-slate-900">3. Penugasan & Pembayaran</div>

                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Tukang Cuci / Tim Pelaksana</label>
                    <select name="washer_id" id="cw-washer-select" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                      ${data.washers
                        .map(
                          (w) =>
                            `<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)} (${
                              w.commission_type === 'flat' ? formatRp(w.commission_value) + '/unit' : w.commission_value + '%'
                            })</option>`
                        )
                        .join('')}
                    </select>
                  </div>

                  <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                    <div class="text-xs font-bold text-slate-700">Rincian Layanan</div>
                    ${
                      pickedItems.length === 0
                        ? '<div class="text-xs text-slate-400">Pilih minimal 1 paket cuci di samping.</div>'
                        : pickedItems
                            .map(
                              (it) => `
                                <div class="flex items-center justify-between text-xs text-slate-700">
                                  <span class="truncate">${escapeHtml(it.name)}</span>
                                  <span class="font-mono font-semibold tabular-nums">${formatRp(it.price)}</span>
                                </div>
                              `
                            )
                            .join('')
                    }
                    ${
                      discountFree > 0
                        ? `
                          <div class="flex items-center justify-between text-xs text-emerald-700 font-semibold">
                            <span>Tukar Kupon Member (${data.loyalty_target}x Gratis 1x)</span>
                            <span class="font-mono tabular-nums">-${formatRp(discountFree)}</span>
                          </div>
                        `
                        : ''
                    }
                    <div class="pt-2 border-t border-slate-200 flex items-center justify-between">
                      <span class="text-sm font-bold text-slate-900">Total Tagihan</span>
                      <span class="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">${formatRp(total)}</span>
                    </div>
                  </div>

                  <div class="grid grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Status Bayar</label>
                      <select name="pay_timing" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white">
                        <option value="now">Bayar Sekarang (Lunas)</option>
                        <option value="later">Bayar Saat Ambil</option>
                      </select>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
                      <select name="method" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white">
                        <option value="Tunai">Tunai</option>
                        <option value="QRIS">QRIS Dinamis 0%</option>
                        <option value="Transfer">Transfer Bank</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Khusus</label>
                    <input type="text" name="note" placeholder="contoh: Bersihkan jok belakang, jangan semir pedal" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                  </div>

                  <button type="submit" ${readOnly ? 'disabled' : ''} class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 transition-colors">
                    <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                    Simpan Antrean & Cetak Struk
                  </button>
                </div>
              </div>
            </form>
          </div>
        `;

        refreshIcons();

        const goQueueBtn = document.getElementById('cw-go-queue');
        if (goQueueBtn && typeof onNavigate === 'function') {
          goQueueBtn.addEventListener('click', () => onNavigate('antrean'));
        }

        const plateInput = document.getElementById('cw-plate-input');
        if (plateInput) {
          plateInput.addEventListener('change', () => draw());
        }

        const freeBtn = document.getElementById('cw-toggle-free');
        if (freeBtn) {
          freeBtn.addEventListener('click', () => {
            useFreeWash = !useFreeWash;
            draw();
          });
        }

        container.querySelectorAll('[data-cw-size]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedSize = btn.getAttribute('data-cw-size');
            // Remove non-addon selections from previous size and select first matching main package
            data.services.forEach((s) => {
              if (!s.is_addon) selectedServiceIds.delete(s.id);
            });
            const firstMatch = data.services.find((s) => !s.is_addon && (s.size === selectedSize || s.size === 'Semua'));
            if (firstMatch) selectedServiceIds.add(firstMatch.id);
            draw();
          });
        });

        container.querySelectorAll('[data-cw-svc]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-cw-svc');
            data.services.forEach((s) => {
              if (!s.is_addon) selectedServiceIds.delete(s.id);
            });
            selectedServiceIds.add(id);
            draw();
          });
        });

        container.querySelectorAll('[data-cw-addon]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-cw-addon');
            if (selectedServiceIds.has(id)) selectedServiceIds.delete(id);
            else selectedServiceIds.add(id);
            draw();
          });
        });

        const form = document.getElementById('cw-order-form');
        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (readOnly) return;
            const fd = new FormData(form);
            const plateNo = this.normalizePlate(fd.get('plate_no'));
            if (!plateNo) {
              UI.toast('Plat nomor kendaraan wajib diisi.', 'error');
              return;
            }
            const items = data.services
              .filter((s) => selectedServiceIds.has(s.id))
              .map((s) => ({ id: s.id, name: s.name, price: Number(s.price || 0), qty: 1, subtotal: Number(s.price || 0) }));
            if (items.length === 0) {
              UI.toast('Pilih minimal 1 layanan cuci.', 'error');
              return;
            }

            const washerId = String(fd.get('washer_id') || '');
            const washer = data.washers.find((w) => w.id === washerId) || data.washers[0] || null;
            const payTiming = String(fd.get('pay_timing') || 'now');
            const method = String(fd.get('method') || 'Tunai');
            const customerName = String(fd.get('customer_name') || '').trim() || 'Pelanggan Umum';
            const customerWa = normalizePhone(fd.get('customer_wa') || '');
            const vehicleName = String(fd.get('vehicle_name') || '').trim() || selectedSize;
            const note = String(fd.get('note') || '').trim();
            const finalTotal = total;
            const paidNow = payTiming === 'now' ? finalTotal : 0;
            const commBase = subtotal; // Washer still gets fair commission even on free-wash promo
            const commAmount = this.calcCommission(washer, commBase);
            const receiptNo = 'CW-' + String(Date.now()).slice(-5);

            const finalizeOrder = () => {
              const newOrder = {
                id: 'cwo-' + Date.now(),
                receipt_no: receiptNo,
                date: todayISO(),
                time: new Date().toTimeString().slice(0, 5),
                plate_no: plateNo,
                vehicle_size: selectedSize,
                vehicle_name: vehicleName,
                customer_name: customerName,
                customer_wa: customerWa,
                washer_id: washer ? washer.id : '',
                washer_name: washer ? washer.name : '-',
                commission_amount: commAmount,
                commission_paid: false,
                items,
                discount_loyalty: discountFree,
                used_free_wash: useFreeWash && discountFree > 0,
                total: finalTotal,
                paid: paidNow,
                method: paidNow > 0 ? method : 'Belum Bayar',
                stage: 'Antre',
                note,
              };

              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.orders.unshift(newOrder);
                // Update or create loyalty member
                let mem = t.data.members.find((m) => this.normalizePlate(m.plate_no) === plateNo);
                if (!mem) {
                  mem = {
                    id: 'cwm-' + Date.now(),
                    plate_no: plateNo,
                    vehicle_name: vehicleName,
                    vehicle_size: selectedSize,
                    name: customerName,
                    wa: customerWa,
                    stamps: 0,
                    total_visits: 0,
                    total_spent: 0,
                    last_visit: todayISO(),
                  };
                  t.data.members.unshift(mem);
                } else {
                  if (customerName && customerName !== 'Pelanggan Umum') mem.name = customerName;
                  if (customerWa) mem.wa = customerWa;
                  if (vehicleName) mem.vehicle_name = vehicleName;
                  mem.vehicle_size = selectedSize;
                  mem.last_visit = todayISO();
                }
                mem.total_visits = Number(mem.total_visits || 0) + 1;
                mem.total_spent = Number(mem.total_spent || 0) + finalTotal;
                if (newOrder.used_free_wash) {
                  mem.stamps = Math.max(0, Number(mem.stamps || 0) - Number(t.data.loyalty_target || 5));
                } else {
                  mem.stamps = Number(mem.stamps || 0) + 1;
                }

                if (paidNow > 0) {
                  t.cashflow.unshift({
                    id: 'cf-' + Date.now(),
                    date: todayISO(),
                    type: 'in',
                    category: 'Cuci Kendaraan',
                    desc: `${receiptNo} · ${plateNo} (${vehicleName}) [${method}]`,
                    amount: paidNow,
                  });
                }
              });

              UI.toast(`Kendaraan ${plateNo} masuk antrean (${receiptNo}).`, 'success');
              this.openReceipt(API.getTenant(tenant.id), newOrder);
              if (typeof onMutate === 'function') onMutate();
            };

            if (paidNow > 0 && method === 'QRIS') {
              UI.openDynamicQrisModal({
                title: `QRIS Cuci ${plateNo}`,
                subtitle: `${vehicleName} · ${customerName}`,
                amount: paidNow,
                qrisStatic: tenant.settings && tenant.settings.qris_static,
                onConfirm: finalizeOrder,
              });
            } else {
              finalizeOrder();
            }
          });
        }
      };

      draw();
    },

    /* ---------------- 3. PAPAN ANTREAN & NOTIF WA ---------------- */
    renderAntreanView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      let stageFilter = 'aktif';
      let searchQ = '';

      const draw = () => {
        const orders = data.orders.filter((o) => !o.voided);
        const filtered = orders.filter((o) => {
          if (stageFilter === 'aktif' && o.stage === 'Selesai') return false;
          if (stageFilter !== 'aktif' && stageFilter !== 'all' && o.stage !== stageFilter) return false;
          if (searchQ) {
            const hay = `${o.plate_no} ${o.vehicle_name} ${o.customer_name} ${o.receipt_no} ${o.washer_name}`.toLowerCase();
            if (!hay.includes(searchQ)) return false;
          }
          return true;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Papan Antrean Cuci</h1>
                <p class="text-xs text-slate-500 mt-0.5">Pantau progres tiap kendaraan secara real-time dan kabari pemilik 1-klik ke WhatsApp saat selesai.</p>
              </div>
              <input type="search" id="cw-q-search" value="${escapeHtml(searchQ)}" placeholder="Cari plat nomor / nama..." class="px-3.5 py-2 rounded-xl border border-slate-300 text-xs w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${[
                { id: 'aktif', label: `Aktif (${orders.filter((o) => o.stage !== 'Selesai').length})` },
                ...STAGES.map((st) => ({ id: st, label: `${st} (${orders.filter((o) => o.stage === st).length})` })),
                { id: 'all', label: `Semua (${orders.length})` },
              ]
                .map(
                  (f) => `
                    <button type="button" data-cw-filter="${escapeHtml(f.id)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      stageFilter === f.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }">
                      ${escapeHtml(f.label)}
                    </button>
                  `
                )
                .join('')}
            </div>

            <div class="grid md:grid-cols-2 gap-4">
              ${
                filtered.length === 0
                  ? '<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Tidak ada antrean pada filter ini.</div>'
                  : filtered
                      .map((o) => {
                        const sisa = Math.max(0, Number(o.total || 0) - Number(o.paid || 0));
                        const stageIdx = STAGES.indexOf(o.stage);
                        const nextStage = stageIdx >= 0 && stageIdx < STAGES.length - 1 ? STAGES[stageIdx + 1] : null;
                        return `
                          <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div class="flex items-start justify-between gap-2">
                              <div>
                                <div class="flex items-center gap-2 flex-wrap">
                                  <span class="font-mono text-xs font-extrabold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">${escapeHtml(o.plate_no)}</span>
                                  <span class="text-sm font-bold text-slate-900">${escapeHtml(o.vehicle_name)}</span>
                                </div>
                                <div class="text-xs text-slate-500 mt-1">
                                  ${escapeHtml(o.receipt_no)} · ${escapeHtml(o.customer_name)} · Pencuci: <strong class="text-slate-700">${escapeHtml(o.washer_name)}</strong>
                                </div>
                              </div>
                              <div class="text-right shrink-0">
                                <div class="font-mono text-sm font-bold text-slate-900 tabular-nums">${formatRp(o.total)}</div>
                                <div class="text-[11px] font-semibold ${sisa > 0 ? 'text-rose-600' : 'text-emerald-700'}">
                                  ${sisa > 0 ? 'Belum Bayar ' + formatRp(sisa) : 'Lunas (' + escapeHtml(o.method) + ')'}
                                </div>
                              </div>
                            </div>

                            <div class="flex items-center gap-1 text-[11px]">
                              ${STAGES.map((st, idx) => {
                                const done = idx <= stageIdx;
                                return `<span class="flex-1 text-center py-1 rounded ${
                                  idx === stageIdx
                                    ? 'bg-emerald-600 text-white font-bold'
                                    : done
                                    ? 'bg-emerald-50 text-emerald-700 font-semibold'
                                    : 'bg-slate-100 text-slate-400'
                                } truncate px-1">${escapeHtml(st)}</span>`;
                              }).join('')}
                            </div>

                            <div class="text-xs text-slate-600">
                              ${(o.items || []).map((it) => escapeHtml(it.name)).join(' + ')}
                              ${o.used_free_wash ? ' · <span class="text-emerald-700 font-semibold">Promo Gratis Member</span>' : ''}
                              ${o.note ? `<div class="text-[11px] text-slate-500 mt-0.5">Catatan: ${escapeHtml(o.note)}</div>` : ''}
                            </div>

                            <div class="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                              <div class="flex items-center gap-1.5">
                                <button type="button" data-cw-print="${o.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Struk
                                </button>
                                ${
                                  o.customer_wa
                                    ? `<button type="button" data-cw-wa="${o.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                        <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> Kabari WA
                                      </button>`
                                    : ''
                                }
                              </div>
                              <div class="flex items-center gap-1.5">
                                ${
                                  !readOnly && sisa > 0
                                    ? `<button type="button" data-cw-pay="${o.id}" class="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700">
                                        Lunasi ${formatRp(sisa)}
                                      </button>`
                                    : ''
                                }
                                ${
                                  !readOnly && nextStage
                                    ? `<button type="button" data-cw-next="${o.id}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
                                        → ${escapeHtml(nextStage)}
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

        const searchEl = document.getElementById('cw-q-search');
        if (searchEl) {
          searchEl.addEventListener('input', (e) => {
            searchQ = (e.target.value || '').trim().toLowerCase();
            draw();
          });
        }
        container.querySelectorAll('[data-cw-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            stageFilter = btn.getAttribute('data-cw-filter');
            draw();
          });
        });
        container.querySelectorAll('[data-cw-print]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const order = data.orders.find((o) => o.id === btn.getAttribute('data-cw-print'));
            if (order) this.openReceipt(tenant, order);
          });
        });
        container.querySelectorAll('[data-cw-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const order = data.orders.find((o) => o.id === btn.getAttribute('data-cw-wa'));
            if (order) this.sendWaNotification(tenant, order);
          });
        });
        container.querySelectorAll('[data-cw-next]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-cw-next');
            const order = data.orders.find((o) => o.id === id);
            if (!order) return;
            const idx = STAGES.indexOf(order.stage);
            if (idx >= 0 && idx < STAGES.length - 1) {
              const nextSt = STAGES[idx + 1];
              API.updateTenant(tenant.id, (t) => {
                const target = (t.data.orders || []).find((o) => o.id === id);
                if (target) target.stage = nextSt;
              });
              UI.toast(`${order.plate_no} berpindah ke tahap "${nextSt}".`, 'success');
              if (typeof onMutate === 'function') onMutate();
            }
          });
        });
        container.querySelectorAll('[data-cw-pay]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-cw-pay');
            const order = data.orders.find((o) => o.id === id);
            if (order) this.openSettleModal(tenant, order, onMutate);
          });
        });
      };

      draw();
    },

    openSettleModal(tenant, order, onMutate) {
      const sisa = Math.max(0, Number(order.total || 0) - Number(order.paid || 0));
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">Pelunasan ${escapeHtml(order.plate_no)}</h3>
              <p class="text-xs text-slate-500">${escapeHtml(order.receipt_no)} · ${escapeHtml(order.vehicle_name)}</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="cw-settle-form" class="p-5 space-y-4">
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-600">Sisa Pembayaran</span>
              <span class="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">${formatRp(sisa)}</span>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pelunasan</label>
              <select name="method" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
                <option value="Tunai">Tunai</option>
                <option value="QRIS">QRIS Dinamis 0%</option>
                <option value="Transfer">Transfer Bank</option>
              </select>
            </div>
            <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">
              Konfirmasi Lunas & Masuk Kas
            </button>
          </form>
        </div>
      `);
      const form = document.getElementById('cw-settle-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const method = String(new FormData(form).get('method') || 'Tunai');
          const finish = () => {
            API.updateTenant(tenant.id, (t) => {
              const target = (t.data.orders || []).find((o) => o.id === order.id);
              if (target) {
                target.paid = target.total;
                target.method = method;
                if (target.stage === 'Siap Ambil') target.stage = 'Selesai';
              }
              t.cashflow.unshift({
                id: 'cf-' + Date.now(),
                date: todayISO(),
                type: 'in',
                category: 'Cuci Kendaraan',
                desc: `Pelunasan ${order.receipt_no} · ${order.plate_no} [${method}]`,
                amount: sisa,
              });
            });
            UI.closeModal();
            UI.toast(`Pelunasan ${order.plate_no} berhasil dicatat.`, 'success');
            if (typeof onMutate === 'function') onMutate();
          };
          if (method === 'QRIS') {
            UI.closeModal();
            UI.openDynamicQrisModal({
              title: `QRIS Pelunasan ${order.plate_no}`,
              subtitle: order.receipt_no,
              amount: sisa,
              qrisStatic: tenant.settings && tenant.settings.qris_static,
              onConfirm: finish,
            });
          } else {
            finish();
          }
        });
      }
    },

    /* ---------------- 4. KOMISI TUKANG CUCI & PAKET ---------------- */
    renderKomisiView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const orders = data.orders.filter((o) => !o.voided);

      const washerStats = data.washers.map((w) => {
        const wOrders = orders.filter((o) => o.washer_id === w.id);
        const unpaid = wOrders.filter((o) => !o.commission_paid && Number(o.commission_amount || 0) > 0);
        const pendingAmt = unpaid.reduce((s, o) => s + Number(o.commission_amount || 0), 0);
        const paidAmt = wOrders
          .filter((o) => o.commission_paid)
          .reduce((s, o) => s + Number(o.commission_amount || 0), 0);
        return { washer: w, totalUnits: wOrders.length, unpaidCount: unpaid.length, pendingAmt, paidAmt };
      });

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Komisi Tukang Cuci & Katalog Paket</h1>
              <p class="text-xs text-slate-500 mt-0.5">Hitung bagi hasil pencuci otomatis setiap sore/minggu dan kelola tarif cuci per ukuran kendaraan.</p>
            </div>
            ${
              !readOnly
                ? `<div class="flex items-center gap-2">
                    <button type="button" id="cw-add-washer" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50">
                      <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Pencuci
                    </button>
                    <button type="button" id="cw-add-service" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                      <i data-lucide="plus" class="w-4 h-4"></i> Tambah Paket
                    </button>
                  </div>`
                : ''
            }
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div class="text-sm font-bold text-slate-900">Rekap Komisi Tim Pencuci</div>
              <div class="text-xs text-slate-500">${data.washers.length} pencuci aktif</div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th class="px-5 py-3">Nama Pencuci</th>
                    <th class="px-4 py-3">Skema Komisi</th>
                    <th class="px-4 py-3 text-right">Total Unit</th>
                    <th class="px-4 py-3 text-right">Belum Dicairkan</th>
                    <th class="px-4 py-3 text-right">Sudah Dibayar</th>
                    <th class="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${washerStats
                    .map(
                      ({ washer, totalUnits, unpaidCount, pendingAmt, paidAmt }) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-5 py-3">
                            <div class="font-bold text-slate-900">${escapeHtml(washer.name)}</div>
                            <div class="text-[11px] text-slate-500">${escapeHtml(washer.role || 'Tim Cuci')}</div>
                          </td>
                          <td class="px-4 py-3 font-mono text-slate-700">
                            ${washer.commission_type === 'flat' ? `${formatRp(washer.commission_value)} / unit` : `${washer.commission_value}% / nota`}
                          </td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums font-semibold">${totalUnits} unit</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums font-bold ${pendingAmt > 0 ? 'text-amber-700' : 'text-slate-400'}">
                            ${formatRp(pendingAmt)} ${unpaidCount > 0 ? `(${unpaidCount})` : ''}
                          </td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">${formatRp(paidAmt)}</td>
                          <td class="px-5 py-3 text-right">
                            ${
                              !readOnly && pendingAmt > 0
                                ? `<button type="button" data-cw-payout="${washer.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                                    Cairkan & Slip
                                  </button>`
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

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div class="text-sm font-bold text-slate-900">Daftar Paket Cuci & Add-On</div>
              <div class="text-xs text-slate-500">${data.services.length} layanan</div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th class="px-5 py-3">Nama Layanan</th>
                    <th class="px-4 py-3">Ukuran / Kategori</th>
                    <th class="px-4 py-3 text-right">Tarif</th>
                    <th class="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${data.services
                    .map(
                      (s) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-5 py-3">
                            <div class="font-bold text-slate-900">${escapeHtml(s.name)}</div>
                            <div class="text-[11px] text-slate-500">${escapeHtml(s.desc || '-')}</div>
                          </td>
                          <td class="px-4 py-3 text-slate-600">${s.is_addon ? 'Add-On Tambahan' : escapeHtml(s.size)}</td>
                          <td class="px-4 py-3 text-right font-mono font-bold text-emerald-700 tabular-nums">${formatRp(s.price)}</td>
                          <td class="px-5 py-3 text-right">
                            ${
                              !readOnly
                                ? `<button type="button" data-cw-del-svc="${s.id}" class="text-rose-600 hover:underline font-semibold">Hapus</button>`
                                : '-'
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

      refreshIcons();

      const addWasherBtn = document.getElementById('cw-add-washer');
      if (addWasherBtn) {
        addWasherBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Tukang Cuci</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="cw-washer-form" class="p-5 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pencuci / Tim *</label>
                  <input type="text" name="name" required placeholder="contoh: Dedi / Tim Bay 2" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Komisi</label>
                    <select name="commission_type" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                      <option value="percent">Persentase (%)</option>
                      <option value="flat">Flat per Unit (Rp)</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Nilai Komisi *</label>
                    <input type="number" name="commission_value" required min="1" value="30" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                </div>
                <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Simpan Pencuci</button>
              </form>
            </div>
          `);
          const f = document.getElementById('cw-washer-form');
          if (f) {
            f.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(f);
              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.washers.push({
                  id: 'wsh-' + Date.now(),
                  name: String(fd.get('name') || '').trim(),
                  role: 'Tim Pencuci',
                  commission_type: fd.get('commission_type') === 'flat' ? 'flat' : 'percent',
                  commission_value: Math.max(0, Number(fd.get('commission_value') || 0)),
                });
              });
              UI.closeModal();
              UI.toast('Tukang cuci berhasil ditambahkan.', 'success');
              if (typeof onMutate === 'function') onMutate();
            });
          }
        });
      }

      const addSvcBtn = document.getElementById('cw-add-service');
      if (addSvcBtn) {
        addSvcBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Paket Cuci / Add-On</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="cw-svc-form" class="p-5 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Paket / Add-On *</label>
                  <input type="text" name="name" required placeholder="contoh: Cuci Salju + Vakum SUV" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Ukuran Kendaraan</label>
                    <select name="size" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                      ${VEHICLE_SIZES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
                      <option value="Semua">Semua Ukuran</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif (Rp) *</label>
                    <input type="number" name="price" required min="1000" step="1000" value="55000" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                </div>
                <label class="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" name="is_addon" class="rounded" /> Jadikan sebagai Add-On Tambahan
                </label>
                <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Simpan Layanan</button>
              </form>
            </div>
          `);
          const f = document.getElementById('cw-svc-form');
          if (f) {
            f.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(f);
              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.services.push({
                  id: 'cws-' + Date.now(),
                  name: String(fd.get('name') || '').trim(),
                  size: String(fd.get('size') || 'Semua'),
                  price: Math.max(0, Number(fd.get('price') || 0)),
                  is_addon: fd.get('is_addon') === 'on',
                  desc: fd.get('is_addon') === 'on' ? 'Perawatan tambahan' : 'Paket cuci standar',
                });
              });
              UI.closeModal();
              UI.toast('Paket layanan berhasil ditambahkan.', 'success');
              if (typeof onMutate === 'function') onMutate();
            });
          }
        });
      }

      container.querySelectorAll('[data-cw-payout]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wId = btn.getAttribute('data-cw-payout');
          const stat = washerStats.find((x) => x.washer.id === wId);
          if (!stat || stat.pendingAmt <= 0) return;
          const slipNo = 'SLIP-CW-' + String(Date.now()).slice(-4);
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            t.data.orders.forEach((o) => {
              if (!o.voided && o.washer_id === wId && !o.commission_paid) {
                o.commission_paid = true;
                o.commission_slip_no = slipNo;
              }
            });
            t.data.commission_payouts.unshift({
              id: 'pay-' + Date.now(),
              slip_no: slipNo,
              date: todayISO(),
              washer_name: stat.washer.name,
              units: stat.unpaidCount,
              amount: stat.pendingAmt,
            });
            t.cashflow.unshift({
              id: 'cf-' + Date.now(),
              date: todayISO(),
              type: 'out',
              category: 'Komisi Tukang Cuci',
              desc: `${slipNo} · Komisi ${stat.washer.name} (${stat.unpaidCount} unit)`,
              amount: stat.pendingAmt,
            });
          });
          UI.toast(`Komisi ${stat.washer.name} sebesar ${formatRp(stat.pendingAmt)} dicatat ke BKU.`, 'success');
          UI.openPrintPreview({
            tenant,
            defaultPaper: '58mm',
            title: `Slip Komisi ${stat.washer.name}`,
            html58: `
              <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
                <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
                <div class="text-[10px]">SLIP KOMISI PENCUCI</div>
              </div>
              <div class="space-y-1 text-[11px]">
                <div>No. Slip: ${escapeHtml(slipNo)}</div>
                <div>Tanggal : ${formatDateID(todayISO())}</div>
                <div>Pencuci : <strong>${escapeHtml(stat.washer.name)}</strong></div>
                <div>Jumlah  : ${stat.unpaidCount} kendaraan</div>
              </div>
              <div class="border-t border-dashed border-slate-400 mt-2 pt-2 flex justify-between font-bold">
                <span>TOTAL KOMISI</span>
                <span>${formatRp(stat.pendingAmt)}</span>
              </div>
            `,
          });
          if (typeof onMutate === 'function') onMutate();
        });
      });

      container.querySelectorAll('[data-cw-del-svc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-cw-del-svc');
          API.updateTenant(tenant.id, (t) => {
            t.data.services = (t.data.services || []).filter((s) => s.id !== id);
          });
          UI.toast('Layanan dihapus.', 'info');
          if (typeof onMutate === 'function') onMutate();
        });
      });
    },

    /* ---------------- 5. MEMBER LOYALITAS (PLAT NOMOR) ---------------- */
    renderMemberView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const target = Number(data.loyalty_target || 5);

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Member & Kupon Loyalitas Digital</h1>
              <p class="text-xs text-slate-500 mt-0.5">Otomatis melacak kunjungan per Plat Nomor. Cuci ${target}x langsung berhak 1x cuci utama gratis.</p>
            </div>
          </div>

          <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            ${
              data.members.length === 0
                ? '<div class="sm:col-span-2 lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Belum ada member tercatat. Member otomatis terbentuk saat mencatat kendaraan di Kasir Masuk.</div>'
                : data.members
                    .map((m) => {
                      const stamps = Number(m.stamps || 0);
                      const pct = Math.min(100, Math.round((stamps / target) * 100));
                      const ready = stamps >= target;
                      return `
                        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                          <div class="flex items-start justify-between gap-2">
                            <div>
                              <span class="font-mono text-xs font-extrabold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">${escapeHtml(m.plate_no)}</span>
                              <div class="text-sm font-bold text-slate-900 mt-1">${escapeHtml(m.name || 'Pelanggan')}</div>
                              <div class="text-xs text-slate-500">${escapeHtml(m.vehicle_name || m.vehicle_size)} · ${Number(m.total_visits || 0)}x kunjungan</div>
                            </div>
                            <div class="text-right">
                              <div class="font-mono text-xs font-bold ${ready ? 'text-emerald-700' : 'text-slate-700'} tabular-nums">${stamps}/${target}</div>
                              <div class="text-[11px] text-slate-400">Stempel</div>
                            </div>
                          </div>

                          <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div class="h-full rounded-full ${ready ? 'bg-emerald-600' : 'bg-cyan-500'}" style="width:${pct}%"></div>
                          </div>

                          <div class="flex items-center justify-between text-xs pt-1">
                            <span class="text-slate-500">Total: <strong class="font-mono text-slate-800">${formatRp(m.total_spent || 0)}</strong></span>
                            ${
                              m.wa
                                ? `<button type="button" data-mem-wa="${m.id}" class="inline-flex items-center gap-1 text-emerald-700 font-bold hover:underline">
                                    <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> ${ready ? 'Info Gratis Cuci' : 'Sapa WA'}
                                  </button>`
                                : '<span class="text-slate-400 text-[11px]">Tanpa WA</span>'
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

      container.querySelectorAll('[data-mem-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const m = data.members.find((x) => x.id === btn.getAttribute('data-mem-wa'));
          if (!m || !m.wa) return;
          const stamps = Number(m.stamps || 0);
          const ready = stamps >= target;
          const msg = ready
            ? `Halo Kak ${m.name || ''}, kabar gembira dari *${tenant.name}*! Kartu member kendaraan *${m.plate_no}* sudah mencapai *${stamps}/${target} stempel* dan berhak *GRATIS 1x Cuci Utama*. Yuk mampir hari ini!`
            : `Halo Kak ${m.name || ''}, kendaraan *${m.plate_no}* saat ini punya *${stamps}/${target} stempel* cuci di *${tenant.name}*. Tinggal ${target - stamps}x cuci lagi untuk dapat Gratis 1x Cuci!`;
          UI.openWaModal({ phone: m.wa, title: `Kirim WA Member ${m.plate_no}`, message: msg });
        });
      });
    },

    sendWaNotification(tenant, order) {
      const sisa = Math.max(0, Number(order.total || 0) - Number(order.paid || 0));
      const msg = [
        `Halo Kak *${order.customer_name || 'Pelanggan'}*,`,
        `Update kendaraan *${order.plate_no}* (${order.vehicle_name}) di *${tenant.name}*:`,
        `• No. Nota: ${order.receipt_no}`,
        `• Status Saat Ini: *${order.stage}*`,
        `• Total: ${formatRp(order.total)} (${sisa > 0 ? 'Sisa bayar ' + formatRp(sisa) : 'LUNAS'})`,
        order.stage === 'Siap Ambil' ? `\nKendaraan Anda sudah bersih kinclong & siap diambil. Terima kasih!` : `\nKami akan kabari kembali saat kendaraan selesai dicuci.`,
      ].join('\n');
      UI.openWaModal({ phone: order.customer_wa, title: `Notifikasi WA ${order.plate_no}`, message: msg });
    },

    openReceipt(tenant, order) {
      const sisa = Math.max(0, Number(order.total || 0) - Number(order.paid || 0));
      const itemsHtml = (order.items || [])
        .map(
          (it) => `
            <div class="flex justify-between gap-2">
              <span class="truncate">${escapeHtml(it.name)}</span>
              <span class="font-mono">${formatRp(it.subtotal || it.price)}</span>
            </div>
          `
        )
        .join('');

      UI.openPrintPreview({
        tenant,
        defaultPaper: '58mm',
        title: `Struk Cuci ${order.plate_no}`,
        html58: `
          <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px]">${escapeHtml((tenant.settings && tenant.settings.address) || '')}</div>
          </div>
          <div class="space-y-0.5 text-[11px] mb-2">
            <div>Nota   : ${escapeHtml(order.receipt_no)}</div>
            <div>Tanggal: ${formatDateID(order.date)} ${escapeHtml(order.time || '')}</div>
            <div>Plat No: <strong>${escapeHtml(order.plate_no)}</strong> (${escapeHtml(order.vehicle_size)})</div>
            <div>Unit   : ${escapeHtml(order.vehicle_name)}</div>
            <div>Pencuci: ${escapeHtml(order.washer_name)}</div>
          </div>
          <div class="border-t border-b border-dashed border-slate-400 py-2 space-y-1 text-[11px]">
            ${itemsHtml}
            ${
              Number(order.discount_loyalty || 0) > 0
                ? `<div class="flex justify-between"><span>Promo Kupon Member</span><span>-${formatRp(order.discount_loyalty)}</span></div>`
                : ''
            }
          </div>
          <div class="pt-2 space-y-1 text-[11px]">
            <div class="flex justify-between font-bold"><span>TOTAL</span><span>${formatRp(order.total)}</span></div>
            <div class="flex justify-between"><span>Bayar (${escapeHtml(order.method)})</span><span>${formatRp(order.paid)}</span></div>
            ${sisa > 0 ? `<div class="flex justify-between font-bold"><span>SISA BAYAR</span><span>${formatRp(sisa)}</span></div>` : ''}
          </div>
          <div class="text-center text-[10px] mt-3 pt-2 border-t border-dashed border-slate-400">
            Terima kasih! Cuci ${Number((tenant.data && tenant.data.loyalty_target) || 5)}x Gratis 1x Cuci Utama.
          </div>
        `,
      });
    },
  };

  global.AppCuciMobil = AppCuciMobil;
})(window);
