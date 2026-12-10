/**
 * mdigi Kost & Kontrakan — Manajemen Kamar, Tagihan Bulanan, Meteran Listrik/Air, Deposit & Portal Penghuni
 * Modul lengkap untuk Kos Eksklusif, Kos Mahasiswa/Karyawan, Kontrakan Petak, Guest House & Coliving.
 * Fitur utama:
 * - Denah Kamar & Unit per Lantai/Blok (Kosong, Terisi, Booking, Perbaikan) + Check-In / Check-Out cepat
 * - Generator Tagihan Sewa Bulanan Massal + Kalkulator Meteran Listrik (kWh) & Air + Denda Telat Otomatis
 * - Pembayaran Tunai, Transfer Bank & QRIS Dinamis 0% + Cetak Kwitansi 58mm/A5 + Tagih WA 1-Klik
 * - Data Penghuni, KTP/Identitas, Deposit Jaminan, Kontak Darurat & Cetak Surat Perjanjian Kontrak A4
 * - Laporan Kerusakan / Maintenance (catat biaya ke BKU) & Portal Penghuni Mandiri (Cek Tagihan & Lapor)
 * - Buku Kas Umum (BKU) Otomatis & Pengaturan Tarif Listrik/Air/Denda/Aturan Kost
 */
(function (global) {
  'use strict';

  const VIEW_STATE = {
    roomFloor: 'Semua',
    roomStatus: 'Semua',
    roomSearch: '',
    billPeriod: '',
    billStatus: 'Semua',
    billSearch: '',
    residentSearch: '',
    complaintStatus: 'Semua',
    portalQuery: '',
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
    const d = new Date();
    return d.toISOString().slice(0, 10);
  }

  function curMonth() {
    if (typeof global.currentMonthISO === 'function') return global.currentMonthISO();
    return today().slice(0, 7);
  }

  function diffDays(fromIso, toIso) {
    if (!fromIso || !toIso) return 0;
    const a = new Date(String(fromIso).slice(0, 10) + 'T00:00:00');
    const b = new Date(String(toIso).slice(0, 10) + 'T00:00:00');
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function nextMonthDate(dateIso) {
    const base = new Date(String(dateIso || today()).slice(0, 10) + 'T00:00:00');
    if (Number.isNaN(base.getTime())) return today();
    base.setMonth(base.getMonth() + 1);
    return base.toISOString().slice(0, 10);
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
    if (!d.kost_config || typeof d.kost_config !== 'object') {
      d.kost_config = {
        kwh_rate: 1700,
        water_flat: 50000,
        trash_wifi_fee: 50000,
        late_fee_per_day: 25000,
        grace_days: 3,
        house_rules: 'Tamu lawan jenis dilarang masuk kamar. Jam bertamu maks. 22:00 WIB. Pembayaran sewa maksimal H+3 jatuh tempo.',
      };
    }
    if (!Array.isArray(d.kost_rooms)) d.kost_rooms = [];
    if (!Array.isArray(d.kost_residents)) d.kost_residents = [];
    if (!Array.isArray(d.kost_invoices)) d.kost_invoices = [];
    if (!Array.isArray(d.kost_complaints)) d.kost_complaints = [];
    return d;
  }

  function computeLateFee(inv, cfg) {
    if (!inv || inv.status === 'Lunas') return safeNum(inv && inv.late_fee, 0);
    const overdueDays = diffDays(inv.due_date, today());
    const grace = safeNum(cfg && cfg.grace_days, 3);
    const rate = safeNum(cfg && cfg.late_fee_per_day, 25000);
    if (overdueDays > grace) {
      return (overdueDays - grace) * rate;
    }
    return safeNum(inv.late_fee, 0);
  }

  function computeInvoiceTotal(inv, cfg) {
    const baseRent = safeNum(inv.rent_amount, 0);
    const elecCost = safeNum(inv.electric_cost, 0);
    const waterCost = safeNum(inv.water_cost, 0);
    const otherFee = safeNum(inv.other_fee, 0);
    const discount = safeNum(inv.discount, 0);
    const lateFee = computeLateFee(inv, cfg);
    const total = Math.max(0, baseRent + elecCost + waterCost + otherFee + lateFee - discount);
    return { baseRent, elecCost, waterCost, otherFee, discount, lateFee, total };
  }

  function roomStatusMeta(status) {
    if (status === 'Terisi') return { dot: 'bg-emerald-500', text: 'text-emerald-700', border: 'border-emerald-200', bg: 'bg-emerald-50/60', label: 'Terisi' };
    if (status === 'Booking') return { dot: 'bg-cyan-500', text: 'text-cyan-700', border: 'border-cyan-200', bg: 'bg-cyan-50/60', label: 'Booking' };
    if (status === 'Perbaikan') return { dot: 'bg-amber-500', text: 'text-amber-700', border: 'border-amber-200', bg: 'bg-amber-50/60', label: 'Perbaikan' };
    return { dot: 'bg-slate-400', text: 'text-slate-600', border: 'border-slate-200', bg: 'bg-white', label: 'Kosong' };
  }

  function invoiceStatusMeta(inv, cfg) {
    if (inv.status === 'Lunas') return { text: 'text-emerald-700', label: 'Lunas' };
    const overdue = diffDays(inv.due_date, today());
    if (overdue > 0) return { text: 'text-rose-600', label: `Telat ${overdue} hr` };
    if (overdue >= -3) return { text: 'text-amber-700', label: overdue === 0 ? 'Jatuh Tempo Hari Ini' : `H-${Math.abs(overdue)}` };
    return { text: 'text-slate-600', label: 'Belum Bayar' };
  }

  function openReceiptModal(tenant, inv) {
    const d = ensureData(tenant);
    const cfg = d.kost_config;
    const calc = computeInvoiceTotal(inv, cfg);
    const settings = tenant.settings || {};
    const html58 = `
      <div class="space-y-2 text-slate-900">
        <div class="text-center border-b border-dashed border-slate-300 pb-2">
          <div class="font-bold text-sm uppercase">${esc(tenant.name)}</div>
          <div class="text-[10px] text-slate-600">${esc(settings.address || '')}</div>
          <div class="text-[10px] text-slate-500">WA: ${esc(settings.admin_wa || '-')}</div>
        </div>
        <div class="text-[11px] space-y-0.5 border-b border-dashed border-slate-300 pb-2">
          <div class="flex justify-between"><span>No. Kwitansi</span><span class="font-bold">${esc(inv.invoice_no)}</span></div>
          <div class="flex justify-between"><span>Kamar / Unit</span><span class="font-bold">${esc(inv.room_code)}</span></div>
          <div class="flex justify-between"><span>Penghuni</span><span>${esc(inv.resident_name)}</span></div>
          <div class="flex justify-between"><span>Periode</span><span>${esc(inv.period)}</span></div>
          <div class="flex justify-between"><span>Status</span><span class="font-bold uppercase">${esc(inv.status)}</span></div>
          ${inv.paid_date ? `<div class="flex justify-between"><span>Tgl Bayar</span><span>${esc(inv.paid_date)} (${esc(inv.payment_method || '-')})</span></div>` : `<div class="flex justify-between"><span>Jatuh Tempo</span><span>${esc(inv.due_date)}</span></div>`}
        </div>
        <div class="text-[11px] space-y-1 border-b border-dashed border-slate-300 pb-2 tabular-nums">
          <div class="flex justify-between"><span>Sewa Kamar</span><span>${rp(calc.baseRent)}</span></div>
          ${calc.elecCost > 0 ? `<div class="flex justify-between"><span>Listrik (${safeNum(inv.kwh_used)} kWh)</span><span>${rp(calc.elecCost)}</span></div>` : ''}
          ${calc.waterCost > 0 ? `<div class="flex justify-between"><span>Air / PDAM</span><span>${rp(calc.waterCost)}</span></div>` : ''}
          ${calc.otherFee > 0 ? `<div class="flex justify-between"><span>WiFi / Sampah / Lain</span><span>${rp(calc.otherFee)}</span></div>` : ''}
          ${calc.lateFee > 0 ? `<div class="flex justify-between text-rose-700"><span>Denda Keterlambatan</span><span>${rp(calc.lateFee)}</span></div>` : ''}
          ${calc.discount > 0 ? `<div class="flex justify-between text-emerald-700"><span>Diskon</span><span>-${rp(calc.discount)}</span></div>` : ''}
        </div>
        <div class="flex justify-between font-bold text-xs tabular-nums">
          <span>TOTAL TAGIHAN</span>
          <span>${rp(calc.total)}</span>
        </div>
        <div class="text-center text-[10px] text-slate-500 pt-2 border-t border-dashed border-slate-300">
          ${esc(settings.footer_note || 'Simpan kwitansi ini sebagai bukti pembayaran sewa yang sah.')}
        </div>
      </div>
    `;
    global.UI.openPrintModal({
      title: `Kwitansi Sewa ${inv.room_code} — ${inv.invoice_no}`,
      paper: '58mm',
      html: html58,
      waPhone: inv.resident_wa || '',
      waName: inv.resident_name || 'Penghuni',
      waMessage: buildInvoiceWaMessage(tenant, inv),
    });
  }

  function openContractPrintModal(tenant, resident, room) {
    const d = ensureData(tenant);
    const cfg = d.kost_config;
    const settings = tenant.settings || {};
    const htmlA4 = `
      <div class="space-y-4 text-slate-900 leading-relaxed text-xs">
        <div class="border-b-2 border-slate-900 pb-3 flex items-start justify-between gap-4">
          <div>
            <div class="font-display font-extrabold text-lg uppercase tracking-tight">${esc(tenant.name)}</div>
            <div class="text-slate-600 text-xs">${esc(settings.address || 'Alamat Kost / Kontrakan')}</div>
            <div class="text-slate-500 text-[11px]">Kontak Pengelola: ${esc(settings.admin_wa || '-')} · Rekening: ${esc(settings.bank_account || '-')}</div>
          </div>
          <div class="text-right font-mono text-[11px] text-slate-600">
            <div class="font-bold text-slate-900">SURAT PERJANJIAN SEWA</div>
            <div>Unit: ${esc(resident.room_code || (room && room.code) || '-')}</div>
            <div>Tgl Masuk: ${esc(resident.check_in || today())}</div>
          </div>
        </div>

        <p>Pada hari ini, tanggal <strong>${esc(resident.check_in || today())}</strong>, kami yang bertanda tangan di bawah ini sepakat mengadakan perjanjian sewa kamar/unit hunian dengan rincian sebagai berikut:</p>

        <div class="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
          <div class="space-y-1">
            <div class="font-bold text-slate-900 uppercase text-[11px]">Pihak Pertama (Pengelola)</div>
            <div>Nama Usaha: <strong>${esc(tenant.name)}</strong></div>
            <div>WhatsApp: ${esc(settings.admin_wa || '-')}</div>
            <div>Alamat: ${esc(settings.address || '-')}</div>
          </div>
          <div class="space-y-1">
            <div class="font-bold text-slate-900 uppercase text-[11px]">Pihak Kedua (Penghuni)</div>
            <div>Nama Lengkap: <strong>${esc(resident.name)}</strong></div>
            <div>No. KTP / NIK: <span class="font-mono">${esc(resident.ktp_no || '-')}</span></div>
            <div>No. HP / WA: ${esc(resident.phone || '-')}</div>
            <div>Kontak Darurat: ${esc(resident.emergency_contact || '-')}</div>
          </div>
        </div>

        <table class="w-full border-collapse border border-slate-300 text-xs tabular-nums">
          <thead>
            <tr class="bg-slate-100">
              <th class="border border-slate-300 px-3 py-2 text-left">Objek Sewa &amp; Ketentuan</th>
              <th class="border border-slate-300 px-3 py-2 text-right">Rincian</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="border border-slate-300 px-3 py-2">Kamar / Unit Hunian</td>
              <td class="border border-slate-300 px-3 py-2 text-right font-bold">${esc(resident.room_code || '-')} ${room ? `(${esc(room.type)} · ${esc(room.floor)})` : ''}</td>
            </tr>
            <tr>
              <td class="border border-slate-300 px-3 py-2">Tarif Sewa Bulanan</td>
              <td class="border border-slate-300 px-3 py-2 text-right font-mono font-bold">${rp(room ? room.monthly_rate : resident.monthly_rate)} / bulan</td>
            </tr>
            <tr>
              <td class="border border-slate-300 px-3 py-2">Uang Jaminan (Deposit)</td>
              <td class="border border-slate-300 px-3 py-2 text-right font-mono font-bold">${rp(resident.deposit_amount)} (${esc(resident.deposit_status || 'Ditahan')})</td>
            </tr>
            <tr>
              <td class="border border-slate-300 px-3 py-2">Tarif Utilitas &amp; Denda</td>
              <td class="border border-slate-300 px-3 py-2 text-right">Listrik ${rp(cfg.kwh_rate)}/kWh · Air ${rp(cfg.water_flat)} · Denda ${rp(cfg.late_fee_per_day)}/hr (&gt; H+${safeNum(cfg.grace_days, 3)})</td>
            </tr>
            <tr>
              <td class="border border-slate-300 px-3 py-2">Tanggal Jatuh Tempo Rutin</td>
              <td class="border border-slate-300 px-3 py-2 text-right">Setiap tanggal ${esc(String(resident.billing_day || 1))} setiap bulan</td>
            </tr>
          </tbody>
        </table>

        <div class="space-y-1">
          <div class="font-bold text-slate-900">Tata Tertib &amp; Ketentuan Hunian:</div>
          <p class="whitespace-pre-line text-slate-700">${esc(cfg.house_rules || 'Menjaga ketertiban, kebersihan, dan membayar sewa tepat waktu.')}</p>
          <p class="text-slate-600">Deposit akan dikembalikan penuh saat check-out apabila kamar dalam kondisi bersih, kunci/fasilitas lengkap, dan tidak ada tunggakan listrik/air/sewa.</p>
        </div>

        <div class="grid grid-cols-2 gap-8 pt-8 text-center">
          <div>
            <div class="text-slate-600 mb-14">Pihak Pertama (Pengelola Kost),</div>
            <div class="font-bold border-t border-slate-400 pt-1 inline-block px-6">${esc(tenant.name)}</div>
          </div>
          <div>
            <div class="text-slate-600 mb-14">Pihak Kedua (Penghuni),</div>
            <div class="font-bold border-t border-slate-400 pt-1 inline-block px-6">${esc(resident.name)}</div>
          </div>
        </div>
      </div>
    `;
    global.UI.openPrintModal({
      title: `Surat Perjanjian Sewa — ${resident.name} (${resident.room_code})`,
      paper: 'A4',
      html: htmlA4,
      waPhone: resident.phone || '',
      waName: resident.name,
      waMessage: `Halo Kak *${resident.name}*, berikut ringkasan kontrak sewa kamar *${resident.room_code}* di *${tenant.name}*:\n• Tgl Masuk: ${resident.check_in}\n• Sewa Bulanan: ${rp(room ? room.monthly_rate : resident.monthly_rate)}\n• Deposit: ${rp(resident.deposit_amount)} (${resident.deposit_status})\n• Jatuh Tempo: Tgl ${resident.billing_day || 1} tiap bulan.\nTerima kasih!`,
    });
  }

  function buildInvoiceWaMessage(tenant, inv) {
    const d = ensureData(tenant);
    const calc = computeInvoiceTotal(inv, d.kost_config);
    const settings = tenant.settings || {};
    const lines = [
      `Halo Kak *${inv.resident_name}*,`,
      inv.status === 'Lunas'
        ? `Terima kasih! Pembayaran sewa kamar *${inv.room_code}* di *${tenant.name}* periode *${inv.period}* telah *LUNAS*.`
        : `Pengingat tagihan sewa kamar *${inv.room_code}* di *${tenant.name}* periode *${inv.period}* (Jatuh tempo: *${inv.due_date}*):`,
      ``,
      `• Sewa Kamar: ${rp(calc.baseRent)}`,
    ];
    if (calc.elecCost > 0) lines.push(`• Listrik (${safeNum(inv.kwh_used)} kWh): ${rp(calc.elecCost)}`);
    if (calc.waterCost > 0) lines.push(`• Air / PDAM: ${rp(calc.waterCost)}`);
    if (calc.otherFee > 0) lines.push(`• WiFi / Sampah: ${rp(calc.otherFee)}`);
    if (calc.lateFee > 0) lines.push(`• Denda Keterlambatan: ${rp(calc.lateFee)}`);
    if (calc.discount > 0) lines.push(`• Diskon: -${rp(calc.discount)}`);
    lines.push(`*Total: ${rp(calc.total)}*`);
    if (inv.status !== 'Lunas' && settings.bank_account) {
      lines.push('', `Pembayaran via Transfer: ${settings.bank_account} atau QRIS 0% di pengelola.`);
    }
    return lines.join('\n');
  }

  function settleInvoice(tenantId, invId, method, rerender) {
    let paidInv = null;
    let totalPaid = 0;
    global.API.mutateTenant(tenantId, (t) => {
      const d = ensureData(t);
      const inv = d.kost_invoices.find((i) => i.id === invId);
      if (!inv || inv.status === 'Lunas') return;
      const calc = computeInvoiceTotal(inv, d.kost_config);
      inv.late_fee = calc.lateFee;
      inv.total = calc.total;
      inv.status = 'Lunas';
      inv.paid_date = today();
      inv.payment_method = method || 'Tunai';
      paidInv = Object.assign({}, inv);
      totalPaid = calc.total;
      t.cashflow = t.cashflow || [];
      t.cashflow.unshift({
        id: makeId('cf-kost'),
        date: today(),
        type: 'in',
        category: 'Sewa Kamar & Utilitas',
        desc: `Sewa ${inv.room_code} — ${inv.resident_name} (${inv.period} · ${inv.payment_method})`,
        amount: calc.total,
        ref: inv.invoice_no,
      });
    });
    if (paidInv) {
      global.UI.toast(`Tagihan ${paidInv.room_code} (${rp(totalPaid)}) ditandai LUNAS & masuk BKU.`, 'success');
      rerender();
    }
  }

  function openPaymentModal(tenant, inv, rerender) {
    const d = ensureData(tenant);
    const calc = computeInvoiceTotal(inv, d.kost_config);
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Pelunasan Sewa ${esc(inv.room_code)}</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(inv.resident_name)} · Periode ${esc(inv.period)} (${esc(inv.invoice_no)})</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-5 space-y-4">
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs tabular-nums">
            <div class="flex justify-between text-slate-600"><span>Sewa Kamar</span><span>${rp(calc.baseRent)}</span></div>
            ${calc.elecCost > 0 ? `<div class="flex justify-between text-slate-600"><span>Listrik (${safeNum(inv.kwh_used)} kWh)</span><span>${rp(calc.elecCost)}</span></div>` : ''}
            ${calc.waterCost > 0 ? `<div class="flex justify-between text-slate-600"><span>Air / PDAM</span><span>${rp(calc.waterCost)}</span></div>` : ''}
            ${calc.otherFee > 0 ? `<div class="flex justify-between text-slate-600"><span>WiFi &amp; Kebersihan</span><span>${rp(calc.otherFee)}</span></div>` : ''}
            ${calc.lateFee > 0 ? `<div class="flex justify-between text-rose-600 font-semibold"><span>Denda Keterlambatan</span><span>${rp(calc.lateFee)}</span></div>` : ''}
            <div class="pt-2 mt-2 border-t border-slate-200 flex justify-between font-bold text-sm text-slate-900">
              <span>Total Dibayar</span>
              <span class="font-mono text-emerald-700">${rp(calc.total)}</span>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-2">
            <button type="button" id="kost-pay-tunai" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800">
              <i data-lucide="banknote" class="w-4 h-4"></i>
              Terima Pembayaran Tunai
            </button>
            <button type="button" id="kost-pay-transfer" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700">
              <i data-lucide="landmark" class="w-4 h-4"></i>
              Konfirmasi Transfer Bank
            </button>
            <button type="button" id="kost-pay-qris" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs sm:text-sm font-semibold hover:bg-cyan-100">
              <i data-lucide="qr-code" class="w-4 h-4"></i>
              Tampilkan QRIS Dinamis 0% (${rp(calc.total)})
            </button>
          </div>
        </div>
      </div>
    `);
    refreshIconsSafe();

    const btnTunai = document.getElementById('kost-pay-tunai');
    if (btnTunai) btnTunai.addEventListener('click', () => { global.UI.closeModal(); settleInvoice(tenant.id, inv.id, 'Tunai', rerender); });

    const btnTrf = document.getElementById('kost-pay-transfer');
    if (btnTrf) btnTrf.addEventListener('click', () => { global.UI.closeModal(); settleInvoice(tenant.id, inv.id, 'Transfer Bank', rerender); });

    const btnQris = document.getElementById('kost-pay-qris');
    if (btnQris) {
      btnQris.addEventListener('click', () => {
        global.UI.closeModal();
        global.UI.openQrisModal({
          tenant,
          amount: calc.total,
          title: `QRIS Sewa ${inv.room_code} — ${inv.resident_name}`,
          subtitle: `Periode ${inv.period} · 0% Potongan`,
          onConfirmPaid: () => {
            settleInvoice(tenant.id, inv.id, 'QRIS', rerender);
          },
        });
      });
    }
  }

  function openCheckInModal(tenant, room, rerender) {
    const d = ensureData(tenant);
    const cfg = d.kost_config;
    const defaultDay = new Date().getDate();
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Check-In Penghuni — Kamar ${esc(room.code)}</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(room.type)} · ${esc(room.floor)} · Tarif ${rp(room.monthly_rate)}/bln</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="kost-checkin-form" class="p-6 space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap Penghuni</label>
              <input type="text" name="name" required placeholder="Contoh: Bagas Pratama" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp</label>
              <input type="tel" name="phone" required placeholder="62812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">No. KTP / NIK</label>
              <input type="text" name="ktp_no" placeholder="3578xxxxxxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Masuk</label>
              <input type="date" name="check_in" required value="${today()}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tgl Jatuh Tempo Tiap Bulan</label>
              <input type="number" name="billing_day" min="1" max="28" value="${Math.min(28, defaultDay)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Uang Deposit / Jaminan (Rp)</label>
              <input type="number" name="deposit_amount" min="0" step="50000" value="500000" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Angka Meteran Listrik Awal (kWh)</label>
              <input type="number" name="meter_start" min="0" value="${safeNum(room.last_kwh, 0)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kontak Darurat (Orang Tua / Kerabat)</label>
              <input type="text" name="emergency_contact" placeholder="Ibu Sari - 0813xxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>
          <label class="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs cursor-pointer">
            <input type="checkbox" name="create_first_bill" checked class="mt-0.5 rounded border-slate-300 text-emerald-600" />
            <span>Otomatis terbitkan tagihan sewa bulan pertama (${rp(room.monthly_rate)} + air/WiFi ${rp(safeNum(cfg.water_flat) + safeNum(cfg.trash_wifi_fee))}) &amp; catat deposit ke BKU jika &gt; 0.</span>
          </label>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700">Simpan Check-In</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const form = document.getElementById('kost-checkin-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) return;
        const phone = String(fd.get('phone') || '').trim();
        const ktpNo = String(fd.get('ktp_no') || '').trim();
        const checkIn = String(fd.get('check_in') || today());
        const billingDay = Math.min(28, Math.max(1, safeNum(fd.get('billing_day'), 1)));
        const deposit = Math.max(0, safeNum(fd.get('deposit_amount'), 0));
        const meterStart = Math.max(0, safeNum(fd.get('meter_start'), 0));
        const emergency = String(fd.get('emergency_contact') || '').trim();
        const makeBill = fd.get('create_first_bill') === 'on';

        global.API.mutateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const rm = td.kost_rooms.find((r) => r.id === room.id);
          if (!rm) return;
          const resId = makeId('res');
          const resObj = {
            id: resId,
            name,
            phone,
            ktp_no: ktpNo,
            emergency_contact: emergency,
            room_id: rm.id,
            room_code: rm.code,
            monthly_rate: rm.monthly_rate,
            check_in: checkIn,
            check_out: '',
            billing_day: billingDay,
            deposit_amount: deposit,
            deposit_status: deposit > 0 ? 'Ditahan' : 'Tanpa Deposit',
            status: 'Aktif',
          };
          td.kost_residents.unshift(resObj);
          rm.status = 'Terisi';
          rm.resident_id = resId;
          rm.resident_name = name;
          rm.last_kwh = meterStart;

          if (deposit > 0) {
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-dep'),
              date: checkIn,
              type: 'in',
              category: 'Deposit Penghuni',
              desc: `Deposit Jaminan Kamar ${rm.code} — ${name}`,
              amount: deposit,
              ref: 'DEP-' + rm.code,
            });
          }

          if (makeBill) {
            const period = checkIn.slice(0, 7);
            const water = safeNum(td.kost_config.water_flat, 0);
            const other = safeNum(td.kost_config.trash_wifi_fee, 0);
            const total = safeNum(rm.monthly_rate, 0) + water + other;
            td.kost_invoices.unshift({
              id: makeId('inv'),
              invoice_no: `KST-${period.replace('-', '')}-${rm.code}`,
              room_id: rm.id,
              room_code: rm.code,
              resident_id: resId,
              resident_name: name,
              resident_wa: phone,
              period,
              due_date: checkIn,
              rent_amount: safeNum(rm.monthly_rate, 0),
              kwh_prev: meterStart,
              kwh_curr: meterStart,
              kwh_used: 0,
              electric_cost: 0,
              water_cost: water,
              other_fee: other,
              late_fee: 0,
              discount: 0,
              total,
              status: 'Belum Bayar',
              paid_date: '',
              payment_method: '',
            });
          }
        });

        global.UI.closeModal();
        global.UI.toast(`${name} berhasil Check-In ke Kamar ${room.code}.`, 'success');
        rerender();
      });
    }
  }

  function openCheckOutModal(tenant, room, resident, rerender) {
    const dep = safeNum(resident && resident.deposit_amount, 0);
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Check-Out Kamar ${esc(room.code)}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Penghuni: ${esc((resident && resident.name) || room.resident_name || '-')}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="kost-checkout-form" class="p-5 space-y-4">
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1 tabular-nums">
            <div class="flex justify-between"><span>Deposit Ditahan</span><strong class="font-mono">${rp(dep)}</strong></div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Potongan Kerusakan / Kebersihan (Rp)</label>
            <input type="number" name="deduction" min="0" max="${dep}" value="0" step="10000" class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            <p class="text-[11px] text-slate-500 mt-1">Sisa deposit dikembalikan ke penghuni dan otomatis tercatat sebagai Kas Keluar di BKU.</p>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Status Kamar Setelah Check-Out</label>
            <select name="next_status" class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              <option value="Kosong">Kosong (Siap Huni)</option>
              <option value="Perbaikan">Perbaikan / Bersih-Bersih</option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs sm:text-sm font-semibold hover:bg-rose-700">Konfirmasi Check-Out</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const form = document.getElementById('kost-checkout-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const deduction = Math.min(dep, Math.max(0, safeNum(fd.get('deduction'), 0)));
        const refund = Math.max(0, dep - deduction);
        const nextStatus = String(fd.get('next_status') || 'Kosong');

        global.API.mutateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const rm = td.kost_rooms.find((r) => r.id === room.id);
          if (rm) {
            rm.status = nextStatus;
            rm.resident_id = '';
            rm.resident_name = '';
          }
          if (resident) {
            const rs = td.kost_residents.find((x) => x.id === resident.id);
            if (rs) {
              rs.status = 'Keluar';
              rs.check_out = today();
              rs.deposit_status = deduction > 0 ? `Dikembalikan ${rp(refund)} (Potong ${rp(deduction)})` : (dep > 0 ? 'Dikembalikan Penuh' : 'Tanpa Deposit');
            }
          }
          if (refund > 0) {
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-ref'),
              date: today(),
              type: 'out',
              category: 'Pengembalian Deposit',
              desc: `Pengembalian Deposit Kamar ${room.code} — ${(resident && resident.name) || ''}`,
              amount: refund,
              ref: 'REF-' + room.code,
            });
          }
        });

        global.UI.closeModal();
        global.UI.toast(`Check-Out Kamar ${room.code} selesai${refund > 0 ? ` (Deposit dikembalikan ${rp(refund)})` : ''}.`, 'success');
        rerender();
      });
    }
  }

  function openAddRoomModal(tenant, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Tambah Kamar / Unit Kontrakan</h3>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="kost-add-room-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Kamar / Unit</label>
              <input type="text" name="code" required placeholder="Contoh: B-04" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Lantai / Blok</label>
              <input type="text" name="floor" required value="Lantai 1" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Unit</label>
              <input type="text" name="type" required value="Deluxe AC + KM Dalam" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Bulanan (Rp)</label>
              <input type="number" name="monthly_rate" required min="100000" step="50000" value="1500000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Fasilitas Utama</label>
            <input type="text" name="facilities" value="AC, KM Dalam, WiFi, Lemari, Meja Kerja" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Meteran Listrik Awal (kWh)</label>
            <input type="number" name="last_kwh" min="0" value="0" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800">Simpan Kamar</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const form = document.getElementById('kost-add-room-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const code = String(fd.get('code') || '').trim().toUpperCase();
        if (!code) return;
        global.API.mutateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          td.kost_rooms.push({
            id: makeId('rm'),
            code,
            floor: String(fd.get('floor') || 'Lantai 1').trim(),
            type: String(fd.get('type') || 'Standard').trim(),
            monthly_rate: Math.max(0, safeNum(fd.get('monthly_rate'), 1500000)),
            facilities: String(fd.get('facilities') || '').trim(),
            status: 'Kosong',
            resident_id: '',
            resident_name: '',
            last_kwh: Math.max(0, safeNum(fd.get('last_kwh'), 0)),
          });
        });
        global.UI.closeModal();
        global.UI.toast(`Kamar ${code} berhasil ditambahkan.`, 'success');
        rerender();
      });
    }
  }

  function openManualInvoiceModal(tenant, rerender) {
    const d = ensureData(tenant);
    const cfg = d.kost_config;
    const occupied = d.kost_rooms.filter((r) => r.status === 'Terisi');
    if (occupied.length === 0) {
      global.UI.toast('Belum ada kamar yang terisi untuk dibuatkan tagihan.', 'error');
      return;
    }
    const defaultPeriod = VIEW_STATE.billPeriod || curMonth();
    const firstRoom = occupied[0];
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Buat Tagihan Sewa + Meteran Listrik</h3>
            <p class="text-xs text-slate-500 mt-0.5">Tarif listrik otomatis: ${rp(cfg.kwh_rate)}/kWh</p>
          </div>
          <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="kost-new-inv-form" class="p-6 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Kamar Terisi</label>
              <select name="room_id" id="kost-inv-room-sel" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                ${occupied.map((r) => `<option value="${esc(r.id)}" data-kwh="${safeNum(r.last_kwh)}" data-rate="${safeNum(r.monthly_rate)}">${esc(r.code)} — ${esc(r.resident_name || 'Penghuni')}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Periode Bulan</label>
              <input type="month" name="period" required value="${esc(defaultPeriod)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Meteran Awal (kWh)</label>
              <input type="number" name="kwh_prev" id="kost-inv-kwh-prev" min="0" value="${safeNum(firstRoom.last_kwh)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Meteran Akhir (kWh)</label>
              <input type="number" name="kwh_curr" id="kost-inv-kwh-curr" min="0" value="${safeNum(firstRoom.last_kwh) + 65}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jatuh Tempo</label>
              <input type="date" name="due_date" required value="${today()}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Sewa Kamar (Rp)</label>
              <input type="number" name="rent_amount" id="kost-inv-rent" min="0" value="${safeNum(firstRoom.monthly_rate)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Air / PDAM (Rp)</label>
              <input type="number" name="water_cost" min="0" value="${safeNum(cfg.water_flat, 50000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">WiFi / Sampah (Rp)</label>
              <input type="number" name="other_fee" min="0" value="${safeNum(cfg.trash_wifi_fee, 50000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700">Terbitkan Tagihan</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const sel = document.getElementById('kost-inv-room-sel');
    if (sel) {
      sel.addEventListener('change', () => {
        const opt = sel.options[sel.selectedIndex];
        const prev = document.getElementById('kost-inv-kwh-prev');
        const curr = document.getElementById('kost-inv-kwh-curr');
        const rent = document.getElementById('kost-inv-rent');
        const k = safeNum(opt && opt.getAttribute('data-kwh'), 0);
        if (prev) prev.value = String(k);
        if (curr) curr.value = String(k + 65);
        if (rent) rent.value = String(safeNum(opt && opt.getAttribute('data-rate'), 0));
      });
    }

    const form = document.getElementById('kost-new-inv-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const roomId = String(fd.get('room_id') || '');
        const period = String(fd.get('period') || curMonth());
        const kwhPrev = Math.max(0, safeNum(fd.get('kwh_prev'), 0));
        const kwhCurr = Math.max(kwhPrev, safeNum(fd.get('kwh_curr'), kwhPrev));
        const kwhUsed = kwhCurr - kwhPrev;
        const elecCost = Math.round(kwhUsed * safeNum(cfg.kwh_rate, 1700));
        const rentAmt = Math.max(0, safeNum(fd.get('rent_amount'), 0));
        const waterCost = Math.max(0, safeNum(fd.get('water_cost'), 0));
        const otherFee = Math.max(0, safeNum(fd.get('other_fee'), 0));
        const dueDate = String(fd.get('due_date') || today());

        global.API.mutateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const rm = td.kost_rooms.find((r) => r.id === roomId);
          if (!rm) return;
          const res = td.kost_residents.find((rs) => rs.id === rm.resident_id);
          rm.last_kwh = kwhCurr;
          td.kost_invoices.unshift({
            id: makeId('inv'),
            invoice_no: `KST-${period.replace('-', '')}-${rm.code}-${Math.floor(10 + Math.random() * 89)}`,
            room_id: rm.id,
            room_code: rm.code,
            resident_id: rm.resident_id || '',
            resident_name: (res && res.name) || rm.resident_name || 'Penghuni',
            resident_wa: (res && res.phone) || '',
            period,
            due_date: dueDate,
            rent_amount: rentAmt,
            kwh_prev: kwhPrev,
            kwh_curr: kwhCurr,
            kwh_used: kwhUsed,
            electric_cost: elecCost,
            water_cost: waterCost,
            other_fee: otherFee,
            late_fee: 0,
            discount: 0,
            total: rentAmt + elecCost + waterCost + otherFee,
            status: 'Belum Bayar',
            paid_date: '',
            payment_method: '',
          });
        });

        global.UI.closeModal();
        global.UI.toast('Tagihan sewa & listrik berhasil diterbitkan.', 'success');
        rerender();
      });
    }
  }

  function generateBulkMonthlyInvoices(tenant, period, rerender) {
    let createdCount = 0;
    global.API.mutateTenant(tenant.id, (t) => {
      const td = ensureData(t);
      const cfg = td.kost_config;
      td.kost_rooms
        .filter((r) => r.status === 'Terisi')
        .forEach((rm) => {
          const exists = td.kost_invoices.some((i) => i.room_id === rm.id && i.period === period);
          if (exists) return;
          const res = td.kost_residents.find((rs) => rs.id === rm.resident_id);
          const billDay = String(Math.min(28, Math.max(1, safeNum(res && res.billing_day, 5)))).padStart(2, '0');
          const dueDate = `${period}-${billDay}`;
          const water = safeNum(cfg.water_flat, 50000);
          const other = safeNum(cfg.trash_wifi_fee, 50000);
          const rentAmt = safeNum(rm.monthly_rate, 0);
          td.kost_invoices.unshift({
            id: makeId('inv'),
            invoice_no: `KST-${period.replace('-', '')}-${rm.code}`,
            room_id: rm.id,
            room_code: rm.code,
            resident_id: rm.resident_id || '',
            resident_name: (res && res.name) || rm.resident_name || 'Penghuni',
            resident_wa: (res && res.phone) || '',
            period,
            due_date: dueDate,
            rent_amount: rentAmt,
            kwh_prev: safeNum(rm.last_kwh, 0),
            kwh_curr: safeNum(rm.last_kwh, 0),
            kwh_used: 0,
            electric_cost: 0,
            water_cost: water,
            other_fee: other,
            late_fee: 0,
            discount: 0,
            total: rentAmt + water + other,
            status: 'Belum Bayar',
            paid_date: '',
            payment_method: '',
          });
          createdCount += 1;
        });
    });
    if (createdCount > 0) {
      global.UI.toast(`${createdCount} tagihan periode ${period} berhasil diterbitkan otomatis.`, 'success');
      rerender();
    } else {
      global.UI.toast(`Semua kamar terisi sudah memiliki tagihan untuk periode ${period}.`, 'info');
    }
  }

  const AppKost = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Ringkasan Kost', icon: 'home' },
        { id: 'kamar', label: 'Denah Kamar', icon: 'door-open' },
        { id: 'tagihan', label: 'Tagihan & Meteran', icon: 'receipt' },
        { id: 'penghuni', label: 'Penghuni & Kontrak', icon: 'users' },
        { id: 'komplain', label: role === 'penghuni' ? 'Portal Penghuni' : 'Komplain & Portal', icon: 'wrench' },
        { id: 'aruskas', label: 'Buku Kas (BKU)', icon: 'wallet' },
        { id: 'pengaturan', label: 'Tarif & Aturan', icon: 'sliders-horizontal' },
      ];
      return all.filter((item) => {
        if (global.API && typeof global.API.hasPermission === 'function') {
          return global.API.hasPermission('kost', role, item.id, tenant);
        }
        return role === 'penghuni' ? item.id === 'komplain' : true;
      });
    },

    getDefaultTab(role, tenant) {
      const nav = this.getNavItems(role, tenant);
      if (role === 'penghuni' && nav.some((n) => n.id === 'komplain')) return 'komplain';
      return nav[0] ? nav[0].id : 'dashboard';
    },

    ensureData,

    render(container, tenant, opts) {
      const o = opts || {};
      const role = o.role || 'owner';
      const rerender = typeof o.onMutate === 'function'
        ? o.onMutate
        : typeof o.onRefresh === 'function'
        ? o.onRefresh
        : typeof o.rerender === 'function'
        ? o.rerender
        : () => {};
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const activeTab = o.activeTab && allowedTabs.includes(o.activeTab)
        ? o.activeTab
        : this.getDefaultTab(role, tenant);

      const d = ensureData(tenant);
      const cfg = d.kost_config;
      const canEdit = global.API && typeof global.API.hasPermission === 'function'
        ? global.API.hasPermission('kost', role, 'can_edit', tenant)
        : role !== 'penghuni';
      const readOnly = !canEdit;

      if (activeTab === 'aruskas') {
        global.UI.renderCashflowView(container, tenant, { readOnly, onMutate: rerender });
        return;
      }

      if (activeTab === 'pengaturan') {
        container.innerHTML = `
          <div class="space-y-6">
            <form id="kost-cfg-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div class="border-b border-slate-100 pb-4">
                <h2 class="font-display font-bold text-base text-slate-900">Tarif Utilitas, Denda &amp; Tata Tertib Kost</h2>
                <p class="text-xs text-slate-500 mt-0.5">Nilai ini otomatis dipakai saat menerbitkan tagihan bulanan, menghitung listrik kWh, denda telat, dan mencetak surat kontrak.</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Listrik / kWh (Rp)</label>
                  <input type="number" name="kwh_rate" min="0" step="50" value="${safeNum(cfg.kwh_rate, 1700)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Air / PDAM Bulanan (Rp)</label>
                  <input type="number" name="water_flat" min="0" step="5000" value="${safeNum(cfg.water_flat, 50000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">WiFi &amp; Sampah (Rp)</label>
                  <input type="number" name="trash_wifi_fee" min="0" step="5000" value="${safeNum(cfg.trash_wifi_fee, 50000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Denda Telat / Hari (Rp)</label>
                  <input type="number" name="late_fee_per_day" min="0" step="5000" value="${safeNum(cfg.late_fee_per_day, 25000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Toleransi Telat (Hari)</label>
                  <input type="number" name="grace_days" min="0" max="15" value="${safeNum(cfg.grace_days, 3)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tata Tertib Hunian (Tampil di Surat Kontrak A4)</label>
                <textarea name="house_rules" rows="3" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">${esc(cfg.house_rules || '')}</textarea>
              </div>
              ${canEdit ? `
              <div class="flex justify-end pt-2 border-t border-slate-100">
                <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700">
                  <i data-lucide="save" class="w-4 h-4"></i>
                  Simpan Pengaturan Kost
                </button>
              </div>` : ''}
            </form>
            <div id="kost-shared-settings"></div>
          </div>
        `;
        const sharedBox = container.querySelector('#kost-shared-settings') || document.getElementById('kost-shared-settings');
        if (sharedBox && global.UI && typeof global.UI.renderSettingsView === 'function') {
          global.UI.renderSettingsView(sharedBox, tenant, { readOnly, onMutate: rerender });
        }
        const cfgForm = document.getElementById('kost-cfg-form');
        if (cfgForm && canEdit) {
          cfgForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(cfgForm);
            global.API.mutateTenant(tenant.id, (t) => {
              const td = ensureData(t);
              td.kost_config = {
                kwh_rate: Math.max(0, safeNum(fd.get('kwh_rate'), 1700)),
                water_flat: Math.max(0, safeNum(fd.get('water_flat'), 50000)),
                trash_wifi_fee: Math.max(0, safeNum(fd.get('trash_wifi_fee'), 50000)),
                late_fee_per_day: Math.max(0, safeNum(fd.get('late_fee_per_day'), 25000)),
                grace_days: Math.max(0, safeNum(fd.get('grace_days'), 3)),
                house_rules: String(fd.get('house_rules') || '').trim(),
              };
            });
            global.UI.toast('Tarif utilitas & aturan kost berhasil diperbarui.', 'success');
            rerender();
          });
        }
        refreshIconsSafe();
        return;
      }

      if (activeTab === 'dashboard') {
        this._renderDashboard(container, tenant, d, canEdit, rerender);
      } else if (activeTab === 'kamar') {
        this._renderRooms(container, tenant, d, canEdit, rerender);
      } else if (activeTab === 'tagihan') {
        this._renderInvoices(container, tenant, d, canEdit, rerender);
      } else if (activeTab === 'penghuni') {
        this._renderResidents(container, tenant, d, canEdit, rerender);
      } else {
        this._renderComplaintsAndPortal(container, tenant, d, role, canEdit, rerender);
      }
      refreshIconsSafe();
    },

    _renderDashboard(container, tenant, d, canEdit, rerender) {
      const cfg = d.kost_config;
      const rooms = d.kost_rooms;
      const totalRooms = rooms.length;
      const occupiedRooms = rooms.filter((r) => r.status === 'Terisi').length;
      const emptyRooms = rooms.filter((r) => r.status === 'Kosong').length;
      const occPct = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0;

      const thisMonth = curMonth();
      const paidMonthTotal = d.kost_invoices
        .filter((i) => i.status === 'Lunas' && String(i.paid_date || i.period || '').startsWith(thisMonth))
        .reduce((s, i) => s + computeInvoiceTotal(i, cfg).total, 0);

      const unpaidInvoices = d.kost_invoices.filter((i) => i.status !== 'Lunas');
      const unpaidTotal = unpaidInvoices.reduce((s, i) => s + computeInvoiceTotal(i, cfg).total, 0);
      const overdueCount = unpaidInvoices.filter((i) => diffDays(i.due_date, today()) > 0).length;
      const openComplaints = d.kost_complaints.filter((c) => c.status !== 'Selesai').length;
      const heldDeposits = d.kost_residents
        .filter((r) => r.status === 'Aktif' && String(r.deposit_status || '').includes('Ditahan'))
        .reduce((s, r) => s + safeNum(r.deposit_amount, 0), 0);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Ringkasan Hunian &amp; Keuangan Kost</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Pantau okupansi kamar, tagihan sewa jatuh tempo, deposit jaminan, dan laporan perbaikan secara real-time.</p>
            </div>
            ${canEdit ? `
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="kost-dash-bulk-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
                <i data-lucide="calendar-plus" class="w-4 h-4 text-emerald-600"></i>
                Terbitkan Tagihan ${esc(thisMonth)}
              </button>
              <button type="button" id="kost-dash-add-room" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                <i data-lucide="plus" class="w-4 h-4"></i>
                Tambah Kamar
              </button>
            </div>` : ''}
          </div>

          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <div class="text-xs font-medium text-slate-500">Okupansi Kamar</div>
              <div class="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">${occPct}%</div>
              <div class="text-xs text-emerald-700 font-semibold mt-1 tabular-nums">${occupiedRooms}/${totalRooms} terisi · ${emptyRooms} kosong</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <div class="text-xs font-medium text-slate-500">Pemasukan Sewa (${esc(thisMonth)})</div>
              <div class="font-display font-extrabold text-xl sm:text-2xl text-emerald-700 mt-1 tabular-nums">${rp(paidMonthTotal)}</div>
              <div class="text-xs text-slate-500 mt-1 tabular-nums">Deposit ditahan: ${rp(heldDeposits)}</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <div class="text-xs font-medium text-slate-500">Tagihan Belum Lunas</div>
              <div class="font-display font-extrabold text-xl sm:text-2xl ${overdueCount > 0 ? 'text-rose-600' : 'text-amber-700'} mt-1 tabular-nums">${rp(unpaidTotal)}</div>
              <div class="text-xs ${overdueCount > 0 ? 'text-rose-600 font-semibold' : 'text-slate-500'} mt-1 tabular-nums">${unpaidInvoices.length} tagihan · ${overdueCount} lewat tempo</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <div class="text-xs font-medium text-slate-500">Tiket Perbaikan / Komplain</div>
              <div class="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">${openComplaints}</div>
              <div class="text-xs text-slate-500 mt-1">Laporan kerusakan aktif</div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 class="font-display font-bold text-sm text-slate-900">Tagihan Jatuh Tempo &amp; Tunggakan</h2>
                  <p class="text-xs text-slate-500">Kirim pengingat WhatsApp 1-klik atau terima pelunasan QRIS 0%.</p>
                </div>
                <span class="text-xs font-mono font-semibold text-slate-500 tabular-nums">${unpaidInvoices.length} aktif</span>
              </div>
              <div class="divide-y divide-slate-100">
                ${unpaidInvoices.length === 0
                  ? '<div class="p-8 text-center text-xs text-slate-500">Semua tagihan sewa sudah lunas!</div>'
                  : unpaidInvoices.slice(0, 6).map((inv) => {
                      const calc = computeInvoiceTotal(inv, cfg);
                      const st = invoiceStatusMeta(inv, cfg);
                      return `
                        <div class="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div class="min-w-0">
                            <div class="flex items-center gap-2">
                              <span class="font-mono font-bold text-xs text-slate-900">${esc(inv.room_code)}</span>
                              <span class="text-xs font-semibold text-slate-800 truncate">${esc(inv.resident_name)}</span>
                              <span class="text-[11px] font-semibold ${st.text}">· ${esc(st.label)}</span>
                            </div>
                            <div class="text-[11px] text-slate-500 mt-0.5 tabular-nums">Periode ${esc(inv.period)} · Jatuh tempo ${esc(inv.due_date)}${calc.lateFee > 0 ? ` · Denda ${rp(calc.lateFee)}` : ''}</div>
                          </div>
                          <div class="flex items-center gap-2">
                            <span class="font-mono font-bold text-xs text-slate-900 tabular-nums">${rp(calc.total)}</span>
                            <button type="button" data-kost-wa="${esc(inv.id)}" class="p-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100" title="Tagih WA">
                              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                            </button>
                            ${canEdit ? `
                            <button type="button" data-kost-pay="${esc(inv.id)}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                              Bayar
                            </button>` : ''}
                          </div>
                        </div>
                      `;
                    }).join('')}
              </div>
            </div>

            <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 class="font-display font-bold text-sm text-slate-900">Peta Cepat Kamar &amp; Unit</h2>
                  <p class="text-xs text-slate-500">Klik kamar kosong untuk langsung Check-In.</p>
                </div>
              </div>
              <div class="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                ${rooms.map((rm) => {
                  const st = roomStatusMeta(rm.status);
                  return `
                    <button type="button" data-kost-quick-room="${esc(rm.id)}" class="text-left p-3 rounded-xl border ${st.border} ${st.bg} hover:border-slate-400 transition-colors">
                      <div class="flex items-center justify-between gap-1">
                        <span class="font-mono font-bold text-xs text-slate-900">${esc(rm.code)}</span>
                        <span class="w-2 h-2 rounded-full ${st.dot}"></span>
                      </div>
                      <div class="text-[11px] font-semibold ${st.text} mt-1 truncate">${esc(rm.status === 'Terisi' ? (rm.resident_name || 'Terisi') : st.label)}</div>
                      <div class="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums">${rp(rm.monthly_rate)}</div>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        </div>
      `;

      const bulkBtn = document.getElementById('kost-dash-bulk-btn');
      if (bulkBtn) bulkBtn.addEventListener('click', () => generateBulkMonthlyInvoices(tenant, thisMonth, rerender));

      const addRoomBtn = document.getElementById('kost-dash-add-room');
      if (addRoomBtn) addRoomBtn.addEventListener('click', () => openAddRoomModal(tenant, rerender));

      container.querySelectorAll('[data-kost-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const inv = d.kost_invoices.find((i) => i.id === btn.getAttribute('data-kost-wa'));
          if (!inv) return;
          global.UI.openWaModal({
            phone: inv.resident_wa || '',
            recipientName: `${inv.resident_name} (${inv.room_code})`,
            title: `Kirim Tagihan Sewa ${inv.room_code}`,
            message: buildInvoiceWaMessage(tenant, inv),
          });
        });
      });

      container.querySelectorAll('[data-kost-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const inv = d.kost_invoices.find((i) => i.id === btn.getAttribute('data-kost-pay'));
          if (inv) openPaymentModal(tenant, inv, rerender);
        });
      });

      container.querySelectorAll('[data-kost-quick-room]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!canEdit) return;
          const rm = d.kost_rooms.find((r) => r.id === btn.getAttribute('data-kost-quick-room'));
          if (!rm) return;
          if (rm.status === 'Kosong' || rm.status === 'Booking') {
            openCheckInModal(tenant, rm, rerender);
          } else if (rm.status === 'Terisi') {
            const res = d.kost_residents.find((x) => x.id === rm.resident_id);
            openCheckOutModal(tenant, rm, res, rerender);
          }
        });
      });
    },

    _renderRooms(container, tenant, d, canEdit, rerender) {
      const floors = ['Semua'].concat(Array.from(new Set(d.kost_rooms.map((r) => r.floor || 'Lantai 1'))));
      const statuses = ['Semua', 'Terisi', 'Kosong', 'Booking', 'Perbaikan'];
      const q = (VIEW_STATE.roomSearch || '').toLowerCase();
      const filtered = d.kost_rooms.filter((r) => {
        if (VIEW_STATE.roomFloor !== 'Semua' && (r.floor || 'Lantai 1') !== VIEW_STATE.roomFloor) return false;
        if (VIEW_STATE.roomStatus !== 'Semua' && r.status !== VIEW_STATE.roomStatus) return false;
        if (q && !`${r.code} ${r.type} ${r.resident_name || ''} ${r.facilities || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Denah Kamar &amp; Unit Kontrakan</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Kelola ketersediaan kamar per lantai, proses Check-In/Check-Out, serta catat angka meteran listrik terakhir.</p>
            </div>
            ${canEdit ? `
            <button type="button" id="kost-room-add-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 self-start sm:self-auto">
              <i data-lucide="plus" class="w-4 h-4"></i>
              Tambah Kamar / Unit
            </button>` : ''}
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-1.5">
              ${floors.map((fl) => `
                <button type="button" data-room-floor="${esc(fl)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${VIEW_STATE.roomFloor === fl ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'}">${esc(fl)}</button>
              `).join('')}
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="kost-room-status-sel" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-white">
                ${statuses.map((st) => `<option value="${esc(st)}" ${VIEW_STATE.roomStatus === st ? 'selected' : ''}>Status: ${esc(st)}</option>`).join('')}
              </select>
              <input type="text" id="kost-room-search" value="${esc(VIEW_STATE.roomSearch)}" placeholder="Cari kamar / penghuni..." class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs w-44" />
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            ${filtered.length === 0
              ? '<div class="md:col-span-2 xl:col-span-3 bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Tidak ada kamar yang sesuai filter.</div>'
              : filtered.map((rm) => {
                  const st = roomStatusMeta(rm.status);
                  const res = d.kost_residents.find((x) => x.id === rm.resident_id);
                  return `
                    <div class="bg-white rounded-2xl border ${st.border} p-5 flex flex-col justify-between gap-4">
                      <div class="space-y-2.5">
                        <div class="flex items-start justify-between gap-2">
                          <div>
                            <div class="flex items-center gap-2">
                              <span class="font-mono font-extrabold text-base text-slate-900">${esc(rm.code)}</span>
                              <span class="text-xs font-medium text-slate-500">· ${esc(rm.floor || 'Lantai 1')}</span>
                            </div>
                            <div class="text-xs font-semibold text-slate-700 mt-0.5">${esc(rm.type)}</div>
                          </div>
                          <span class="inline-flex items-center gap-1.5 text-xs font-bold ${st.text}">
                            <span class="w-2 h-2 rounded-full ${st.dot}"></span>
                            ${esc(st.label)}
                          </span>
                        </div>
                        <div class="text-xs text-slate-500">${esc(rm.facilities || 'Fasilitas standar')}</div>
                        <div class="flex items-center justify-between pt-2 border-t border-slate-100 text-xs tabular-nums">
                          <span class="text-slate-500">Tarif Bulanan</span>
                          <span class="font-mono font-bold text-slate-900">${rp(rm.monthly_rate)}</span>
                        </div>
                        <div class="flex items-center justify-between text-xs tabular-nums">
                          <span class="text-slate-500">Meteran Listrik</span>
                          <span class="font-mono text-slate-700">${safeNum(rm.last_kwh, 0)} kWh</span>
                        </div>
                        ${rm.status === 'Terisi' ? `
                        <div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
                          <div class="font-semibold text-slate-900">${esc((res && res.name) || rm.resident_name || 'Penghuni')}</div>
                          <div class="text-[11px] text-slate-600 mt-0.5">Masuk ${esc((res && res.check_in) || '-')} · Jatuh tempo tgl ${esc(String((res && res.billing_day) || 1))}</div>
                        </div>` : ''}
                      </div>

                      ${canEdit ? `
                      <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                        ${rm.status === 'Terisi' ? `
                          <button type="button" data-room-contract="${esc(rm.id)}" class="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                            <i data-lucide="file-text" class="w-3.5 h-3.5"></i> Kontrak A4
                          </button>
                          <button type="button" data-room-checkout="${esc(rm.id)}" class="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100">
                            <i data-lucide="log-out" class="w-3.5 h-3.5"></i> Check-Out
                          </button>
                        ` : `
                          <button type="button" data-room-checkin="${esc(rm.id)}" class="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                            <i data-lucide="log-in" class="w-3.5 h-3.5"></i> Check-In Penghuni
                          </button>
                          <button type="button" data-room-toggle-maint="${esc(rm.id)}" class="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                            ${rm.status === 'Perbaikan' ? 'Siap Huni' : 'Perbaikan'}
                          </button>
                        `}
                      </div>` : ''}
                    </div>
                  `;
                }).join('')}
          </div>
        </div>
      `;

      const addBtn = document.getElementById('kost-room-add-btn');
      if (addBtn) addBtn.addEventListener('click', () => openAddRoomModal(tenant, rerender));

      container.querySelectorAll('[data-room-floor]').forEach((b) => {
        b.addEventListener('click', () => { VIEW_STATE.roomFloor = b.getAttribute('data-room-floor'); rerender(); });
      });
      const stSel = document.getElementById('kost-room-status-sel');
      if (stSel) stSel.addEventListener('change', () => { VIEW_STATE.roomStatus = stSel.value; rerender(); });
      const srch = document.getElementById('kost-room-search');
      if (srch) srch.addEventListener('input', () => { VIEW_STATE.roomSearch = srch.value; rerender(); });

      container.querySelectorAll('[data-room-checkin]').forEach((b) => {
        b.addEventListener('click', () => {
          const rm = d.kost_rooms.find((r) => r.id === b.getAttribute('data-room-checkin'));
          if (rm) openCheckInModal(tenant, rm, rerender);
        });
      });
      container.querySelectorAll('[data-room-checkout]').forEach((b) => {
        b.addEventListener('click', () => {
          const rm = d.kost_rooms.find((r) => r.id === b.getAttribute('data-room-checkout'));
          if (!rm) return;
          const res = d.kost_residents.find((x) => x.id === rm.resident_id);
          openCheckOutModal(tenant, rm, res, rerender);
        });
      });
      container.querySelectorAll('[data-room-contract]').forEach((b) => {
        b.addEventListener('click', () => {
          const rm = d.kost_rooms.find((r) => r.id === b.getAttribute('data-room-contract'));
          if (!rm) return;
          const res = d.kost_residents.find((x) => x.id === rm.resident_id);
          if (res) openContractPrintModal(tenant, res, rm);
        });
      });
      container.querySelectorAll('[data-room-toggle-maint]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-room-toggle-maint');
          global.API.mutateTenant(tenant.id, (t) => {
            const rm = ensureData(t).kost_rooms.find((r) => r.id === id);
            if (rm && rm.status !== 'Terisi') rm.status = rm.status === 'Perbaikan' ? 'Kosong' : 'Perbaikan';
          });
          rerender();
        });
      });
    },

    _renderInvoices(container, tenant, d, canEdit, rerender) {
      const cfg = d.kost_config;
      const period = VIEW_STATE.billPeriod || curMonth();
      const q = (VIEW_STATE.billSearch || '').toLowerCase();
      const list = d.kost_invoices.filter((i) => {
        if (VIEW_STATE.billStatus === 'Lunas' && i.status !== 'Lunas') return false;
        if (VIEW_STATE.billStatus === 'Belum Bayar' && i.status === 'Lunas') return false;
        if (q && !`${i.invoice_no} ${i.room_code} ${i.resident_name} ${i.period}`.toLowerCase().includes(q)) return false;
        return true;
      });

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Tagihan Bulanan, Meteran Listrik &amp; Kwitansi</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Terbitkan tagihan massal 1-klik, hitung pemakaian kWh listrik &amp; denda keterlambatan otomatis, dan terima QRIS 0%.</p>
            </div>
            ${canEdit ? `
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="kost-inv-bulk-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100">
                <i data-lucide="sparkles" class="w-4 h-4"></i>
                Terbitkan Massal (${esc(period)})
              </button>
              <button type="button" id="kost-inv-new-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                <i data-lucide="plus" class="w-4 h-4"></i>
                Tagihan + Meteran kWh
              </button>
            </div>` : ''}
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-1.5">
              ${['Semua', 'Belum Bayar', 'Lunas'].map((st) => `
                <button type="button" data-inv-status="${esc(st)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${VIEW_STATE.billStatus === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'}">${esc(st)}</button>
              `).join('')}
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="month" id="kost-inv-period" value="${esc(period)}" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono" />
              <input type="text" id="kost-inv-search" value="${esc(VIEW_STATE.billSearch)}" placeholder="Cari kamar / penghuni..." class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs w-44" />
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th class="px-4 py-3 font-semibold">Kamar &amp; Penghuni</th>
                  <th class="px-4 py-3 font-semibold">Periode / Jatuh Tempo</th>
                  <th class="px-4 py-3 font-semibold text-right">Sewa</th>
                  <th class="px-4 py-3 font-semibold text-right">Listrik &amp; Air</th>
                  <th class="px-4 py-3 font-semibold text-right">Denda</th>
                  <th class="px-4 py-3 font-semibold text-right">Total</th>
                  <th class="px-4 py-3 font-semibold">Status</th>
                  <th class="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 tabular-nums">
                ${list.length === 0
                  ? '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-500">Belum ada data tagihan yang sesuai.</td></tr>'
                  : list.map((inv) => {
                      const calc = computeInvoiceTotal(inv, cfg);
                      const st = invoiceStatusMeta(inv, cfg);
                      const utilTotal = calc.elecCost + calc.waterCost + calc.otherFee;
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-4 py-3">
                            <div class="font-bold text-slate-900"><span class="font-mono">${esc(inv.room_code)}</span> · ${esc(inv.resident_name)}</div>
                            <div class="text-[11px] font-mono text-slate-500">${esc(inv.invoice_no)}</div>
                          </td>
                          <td class="px-4 py-3">
                            <div class="font-mono font-semibold text-slate-800">${esc(inv.period)}</div>
                            <div class="text-[11px] text-slate-500">Tempo: ${esc(inv.due_date)}</div>
                          </td>
                          <td class="px-4 py-3 text-right font-mono">${rp(calc.baseRent)}</td>
                          <td class="px-4 py-3 text-right font-mono">
                            <div>${rp(utilTotal)}</div>
                            ${safeNum(inv.kwh_used) > 0 ? `<div class="text-[10px] text-slate-500">${safeNum(inv.kwh_used)} kWh</div>` : ''}
                          </td>
                          <td class="px-4 py-3 text-right font-mono ${calc.lateFee > 0 ? 'text-rose-600 font-bold' : 'text-slate-400'}">${calc.lateFee > 0 ? rp(calc.lateFee) : '-'}</td>
                          <td class="px-4 py-3 text-right font-mono font-bold text-slate-900">${rp(calc.total)}</td>
                          <td class="px-4 py-3">
                            <span class="font-bold ${st.text}">${esc(st.label)}</span>
                            ${inv.payment_method ? `<div class="text-[10px] text-slate-500">${esc(inv.payment_method)}</div>` : ''}
                          </td>
                          <td class="px-4 py-3 text-right">
                            <div class="inline-flex items-center gap-1.5">
                              <button type="button" data-inv-print="${esc(inv.id)}" class="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100" title="Cetak Kwitansi">
                                <i data-lucide="printer" class="w-3.5 h-3.5"></i>
                              </button>
                              <button type="button" data-inv-wa="${esc(inv.id)}" class="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100" title="Kirim WA">
                                <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                              </button>
                              ${canEdit && inv.status !== 'Lunas' ? `
                              <button type="button" data-inv-pay="${esc(inv.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800">
                                Bayar
                              </button>` : ''}
                            </div>
                          </td>
                        </tr>
                      `;
                    }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      const bulkBtn = document.getElementById('kost-inv-bulk-btn');
      if (bulkBtn) bulkBtn.addEventListener('click', () => generateBulkMonthlyInvoices(tenant, period, rerender));
      const newBtn = document.getElementById('kost-inv-new-btn');
      if (newBtn) newBtn.addEventListener('click', () => openManualInvoiceModal(tenant, rerender));

      container.querySelectorAll('[data-inv-status]').forEach((b) => {
        b.addEventListener('click', () => { VIEW_STATE.billStatus = b.getAttribute('data-inv-status'); rerender(); });
      });
      const perInput = document.getElementById('kost-inv-period');
      if (perInput) perInput.addEventListener('change', () => { VIEW_STATE.billPeriod = perInput.value; rerender(); });
      const srch = document.getElementById('kost-inv-search');
      if (srch) srch.addEventListener('input', () => { VIEW_STATE.billSearch = srch.value; rerender(); });

      container.querySelectorAll('[data-inv-print]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = d.kost_invoices.find((i) => i.id === b.getAttribute('data-inv-print'));
          if (inv) openReceiptModal(tenant, inv);
        });
      });
      container.querySelectorAll('[data-inv-wa]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = d.kost_invoices.find((i) => i.id === b.getAttribute('data-inv-wa'));
          if (!inv) return;
          global.UI.openWaModal({
            phone: inv.resident_wa || '',
            recipientName: `${inv.resident_name} (${inv.room_code})`,
            title: `Kirim Rincian Tagihan ${inv.room_code}`,
            message: buildInvoiceWaMessage(tenant, inv),
          });
        });
      });
      container.querySelectorAll('[data-inv-pay]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = d.kost_invoices.find((i) => i.id === b.getAttribute('data-inv-pay'));
          if (inv) openPaymentModal(tenant, inv, rerender);
        });
      });
    },

    _renderResidents(container, tenant, d, canEdit, rerender) {
      const q = (VIEW_STATE.residentSearch || '').toLowerCase();
      const list = d.kost_residents.filter((r) => !q || `${r.name} ${r.room_code} ${r.phone} ${r.ktp_no}`.toLowerCase().includes(q));

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Penghuni, Deposit &amp; Surat Kontrak</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Arsip data KTP penghuni, kontak darurat, status uang jaminan (deposit), dan cetak perjanjian sewa A4.</p>
            </div>
            <input type="text" id="kost-res-search" value="${esc(VIEW_STATE.residentSearch)}" placeholder="Cari nama / kamar / KTP..." class="px-3.5 py-2 rounded-xl border border-slate-200 text-xs w-56 bg-white" />
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th class="px-4 py-3 font-semibold">Penghuni &amp; KTP</th>
                  <th class="px-4 py-3 font-semibold">Kamar</th>
                  <th class="px-4 py-3 font-semibold">Kontak &amp; Darurat</th>
                  <th class="px-4 py-3 font-semibold">Masuk / Tempo</th>
                  <th class="px-4 py-3 font-semibold text-right">Deposit</th>
                  <th class="px-4 py-3 font-semibold">Status</th>
                  <th class="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 tabular-nums">
                ${list.length === 0
                  ? '<tr><td colspan="7" class="px-4 py-8 text-center text-slate-500">Belum ada data penghuni. Lakukan Check-In dari menu Denah Kamar.</td></tr>'
                  : list.map((res) => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="px-4 py-3">
                        <div class="font-bold text-slate-900">${esc(res.name)}</div>
                        <div class="text-[11px] font-mono text-slate-500">NIK: ${esc(res.ktp_no || '-')}</div>
                      </td>
                      <td class="px-4 py-3 font-mono font-bold text-slate-900">${esc(res.room_code || '-')}</td>
                      <td class="px-4 py-3">
                        <div class="font-mono text-slate-800">${esc(res.phone || '-')}</div>
                        <div class="text-[11px] text-slate-500">Darurat: ${esc(res.emergency_contact || '-')}</div>
                      </td>
                      <td class="px-4 py-3">
                        <div>Masuk: ${esc(res.check_in || '-')}</div>
                        <div class="text-[11px] text-slate-500">Jatuh tempo tgl ${esc(String(res.billing_day || 1))}</div>
                      </td>
                      <td class="px-4 py-3 text-right">
                        <div class="font-mono font-bold text-slate-900">${rp(res.deposit_amount)}</div>
                        <div class="text-[10px] text-slate-500">${esc(res.deposit_status || '-')}</div>
                      </td>
                      <td class="px-4 py-3">
                        <span class="font-bold ${res.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-500'}">${esc(res.status)}</span>
                      </td>
                      <td class="px-4 py-3 text-right">
                        <div class="inline-flex items-center gap-1.5">
                          <button type="button" data-res-contract="${esc(res.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                            Kontrak A4
                          </button>
                          <button type="button" data-res-wa="${esc(res.id)}" class="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100" title="WhatsApp">
                            <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      const srch = document.getElementById('kost-res-search');
      if (srch) srch.addEventListener('input', () => { VIEW_STATE.residentSearch = srch.value; rerender(); });

      container.querySelectorAll('[data-res-contract]').forEach((b) => {
        b.addEventListener('click', () => {
          const res = d.kost_residents.find((x) => x.id === b.getAttribute('data-res-contract'));
          if (!res) return;
          const rm = d.kost_rooms.find((r) => r.id === res.room_id || r.code === res.room_code);
          openContractPrintModal(tenant, res, rm);
        });
      });
      container.querySelectorAll('[data-res-wa]').forEach((b) => {
        b.addEventListener('click', () => {
          const res = d.kost_residents.find((x) => x.id === b.getAttribute('data-res-wa'));
          if (!res) return;
          global.UI.openWaModal({
            phone: res.phone || '',
            recipientName: `${res.name} (${res.room_code})`,
            title: `Hubungi Penghuni ${res.room_code}`,
            message: `Halo Kak *${res.name}* (Kamar ${res.room_code}), pesan dari pengelola *${tenant.name}*: `,
          });
        });
      });
    },

    _renderComplaintsAndPortal(container, tenant, d, role, canEdit, rerender) {
      const cfg = d.kost_config;
      const isResidentPortal = role === 'penghuni';
      const pq = (VIEW_STATE.portalQuery || '').trim().toLowerCase();
      const matchedInvoices = pq
        ? d.kost_invoices.filter((i) => i.room_code.toLowerCase() === pq || (i.resident_wa || '').toLowerCase().includes(pq) || (i.resident_name || '').toLowerCase().includes(pq))
        : [];
      const complaints = d.kost_complaints.filter((c) => VIEW_STATE.complaintStatus === 'Semua' || c.status === VIEW_STATE.complaintStatus);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div>
              <h1 class="font-display font-bold text-lg text-slate-900">${isResidentPortal ? 'Portal Penghuni Mandiri' : 'Portal Cek Tagihan Penghuni &amp; Lapor Kerusakan'}</h1>
              <p class="text-xs text-slate-500 mt-0.5">Penghuni dapat mengecek status tagihan sewa dengan mengetik Kode Kamar (mis. <span class="font-mono font-semibold text-slate-700">A-01</span>) atau No. WA, lalu bayar via QRIS 0% atau kirim laporan kerusakan kamar.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="text" id="kost-portal-query" value="${esc(VIEW_STATE.portalQuery)}" placeholder="Masukkan Kode Kamar (A-01) atau Nama / WA..." class="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              <button type="button" id="kost-portal-search-btn" class="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700">Cek Tagihan</button>
            </div>
            ${pq ? `
              <div class="space-y-2 pt-2 border-t border-slate-100">
                ${matchedInvoices.length === 0
                  ? `<div class="text-xs text-slate-500">Tidak ditemukan tagihan untuk kata kunci "<strong>${esc(VIEW_STATE.portalQuery)}</strong>".</div>`
                  : matchedInvoices.slice(0, 4).map((inv) => {
                      const calc = computeInvoiceTotal(inv, cfg);
                      const st = invoiceStatusMeta(inv, cfg);
                      return `
                        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                          <div>
                            <div class="font-bold text-slate-900">${esc(inv.room_code)} · ${esc(inv.resident_name)} (${esc(inv.period)})</div>
                            <div class="text-slate-500">Jatuh tempo ${esc(inv.due_date)} · <strong class="${st.text}">${esc(st.label)}</strong></div>
                          </div>
                          <div class="flex items-center gap-2">
                            <span class="font-mono font-bold text-slate-900">${rp(calc.total)}</span>
                            ${inv.status !== 'Lunas' ? `<button type="button" data-portal-qris="${esc(inv.id)}" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700">Bayar QRIS 0%</button>` : `<button type="button" data-portal-receipt="${esc(inv.id)}" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold">Kwitansi</button>`}
                          </div>
                        </div>
                      `;
                    }).join('')}
              </div>
            ` : ''}
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form id="kost-complaint-form" class="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 self-start">
              <h2 class="font-display font-bold text-sm text-slate-900">Kirim Laporan Kerusakan / Komplain</h2>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kamar / Unit</label>
                <select name="room_code" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white">
                  ${d.kost_rooms.map((r) => `<option value="${esc(r.code)}">${esc(r.code)} (${esc(r.resident_name || r.status)})</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori Kerusakan</label>
                <select name="category" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white">
                  <option value="AC / Elektronik">AC / Elektronik</option>
                  <option value="Air / Sanitasi">Air / Kran / Sanitasi</option>
                  <option value="Listrik / Lampu">Listrik / Lampu</option>
                  <option value="WiFi / Internet">WiFi / Internet</option>
                  <option value="Kunci / Furnitur">Kunci / Pintu / Furnitur</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Prioritas</label>
                <select name="priority" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white">
                  <option value="Normal">Normal</option>
                  <option value="Mendesak">Mendesak</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Keterangan Keluhan</label>
                <textarea name="description" required rows="3" placeholder="Contoh: AC kamar kurang dingin & menetes air..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"></textarea>
              </div>
              <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">Kirim Tiket Perbaikan</button>
            </form>

            <div class="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-display font-bold text-sm text-slate-900">Daftar Tiket Maintenance &amp; Komplain</h2>
                <div class="flex items-center gap-1.5">
                  ${['Semua', 'Baru', 'Diproses', 'Selesai'].map((st) => `
                    <button type="button" data-comp-status="${esc(st)}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold ${VIEW_STATE.complaintStatus === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}">${esc(st)}</button>
                  `).join('')}
                </div>
              </div>
              <div class="divide-y divide-slate-100">
                ${complaints.length === 0
                  ? '<div class="p-8 text-center text-xs text-slate-500">Belum ada tiket komplain pada status ini.</div>'
                  : complaints.map((c) => {
                      const stColor = c.status === 'Selesai' ? 'text-emerald-700' : c.status === 'Diproses' ? 'text-amber-700' : 'text-rose-600';
                      return `
                        <div class="p-4 flex flex-wrap items-start justify-between gap-3">
                          <div class="space-y-1 min-w-0 flex-1">
                            <div class="flex flex-wrap items-center gap-2 text-xs">
                              <span class="font-mono font-bold text-slate-900">${esc(c.room_code)}</span>
                              <span class="font-semibold text-slate-700">${esc(c.category)}</span>
                              <span class="font-bold ${stColor}">· ${esc(c.status)}</span>
                              ${c.priority === 'Mendesak' ? '<span class="text-[11px] font-bold text-rose-600">· Mendesak</span>' : ''}
                            </div>
                            <p class="text-xs text-slate-600">${esc(c.description)}</p>
                            <div class="text-[11px] text-slate-400">Dilaporkan ${esc(c.date)} oleh ${esc(c.reporter_name || 'Penghuni')}${safeNum(c.repair_cost) > 0 ? ` · Biaya perbaikan ${rp(c.repair_cost)}` : ''}</div>
                          </div>
                          ${canEdit && c.status !== 'Selesai' ? `
                          <div class="flex items-center gap-1.5">
                            ${c.status === 'Baru' ? `<button type="button" data-comp-process="${esc(c.id)}" class="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold">Proses</button>` : ''}
                            <button type="button" data-comp-done="${esc(c.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700">Selesai</button>
                          </div>` : ''}
                        </div>
                      `;
                    }).join('')}
              </div>
            </div>
          </div>
        </div>
      `;

      const pInput = document.getElementById('kost-portal-query');
      const pBtn = document.getElementById('kost-portal-search-btn');
      const runPortal = () => {
        VIEW_STATE.portalQuery = pInput ? pInput.value : '';
        rerender();
      };
      if (pBtn) pBtn.addEventListener('click', runPortal);
      if (pInput) pInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runPortal(); } });

      container.querySelectorAll('[data-portal-qris]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = d.kost_invoices.find((i) => i.id === b.getAttribute('data-portal-qris'));
          if (!inv) return;
          const calc = computeInvoiceTotal(inv, cfg);
          global.UI.openQrisModal({
            tenant,
            amount: calc.total,
            title: `Bayar Sewa ${inv.room_code} — ${inv.period}`,
            subtitle: `${inv.resident_name} · QRIS Dinamis 0%`,
            onConfirmPaid: () => settleInvoice(tenant.id, inv.id, 'QRIS', rerender),
          });
        });
      });

      container.querySelectorAll('[data-portal-receipt]').forEach((b) => {
        b.addEventListener('click', () => {
          const inv = d.kost_invoices.find((i) => i.id === b.getAttribute('data-portal-receipt'));
          if (inv) openReceiptModal(tenant, inv);
        });
      });

      const compForm = document.getElementById('kost-complaint-form');
      if (compForm) {
        compForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(compForm);
          const roomCode = String(fd.get('room_code') || '');
          const rm = d.kost_rooms.find((r) => r.code === roomCode);
          global.API.mutateTenant(tenant.id, (t) => {
            ensureData(t).kost_complaints.unshift({
              id: makeId('cmp'),
              room_code: roomCode,
              reporter_name: (rm && rm.resident_name) || 'Penghuni',
              category: String(fd.get('category') || 'Umum'),
              priority: String(fd.get('priority') || 'Normal'),
              description: String(fd.get('description') || '').trim(),
              date: today(),
              status: 'Baru',
              repair_cost: 0,
            });
          });
          global.UI.toast('Tiket laporan kerusakan berhasil dikirim ke pengelola.', 'success');
          rerender();
        });
      }

      container.querySelectorAll('[data-comp-status]').forEach((b) => {
        b.addEventListener('click', () => { VIEW_STATE.complaintStatus = b.getAttribute('data-comp-status'); rerender(); });
      });
      container.querySelectorAll('[data-comp-process]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-comp-process');
          global.API.mutateTenant(tenant.id, (t) => {
            const c = ensureData(t).kost_complaints.find((x) => x.id === id);
            if (c) c.status = 'Diproses';
          });
          rerender();
        });
      });
      container.querySelectorAll('[data-comp-done]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-comp-done');
          const comp = d.kost_complaints.find((x) => x.id === id);
          if (!comp) return;
          global.UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-sm text-slate-900">Selesaikan Tiket ${esc(comp.room_code)}</h3>
                <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="kost-comp-done-form" class="p-5 space-y-3.5">
                <p class="text-xs text-slate-600">${esc(comp.category)}: ${esc(comp.description)}</p>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya Perbaikan / Teknisi (Rp, opsional)</label>
                  <input type="number" name="repair_cost" min="0" step="5000" value="0" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
                  <p class="text-[11px] text-slate-500 mt-1">Jika &gt; 0, otomatis dicatat sebagai Kas Keluar Maintenance di BKU.</p>
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button type="button" onclick="UI.closeModal()" class="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
                  <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Tandai Selesai</button>
                </div>
              </form>
            </div>
          `);
          refreshIconsSafe();
          const df = document.getElementById('kost-comp-done-form');
          if (df) {
            df.addEventListener('submit', (ev) => {
              ev.preventDefault();
              const cost = Math.max(0, safeNum(new FormData(df).get('repair_cost'), 0));
              global.API.mutateTenant(tenant.id, (t) => {
                const c = ensureData(t).kost_complaints.find((x) => x.id === id);
                if (c) {
                  c.status = 'Selesai';
                  c.repair_cost = cost;
                }
                if (cost > 0) {
                  t.cashflow = t.cashflow || [];
                  t.cashflow.unshift({
                    id: makeId('cf-mnt'),
                    date: today(),
                    type: 'out',
                    category: 'Perawatan & Perbaikan Kamar',
                    desc: `Perbaikan ${comp.room_code} — ${comp.category}`,
                    amount: cost,
                    ref: 'MNT-' + comp.room_code,
                  });
                }
              });
              global.UI.closeModal();
              global.UI.toast(`Tiket perbaikan ${comp.room_code} ditandai selesai.`, 'success');
              rerender();
            });
          }
        });
      });
    },
  };

  global.AppKost = AppKost;
})(window);
