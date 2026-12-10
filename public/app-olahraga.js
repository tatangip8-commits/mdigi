/**
 * mdigi Booking Lapangan Olahraga — Padel, Badminton, Futsal & Mini Soccer
 * Modul lengkap manajemen venue olahraga modern:
 * - Matriks Jadwal Lapangan per Jam (Anti Double-Booking Otomatis) + Tarif Reguler vs Prime-Time
 * - Manajemen Booking, DP / Pelunasan Tunai, Transfer & QRIS Dinamis 0% (otomatis masuk BKU)
 * - Cetak Struk Booking Thermal 58mm / Nota A5 & Konfirmasi / Pengingat H-2 Jam via WhatsApp 1-Klik
 * - Member Rutin Klub/Komunitas & Paket Kuota Jam (Auto-Potong Kuota & Perpanjangan)
 * - Master Lapangan, Sewa Alat (Raket Padel/Badminton, Bola, Rompi) & Kasir Kantin Mini
 * - Portal Booking Mandiri Pemain (cek slot kosong real-time, pesan jadwal & bayar DP QRIS 0%)
 */
(function (global) {
  'use strict';

  const VIEW_STATE = {
    selectedDate: '',
    sportFilter: 'Semua',
    bookingStatus: 'Semua',
    bookingSearch: '',
    portalDate: '',
    portalSport: 'Semua',
  };

  function esc(v) {
    if (typeof global.escapeHtml === 'function') return global.escapeHtml(v);
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function rp(n) {
    if (typeof global.formatRp === 'function') return global.formatRp(n);
    return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
  }

  function safeNum(v, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fb || 0);
  }

  function today() {
    if (typeof global.todayISO === 'function') return global.todayISO();
    return new Date().toISOString().slice(0, 10);
  }

  function padHour(h) {
    return String(safeNum(h, 0)).padStart(2, '0') + ':00';
  }

  function makeId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function refreshIconsSafe() {
    if (typeof global.refreshIcons === 'function') global.refreshIcons();
  }

  function ensureData(tenant) {
    if (!tenant.data || typeof tenant.data !== 'object') tenant.data = {};
    const d = tenant.data;
    if (!d.sport_config || typeof d.sport_config !== 'object') {
      d.sport_config = {
        open_hour: 7,
        close_hour: 23,
        prime_start_hour: 17,
        dp_min_pct: 50,
        cancel_cutoff_hours: 6,
        wa_footer: 'Harap datang 15 menit sebelum jadwal main. Pembayaran DP/pelunasan bisa via QRIS 0% tanpa potongan.',
      };
    }
    if (!Array.isArray(d.sport_courts)) d.sport_courts = [];
    if (!Array.isArray(d.sport_addons)) d.sport_addons = [];
    if (!Array.isArray(d.sport_members)) d.sport_members = [];
    if (!Array.isArray(d.sport_bookings)) d.sport_bookings = [];
    if (!Array.isArray(d.sport_addon_sales)) d.sport_addon_sales = [];
    return d;
  }

  function calcCourtFee(court, startHour, durationHours, cfg) {
    const primeStart = safeNum(cfg && cfg.prime_start_hour, 17);
    const reg = safeNum(court && court.rate_regular, 100000);
    const prime = safeNum(court && court.rate_prime, reg);
    let total = 0;
    let primeCount = 0;
    let regCount = 0;
    const dur = Math.max(1, safeNum(durationHours, 1));
    const st = safeNum(startHour, 8);
    for (let i = 0; i < dur; i++) {
      const hr = st + i;
      if (hr >= primeStart) {
        total += prime;
        primeCount++;
      } else {
        total += reg;
        regCount++;
      }
    }
    return { total, primeCount, regCount };
  }

  function hasSlotConflict(bookings, courtId, dateIso, startHour, durationHours, excludeId) {
    const endHour = startHour + durationHours;
    return bookings.some((b) => {
      if (b.status === 'Batal') return false;
      if (excludeId && b.id === excludeId) return false;
      if (b.court_id !== courtId || b.booking_date !== dateIso) return false;
      const bStart = safeNum(b.start_hour, 0);
      const bEnd = safeNum(b.end_hour, bStart + safeNum(b.duration_hours, 1));
      return startHour < bEnd && endHour > bStart;
    });
  }

  function buildBookingWaText(tenant, b, mode) {
    const d = ensureData(tenant);
    const cfg = d.sport_config;
    const sisa = Math.max(0, safeNum(b.total) - safeNum(b.paid_amount));
    const heading =
      mode === 'reminder'
        ? `*PENGINGAT JADWAL MAIN — ${tenant.name}*`
        : `*KONFIRMASI BOOKING LAPANGAN — ${tenant.name}*`;
    return [
      heading,
      `No. Booking: ${b.booking_no}`,
      `Pemain/Klub: ${b.customer_name}`,
      `Lapangan: ${b.court_name} (${b.sport_type})`,
      `Jadwal: ${b.booking_date} · ${padHour(b.start_hour)} - ${padHour(b.end_hour)} (${b.duration_hours} jam)`,
      `Total Biaya: *${rp(b.total)}*`,
      `Sudah Dibayar: ${rp(b.paid_amount)}`,
      sisa > 0 ? `Sisa Pelunasan: *${rp(sisa)}*` : `Status: *LUNAS*`,
      tenant.settings && tenant.settings.bank_account && sisa > 0 ? `Transfer: ${tenant.settings.bank_account}` : '',
      cfg.wa_footer || '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  function openReceiptModal(tenant, b) {
    const sisa = Math.max(0, safeNum(b.total) - safeNum(b.paid_amount));
    const addons = Array.isArray(b.addons) ? b.addons : [];
    const html58 = `
      <div class="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="font-bold text-xs uppercase">${esc(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${esc((tenant.settings && tenant.settings.address) || '')}</div>
        <div class="text-[10px] font-bold mt-1">BUKTI BOOKING LAPANGAN</div>
      </div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="flex justify-between"><span>No. Booking</span><span class="font-bold">${esc(b.booking_no)}</span></div>
        <div class="flex justify-between"><span>Pemain</span><span>${esc(b.customer_name)}</span></div>
        <div class="flex justify-between"><span>Lapangan</span><span>${esc(b.court_code)} · ${esc(b.sport_type)}</span></div>
        <div class="flex justify-between"><span>Tanggal</span><span>${esc(b.booking_date)}</span></div>
        <div class="flex justify-between"><span>Jam Main</span><span class="font-bold">${padHour(b.start_hour)}-${padHour(b.end_hour)} (${b.duration_hours}j)</span></div>
      </div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="flex justify-between"><span>Sewa Lapangan</span><span>${rp(b.court_fee)}</span></div>
        ${addons.map((a) => `<div class="flex justify-between"><span>${esc(a.name)} x${a.qty}</span><span>${rp(a.price * a.qty)}</span></div>`).join('')}
        ${safeNum(b.discount) > 0 ? `<div class="flex justify-between"><span>Diskon/Member</span><span>-${rp(b.discount)}</span></div>` : ''}
        <div class="flex justify-between font-bold pt-1 border-t border-slate-200"><span>TOTAL</span><span>${rp(b.total)}</span></div>
        <div class="flex justify-between"><span>Dibayar (${esc(b.payment_method || '-')})</span><span>${rp(b.paid_amount)}</span></div>
        <div class="flex justify-between font-bold"><span>${sisa > 0 ? 'SISA PELUNASAN' : 'STATUS'}</span><span>${sisa > 0 ? rp(sisa) : 'LUNAS'}</span></div>
      </div>
      <div class="text-center text-[9px] text-slate-500">
        ${esc((tenant.settings && tenant.settings.footer_note) || 'Terima kasih & selamat bertanding!')}
      </div>
    `;
    global.UI.openPrintModal({
      title: `Struk Booking ${b.booking_no}`,
      defaultPaper: '58mm',
      html58,
      htmlA5: `<div class="p-4 space-y-4">${html58}</div>`,
      waPhone: b.customer_wa || '',
      waText: buildBookingWaText(tenant, b, 'confirm'),
    });
  }

  function openPaymentModal(tenant, bookingId, rerender) {
    const d = ensureData(tenant);
    const b = d.sport_bookings.find((x) => x.id === bookingId);
    if (!b) return;
    const sisa = Math.max(0, safeNum(b.total) - safeNum(b.paid_amount));
    if (sisa <= 0) {
      global.UI.toast('Booking ini sudah lunas.', 'info');
      return;
    }
    const minDp = Math.round((safeNum(b.total) * safeNum(d.sport_config.dp_min_pct, 50)) / 100);
    const defaultPay = b.paid_amount === 0 && sisa > minDp ? sisa : sisa;

    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Terima DP / Pelunasan Booking</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(b.booking_no)} · ${esc(b.customer_name)} (${esc(b.court_name)})</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sport-pay-form" class="p-5 space-y-4">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
            <div class="flex justify-between"><span class="text-slate-500">Total Tagihan</span><span class="font-mono font-bold text-slate-900">${rp(b.total)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Sudah Masuk</span><span class="font-mono font-semibold text-emerald-700">${rp(b.paid_amount)}</span></div>
            <div class="flex justify-between border-t border-slate-200 pt-1.5"><span class="font-semibold text-slate-700">Sisa Kekurangan</span><span class="font-mono font-bold text-rose-600">${rp(sisa)}</span></div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nominal Diterima Sekarang (Rp)</label>
            <input type="number" name="pay_now" min="1000" max="${sisa}" step="1000" required value="${defaultPay}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono font-bold tabular-nums" />
            ${b.paid_amount === 0 ? `<div class="flex gap-2 mt-1.5">
              <button type="button" data-quick-pay="${minDp}" class="text-[11px] font-semibold text-cyan-700 hover:underline">Isi DP ${safeNum(d.sport_config.dp_min_pct, 50)}% (${rp(minDp)})</button>
              <span class="text-slate-300">·</span>
              <button type="button" data-quick-pay="${sisa}" class="text-[11px] font-semibold text-emerald-700 hover:underline">Bayar Lunas (${rp(sisa)})</button>
            </div>` : ''}
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
            <select name="method" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white">
              <option value="QRIS">QRIS Dinamis 0% (Tampilkan Kode QR)</option>
              <option value="Tunai">Tunai di Kasir Arena</option>
              <option value="Transfer Bank">Transfer Bank</option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Konfirmasi &amp; Catat BKU</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const form = document.getElementById('sport-pay-form');
    const payInput = form && form.querySelector('input[name="pay_now"]');
    document.querySelectorAll('[data-quick-pay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (payInput) payInput.value = btn.getAttribute('data-quick-pay');
      });
    });

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payNow = Math.min(sisa, Math.max(1000, safeNum(fd.get('pay_now'), sisa)));
        const method = String(fd.get('method') || 'Tunai');

        const commitPayment = () => {
          global.API.updateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            const target = td.sport_bookings.find((x) => x.id === bookingId);
            if (!target) return;
            target.paid_amount = Math.min(safeNum(target.total), safeNum(target.paid_amount) + payNow);
            if (target.dp_amount === 0) target.dp_amount = payNow;
            target.payment_method = method;
            target.status = target.paid_amount >= safeNum(target.total) ? 'Lunas' : 'DP Masuk';
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-sp'),
              date: today(),
              type: 'in',
              category: 'Sewa Lapangan Olahraga',
              desc: `${target.status === 'Lunas' ? 'Pelunasan' : 'DP'} ${target.court_code} — ${target.customer_name} (${target.booking_date} ${padHour(target.start_hour)} · ${method})`,
              amount: payNow,
              ref: target.booking_no,
            });
          });
          global.UI.closeModal();
          global.UI.toast(`Pembayaran ${rp(payNow)} (${method}) dicatat ke Buku Kas.`, 'success');
          rerender();
        };

        if (method === 'QRIS' && global.UI && typeof global.UI.openDynamicQrisModal === 'function') {
          global.UI.closeModal();
          global.UI.openDynamicQrisModal({
            tenant,
            amount: payNow,
            title: `QRIS Booking ${b.booking_no}`,
            subtitle: `${b.court_name} · ${b.booking_date} (${padHour(b.start_hour)}-${padHour(b.end_hour)})`,
            onConfirmPaid: commitPayment,
          });
        } else {
          commitPayment();
        }
      });
    }
  }

  function openBookingModal(tenant, preset, rerender) {
    const d = ensureData(tenant);
    const cfg = d.sport_config;
    const activeCourts = d.sport_courts.filter((c) => c.status === 'Aktif');
    if (activeCourts.length === 0) {
      global.UI.toast('Belum ada lapangan berstatus Aktif.', 'error');
      return;
    }
    const p = preset || {};
    const defDate = p.date || VIEW_STATE.selectedDate || today();
    const defCourtId = p.courtId || activeCourts[0].id;
    const defStart = safeNum(p.startHour, safeNum(cfg.open_hour, 7));
    const openHr = safeNum(cfg.open_hour, 7);
    const closeHr = safeNum(cfg.close_hour, 23);
    const activeMembers = d.sport_members.filter((m) => m.status === 'Aktif' && safeNum(m.quota_hours) > safeNum(m.used_hours));

    const hourOpts = [];
    for (let h = openHr; h < closeHr; h++) {
      hourOpts.push(`<option value="${h}" ${h === defStart ? 'selected' : ''}>${padHour(h)}</option>`);
    }

    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">${p.isPortal ? 'Form Booking Lapangan Mandiri' : 'Buat Booking Lapangan Baru'}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Otomatis cek anti double-booking &amp; hitung tarif Reguler vs Prime-Time (${padHour(cfg.prime_start_hour)}+).</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sport-booking-form" class="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Lapangan *</label>
              <select name="court_id" id="sb-court" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                ${activeCourts.map((c) => `<option value="${esc(c.id)}" ${c.id === defCourtId ? 'selected' : ''}>${esc(c.code)} — ${esc(c.name)} (${esc(c.sport_type)})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Main *</label>
              <input type="date" name="booking_date" id="sb-date" required value="${esc(defDate)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Mulai</label>
              <select name="start_hour" id="sb-start" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono bg-white">${hourOpts.join('')}</select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Durasi Main</label>
              <select name="duration_hours" id="sb-dur" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono bg-white">
                <option value="1">1 Jam</option>
                <option value="2" selected>2 Jam</option>
                <option value="3">3 Jam</option>
                <option value="4">4 Jam</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pemain / Klub *</label>
              <input type="text" name="customer_name" required placeholder="Contoh: Komunitas Padel Selatan / Andi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp *</label>
              <input type="tel" name="customer_wa" required placeholder="62812..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>

          ${!p.isPortal && activeMembers.length > 0 ? `
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Potong Kuota Member (Opsional)</label>
            <select name="member_id" id="sb-member" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white">
              <option value="">— Bukan Member (Bayar Tarif Normal) —</option>
              ${activeMembers.map((m) => `<option value="${esc(m.id)}">${esc(m.member_code)} · ${esc(m.club_name || m.name)} (Sisa ${safeNum(m.quota_hours) - safeNum(m.used_hours)} Jam)</option>`).join('')}
            </select>
          </div>` : ''}

          ${d.sport_addons.length > 0 ? `
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1.5">Tambahan Sewa Raket / Bola / Minuman (Opsional)</label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              ${d.sport_addons.slice(0, 6).map((ad) => `
                <label class="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 text-xs">
                  <div class="min-w-0">
                    <div class="font-semibold text-slate-800 truncate">${esc(ad.name)}</div>
                    <div class="text-[11px] font-mono text-slate-500">${rp(ad.price)} / ${esc(ad.unit || 'pcs')}</div>
                  </div>
                  <input type="number" min="0" max="20" value="0" data-addon-id="${esc(ad.id)}" data-addon-price="${safeNum(ad.price)}" class="w-14 px-2 py-1 rounded border border-slate-200 text-center font-mono text-xs" />
                </label>
              `).join('')}
            </div>
          </div>` : ''}

          <div id="sb-summary" class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1"></div>

          ${!p.isPortal ? `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Status Pembayaran Awal</label>
              <select name="pay_mode" id="sb-pay-mode" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white">
                <option value="lunas">Langsung Lunas</option>
                <option value="dp">Bayar DP (${safeNum(cfg.dp_min_pct, 50)}%)</option>
                <option value="pending">Booking Dulu (Menunggu DP)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
              <select name="payment_method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white">
                <option value="QRIS">QRIS Dinamis 0%</option>
                <option value="Tunai">Tunai</option>
                <option value="Transfer Bank">Transfer Bank</option>
              </select>
            </div>
          </div>` : ''}

          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">${p.isPortal ? 'Kirim Booking &amp; Lihat Tagihan' : 'Simpan Booking'}</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const form = document.getElementById('sport-booking-form');
    const summaryEl = document.getElementById('sb-summary');
    const computePreview = () => {
      if (!form || !summaryEl) return null;
      const courtId = form.querySelector('#sb-court').value;
      const dateVal = form.querySelector('#sb-date').value;
      const startHr = safeNum(form.querySelector('#sb-start').value, 8);
      const dur = safeNum(form.querySelector('#sb-dur').value, 2);
      const memberSel = form.querySelector('#sb-member');
      const memberId = memberSel ? memberSel.value : '';
      const court = d.sport_courts.find((c) => c.id === courtId) || activeCourts[0];
      const feeObj = calcCourtFee(court, startHr, dur, cfg);
      const conflict = hasSlotConflict(d.sport_bookings, court.id, dateVal, startHr, dur);
      let addonTotal = 0;
      const addons = [];
      form.querySelectorAll('[data-addon-id]').forEach((inp) => {
        const qty = safeNum(inp.value, 0);
        if (qty > 0) {
          const ad = d.sport_addons.find((x) => x.id === inp.getAttribute('data-addon-id'));
          if (ad) {
            addonTotal += safeNum(ad.price) * qty;
            addons.push({ id: ad.id, name: ad.name, qty, price: safeNum(ad.price) });
          }
        }
      });
      const discount = memberId ? feeObj.total : 0;
      const grandTotal = Math.max(0, feeObj.total + addonTotal - discount);
      summaryEl.innerHTML = `
        ${conflict ? `<div class="text-rose-600 font-bold mb-1">Bentrok Jadwal! Lapangan ${esc(court.code)} sudah dibooking pada jam ${padHour(startHr)}-${padHour(startHr + dur)}.</div>` : ''}
        <div class="flex justify-between"><span class="text-slate-600">Sewa ${esc(court.code)} (${feeObj.regCount}j Reguler, ${feeObj.primeCount}j Prime-Time)</span><span class="font-mono font-semibold">${rp(feeObj.total)}</span></div>
        ${addonTotal > 0 ? `<div class="flex justify-between"><span class="text-slate-600">Sewa Alat &amp; Kantin</span><span class="font-mono font-semibold">${rp(addonTotal)}</span></div>` : ''}
        ${discount > 0 ? `<div class="flex justify-between text-cyan-700"><span>Potong Kuota Member (${dur} Jam)</span><span class="font-mono font-semibold">-${rp(discount)}</span></div>` : ''}
        <div class="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900"><span>Total Tagihan</span><span class="font-mono">${rp(grandTotal)}</span></div>
      `;
      return { court, dateVal, startHr, dur, memberId, feeObj, addonTotal, addons, discount, grandTotal, conflict };
    };

    computePreview();
    if (form) {
      form.addEventListener('change', computePreview);
      form.addEventListener('input', computePreview);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const calc = computePreview();
        if (!calc) return;
        if (calc.conflict) {
          global.UI.toast('Slot jam bentrok dengan booking lain. Pilih jam atau lapangan lain.', 'error');
          return;
        }
        const fd = new FormData(form);
        const custName = String(fd.get('customer_name') || '').trim();
        const custWa = String(fd.get('customer_wa') || '').trim();
        const payMode = p.isPortal ? 'pending' : String(fd.get('pay_mode') || 'lunas');
        const method = p.isPortal ? 'QRIS' : String(fd.get('payment_method') || 'Tunai');

        if (calc.memberId) {
          const mem = d.sport_members.find((m) => m.id === calc.memberId);
          if (mem && safeNum(mem.quota_hours) - safeNum(mem.used_hours) < calc.dur) {
            global.UI.toast('Sisa kuota jam member tidak mencukupi untuk durasi ini.', 'error');
            return;
          }
        }

        const dpTarget = Math.round((calc.grandTotal * safeNum(cfg.dp_min_pct, 50)) / 100);
        const paidNow =
          calc.grandTotal === 0
            ? 0
            : payMode === 'lunas'
            ? calc.grandTotal
            : payMode === 'dp'
            ? dpTarget
            : 0;
        const status =
          calc.grandTotal === 0 || paidNow >= calc.grandTotal
            ? 'Lunas'
            : paidNow > 0
            ? 'DP Masuk'
            : 'Menunggu DP';
        const bookingNo = `BK-${calc.dateVal.replace(/-/g, '').slice(2)}-${String(d.sport_bookings.length + 101).slice(-3)}`;

        let createdBooking = null;
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          createdBooking = {
            id: makeId('bk'),
            booking_no: bookingNo,
            booking_date: calc.dateVal,
            start_hour: calc.startHr,
            duration_hours: calc.dur,
            end_hour: calc.startHr + calc.dur,
            court_id: calc.court.id,
            court_code: calc.court.code,
            court_name: calc.court.name,
            sport_type: calc.court.sport_type,
            customer_name: custName,
            customer_wa: custWa,
            member_id: calc.memberId || '',
            court_fee: calc.feeObj.total,
            addon_total: calc.addonTotal,
            addons: calc.addons,
            discount: calc.discount,
            total: calc.grandTotal,
            dp_amount: paidNow,
            paid_amount: paidNow,
            payment_method: paidNow > 0 ? method : '',
            status,
            notes: calc.memberId ? 'Potong Kuota Member' : '',
            created_at: today(),
          };
          td.sport_bookings.unshift(createdBooking);

          if (calc.memberId) {
            const mem = td.sport_members.find((m) => m.id === calc.memberId);
            if (mem) {
              mem.used_hours = safeNum(mem.used_hours) + calc.dur;
              if (mem.used_hours >= safeNum(mem.quota_hours)) mem.status = 'Habis';
            }
          }
          if (paidNow > 0) {
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-bk'),
              date: today(),
              type: 'in',
              category: 'Sewa Lapangan Olahraga',
              desc: `${status === 'Lunas' ? 'Booking Lunas' : 'DP Booking'} ${calc.court.code} — ${custName} (${calc.dateVal} ${padHour(calc.startHr)} · ${method})`,
              amount: paidNow,
              ref: bookingNo,
            });
          }
        });

        global.UI.closeModal();
        global.UI.toast(`Booking ${bookingNo} (${calc.court.code} · ${padHour(calc.startHr)}-${padHour(calc.startHr + calc.dur)}) berhasil dibuat!`, 'success');
        rerender();
        if (p.isPortal && createdBooking && createdBooking.total > 0) {
          openPaymentModal(global.API.getTenant(tenant.id) || tenant, createdBooking.id, rerender);
        }
      });
    }
  }

  function openCourtModal(tenant, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Tambah Lapangan / Court Baru</h3>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sport-court-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Court *</label>
              <input type="text" name="code" required placeholder="PADEL-3" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Cabang Olahraga</label>
              <select name="sport_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Padel">Padel</option>
                <option value="Badminton">Badminton</option>
                <option value="Futsal">Futsal</option>
                <option value="Mini Soccer">Mini Soccer</option>
                <option value="Tenis">Tenis</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lapangan *</label>
            <input type="text" name="name" required placeholder="Court Padel Panoramic 3" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Jenis Lantai / Permukaan</label>
            <input type="text" name="surface" placeholder="Rumput Monofilament + Kaca Panoramic" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Reguler / Jam (Rp)</label>
              <input type="number" name="rate_regular" min="10000" step="5000" value="250000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Prime-Time / Jam (Rp)</label>
              <input type="number" name="rate_prime" min="10000" step="5000" value="350000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Lapangan</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const f = document.getElementById('sport-court-form');
    if (f) {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(f);
        const code = String(fd.get('code') || '').trim().toUpperCase();
        const name = String(fd.get('name') || '').trim();
        global.API.updateTenant(tenant.id, (t) => {
          ensureData(t).sport_courts.push({
            id: makeId('crt'),
            code,
            name,
            sport_type: String(fd.get('sport_type') || 'Padel'),
            surface: String(fd.get('surface') || 'Standar Turnamen').trim(),
            rate_regular: Math.max(0, safeNum(fd.get('rate_regular'), 150000)),
            rate_prime: Math.max(0, safeNum(fd.get('rate_prime'), 200000)),
            status: 'Aktif',
          });
        });
        global.UI.closeModal();
        global.UI.toast(`Lapangan ${code} berhasil ditambahkan.`, 'success');
        rerender();
      });
    }
  }

  function openMemberModal(tenant, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Daftar Member Rutin / Paket Jam</h3>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sport-member-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama PIC / Ketua *</label>
              <input type="text" name="name" required placeholder="Budi Santoso" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Klub / Komunitas</label>
              <input type="text" name="club_name" placeholder="PB Garuda / Padel Club" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">WhatsApp *</label>
              <input type="tel" name="phone" required placeholder="62812..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Cabang Olahraga</label>
              <select name="sport_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Padel">Padel</option>
                <option value="Badminton">Badminton</option>
                <option value="Futsal">Futsal</option>
                <option value="Mini Soccer">Mini Soccer</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Jadwal Rutin (Catatan)</label>
            <input type="text" name="routine_schedule" placeholder="Setiap Selasa & Kamis · 19:00-21:00" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kuota Paket (Jam)</label>
              <input type="number" name="quota_hours" min="4" max="100" value="10" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Paket (Rp)</label>
              <input type="number" name="package_price" min="0" step="50000" value="1200000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan &amp; Catat BKU</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const f = document.getElementById('sport-member-form');
    if (f) {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(f);
        const name = String(fd.get('name') || '').trim();
        const club = String(fd.get('club_name') || '').trim();
        const quota = Math.max(1, safeNum(fd.get('quota_hours'), 10));
        const price = Math.max(0, safeNum(fd.get('package_price'), 0));
        const expDate = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const code = `MBR-${String(td.sport_members.length + 101).slice(-3)}`;
          td.sport_members.unshift({
            id: makeId('mbr'),
            member_code: code,
            name,
            phone: String(fd.get('phone') || '').trim(),
            club_name: club || name,
            sport_type: String(fd.get('sport_type') || 'Badminton'),
            routine_schedule: String(fd.get('routine_schedule') || 'Fleksibel').trim(),
            quota_hours: quota,
            used_hours: 0,
            expires_at: expDate,
            status: 'Aktif',
          });
          if (price > 0) {
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-mbr'),
              date: today(),
              type: 'in',
              category: 'Paket Member Lapangan',
              desc: `Daftar Member ${code} (${club || name} · ${quota} Jam)`,
              amount: price,
              ref: code,
            });
          }
        });
        global.UI.closeModal();
        global.UI.toast(`Member ${club || name} (${quota} Jam) berhasil didaftarkan.`, 'success');
        rerender();
      });
    }
  }

  function openQuickAddonSaleModal(tenant, addonId, rerender) {
    const d = ensureData(tenant);
    const ad = d.sport_addons.find((x) => x.id === addonId);
    if (!ad) return;
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Sewa / Jual Cepat</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(ad.name)} · ${rp(ad.price)}/${esc(ad.unit || 'pcs')}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="sport-addon-sale-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jumlah</label>
              <input type="number" name="qty" min="1" max="50" value="1" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode</label>
              <select name="method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Tunai">Tunai</option>
                <option value="QRIS">QRIS 0%</option>
                <option value="Transfer Bank">Transfer</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pemain / Lapangan</label>
            <input type="text" name="customer_name" value="Walk-in Arena" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Catat Transaksi</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const f = document.getElementById('sport-addon-sale-form');
    if (f) {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(f);
        const qty = Math.max(1, safeNum(fd.get('qty'), 1));
        const method = String(fd.get('method') || 'Tunai');
        const cust = String(fd.get('customer_name') || 'Walk-in Arena').trim();
        const total = safeNum(ad.price) * qty;
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const saleNo = `POS-${String(td.sport_addon_sales.length + 101).slice(-3)}`;
          td.sport_addon_sales.unshift({
            id: makeId('ads'),
            sale_no: saleNo,
            sale_date: today(),
            customer_name: cust,
            items: [{ id: ad.id, name: ad.name, qty, price: safeNum(ad.price) }],
            total,
            payment_method: method,
            booking_no: '',
          });
          if (ad.category !== 'Sewa Alat') {
            const targetAd = td.sport_addons.find((x) => x.id === ad.id);
            if (targetAd && safeNum(targetAd.stock) > 0) {
              targetAd.stock = Math.max(0, safeNum(targetAd.stock) - qty);
            }
          }
          t.cashflow = t.cashflow || [];
          t.cashflow.unshift({
            id: makeId('cf-ad'),
            date: today(),
            type: 'in',
            category: ad.category === 'Sewa Alat' ? 'Sewa Alat Olahraga' : 'Kantin & Perlengkapan Arena',
            desc: `${ad.name} x${qty} — ${cust} (${method})`,
            amount: total,
            ref: saleNo,
          });
        });
        global.UI.closeModal();
        global.UI.toast(`Transaksi ${ad.name} x${qty} (${rp(total)}) tercatat di BKU.`, 'success');
        rerender();
      });
    }
  }

  const AppOlahraga = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Ringkasan Arena', icon: 'trophy' },
        { id: 'jadwal', label: 'Jadwal Lapangan', icon: 'calendar-clock' },
        { id: 'booking', label: 'Booking & DP', icon: 'receipt' },
        { id: 'member', label: 'Member & Kuota', icon: 'users' },
        { id: 'lapangan', label: 'Lapangan & Sewa Alat', icon: 'layout-grid' },
        { id: 'portal', label: role === 'pemain' ? 'Booking Mandiri' : 'Portal Pemain', icon: 'calendar-check' },
        { id: 'aruskas', label: 'Buku Kas (BKU)', icon: 'wallet' },
        { id: 'pengaturan', label: 'Tarif & Jam Buka', icon: 'sliders-horizontal' },
      ];
      return all.filter((item) => {
        if (global.API && typeof global.API.hasPermission === 'function') {
          return global.API.hasPermission('olahraga', role, item.id, tenant);
        }
        return role === 'pemain' ? item.id === 'portal' : true;
      });
    },

    getDefaultTab(role, tenant) {
      const nav = this.getNavItems(role, tenant);
      if (role === 'pemain' && nav.some((n) => n.id === 'portal')) return 'portal';
      return nav[0] ? nav[0].id : 'dashboard';
    },

    ensureData,

    render(container, tenant, opts) {
      const o = opts || {};
      const role = o.role || 'owner';
      const rerender =
        typeof o.onMutate === 'function'
          ? o.onMutate
          : typeof o.onRefresh === 'function'
          ? o.onRefresh
          : typeof o.rerender === 'function'
          ? o.rerender
          : () => {};
      const onNavigate = typeof o.onNavigate === 'function' ? o.onNavigate : () => {};

      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const activeTab =
        o.activeTab && allowedTabs.includes(o.activeTab)
          ? o.activeTab
          : this.getDefaultTab(role, tenant);

      const d = ensureData(tenant);
      const cfg = d.sport_config;
      const canEdit =
        global.API && typeof global.API.hasPermission === 'function'
          ? global.API.hasPermission('olahraga', role, 'can_edit', tenant)
          : role !== 'pemain';
      const readOnly = !canEdit;

      if (!VIEW_STATE.selectedDate) VIEW_STATE.selectedDate = today();
      if (!VIEW_STATE.portalDate) VIEW_STATE.portalDate = today();

      if (activeTab === 'aruskas') {
        global.UI.renderCashflowView(container, tenant, { readOnly, onMutate: rerender });
        return;
      }

      if (activeTab === 'pengaturan') {
        container.innerHTML = `
          <div class="space-y-6">
            <form id="sport-cfg-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div class="border-b border-slate-100 pb-4">
                <h2 class="font-display font-bold text-base text-slate-900">Jam Operasional, Prime-Time &amp; Kebijakan DP</h2>
                <p class="text-xs text-slate-500 mt-0.5">Mengatur slot matriks jadwal lapangan, jam mulai tarif prime-time (malam), dan minimal uang muka (DP).</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Buka</label>
                  <input type="number" name="open_hour" min="5" max="12" value="${safeNum(cfg.open_hour, 7)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Tutup</label>
                  <input type="number" name="close_hour" min="18" max="24" value="${safeNum(cfg.close_hour, 23)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Mulai Prime-Time (Jam)</label>
                  <input type="number" name="prime_start_hour" min="14" max="21" value="${safeNum(cfg.prime_start_hour, 17)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Minimal DP (%)</label>
                  <input type="number" name="dp_min_pct" min="10" max="100" step="5" value="${safeNum(cfg.dp_min_pct, 50)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Batas Reschedule (Jam)</label>
                  <input type="number" name="cancel_cutoff_hours" min="1" max="48" value="${safeNum(cfg.cancel_cutoff_hours, 6)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Kaki Pesan Konfirmasi WhatsApp</label>
                <textarea name="wa_footer" rows="2" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs">${esc(cfg.wa_footer || '')}</textarea>
              </div>
              ${canEdit ? `<div class="flex justify-end"><button type="submit" class="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">Simpan Pengaturan Arena</button></div>` : ''}
            </form>
            <div id="sport-shared-settings"></div>
          </div>
        `;
        const sharedBox = document.getElementById('sport-shared-settings');
        if (sharedBox) global.UI.renderSettingsView(sharedBox, tenant, { readOnly, onMutate: rerender });
        const f = document.getElementById('sport-cfg-form');
        if (f && canEdit) {
          f.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(f);
            global.API.updateTenant(tenant.id, (t) => {
              const td = ensureData(t);
              td.sport_config = {
                open_hour: Math.min(12, Math.max(5, safeNum(fd.get('open_hour'), 7))),
                close_hour: Math.min(24, Math.max(18, safeNum(fd.get('close_hour'), 23))),
                prime_start_hour: Math.min(21, Math.max(14, safeNum(fd.get('prime_start_hour'), 17))),
                dp_min_pct: Math.min(100, Math.max(10, safeNum(fd.get('dp_min_pct'), 50))),
                cancel_cutoff_hours: Math.max(1, safeNum(fd.get('cancel_cutoff_hours'), 6)),
                wa_footer: String(fd.get('wa_footer') || '').trim(),
              };
            });
            global.UI.toast('Pengaturan tarif & jam operasional arena disimpan.', 'success');
            rerender();
          });
        }
        refreshIconsSafe();
        return;
      }

      if (activeTab === 'dashboard') {
        this._renderDashboard(container, tenant, d, canEdit, rerender, onNavigate);
        return;
      }
      if (activeTab === 'jadwal') {
        this._renderScheduleMatrix(container, tenant, d, canEdit, rerender);
        return;
      }
      if (activeTab === 'booking') {
        this._renderBookings(container, tenant, d, canEdit, rerender);
        return;
      }
      if (activeTab === 'member') {
        this._renderMembers(container, tenant, d, canEdit, rerender);
        return;
      }
      if (activeTab === 'lapangan') {
        this._renderCourtsAndAddons(container, tenant, d, canEdit, rerender);
        return;
      }
      if (activeTab === 'portal') {
        this._renderPlayerPortal(container, tenant, d, rerender);
        return;
      }
    },

    _renderDashboard(container, tenant, d, canEdit, rerender, onNavigate) {
      const todayIso = today();
      const todayBookings = d.sport_bookings.filter((b) => b.booking_date === todayIso && b.status !== 'Batal');
      const totalBookedHoursToday = todayBookings.reduce((s, b) => s + safeNum(b.duration_hours, 1), 0);
      const activeCourts = d.sport_courts.filter((c) => c.status === 'Aktif');
      const dailyCapacity = Math.max(1, activeCourts.length * Math.max(1, safeNum(d.sport_config.close_hour, 23) - safeNum(d.sport_config.open_hour, 7)));
      const occPct = Math.min(100, Math.round((totalBookedHoursToday / dailyCapacity) * 100));
      const paidRevenue = d.sport_bookings.filter((b) => b.status !== 'Batal').reduce((s, b) => s + safeNum(b.paid_amount), 0)
        + d.sport_addon_sales.reduce((s, a) => s + safeNum(a.total), 0);
      const unpaidBookings = d.sport_bookings.filter((b) => b.status === 'Menunggu DP' || b.status === 'DP Masuk');
      const totalPiutang = unpaidBookings.reduce((s, b) => s + Math.max(0, safeNum(b.total) - safeNum(b.paid_amount)), 0);
      const activeMembers = d.sport_members.filter((m) => m.status === 'Aktif').length;

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Ringkasan Operasional Arena</h1>
              <p class="text-xs text-slate-500 mt-0.5">${esc(tenant.name)} · Jam buka ${padHour(d.sport_config.open_hour)}–${padHour(d.sport_config.close_hour)} · Prime-Time mulai ${padHour(d.sport_config.prime_start_hour)}</p>
            </div>
            ${canEdit ? `
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="sp-dash-matrix-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <i data-lucide="calendar-clock" class="w-3.5 h-3.5"></i>
                Buka Matriks Jadwal
              </button>
              <button type="button" id="sp-dash-book-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                Booking Lapangan Baru
              </button>
            </div>` : ''}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="text-xs font-semibold text-slate-500">Okupansi Hari Ini</div>
              <div class="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">${occPct}%</div>
              <div class="text-xs text-slate-500 mt-1">${totalBookedHoursToday} jam terisi dari ${activeCourts.length} court aktif</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="text-xs font-semibold text-slate-500">Pendapatan Masuk</div>
              <div class="font-display font-extrabold text-2xl text-emerald-700 mt-1 font-mono tabular-nums">${rp(paidRevenue)}</div>
              <div class="text-xs text-slate-500 mt-1">Sewa court, alat &amp; kantin arena</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="text-xs font-semibold text-slate-500">Sisa Pelunasan / DP</div>
              <div class="font-display font-extrabold text-2xl text-amber-600 mt-1 font-mono tabular-nums">${rp(totalPiutang)}</div>
              <div class="text-xs text-slate-500 mt-1">${unpaidBookings.length} booking menunggu DP / pelunasan</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="text-xs font-semibold text-slate-500">Klub &amp; Member Aktif</div>
              <div class="font-display font-extrabold text-2xl text-cyan-700 mt-1 tabular-nums">${activeMembers} Klub</div>
              <div class="text-xs text-slate-500 mt-1">Jadwal rutin &amp; paket kuota jam</div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 class="font-display font-bold text-sm text-slate-900">Jadwal Main Hari Ini (${esc(todayIso)})</h2>
                  <p class="text-[11px] text-slate-500">${todayBookings.length} sesi terjadwal di seluruh lapangan</p>
                </div>
                <button type="button" id="sp-go-bookings" class="text-xs font-semibold text-cyan-700 hover:underline">Lihat Semua →</button>
              </div>
              <div class="divide-y divide-slate-100">
                ${todayBookings.length === 0 ? `<div class="p-8 text-center text-xs text-slate-500">Belum ada jadwal booking hari ini.</div>` : todayBookings.slice(0, 6).map((b) => {
                  const sisa = Math.max(0, safeNum(b.total) - safeNum(b.paid_amount));
                  return `
                    <div class="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3">
                      <div class="min-w-0">
                        <div class="flex items-center gap-2 text-xs">
                          <span class="font-mono font-bold text-slate-900">${padHour(b.start_hour)}–${padHour(b.end_hour)}</span>
                          <span class="font-semibold text-cyan-700">${esc(b.court_code)}</span>
                          <span class="text-slate-300">·</span>
                          <span class="font-semibold text-slate-800 truncate">${esc(b.customer_name)}</span>
                        </div>
                        <div class="text-[11px] text-slate-500 mt-0.5">${esc(b.sport_type)} · ${esc(b.status)}${sisa > 0 ? ` · Sisa ${rp(sisa)}` : ' · Lunas'}</div>
                      </div>
                      ${canEdit && sisa > 0 ? `<button type="button" data-dash-pay="${esc(b.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Lunasi / DP</button>` : `<span class="text-xs font-semibold text-emerald-700">Siap Main</span>`}
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-4 border-b border-slate-100">
                <h2 class="font-display font-bold text-sm text-slate-900">Status &amp; Tarif Lapangan</h2>
                <p class="text-[11px] text-slate-500">Tarif Reguler vs Prime-Time (${padHour(d.sport_config.prime_start_hour)}+)</p>
              </div>
              <div class="divide-y divide-slate-100">
                ${d.sport_courts.map((c) => `
                  <div class="p-4 flex items-center justify-between gap-3 text-xs">
                    <div class="min-w-0">
                      <div class="font-semibold text-slate-900">${esc(c.code)} — ${esc(c.name)}</div>
                      <div class="text-[11px] text-slate-500 mt-0.5">${esc(c.sport_type)} · ${esc(c.surface)}</div>
                    </div>
                    <div class="text-right font-mono shrink-0">
                      <div class="font-bold text-slate-900">${rp(c.rate_regular)}/j</div>
                      <div class="text-[10px] text-amber-600">Prime ${rp(c.rate_prime)}</div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      `;
      refreshIconsSafe();
      const mBtn = document.getElementById('sp-dash-matrix-btn');
      if (mBtn) mBtn.addEventListener('click', () => onNavigate('jadwal'));
      const bBtn = document.getElementById('sp-dash-book-btn');
      if (bBtn) bBtn.addEventListener('click', () => openBookingModal(tenant, {}, rerender));
      const gBtn = document.getElementById('sp-go-bookings');
      if (gBtn) gBtn.addEventListener('click', () => onNavigate('booking'));
      container.querySelectorAll('[data-dash-pay]').forEach((btn) => {
        btn.addEventListener('click', () => openPaymentModal(tenant, btn.getAttribute('data-dash-pay'), rerender));
      });
    },

    _renderScheduleMatrix(container, tenant, d, canEdit, rerender) {
      const cfg = d.sport_config;
      const openHr = safeNum(cfg.open_hour, 7);
      const closeHr = safeNum(cfg.close_hour, 23);
      const primeHr = safeNum(cfg.prime_start_hour, 17);
      const selDate = VIEW_STATE.selectedDate || today();
      const sports = ['Semua', ...Array.from(new Set(d.sport_courts.map((c) => c.sport_type)))];
      const visibleCourts = d.sport_courts.filter((c) => VIEW_STATE.sportFilter === 'Semua' || c.sport_type === VIEW_STATE.sportFilter);
      const hours = [];
      for (let h = openHr; h < closeHr; h++) hours.push(h);

      const findBookingAt = (courtId, hr) =>
        d.sport_bookings.find((b) => b.status !== 'Batal' && b.court_id === courtId && b.booking_date === selDate && hr >= safeNum(b.start_hour) && hr < safeNum(b.end_hour));

      container.innerHTML = `
        <div class="space-y-5">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h1 class="font-display font-bold text-lg text-slate-900">Matriks Jadwal Lapangan (Anti Double-Booking)</h1>
              <p class="text-xs text-slate-500 mt-0.5">Klik slot <strong>Tersedia</strong> untuk langsung buat booking, atau klik slot terisi untuk lunasi DP &amp; cetak struk.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="date" id="sp-matrix-date" value="${esc(selDate)}" class="px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
              <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                ${sports.map((sp) => `
                  <button type="button" data-sp-filter="${esc(sp)}" class="px-2.5 py-1 rounded-md font-semibold ${VIEW_STATE.sportFilter === sp ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}">${esc(sp)}</button>
                `).join('')}
              </div>
              ${canEdit ? `<button type="button" id="sp-matrix-new-btn" class="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">+ Booking Baru</button>` : ''}
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    <th class="px-3 py-3 w-24 sticky left-0 bg-slate-50">Jam</th>
                    ${visibleCourts.map((c) => `
                      <th class="px-3 py-3 border-l border-slate-200">
                        <div class="text-slate-900">${esc(c.code)}</div>
                        <div class="text-[10px] font-normal normal-case text-slate-500">${esc(c.sport_type)} · ${c.status === 'Aktif' ? rp(c.rate_regular) : 'Perawatan'}</div>
                      </th>
                    `).join('')}
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${hours.map((hr) => `
                    <tr>
                      <td class="px-3 py-2 font-mono font-semibold text-slate-700 sticky left-0 bg-white border-r border-slate-100 whitespace-nowrap">
                        ${padHour(hr)}
                        ${hr >= primeHr ? '<div class="text-[9px] text-amber-600 font-sans font-bold">PRIME</div>' : ''}
                      </td>
                      ${visibleCourts.map((c) => {
                        if (c.status !== 'Aktif') {
                          return `<td class="px-2 py-2 border-l border-slate-100 bg-slate-100/70 text-[11px] text-slate-400 text-center">Perawatan</td>`;
                        }
                        const bk = findBookingAt(c.id, hr);
                        if (bk) {
                          const isPaid = bk.status === 'Lunas' || bk.status === 'Selesai';
                          return `
                            <td class="p-1.5 border-l border-slate-100">
                              <button type="button" data-slot-bk="${esc(bk.id)}" class="w-full text-left px-2.5 py-2 rounded-lg border ${isPaid ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'} hover:opacity-90 transition-opacity">
                                <div class="font-semibold truncate text-[11px]">${esc(bk.customer_name)}</div>
                                <div class="text-[10px] font-mono opacity-80">${esc(bk.status)} · ${esc(bk.booking_no)}</div>
                              </button>
                            </td>
                          `;
                        }
                        const slotRate = hr >= primeHr ? c.rate_prime : c.rate_regular;
                        return `
                          <td class="p-1.5 border-l border-slate-100">
                            <button type="button" data-slot-empty="${esc(c.id)}" data-slot-hr="${hr}" class="w-full text-center px-2 py-2 rounded-lg border border-dashed border-slate-200 text-[11px] text-slate-400 hover:border-emerald-400 hover:bg-emerald-50/50 hover:text-emerald-700 transition-colors">
                              Kosong · ${Math.round(safeNum(slotRate) / 1000)}rb
                            </button>
                          </td>
                        `;
                      }).join('')}
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
      refreshIconsSafe();

      const dateInput = document.getElementById('sp-matrix-date');
      if (dateInput) {
        dateInput.addEventListener('change', () => {
          VIEW_STATE.selectedDate = dateInput.value || today();
          this._renderScheduleMatrix(container, tenant, d, canEdit, rerender);
        });
      }
      container.querySelectorAll('[data-sp-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          VIEW_STATE.sportFilter = btn.getAttribute('data-sp-filter');
          this._renderScheduleMatrix(container, tenant, d, canEdit, rerender);
        });
      });
      const newBtn = document.getElementById('sp-matrix-new-btn');
      if (newBtn) newBtn.addEventListener('click', () => openBookingModal(tenant, { date: selDate }, rerender));
      if (canEdit) {
        container.querySelectorAll('[data-slot-empty]').forEach((btn) => {
          btn.addEventListener('click', () => {
            openBookingModal(
              tenant,
              {
                date: selDate,
                courtId: btn.getAttribute('data-slot-empty'),
                startHour: safeNum(btn.getAttribute('data-slot-hr'), 8),
              },
              rerender
            );
          });
        });
      }
      container.querySelectorAll('[data-slot-bk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bk = d.sport_bookings.find((x) => x.id === btn.getAttribute('data-slot-bk'));
          if (!bk) return;
          const sisa = Math.max(0, safeNum(bk.total) - safeNum(bk.paid_amount));
          if (canEdit && sisa > 0) openPaymentModal(tenant, bk.id, rerender);
          else openReceiptModal(tenant, bk);
        });
      });
    },

    _renderBookings(container, tenant, d, canEdit, rerender) {
      const q = VIEW_STATE.bookingSearch.trim().toLowerCase();
      const filtered = d.sport_bookings.filter((b) => {
        if (VIEW_STATE.bookingStatus !== 'Semua' && b.status !== VIEW_STATE.bookingStatus) return false;
        if (q && !`${b.booking_no} ${b.customer_name} ${b.court_code} ${b.sport_type}`.toLowerCase().includes(q)) return false;
        return true;
      });

      container.innerHTML = `
        <div class="space-y-5">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-lg text-slate-900">Daftar Booking, DP &amp; Pelunasan</h1>
              <p class="text-xs text-slate-500 mt-0.5">Terima pelunasan QRIS 0%, kirim konfirmasi/pengingat WA 1-klik, dan cetak struk 58mm.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="text" id="sp-bk-search" value="${esc(VIEW_STATE.bookingSearch)}" placeholder="Cari pemain / no booking..." class="px-3 py-2 rounded-lg border border-slate-200 text-xs w-48" />
              <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                ${['Semua', 'Menunggu DP', 'DP Masuk', 'Lunas', 'Batal'].map((st) => `
                  <button type="button" data-bk-st="${st}" class="px-2.5 py-1 rounded-md font-semibold ${VIEW_STATE.bookingStatus === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}">${st}</button>
                `).join('')}
              </div>
              ${canEdit ? `<button type="button" id="sp-bk-add-btn" class="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">+ Booking</button>` : ''}
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    <th class="px-4 py-3">No. Booking &amp; Jadwal</th>
                    <th class="px-4 py-3">Pemain / Klub</th>
                    <th class="px-4 py-3">Lapangan</th>
                    <th class="px-4 py-3 text-right">Total / Sisa</th>
                    <th class="px-4 py-3">Status</th>
                    <th class="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${filtered.length === 0 ? `<tr><td colspan="6" class="p-8 text-center text-slate-500">Tidak ada data booking sesuai filter.</td></tr>` : filtered.map((b) => {
                    const sisa = Math.max(0, safeNum(b.total) - safeNum(b.paid_amount));
                    return `
                      <tr class="hover:bg-slate-50/70">
                        <td class="px-4 py-3">
                          <div class="font-mono font-bold text-slate-900">${esc(b.booking_no)}</div>
                          <div class="text-[11px] text-slate-500 font-mono">${esc(b.booking_date)} · ${padHour(b.start_hour)}–${padHour(b.end_hour)} (${b.duration_hours}j)</div>
                        </td>
                        <td class="px-4 py-3">
                          <div class="font-semibold text-slate-900">${esc(b.customer_name)}</div>
                          <div class="text-[11px] text-slate-500 font-mono">${esc(b.customer_wa || '-')}</div>
                        </td>
                        <td class="px-4 py-3">
                          <div class="font-semibold text-slate-800">${esc(b.court_code)}</div>
                          <div class="text-[11px] text-slate-500">${esc(b.sport_type)}</div>
                        </td>
                        <td class="px-4 py-3 text-right font-mono tabular-nums">
                          <div class="font-bold text-slate-900">${rp(b.total)}</div>
                          ${sisa > 0 ? `<div class="text-[11px] text-rose-600">Sisa ${rp(sisa)}</div>` : `<div class="text-[11px] text-emerald-700">Terbayar ${rp(b.paid_amount)}</div>`}
                        </td>
                        <td class="px-4 py-3">
                          <span class="font-semibold ${b.status === 'Lunas' || b.status === 'Selesai' ? 'text-emerald-700' : b.status === 'Batal' ? 'text-slate-400' : 'text-amber-600'}">${esc(b.status)}</span>
                        </td>
                        <td class="px-4 py-3 text-right">
                          <div class="inline-flex items-center gap-1.5">
                            ${canEdit && sisa > 0 && b.status !== 'Batal' ? `<button type="button" data-bk-pay="${esc(b.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700">Bayar</button>` : ''}
                            <button type="button" data-bk-wa="${esc(b.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">WA</button>
                            <button type="button" data-bk-print="${esc(b.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">Struk</button>
                            ${canEdit && b.status !== 'Batal' && b.status !== 'Selesai' ? `<button type="button" data-bk-cancel="${esc(b.id)}" class="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50">Batal</button>` : ''}
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
      refreshIconsSafe();

      const searchInput = document.getElementById('sp-bk-search');
      if (searchInput) {
        searchInput.addEventListener('input', () => {
          VIEW_STATE.bookingSearch = searchInput.value;
          this._renderBookings(container, tenant, d, canEdit, rerender);
        });
      }
      container.querySelectorAll('[data-bk-st]').forEach((btn) => {
        btn.addEventListener('click', () => {
          VIEW_STATE.bookingStatus = btn.getAttribute('data-bk-st');
          this._renderBookings(container, tenant, d, canEdit, rerender);
        });
      });
      const addBtn = document.getElementById('sp-bk-add-btn');
      if (addBtn) addBtn.addEventListener('click', () => openBookingModal(tenant, {}, rerender));
      container.querySelectorAll('[data-bk-pay]').forEach((btn) => {
        btn.addEventListener('click', () => openPaymentModal(tenant, btn.getAttribute('data-bk-pay'), rerender));
      });
      container.querySelectorAll('[data-bk-print]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bk = d.sport_bookings.find((x) => x.id === btn.getAttribute('data-bk-print'));
          if (bk) openReceiptModal(tenant, bk);
        });
      });
      container.querySelectorAll('[data-bk-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bk = d.sport_bookings.find((x) => x.id === btn.getAttribute('data-bk-wa'));
          if (!bk) return;
          global.UI.openWaModal({
            phone: bk.customer_wa || '',
            recipientName: bk.customer_name,
            title: `Kirim Konfirmasi / Pengingat — ${bk.booking_no}`,
            message: buildBookingWaText(tenant, bk, 'reminder'),
          });
        });
      });
      container.querySelectorAll('[data-bk-cancel]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-bk-cancel');
          global.API.updateTenant(tenant.id, (t) => {
            const target = ensureData(t).sport_bookings.find((x) => x.id === id);
            if (target) target.status = 'Batal';
          });
          global.UI.toast('Booking dibatalkan dan slot kembali tersedia.', 'warning');
          rerender();
        });
      });
    },

    _renderMembers(container, tenant, d, canEdit, rerender) {
      container.innerHTML = `
        <div class="space-y-5">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-lg text-slate-900">Member Rutin &amp; Paket Kuota Jam</h1>
              <p class="text-xs text-slate-500 mt-0.5">Kelola klub/komunitas berlangganan dan kuota jam prabayar yang otomatis terpotong saat booking.</p>
            </div>
            ${canEdit ? `<button type="button" id="sp-mbr-add-btn" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">+ Daftar Member Baru</button>` : ''}
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            ${d.sport_members.length === 0 ? `<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Belum ada klub atau member terdaftar.</div>` : d.sport_members.map((m) => {
              const rem = Math.max(0, safeNum(m.quota_hours) - safeNum(m.used_hours));
              const pct = Math.min(100, Math.round((safeNum(m.used_hours) / Math.max(1, safeNum(m.quota_hours))) * 100));
              return `
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="text-[11px] font-mono font-bold text-cyan-700">${esc(m.member_code)} · ${esc(m.sport_type)}</div>
                      <h3 class="font-display font-bold text-base text-slate-900 mt-0.5">${esc(m.club_name || m.name)}</h3>
                      <div class="text-xs text-slate-500">PIC: ${esc(m.name)} · ${esc(m.phone || '-')}</div>
                    </div>
                    <span class="text-xs font-bold ${rem > 0 ? 'text-emerald-700' : 'text-rose-600'}">${rem > 0 ? 'Aktif' : 'Habis'}</span>
                  </div>
                  <div class="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                    Jadwal Rutin: <strong>${esc(m.routine_schedule || 'Fleksibel')}</strong>
                  </div>
                  <div>
                    <div class="flex justify-between text-xs mb-1">
                      <span class="text-slate-500">Sisa Kuota Jam</span>
                      <span class="font-mono font-bold text-slate-900">${rem} / ${safeNum(m.quota_hours)} Jam</span>
                    </div>
                    <div class="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div class="h-full bg-emerald-500" style="width:${100 - pct}%"></div>
                    </div>
                    <div class="text-[11px] text-slate-400 mt-1">Berlaku s/d ${esc(m.expires_at || '-')}</div>
                  </div>
                  ${canEdit ? `
                  <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button type="button" data-mbr-topup="${esc(m.id)}" class="text-xs font-semibold text-cyan-700 hover:underline">+ Top-Up 10 Jam</button>
                    <button type="button" data-mbr-wa="${esc(m.id)}" class="text-xs font-semibold text-slate-600 hover:text-slate-900">Info WA</button>
                  </div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
      refreshIconsSafe();
      const addBtn = document.getElementById('sp-mbr-add-btn');
      if (addBtn) addBtn.addEventListener('click', () => openMemberModal(tenant, rerender));
      container.querySelectorAll('[data-mbr-topup]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mid = btn.getAttribute('data-mbr-topup');
          global.API.updateTenant(tenant.id, (t) => {
            const mem = ensureData(t).sport_members.find((x) => x.id === mid);
            if (!mem) return;
            mem.quota_hours = safeNum(mem.quota_hours) + 10;
            mem.status = 'Aktif';
            mem.expires_at = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
          });
          global.UI.toast('Kuota member berhasil ditambah +10 jam.', 'success');
          rerender();
        });
      });
      container.querySelectorAll('[data-mbr-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mem = d.sport_members.find((x) => x.id === btn.getAttribute('data-mbr-wa'));
          if (!mem) return;
          const rem = Math.max(0, safeNum(mem.quota_hours) - safeNum(mem.used_hours));
          global.UI.openWaModal({
            phone: mem.phone || '',
            recipientName: mem.club_name || mem.name,
            title: `Info Kuota Member ${mem.member_code}`,
            message: `Halo *${mem.club_name || mem.name}*, sisa kuota jam member Anda di *${tenant.name}* saat ini *${rem} Jam* (berlaku s/d ${mem.expires_at}). Yuk amankan jadwal main minggu ini!`,
          });
        });
      });
    },

    _renderCourtsAndAddons(container, tenant, d, canEdit, rerender) {
      container.innerHTML = `
        <div class="space-y-6">
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h1 class="font-display font-bold text-lg text-slate-900">Master Lapangan &amp; Tarif</h1>
                <p class="text-xs text-slate-500 mt-0.5">Atur lapangan Padel, Badminton, Futsal, Mini Soccer beserta tarif Reguler dan Prime-Time.</p>
              </div>
              ${canEdit ? `<button type="button" id="sp-add-court-btn" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">+ Tambah Lapangan</button>` : ''}
            </div>
            <div class="divide-y divide-slate-100">
              ${d.sport_courts.map((c) => `
                <div class="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div class="flex items-center gap-2">
                      <span class="font-mono font-bold text-slate-900">${esc(c.code)}</span>
                      <span class="font-semibold text-slate-800">${esc(c.name)}</span>
                      <span class="text-slate-300">·</span>
                      <span class="font-semibold text-cyan-700">${esc(c.sport_type)}</span>
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5">${esc(c.surface)} · Reguler ${rp(c.rate_regular)}/j · Prime-Time ${rp(c.rate_prime)}/j</div>
                  </div>
                  <div class="flex items-center gap-3">
                    <span class="font-semibold ${c.status === 'Aktif' ? 'text-emerald-700' : 'text-amber-600'}">${esc(c.status)}</span>
                    ${canEdit ? `<button type="button" data-toggle-court="${esc(c.id)}" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">${c.status === 'Aktif' ? 'Set Perawatan' : 'Aktifkan'}</button>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="p-5 border-b border-slate-100">
              <h2 class="font-display font-bold text-base text-slate-900">Sewa Alat &amp; Kasir Kantin Mini</h2>
              <p class="text-xs text-slate-500 mt-0.5">Sewa raket padel/badminton, jual shuttlecock, bola, rompi &amp; minuman isotonik langsung tercatat ke BKU.</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
              ${d.sport_addons.map((ad) => `
                <div class="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div class="text-[11px] font-semibold text-slate-500">${esc(ad.category)}</div>
                    <div class="font-display font-bold text-sm text-slate-900 mt-0.5">${esc(ad.name)}</div>
                    <div class="font-mono font-bold text-emerald-700 text-sm mt-1">${rp(ad.price)} <span class="text-[11px] font-normal text-slate-500">/ ${esc(ad.unit || 'pcs')}</span></div>
                    ${ad.category !== 'Sewa Alat' ? `<div class="text-[11px] text-slate-500 mt-1">Stok tersedia: ${safeNum(ad.stock)} ${esc(ad.unit || 'pcs')}</div>` : `<div class="text-[11px] text-slate-500 mt-1">Unit siap sewa: ${safeNum(ad.stock)} unit</div>`}
                  </div>
                  ${canEdit ? `<button type="button" data-sell-addon="${esc(ad.id)}" class="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">${ad.category === 'Sewa Alat' ? 'Catat Sewa Cepat' : 'Jual di Kasir'}</button>` : ''}
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
      refreshIconsSafe();
      const addBtn = document.getElementById('sp-add-court-btn');
      if (addBtn) addBtn.addEventListener('click', () => openCourtModal(tenant, rerender));
      container.querySelectorAll('[data-toggle-court]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.getAttribute('data-toggle-court');
          global.API.updateTenant(tenant.id, (t) => {
            const crt = ensureData(t).sport_courts.find((x) => x.id === cid);
            if (crt) crt.status = crt.status === 'Aktif' ? 'Perawatan' : 'Aktif';
          });
          global.UI.toast('Status lapangan diperbarui.', 'success');
          rerender();
        });
      });
      container.querySelectorAll('[data-sell-addon]').forEach((btn) => {
        btn.addEventListener('click', () => openQuickAddonSaleModal(tenant, btn.getAttribute('data-sell-addon'), rerender));
      });
    },

    _renderPlayerPortal(container, tenant, d, rerender) {
      const cfg = d.sport_config;
      const selDate = VIEW_STATE.portalDate || today();
      const openHr = safeNum(cfg.open_hour, 7);
      const closeHr = safeNum(cfg.close_hour, 23);
      const primeHr = safeNum(cfg.prime_start_hour, 17);
      const activeCourts = d.sport_courts.filter((c) => c.status === 'Aktif' && (VIEW_STATE.portalSport === 'Semua' || c.sport_type === VIEW_STATE.portalSport));
      const sports = ['Semua', ...Array.from(new Set(d.sport_courts.map((c) => c.sport_type)))];

      container.innerHTML = `
        <div class="space-y-5">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h1 class="font-display font-bold text-lg text-slate-900">Portal Cek Jadwal &amp; Booking Mandiri — ${esc(tenant.name)}</h1>
              <p class="text-xs text-slate-500 mt-0.5">Pilih tanggal &amp; cabang olahraga, lalu klik jam kosong untuk langsung pesan lapangan &amp; bayar DP via QRIS 0%.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="date" id="sp-portal-date" value="${esc(selDate)}" class="px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
              <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                ${sports.map((sp) => `
                  <button type="button" data-portal-sp="${esc(sp)}" class="px-2.5 py-1 rounded-md font-semibold ${VIEW_STATE.portalSport === sp ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}">${esc(sp)}</button>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            ${activeCourts.map((c) => {
              const slots = [];
              for (let hr = openHr; hr < closeHr; hr++) {
                const booked = hasSlotConflict(d.sport_bookings, c.id, selDate, hr, 1);
                const rate = hr >= primeHr ? c.rate_prime : c.rate_regular;
                slots.push({ hr, booked, rate });
              }
              return `
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="text-[11px] font-bold text-cyan-700">${esc(c.sport_type)} · ${esc(c.code)}</div>
                      <h2 class="font-display font-bold text-base text-slate-900">${esc(c.name)}</h2>
                      <div class="text-xs text-slate-500">${esc(c.surface)}</div>
                    </div>
                    <div class="text-right font-mono text-xs">
                      <div class="font-bold text-slate-900">${rp(c.rate_regular)}/j</div>
                      <div class="text-[10px] text-amber-600">Prime ${rp(c.rate_prime)}</div>
                    </div>
                  </div>
                  <div class="grid grid-cols-4 sm:grid-cols-4 gap-2">
                    ${slots.map((sl) => sl.booked
                      ? `<div class="px-2 py-2 rounded-lg bg-slate-100 text-slate-400 text-center text-[11px] font-mono line-through">${padHour(sl.hr)}</div>`
                      : `<button type="button" data-portal-book="${esc(c.id)}" data-portal-hr="${sl.hr}" class="px-2 py-2 rounded-lg border border-emerald-200 bg-emerald-50/50 text-emerald-800 hover:bg-emerald-600 hover:text-white text-center transition-colors">
                          <div class="font-mono font-bold text-xs">${padHour(sl.hr)}</div>
                          <div class="text-[10px]">${Math.round(safeNum(sl.rate) / 1000)}rb</div>
                        </button>`
                    ).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
      refreshIconsSafe();
      const dateInp = document.getElementById('sp-portal-date');
      if (dateInp) {
        dateInp.addEventListener('change', () => {
          VIEW_STATE.portalDate = dateInp.value || today();
          this._renderPlayerPortal(container, tenant, d, rerender);
        });
      }
      container.querySelectorAll('[data-portal-sp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          VIEW_STATE.portalSport = btn.getAttribute('data-portal-sp');
          this._renderPlayerPortal(container, tenant, d, rerender);
        });
      });
      container.querySelectorAll('[data-portal-book]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openBookingModal(
            tenant,
            {
              date: selDate,
              courtId: btn.getAttribute('data-portal-book'),
              startHour: safeNum(btn.getAttribute('data-portal-hr'), 8),
              isPortal: true,
            },
            rerender
          );
        });
      });
    },
  };

  global.AppOlahraga = AppOlahraga;
})(window);
