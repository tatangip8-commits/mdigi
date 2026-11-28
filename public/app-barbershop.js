/* ==========================================================================
   mdigi.my.id — app-barbershop.js
   Modul Lengkap: MDIGI BARBERSHOP, SALON & REFLEKSI (app_type: 'barbershop')
   - Dashboard Barbershop & Grafik Analitik Owner otomatis
   - Kasir Gabungan Jasa + Produk Retail (Potong Stok Otomatis, HPP Laba,
     Komisi Capster Terpisah % Jasa vs % Produk, QRIS 0% & Struk 58mm)
   - Booking Slot & Antrean Kursi per Capster/Terapis
   - Rekap Komisi Capster + Cairkan ke BKU & Slip Komisi, Katalog Jasa & Produk
   - Database Pelanggan, Riwayat Gaya Potong & Pengingat WA Repeat Order (>=21 hr)
   ========================================================================== */

(function (global) {
  'use strict';

  const AppBarbershop = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Barber', icon: 'layout-dashboard' },
        { id: 'kasir', label: 'Kasir Jasa & Produk', icon: 'scissors' },
        { id: 'antrean', label: 'Booking & Antrean', icon: 'calendar-clock' },
        { id: 'capster', label: 'Capster & Katalog', icon: 'users' },
        { id: 'pelanggan', label: 'Pelanggan & WA', icon: 'heart-handshake' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('barbershop', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      if (!Array.isArray(tenant.data.capsters)) tenant.data.capsters = [];
      if (!Array.isArray(tenant.data.services)) tenant.data.services = [];
      if (!Array.isArray(tenant.data.products)) tenant.data.products = [];
      if (!Array.isArray(tenant.data.bookings)) tenant.data.bookings = [];
      if (!Array.isArray(tenant.data.customers)) tenant.data.customers = [];
      if (!Array.isArray(tenant.data.transactions)) tenant.data.transactions = [];
      if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
      return tenant.data;
    },

    daysSince(isoDate) {
      if (!isoDate) return 0;
      const diff = Date.now() - new Date(isoDate + 'T00:00:00').getTime();
      return Math.max(0, Math.floor(diff / 86400000));
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('barbershop', role, 'can_edit', tenant);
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
        this.renderAntreanView(container, tenant, { readOnly, onMutate, onNavigate });
        return;
      }
      if (tab === 'capster') {
        this.renderCapsterView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'pelanggan') {
        this.renderPelangganView(container, tenant, { readOnly, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD BARBERSHOP ---------------- */
    renderDashboard(container, tenant, { readOnly, onMutate, onNavigate }) {
      const data = this.ensureData(tenant);
      const today = todayISO();
      const curMonth = currentMonthISO();
      const txs = data.transactions.filter((x) => !x.voided);

      const todayTx = txs.filter((x) => x.date === today);
      const todayRevenue = todayTx.reduce((s, x) => s + Number(x.total || 0), 0);
      const activeBookings = data.bookings.filter((b) => b.status !== 'Selesai' && b.status !== 'Batal');
      const dueRepeatCustomers = data.customers.filter((c) => this.daysSince(c.last_visit) >= 21);
      const unpaidCommTx = txs.filter((x) => !x.commission_paid && Number(x.commission_total || 0) > 0);
      const pendingComm = unpaidCommTx.reduce((s, x) => s + Number(x.commission_total || 0), 0);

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
        activeBookings.length === 0
          ? ''
          : activeBookings
              .slice(0, 6)
              .map(
                (b) => `
                  <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">${escapeHtml(b.slot_time || 'Walk-in')}</span>
                        <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(b.customer_name)}</span>
                        <span class="text-xs font-semibold ${b.status === 'Dilayani' ? 'text-emerald-700' : 'text-amber-700'}">· ${escapeHtml(b.status)}</span>
                      </div>
                      <div class="text-xs text-slate-500 mt-0.5 truncate">Capster: ${escapeHtml(b.capster_name)} · Layanan: ${escapeHtml(b.service_name || '-')}</div>
                    </div>
                    <div class="shrink-0 flex items-center gap-2">
                      ${
                        b.customer_wa
                          ? `<button type="button" data-bb-wa="${b.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                            </button>`
                          : ''
                      }
                      ${
                        !readOnly
                          ? `<button type="button" data-bb-serve="${b.id}" class="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                              ${b.status === 'Menunggu' ? 'Mulai Layani' : 'Ke Kasir'}
                            </button>`
                          : ''
                      }
                    </div>
                  </div>
                `
              )
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Barbershop — ${tenant.name}`,
        subtitle: `${data.capsters.length} capster/terapis · ${data.customers.length} pelanggan tercatat · Periode ${curMonth}`,
        primaryAction: !readOnly ? { id: 'bb-go-kasir', label: 'Buka Kasir POS', icon: 'scissors', tab: 'kasir' } : null,
        secondaryAction: !readOnly ? { id: 'bb-go-antrean', label: 'Booking & Antrean', icon: 'calendar-clock', tab: 'antrean' } : null,
        todoTitle: 'Aktivitas Kursi & Pelanggan',
        todos: [
          {
            label: 'Antrean & Booking',
            value: activeBookings.length,
            tone: activeBookings.length > 0 ? 'cyan' : 'emerald',
            tab: 'antrean',
            hint: `${activeBookings.filter((b) => b.status === 'Dilayani').length} sedang di kursi`,
          },
          {
            label: 'Pelanggan Hari Ini',
            value: todayTx.length,
            tone: 'emerald',
            tab: 'kasir',
            hint: `Omzet ${formatRp(todayRevenue)}`,
          },
          {
            label: 'Waktunya Potong Lagi',
            value: dueRepeatCustomers.length,
            tone: dueRepeatCustomers.length > 0 ? 'amber' : 'emerald',
            tab: 'pelanggan',
            hint: '≥ 21 hari sejak terakhir',
          },
          {
            label: 'Komisi Belum Cair',
            value: unpaidCommTx.length,
            tone: unpaidCommTx.length > 0 ? 'amber' : 'emerald',
            tab: 'capster',
            hint: formatRp(pendingComm),
          },
        ],
        shortcuts: !readOnly
          ? [
              { label: 'Kasir Jasa+Produk', sub: 'QRIS 0% & struk 58mm', icon: 'scissors', tab: 'kasir', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Booking Kursi', sub: 'Jadwal per capster', icon: 'calendar-clock', tab: 'antrean', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Komisi Capster', sub: 'Beda % jasa & produk', icon: 'users', tab: 'capster', accent: 'bg-amber-50 text-amber-700' },
              { label: 'Follow-Up WA', sub: 'Pengingat potong', icon: 'heart-handshake', tab: 'pelanggan', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [],
        kpis: [
          { label: 'Omzet Hari Ini', value: formatRp(todayRevenue), tone: 'emerald', sub: `${todayTx.length} transaksi selesai` },
          { label: 'Saldo Kas (BKU)', value: formatSignedRp(saldoKas), tone: saldoKas < 0 ? 'rose' : 'default', sub: `Masuk ${formatRp(totalIn)}` },
          { label: labaBulan < 0 ? 'Rugi Bulan Ini' : 'Laba Bulan Ini', value: formatSignedRp(labaBulan), tone: labaBulan < 0 ? 'rose' : 'emerald', sub: `Keluar ${formatRp(monthOut)}` },
          { label: 'Komisi Pending', value: formatRp(pendingComm), tone: pendingComm > 0 ? 'amber' : 'default', sub: `${unpaidCommTx.length} nota capster` },
        ],
        listSection: {
          title: 'Antrean & Booking Aktif',
          subtitle: `${activeBookings.length} pelanggan menunggu / sedang dilayani`,
          actionLabel: 'Kelola Antrean',
          actionTab: 'antrean',
          emptyText: 'Belum ada antrean kursi aktif. Catat walk-in atau booking baru dari menu Booking & Antrean.',
          rowsHtml,
        },
        tenant,
        onNavigate,
      });

      container.querySelectorAll('[data-bb-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = data.bookings.find((x) => x.id === btn.getAttribute('data-bb-wa'));
          if (!b || !b.customer_wa) return;
          UI.openWaModal({
            phone: b.customer_wa,
            title: `Konfirmasi Booking ${b.customer_name}`,
            message: `Halo Kak *${b.customer_name}*, giliran layanan *${b.service_name}* bersama capster *${b.capster_name}* di *${tenant.name}* (${b.slot_time || 'sekarang'}) sudah siap. Ditunggu ya Kak!`,
          });
        });
      });

      container.querySelectorAll('[data-bb-serve]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = data.bookings.find((x) => x.id === btn.getAttribute('data-bb-serve'));
          if (!b) return;
          if (b.status === 'Menunggu') {
            API.updateTenant(tenant.id, (t) => {
              const target = (t.data.bookings || []).find((x) => x.id === b.id);
              if (target) target.status = 'Dilayani';
            });
            UI.toast(`${b.customer_name} mulai dilayani oleh ${b.capster_name}.`, 'success');
            if (typeof onMutate === 'function') onMutate();
          } else if (typeof onNavigate === 'function') {
            this._pendingBookingId = b.id;
            onNavigate('kasir');
          }
        });
      });
    },

    /* ---------------- 2. KASIR GABUNGAN JASA + PRODUK ---------------- */
    renderKasirView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const pendingBooking = this._pendingBookingId
        ? data.bookings.find((b) => b.id === this._pendingBookingId && b.status !== 'Selesai')
        : null;

      let cart = [];
      if (pendingBooking && pendingBooking.service_id) {
        const svc = data.services.find((s) => s.id === pendingBooking.service_id);
        if (svc) cart.push({ kind: 'service', id: svc.id, name: svc.name, price: Number(svc.price || 0), cost: 0, qty: 1 });
      }
      let selectedCapsterId = (pendingBooking && pendingBooking.capster_id) || (data.capsters[0] ? data.capsters[0].id : '');
      let customerName = (pendingBooking && pendingBooking.customer_name) || '';
      let customerWa = (pendingBooking && pendingBooking.customer_wa) || '';
      let styleNote = '';

      const draw = () => {
        const capster = data.capsters.find((c) => c.id === selectedCapsterId) || data.capsters[0] || null;
        const serviceSubtotal = cart.filter((i) => i.kind === 'service').reduce((s, i) => s + i.price * i.qty, 0);
        const productSubtotal = cart.filter((i) => i.kind === 'product').reduce((s, i) => s + i.price * i.qty, 0);
        const total = serviceSubtotal + productSubtotal;
        const commService = capster ? Math.round((serviceSubtotal * Number(capster.service_comm_pct || 0)) / 100) : 0;
        const commProduct = capster ? Math.round((productSubtotal * Number(capster.product_comm_pct || 0)) / 100) : 0;
        const commTotal = commService + commProduct;

        container.innerHTML = `
          <div class="space-y-5">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Kasir Barbershop & Penjualan Produk</h1>
              <p class="text-xs text-slate-500 mt-0.5">Gabungkan jasa potong/treatment dengan pomade/vitamin dalam 1 struk. Komisi capster otomatis dibedakan antara Jasa vs Produk.</p>
            </div>

            <div class="grid lg:grid-cols-12 gap-5">
              <!-- Catalog -->
              <div class="lg:col-span-7 space-y-4">
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div class="text-sm font-bold text-slate-900">Menu Jasa & Treatment</div>
                  <div class="grid sm:grid-cols-2 gap-2.5">
                    ${data.services
                      .map(
                        (s) => `
                          <button type="button" data-bb-add-svc="${s.id}" class="p-3 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 text-left transition-colors">
                            <div class="flex items-center justify-between gap-2">
                              <span class="text-xs font-bold text-slate-900">${escapeHtml(s.name)}</span>
                              <span class="font-mono text-xs font-bold text-emerald-700 tabular-nums">${formatRp(s.price)}</span>
                            </div>
                            <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(s.duration || '30 mnt')} · ${escapeHtml(s.category || 'Jasa')}</div>
                          </button>
                        `
                      )
                      .join('')}
                  </div>
                </div>

                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div class="text-sm font-bold text-slate-900">Produk Grooming & Retail (Potong Stok Otomatis)</div>
                  <div class="grid sm:grid-cols-2 gap-2.5">
                    ${data.products
                      .map(
                        (p) => `
                          <button type="button" data-bb-add-prd="${p.id}" ${Number(p.stock || 0) <= 0 ? 'disabled' : ''} class="p-3 rounded-xl border border-slate-200 hover:border-cyan-400 hover:bg-cyan-50/40 disabled:opacity-50 text-left transition-colors">
                            <div class="flex items-center justify-between gap-2">
                              <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml(p.name)}</span>
                              <span class="font-mono text-xs font-bold text-cyan-700 tabular-nums shrink-0">${formatRp(p.price)}</span>
                            </div>
                            <div class="text-[11px] ${Number(p.stock || 0) <= 3 ? 'text-rose-600 font-semibold' : 'text-slate-500'} mt-0.5">
                              Stok: ${Number(p.stock || 0)} pcs
                            </div>
                          </button>
                        `
                      )
                      .join('')}
                  </div>
                </div>
              </div>

              <!-- Checkout -->
              <form id="bb-checkout-form" class="lg:col-span-5">
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 sticky top-20">
                  <div class="text-sm font-bold text-slate-900">Ringkasan Transaksi</div>

                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Capster / Terapis Pelaksana</label>
                    <select id="bb-capster-sel" name="capster_id" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white">
                      ${data.capsters
                        .map(
                          (c) =>
                            `<option value="${escapeHtml(c.id)}" ${c.id === selectedCapsterId ? 'selected' : ''}>${escapeHtml(c.name)} (Jasa ${c.service_comm_pct}% · Produk ${c.product_comm_pct}%)</option>`
                        )
                        .join('')}
                    </select>
                  </div>

                  <div class="grid grid-cols-2 gap-2.5">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pelanggan</label>
                      <input type="text" id="bb-cust-name" name="customer_name" value="${escapeHtml(customerName)}" placeholder="Walk-in / Nama" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp</label>
                      <input type="text" id="bb-cust-wa" name="customer_wa" value="${escapeHtml(customerWa)}" placeholder="0812xxxx" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs" />
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Gaya Potong / Treatment</label>
                    <input type="text" id="bb-style-note" name="style_note" value="${escapeHtml(styleNote)}" placeholder="contoh: Low fade, atas sisir kanan, tanpa pomade" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs" />
                  </div>

                  <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                    ${
                      cart.length === 0
                        ? '<div class="text-xs text-slate-400 text-center py-2">Klik layanan atau produk di samping untuk menambah ke keranjang.</div>'
                        : cart
                            .map(
                              (it, idx) => `
                                <div class="flex items-center justify-between gap-2 text-xs">
                                  <div class="min-w-0">
                                    <span class="font-semibold text-slate-800 truncate">${escapeHtml(it.name)}</span>
                                    <span class="text-[11px] text-slate-500"> · ${it.kind === 'service' ? 'Jasa' : 'Produk'} ×${it.qty}</span>
                                  </div>
                                  <div class="flex items-center gap-2 shrink-0">
                                    <span class="font-mono font-bold tabular-nums">${formatRp(it.price * it.qty)}</span>
                                    <button type="button" data-bb-rm="${idx}" class="text-rose-500 hover:text-rose-700 font-bold">×</button>
                                  </div>
                                </div>
                              `
                            )
                            .join('')
                    }
                    <div class="pt-2 border-t border-slate-200 space-y-1">
                      <div class="flex justify-between text-xs text-slate-600">
                        <span>Estimasi Komisi ${escapeHtml(capster ? capster.name : 'Capster')}</span>
                        <span class="font-mono font-semibold text-amber-700 tabular-nums">${formatRp(commTotal)}</span>
                      </div>
                      <div class="flex justify-between items-center pt-1">
                        <span class="text-sm font-bold text-slate-900">TOTAL BAYAR</span>
                        <span class="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">${formatRp(total)}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
                    <select name="method" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white">
                      <option value="Tunai">Tunai</option>
                      <option value="QRIS">QRIS Dinamis 0%</option>
                      <option value="Transfer">Transfer Bank</option>
                    </select>
                  </div>

                  <button type="submit" ${readOnly || cart.length === 0 ? 'disabled' : ''} class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 transition-colors">
                    <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                    Selesaikan & Cetak Struk 58mm
                  </button>
                </div>
              </form>
            </div>
          </div>
        `;

        refreshIcons();

        const capSel = document.getElementById('bb-capster-sel');
        if (capSel) {
          capSel.addEventListener('change', (e) => {
            selectedCapsterId = e.target.value;
            draw();
          });
        }
        const cn = document.getElementById('bb-cust-name');
        if (cn) cn.addEventListener('input', (e) => { customerName = e.target.value; });
        const cw = document.getElementById('bb-cust-wa');
        if (cw) cw.addEventListener('input', (e) => { customerWa = e.target.value; });
        const sn = document.getElementById('bb-style-note');
        if (sn) sn.addEventListener('input', (e) => { styleNote = e.target.value; });

        container.querySelectorAll('[data-bb-add-svc]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const svc = data.services.find((s) => s.id === btn.getAttribute('data-bb-add-svc'));
            if (!svc) return;
            const ex = cart.find((i) => i.kind === 'service' && i.id === svc.id);
            if (ex) ex.qty += 1;
            else cart.push({ kind: 'service', id: svc.id, name: svc.name, price: Number(svc.price || 0), cost: 0, qty: 1 });
            draw();
          });
        });

        container.querySelectorAll('[data-bb-add-prd]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const prd = data.products.find((p) => p.id === btn.getAttribute('data-bb-add-prd'));
            if (!prd) return;
            const ex = cart.find((i) => i.kind === 'product' && i.id === prd.id);
            const curQty = ex ? ex.qty : 0;
            if (curQty >= Number(prd.stock || 0)) {
              UI.toast(`Stok ${prd.name} tidak mencukupi.`, 'error');
              return;
            }
            if (ex) ex.qty += 1;
            else cart.push({ kind: 'product', id: prd.id, name: prd.name, price: Number(prd.price || 0), cost: Number(prd.cost || 0), qty: 1 });
            draw();
          });
        });

        container.querySelectorAll('[data-bb-rm]').forEach((btn) => {
          btn.addEventListener('click', () => {
            cart.splice(Number(btn.getAttribute('data-bb-rm')), 1);
            draw();
          });
        });

        const form = document.getElementById('bb-checkout-form');
        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (readOnly || cart.length === 0) return;
            const method = String(new FormData(form).get('method') || 'Tunai');
            const cleanName = String(customerName || '').trim() || 'Pelanggan Walk-in';
            const cleanWa = normalizePhone(customerWa || '');
            const cleanStyle = String(styleNote || '').trim();
            const receiptNo = 'BRB-' + String(Date.now()).slice(-5);
            const productCost = cart.filter((i) => i.kind === 'product').reduce((s, i) => s + i.cost * i.qty, 0);
            const profit = total - productCost - commTotal;

            const commit = () => {
              const newTx = {
                id: 'btx-' + Date.now(),
                receipt_no: receiptNo,
                date: todayISO(),
                time: new Date().toTimeString().slice(0, 5),
                capster_id: capster ? capster.id : '',
                capster_name: capster ? capster.name : '-',
                customer_name: cleanName,
                customer_wa: cleanWa,
                style_note: cleanStyle,
                items: cart.map((i) => ({ ...i, subtotal: i.price * i.qty })),
                service_total: serviceSubtotal,
                product_total: productSubtotal,
                commission_service: commService,
                commission_product: commProduct,
                commission_total: commTotal,
                commission_paid: false,
                total,
                profit,
                method,
              };

              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.transactions.unshift(newTx);
                // Deduct product stock
                cart
                  .filter((i) => i.kind === 'product')
                  .forEach((ci) => {
                    const p = t.data.products.find((x) => x.id === ci.id);
                    if (p) p.stock = Math.max(0, Number(p.stock || 0) - ci.qty);
                  });
                // Complete booking if linked
                if (pendingBooking) {
                  const bk = t.data.bookings.find((b) => b.id === pendingBooking.id);
                  if (bk) bk.status = 'Selesai';
                }
                // Upsert customer history
                if (cleanName !== 'Pelanggan Walk-in' || cleanWa) {
                  let cust = t.data.customers.find(
                    (c) => (cleanWa && c.wa === cleanWa) || c.name.toLowerCase() === cleanName.toLowerCase()
                  );
                  if (!cust) {
                    t.data.customers.unshift({
                      id: 'bbc-' + Date.now(),
                      name: cleanName,
                      wa: cleanWa,
                      favorite_capster: capster ? capster.name : '-',
                      last_style: cleanStyle || (cart[0] ? cart[0].name : '-'),
                      last_visit: todayISO(),
                      visits: 1,
                      total_spent: total,
                    });
                  } else {
                    if (cleanWa) cust.wa = cleanWa;
                    if (capster) cust.favorite_capster = capster.name;
                    if (cleanStyle) cust.last_style = cleanStyle;
                    cust.last_visit = todayISO();
                    cust.visits = Number(cust.visits || 0) + 1;
                    cust.total_spent = Number(cust.total_spent || 0) + total;
                  }
                }
                t.cashflow.unshift({
                  id: 'cf-' + Date.now(),
                  date: todayISO(),
                  type: 'in',
                  category: 'Layanan Barbershop',
                  desc: `${receiptNo} · ${cleanName} (${capster ? capster.name : '-'}) [${method}]`,
                  amount: total,
                });
              });

              this._pendingBookingId = null;
              UI.toast(`Transaksi ${receiptNo} tersimpan!`, 'success');
              this.openReceipt(API.getTenant(tenant.id), newTx);
              if (typeof onMutate === 'function') onMutate();
            };

            if (method === 'QRIS') {
              UI.openDynamicQrisModal({
                title: `QRIS ${tenant.name}`,
                subtitle: `${cleanName} · Capster ${capster ? capster.name : '-'}`,
                amount: total,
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

    /* ---------------- 3. BOOKING & ANTREAN KURSI ---------------- */
    renderAntreanView(container, tenant, { readOnly, onMutate, onNavigate }) {
      const data = this.ensureData(tenant);
      const bookings = data.bookings;

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Booking Slot & Antrean Kursi</h1>
              <p class="text-xs text-slate-500 mt-0.5">Kelola antrean walk-in dan booking jam per capster agar kursi tidak bentrok.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="bb-add-booking" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                    <i data-lucide="plus" class="w-4 h-4"></i> Tambah Antrean / Booking
                  </button>`
                : ''
            }
          </div>

          <div class="grid md:grid-cols-2 gap-4">
            ${
              bookings.length === 0
                ? '<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Belum ada jadwal booking atau antrean kursi.</div>'
                : bookings
                    .map(
                      (b) => `
                        <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                          <div class="flex items-start justify-between gap-2">
                            <div>
                              <div class="flex items-center gap-2">
                                <span class="font-mono text-xs font-bold bg-slate-100 text-slate-900 px-2 py-0.5 rounded">${escapeHtml(b.slot_time || 'Walk-in')}</span>
                                <span class="text-sm font-bold text-slate-900">${escapeHtml(b.customer_name)}</span>
                              </div>
                              <div class="text-xs text-slate-500 mt-1">
                                Capster: <strong class="text-slate-700">${escapeHtml(b.capster_name)}</strong> · ${escapeHtml(b.service_name || '-')}
                              </div>
                            </div>
                            <span class="text-xs font-bold ${
                              b.status === 'Selesai' ? 'text-emerald-700' : b.status === 'Dilayani' ? 'text-cyan-700' : 'text-amber-700'
                            }">${escapeHtml(b.status)}</span>
                          </div>
                          <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                            ${
                              b.customer_wa
                                ? `<button type="button" data-bk-wa="${b.id}" class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
                                    <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA Panggil
                                  </button>`
                                : '<span class="text-[11px] text-slate-400">Tanpa WA</span>'
                            }
                            <div class="flex items-center gap-1.5">
                              ${
                                !readOnly && b.status === 'Menunggu'
                                  ? `<button type="button" data-bk-start="${b.id}" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-bold hover:bg-cyan-700">Mulai Potong</button>`
                                  : ''
                              }
                              ${
                                !readOnly && b.status !== 'Selesai'
                                  ? `<button type="button" data-bk-pay="${b.id}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">Checkout Kasir</button>`
                                  : ''
                              }
                            </div>
                          </div>
                        </div>
                      `
                    )
                    .join('')
            }
          </div>
        </div>
      `;

      refreshIcons();

      const addBtn = document.getElementById('bb-add-booking');
      if (addBtn) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Booking / Antrean</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bb-booking-form" class="p-5 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pelanggan *</label>
                  <input type="text" name="customer_name" required placeholder="Nama pelanggan" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp</label>
                    <input type="text" name="customer_wa" placeholder="0812xxxx" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Slot</label>
                    <input type="time" name="slot_time" value="14:00" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Capster / Terapis</label>
                  <select name="capster_id" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                    ${data.capsters.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Layanan Utama</label>
                  <select name="service_id" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                    ${data.services.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${formatRp(s.price)})</option>`).join('')}
                  </select>
                </div>
                <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Simpan Antrean</button>
              </form>
            </div>
          `);
          const f = document.getElementById('bb-booking-form');
          if (f) {
            f.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(f);
              const cap = data.capsters.find((c) => c.id === fd.get('capster_id')) || data.capsters[0];
              const svc = data.services.find((s) => s.id === fd.get('service_id')) || data.services[0];
              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.bookings.unshift({
                  id: 'bk-' + Date.now(),
                  date: todayISO(),
                  slot_time: String(fd.get('slot_time') || 'Walk-in'),
                  customer_name: String(fd.get('customer_name') || '').trim(),
                  customer_wa: normalizePhone(fd.get('customer_wa') || ''),
                  capster_id: cap ? cap.id : '',
                  capster_name: cap ? cap.name : '-',
                  service_id: svc ? svc.id : '',
                  service_name: svc ? svc.name : '-',
                  status: 'Menunggu',
                });
              });
              UI.closeModal();
              UI.toast('Antrean/booking berhasil ditambahkan.', 'success');
              if (typeof onMutate === 'function') onMutate();
            });
          }
        });
      }

      container.querySelectorAll('[data-bk-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = data.bookings.find((x) => x.id === btn.getAttribute('data-bk-wa'));
          if (b && b.customer_wa) {
            UI.openWaModal({
              phone: b.customer_wa,
              title: `Panggil ${b.customer_name}`,
              message: `Halo Kak *${b.customer_name}*, giliran *${b.service_name}* bersama *${b.capster_name}* di *${tenant.name}* (${b.slot_time}) sudah siap. Silakan menuju kursi ya Kak!`,
            });
          }
        });
      });

      container.querySelectorAll('[data-bk-start]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-bk-start');
          API.updateTenant(tenant.id, (t) => {
            const bk = (t.data.bookings || []).find((x) => x.id === id);
            if (bk) bk.status = 'Dilayani';
          });
          UI.toast('Status diperbarui menjadi Dilayani.', 'success');
          if (typeof onMutate === 'function') onMutate();
        });
      });

      container.querySelectorAll('[data-bk-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._pendingBookingId = btn.getAttribute('data-bk-pay');
          if (typeof onNavigate === 'function') onNavigate('kasir');
        });
      });
    },

    /* ---------------- 4. CAPSTER, KOMISI & KATALOG ---------------- */
    renderCapsterView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const txs = data.transactions.filter((x) => !x.voided);

      const capStats = data.capsters.map((c) => {
        const cTx = txs.filter((x) => x.capster_id === c.id);
        const unpaid = cTx.filter((x) => !x.commission_paid && Number(x.commission_total || 0) > 0);
        const pendingSvc = unpaid.reduce((s, x) => s + Number(x.commission_service || 0), 0);
        const pendingPrd = unpaid.reduce((s, x) => s + Number(x.commission_product || 0), 0);
        const pendingTotal = pendingSvc + pendingPrd;
        return { capster: c, totalTx: cTx.length, unpaidCount: unpaid.length, pendingSvc, pendingPrd, pendingTotal };
      });

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Komisi Capster & Katalog Jasa/Produk</h1>
              <p class="text-xs text-slate-500 mt-0.5">Persentase komisi Jasa & Produk terpisah otomatis per capster dan langsung tercatat ke BKU saat dicairkan.</p>
            </div>
            ${
              !readOnly
                ? `<div class="flex items-center gap-2">
                    <button type="button" id="bb-add-capster" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50">+ Capster</button>
                    <button type="button" id="bb-add-product" class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">+ Produk Retail</button>
                  </div>`
                : ''
            }
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-slate-900">Rekap Komisi Capster / Terapis</div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th class="px-5 py-3">Capster / Terapis</th>
                    <th class="px-4 py-3">Skema (% Jasa / % Produk)</th>
                    <th class="px-4 py-3 text-right">Komisi Jasa</th>
                    <th class="px-4 py-3 text-right">Komisi Produk</th>
                    <th class="px-4 py-3 text-right">Total Pending</th>
                    <th class="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${capStats
                    .map(
                      ({ capster, unpaidCount, pendingSvc, pendingPrd, pendingTotal }) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-5 py-3">
                            <div class="font-bold text-slate-900">${escapeHtml(capster.name)}</div>
                            <div class="text-[11px] text-slate-500">${escapeHtml(capster.specialty || 'Hair Stylist')}</div>
                          </td>
                          <td class="px-4 py-3 font-mono text-slate-700">${capster.service_comm_pct}% Jasa · ${capster.product_comm_pct}% Produk</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums">${formatRp(pendingSvc)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums">${formatRp(pendingPrd)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums font-bold ${pendingTotal > 0 ? 'text-amber-700' : 'text-slate-400'}">
                            ${formatRp(pendingTotal)} ${unpaidCount > 0 ? `(${unpaidCount})` : ''}
                          </td>
                          <td class="px-5 py-3 text-right">
                            ${
                              !readOnly && pendingTotal > 0
                                ? `<button type="button" data-bb-payout="${capster.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">Cairkan & Slip</button>`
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
            <div class="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-slate-900">Stok Produk Grooming & Haircare</div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th class="px-5 py-3">Nama Produk</th>
                    <th class="px-4 py-3 text-right">Modal (HPP)</th>
                    <th class="px-4 py-3 text-right">Harga Jual</th>
                    <th class="px-4 py-3 text-right">Stok</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${data.products
                    .map(
                      (p) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-5 py-3 font-bold text-slate-900">${escapeHtml(p.name)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums text-slate-500">${formatRp(p.cost)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700">${formatRp(p.price)}</td>
                          <td class="px-4 py-3 text-right font-mono tabular-nums ${Number(p.stock || 0) <= 3 ? 'text-rose-600 font-bold' : 'text-slate-800'}">${Number(p.stock || 0)} pcs</td>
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

      const addCapBtn = document.getElementById('bb-add-capster');
      if (addCapBtn) {
        addCapBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Capster / Terapis</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bb-cap-form" class="p-5 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Capster / Terapis *</label>
                  <input type="text" name="name" required placeholder="contoh: Bang Reza" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Komisi Jasa (%)</label>
                    <input type="number" name="service_comm_pct" required min="0" max="90" value="40" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Komisi Produk (%)</label>
                    <input type="number" name="product_comm_pct" required min="0" max="50" value="10" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                </div>
                <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Simpan Capster</button>
              </form>
            </div>
          `);
          const f = document.getElementById('bb-cap-form');
          if (f) {
            f.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(f);
              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.capsters.push({
                  id: 'cap-' + Date.now(),
                  name: String(fd.get('name') || '').trim(),
                  specialty: 'Senior Barber',
                  service_comm_pct: Math.min(90, Math.max(0, Number(fd.get('service_comm_pct') || 40))),
                  product_comm_pct: Math.min(50, Math.max(0, Number(fd.get('product_comm_pct') || 10))),
                });
              });
              UI.closeModal();
              UI.toast('Capster baru berhasil ditambahkan.', 'success');
              if (typeof onMutate === 'function') onMutate();
            });
          }
        });
      }

      const addPrdBtn = document.getElementById('bb-add-product');
      if (addPrdBtn) {
        addPrdBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Produk Grooming</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="bb-prd-form" class="p-5 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Produk *</label>
                  <input type="text" name="name" required placeholder="contoh: Waterbased Pomade 100g" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div class="grid grid-cols-3 gap-2.5">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Modal</label>
                    <input type="number" name="cost" required min="0" value="35000" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Jual</label>
                    <input type="number" name="price" required min="1000" value="65000" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Stok</label>
                    <input type="number" name="stock" required min="0" value="12" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm" />
                  </div>
                </div>
                <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Simpan Produk</button>
              </form>
            </div>
          `);
          const f = document.getElementById('bb-prd-form');
          if (f) {
            f.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(f);
              API.updateTenant(tenant.id, (t) => {
                this.ensureData(t);
                t.data.products.push({
                  id: 'bpr-' + Date.now(),
                  name: String(fd.get('name') || '').trim(),
                  cost: Math.max(0, Number(fd.get('cost') || 0)),
                  price: Math.max(0, Number(fd.get('price') || 0)),
                  stock: Math.max(0, Number(fd.get('stock') || 0)),
                });
              });
              UI.closeModal();
              UI.toast('Produk berhasil ditambahkan.', 'success');
              if (typeof onMutate === 'function') onMutate();
            });
          }
        });
      }

      container.querySelectorAll('[data-bb-payout]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const capId = btn.getAttribute('data-bb-payout');
          const st = capStats.find((x) => x.capster.id === capId);
          if (!st || st.pendingTotal <= 0) return;
          const slipNo = 'SLIP-BRB-' + String(Date.now()).slice(-4);
          API.updateTenant(tenant.id, (t) => {
            (t.data.transactions || []).forEach((x) => {
              if (!x.voided && x.capster_id === capId && !x.commission_paid) {
                x.commission_paid = true;
              }
            });
            t.cashflow.unshift({
              id: 'cf-' + Date.now(),
              date: todayISO(),
              type: 'out',
              category: 'Komisi Capster',
              desc: `${slipNo} · Komisi ${st.capster.name} (Jasa ${formatRp(st.pendingSvc)} + Produk ${formatRp(st.pendingPrd)})`,
              amount: st.pendingTotal,
            });
          });
          UI.toast(`Komisi ${st.capster.name} sebesar ${formatRp(st.pendingTotal)} dicairkan.`, 'success');
          UI.openPrintPreview({
            tenant,
            defaultPaper: '58mm',
            title: `Slip Komisi ${st.capster.name}`,
            html58: `
              <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
                <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
                <div class="text-[10px]">SLIP KOMISI CAPSTER</div>
              </div>
              <div class="space-y-1 text-[11px]">
                <div>No. Slip : ${escapeHtml(slipNo)}</div>
                <div>Tanggal  : ${formatDateID(todayISO())}</div>
                <div>Capster  : <strong>${escapeHtml(st.capster.name)}</strong></div>
                <div>Kom. Jasa: ${formatRp(st.pendingSvc)}</div>
                <div>Kom. Prdk: ${formatRp(st.pendingPrd)}</div>
              </div>
              <div class="border-t border-dashed border-slate-400 mt-2 pt-2 flex justify-between font-bold">
                <span>TOTAL TERIMA</span>
                <span>${formatRp(st.pendingTotal)}</span>
              </div>
            `,
          });
          if (typeof onMutate === 'function') onMutate();
        });
      });
    },

    /* ---------------- 5. PELANGGAN & WA REPEAT ORDER ---------------- */
    renderPelangganView(container, tenant) {
      const data = this.ensureData(tenant);
      container.innerHTML = `
        <div class="space-y-5">
          <div>
            <h1 class="font-display font-extrabold text-xl text-slate-900">Pelanggan & Pengingat Repeat Order</h1>
            <p class="text-xs text-slate-500 mt-0.5">Simpan preferensi gaya potong tiap pelanggan dan kirim pengingat WhatsApp otomatis bagi yang belum potong ≥ 21 hari.</p>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th class="px-5 py-3">Pelanggan</th>
                    <th class="px-4 py-3">Gaya / Treatment Terakhir</th>
                    <th class="px-4 py-3">Capster Favorit</th>
                    <th class="px-4 py-3">Kunjungan Terakhir</th>
                    <th class="px-5 py-3 text-right">Follow-Up</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${data.customers
                    .map((c) => {
                      const days = this.daysSince(c.last_visit);
                      const due = days >= 21;
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-5 py-3">
                            <div class="font-bold text-slate-900">${escapeHtml(c.name)}</div>
                            <div class="text-[11px] text-slate-500">${Number(c.visits || 1)}x datang · Total ${formatRp(c.total_spent || 0)}</div>
                          </td>
                          <td class="px-4 py-3 text-slate-700">${escapeHtml(c.last_style || '-')}</td>
                          <td class="px-4 py-3 text-slate-600">${escapeHtml(c.favorite_capster || '-')}</td>
                          <td class="px-4 py-3">
                            <div class="font-mono text-xs text-slate-800">${formatDateID(c.last_visit)}</div>
                            <div class="text-[11px] font-semibold ${due ? 'text-amber-700' : 'text-slate-400'}">${days} hari lalu ${due ? '· Waktunya potong lagi!' : ''}</div>
                          </td>
                          <td class="px-5 py-3 text-right">
                            ${
                              c.wa
                                ? `<button type="button" data-cust-wa="${c.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                    <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> Ingatkan WA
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

      container.querySelectorAll('[data-cust-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const c = data.customers.find((x) => x.id === btn.getAttribute('data-cust-wa'));
          if (!c || !c.wa) return;
          const days = this.daysSince(c.last_visit);
          UI.openWaModal({
            phone: c.wa,
            title: `Follow-Up ${c.name}`,
            message: `Halo Kak *${c.name}*! Sudah ${days} hari nih sejak terakhir tampil rapi di *${tenant.name}* (${c.last_style || 'Haircut'} bersama *${c.favorite_capster || 'tim kami'}*). Mau kami bookingkan slot kursi minggu ini?`,
          });
        });
      });
    },

    openReceipt(tenant, tx) {
      const itemsHtml = (tx.items || [])
        .map(
          (it) => `
            <div class="flex justify-between gap-2">
              <span class="truncate">${escapeHtml(it.name)} ×${it.qty}</span>
              <span class="font-mono">${formatRp(it.subtotal)}</span>
            </div>
          `
        )
        .join('');
      UI.openPrintPreview({
        tenant,
        defaultPaper: '58mm',
        title: `Struk ${tx.receipt_no}`,
        html58: `
          <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
            <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
            <div class="text-[10px]">${escapeHtml((tenant.settings && tenant.settings.address) || '')}</div>
          </div>
          <div class="space-y-0.5 text-[11px] mb-2">
            <div>Nota    : ${escapeHtml(tx.receipt_no)}</div>
            <div>Tanggal : ${formatDateID(tx.date)} ${escapeHtml(tx.time || '')}</div>
            <div>Pelanggan: ${escapeHtml(tx.customer_name)}</div>
            <div>Capster : ${escapeHtml(tx.capster_name)}</div>
            ${tx.style_note ? `<div>Style   : ${escapeHtml(tx.style_note)}</div>` : ''}
          </div>
          <div class="border-t border-b border-dashed border-slate-400 py-2 space-y-1 text-[11px]">${itemsHtml}</div>
          <div class="pt-2 space-y-1 text-[11px]">
            <div class="flex justify-between font-bold"><span>TOTAL</span><span>${formatRp(tx.total)}</span></div>
            <div class="flex justify-between"><span>Metode</span><span>${escapeHtml(tx.method)}</span></div>
          </div>
          <div class="text-center text-[10px] mt-3 pt-2 border-t border-dashed border-slate-400">
            Terima kasih! Sampai jumpa di sesi grooming berikutnya.
          </div>
        `,
      });
    },
  };

  global.AppBarbershop = AppBarbershop;
})(window);
