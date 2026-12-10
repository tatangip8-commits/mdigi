/**
 * mdigi Koperasi Simpan Pinjam (KSP) — Simpanan, Pinjaman, Angsuran & Pembagian SHU
 * Modul lengkap manajemen koperasi modern Indonesia:
 * - Simpanan Pokok, Simpanan Wajib (termasuk Setor Massal Bulanan 1-Klik) & Simpanan Sukarela (Setor/Tarik)
 * - Pengajuan & Approval Pinjaman dengan Kalkulator Bunga Flat vs Menurun/Anuitas, Provisi & Akad A4
 * - Penagihan & Pembayaran Angsuran Bulanan + Denda Telat Otomatis via Tunai, Transfer & QRIS Dinamis 0%
 * - Cetak Bukti Simpanan / Kwitansi Angsuran Thermal 58mm / A5 & Pengingat Jatuh Tempo WhatsApp 1-Klik
 * - Data Anggota & Kalkulator Pembagian SHU Tahunan (Jasa Modal + Jasa Usaha) siap cetak laporan RAT
 * - Portal Anggota Mandiri (cek saldo simpanan, mutasi, status angsuran & estimasi SHU)
 */
(function (global) {
  'use strict';

  const VIEW_STATE = {
    savingFilter: 'Semua',
    savingSearch: '',
    loanFilter: 'Semua',
    instFilter: 'Belum Bayar',
    memberSearch: '',
    portalQuery: 'KSP-001',
    shuTotalInput: 18000000,
    shuYearInput: new Date().getFullYear(),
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

  function addMonthsIso(baseIso, months) {
    const d = new Date((baseIso || today()) + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return today();
    d.setMonth(d.getMonth() + safeNum(months, 1));
    return d.toISOString().slice(0, 10);
  }

  function daysLate(dueIso) {
    const t = new Date(today() + 'T00:00:00');
    const d = new Date(String(dueIso || today()).slice(0, 10) + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return 0;
    const diff = Math.floor((t.getTime() - d.getTime()) / 86400000);
    return diff > 0 ? diff : 0;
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
    if (!d.ksp_config || typeof d.ksp_config !== 'object') {
      d.ksp_config = {
        simpanan_pokok: 100000,
        simpanan_wajib: 50000,
        interest_rate_pct: 1.5,
        interest_type: 'Flat',
        admin_fee_pct: 1.0,
        late_fee_pct_day: 0.2,
        shu_modal_pct: 40,
        shu_usaha_pct: 40,
        wa_footer: 'Pembayaran simpanan/angsuran dapat dilakukan via QRIS 0% tanpa potongan atau transfer rekening resmi koperasi.',
      };
    }
    if (!Array.isArray(d.ksp_members)) d.ksp_members = [];
    if (!Array.isArray(d.ksp_savings_tx)) d.ksp_savings_tx = [];
    if (!Array.isArray(d.ksp_loans)) d.ksp_loans = [];
    if (!Array.isArray(d.ksp_installments)) d.ksp_installments = [];
    if (!Array.isArray(d.ksp_shu_periods)) d.ksp_shu_periods = [];
    return d;
  }

  function calcLoanPlan(principal, ratePct, tenorMonths, interestType, adminFeePct, disburseDate) {
    const P = Math.max(0, safeNum(principal, 0));
    const n = Math.max(1, Math.min(60, Math.round(safeNum(tenorMonths, 12))));
    const r = Math.max(0, safeNum(ratePct, 1.5)) / 100;
    const adminFee = Math.round(P * Math.max(0, safeNum(adminFeePct, 1)) / 100);
    const schedule = [];
    let totalPayable = 0;

    if (interestType === 'Menurun' && r > 0) {
      const pmt = Math.round((P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));
      let rem = P;
      for (let i = 1; i <= n; i++) {
        const interestPart = Math.round(rem * r);
        const principalPart = i === n ? rem : Math.max(0, pmt - interestPart);
        rem = Math.max(0, rem - principalPart);
        const totalDue = principalPart + interestPart;
        totalPayable += totalDue;
        schedule.push({
          period_no: i,
          due_date: addMonthsIso(disburseDate || today(), i),
          principal_part: principalPart,
          interest_part: interestPart,
          total_due: totalDue,
        });
      }
    } else {
      const basePrincipal = Math.round(P / n);
      const interestPart = Math.round(P * r);
      let rem = P;
      for (let i = 1; i <= n; i++) {
        const principalPart = i === n ? rem : basePrincipal;
        rem = Math.max(0, rem - principalPart);
        const totalDue = principalPart + interestPart;
        totalPayable += totalDue;
        schedule.push({
          period_no: i,
          due_date: addMonthsIso(disburseDate || today(), i),
          principal_part: principalPart,
          interest_part: interestPart,
          total_due: totalDue,
        });
      }
    }

    const monthlyInstallment = schedule.length > 0 ? schedule[0].total_due : 0;
    return {
      principal: P,
      tenor_months: n,
      admin_fee: adminFee,
      net_disbursement: Math.max(0, P - adminFee),
      monthly_installment: monthlyInstallment,
      total_payable: totalPayable,
      total_interest: Math.max(0, totalPayable - P),
      schedule,
    };
  }

  function computeShuDistribution(d, totalShu, modalPct, usahaPct) {
    const activeMembers = (d.ksp_members || []).filter((m) => m.status === 'Aktif');
    const shuPool = Math.max(0, safeNum(totalShu, 0));
    const mPct = Math.max(0, safeNum(modalPct, 40));
    const uPct = Math.max(0, safeNum(usahaPct, 40));
    const modalPool = Math.round(shuPool * mPct / 100);
    const usahaPool = Math.round(shuPool * uPct / 100);

    const interestByMember = {};
    (d.ksp_installments || [])
      .filter((inst) => inst.status === 'Lunas')
      .forEach((inst) => {
        const mid = inst.member_id || inst.member_no;
        interestByMember[mid] = (interestByMember[mid] || 0) + safeNum(inst.interest_part, 0);
      });

    const totalSavingsPool = activeMembers.reduce(
      (s, m) => s + safeNum(m.simpanan_pokok) + safeNum(m.simpanan_wajib) + safeNum(m.simpanan_sukarela),
      0
    );
    const totalInterestPool = activeMembers.reduce(
      (s, m) => s + safeNum(interestByMember[m.id] || interestByMember[m.member_no] || 0),
      0
    );

    const rows = activeMembers.map((m) => {
      const savings = safeNum(m.simpanan_pokok) + safeNum(m.simpanan_wajib) + safeNum(m.simpanan_sukarela);
      const paidInterest = safeNum(interestByMember[m.id] || interestByMember[m.member_no] || 0);
      const jasaModal = totalSavingsPool > 0 ? Math.round((savings / totalSavingsPool) * modalPool) : 0;
      const jasaUsaha = totalInterestPool > 0 ? Math.round((paidInterest / totalInterestPool) * usahaPool) : 0;
      return {
        member: m,
        savings,
        paidInterest,
        jasaModal,
        jasaUsaha,
        totalShuMember: jasaModal + jasaUsaha,
      };
    });

    return {
      shuPool,
      modalPool,
      usahaPool,
      cadanganPool: Math.max(0, shuPool - modalPool - usahaPool),
      totalSavingsPool,
      totalInterestPool,
      rows,
    };
  }

  function openSavingReceipt(tenant, tx) {
    const html58 = `
      <div class="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="font-bold text-xs uppercase">${esc(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${esc((tenant.settings && tenant.settings.address) || '')}</div>
        <div class="text-[10px] font-bold mt-1">BUKTI ${esc(tx.direction).toUpperCase()} SIMPANAN</div>
      </div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="flex justify-between"><span>No. Transaksi</span><span class="font-bold">${esc(tx.tx_no)}</span></div>
        <div class="flex justify-between"><span>Tanggal</span><span>${esc(tx.tx_date)}</span></div>
        <div class="flex justify-between"><span>Anggota</span><span>${esc(tx.member_no)} · ${esc(tx.member_name)}</span></div>
        <div class="flex justify-between"><span>Jenis</span><span>Simpanan ${esc(tx.saving_type)}</span></div>
        <div class="flex justify-between"><span>Metode</span><span>${esc(tx.payment_method || 'Tunai')}</span></div>
      </div>
      <div class="flex justify-between font-bold text-xs pb-2 border-b border-dashed border-slate-300 mb-2">
        <span>NOMINAL</span><span>${rp(tx.amount)}</span>
      </div>
      ${tx.notes ? `<div class="text-[10px] text-slate-600 mb-2">Ket: ${esc(tx.notes)}</div>` : ''}
      <div class="text-center text-[10px] text-slate-500">Simpan bukti transaksi ini sebagai arsip anggota.</div>
    `;
    const htmlA5 = `
      <div class="border-b-2 border-slate-900 pb-3 mb-4 flex items-start justify-between">
        <div>
          <h2 class="font-bold text-base uppercase text-slate-900">${esc(tenant.name)}</h2>
          <p class="text-xs text-slate-600">${esc((tenant.settings && tenant.settings.address) || '')}</p>
        </div>
        <div class="text-right">
          <div class="text-xs font-bold uppercase tracking-wider text-emerald-700">Bukti ${esc(tx.direction)} Simpanan</div>
          <div class="font-mono text-xs text-slate-600">${esc(tx.tx_no)} · ${esc(tx.tx_date)}</div>
        </div>
      </div>
      <table class="w-full text-xs border border-slate-200 mb-4">
        <tbody>
          <tr class="border-b border-slate-200"><td class="p-2 bg-slate-50 font-semibold w-40">Anggota</td><td class="p-2 font-bold">${esc(tx.member_no)} — ${esc(tx.member_name)}</td></tr>
          <tr class="border-b border-slate-200"><td class="p-2 bg-slate-50 font-semibold">Jenis Transaksi</td><td class="p-2">${esc(tx.direction)} Simpanan ${esc(tx.saving_type)}</td></tr>
          <tr class="border-b border-slate-200"><td class="p-2 bg-slate-50 font-semibold">Metode Pembayaran</td><td class="p-2">${esc(tx.payment_method || 'Tunai')}</td></tr>
          <tr class="border-b border-slate-200"><td class="p-2 bg-slate-50 font-semibold">Nominal</td><td class="p-2 font-mono font-bold text-sm text-emerald-700">${rp(tx.amount)}</td></tr>
          <tr><td class="p-2 bg-slate-50 font-semibold">Catatan</td><td class="p-2">${esc(tx.notes || '-')}</td></tr>
        </tbody>
      </table>
    `;
    global.UI.openPrintModal({
      title: `Bukti Simpanan ${tx.tx_no}`,
      html58,
      htmlA5,
    });
  }

  function openInstallmentReceipt(tenant, inst) {
    const grand = safeNum(inst.total_due) + safeNum(inst.late_fee);
    const html58 = `
      <div class="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="font-bold text-xs uppercase">${esc(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${esc((tenant.settings && tenant.settings.address) || '')}</div>
        <div class="text-[10px] font-bold mt-1">KWITANSI ANGSURAN PINJAMAN</div>
      </div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="flex justify-between"><span>No. Kwitansi</span><span class="font-bold">${esc(inst.installment_no)}</span></div>
        <div class="flex justify-between"><span>No. Pinjaman</span><span>${esc(inst.loan_no)} (Ke-${inst.period_no})</span></div>
        <div class="flex justify-between"><span>Anggota</span><span>${esc(inst.member_name)}</span></div>
        <div class="flex justify-between"><span>Tgl Bayar</span><span>${esc(inst.paid_date || today())}</span></div>
      </div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="flex justify-between"><span>Angsuran Pokok</span><span>${rp(inst.principal_part)}</span></div>
        <div class="flex justify-between"><span>Jasa / Bunga</span><span>${rp(inst.interest_part)}</span></div>
        ${safeNum(inst.late_fee) > 0 ? `<div class="flex justify-between"><span>Denda Telat</span><span>${rp(inst.late_fee)}</span></div>` : ''}
        <div class="flex justify-between font-bold text-xs pt-1 border-t border-slate-200"><span>TOTAL LUNAS</span><span>${rp(grand)}</span></div>
        <div class="flex justify-between"><span>Metode</span><span>${esc(inst.payment_method || 'Tunai')}</span></div>
      </div>
      <div class="text-center text-[10px] text-slate-500">Terima kasih atas ketepatan pembayaran Anda.</div>
    `;
    const htmlA5 = `
      <div class="border-b-2 border-slate-900 pb-3 mb-4 flex items-start justify-between">
        <div>
          <h2 class="font-bold text-base uppercase text-slate-900">${esc(tenant.name)}</h2>
          <p class="text-xs text-slate-600">${esc((tenant.settings && tenant.settings.address) || '')}</p>
        </div>
        <div class="text-right">
          <div class="text-xs font-bold uppercase text-emerald-700">Kwitansi Angsuran Pinjaman</div>
          <div class="font-mono text-xs text-slate-600">${esc(inst.installment_no)} · ${esc(inst.paid_date || today())}</div>
        </div>
      </div>
      <table class="w-full text-xs border border-slate-200">
        <tbody>
          <tr class="border-b border-slate-200"><td class="p-2 bg-slate-50 font-semibold w-44">Anggota</td><td class="p-2 font-bold">${esc(inst.member_no)} — ${esc(inst.member_name)}</td></tr>
          <tr class="border-b border-slate-200"><td class="p-2 bg-slate-50 font-semibold">No. Pinjaman &amp; Periode</td><td class="p-2">${esc(inst.loan_no)} · Angsuran ke-${inst.period_no} (Jatuh tempo ${esc(inst.due_date)})</td></tr>
          <tr class="border-b border-slate-200"><td class="p-2 bg-slate-50 font-semibold">Pokok + Jasa/Bunga</td><td class="p-2 font-mono">${rp(inst.principal_part)} + ${rp(inst.interest_part)}</td></tr>
          <tr class="border-b border-slate-200"><td class="p-2 bg-slate-50 font-semibold">Denda Keterlambatan</td><td class="p-2 font-mono">${rp(inst.late_fee)}</td></tr>
          <tr><td class="p-2 bg-slate-50 font-semibold">Total Dibayar (${esc(inst.payment_method || 'Tunai')})</td><td class="p-2 font-mono font-bold text-sm text-emerald-700">${rp(grand)}</td></tr>
        </tbody>
      </table>
    `;
    global.UI.openPrintModal({
      title: `Kwitansi Angsuran ${inst.installment_no}`,
      html58,
      htmlA5,
      waPhone: inst.member_wa || '',
      waMessage: `Halo *${inst.member_name}*, pembayaran angsuran ke-${inst.period_no} pinjaman *${inst.loan_no}* di *${tenant.name}* sebesar *${rp(grand)}* telah *LUNAS* (${inst.payment_method || 'Tunai'}). Terima kasih!`,
    });
  }

  function openLoanContractPrint(tenant, loan, installments) {
    const rowsHtml = installments
      .map(
        (it) => `
      <tr class="border-b border-slate-200">
        <td class="p-1.5 text-center font-mono">${it.period_no}</td>
        <td class="p-1.5 font-mono">${esc(it.due_date)}</td>
        <td class="p-1.5 text-right font-mono">${rp(it.principal_part)}</td>
        <td class="p-1.5 text-right font-mono">${rp(it.interest_part)}</td>
        <td class="p-1.5 text-right font-mono font-bold">${rp(it.total_due)}</td>
        <td class="p-1.5 text-center">${esc(it.status)}</td>
      </tr>`
      )
      .join('');
    const htmlA5 = `
      <div class="border-b-2 border-slate-900 pb-3 mb-4 text-center">
        <h2 class="font-bold text-base uppercase text-slate-900">${esc(tenant.name)}</h2>
        <p class="text-xs text-slate-600">${esc((tenant.settings && tenant.settings.address) || '')}</p>
        <div class="mt-2 font-bold text-sm underline uppercase">Surat Perjanjian Akad Pinjaman Anggota</div>
        <div class="text-xs font-mono text-slate-500">Nomor: ${esc(loan.loan_no)} · Tanggal: ${esc(loan.disburse_date || loan.apply_date)}</div>
      </div>
      <div class="grid grid-cols-2 gap-3 text-xs mb-4 border border-slate-200 rounded-lg p-3 bg-slate-50">
        <div><span class="text-slate-500">Peminjam:</span> <strong>${esc(loan.member_name)} (${esc(loan.member_no)})</strong></div>
        <div><span class="text-slate-500">Plafon Pokok:</span> <strong class="font-mono">${rp(loan.principal)}</strong></div>
        <div><span class="text-slate-500">Tenor &amp; Jasa:</span> <strong>${loan.tenor_months} bulan · ${loan.interest_rate_pct}%/bln (${esc(loan.interest_type)})</strong></div>
        <div><span class="text-slate-500">Angsuran/Bln:</span> <strong class="font-mono text-emerald-700">${rp(loan.monthly_installment)}</strong></div>
        <div><span class="text-slate-500">Biaya Provisi:</span> <strong class="font-mono">${rp(loan.admin_fee)}</strong></div>
        <div><span class="text-slate-500">Agunan / Jaminan:</span> <strong>${esc(loan.collateral || 'Simpanan Anggota')}</strong></div>
      </div>
      <div class="text-xs font-bold text-slate-800 mb-1.5">Jadwal Angsuran Pinjaman:</div>
      <table class="w-full text-[11px] border border-slate-200 mb-6">
        <thead class="bg-slate-100">
          <tr class="border-b border-slate-200">
            <th class="p-1.5">Ke</th>
            <th class="p-1.5 text-left">Jatuh Tempo</th>
            <th class="p-1.5 text-right">Pokok</th>
            <th class="p-1.5 text-right">Jasa</th>
            <th class="p-1.5 text-right">Total</th>
            <th class="p-1.5">Status</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="grid grid-cols-2 gap-8 text-center text-xs pt-4">
        <div>
          <div class="mb-12">Pengurus ${esc(tenant.name)}</div>
          <div class="border-t border-slate-400 pt-1 font-bold">${esc((tenant.settings && tenant.settings.principal_name) || 'Ketua Koperasi')}</div>
        </div>
        <div>
          <div class="mb-12">Anggota Peminjam</div>
          <div class="border-t border-slate-400 pt-1 font-bold">${esc(loan.member_name)}</div>
        </div>
      </div>
    `;
    global.UI.openPrintModal({
      title: `Akad Pinjaman ${loan.loan_no}`,
      html58: `<div class="text-xs"><strong>Akad ${esc(loan.loan_no)}</strong><br/>${esc(loan.member_name)}<br/>Plafon: ${rp(loan.principal)}<br/>Tenor: ${loan.tenor_months} bln<br/>Angsuran: ${rp(loan.monthly_installment)}/bln</div>`,
      htmlA5,
    });
  }

  function openSavingTxModal(tenant, defaultMemberId, defaultDir, rerender) {
    const d = ensureData(tenant);
    const activeMembers = d.ksp_members.filter((m) => m.status === 'Aktif');
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">${defaultDir === 'Tarik' ? 'Tarik Simpanan Sukarela' : 'Setor Simpanan Anggota'}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Otomatis memperbarui saldo anggota &amp; Buku Kas Umum (BKU).</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="ksp-saving-form" class="p-5 space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Anggota</label>
            <select name="member_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              ${activeMembers.map((m) => `<option value="${esc(m.id)}" ${m.id === defaultMemberId ? 'selected' : ''}>${esc(m.member_no)} · ${esc(m.name)} (Sukarela: ${rp(m.simpanan_sukarela)})</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Arah Transaksi</label>
              <select name="direction" id="ksp-sav-dir" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Setor" ${defaultDir !== 'Tarik' ? 'selected' : ''}>Setor Simpanan</option>
                <option value="Tarik" ${defaultDir === 'Tarik' ? 'selected' : ''}>Tarik Simpanan</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jenis Simpanan</label>
              <select name="saving_type" id="ksp-sav-type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Wajib" ${defaultDir !== 'Tarik' ? 'selected' : ''}>Simpanan Wajib</option>
                <option value="Sukarela" ${defaultDir === 'Tarik' ? 'selected' : ''}>Simpanan Sukarela</option>
                <option value="Pokok">Simpanan Pokok</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nominal (Rp)</label>
              <input type="number" name="amount" required min="1000" step="1000" value="${defaultDir === 'Tarik' ? 100000 : safeNum(d.ksp_config.simpanan_wajib, 50000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode</label>
              <select name="payment_method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Tunai">Tunai</option>
                <option value="QRIS">QRIS Dinamis 0%</option>
                <option value="Transfer Bank">Transfer Bank</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
            <input type="text" name="notes" placeholder="Contoh: Simpanan wajib bulan ini" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Transaksi</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('ksp-saving-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const memberId = String(fd.get('member_id') || '');
        const direction = String(fd.get('direction') || 'Setor');
        const savingType = String(fd.get('saving_type') || 'Wajib');
        const amount = Math.max(0, safeNum(fd.get('amount'), 0));
        const method = String(fd.get('payment_method') || 'Tunai');
        const notes = String(fd.get('notes') || '').trim();

        const mem = d.ksp_members.find((m) => m.id === memberId);
        if (!mem || amount <= 0) {
          global.UI.toast('Anggota dan nominal wajib valid.', 'error');
          return;
        }
        const fieldKey = savingType === 'Pokok' ? 'simpanan_pokok' : savingType === 'Wajib' ? 'simpanan_wajib' : 'simpanan_sukarela';
        if (direction === 'Tarik' && savingType !== 'Sukarela') {
          global.UI.toast('Penarikan hanya diizinkan dari Simpanan Sukarela (Simpanan Pokok & Wajib diambil saat keluar keanggotaan).', 'error');
          return;
        }
        if (direction === 'Tarik' && safeNum(mem[fieldKey]) < amount) {
          global.UI.toast(`Saldo Simpanan Sukarela tidak mencukupi (tersedia ${rp(mem[fieldKey])}).`, 'error');
          return;
        }

        const executeSave = () => {
          let createdTx = null;
          global.API.updateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            const target = td.ksp_members.find((m) => m.id === memberId);
            if (!target) return;
            target[fieldKey] = Math.max(0, safeNum(target[fieldKey]) + (direction === 'Setor' ? amount : -amount));
            const txNo = `SMP-${String(td.ksp_savings_tx.length + 101).slice(-3)}`;
            createdTx = {
              id: makeId('smp'),
              tx_no: txNo,
              tx_date: today(),
              member_id: target.id,
              member_no: target.member_no,
              member_name: target.name,
              saving_type: savingType,
              direction,
              amount,
              payment_method: method,
              notes: notes || `${direction} Simpanan ${savingType}`,
            };
            td.ksp_savings_tx.unshift(createdTx);
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-ksp'),
              date: today(),
              type: direction === 'Setor' ? 'in' : 'out',
              category: direction === 'Setor' ? `Simpanan ${savingType}` : 'Penarikan Simpanan Sukarela',
              desc: `${txNo} · ${target.member_no} ${target.name} (${method})`,
              amount,
              ref: txNo,
            });
          });
          global.UI.closeModal();
          global.UI.toast(`${direction} Simpanan ${savingType} ${rp(amount)} berhasil dicatat.`, 'success');
          rerender();
          if (createdTx) openSavingReceipt(global.API.getTenant(tenant.id) || tenant, createdTx);
        };

        if (direction === 'Setor' && method === 'QRIS' && typeof global.UI.openQrisModal === 'function') {
          global.UI.closeModal();
          global.UI.openQrisModal({
            tenant,
            amount,
            title: `Setor Simpanan ${savingType} — ${mem.name}`,
            subtitle: `${mem.member_no} · QRIS Dinamis 0% potongan`,
            confirmLabel: 'Konfirmasi Dana Masuk',
            onConfirm: executeSave,
          });
        } else {
          executeSave();
        }
      });
    }
  }

  function openNewLoanModal(tenant, rerender) {
    const d = ensureData(tenant);
    const cfg = d.ksp_config;
    const activeMembers = d.ksp_members.filter((m) => m.status === 'Aktif');
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Ajukan Pinjaman Anggota + Simulasi</h3>
            <p class="text-xs text-slate-500 mt-0.5">Hitung otomatis angsuran Flat vs Menurun/Anuitas &amp; biaya provisi.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="ksp-loan-form" class="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Anggota Peminjam</label>
            <select name="member_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              ${activeMembers.map((m) => `<option value="${esc(m.id)}">${esc(m.member_no)} · ${esc(m.name)} (Total Simpanan: ${rp(safeNum(m.simpanan_pokok) + safeNum(m.simpanan_wajib) + safeNum(m.simpanan_sukarela))})</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Plafon Pinjaman (Rp)</label>
              <input type="number" name="principal" id="ksp-ln-principal" required min="100000" step="100000" value="5000000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tenor (Bulan)</label>
              <select name="tenor_months" id="ksp-ln-tenor" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="3">3 Bulan</option>
                <option value="6">6 Bulan</option>
                <option value="12" selected>12 Bulan</option>
                <option value="18">18 Bulan</option>
                <option value="24">24 Bulan</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jasa / Bunga (%/bln)</label>
              <input type="number" name="interest_rate_pct" id="ksp-ln-rate" step="0.1" min="0" max="10" value="${safeNum(cfg.interest_rate_pct, 1.5)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Bunga</label>
              <select name="interest_type" id="ksp-ln-type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Flat" ${cfg.interest_type !== 'Menurun' ? 'selected' : ''}>Flat</option>
                <option value="Menurun" ${cfg.interest_type === 'Menurun' ? 'selected' : ''}>Menurun / Anuitas</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Provisi (%)</label>
              <input type="number" name="admin_fee_pct" id="ksp-ln-admin" step="0.1" min="0" max="10" value="${safeNum(cfg.admin_fee_pct, 1)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Agunan / Jaminan</label>
              <input type="text" name="collateral" placeholder="BPKB Motor / SK Pegawai / Simpanan" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tujuan Pinjaman</label>
              <input type="text" name="purpose" placeholder="Modal Usaha UMKM / Renovasi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div id="ksp-loan-preview" class="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 text-xs space-y-1"></div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Ajukan Pinjaman</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const updatePreview = () => {
      const box = document.getElementById('ksp-loan-preview');
      if (!box) return;
      const p = safeNum(document.getElementById('ksp-ln-principal').value, 0);
      const t = safeNum(document.getElementById('ksp-ln-tenor').value, 12);
      const r = safeNum(document.getElementById('ksp-ln-rate').value, 1.5);
      const ty = document.getElementById('ksp-ln-type').value;
      const af = safeNum(document.getElementById('ksp-ln-admin').value, 1);
      const plan = calcLoanPlan(p, r, t, ty, af, today());
      box.innerHTML = `
        <div class="flex justify-between"><span class="text-slate-600">Estimasi Angsuran / Bulan</span><strong class="font-mono text-emerald-800">${rp(plan.monthly_installment)}</strong></div>
        <div class="flex justify-between"><span class="text-slate-600">Biaya Provisi / Admin (${af}%)</span><span class="font-mono">${rp(plan.admin_fee)}</span></div>
        <div class="flex justify-between"><span class="text-slate-600">Dana Cair Bersih ke Anggota</span><strong class="font-mono text-slate-900">${rp(plan.net_disbursement)}</strong></div>
        <div class="flex justify-between pt-1 border-t border-emerald-200"><span class="text-slate-700 font-semibold">Total Pengembalian (${t} bln)</span><strong class="font-mono text-slate-900">${rp(plan.total_payable)}</strong></div>
      `;
    };
    ['ksp-ln-principal', 'ksp-ln-tenor', 'ksp-ln-rate', 'ksp-ln-type', 'ksp-ln-admin'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', updatePreview);
        el.addEventListener('change', updatePreview);
      }
    });
    updatePreview();

    const form = document.getElementById('ksp-loan-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const memberId = String(fd.get('member_id') || '');
        const mem = d.ksp_members.find((m) => m.id === memberId);
        if (!mem) return;
        const principal = Math.max(100000, safeNum(fd.get('principal'), 0));
        const tenor = Math.max(1, safeNum(fd.get('tenor_months'), 12));
        const rate = Math.max(0, safeNum(fd.get('interest_rate_pct'), 1.5));
        const type = String(fd.get('interest_type') || 'Flat');
        const afPct = Math.max(0, safeNum(fd.get('admin_fee_pct'), 1));
        const plan = calcLoanPlan(principal, rate, tenor, type, afPct, today());

        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const loanNo = `PJM-${String(td.ksp_loans.length + 101).slice(-3)}`;
          td.ksp_loans.unshift({
            id: makeId('ln'),
            loan_no: loanNo,
            member_id: mem.id,
            member_no: mem.member_no,
            member_name: mem.name,
            member_wa: mem.phone || '',
            apply_date: today(),
            disburse_date: '',
            principal,
            interest_rate_pct: rate,
            interest_type: type,
            tenor_months: tenor,
            admin_fee: plan.admin_fee,
            monthly_installment: plan.monthly_installment,
            total_payable: plan.total_payable,
            remaining_principal: principal,
            paid_installments: 0,
            collateral: String(fd.get('collateral') || 'Simpanan Anggota').trim(),
            purpose: String(fd.get('purpose') || 'Modal Usaha').trim(),
            status: 'Menunggu',
          });
        });
        global.UI.closeModal();
        global.UI.toast(`Pengajuan pinjaman ${mem.name} (${rp(principal)}) tercatat. Klik "Setujui & Cairkan" untuk pencairan.`, 'success');
        rerender();
      });
    }
  }

  function openPayInstallmentModal(tenant, instId, rerender) {
    const d = ensureData(tenant);
    const inst = d.ksp_installments.find((x) => x.id === instId);
    if (!inst) return;
    const lateDays = daysLate(inst.due_date);
    const latePct = safeNum(d.ksp_config.late_fee_pct_day, 0.2);
    const suggestedLate = lateDays > 0 ? Math.round((safeNum(inst.total_due) * latePct * lateDays) / 100) : 0;

    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Bayar Angsuran ${esc(inst.loan_no)} (Ke-${inst.period_no})</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(inst.member_name)} · Jatuh tempo ${esc(inst.due_date)}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="ksp-pay-inst-form" class="p-5 space-y-3.5">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
            <div class="flex justify-between"><span class="text-slate-500">Angsuran Pokok</span><span class="font-mono font-semibold">${rp(inst.principal_part)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Jasa / Bunga</span><span class="font-mono font-semibold">${rp(inst.interest_part)}</span></div>
            <div class="flex justify-between pt-1 border-t border-slate-200"><span class="font-semibold text-slate-700">Tagihan Pokok + Jasa</span><span class="font-mono font-bold text-slate-900">${rp(inst.total_due)}</span></div>
            ${lateDays > 0 ? `<div class="text-rose-600 font-semibold pt-1">Terlambat ${lateDays} hari (rekomendasi denda ${latePct}%/hr: ${rp(suggestedLate)})</div>` : ''}
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Denda Telat (Rp)</label>
              <input type="number" name="late_fee" min="0" step="1000" value="${suggestedLate}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Bayar</label>
              <select name="payment_method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Tunai">Tunai</option>
                <option value="QRIS">QRIS Dinamis 0%</option>
                <option value="Transfer Bank">Transfer Bank</option>
              </select>
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Lunasi Angsuran</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('ksp-pay-inst-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const lateFee = Math.max(0, safeNum(fd.get('late_fee'), 0));
        const method = String(fd.get('payment_method') || 'Tunai');
        const grandTotal = safeNum(inst.total_due) + lateFee;

        const commitPay = () => {
          let paidInst = null;
          global.API.updateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            const target = td.ksp_installments.find((x) => x.id === instId);
            if (!target || target.status === 'Lunas') return;
            target.late_fee = lateFee;
            target.status = 'Lunas';
            target.paid_date = today();
            target.payment_method = method;
            paidInst = Object.assign({}, target);

            const loan = td.ksp_loans.find((l) => l.id === target.loan_id);
            if (loan) {
              loan.remaining_principal = Math.max(0, safeNum(loan.remaining_principal) - safeNum(target.principal_part));
              loan.paid_installments = safeNum(loan.paid_installments) + 1;
              const stillOpen = td.ksp_installments.some((x) => x.loan_id === loan.id && x.status !== 'Lunas');
              if (!stillOpen || loan.remaining_principal <= 0) {
                loan.remaining_principal = 0;
                loan.status = 'Lunas';
              }
            }
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-ang'),
              date: today(),
              type: 'in',
              category: 'Angsuran Pinjaman KSP',
              desc: `${target.installment_no} · ${target.loan_no} Ke-${target.period_no} (${target.member_name} · ${method})`,
              amount: grandTotal,
              ref: target.installment_no,
            });
          });
          global.UI.closeModal();
          global.UI.toast(`Angsuran ${inst.installment_no} (${rp(grandTotal)}) berhasil dilunasi.`, 'success');
          rerender();
          if (paidInst) openInstallmentReceipt(global.API.getTenant(tenant.id) || tenant, paidInst);
        };

        if (method === 'QRIS' && typeof global.UI.openQrisModal === 'function') {
          global.UI.closeModal();
          global.UI.openQrisModal({
            tenant,
            amount: grandTotal,
            title: `Bayar Angsuran ${inst.loan_no} Ke-${inst.period_no}`,
            subtitle: `${inst.member_name} · QRIS Dinamis 0%`,
            confirmLabel: 'Konfirmasi Lunas',
            onConfirm: commitPay,
          });
        } else {
          commitPay();
        }
      });
    }
  }

  function openNewMemberModal(tenant, rerender) {
    const d = ensureData(tenant);
    const defaultPokok = safeNum(d.ksp_config.simpanan_pokok, 100000);
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Daftar Anggota Koperasi Baru</h3>
            <p class="text-xs text-slate-500 mt-0.5">Nomor anggota otomatis dibuat + opsi setor Simpanan Pokok awal.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="ksp-member-form" class="p-5 space-y-3">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap Anggota</label>
            <input type="text" name="name" required placeholder="Contoh: Hendra Kusuma" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">NIK (16 Digit)</label>
              <input type="text" name="nik" required placeholder="350601..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp</label>
              <input type="tel" name="phone" required placeholder="62812..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Pekerjaan / Unit Usaha</label>
              <input type="text" name="occupation" placeholder="Pedagang / Karyawan" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Setor Simpanan Pokok (Rp)</label>
              <input type="number" name="initial_pokok" min="0" step="10000" value="${defaultPokok}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Alamat Domisili</label>
            <input type="text" name="address" placeholder="Jl. Merdeka No. 12..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Daftarkan Anggota</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('ksp-member-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        const initPokok = Math.max(0, safeNum(fd.get('initial_pokok'), 0));
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const code = `KSP-${String(td.ksp_members.length + 1).padStart(3, '0')}`;
          const newId = makeId('km');
          td.ksp_members.unshift({
            id: newId,
            member_no: code,
            name,
            nik: String(fd.get('nik') || '').trim(),
            phone: String(fd.get('phone') || '').trim(),
            address: String(fd.get('address') || '').trim(),
            occupation: String(fd.get('occupation') || 'Wiraswasta').trim(),
            join_date: today(),
            simpanan_pokok: initPokok,
            simpanan_wajib: 0,
            simpanan_sukarela: 0,
            status: 'Aktif',
          });
          if (initPokok > 0) {
            const txNo = `SMP-${String(td.ksp_savings_tx.length + 101).slice(-3)}`;
            td.ksp_savings_tx.unshift({
              id: makeId('smp'),
              tx_no: txNo,
              tx_date: today(),
              member_id: newId,
              member_no: code,
              member_name: name,
              saving_type: 'Pokok',
              direction: 'Setor',
              amount: initPokok,
              payment_method: 'Tunai',
              notes: 'Simpanan Pokok Pendaftaran Anggota Baru',
            });
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-ksp'),
              date: today(),
              type: 'in',
              category: 'Simpanan Pokok',
              desc: `${txNo} · Pendaftaran Anggota ${code} ${name}`,
              amount: initPokok,
              ref: txNo,
            });
          }
        });
        global.UI.closeModal();
        global.UI.toast(`Anggota ${name} berhasil didaftarkan.`, 'success');
        rerender();
      });
    }
  }

  function approveAndDisburseLoan(tenant, loanId, rerender) {
    global.API.updateTenant(tenant.id, (t) => {
      const td = ensureData(t);
      const loan = td.ksp_loans.find((l) => l.id === loanId);
      if (!loan || loan.status !== 'Menunggu') return;
      const disbDate = today();
      const plan = calcLoanPlan(loan.principal, loan.interest_rate_pct, loan.tenor_months, loan.interest_type, 0, disbDate);
      loan.status = 'Berjalan';
      loan.disburse_date = disbDate;
      loan.remaining_principal = loan.principal;
      plan.schedule.forEach((sc) => {
        td.ksp_installments.push({
          id: makeId('ang'),
          installment_no: `ANG-${loan.loan_no.replace('PJM-', '')}-${String(sc.period_no).padStart(2, '0')}`,
          loan_id: loan.id,
          loan_no: loan.loan_no,
          member_id: loan.member_id,
          member_no: loan.member_no,
          member_name: loan.member_name,
          member_wa: loan.member_wa || '',
          period_no: sc.period_no,
          due_date: sc.due_date,
          principal_part: sc.principal_part,
          interest_part: sc.interest_part,
          late_fee: 0,
          total_due: sc.total_due,
          status: 'Belum Bayar',
          paid_date: '',
          payment_method: '',
        });
      });
      t.cashflow = t.cashflow || [];
      t.cashflow.unshift({
        id: makeId('cf-cair'),
        date: disbDate,
        type: 'out',
        category: 'Pencairan Pinjaman Anggota',
        desc: `Pencairan ${loan.loan_no} — ${loan.member_name} (${loan.tenor_months} bln)`,
        amount: loan.principal,
        ref: loan.loan_no,
      });
      if (safeNum(loan.admin_fee) > 0) {
        t.cashflow.unshift({
          id: makeId('cf-prov'),
          date: disbDate,
          type: 'in',
          category: 'Pendapatan Provisi & Admin KSP',
          desc: `Provisi Pinjaman ${loan.loan_no} — ${loan.member_name}`,
          amount: loan.admin_fee,
          ref: loan.loan_no,
        });
      }
    });
    global.UI.toast('Pinjaman disetujui, dicairkan ke BKU & jadwal angsuran otomatis terbentuk.', 'success');
    rerender();
  }

  function runBatchSimpananWajib(tenant, rerender) {
    const d = ensureData(tenant);
    const wajibAmt = safeNum(d.ksp_config.simpanan_wajib, 50000);
    const curMonth = today().slice(0, 7);
    let count = 0;

    global.API.updateTenant(tenant.id, (t) => {
      const td = ensureData(t);
      const activeMembers = td.ksp_members.filter((m) => m.status === 'Aktif');
      activeMembers.forEach((m) => {
        const alreadyPaid = td.ksp_savings_tx.some(
          (tx) => tx.member_id === m.id && tx.saving_type === 'Wajib' && tx.direction === 'Setor' && String(tx.tx_date || '').startsWith(curMonth)
        );
        if (!alreadyPaid) {
          count++;
          m.simpanan_wajib = safeNum(m.simpanan_wajib) + wajibAmt;
          const txNo = `SMP-${String(td.ksp_savings_tx.length + 101).slice(-3)}`;
          td.ksp_savings_tx.unshift({
            id: makeId('smp'),
            tx_no: txNo,
            tx_date: today(),
            member_id: m.id,
            member_no: m.member_no,
            member_name: m.name,
            saving_type: 'Wajib',
            direction: 'Setor',
            amount: wajibAmt,
            payment_method: 'Tunai',
            notes: `Setor Massal Simpanan Wajib Periode ${curMonth}`,
          });
          t.cashflow = t.cashflow || [];
          t.cashflow.unshift({
            id: makeId('cf-wjb'),
            date: today(),
            type: 'in',
            category: 'Simpanan Wajib',
            desc: `${txNo} · Wajib ${curMonth} ${m.member_no} ${m.name}`,
            amount: wajibAmt,
            ref: txNo,
          });
        }
      });
    });

    if (count === 0) {
      global.UI.toast(`Semua anggota aktif sudah melunasi Simpanan Wajib periode ${curMonth}.`, 'info');
    } else {
      global.UI.toast(`Berhasil mencatat Simpanan Wajib periode ${curMonth} untuk ${count} anggota (${rp(count * wajibAmt)}).`, 'success');
      rerender();
    }
  }

  const AppKoperasi = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Ringkasan KSP', icon: 'layout-dashboard' },
        { id: 'simpanan', label: 'Simpanan', icon: 'piggy-bank' },
        { id: 'pinjaman', label: 'Pinjaman', icon: 'banknote' },
        { id: 'angsuran', label: 'Angsuran', icon: 'calendar-check-2' },
        { id: 'anggota', label: 'Anggota & SHU', icon: 'users' },
        { id: 'portal', label: 'Portal Anggota', icon: 'id-card' },
        { id: 'aruskas', label: 'Buku Kas (BKU)', icon: 'wallet' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      return all.filter((item) => global.API.hasPermission('koperasi', role, item.id, tenant));
    },

    getDefaultTab(role, tenant) {
      if (role === 'anggota') return 'portal';
      const items = this.getNavItems(role, tenant);
      return items.length > 0 ? items[0].id : 'dashboard';
    },

    ensureData,

    render(container, tenant, opts) {
      const options = opts || {};
      const role = options.role || 'pengurus';
      const activeTab = options.activeTab || this.getDefaultTab(role, tenant);
      const canEdit = global.API.hasPermission('koperasi', role, 'can_edit', tenant);
      const rerender = () => {
        if (typeof options.onMutate === 'function') options.onMutate();
        else this.render(container, global.API.getTenant(tenant.id) || tenant, options);
      };
      const navigateTo = (tabId) => {
        if (typeof options.onNavigate === 'function') options.onNavigate(tabId);
        else this.render(container, global.API.getTenant(tenant.id) || tenant, Object.assign({}, options, { activeTab: tabId }));
      };

      const freshTenant = global.API.getTenant(tenant.id) || tenant;
      const d = ensureData(freshTenant);
      const cfg = d.ksp_config;

      if (activeTab === 'aruskas') {
        global.UI.renderCashflowView(container, freshTenant, {
          readOnly: !canEdit,
          onMutate: rerender,
        });
        refreshIconsSafe();
        return;
      }

      if (activeTab === 'pengaturan') {
        container.innerHTML = `
          <div class="space-y-6">
            <form id="ksp-cfg-form" class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div class="border-b border-slate-100 pb-3">
                <h2 class="font-display font-bold text-base text-slate-900">Kebijakan Simpan Pinjam &amp; Alokasi SHU</h2>
                <p class="text-xs text-slate-500 mt-0.5">Nilai default ini otomatis digunakan pada formulir anggota baru, simulasi pinjaman, denda angsuran, dan perhitungan SHU RAT.</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Simpanan Pokok (Rp)</label>
                  <input type="number" name="simpanan_pokok" min="0" step="10000" value="${safeNum(cfg.simpanan_pokok, 100000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Simpanan Wajib / Bln (Rp)</label>
                  <input type="number" name="simpanan_wajib" min="0" step="5000" value="${safeNum(cfg.simpanan_wajib, 50000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jasa Pinjaman Default (%/bln)</label>
                  <input type="number" name="interest_rate_pct" min="0" max="10" step="0.1" value="${safeNum(cfg.interest_rate_pct, 1.5)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Bunga Default</label>
                  <select name="interest_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white" ${!canEdit ? 'disabled' : ''}>
                    <option value="Flat" ${cfg.interest_type !== 'Menurun' ? 'selected' : ''}>Flat</option>
                    <option value="Menurun" ${cfg.interest_type === 'Menurun' ? 'selected' : ''}>Menurun / Anuitas</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya Provisi / Admin (%)</label>
                  <input type="number" name="admin_fee_pct" min="0" max="10" step="0.1" value="${safeNum(cfg.admin_fee_pct, 1)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Denda Telat (%/hari)</label>
                  <input type="number" name="late_fee_pct_day" min="0" max="5" step="0.05" value="${safeNum(cfg.late_fee_pct_day, 0.2)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Porsi SHU Jasa Modal (%)</label>
                  <input type="number" name="shu_modal_pct" min="0" max="100" value="${safeNum(cfg.shu_modal_pct, 40)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Porsi SHU Jasa Usaha (%)</label>
                  <input type="number" name="shu_usaha_pct" min="0" max="100" value="${safeNum(cfg.shu_usaha_pct, 40)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" ${!canEdit ? 'disabled' : ''} />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Footer WhatsApp Pengingat</label>
                <input type="text" name="wa_footer" value="${esc(cfg.wa_footer || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" ${!canEdit ? 'disabled' : ''} />
              </div>
              ${canEdit ? `<div class="flex justify-end pt-2 border-t border-slate-100"><button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Kebijakan Koperasi</button></div>` : ''}
            </form>
            <div id="ksp-shared-settings"></div>
          </div>
        `;
        const sharedBox = document.getElementById('ksp-shared-settings');
        if (sharedBox) {
          global.UI.renderSettingsView(sharedBox, freshTenant, { readOnly: !canEdit, onMutate: rerender });
        }
        const cfgForm = document.getElementById('ksp-cfg-form');
        if (cfgForm && canEdit) {
          cfgForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(cfgForm);
            global.API.updateTenant(freshTenant.id, (t) => {
              const td = ensureData(t);
              td.ksp_config = {
                simpanan_pokok: Math.max(0, safeNum(fd.get('simpanan_pokok'), 100000)),
                simpanan_wajib: Math.max(0, safeNum(fd.get('simpanan_wajib'), 50000)),
                interest_rate_pct: Math.max(0, safeNum(fd.get('interest_rate_pct'), 1.5)),
                interest_type: String(fd.get('interest_type') || 'Flat'),
                admin_fee_pct: Math.max(0, safeNum(fd.get('admin_fee_pct'), 1)),
                late_fee_pct_day: Math.max(0, safeNum(fd.get('late_fee_pct_day'), 0.2)),
                shu_modal_pct: Math.max(0, safeNum(fd.get('shu_modal_pct'), 40)),
                shu_usaha_pct: Math.max(0, safeNum(fd.get('shu_usaha_pct'), 40)),
                wa_footer: String(fd.get('wa_footer') || '').trim(),
              };
            });
            global.UI.toast('Kebijakan Koperasi berhasil disimpan.', 'success');
            rerender();
          });
        }
        refreshIconsSafe();
        return;
      }

      // Compute shared KPIs
      const activeMembers = d.ksp_members.filter((m) => m.status === 'Aktif');
      const totalPokok = activeMembers.reduce((s, m) => s + safeNum(m.simpanan_pokok), 0);
      const totalWajib = activeMembers.reduce((s, m) => s + safeNum(m.simpanan_wajib), 0);
      const totalSukarela = activeMembers.reduce((s, m) => s + safeNum(m.simpanan_sukarela), 0);
      const totalSimpanan = totalPokok + totalWajib + totalSukarela;
      const activeLoans = d.ksp_loans.filter((l) => l.status === 'Berjalan');
      const pendingLoans = d.ksp_loans.filter((l) => l.status === 'Menunggu');
      const totalOutstanding = activeLoans.reduce((s, l) => s + safeNum(l.remaining_principal), 0);
      const openInstallments = d.ksp_installments.filter((i) => i.status !== 'Lunas');
      const overdueInstallments = openInstallments.filter((i) => daysLate(i.due_date) > 0);
      const totalInterestEarned = d.ksp_installments
        .filter((i) => i.status === 'Lunas')
        .reduce((s, i) => s + safeNum(i.interest_part) + safeNum(i.late_fee), 0);
      const totalProvisi = d.ksp_loans
        .filter((l) => l.status === 'Berjalan' || l.status === 'Lunas')
        .reduce((s, l) => s + safeNum(l.admin_fee), 0);

      // 1. DASHBOARD
      if (activeTab === 'dashboard') {
        const upcoming = openInstallments
          .slice()
          .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
          .slice(0, 6);

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Ringkasan Koperasi Simpan Pinjam</h1>
                <p class="text-xs text-slate-500 mt-0.5">${activeMembers.length} anggota aktif · ${activeLoans.length} pinjaman berjalan · ${pendingLoans.length} menunggu persetujuan</p>
              </div>
              ${canEdit ? `
                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" id="ksp-dash-setor" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="piggy-bank" class="w-4 h-4"></i> Setor Simpanan</button>
                  <button type="button" id="ksp-dash-loan" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"><i data-lucide="banknote" class="w-4 h-4"></i> Ajukan Pinjaman</button>
                </div>` : ''}
            </div>

            <div class="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Total Dana Simpanan</div>
                <div class="font-mono text-xl font-extrabold text-emerald-700 tabular-nums mt-1">${rp(totalSimpanan)}</div>
                <div class="text-[11px] text-slate-500 mt-1">Pokok ${rp(totalPokok)} · Wajib ${rp(totalWajib)}</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Pinjaman Beredar (Outstanding)</div>
                <div class="font-mono text-xl font-extrabold text-slate-900 tabular-nums mt-1">${rp(totalOutstanding)}</div>
                <div class="text-[11px] text-slate-500 mt-1">${activeLoans.length} akad berjalan · ${pendingLoans.length} pending</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Angsuran Menunggak</div>
                <div class="font-mono text-xl font-extrabold ${overdueInstallments.length > 0 ? 'text-rose-600' : 'text-emerald-700'} tabular-nums mt-1">${overdueInstallments.length} <span class="text-xs font-sans font-medium text-slate-500">tagihan</span></div>
                <div class="text-[11px] text-slate-500 mt-1">Total ${rp(overdueInstallments.reduce((s, x) => s + safeNum(x.total_due), 0))}</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Pendapatan Jasa &amp; Provisi</div>
                <div class="font-mono text-xl font-extrabold text-cyan-700 tabular-nums mt-1">${rp(totalInterestEarned + totalProvisi)}</div>
                <div class="text-[11px] text-slate-500 mt-1">Basis perhitungan SHU tahun berjalan</div>
              </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                  <h2 class="font-display font-bold text-sm text-slate-900">Jadwal Penagihan Angsuran Terdekat</h2>
                  <button type="button" id="ksp-go-angsuran" class="text-xs font-semibold text-emerald-700 hover:text-emerald-800">Lihat Semua →</button>
                </div>
                <div class="divide-y divide-slate-100">
                  ${upcoming.length === 0 ? `<div class="p-6 text-center text-xs text-slate-500">Semua angsuran sudah lunas.</div>` : upcoming.map((it) => {
                    const late = daysLate(it.due_date);
                    return `
                      <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70">
                        <div>
                          <div class="text-sm font-semibold text-slate-900">${esc(it.member_name)} <span class="font-mono text-xs text-slate-500">(${esc(it.loan_no)} · Ke-${it.period_no})</span></div>
                          <div class="text-xs mt-0.5 ${late > 0 ? 'text-rose-600 font-semibold' : 'text-slate-500'}">Jatuh tempo ${esc(it.due_date)}${late > 0 ? ` · Telat ${late} hari` : ''}</div>
                        </div>
                        <div class="flex items-center gap-2">
                          <span class="font-mono text-xs font-bold text-slate-900">${rp(it.total_due)}</span>
                          ${canEdit ? `<button type="button" data-pay-inst="${esc(it.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Bayar</button>` : ''}
                        </div>
                      </div>`;
                  }).join('')}
                </div>
              </div>

              <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                  <h2 class="font-display font-bold text-sm text-slate-900">Komposisi Dana &amp; Pengajuan Baru</h2>
                  <button type="button" id="ksp-go-pinjaman" class="text-xs font-semibold text-emerald-700 hover:text-emerald-800">Kelola →</button>
                </div>
                <div class="p-5 space-y-3 text-xs">
                  <div class="flex justify-between"><span class="text-slate-600">Simpanan Pokok</span><span class="font-mono font-bold text-slate-900">${rp(totalPokok)}</span></div>
                  <div class="flex justify-between"><span class="text-slate-600">Simpanan Wajib</span><span class="font-mono font-bold text-slate-900">${rp(totalWajib)}</span></div>
                  <div class="flex justify-between"><span class="text-slate-600">Simpanan Sukarela</span><span class="font-mono font-bold text-emerald-700">${rp(totalSukarela)}</span></div>
                  <div class="pt-3 border-t border-slate-100">
                    <div class="font-semibold text-slate-800 mb-2">Menunggu Persetujuan Pengurus (${pendingLoans.length})</div>
                    ${pendingLoans.length === 0 ? `<div class="text-slate-400">Tidak ada pengajuan pinjaman tertunda.</div>` : pendingLoans.map((ln) => `
                      <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200 mb-2 flex items-center justify-between gap-2">
                        <div>
                          <div class="font-semibold text-slate-900">${esc(ln.member_name)} · ${rp(ln.principal)}</div>
                          <div class="text-[11px] text-slate-600">${ln.tenor_months} bln · ${esc(ln.purpose)}</div>
                        </div>
                        ${canEdit ? `<button type="button" data-approve-loan="${esc(ln.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 shrink-0">Cairkan</button>` : ''}
                      </div>`).join('')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
        const bSetor = document.getElementById('ksp-dash-setor');
        if (bSetor) bSetor.addEventListener('click', () => openSavingTxModal(freshTenant, '', 'Setor', rerender));
        const bLoan = document.getElementById('ksp-dash-loan');
        if (bLoan) bLoan.addEventListener('click', () => openNewLoanModal(freshTenant, rerender));
        const gAng = document.getElementById('ksp-go-angsuran');
        if (gAng) gAng.addEventListener('click', () => navigateTo('angsuran'));
        const gPin = document.getElementById('ksp-go-pinjaman');
        if (gPin) gPin.addEventListener('click', () => navigateTo('pinjaman'));
        container.querySelectorAll('[data-pay-inst]').forEach((btn) => {
          btn.addEventListener('click', () => openPayInstallmentModal(freshTenant, btn.getAttribute('data-pay-inst'), rerender));
        });
        container.querySelectorAll('[data-approve-loan]').forEach((btn) => {
          btn.addEventListener('click', () => approveAndDisburseLoan(freshTenant, btn.getAttribute('data-approve-loan'), rerender));
        });
        refreshIconsSafe();
        return;
      }

      // 2. SIMPANAN
      if (activeTab === 'simpanan') {
        const filteredTx = d.ksp_savings_tx.filter((tx) => {
          if (VIEW_STATE.savingFilter !== 'Semua' && tx.saving_type !== VIEW_STATE.savingFilter) return false;
          if (VIEW_STATE.savingSearch) {
            const q = VIEW_STATE.savingSearch.toLowerCase();
            return String(tx.member_name || '').toLowerCase().includes(q) || String(tx.member_no || '').toLowerCase().includes(q) || String(tx.tx_no || '').toLowerCase().includes(q);
          }
          return true;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Buku Simpanan Anggota</h1>
                <p class="text-xs text-slate-500 mt-0.5">Kelola Simpanan Pokok, Simpanan Wajib bulanan massal &amp; Simpanan Sukarela (setor/tarik).</p>
              </div>
              ${canEdit ? `
                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" id="ksp-batch-wajib" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100"><i data-lucide="layers" class="w-4 h-4"></i> Setor Wajib Massal</button>
                  <button type="button" id="ksp-btn-tarik" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"><i data-lucide="arrow-up-right" class="w-4 h-4"></i> Tarik Sukarela</button>
                  <button type="button" id="ksp-btn-setor" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="plus" class="w-4 h-4"></i> Setor Simpanan</button>
                </div>` : ''}
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Total Simpanan Pokok</div>
                <div class="font-mono text-lg font-extrabold text-slate-900 mt-1">${rp(totalPokok)}</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Total Simpanan Wajib</div>
                <div class="font-mono text-lg font-extrabold text-cyan-700 mt-1">${rp(totalWajib)}</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500">Total Simpanan Sukarela</div>
                <div class="font-mono text-lg font-extrabold text-emerald-700 mt-1">${rp(totalSukarela)}</div>
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-1.5">
                  ${['Semua', 'Pokok', 'Wajib', 'Sukarela'].map((cat) => `<button type="button" data-sav-filter="${cat}" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${VIEW_STATE.savingFilter === cat ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'}">${cat}</button>`).join('')}
                </div>
                <input type="text" id="ksp-sav-search" value="${esc(VIEW_STATE.savingSearch)}" placeholder="Cari anggota / no. trx..." class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs w-48" />
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-2.5 text-left">No. Trx &amp; Tanggal</th>
                      <th class="px-4 py-2.5 text-left">Anggota</th>
                      <th class="px-4 py-2.5 text-left">Jenis</th>
                      <th class="px-4 py-2.5 text-right">Nominal</th>
                      <th class="px-4 py-2.5 text-left">Metode</th>
                      <th class="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${filteredTx.length === 0 ? `<tr><td colspan="6" class="p-6 text-center text-slate-500">Belum ada mutasi simpanan.</td></tr>` : filteredTx.map((tx) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="px-4 py-3"><div class="font-mono font-bold text-slate-900">${esc(tx.tx_no)}</div><div class="text-[11px] text-slate-500">${esc(tx.tx_date)}</div></td>
                        <td class="px-4 py-3"><div class="font-semibold text-slate-900">${esc(tx.member_name)}</div><div class="font-mono text-[11px] text-slate-500">${esc(tx.member_no)}</div></td>
                        <td class="px-4 py-3"><span class="font-semibold ${tx.direction === 'Setor' ? 'text-emerald-700' : 'text-rose-600'}">${esc(tx.direction)}</span> · ${esc(tx.saving_type)}</td>
                        <td class="px-4 py-3 text-right font-mono font-bold ${tx.direction === 'Setor' ? 'text-emerald-700' : 'text-rose-600'}">${tx.direction === 'Setor' ? '+' : '-'}${rp(tx.amount)}</td>
                        <td class="px-4 py-3 text-slate-600">${esc(tx.payment_method || 'Tunai')}</td>
                        <td class="px-4 py-3 text-right">
                          <button type="button" data-print-sav="${esc(tx.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">Struk</button>
                        </td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
        const bSetor = document.getElementById('ksp-btn-setor');
        if (bSetor) bSetor.addEventListener('click', () => openSavingTxModal(freshTenant, '', 'Setor', rerender));
        const bTarik = document.getElementById('ksp-btn-tarik');
        if (bTarik) bTarik.addEventListener('click', () => openSavingTxModal(freshTenant, '', 'Tarik', rerender));
        const bBatch = document.getElementById('ksp-batch-wajib');
        if (bBatch) bBatch.addEventListener('click', () => runBatchSimpananWajib(freshTenant, rerender));
        container.querySelectorAll('[data-sav-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            VIEW_STATE.savingFilter = btn.getAttribute('data-sav-filter');
            this.render(container, freshTenant, options);
          });
        });
        const sIn = document.getElementById('ksp-sav-search');
        if (sIn) {
          sIn.addEventListener('input', () => {
            VIEW_STATE.savingSearch = sIn.value;
            this.render(container, freshTenant, options);
          });
        }
        container.querySelectorAll('[data-print-sav]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tx = d.ksp_savings_tx.find((x) => x.id === btn.getAttribute('data-print-sav'));
            if (tx) openSavingReceipt(freshTenant, tx);
          });
        });
        refreshIconsSafe();
        return;
      }

      // 3. PINJAMAN
      if (activeTab === 'pinjaman') {
        const filteredLoans = d.ksp_loans.filter((l) => VIEW_STATE.loanFilter === 'Semua' || l.status === VIEW_STATE.loanFilter);
        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Manajemen Pinjaman &amp; Akad Kredit</h1>
                <p class="text-xs text-slate-500 mt-0.5">Simulasi bunga Flat/Menurun, approval pencairan pengurus &amp; cetak Surat Akad A4.</p>
              </div>
              ${canEdit ? `<button type="button" id="ksp-new-loan-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="plus" class="w-4 h-4"></i> Ajukan Pinjaman</button>` : ''}
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${['Semua', 'Menunggu', 'Berjalan', 'Lunas', 'Ditolak'].map((st) => `<button type="button" data-loan-filter="${st}" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${VIEW_STATE.loanFilter === st ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}">${st}</button>`).join('')}
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
              ${filteredLoans.length === 0 ? `<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Belum ada data pinjaman pada filter ini.</div>` : filteredLoans.map((ln) => {
                const stColor = ln.status === 'Lunas' ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : ln.status === 'Menunggu' ? 'text-amber-700 bg-amber-50 border-amber-200' : ln.status === 'Ditolak' ? 'text-rose-700 bg-rose-50 border-rose-200' : 'text-cyan-700 bg-cyan-50 border-cyan-200';
                const pct = ln.tenor_months > 0 ? Math.min(100, Math.round((safeNum(ln.paid_installments) / ln.tenor_months) * 100)) : 0;
                return `
                  <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <div class="font-mono text-xs font-bold text-slate-500">${esc(ln.loan_no)} · ${esc(ln.apply_date)}</div>
                        <div class="font-display font-bold text-base text-slate-900">${esc(ln.member_name)} <span class="text-xs font-mono font-normal text-slate-500">(${esc(ln.member_no)})</span></div>
                      </div>
                      <span class="px-2.5 py-1 rounded-lg border text-[11px] font-bold ${stColor}">${esc(ln.status)}</span>
                    </div>
                    <div class="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                      <div><div class="text-[11px] text-slate-500">Plafon</div><div class="font-mono font-bold text-slate-900">${rp(ln.principal)}</div></div>
                      <div><div class="text-[11px] text-slate-500">Angsuran/Bln</div><div class="font-mono font-bold text-emerald-700">${rp(ln.monthly_installment)}</div></div>
                      <div><div class="text-[11px] text-slate-500">Sisa Pokok</div><div class="font-mono font-bold text-slate-900">${rp(ln.remaining_principal)}</div></div>
                    </div>
                    <div class="text-xs text-slate-600 flex flex-wrap justify-between gap-2">
                      <span>Tenor ${ln.tenor_months} bln · ${ln.interest_rate_pct}%/bln (${esc(ln.interest_type)})</span>
                      <span>Agunan: <strong>${esc(ln.collateral || '-')}</strong></span>
                    </div>
                    ${ln.status === 'Berjalan' || ln.status === 'Lunas' ? `
                      <div>
                        <div class="flex justify-between text-[11px] text-slate-500 mb-1"><span>Progres Angsuran</span><span class="font-mono font-bold">${ln.paid_installments}/${ln.tenor_months} bln (${pct}%)</span></div>
                        <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-emerald-500" style="width:${pct}%"></div></div>
                      </div>` : ''}
                    <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      ${ln.status === 'Menunggu' && canEdit ? `
                        <button type="button" data-reject-loan="${esc(ln.id)}" class="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50">Tolak</button>
                        <button type="button" data-approve-loan="${esc(ln.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Setujui &amp; Cairkan</button>
                      ` : ''}
                      ${ln.status !== 'Ditolak' ? `<button type="button" data-print-akad="${esc(ln.id)}" class="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">Cetak Akad A4</button>` : ''}
                    </div>
                  </div>`;
              }).join('')}
            </div>
          </div>
        `;
        const btnNew = document.getElementById('ksp-new-loan-btn');
        if (btnNew) btnNew.addEventListener('click', () => openNewLoanModal(freshTenant, rerender));
        container.querySelectorAll('[data-loan-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            VIEW_STATE.loanFilter = btn.getAttribute('data-loan-filter');
            this.render(container, freshTenant, options);
          });
        });
        container.querySelectorAll('[data-approve-loan]').forEach((btn) => {
          btn.addEventListener('click', () => approveAndDisburseLoan(freshTenant, btn.getAttribute('data-approve-loan'), rerender));
        });
        container.querySelectorAll('[data-reject-loan]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const lid = btn.getAttribute('data-reject-loan');
            global.API.updateTenant(freshTenant.id, (t) => {
              const target = ensureData(t).ksp_loans.find((x) => x.id === lid);
              if (target && target.status === 'Menunggu') target.status = 'Ditolak';
            });
            global.UI.toast('Pengajuan pinjaman ditolak.', 'info');
            rerender();
          });
        });
        container.querySelectorAll('[data-print-akad]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const ln = d.ksp_loans.find((x) => x.id === btn.getAttribute('data-print-akad'));
            if (!ln) return;
            const insts = d.ksp_installments.filter((i) => i.loan_id === ln.id).sort((a, b) => a.period_no - b.period_no);
            openLoanContractPrint(freshTenant, ln, insts);
          });
        });
        refreshIconsSafe();
        return;
      }

      // 4. ANGSURAN
      if (activeTab === 'angsuran') {
        const list = d.ksp_installments.filter((it) => {
          if (VIEW_STATE.instFilter === 'Belum Bayar') return it.status !== 'Lunas';
          if (VIEW_STATE.instFilter === 'Telat') return it.status !== 'Lunas' && daysLate(it.due_date) > 0;
          if (VIEW_STATE.instFilter === 'Lunas') return it.status === 'Lunas';
          return true;
        }).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Tagihan &amp; Pembayaran Angsuran</h1>
                <p class="text-xs text-slate-500 mt-0.5">Terima cicilan pokok &amp; jasa via Tunai/Transfer/QRIS 0%, hitung denda otomatis &amp; kirim pengingat WA.</p>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                ${['Belum Bayar', 'Telat', 'Lunas', 'Semua'].map((f) => `<button type="button" data-inst-filter="${f}" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${VIEW_STATE.instFilter === f ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}">${f}</button>`).join('')}
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-2.5 text-left">Tagihan &amp; Jatuh Tempo</th>
                      <th class="px-4 py-2.5 text-left">Anggota</th>
                      <th class="px-4 py-2.5 text-right">Pokok + Jasa</th>
                      <th class="px-4 py-2.5 text-center">Status</th>
                      <th class="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${list.length === 0 ? `<tr><td colspan="5" class="p-6 text-center text-slate-500">Tidak ada angsuran pada filter ini.</td></tr>` : list.map((it) => {
                      const late = it.status !== 'Lunas' ? daysLate(it.due_date) : 0;
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-4 py-3">
                            <div class="font-mono font-bold text-slate-900">${esc(it.loan_no)} · Ke-${it.period_no}</div>
                            <div class="text-[11px] ${late > 0 ? 'text-rose-600 font-semibold' : 'text-slate-500'}">Tempo ${esc(it.due_date)}${late > 0 ? ` · Telat ${late} hr` : ''}</div>
                          </td>
                          <td class="px-4 py-3"><div class="font-semibold text-slate-900">${esc(it.member_name)}</div><div class="font-mono text-[11px] text-slate-500">${esc(it.member_no)}</div></td>
                          <td class="px-4 py-3 text-right">
                            <div class="font-mono font-bold text-slate-900">${rp(safeNum(it.total_due) + safeNum(it.late_fee))}</div>
                            <div class="text-[10px] text-slate-500">Pokok ${rp(it.principal_part)} + Jasa ${rp(it.interest_part)}</div>
                          </td>
                          <td class="px-4 py-3 text-center">
                            <span class="font-semibold ${it.status === 'Lunas' ? 'text-emerald-700' : late > 0 ? 'text-rose-600' : 'text-amber-700'}">${it.status === 'Lunas' ? `Lunas (${esc(it.payment_method || '-')})` : late > 0 ? 'Menunggak' : 'Belum Bayar'}</span>
                          </td>
                          <td class="px-4 py-3 text-right">
                            <div class="inline-flex items-center gap-1.5">
                              ${it.status !== 'Lunas' ? `
                                <button type="button" data-wa-inst="${esc(it.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">WA</button>
                                ${canEdit ? `<button type="button" data-pay-inst="${esc(it.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Bayar</button>` : ''}
                              ` : `<button type="button" data-print-inst="${esc(it.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">Kwitansi</button>`}
                            </div>
                          </td>
                        </tr>`;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
        container.querySelectorAll('[data-inst-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            VIEW_STATE.instFilter = btn.getAttribute('data-inst-filter');
            this.render(container, freshTenant, options);
          });
        });
        container.querySelectorAll('[data-pay-inst]').forEach((btn) => {
          btn.addEventListener('click', () => openPayInstallmentModal(freshTenant, btn.getAttribute('data-pay-inst'), rerender));
        });
        container.querySelectorAll('[data-print-inst]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const it = d.ksp_installments.find((x) => x.id === btn.getAttribute('data-print-inst'));
            if (it) openInstallmentReceipt(freshTenant, it);
          });
        });
        container.querySelectorAll('[data-wa-inst]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const it = d.ksp_installments.find((x) => x.id === btn.getAttribute('data-wa-inst'));
            if (!it) return;
            global.UI.openWaModal({
              phone: it.member_wa || '',
              recipientName: `${it.member_name} (${it.member_no})`,
              title: `Pengingat Angsuran ${it.loan_no} Ke-${it.period_no}`,
              message: `Halo *${it.member_name}*, pengingat angsuran ke-${it.period_no} pinjaman *${it.loan_no}* di *${freshTenant.name}* sebesar *${rp(it.total_due)}* (jatuh tempo ${it.due_date}). ${cfg.wa_footer || ''}`,
            });
          });
        });
        refreshIconsSafe();
        return;
      }

      // 5. ANGGOTA & SHU
      if (activeTab === 'anggota') {
        const shuCalc = computeShuDistribution(d, VIEW_STATE.shuTotalInput, cfg.shu_modal_pct, cfg.shu_usaha_pct);
        const membersFiltered = d.ksp_members.filter((m) => {
          if (!VIEW_STATE.memberSearch) return true;
          const q = VIEW_STATE.memberSearch.toLowerCase();
          return String(m.name || '').toLowerCase().includes(q) || String(m.member_no || '').toLowerCase().includes(q) || String(m.nik || '').includes(q);
        });

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Data Anggota &amp; Kalkulator SHU RAT</h1>
                <p class="text-xs text-slate-500 mt-0.5">Kelola buku induk anggota &amp; hitung pembagian Sisa Hasil Usaha (Jasa Modal + Jasa Usaha) secara transparan.</p>
              </div>
              <div class="flex items-center gap-2">
                <input type="text" id="ksp-mbr-search" value="${esc(VIEW_STATE.memberSearch)}" placeholder="Cari nama / No. Anggota..." class="px-3 py-2 rounded-xl border border-slate-200 text-xs w-48" />
                ${canEdit ? `<button type="button" id="ksp-add-member" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="user-plus" class="w-4 h-4"></i> Anggota Baru</button>` : ''}
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-2.5 text-left">Anggota</th>
                      <th class="px-4 py-2.5 text-left">Pekerjaan / WA</th>
                      <th class="px-4 py-2.5 text-right">Pokok</th>
                      <th class="px-4 py-2.5 text-right">Wajib</th>
                      <th class="px-4 py-2.5 text-right">Sukarela</th>
                      <th class="px-4 py-2.5 text-right">Total Simpanan</th>
                      <th class="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${membersFiltered.map((m) => {
                      const tot = safeNum(m.simpanan_pokok) + safeNum(m.simpanan_wajib) + safeNum(m.simpanan_sukarela);
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-4 py-3"><div class="font-semibold text-slate-900">${esc(m.name)}</div><div class="font-mono text-[11px] text-slate-500">${esc(m.member_no)} · NIK ${esc(m.nik || '-')}</div></td>
                          <td class="px-4 py-3"><div class="text-slate-700">${esc(m.occupation || '-')}</div><div class="font-mono text-[11px] text-slate-500">${esc(m.phone || '-')}</div></td>
                          <td class="px-4 py-3 text-right font-mono">${rp(m.simpanan_pokok)}</td>
                          <td class="px-4 py-3 text-right font-mono">${rp(m.simpanan_wajib)}</td>
                          <td class="px-4 py-3 text-right font-mono text-emerald-700">${rp(m.simpanan_sukarela)}</td>
                          <td class="px-4 py-3 text-right font-mono font-bold text-slate-900">${rp(tot)}</td>
                          <td class="px-4 py-3 text-right">
                            ${canEdit ? `<button type="button" data-quick-setor="${esc(m.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100">Setor</button>` : ''}
                          </td>
                        </tr>`;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 class="font-display font-bold text-base text-slate-900">Kalkulator Pembagian SHU Tahunan (RAT)</h2>
                  <p class="text-xs text-slate-500 mt-0.5">Alokasi: Jasa Modal Simpanan ${cfg.shu_modal_pct}% · Jasa Usaha Pinjaman ${cfg.shu_usaha_pct}% · Dana Cadangan ${Math.max(0, 100 - safeNum(cfg.shu_modal_pct) - safeNum(cfg.shu_usaha_pct))}%</p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <input type="number" id="ksp-shu-input" min="0" step="500000" value="${VIEW_STATE.shuTotalInput}" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono font-bold w-40" />
                  <button type="button" id="ksp-shu-print" class="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">Cetak Laporan SHU A4</button>
                </div>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th class="px-3 py-2 text-left">Anggota</th>
                      <th class="px-3 py-2 text-right">Total Simpanan</th>
                      <th class="px-3 py-2 text-right">Kontribusi Jasa</th>
                      <th class="px-3 py-2 text-right">SHU Modal (${cfg.shu_modal_pct}%)</th>
                      <th class="px-3 py-2 text-right">SHU Usaha (${cfg.shu_usaha_pct}%)</th>
                      <th class="px-3 py-2 text-right">Total Terima SHU</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${shuCalc.rows.map((r) => `
                      <tr>
                        <td class="px-3 py-2 font-semibold text-slate-900">${esc(r.member.member_no)} · ${esc(r.member.name)}</td>
                        <td class="px-3 py-2 text-right font-mono">${rp(r.savings)}</td>
                        <td class="px-3 py-2 text-right font-mono">${rp(r.paidInterest)}</td>
                        <td class="px-3 py-2 text-right font-mono">${rp(r.jasaModal)}</td>
                        <td class="px-3 py-2 text-right font-mono">${rp(r.jasaUsaha)}</td>
                        <td class="px-3 py-2 text-right font-mono font-bold text-emerald-700">${rp(r.totalShuMember)}</td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
        const bAdd = document.getElementById('ksp-add-member');
        if (bAdd) bAdd.addEventListener('click', () => openNewMemberModal(freshTenant, rerender));
        const mSearch = document.getElementById('ksp-mbr-search');
        if (mSearch) {
          mSearch.addEventListener('input', () => {
            VIEW_STATE.memberSearch = mSearch.value;
            this.render(container, freshTenant, options);
          });
        }
        container.querySelectorAll('[data-quick-setor]').forEach((btn) => {
          btn.addEventListener('click', () => openSavingTxModal(freshTenant, btn.getAttribute('data-quick-setor'), 'Setor', rerender));
        });
        const shuIn = document.getElementById('ksp-shu-input');
        if (shuIn) {
          shuIn.addEventListener('change', () => {
            VIEW_STATE.shuTotalInput = Math.max(0, safeNum(shuIn.value, 0));
            this.render(container, freshTenant, options);
          });
        }
        const shuPr = document.getElementById('ksp-shu-print');
        if (shuPr) {
          shuPr.addEventListener('click', () => {
            const htmlA5 = `
              <div class="border-b-2 border-slate-900 pb-3 mb-4 text-center">
                <h2 class="font-bold text-base uppercase">${esc(freshTenant.name)}</h2>
                <div class="text-xs font-bold mt-1">LAPORAN PEMBAGIAN SHU TAHUN BUKU ${VIEW_STATE.shuYearInput}</div>
                <div class="text-xs text-slate-600">Total SHU Dibagikan: <strong>${rp(shuCalc.shuPool)}</strong> (Modal ${cfg.shu_modal_pct}% · Usaha ${cfg.shu_usaha_pct}%)</div>
              </div>
              <table class="w-full text-xs border border-slate-200">
                <thead class="bg-slate-100">
                  <tr><th class="p-2 text-left">Anggota</th><th class="p-2 text-right">Simpanan</th><th class="p-2 text-right">SHU Modal</th><th class="p-2 text-right">SHU Usaha</th><th class="p-2 text-right">Total SHU</th></tr>
                </thead>
                <tbody>
                  ${shuCalc.rows.map((r) => `<tr class="border-t border-slate-200"><td class="p-2">${esc(r.member.member_no)} ${esc(r.member.name)}</td><td class="p-2 text-right font-mono">${rp(r.savings)}</td><td class="p-2 text-right font-mono">${rp(r.jasaModal)}</td><td class="p-2 text-right font-mono">${rp(r.jasaUsaha)}</td><td class="p-2 text-right font-mono font-bold">${rp(r.totalShuMember)}</td></tr>`).join('')}
                </tbody>
              </table>
            `;
            global.UI.openPrintModal({
              title: `Laporan SHU ${VIEW_STATE.shuYearInput}`,
              html58: `<div class="text-xs"><strong>SHU ${VIEW_STATE.shuYearInput}</strong><br/>Total: ${rp(shuCalc.shuPool)}<br/>Anggota: ${shuCalc.rows.length}</div>`,
              htmlA5,
            });
          });
        }
        refreshIconsSafe();
        return;
      }

      // 6. PORTAL ANGGOTA MANDIRI
      const qLower = String(VIEW_STATE.portalQuery || '').trim().toLowerCase();
      const foundMember = d.ksp_members.find(
        (m) =>
          String(m.member_no || '').toLowerCase() === qLower ||
          String(m.name || '').toLowerCase().includes(qLower) ||
          String(m.nik || '') === qLower
      ) || d.ksp_members[0];

      const memSavings = foundMember ? safeNum(foundMember.simpanan_pokok) + safeNum(foundMember.simpanan_wajib) + safeNum(foundMember.simpanan_sukarela) : 0;
      const memLoans = foundMember ? d.ksp_loans.filter((l) => l.member_id === foundMember.id && l.status === 'Berjalan') : [];
      const memNextInst = foundMember
        ? d.ksp_installments.filter((i) => i.member_id === foundMember.id && i.status !== 'Lunas').sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0]
        : null;
      const memRecentTx = foundMember ? d.ksp_savings_tx.filter((tx) => tx.member_id === foundMember.id).slice(0, 6) : [];
      const shuPreview = computeShuDistribution(d, VIEW_STATE.shuTotalInput, cfg.shu_modal_pct, cfg.shu_usaha_pct);
      const memShuRow = foundMember ? shuPreview.rows.find((r) => r.member.id === foundMember.id) : null;

      container.innerHTML = `
        <div class="space-y-5 max-w-4xl mx-auto">
          <div class="bg-white rounded-2xl border border-slate-200 p-5">
            <h1 class="font-display font-extrabold text-xl text-slate-900">Portal Anggota — ${esc(freshTenant.name)}</h1>
            <p class="text-xs text-slate-500 mt-0.5">Masukkan Nomor Anggota (mis. <strong>KSP-001</strong>) atau nama untuk mengecek saldo simpanan, status angsuran &amp; estimasi SHU.</p>
            <form id="ksp-portal-form" class="mt-3.5 flex gap-2">
              <input type="text" id="ksp-portal-input" value="${esc(VIEW_STATE.portalQuery)}" placeholder="Masukkan No. Anggota (contoh: KSP-001)" class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Cek Saldo</button>
            </form>
          </div>

          ${!foundMember ? `<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Data anggota tidak ditemukan.</div>` : `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div class="font-mono text-xs font-bold text-emerald-700">${esc(foundMember.member_no)} · Status ${esc(foundMember.status)}</div>
                  <div class="font-display font-bold text-lg text-slate-900">${esc(foundMember.name)}</div>
                </div>
                <div class="text-right">
                  <div class="text-[11px] text-slate-500">Estimasi SHU Tahun Ini</div>
                  <div class="font-mono font-bold text-base text-cyan-700">${rp(memShuRow ? memShuRow.totalShuMember : 0)}</div>
                </div>
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-100"><div class="text-slate-500">Simpanan Pokok</div><div class="font-mono font-bold text-slate-900 mt-1">${rp(foundMember.simpanan_pokok)}</div></div>
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-100"><div class="text-slate-500">Simpanan Wajib</div><div class="font-mono font-bold text-slate-900 mt-1">${rp(foundMember.simpanan_wajib)}</div></div>
                <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-100"><div class="text-emerald-700">Simpanan Sukarela</div><div class="font-mono font-bold text-emerald-800 mt-1">${rp(foundMember.simpanan_sukarela)}</div></div>
                <div class="p-3 rounded-xl bg-slate-900 text-white"><div class="text-slate-300">Total Simpanan</div><div class="font-mono font-bold mt-1">${rp(memSavings)}</div></div>
              </div>

              ${memNextInst ? `
                <div class="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div class="text-xs font-bold text-amber-900">Tagihan Angsuran Berikutnya (${esc(memNextInst.loan_no)} · Ke-${memNextInst.period_no})</div>
                    <div class="text-xs text-amber-800 mt-0.5">Jatuh tempo <strong>${esc(memNextInst.due_date)}</strong> · Nominal <strong class="font-mono">${rp(memNextInst.total_due)}</strong></div>
                  </div>
                  <button type="button" id="ksp-portal-qris-btn" class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Bayar via QRIS 0%</button>
                </div>` : `<div class="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs text-emerald-800 font-medium">Tidak ada tunggakan angsuran pinjaman saat ini (${memLoans.length} pinjaman aktif).</div>`}

              <div>
                <div class="text-xs font-bold text-slate-800 mb-2">Mutasi Simpanan Terakhir</div>
                <div class="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden text-xs">
                  ${memRecentTx.length === 0 ? `<div class="p-4 text-slate-500">Belum ada riwayat transaksi.</div>` : memRecentTx.map((tx) => `
                    <div class="px-3.5 py-2.5 flex items-center justify-between">
                      <div><span class="font-semibold text-slate-800">${esc(tx.direction)} ${esc(tx.saving_type)}</span> <span class="text-slate-400">· ${esc(tx.tx_date)}</span></div>
                      <span class="font-mono font-bold ${tx.direction === 'Setor' ? 'text-emerald-700' : 'text-rose-600'}">${tx.direction === 'Setor' ? '+' : '-'}${rp(tx.amount)}</span>
                    </div>`).join('')}
                </div>
              </div>
            </div>
          `}
        </div>
      `;
      const pForm = document.getElementById('ksp-portal-form');
      if (pForm) {
        pForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const inp = document.getElementById('ksp-portal-input');
          VIEW_STATE.portalQuery = inp ? inp.value : '';
          this.render(container, freshTenant, options);
        });
      }
      const qBtn = document.getElementById('ksp-portal-qris-btn');
      if (qBtn && memNextInst && typeof global.UI.openQrisModal === 'function') {
        qBtn.addEventListener('click', () => {
          global.UI.openQrisModal({
            tenant: freshTenant,
            amount: safeNum(memNextInst.total_due),
            title: `Bayar Angsuran ${memNextInst.loan_no} Ke-${memNextInst.period_no}`,
            subtitle: `${foundMember.member_no} · ${foundMember.name} · QRIS 0%`,
            confirmLabel: 'Tutup / Konfirmasi ke WA',
            onConfirm: () => {
              global.UI.openWaModal({
                phone: (freshTenant.settings && freshTenant.settings.admin_wa) || '',
                recipientName: `Pengurus ${freshTenant.name}`,
                title: 'Konfirmasi Pembayaran QRIS Angsuran',
                message: `Halo Pengurus *${freshTenant.name}*, saya *${foundMember.name}* (${foundMember.member_no}) telah membayar angsuran ke-${memNextInst.period_no} (${memNextInst.loan_no}) sebesar *${rp(memNextInst.total_due)}* via QRIS. Mohon diverifikasi.`,
              });
            },
          });
        });
      }
      refreshIconsSafe();
    },
  };

  global.AppKoperasi = AppKoperasi;
})(window);
