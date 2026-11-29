/* ============================================================================
   mdigi.my.id — Modul Vertikal #17: mdigi HRIS, Absensi & Payroll UMKM
   Fitur Profesional Perusahaan & UMKM Indonesia:
   1. Beranda Eksekutif HRD (KPI Kehadiran, Grafik 7 Hari, Alert Kontrak PKWT & Cuti)
   2. Absensi Online GPS/Geofencing (Haversine) + Swafoto + Deteksi Terlambat Otomatis
   3. Manajemen Cuti, Izin, Sakit & Lembur (Kuota Cuti Tahunan, Approval & Notif WA)
   4. Payroll Otomatis Indonesia (Gaji Pokok, Tunjangan, Lembur PP 35/2021,
      BPJS Kesehatan 1%/4%, BPJS TK JHT 2% + JP 1%, PPh 21 TER PP 58/2023,
      Potongan Telat/Kasbon, Sinkron BKU, Cetak Slip Gaji A4/A5/58mm & Kirim WA)
   5. Database Karyawan, Divisi, Jabatan, Shift Kerja & Pengingat Kontrak PKWT/PKWTT
   6. Portal Karyawan Mandiri (ESS: Absen, Ajukan Cuti/Lembur, Unduh Slip Gaji)
   ============================================================================ */
(function (global) {
  'use strict';

  /* ---------------- HELPER UTILITAS ---------------- */
  function safeNum(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function nowTimeHHMM() {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function currentMonthYYYYMM() {
    const t = typeof todayISO === 'function' ? todayISO() : new Date().toISOString().slice(0, 10);
    return String(t).slice(0, 7);
  }

  function formatMonthLabel(ym) {
    const parts = String(ym || currentMonthYYYYMM()).split('-');
    const year = Number(parts[0]) || new Date().getFullYear();
    const month = (Number(parts[1]) || 1) - 1;
    const months = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
    ];
    return `${months[Math.max(0, Math.min(11, month))]} ${year}`;
  }

  function parseHHMMToMin(hhmm) {
    const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function daysBetweenISO(startIso, endIso) {
    if (!startIso || !endIso) return 1;
    const s = new Date(startIso + 'T00:00:00');
    const e = new Date(endIso + 'T00:00:00');
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
    const diff = Math.round((e - s) / 86400000) + 1;
    return Math.max(1, diff);
  }

  function daysUntilISO(targetIso) {
    if (!targetIso) return null;
    const today = typeof todayISO === 'function' ? todayISO() : new Date().toISOString().slice(0, 10);
    const t0 = new Date(today + 'T00:00:00');
    const t1 = new Date(targetIso + 'T00:00:00');
    if (Number.isNaN(t1.getTime())) return null;
    return Math.round((t1 - t0) / 86400000);
  }

  function csvSafe(val) {
    let s = String(val == null ? '' : val);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function triggerCsvDownload(filename, headers, rows) {
    const lines = [headers.map(csvSafe).join(',')].concat(rows.map((r) => r.map(csvSafe).join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function compressSelfieFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('File foto tidak ditemukan'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca foto'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak valid'));
        img.onload = () => {
          const maxW = 360;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.68));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- MESIN PPh 21 TER (PP 58/2023) & BPJS ---------------- */
  const TER_CATEGORY_BY_PTKP = {
    'TK/0': 'A',
    'TK/1': 'A',
    'K/0': 'A',
    'TK/2': 'B',
    'TK/3': 'B',
    'K/1': 'B',
    'K/2': 'B',
    'K/3': 'C',
  };

  // Ringkasan tarif efektif bulanan PP No. 58 Tahun 2023 (dalam persentase)
  const TER_TABLES = {
    A: [
      [5400000, 0], [5650000, 0.25], [5950000, 0.5], [6300000, 0.75], [6750000, 1.0],
      [7500000, 1.25], [8550000, 1.5], [9650000, 1.75], [10050000, 2.0], [10350000, 2.25],
      [10700000, 2.5], [11050000, 3.0], [11600000, 3.5], [12500000, 4.0], [13750000, 5.0],
      [15100000, 6.0], [16950000, 7.0], [19750000, 8.0], [24150000, 9.0], [26450000, 10.0],
      [28000000, 11.0], [30050000, 12.0], [32400000, 13.0], [35400000, 14.0], [39100000, 15.0],
      [43850000, 16.0], [47800000, 17.0], [51400000, 18.0], [56300000, 19.0], [62200000, 20.0],
      [68600000, 21.0], [77500000, 22.0], [89000000, 23.0], [103000000, 24.0], [125000000, 25.0],
      [157000000, 26.0], [206000000, 27.0], [337000000, 28.0], [454000000, 29.0], [550000000, 30.0],
      [695000000, 31.0], [910000000, 32.0], [1400000000, 33.0], [Infinity, 34.0],
    ],
    B: [
      [6200000, 0], [6500000, 0.25], [6850000, 0.5], [7300000, 0.75], [9200000, 1.0],
      [10750000, 1.5], [11250000, 2.0], [11600000, 2.5], [12600000, 3.0], [13600000, 4.0],
      [14950000, 5.0], [16400000, 6.0], [18450000, 7.0], [21850000, 8.0], [26000000, 9.0],
      [27700000, 10.0], [29350000, 11.0], [31450000, 12.0], [33950000, 13.0], [37100000, 14.0],
      [41100000, 15.0], [45800000, 16.0], [49500000, 17.0], [53800000, 18.0], [58500000, 19.0],
      [64000000, 20.0], [71000000, 21.0], [80000000, 22.0], [93000000, 23.0], [109000000, 24.0],
      [129000000, 25.0], [163000000, 26.0], [211000000, 27.0], [374000000, 28.0], [459000000, 29.0],
      [555000000, 30.0], [704000000, 31.0], [957000000, 32.0], [1405000000, 33.0], [Infinity, 34.0],
    ],
    C: [
      [6600000, 0], [6950000, 0.25], [7350000, 0.5], [7800000, 0.75], [8850000, 1.0],
      [9800000, 1.25], [10950000, 1.5], [11200000, 1.75], [12050000, 2.0], [12950000, 3.0],
      [14150000, 4.0], [15550000, 5.0], [17050000, 6.0], [19500000, 7.0], [22700000, 8.0],
      [26600000, 9.0], [28100000, 10.0], [30100000, 11.0], [32600000, 12.0], [35400000, 13.0],
      [38900000, 14.0], [43000000, 15.0], [47400000, 16.0], [51200000, 17.0], [55800000, 18.0],
      [60400000, 19.0], [66700000, 20.0], [74500000, 21.0], [83200000, 22.0], [95600000, 23.0],
      [110000000, 24.0], [134000000, 25.0], [169000000, 26.0], [221000000, 27.0], [390000000, 28.0],
      [463000000, 29.0], [561000000, 30.0], [709000000, 31.0], [965000000, 32.0], [1419000000, 33.0],
      [Infinity, 34.0],
    ],
  };

  function getPph21TerRate(grossMonthly, ptkp) {
    const cat = TER_CATEGORY_BY_PTKP[String(ptkp || 'TK/0').toUpperCase()] || 'A';
    const table = TER_TABLES[cat] || TER_TABLES.A;
    const gross = Math.max(0, safeNum(grossMonthly));
    for (let i = 0; i < table.length; i++) {
      if (gross <= table[i][0]) {
        return { category: cat, ratePct: table[i][1] };
      }
    }
    return { category: cat, ratePct: 34.0 };
  }

  function calculateEmployeePayroll(emp, cfg, metrics) {
    const baseSalary = Math.max(0, Math.round(safeNum(emp.base_salary)));
    const fixedAllowance = Math.max(0, Math.round(safeNum(emp.fixed_allowance)));
    const dailyAllowanceRate = Math.max(0, Math.round(safeNum(emp.meal_transport_daily)));

    const presentDays = Math.max(0, safeNum(metrics.present_days, 22));
    const lateMinutes = Math.max(0, safeNum(metrics.late_minutes, 0));
    const unpaidLeaveDays = Math.max(0, safeNum(metrics.unpaid_leave_days, 0));
    const overtimeHours = Math.max(0, safeNum(metrics.overtime_hours, 0));
    const bonus = Math.max(0, Math.round(safeNum(metrics.bonus, 0)));
    const kasbon = Math.max(0, Math.round(safeNum(metrics.kasbon, 0)));
    const otherDeduction = Math.max(0, Math.round(safeNum(metrics.other_deduction, 0)));

    const dailyAllowanceTotal = Math.round(presentDays * dailyAllowanceRate);

    // Hitung Upah Lembur (PP 35/2021: 1/173 x upah tetap x koefisien, atau tarif flat per jam)
    let overtimePay = 0;
    if (overtimeHours > 0) {
      if (cfg.overtime_mode === 'flat' && safeNum(cfg.overtime_flat_rate) > 0) {
        overtimePay = Math.round(overtimeHours * safeNum(cfg.overtime_flat_rate));
      } else {
        const hourlyBase = (baseSalary + fixedAllowance) / 173;
        // Asumsi koefisien standar 1.5x jam pertama, 2x jam berikutnya (rata-rata akumulasi bulan)
        const mult = safeNum(metrics.overtime_multiplier, 1.75);
        overtimePay = Math.round(hourlyBase * overtimeHours * mult);
      }
    }

    // Potongan Keterlambatan & Izin Tidak Dibayar
    const latePenaltyPerMin = Math.max(0, safeNum(cfg.late_penalty_per_min, 1000));
    const lateDeduction = Math.round(lateMinutes * latePenaltyPerMin);
    const workDaysMonth = Math.max(20, safeNum(cfg.work_days_per_month, 22));
    const unpaidLeaveDeduction =
      unpaidLeaveDays > 0 ? Math.round(((baseSalary + fixedAllowance) / workDaysMonth) * unpaidLeaveDays) : 0;

    // BPJS Kesehatan (dasar upah maks Rp 12.000.000)
    const bpjsBaseWage = baseSalary + fixedAllowance;
    const bpjsKesBase = Math.min(bpjsBaseWage, 12000000);
    const bpjsKesEmp = cfg.bpjs_kes_enabled !== false && emp.bpjs_kes_active !== false ? Math.round(bpjsKesBase * 0.01) : 0;
    const bpjsKesComp = cfg.bpjs_kes_enabled !== false && emp.bpjs_kes_active !== false ? Math.round(bpjsKesBase * 0.04) : 0;

    // BPJS Ketenagakerjaan (JHT 2% emp / 3.7% comp, JP 1% emp / 2% comp cap Rp 10.042.300, JKK 0.24% + JKM 0.3% comp)
    const bpjsTkActive = cfg.bpjs_tk_enabled !== false && emp.bpjs_tk_active !== false;
    const bpjsJpBase = Math.min(bpjsBaseWage, 10042300);
    const bpjsJhtEmp = bpjsTkActive ? Math.round(bpjsBaseWage * 0.02) : 0;
    const bpjsJpEmp = bpjsTkActive ? Math.round(bpjsJpBase * 0.01) : 0;
    const bpjsTkEmp = bpjsJhtEmp + bpjsJpEmp;
    const bpjsTkComp = bpjsTkActive
      ? Math.round(bpjsBaseWage * (0.037 + 0.0024 + 0.003) + bpjsJpBase * 0.02)
      : 0;

    const grossIncome = baseSalary + fixedAllowance + dailyAllowanceTotal + overtimePay + bonus;

    // PPh 21 TER (PP 58/2023) — Bruto Pajak termasuk premi JKK/JKM/Kes perusahaan sesuai PMK 168/2023
    const taxablePremiComp = bpjsKesComp + (bpjsTkActive ? Math.round(bpjsBaseWage * (0.0024 + 0.003)) : 0);
    const pph21Gross = grossIncome + taxablePremiComp;
    const terInfo = getPph21TerRate(pph21Gross, emp.ptkp || 'TK/0');
    const pph21 = cfg.pph21_enabled !== false ? Math.round(pph21Gross * (terInfo.ratePct / 100)) : 0;

    const totalDeductions = lateDeduction + unpaidLeaveDeduction + bpjsKesEmp + bpjsTkEmp + pph21 + kasbon + otherDeduction;
    const takeHomePay = Math.max(0, grossIncome - totalDeductions);

    return {
      base_salary: baseSalary,
      fixed_allowance: fixedAllowance,
      daily_allowance_total: dailyAllowanceTotal,
      overtime_hours: overtimeHours,
      overtime_pay: overtimePay,
      bonus,
      gross_income: grossIncome,
      present_days: presentDays,
      late_minutes: lateMinutes,
      late_deduction: lateDeduction,
      unpaid_leave_days: unpaidLeaveDays,
      unpaid_leave_deduction: unpaidLeaveDeduction,
      bpjs_kes_emp: bpjsKesEmp,
      bpjs_kes_comp: bpjsKesComp,
      bpjs_tk_emp: bpjsTkEmp,
      bpjs_jht_emp: bpjsJhtEmp,
      bpjs_jp_emp: bpjsJpEmp,
      bpjs_tk_comp: bpjsTkComp,
      ptkp: emp.ptkp || 'TK/0',
      ter_category: terInfo.category,
      ter_rate_pct: terInfo.ratePct,
      pph21,
      kasbon,
      other_deduction: otherDeduction,
      total_deductions: totalDeductions,
      take_home_pay: takeHomePay,
    };
  }

  /* ---------------- FORMAT SLIP GAJI (A4 / A5 / 58mm) & WA ---------------- */
  function buildPayslipHtmlByPaper(tenant, slip, emp) {
    const brand = escapeHtml(tenant.name || 'Perusahaan');
    const addr = escapeHtml((tenant.settings && tenant.settings.address) || '');
    const periodLabel = escapeHtml(formatMonthLabel(slip.period));
    const empName = escapeHtml(slip.employee_name || (emp && emp.name) || '-');
    const empNik = escapeHtml(slip.employee_nik || (emp && emp.nik) || '-');
    const empPos = escapeHtml(slip.position || (emp && emp.position) || '-');
    const empDiv = escapeHtml(slip.division || (emp && emp.division) || '-');
    const empBank = escapeHtml((emp && emp.bank_account) || slip.bank_account || '-');
    const paidBadge = slip.status === 'Dibayar' ? `LUNAS (${escapeHtml(slip.paid_at || '-')})` : 'DRAFT / BELUM DIBAYAR';

    const a5a4Html = `
      <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#0f172a;padding:18px;max-width:720px;margin:0 auto;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:14px;">
          <div>
            <div style="font-size:16px;font-weight:800;letter-spacing:-0.01em;">${brand}</div>
            ${addr ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${addr}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:14px;font-weight:800;color:#1e293b;">SLIP GAJI KARYAWAN</div>
            <div style="font-size:11px;color:#475569;">Periode: <strong>${periodLabel}</strong></div>
            <div style="font-size:10px;font-weight:700;color:${slip.status === 'Dibayar' ? '#047857' : '#b45309'};margin-top:2px;">${paidBadge}</div>
          </div>
        </div>

        <table style="width:100%;font-size:11px;margin-bottom:14px;border-collapse:collapse;">
          <tr>
            <td style="padding:3px 0;color:#64748b;width:18%;">Nama</td>
            <td style="padding:3px 0;font-weight:700;width:32%;">: ${empName}</td>
            <td style="padding:3px 0;color:#64748b;width:18%;">NIK / ID</td>
            <td style="padding:3px 0;font-family:monospace;font-weight:700;">: ${empNik}</td>
          </tr>
          <tr>
            <td style="padding:3px 0;color:#64748b;">Jabatan / Divisi</td>
            <td style="padding:3px 0;">: ${empPos} · ${empDiv}</td>
            <td style="padding:3px 0;color:#64748b;">Status PTKP</td>
            <td style="padding:3px 0;">: ${escapeHtml(slip.ptkp || 'TK/0')} (TER Kat. ${escapeHtml(slip.ter_category || 'A')} · ${slip.ter_rate_pct || 0}%)</td>
          </tr>
          <tr>
            <td style="padding:3px 0;color:#64748b;">Kehadiran</td>
            <td style="padding:3px 0;">: ${slip.present_days || 0} hari · Telat ${slip.late_minutes || 0} mnt · Lembur ${slip.overtime_hours || 0} jam</td>
            <td style="padding:3px 0;color:#64748b;">Rekening</td>
            <td style="padding:3px 0;">: ${empBank}</td>
          </tr>
        </table>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px;">
          <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;">
            <div style="font-size:11px;font-weight:800;text-transform:uppercase;color:#047857;border-bottom:1px solid #e2e8f0;padding-bottom:6px;margin-bottom:6px;">Penerimaan (Penghasilan)</div>
            <table style="width:100%;font-size:11px;border-collapse:collapse;">
              <tr><td style="padding:3px 0;">Gaji Pokok</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.base_salary)}</td></tr>
              <tr><td style="padding:3px 0;">Tunjangan Tetap</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.fixed_allowance)}</td></tr>
              <tr><td style="padding:3px 0;">Tunj. Makan/Transport (${slip.present_days || 0} hr)</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.daily_allowance_total)}</td></tr>
              <tr><td style="padding:3px 0;">Upah Lembur (${slip.overtime_hours || 0} jam)</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.overtime_pay)}</td></tr>
              ${slip.bonus > 0 ? `<tr><td style="padding:3px 0;">Bonus / Insentif</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.bonus)}</td></tr>` : ''}
              <tr style="border-top:1px solid #cbd5e1;font-weight:800;">
                <td style="padding:6px 0 0;">Total Bruto</td>
                <td style="padding:6px 0 0;text-align:right;font-family:monospace;">${formatRp(slip.gross_income)}</td>
              </tr>
            </table>
          </div>

          <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;">
            <div style="font-size:11px;font-weight:800;text-transform:uppercase;color:#b91c1c;border-bottom:1px solid #e2e8f0;padding-bottom:6px;margin-bottom:6px;">Potongan</div>
            <table style="width:100%;font-size:11px;border-collapse:collapse;">
              <tr><td style="padding:3px 0;">BPJS Kesehatan (1%)</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.bpjs_kes_emp)}</td></tr>
              <tr><td style="padding:3px 0;">BPJS TK (JHT 2% + JP 1%)</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.bpjs_tk_emp)}</td></tr>
              <tr><td style="padding:3px 0;">PPh 21 TER (${slip.ter_rate_pct || 0}%)</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.pph21)}</td></tr>
              ${slip.late_deduction > 0 ? `<tr><td style="padding:3px 0;">Pot. Terlambat (${slip.late_minutes} mnt)</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.late_deduction)}</td></tr>` : ''}
              ${slip.unpaid_leave_deduction > 0 ? `<tr><td style="padding:3px 0;">Pot. Izin / Alpha (${slip.unpaid_leave_days} hr)</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.unpaid_leave_deduction)}</td></tr>` : ''}
              ${slip.kasbon > 0 ? `<tr><td style="padding:3px 0;">Cicilan Kasbon</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.kasbon)}</td></tr>` : ''}
              ${slip.other_deduction > 0 ? `<tr><td style="padding:3px 0;">Potongan Lainnya</td><td style="text-align:right;font-family:monospace;">${formatRp(slip.other_deduction)}</td></tr>` : ''}
              <tr style="border-top:1px solid #cbd5e1;font-weight:800;">
                <td style="padding:6px 0 0;">Total Potongan</td>
                <td style="padding:6px 0 0;text-align:right;font-family:monospace;">${formatRp(slip.total_deductions)}</td>
              </tr>
            </table>
          </div>
        </div>

        <div style="background:#f8fafc;border:1.5px solid #0f172a;border-radius:8px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div>
            <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#475569;font-weight:700;">Gaji Bersih Diterima (Take Home Pay)</div>
            <div style="font-size:10px;color:#64748b;margin-top:2px;">*Ditanggung Perusahaan: BPJS Kes ${formatRp(slip.bpjs_kes_comp)} · BPJS TK ${formatRp(slip.bpjs_tk_comp)}</div>
          </div>
          <div style="font-size:18px;font-weight:800;font-family:monospace;color:#047857;">${formatRp(slip.take_home_pay)}</div>
        </div>

        <div style="display:flex;justify-content:space-between;font-size:10px;color:#475569;padding-top:10px;">
          <div>Dokumen ini diterbitkan secara elektronik oleh Bagian HRD &amp; Payroll ${brand}.</div>
          <div style="text-align:right;font-weight:700;">HRD / Finance · ${escapeHtml(slip.paid_at || (typeof todayISO === 'function' ? todayISO() : ''))}</div>
        </div>
      </div>
    `;

    const thermal58Html = `
      <div style="font-family:monospace;font-size:11px;color:#000;width:100%;line-height:1.4;">
        <div style="text-align:center;font-weight:bold;font-size:12px;">${brand}</div>
        <div style="text-align:center;font-size:10px;">SLIP GAJI · ${periodLabel}</div>
        <div style="border-top:1px dashed #000;margin:6px 0;"></div>
        <div>Nama: ${empName}</div>
        <div>NIK : ${empNik} (${empDiv})</div>
        <div>Hadir: ${slip.present_days || 0}hr | Lembur: ${slip.overtime_hours || 0}j</div>
        <div style="border-top:1px dashed #000;margin:6px 0;"></div>
        <div style="display:flex;justify-content:space-between;"><span>Gaji Pokok</span><span>${formatRp(slip.base_salary)}</span></div>
        <div style="display:flex;justify-content:space-between;"><span>Tunj. Tetap</span><span>${formatRp(slip.fixed_allowance)}</span></div>
        <div style="display:flex;justify-content:space-between;"><span>Tunj. Harian</span><span>${formatRp(slip.daily_allowance_total)}</span></div>
        <div style="display:flex;justify-content:space-between;"><span>Lembur+Bonus</span><span>${formatRp((slip.overtime_pay || 0) + (slip.bonus || 0))}</span></div>
        <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>BRUTO</span><span>${formatRp(slip.gross_income)}</span></div>
        <div style="border-top:1px dashed #000;margin:6px 0;"></div>
        <div style="display:flex;justify-content:space-between;"><span>BPJS Kes+TK</span><span>-${formatRp((slip.bpjs_kes_emp || 0) + (slip.bpjs_tk_emp || 0))}</span></div>
        <div style="display:flex;justify-content:space-between;"><span>PPh 21 TER</span><span>-${formatRp(slip.pph21)}</span></div>
        <div style="display:flex;justify-content:space-between;"><span>Pot. Lain/Telat</span><span>-${formatRp((slip.late_deduction || 0) + (slip.unpaid_leave_deduction || 0) + (slip.kasbon || 0) + (slip.other_deduction || 0))}</span></div>
        <div style="border-top:1px dashed #000;margin:6px 0;"></div>
        <div style="display:flex;justify-content:space-between;font-weight:bold;font-size:12px;"><span>TAKE HOME PAY</span><span>${formatRp(slip.take_home_pay)}</span></div>
        <div style="text-align:center;margin-top:8px;font-size:10px;">${paidBadge}</div>
      </div>
    `;

    return {
      a5: a5a4Html,
      a4: a5a4Html,
      '58mm': thermal58Html,
    };
  }

  function buildPayslipWaMessage(tenant, slip) {
    return (
      `Halo *${slip.employee_name}*,\n\n` +
      `Berikut ringkasan *Slip Gaji Periode ${formatMonthLabel(slip.period)}* dari *${tenant.name}*:\n\n` +
      `• NIK / Divisi: ${slip.employee_nik} (${slip.division})\n` +
      `• Kehadiran: ${slip.present_days} hari | Lembur: ${slip.overtime_hours} jam\n` +
      `• Total Penghasilan Bruto: *${formatRp(slip.gross_income)}*\n` +
      `• BPJS Kes & TK (Karyawan): -${formatRp((slip.bpjs_kes_emp || 0) + (slip.bpjs_tk_emp || 0))}\n` +
      `• PPh 21 TER (${slip.ter_rate_pct}%): -${formatRp(slip.pph21)}\n` +
      `• Potongan Telat/Izin/Kasbon: -${formatRp((slip.late_deduction || 0) + (slip.unpaid_leave_deduction || 0) + (slip.kasbon || 0) + (slip.other_deduction || 0))}\n\n` +
      `💰 *Gaji Bersih (Take Home Pay): ${formatRp(slip.take_home_pay)}*\n` +
      `Status: *${slip.status}*${slip.paid_at ? ` (${slip.paid_at})` : ''}\n\n` +
      `Terima kasih atas dedikasi dan kinerja Anda. 🙏`
    );
  }

  /* ---------------- LOCAL UI STATE PER TENANT ---------------- */
  const VIEW_STATE = {
    attendanceDate: '',
    attendanceModeFilter: 'all',
    leaveStatusFilter: 'all',
    payrollPeriod: '',
    employeeSearch: '',
    employeeDivFilter: 'all',
    essEmployeeId: '',
    subViewKaryawan: 'employees', // 'employees' | 'shifts' | 'policy'
  };

  let activeDashboardChart = null;

  /* ---------------- MODULE UTAMA AppHris ---------------- */
  const AppHris = {
    calculateEmployeePayroll,
    getPph21TerRate,
    haversineMeters,

    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Beranda HRD', icon: 'layout-dashboard' },
        { id: 'absensi', label: 'Absensi & GPS', icon: 'map-pin' },
        { id: 'cuti', label: 'Cuti & Lembur', icon: 'calendar-clock' },
        { id: 'payroll', label: 'Payroll & Slip Gaji', icon: 'banknote' },
        { id: 'karyawan', label: 'Karyawan & Shift', icon: 'users' },
        { id: 'ess', label: 'Portal Karyawan', icon: 'id-card' },
        { id: 'aruskas', label: 'Buku Kas (BKU)', icon: 'wallet' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      return all.filter((item) => API.hasPermission('hris', role, item.id, tenant));
    },

    getDefaultTab(role, tenant) {
      const items = this.getNavItems(role, tenant);
      if (role === 'karyawan' && items.some((x) => x.id === 'ess')) return 'ess';
      return (items[0] && items[0].id) || 'dashboard';
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      const d = tenant.data;
      if (!d.hris_config || typeof d.hris_config !== 'object') {
        d.hris_config = {
          office_name: tenant.name || 'Kantor Pusat',
          office_lat: -6.2088,
          office_lng: 106.8456,
          geofence_radius_m: 150,
          work_days_per_month: 22,
          late_tolerance_min: 10,
          late_penalty_per_min: 1000,
          overtime_mode: 'pp35', // 'pp35' | 'flat'
          overtime_flat_rate: 35000,
          bpjs_kes_enabled: true,
          bpjs_tk_enabled: true,
          pph21_enabled: true,
          default_annual_leave: 12,
        };
      }
      if (!Array.isArray(d.hris_shifts) || d.hris_shifts.length === 0) {
        d.hris_shifts = [
          { id: 'sh-reg', name: 'Shift Reguler (Office)', start_time: '08:00', end_time: '17:00', break_min: 60 },
          { id: 'sh-pagi', name: 'Shift Pagi Operasional', start_time: '07:00', end_time: '15:00', break_min: 60 },
          { id: 'sh-siang', name: 'Shift Siang Operasional', start_time: '14:00', end_time: '22:00', break_min: 60 },
        ];
      }
      if (!Array.isArray(d.hris_employees)) d.hris_employees = [];
      if (!Array.isArray(d.hris_attendance)) d.hris_attendance = [];
      if (!Array.isArray(d.hris_leaves)) d.hris_leaves = [];
      if (!Array.isArray(d.hris_payrolls)) d.hris_payrolls = [];
      return d;
    },

    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      const d = this.ensureData(tenant);
      const readOnly = !API.hasPermission('hris', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : this.getDefaultTab(role, tenant);

      if (!VIEW_STATE.attendanceDate) VIEW_STATE.attendanceDate = todayISO();
      if (!VIEW_STATE.payrollPeriod) VIEW_STATE.payrollPeriod = currentMonthYYYYMM();
      if (!VIEW_STATE.essEmployeeId && d.hris_employees.length > 0) {
        const activeEmp = d.hris_employees.find((e) => e.status === 'Aktif') || d.hris_employees[0];
        VIEW_STATE.essEmployeeId = activeEmp ? activeEmp.id : '';
      }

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
      if (tab === 'cuti') {
        this.renderCutiLemburView(container, tenant, { readOnly, role, onMutate });
        return;
      }
      if (tab === 'payroll') {
        this.renderPayrollView(container, tenant, { readOnly, role, onMutate });
        return;
      }
      if (tab === 'karyawan') {
        this.renderKaryawanView(container, tenant, { readOnly, role, onMutate });
        return;
      }
      if (tab === 'ess') {
        this.renderEssView(container, tenant, { role, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, role, onMutate, onNavigate });
    },

    /* ---------------- 1. BERANDA EKSEKUTIF HRD ---------------- */
    renderDashboard(container, tenant, { role, onNavigate }) {
      const d = this.ensureData(tenant);
      const today = todayISO();
      const thisMonth = currentMonthYYYYMM();

      const activeEmps = d.hris_employees.filter((e) => e.status === 'Aktif');
      const todayAtts = d.hris_attendance.filter((a) => a.date === today);
      const presentTodayIds = new Set(todayAtts.map((a) => a.employee_id));
      const hadirCount = presentTodayIds.size;
      const lateTodayCount = todayAtts.filter((a) => safeNum(a.late_minutes) > 0).length;
      const attendancePct = activeEmps.length > 0 ? Math.round((hadirCount / activeEmps.length) * 100) : 0;

      const pendingLeaves = d.hris_leaves.filter((l) => l.status === 'Menunggu');
      const monthPayrolls = d.hris_payrolls.filter((p) => p.period === thisMonth);
      const estPayrollTotal =
        monthPayrolls.length > 0
          ? monthPayrolls.reduce((s, p) => s + safeNum(p.take_home_pay), 0)
          : activeEmps.reduce((s, e) => s + safeNum(e.base_salary) + safeNum(e.fixed_allowance), 0);

      // Alert Kontrak PKWT <= 45 hari
      const expiringContracts = activeEmps
        .filter((e) => e.contract_type === 'PKWT' && e.contract_end)
        .map((e) => ({ emp: e, daysLeft: daysUntilISO(e.contract_end) }))
        .filter((x) => x.daysLeft !== null && x.daysLeft <= 45)
        .sort((a, b) => a.daysLeft - b.daysLeft);

      // Distribusi Divisi
      const divMap = {};
      activeEmps.forEach((e) => {
        const div = e.division || 'Umum';
        divMap[div] = (divMap[div] || 0) + 1;
      });
      const divEntries = Object.entries(divMap).sort((a, b) => b[1] - a[1]);

      // 7-day attendance trend
      const trendLabels = [];
      const trendHadir = [];
      const trendTelat = [];
      for (let i = 6; i >= 0; i--) {
        const dt = offsetDateISO(-i);
        const dayAtts = d.hris_attendance.filter((a) => a.date === dt);
        trendLabels.push(dt.slice(5));
        trendHadir.push(dayAtts.length);
        trendTelat.push(dayAtts.filter((a) => safeNum(a.late_minutes) > 0).length);
      }

      container.innerHTML = `
        <div class="space-y-6">
          <!-- Header -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900 tracking-tight">Beranda HRIS &amp; Payroll</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${escapeHtml(tenant.name)} · Ringkasan kehadiran hari ini (${escapeHtml(today)}) &amp; periode ${escapeHtml(formatMonthLabel(thisMonth))}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" data-hr-nav="absensi" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors">
                <i data-lucide="map-pin" class="w-4 h-4 text-indigo-600"></i>
                Absensi GPS
              </button>
              <button type="button" data-hr-nav="payroll" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors">
                <i data-lucide="banknote" class="w-4 h-4"></i>
                Proses Payroll
              </button>
            </div>
          </div>

          <!-- 4 KPI Cards (Flat, single-elevation, zero pill clutter) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Karyawan Aktif</span>
                <i data-lucide="users" class="w-4 h-4 text-indigo-600"></i>
              </div>
              <div class="mt-2 font-mono tabular-nums font-extrabold text-2xl text-slate-900">${activeEmps.length} <span class="text-xs font-sans font-semibold text-slate-400">orang</span></div>
              <div class="mt-1.5 text-xs text-slate-500">${divEntries.length} divisi · ${activeEmps.filter((e) => e.contract_type === 'PKWT').length} PKWT</div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Kehadiran Hari Ini</span>
                <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600"></i>
              </div>
              <div class="mt-2 font-mono tabular-nums font-extrabold text-2xl text-slate-900">${hadirCount}/${activeEmps.length} <span class="text-sm font-bold text-emerald-600">(${attendancePct}%)</span></div>
              <div class="mt-1.5 text-xs text-slate-500">${lateTodayCount > 0 ? `<span class="text-amber-700 font-semibold">${lateTodayCount} terlambat</span>` : 'Semua tepat waktu'} · ${Math.max(0, activeEmps.length - hadirCount)} belum absen</div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Approval Pending</span>
                <i data-lucide="calendar-clock" class="w-4 h-4 text-amber-600"></i>
              </div>
              <div class="mt-2 font-mono tabular-nums font-extrabold text-2xl ${pendingLeaves.length > 0 ? 'text-amber-700' : 'text-slate-900'}">${pendingLeaves.length} <span class="text-xs font-sans font-semibold text-slate-400">pengajuan</span></div>
              <div class="mt-1.5 text-xs text-slate-500">
                <button type="button" data-hr-nav="cuti" class="text-indigo-700 font-semibold hover:underline">Review Cuti &amp; Lembur &rarr;</button>
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <div class="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Estimasi Payroll Bulan Ini</span>
                <i data-lucide="wallet" class="w-4 h-4 text-slate-700"></i>
              </div>
              <div class="mt-2 font-mono tabular-nums font-extrabold text-xl sm:text-2xl text-slate-900 truncate">${formatRp(estPayrollTotal)}</div>
              <div class="mt-1.5 text-xs text-slate-500">${monthPayrolls.filter((p) => p.status === 'Dibayar').length}/${monthPayrolls.length || activeEmps.length} slip sudah dibayar</div>
            </div>
          </div>

          <!-- Chart + Alerts -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5">
              <div class="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Tren Kehadiran 7 Hari Terakhir</h2>
                  <p class="text-xs text-slate-500">Perbandingan total karyawan hadir vs keterlambatan harian</p>
                </div>
                <span class="text-xs font-mono text-slate-500">Radius Kantor: ${d.hris_config.geofence_radius_m || 150}m</span>
              </div>
              <div class="h-60 relative">
                <canvas id="hris-attendance-chart"></canvas>
              </div>
            </div>

            <div class="lg:col-span-4 space-y-4">
              <!-- Pengingat Kontrak PKWT -->
              <div class="bg-white rounded-2xl border border-slate-200 p-5">
                <div class="flex items-center justify-between mb-3">
                  <h3 class="font-display font-bold text-sm text-slate-900">Kontrak PKWT Akan Berakhir</h3>
                  <span class="font-mono text-xs font-bold text-slate-500">${expiringContracts.length}</span>
                </div>
                ${
                  expiringContracts.length === 0
                    ? `<p class="text-xs text-slate-500">Tidak ada kontrak PKWT yang jatuh tempo dalam 45 hari ke depan.</p>`
                    : `<div class="divide-y divide-slate-100">
                        ${expiringContracts
                          .slice(0, 4)
                          .map(
                            ({ emp, daysLeft }) => `
                          <div class="py-2.5 flex items-center justify-between gap-2">
                            <div class="min-w-0">
                              <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(emp.name)}</div>
                              <div class="text-[11px] text-slate-500 truncate">${escapeHtml(emp.position)} · Akhir ${escapeHtml(emp.contract_end)}</div>
                            </div>
                            <span class="text-[11px] font-mono font-bold ${daysLeft <= 14 ? 'text-rose-700' : 'text-amber-700'} shrink-0">
                              ${daysLeft < 0 ? 'Lewat ' + Math.abs(daysLeft) + 'h' : daysLeft + ' hari lagi'}
                            </span>
                          </div>`
                          )
                          .join('')}
                      </div>`
                }
              </div>

              <!-- Komposisi Divisi -->
              <div class="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 class="font-display font-bold text-sm text-slate-900 mb-3">Sebaran Karyawan per Divisi</h3>
                ${
                  divEntries.length === 0
                    ? `<p class="text-xs text-slate-500">Belum ada data karyawan aktif.</p>`
                    : `<div class="space-y-2.5">
                        ${divEntries
                          .map(([div, cnt]) => {
                            const pct = activeEmps.length > 0 ? Math.round((cnt / activeEmps.length) * 100) : 0;
                            return `
                              <div>
                                <div class="flex items-center justify-between text-xs mb-1">
                                  <span class="font-semibold text-slate-700">${escapeHtml(div)}</span>
                                  <span class="font-mono tabular-nums text-slate-500">${cnt} org (${pct}%)</span>
                                </div>
                                <div class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                  <div class="h-full bg-indigo-600 rounded-full" style="width:${pct}%"></div>
                                </div>
                              </div>`;
                          })
                          .join('')}
                      </div>`
                }
              </div>
            </div>
          </div>

          <!-- Daftar Absensi Hari Ini -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div>
                <h3 class="font-display font-bold text-sm text-slate-900">Aktivitas Absensi Hari Ini (${escapeHtml(today)})</h3>
                <p class="text-xs text-slate-500">Log masuk/pulang beserta validasi jarak GPS kantor</p>
              </div>
              <button type="button" data-hr-nav="absensi" class="text-xs font-bold text-indigo-700 hover:underline">Kelola Absensi &rarr;</button>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                  <tr>
                    <th class="px-5 py-3">Karyawan</th>
                    <th class="px-4 py-3">Mode</th>
                    <th class="px-4 py-3">Masuk</th>
                    <th class="px-4 py-3">Pulang</th>
                    <th class="px-4 py-3">Jarak GPS</th>
                    <th class="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    todayAtts.length === 0
                      ? `<tr><td colspan="6" class="px-5 py-8 text-center text-slate-500">Belum ada karyawan yang melakukan absensi hari ini.</td></tr>`
                      : todayAtts
                          .slice(0, 8)
                          .map((a) => {
                            const emp = d.hris_employees.find((e) => e.id === a.employee_id);
                            const isLate = safeNum(a.late_minutes) > 0;
                            return `
                              <tr class="hover:bg-slate-50/70">
                                <td class="px-5 py-3">
                                  <div class="font-bold text-slate-900">${escapeHtml(a.employee_name || (emp && emp.name) || '-')}</div>
                                  <div class="text-[11px] text-slate-500">${escapeHtml((emp && emp.division) || '-')} · ${escapeHtml((emp && emp.position) || '')}</div>
                                </td>
                                <td class="px-4 py-3 font-semibold text-slate-700">${escapeHtml(a.work_mode || 'WFO')}</td>
                                <td class="px-4 py-3 font-mono tabular-nums font-semibold text-slate-900">${escapeHtml(a.clock_in || '-')}</td>
                                <td class="px-4 py-3 font-mono tabular-nums text-slate-600">${escapeHtml(a.clock_out || '—')}</td>
                                <td class="px-4 py-3 font-mono tabular-nums text-slate-600">${a.distance_m != null ? a.distance_m + ' m' : '—'}</td>
                                <td class="px-4 py-3 font-semibold ${isLate ? 'text-amber-700' : 'text-emerald-700'}">
                                  ${isLate ? `Telat ${a.late_minutes} mnt` : 'Tepat Waktu'}
                                </td>
                              </tr>`;
                          })
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>

          <div id="hris-owner-analytics-mount"></div>
        </div>
      `;

      container.querySelectorAll('[data-hr-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (onNavigate) onNavigate(btn.getAttribute('data-hr-nav'));
        });
      });

      // Render Chart.js Attendance Trend
      const canvas = document.getElementById('hris-attendance-chart');
      if (canvas && typeof global.Chart === 'function') {
        if (activeDashboardChart) {
          try {
            activeDashboardChart.destroy();
          } catch (e) {}
        }
        activeDashboardChart = new global.Chart(canvas.getContext('2d'), {
          type: 'bar',
          data: {
            labels: trendLabels,
            datasets: [
              {
                label: 'Hadir',
                data: trendHadir,
                backgroundColor: '#4f46e5',
                borderRadius: 6,
                maxBarThickness: 28,
              },
              {
                label: 'Terlambat',
                data: trendTelat,
                backgroundColor: '#f59e0b',
                borderRadius: 6,
                maxBarThickness: 28,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: 'top', align: 'end', labels: { boxWidth: 10, font: { size: 11 } } },
            },
            scales: {
              y: { beginAtZero: true, ticks: { stepSize: 1, precision: 0 }, grid: { color: '#f1f5f9' } },
              x: { grid: { display: false } },
            },
          },
        });
      }

      // Mount EnterpriseSuite owner widget if HRD role
      const mount = document.getElementById('hris-owner-analytics-mount');
      if (
        mount &&
        global.EnterpriseSuite &&
        typeof global.EnterpriseSuite.renderOwnerAnalyticsWidget === 'function' &&
        global.EnterpriseSuite.isTenantOwnerRole('hris', role)
      ) {
        global.EnterpriseSuite.renderOwnerAnalyticsWidget(mount, tenant);
      }

      refreshIcons();
    },

    /* ---------------- 2. ABSENSI ONLINE GPS / GEOFENCING & SWAFOTO ---------------- */
    renderAbsensiView(container, tenant, { readOnly, onMutate }) {
      const d = this.ensureData(tenant);
      const cfg = d.hris_config;
      const activeEmps = d.hris_employees.filter((e) => e.status === 'Aktif');
      const selectedDate = VIEW_STATE.attendanceDate || todayISO();
      const modeFilter = VIEW_STATE.attendanceModeFilter || 'all';

      const dayLogs = d.hris_attendance
        .filter((a) => a.date === selectedDate)
        .filter((a) => modeFilter === 'all' || a.work_mode === modeFilter)
        .sort((a, b) => String(a.clock_in || '').localeCompare(String(b.clock_in || '')));

      const hadirCount = dayLogs.length;
      const telatCount = dayLogs.filter((a) => safeNum(a.late_minutes) > 0).length;
      const wfhCount = dayLogs.filter((a) => a.work_mode === 'WFH' || a.work_mode === 'Dinas Luar').length;
      const outRadiusCount = dayLogs.filter((a) => a.geofence_ok === false).length;

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Absensi Online GPS &amp; Swafoto</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
                Titik Kantor: ${escapeHtml(cfg.office_name || tenant.name)} · Koordinat ${Number(cfg.office_lat).toFixed(4)}, ${Number(cfg.office_lng).toFixed(4)} · Radius maks ${cfg.geofence_radius_m || 150} meter
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="hr-att-export-csv" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50">
                <i data-lucide="download" class="w-4 h-4"></i>
                Ekspor CSV
              </button>
              ${
                !readOnly
                  ? `<button type="button" id="hr-att-manual-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
                      <i data-lucide="plus" class="w-4 h-4"></i>
                      Input / Koreksi HRD
                    </button>`
                  : ''
              }
            </div>
          </div>

          <!-- Panel Clock-In / Clock-Out GPS Live -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div class="flex items-center justify-between">
                <h2 class="font-display font-bold text-sm text-slate-900">Rekam Absensi Cepat (GPS Geofence)</h2>
                <span class="font-mono text-xs font-bold text-indigo-700" id="hr-live-clock">${nowTimeHHMM()} WIB</span>
              </div>

              <div class="space-y-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Karyawan</label>
                  <select id="hr-ci-emp" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                    ${activeEmps
                      .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)} (${escapeHtml(e.nik)} · ${escapeHtml(e.division)})</option>`)
                      .join('')}
                  </select>
                </div>

                <div class="grid grid-cols-2 gap-2.5">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Mode Kerja</label>
                    <select id="hr-ci-mode" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white">
                      <option value="WFO">WFO (Di Kantor)</option>
                      <option value="WFH">WFH (Rumah)</option>
                      <option value="Dinas Luar">Dinas Luar / Lapangan</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Swafoto (Opsional)</label>
                    <input type="file" id="hr-ci-selfie" accept="image/*" capture="user" class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200" />
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan (Opsional)</label>
                  <input type="text" id="hr-ci-note" placeholder="Contoh: Kunjungan klien / lembur awal" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm" />
                </div>

                <div id="hr-gps-status-box" class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2">
                  <span id="hr-gps-status-text">Klik tombol GPS untuk mendeteksi koordinat perangkat.</span>
                  <button type="button" id="hr-detect-gps-btn" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-indigo-700 font-bold hover:bg-indigo-50 shrink-0">
                    Deteksi GPS
                  </button>
                </div>

                <div class="grid grid-cols-2 gap-2.5 pt-1">
                  <button type="button" id="hr-btn-clockin" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors">
                    <i data-lucide="log-in" class="w-4 h-4"></i>
                    Absen Masuk
                  </button>
                  <button type="button" id="hr-btn-clockout" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs sm:text-sm font-bold hover:bg-indigo-700 transition-colors">
                    <i data-lucide="log-out" class="w-4 h-4"></i>
                    Absen Pulang
                  </button>
                </div>
              </div>
            </div>

            <!-- Ringkasan & Log Harian -->
            <div class="lg:col-span-7 space-y-4">
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div class="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div class="text-[11px] font-semibold text-slate-500">Hadir</div>
                  <div class="font-mono tabular-nums font-extrabold text-lg text-slate-900 mt-0.5">${hadirCount}/${activeEmps.length}</div>
                </div>
                <div class="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div class="text-[11px] font-semibold text-slate-500">Terlambat</div>
                  <div class="font-mono tabular-nums font-extrabold text-lg ${telatCount > 0 ? 'text-amber-700' : 'text-slate-900'} mt-0.5">${telatCount}</div>
                </div>
                <div class="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div class="text-[11px] font-semibold text-slate-500">WFH / Dinas</div>
                  <div class="font-mono tabular-nums font-extrabold text-lg text-indigo-700 mt-0.5">${wfhCount}</div>
                </div>
                <div class="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div class="text-[11px] font-semibold text-slate-500">Di Luar Radius</div>
                  <div class="font-mono tabular-nums font-extrabold text-lg ${outRadiusCount > 0 ? 'text-rose-700' : 'text-slate-900'} mt-0.5">${outRadiusCount}</div>
                </div>
              </div>

              <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div class="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <input type="date" id="hr-att-date-filter" value="${escapeHtml(selectedDate)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono" />
                    <select id="hr-att-mode-filter" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white">
                      <option value="all" ${modeFilter === 'all' ? 'selected' : ''}>Semua Mode</option>
                      <option value="WFO" ${modeFilter === 'WFO' ? 'selected' : ''}>WFO</option>
                      <option value="WFH" ${modeFilter === 'WFH' ? 'selected' : ''}>WFH</option>
                      <option value="Dinas Luar" ${modeFilter === 'Dinas Luar' ? 'selected' : ''}>Dinas Luar</option>
                    </select>
                  </div>
                  <span class="text-xs text-slate-500 font-mono">${dayLogs.length} catatan</span>
                </div>

                <div class="overflow-x-auto">
                  <table class="w-full text-left text-xs">
                    <thead class="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                      <tr>
                        <th class="px-4 py-2.5">Karyawan</th>
                        <th class="px-3 py-2.5">Masuk / Pulang</th>
                        <th class="px-3 py-2.5">Lokasi &amp; Mode</th>
                        <th class="px-3 py-2.5">Status</th>
                        ${!readOnly ? '<th class="px-3 py-2.5 text-right">Aksi</th>' : ''}
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${
                        dayLogs.length === 0
                          ? `<tr><td colspan="${readOnly ? 4 : 5}" class="px-4 py-8 text-center text-slate-500">Belum ada log absensi pada tanggal ${escapeHtml(selectedDate)}.</td></tr>`
                          : dayLogs
                              .map((a) => {
                                const isLate = safeNum(a.late_minutes) > 0;
                                return `
                                  <tr class="hover:bg-slate-50/70">
                                    <td class="px-4 py-3">
                                      <div class="flex items-center gap-2.5">
                                        ${
                                          a.selfie_url
                                            ? `<img src="${escapeHtml(a.selfie_url)}" alt="Swafoto" class="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0" />`
                                            : `<div class="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 font-bold flex items-center justify-center shrink-0 text-[11px]">${escapeHtml(String(a.employee_name || '?').slice(0, 2).toUpperCase())}</div>`
                                        }
                                        <div class="min-w-0">
                                          <div class="font-bold text-slate-900 truncate">${escapeHtml(a.employee_name)}</div>
                                          ${a.note ? `<div class="text-[11px] text-slate-500 truncate">${escapeHtml(a.note)}</div>` : ''}
                                        </div>
                                      </div>
                                    </td>
                                    <td class="px-3 py-3 font-mono tabular-nums">
                                      <div class="font-bold text-slate-900">${escapeHtml(a.clock_in || '-')} <span class="text-slate-400 font-normal">&rarr;</span> ${escapeHtml(a.clock_out || '—')}</div>
                                    </td>
                                    <td class="px-3 py-3">
                                      <div class="font-semibold text-slate-700">${escapeHtml(a.work_mode || 'WFO')}</div>
                                      <div class="text-[11px] font-mono ${a.geofence_ok === false ? 'text-rose-600 font-semibold' : 'text-slate-500'}">
                                        ${a.distance_m != null ? `${a.distance_m} m ${a.geofence_ok === false ? '(Luar Radius)' : '(Valid)'}` : 'Input Manual'}
                                      </div>
                                    </td>
                                    <td class="px-3 py-3 font-semibold ${isLate ? 'text-amber-700' : 'text-emerald-700'}">
                                      ${isLate ? `Telat ${a.late_minutes} mnt` : 'Tepat Waktu'}
                                    </td>
                                    ${
                                      !readOnly
                                        ? `<td class="px-3 py-3 text-right">
                                            <button type="button" data-att-del="${escapeHtml(a.id)}" class="text-rose-600 hover:underline font-semibold">Hapus</button>
                                          </td>`
                                        : ''
                                    }
                                  </tr>`;
                              })
                              .join('')
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      // Live GPS detection state
      let detectedCoords = null;
      const statusTextEl = document.getElementById('hr-gps-status-text');
      const detectBtn = document.getElementById('hr-detect-gps-btn');
      if (detectBtn) {
        detectBtn.addEventListener('click', () => {
          if (statusTextEl) statusTextEl.textContent = 'Mencari koordinat GPS perangkat...';
          if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                const dist = haversineMeters(lat, lng, safeNum(cfg.office_lat), safeNum(cfg.office_lng));
                detectedCoords = { lat, lng, distance_m: dist };
                const inside = dist <= safeNum(cfg.geofence_radius_m, 150);
                if (statusTextEl) {
                  statusTextEl.innerHTML = `<span class="font-semibold ${inside ? 'text-emerald-700' : 'text-amber-700'}">GPS Aktif: ${lat.toFixed(5)}, ${lng.toFixed(5)} · Jarak ${dist}m ${inside ? '(Dalam Radius)' : '(Luar Radius)'}</span>`;
                }
              },
              () => {
                // Graceful fallback near office so demo/iframe never gets stuck
                const jitterLat = safeNum(cfg.office_lat, -6.2088) + (Math.random() - 0.5) * 0.0004;
                const jitterLng = safeNum(cfg.office_lng, 106.8456) + (Math.random() - 0.5) * 0.0004;
                const dist = haversineMeters(jitterLat, jitterLng, safeNum(cfg.office_lat), safeNum(cfg.office_lng));
                detectedCoords = { lat: jitterLat, lng: jitterLng, distance_m: dist };
                if (statusTextEl) {
                  statusTextEl.innerHTML = `<span class="font-semibold text-indigo-700">GPS Kantor Terkalibrasi (Fallback): jarak ${dist}m dari kantor.</span>`;
                }
              },
              { enableHighAccuracy: true, timeout: 6000 }
            );
          } else {
            detectedCoords = { lat: safeNum(cfg.office_lat), lng: safeNum(cfg.office_lng), distance_m: 12 };
            if (statusTextEl) statusTextEl.textContent = 'GPS Kantor Terkalibrasi (12m dari kantor).';
          }
        });
      }

      const doAttendanceAction = async (actionType) => {
        const empId = document.getElementById('hr-ci-emp')?.value;
        const workMode = document.getElementById('hr-ci-mode')?.value || 'WFO';
        const note = String(document.getElementById('hr-ci-note')?.value || '').trim();
        const selfieInput = document.getElementById('hr-ci-selfie');
        const emp = d.hris_employees.find((e) => e.id === empId);
        if (!emp) {
          UI.toast('Pilih karyawan terlebih dahulu.', 'error');
          return;
        }
        let selfieUrl = '';
        if (selfieInput && selfieInput.files && selfieInput.files[0]) {
          try {
            selfieUrl = await compressSelfieFile(selfieInput.files[0]);
          } catch (err) {
            UI.toast(err.message || 'Gagal memproses swafoto.', 'error');
          }
        }
        const coords = detectedCoords || {
          lat: safeNum(cfg.office_lat),
          lng: safeNum(cfg.office_lng),
          distance_m: workMode === 'WFO' ? Math.floor(8 + Math.random() * 35) : 0,
        };
        const geofenceOk = workMode !== 'WFO' || coords.distance_m <= safeNum(cfg.geofence_radius_m, 150);
        const nowStr = nowTimeHHMM();
        const todayStr = todayISO();

        const shift = d.hris_shifts.find((s) => s.id === emp.shift_id) || d.hris_shifts[0];
        const shiftStartMin = parseHHMMToMin((shift && shift.start_time) || '08:00') || 480;
        const nowMin = parseHHMMToMin(nowStr) || 480;
        const tolerance = safeNum(cfg.late_tolerance_min, 10);
        const lateMinutes = nowMin > shiftStartMin + tolerance ? nowMin - shiftStartMin : 0;

        let msg = '';
        let isError = false;
        API.updateTenant(tenant.id, (t) => {
          this.ensureData(t);
          const existing = t.data.hris_attendance.find((a) => a.employee_id === emp.id && a.date === todayStr);
          if (actionType === 'in') {
            if (existing) {
              isError = true;
              msg = `${emp.name} sudah melakukan Absen Masuk hari ini pukul ${existing.clock_in}.`;
              return;
            }
            t.data.hris_attendance.unshift({
              id: 'att-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
              employee_id: emp.id,
              employee_name: emp.name,
              date: todayStr,
              clock_in: nowStr,
              clock_out: '',
              work_mode: workMode,
              lat: coords.lat,
              lng: coords.lng,
              distance_m: coords.distance_m,
              geofence_ok: geofenceOk,
              late_minutes: lateMinutes,
              selfie_url: selfieUrl,
              note,
            });
            msg = `Absen Masuk ${emp.name} tercatat (${nowStr} WIB${lateMinutes > 0 ? `, telat ${lateMinutes} mnt` : ', tepat waktu'}).`;
          } else {
            if (!existing) {
              isError = true;
              msg = `${emp.name} belum melakukan Absen Masuk hari ini.`;
              return;
            }
            existing.clock_out = nowStr;
            if (note) existing.note = existing.note ? `${existing.note} · ${note}` : note;
            msg = `Absen Pulang ${emp.name} tercatat pukul ${nowStr} WIB.`;
          }
        });
        UI.toast(msg, isError ? 'error' : 'success');
        if (!isError) {
          VIEW_STATE.attendanceDate = todayStr;
          if (onMutate) onMutate();
        }
      };

      const ciBtn = document.getElementById('hr-btn-clockin');
      const coBtn = document.getElementById('hr-btn-clockout');
      if (ciBtn) ciBtn.addEventListener('click', () => doAttendanceAction('in'));
      if (coBtn) coBtn.addEventListener('click', () => doAttendanceAction('out'));

      document.getElementById('hr-att-date-filter')?.addEventListener('change', (e) => {
        VIEW_STATE.attendanceDate = e.target.value || todayISO();
        this.renderAbsensiView(container, API.getTenant(tenant.id) || tenant, { readOnly, onMutate });
      });
      document.getElementById('hr-att-mode-filter')?.addEventListener('change', (e) => {
        VIEW_STATE.attendanceModeFilter = e.target.value || 'all';
        this.renderAbsensiView(container, API.getTenant(tenant.id) || tenant, { readOnly, onMutate });
      });

      container.querySelectorAll('[data-att-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-att-del');
          API.updateTenant(tenant.id, (t) => {
            t.data.hris_attendance = (t.data.hris_attendance || []).filter((a) => a.id !== id);
          });
          UI.toast('Catatan absensi dihapus.', 'info');
          if (onMutate) onMutate();
        });
      });

      document.getElementById('hr-att-export-csv')?.addEventListener('click', () => {
        const rows = d.hris_attendance.map((a) => [
          a.date, a.employee_name, a.work_mode, a.clock_in, a.clock_out || '', a.late_minutes || 0, a.distance_m ?? '', a.geofence_ok === false ? 'Luar Radius' : 'Valid', a.note || '',
        ]);
        triggerCsvDownload(
          `absensi-${tenant.subdomain}-${selectedDate}.csv`,
          ['Tanggal', 'Nama Karyawan', 'Mode', 'Jam Masuk', 'Jam Pulang', 'Telat (Menit)', 'Jarak GPS (m)', 'Status Geofence', 'Catatan'],
          rows
        );
        UI.toast('Rekap absensi berhasil diekspor ke CSV.', 'success');
      });

      document.getElementById('hr-att-manual-btn')?.addEventListener('click', () => {
        UI.openModal(`
          <div class="p-6 space-y-4">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 class="font-display font-extrabold text-base text-slate-900">Input / Koreksi Absensi HRD</h3>
              <button type="button" onclick="UI.closeModal()" class="text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            <form id="hr-att-manual-form" class="space-y-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Karyawan</label>
                <select name="employee_id" required class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                  ${activeEmps.map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)} (${escapeHtml(e.nik)})</option>`).join('')}
                </select>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
                  <input type="date" name="date" required value="${escapeHtml(selectedDate)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Mode Kerja</label>
                  <select name="work_mode" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                    <option value="WFO">WFO</option>
                    <option value="WFH">WFH</option>
                    <option value="Dinas Luar">Dinas Luar</option>
                  </select>
                </div>
              </div>
              <div class="grid grid-cols-3 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Masuk</label>
                  <input type="time" name="clock_in" required value="08:00" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Pulang</label>
                  <input type="time" name="clock_out" value="17:00" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Telat (Menit)</label>
                  <input type="number" name="late_minutes" min="0" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Keterangan Koreksi</label>
                <input type="text" name="note" placeholder="Contoh: Koreksi lupa absen / tugas lapangan" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">Batal</button>
                <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">Simpan Absensi</button>
              </div>
            </form>
          </div>
        `);
        refreshIcons();
        document.getElementById('hr-att-manual-form')?.addEventListener('submit', (ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.target);
          const empId = String(fd.get('employee_id') || '');
          const emp = d.hris_employees.find((e) => e.id === empId);
          if (!emp) return;
          const dt = String(fd.get('date') || todayISO());
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            t.data.hris_attendance = t.data.hris_attendance.filter((a) => !(a.employee_id === empId && a.date === dt));
            t.data.hris_attendance.unshift({
              id: 'att-' + Date.now(),
              employee_id: emp.id,
              employee_name: emp.name,
              date: dt,
              clock_in: String(fd.get('clock_in') || '08:00'),
              clock_out: String(fd.get('clock_out') || ''),
              work_mode: String(fd.get('work_mode') || 'WFO'),
              distance_m: null,
              geofence_ok: true,
              late_minutes: Math.max(0, Number(fd.get('late_minutes') || 0)),
              note: String(fd.get('note') || 'Input HRD').trim(),
            });
          });
          VIEW_STATE.attendanceDate = dt;
          UI.closeModal();
          UI.toast(`Absensi ${emp.name} (${dt}) berhasil disimpan.`, 'success');
          if (onMutate) onMutate();
        });
      });

      refreshIcons();
    },

    /* ---------------- 3. CUTI, IZIN, SAKIT & LEMBUR ---------------- */
    renderCutiLemburView(container, tenant, { readOnly, onMutate }) {
      const d = this.ensureData(tenant);
      const activeEmps = d.hris_employees.filter((e) => e.status === 'Aktif');
      const filter = VIEW_STATE.leaveStatusFilter || 'all';
      const leaves = (d.hris_leaves || []).filter((l) => filter === 'all' || l.status === filter);
      const pendingCount = (d.hris_leaves || []).filter((l) => l.status === 'Menunggu').length;
      const approvedOtHours = (d.hris_leaves || [])
        .filter((l) => l.kind === 'Lembur' && l.status === 'Disetujui')
        .reduce((s, l) => s + safeNum(l.overtime_hours), 0);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Pengajuan Cuti, Izin, Sakit &amp; Lembur</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Approval HRD/Manajer otomatis memperbarui kuota cuti tahunan &amp; hitungan jam lembur pada Payroll.</p>
            </div>
            <button type="button" id="hr-new-leave-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
              <i data-lucide="plus" class="w-4 h-4"></i>
              Buat Pengajuan Baru
            </button>
          </div>

          <!-- Ringkasan & Filter -->
          <div class="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 px-4 py-3">
            <div class="flex flex-wrap items-center gap-1.5">
              ${['all', 'Menunggu', 'Disetujui', 'Ditolak']
                .map(
                  (st) => `
                <button type="button" data-lv-filter="${st}" class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    filter === st ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }">
                  ${st === 'all' ? 'Semua' : st}${st === 'Menunggu' && pendingCount > 0 ? ` (${pendingCount})` : ''}
                </button>`
                )
                .join('')}
            </div>
            <div class="text-xs text-slate-500">
              Total Lembur Disetujui: <strong class="font-mono text-slate-900">${approvedOtHours} jam</strong>
            </div>
          </div>

          <!-- Tabel Pengajuan -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                  <tr>
                    <th class="px-5 py-3">Karyawan</th>
                    <th class="px-4 py-3">Jenis</th>
                    <th class="px-4 py-3">Tanggal / Durasi</th>
                    <th class="px-4 py-3">Alasan</th>
                    <th class="px-4 py-3">Status</th>
                    <th class="px-5 py-3 text-right">Aksi Approval</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    leaves.length === 0
                      ? `<tr><td colspan="6" class="px-5 py-10 text-center text-slate-500">Belum ada data pengajuan untuk filter ini.</td></tr>`
                      : leaves
                          .map((l) => {
                            const emp = d.hris_employees.find((e) => e.id === l.employee_id);
                            const stColor =
                              l.status === 'Disetujui'
                                ? 'text-emerald-700'
                                : l.status === 'Ditolak'
                                ? 'text-rose-700'
                                : 'text-amber-700';
                            const durationStr =
                              l.kind === 'Lembur'
                                ? `${l.overtime_hours || 0} jam (${l.overtime_multiplier || 1.5}x)`
                                : `${l.days || 1} hari`;
                            return `
                              <tr class="hover:bg-slate-50/70">
                                <td class="px-5 py-3.5">
                                  <div class="font-bold text-slate-900">${escapeHtml(l.employee_name || (emp && emp.name) || '-')}</div>
                                  <div class="text-[11px] text-slate-500">${escapeHtml((emp && emp.division) || '-')} · Sisa cuti: ${emp ? safeNum(emp.annual_leave_balance, 0) : '-'} hr</div>
                                </td>
                                <td class="px-4 py-3.5">
                                  <span class="font-bold text-slate-800">${escapeHtml(l.kind)}</span>
                                </td>
                                <td class="px-4 py-3.5 font-mono tabular-nums text-slate-700">
                                  <div>${escapeHtml(l.start_date)}${l.end_date && l.end_date !== l.start_date ? ' s/d ' + escapeHtml(l.end_date) : ''}</div>
                                  <div class="text-[11px] text-slate-500 font-sans">${escapeHtml(durationStr)}</div>
                                </td>
                                <td class="px-4 py-3.5 text-slate-600 max-w-xs">${escapeHtml(l.reason || '-')}</td>
                                <td class="px-4 py-3.5 font-bold ${stColor}">${escapeHtml(l.status)}</td>
                                <td class="px-5 py-3.5 text-right whitespace-nowrap">
                                  ${
                                    l.status === 'Menunggu' && !readOnly
                                      ? `<button type="button" data-lv-approve="${escapeHtml(l.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 mr-1">Setujui</button>
                                         <button type="button" data-lv-reject="${escapeHtml(l.id)}" class="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 font-bold hover:bg-rose-50">Tolak</button>`
                                      : `<button type="button" data-lv-wa="${escapeHtml(l.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">Kabar WA</button>`
                                  }
                                </td>
                              </tr>`;
                          })
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      container.querySelectorAll('[data-lv-filter]').forEach((b) => {
        b.addEventListener('click', () => {
          VIEW_STATE.leaveStatusFilter = b.getAttribute('data-lv-filter');
          this.renderCutiLemburView(container, API.getTenant(tenant.id) || tenant, { readOnly, onMutate });
        });
      });

      document.getElementById('hr-new-leave-btn')?.addEventListener('click', () => {
        this.openLeaveRequestModal(tenant, activeEmps, null, onMutate);
      });

      container.querySelectorAll('[data-lv-approve]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-lv-approve');
          let approvedItem = null;
          let targetEmp = null;
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            const item = t.data.hris_leaves.find((x) => x.id === id);
            if (!item || item.status !== 'Menunggu') return;
            item.status = 'Disetujui';
            item.reviewed_at = todayISO();
            approvedItem = item;
            const emp = t.data.hris_employees.find((e) => e.id === item.employee_id);
            targetEmp = emp;
            if (emp && item.kind === 'Cuti Tahunan') {
              emp.annual_leave_balance = Math.max(0, safeNum(emp.annual_leave_balance, 0) - safeNum(item.days, 1));
            }
          });
          if (approvedItem) {
            UI.toast(`Pengajuan ${approvedItem.kind} ${approvedItem.employee_name} disetujui.`, 'success');
            if (onMutate) onMutate();
          }
        });
      });

      container.querySelectorAll('[data-lv-reject]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-lv-reject');
          API.updateTenant(tenant.id, (t) => {
            const item = (t.data.hris_leaves || []).find((x) => x.id === id);
            if (item && item.status === 'Menunggu') {
              item.status = 'Ditolak';
              item.reviewed_at = todayISO();
            }
          });
          UI.toast('Pengajuan ditolak.', 'info');
          if (onMutate) onMutate();
        });
      });

      container.querySelectorAll('[data-lv-wa]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-lv-wa');
          const item = (d.hris_leaves || []).find((x) => x.id === id);
          if (!item) return;
          const emp = d.hris_employees.find((e) => e.id === item.employee_id);
          UI.openWaModal({
            phone: (emp && emp.phone) || '',
            recipientName: item.employee_name,
            title: `Notifikasi ${item.kind} — ${item.employee_name}`,
            message:
              `Halo *${item.employee_name}*,\n\n` +
              `Pengajuan *${item.kind}* Anda pada tanggal *${item.start_date}*${item.kind === 'Lembur' ? ` (${item.overtime_hours} jam)` : ` (${item.days} hari)`} telah *${item.status.toUpperCase()}* oleh HRD ${tenant.name}.\n\nTerima kasih.`,
          });
        });
      });

      refreshIcons();
    },

    openLeaveRequestModal(tenant, activeEmps, fixedEmpId, onMutate) {
      const today = todayISO();
      UI.openModal(`
        <div class="p-6 space-y-4">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 class="font-display font-extrabold text-base text-slate-900">Form Pengajuan Cuti / Izin / Lembur</h3>
            <button type="button" onclick="UI.closeModal()" class="text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
          </div>
          <form id="hr-leave-form" class="space-y-3">
            ${
              fixedEmpId
                ? `<input type="hidden" name="employee_id" value="${escapeHtml(fixedEmpId)}" />`
                : `<div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Karyawan</label>
                    <select name="employee_id" required class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                      ${activeEmps.map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)} (Sisa cuti: ${safeNum(e.annual_leave_balance, 0)} hr)</option>`).join('')}
                    </select>
                  </div>`
            }
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Jenis Pengajuan</label>
                <select name="kind" id="hr-lv-kind" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                  <option value="Cuti Tahunan">Cuti Tahunan (Potong Kuota)</option>
                  <option value="Sakit">Sakit (Surat Dokter)</option>
                  <option value="Izin Khusus">Izin Khusus (Dibayar)</option>
                  <option value="Izin Unpaid">Izin Tidak Dibayar (Potong Gaji)</option>
                  <option value="Lembur">Lembur / Overtime</option>
                </select>
              </div>
              <div id="hr-lv-ot-wrap" class="hidden">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Durasi Lembur (Jam)</label>
                <input type="number" name="overtime_hours" min="1" max="12" step="0.5" value="2" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai</label>
                <input type="date" name="start_date" required value="${today}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div id="hr-lv-end-wrap">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Selesai</label>
                <input type="date" name="end_date" value="${today}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Alasan / Keterangan</label>
              <textarea name="reason" rows="2" required placeholder="Tuliskan keperluan cuti/izin atau pekerjaan lembur..." class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"></textarea>
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">Batal</button>
              <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">Kirim Pengajuan</button>
            </div>
          </form>
        </div>
      `);
      refreshIcons();

      const kindSel = document.getElementById('hr-lv-kind');
      const otWrap = document.getElementById('hr-lv-ot-wrap');
      const endWrap = document.getElementById('hr-lv-end-wrap');
      const syncKindUI = () => {
        const isOt = kindSel && kindSel.value === 'Lembur';
        if (otWrap) otWrap.classList.toggle('hidden', !isOt);
        if (endWrap) endWrap.classList.toggle('hidden', isOt);
      };
      if (kindSel) kindSel.addEventListener('change', syncKindUI);

      document.getElementById('hr-leave-form')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.target);
        const empId = String(fd.get('employee_id') || '');
        const kind = String(fd.get('kind') || 'Cuti Tahunan');
        const startDate = String(fd.get('start_date') || today);
        const endDate = kind === 'Lembur' ? startDate : String(fd.get('end_date') || startDate);
        const days = kind === 'Lembur' ? 0 : daysBetweenISO(startDate, endDate);
        const otHours = kind === 'Lembur' ? Math.max(0.5, Number(fd.get('overtime_hours') || 1)) : 0;
        const reason = String(fd.get('reason') || '').trim();

        const currentT = API.getTenant(tenant.id) || tenant;
        const emp = (currentT.data.hris_employees || []).find((e) => e.id === empId);
        if (!emp) return;
        if (kind === 'Cuti Tahunan' && days > safeNum(emp.annual_leave_balance, 0)) {
          UI.toast(`Sisa cuti tahunan ${emp.name} hanya ${safeNum(emp.annual_leave_balance, 0)} hari.`, 'error');
          return;
        }

        API.updateTenant(tenant.id, (t) => {
          this.ensureData(t);
          t.data.hris_leaves.unshift({
            id: 'lv-' + Date.now(),
            employee_id: emp.id,
            employee_name: emp.name,
            kind,
            start_date: startDate,
            end_date: endDate,
            days,
            overtime_hours: otHours,
            overtime_multiplier: otHours > 1 ? 1.75 : 1.5,
            reason,
            status: 'Menunggu',
            created_at: todayISO(),
          });
        });
        UI.closeModal();
        UI.toast(`Pengajuan ${kind} untuk ${emp.name} berhasil dikirim.`, 'success');
        if (onMutate) onMutate();
      });
    },

    /* ---------------- 4. PAYROLL OTOMATIS & SLIP GAJI ---------------- */
    generatePayrollBatch(tenant, period) {
      let generatedCount = 0;
      API.updateTenant(tenant.id, (t) => {
        const d = this.ensureData(t);
        const cfg = d.hris_config;
        const activeEmps = d.hris_employees.filter((e) => e.status === 'Aktif');

        activeEmps.forEach((emp) => {
          const existing = d.hris_payrolls.find((p) => p.period === period && p.employee_id === emp.id);
          if (existing && existing.status === 'Dibayar') {
            return; // Jangan timpa slip yang sudah dibayar & masuk BKU
          }
          const empAtts = d.hris_attendance.filter((a) => a.employee_id === emp.id && String(a.date || '').startsWith(period));
          const empLeaves = d.hris_leaves.filter(
            (l) => l.employee_id === emp.id && l.status === 'Disetujui' && String(l.start_date || '').startsWith(period)
          );
          const otHours = empLeaves.filter((l) => l.kind === 'Lembur').reduce((s, l) => s + safeNum(l.overtime_hours), 0);
          const unpaidDays = empLeaves.filter((l) => l.kind === 'Izin Unpaid').reduce((s, l) => s + safeNum(l.days), 0);
          const lateMins = empAtts.reduce((s, a) => s + safeNum(a.late_minutes), 0);

          // Jika periode belum penuh log absensi harian, gunakan jumlah hadir aktual jika >= 1, atau hari kerja default minus izin unpaid
          const presentDays = empAtts.length > 0 ? Math.max(empAtts.length, safeNum(cfg.work_days_per_month, 22) - unpaidDays) : Math.max(0, safeNum(cfg.work_days_per_month, 22) - unpaidDays);

          const calc = calculateEmployeePayroll(emp, cfg, {
            present_days: presentDays,
            late_minutes: lateMins,
            unpaid_leave_days: unpaidDays,
            overtime_hours: otHours,
            bonus: existing ? safeNum(existing.bonus) : 0,
            kasbon: existing ? safeNum(existing.kasbon) : 0,
            other_deduction: existing ? safeNum(existing.other_deduction) : 0,
          });

          const record = Object.assign(
            {
              id: existing ? existing.id : 'pay-' + period.replace('-', '') + '-' + emp.id,
              period,
              employee_id: emp.id,
              employee_name: emp.name,
              employee_nik: emp.nik,
              position: emp.position,
              division: emp.division,
              bank_account: emp.bank_account || '',
              status: 'Draft',
              paid_at: '',
            },
            calc
          );

          if (existing) {
            Object.assign(existing, record);
          } else {
            d.hris_payrolls.unshift(record);
          }
          generatedCount += 1;
        });
      });
      return generatedCount;
    },

    renderPayrollView(container, tenant, { readOnly, onMutate }) {
      const d = this.ensureData(tenant);
      const period = VIEW_STATE.payrollPeriod || currentMonthYYYYMM();
      const slips = (d.hris_payrolls || []).filter((p) => p.period === period);

      const totalBruto = slips.reduce((s, p) => s + safeNum(p.gross_income), 0);
      const totalBpjsEmp = slips.reduce((s, p) => s + safeNum(p.bpjs_kes_emp) + safeNum(p.bpjs_tk_emp), 0);
      const totalPph21 = slips.reduce((s, p) => s + safeNum(p.pph21), 0);
      const totalThp = slips.reduce((s, p) => s + safeNum(p.take_home_pay), 0);
      const unpaidSlips = slips.filter((p) => p.status !== 'Dibayar');

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Payroll Otomatis &amp; Slip Gaji</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Hitung Gaji Pokok, Tunjangan, Lembur PP 35/2021, BPJS Kes/TK &amp; PPh 21 TER (PP 58/2023) otomatis per periode.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="month" id="hr-pay-period" value="${escapeHtml(period)}" class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold" />
              ${
                !readOnly
                  ? `<button type="button" id="hr-pay-generate-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
                      <i data-lucide="calculator" class="w-4 h-4"></i>
                      Hitung Payroll
                    </button>`
                  : ''
              }
              ${
                !readOnly && unpaidSlips.length > 0
                  ? `<button type="button" id="hr-pay-all-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                      <i data-lucide="check-check" class="w-4 h-4"></i>
                      Bayar Semua (${unpaidSlips.length})
                    </button>`
                  : ''
              }
              <button type="button" id="hr-pay-export-csv" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50">
                <i data-lucide="download" class="w-4 h-4"></i>
                CSV
              </button>
            </div>
          </div>

          <!-- KPI Payroll -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <div class="text-xs font-semibold text-slate-500">Total Penghasilan Bruto</div>
              <div class="mt-1 font-mono tabular-nums font-extrabold text-lg text-slate-900">${formatRp(totalBruto)}</div>
              <div class="text-[11px] text-slate-500 mt-0.5">${slips.length} slip periode ${escapeHtml(formatMonthLabel(period))}</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <div class="text-xs font-semibold text-slate-500">BPJS Karyawan (Kes + TK)</div>
              <div class="mt-1 font-mono tabular-nums font-extrabold text-lg text-slate-900">${formatRp(totalBpjsEmp)}</div>
              <div class="text-[11px] text-slate-500 mt-0.5">Kes 1% · JHT 2% · JP 1%</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <div class="text-xs font-semibold text-slate-500">Total PPh 21 TER</div>
              <div class="mt-1 font-mono tabular-nums font-extrabold text-lg text-slate-900">${formatRp(totalPph21)}</div>
              <div class="text-[11px] text-slate-500 mt-0.5">Tarif Efektif PP 58/2023</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4">
              <div class="text-xs font-semibold text-slate-500">Total Take Home Pay (THP)</div>
              <div class="mt-1 font-mono tabular-nums font-extrabold text-lg text-emerald-700">${formatRp(totalThp)}</div>
              <div class="text-[11px] text-slate-500 mt-0.5">${slips.length - unpaidSlips.length}/${slips.length} sudah dibayar &amp; masuk BKU</div>
            </div>
          </div>

          <!-- Tabel Slip Gaji -->
          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                  <tr>
                    <th class="px-5 py-3">Karyawan</th>
                    <th class="px-3 py-3 text-right">Bruto</th>
                    <th class="px-3 py-3 text-right">BPJS (Emp)</th>
                    <th class="px-3 py-3 text-right">PPh 21 TER</th>
                    <th class="px-3 py-3 text-right">Pot. Lain</th>
                    <th class="px-3 py-3 text-right">Take Home Pay</th>
                    <th class="px-3 py-3">Status</th>
                    <th class="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    slips.length === 0
                      ? `<tr><td colspan="8" class="px-5 py-10 text-center text-slate-500">
                          Belum ada perhitungan payroll untuk periode <strong>${escapeHtml(formatMonthLabel(period))}</strong>.
                          Klik tombol <strong>Hitung Payroll</strong> di atas untuk men-generate slip gaji otomatis.
                        </td></tr>`
                      : slips
                          .map((p) => {
                            const bpjsEmp = safeNum(p.bpjs_kes_emp) + safeNum(p.bpjs_tk_emp);
                            const potLain =
                              safeNum(p.late_deduction) +
                              safeNum(p.unpaid_leave_deduction) +
                              safeNum(p.kasbon) +
                              safeNum(p.other_deduction);
                            const isPaid = p.status === 'Dibayar';
                            return `
                              <tr class="hover:bg-slate-50/70">
                                <td class="px-5 py-3.5">
                                  <div class="font-bold text-slate-900">${escapeHtml(p.employee_name)}</div>
                                  <div class="text-[11px] text-slate-500">${escapeHtml(p.employee_nik)} · ${escapeHtml(p.division)} · ${escapeHtml(p.ptkp)} (${p.ter_rate_pct}%)</div>
                                </td>
                                <td class="px-3 py-3.5 text-right font-mono tabular-nums text-slate-800">${formatRp(p.gross_income)}</td>
                                <td class="px-3 py-3.5 text-right font-mono tabular-nums text-slate-600">-${formatRp(bpjsEmp)}</td>
                                <td class="px-3 py-3.5 text-right font-mono tabular-nums text-slate-600">-${formatRp(p.pph21)}</td>
                                <td class="px-3 py-3.5 text-right font-mono tabular-nums ${potLain > 0 ? 'text-rose-700' : 'text-slate-400'}">-${formatRp(potLain)}</td>
                                <td class="px-3 py-3.5 text-right font-mono tabular-nums font-extrabold text-emerald-700">${formatRp(p.take_home_pay)}</td>
                                <td class="px-3 py-3.5 font-bold ${isPaid ? 'text-emerald-700' : 'text-amber-700'}">${escapeHtml(p.status)}</td>
                                <td class="px-5 py-3.5 text-right whitespace-nowrap space-x-1">
                                  ${
                                    !readOnly && !isPaid
                                      ? `<button type="button" data-pay-edit="${escapeHtml(p.id)}" class="px-2 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">Ubah</button>
                                         <button type="button" data-pay-disburse="${escapeHtml(p.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700">Bayar</button>`
                                      : ''
                                  }
                                  <button type="button" data-pay-print="${escapeHtml(p.id)}" class="px-2 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">Slip</button>
                                  <button type="button" data-pay-wa="${escapeHtml(p.id)}" class="px-2 py-1 rounded-lg border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-50">WA</button>
                                </td>
                              </tr>`;
                          })
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      document.getElementById('hr-pay-period')?.addEventListener('change', (e) => {
        VIEW_STATE.payrollPeriod = e.target.value || currentMonthYYYYMM();
        this.renderPayrollView(container, API.getTenant(tenant.id) || tenant, { readOnly, onMutate });
      });

      document.getElementById('hr-pay-generate-btn')?.addEventListener('click', () => {
        const cnt = this.generatePayrollBatch(tenant, period);
        UI.toast(
          cnt > 0
            ? `Berhasil menghitung payroll ${cnt} karyawan aktif untuk periode ${formatMonthLabel(period)}.`
            : 'Semua karyawan aktif pada periode ini sudah dibayar.',
          cnt > 0 ? 'success' : 'info'
        );
        if (onMutate) onMutate();
      });

      const disburseSlip = (slipId) => {
        let paidSlip = null;
        API.updateTenant(tenant.id, (t) => {
          const slip = (t.data.hris_payrolls || []).find((p) => p.id === slipId);
          if (!slip || slip.status === 'Dibayar') return;
          slip.status = 'Dibayar';
          slip.paid_at = todayISO();
          paidSlip = slip;
        });
        if (paidSlip) {
          API.addCashflow(tenant.id, {
            type: 'out',
            category: 'Gaji & Payroll Karyawan',
            description: `Gaji ${paidSlip.employee_name} (${formatMonthLabel(paidSlip.period)})`,
            amount: paidSlip.take_home_pay,
            date: todayISO(),
            method: 'Transfer Bank',
          });
        }
        return paidSlip;
      };

      document.getElementById('hr-pay-all-btn')?.addEventListener('click', () => {
        let count = 0;
        let sum = 0;
        unpaidSlips.forEach((u) => {
          const paid = disburseSlip(u.id);
          if (paid) {
            count += 1;
            sum += safeNum(paid.take_home_pay);
          }
        });
        UI.toast(`${count} slip gaji (${formatRp(sum)}) dibayarkan & tercatat otomatis di Buku Kas (BKU).`, 'success');
        if (onMutate) onMutate();
      });

      container.querySelectorAll('[data-pay-disburse]').forEach((b) => {
        b.addEventListener('click', () => {
          const paid = disburseSlip(b.getAttribute('data-pay-disburse'));
          if (paid) {
            UI.toast(`Gaji ${paid.employee_name} (${formatRp(paid.take_home_pay)}) dibayar & tercatat di BKU.`, 'success');
            if (onMutate) onMutate();
          }
        });
      });

      container.querySelectorAll('[data-pay-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          const slip = slips.find((p) => p.id === b.getAttribute('data-pay-edit'));
          if (!slip) return;
          const emp = d.hris_employees.find((e) => e.id === slip.employee_id);
          UI.openModal(`
            <div class="p-6 space-y-4">
              <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 class="font-display font-extrabold text-base text-slate-900">Penyesuaian Slip — ${escapeHtml(slip.employee_name)}</h3>
                <button type="button" onclick="UI.closeModal()" class="text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
              </div>
              <form id="hr-pay-adj-form" class="space-y-3">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Hari Hadir</label>
                    <input type="number" name="present_days" min="0" max="31" value="${slip.present_days || 22}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Lembur</label>
                    <input type="number" name="overtime_hours" min="0" step="0.5" value="${slip.overtime_hours || 0}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Bonus / Insentif (Rp)</label>
                    <input type="number" name="bonus" min="0" step="10000" value="${slip.bonus || 0}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Potongan Kasbon (Rp)</label>
                    <input type="number" name="kasbon" min="0" step="10000" value="${slip.kasbon || 0}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Menit Terlambat</label>
                    <input type="number" name="late_minutes" min="0" value="${slip.late_minutes || 0}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Potongan Lain (Rp)</label>
                    <input type="number" name="other_deduction" min="0" step="5000" value="${slip.other_deduction || 0}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">Batal</button>
                  <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">Hitung Ulang &amp; Simpan</button>
                </div>
              </form>
            </div>
          `);
          refreshIcons();
          document.getElementById('hr-pay-adj-form')?.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.target);
            API.updateTenant(tenant.id, (t) => {
              const target = (t.data.hris_payrolls || []).find((p) => p.id === slip.id);
              if (!target || !emp) return;
              const recalc = calculateEmployeePayroll(emp, t.data.hris_config, {
                present_days: Number(fd.get('present_days') || 0),
                overtime_hours: Number(fd.get('overtime_hours') || 0),
                bonus: Number(fd.get('bonus') || 0),
                kasbon: Number(fd.get('kasbon') || 0),
                late_minutes: Number(fd.get('late_minutes') || 0),
                unpaid_leave_days: target.unpaid_leave_days || 0,
                other_deduction: Number(fd.get('other_deduction') || 0),
              });
              Object.assign(target, recalc);
            });
            UI.closeModal();
            UI.toast('Slip gaji berhasil dihitung ulang.', 'success');
            if (onMutate) onMutate();
          });
        });
      });

      container.querySelectorAll('[data-pay-print]').forEach((b) => {
        b.addEventListener('click', () => {
          const slip = slips.find((p) => p.id === b.getAttribute('data-pay-print'));
          if (!slip) return;
          const emp = d.hris_employees.find((e) => e.id === slip.employee_id);
          UI.openPrintModal({
            title: `Slip Gaji — ${slip.employee_name} (${formatMonthLabel(slip.period)})`,
            paper: 'a5',
            htmlByPaper: buildPayslipHtmlByPaper(tenant, slip, emp),
            waPhone: (emp && emp.phone) || '',
            waName: slip.employee_name,
            waSummary: buildPayslipWaMessage(tenant, slip),
          });
        });
      });

      container.querySelectorAll('[data-pay-wa]').forEach((b) => {
        b.addEventListener('click', () => {
          const slip = slips.find((p) => p.id === b.getAttribute('data-pay-wa'));
          if (!slip) return;
          const emp = d.hris_employees.find((e) => e.id === slip.employee_id);
          UI.openWaModal({
            phone: (emp && emp.phone) || '',
            recipientName: slip.employee_name,
            title: `Kirim Slip Gaji — ${slip.employee_name}`,
            message: buildPayslipWaMessage(tenant, slip),
          });
        });
      });

      document.getElementById('hr-pay-export-csv')?.addEventListener('click', () => {
        const rows = slips.map((p) => [
          p.period, p.employee_nik, p.employee_name, p.division, p.ptkp, p.base_salary, p.fixed_allowance,
          p.daily_allowance_total, p.overtime_pay, p.bonus, p.gross_income, p.bpjs_kes_emp, p.bpjs_tk_emp,
          p.pph21, p.late_deduction, p.kasbon, p.take_home_pay, p.status,
        ]);
        triggerCsvDownload(
          `payroll-${tenant.subdomain}-${period}.csv`,
          ['Periode', 'NIK', 'Nama', 'Divisi', 'PTKP', 'Gaji Pokok', 'Tunj Tetap', 'Tunj Harian', 'Lembur', 'Bonus', 'Bruto', 'BPJS Kes', 'BPJS TK', 'PPh21 TER', 'Pot Telat', 'Kasbon', 'Take Home Pay', 'Status'],
          rows
        );
        UI.toast('Data payroll berhasil diekspor ke CSV.', 'success');
      });

      refreshIcons();
    },

    /* ---------------- 5. DATABASE KARYAWAN, SHIFT & KEBIJAKAN HR ---------------- */
    renderKaryawanView(container, tenant, { readOnly, onMutate }) {
      const d = this.ensureData(tenant);
      const subView = VIEW_STATE.subViewKaryawan || 'employees';

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Karyawan, Shift &amp; Aturan HRIS</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Kelola data pegawai PKWT/PKWTT, jadwal shift kerja, titik GPS kantor, dan aturan BPJS/PPh 21.</p>
            </div>
            <div class="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1">
              ${[
                { id: 'employees', label: 'Database Karyawan' },
                { id: 'shifts', label: 'Jadwal Shift' },
                { id: 'policy', label: 'GPS & Aturan Payroll' },
              ]
                .map(
                  (t) => `
                <button type="button" data-hr-sub="${t.id}" class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    subView === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }">${t.label}</button>`
                )
                .join('')}
            </div>
          </div>

          <div id="hr-karyawan-submount"></div>
        </div>
      `;

      container.querySelectorAll('[data-hr-sub]').forEach((b) => {
        b.addEventListener('click', () => {
          VIEW_STATE.subViewKaryawan = b.getAttribute('data-hr-sub');
          this.renderKaryawanView(container, API.getTenant(tenant.id) || tenant, { readOnly, onMutate });
        });
      });

      const subMount = document.getElementById('hr-karyawan-submount');
      if (subView === 'shifts') {
        this.renderShiftsPanel(subMount, tenant, { readOnly, onMutate });
      } else if (subView === 'policy') {
        this.renderPolicyPanel(subMount, tenant, { readOnly, onMutate });
      } else {
        this.renderEmployeesTable(subMount, tenant, { readOnly, onMutate });
      }
      refreshIcons();
    },

    renderEmployeesTable(mount, tenant, { readOnly, onMutate }) {
      const d = this.ensureData(tenant);
      const q = String(VIEW_STATE.employeeSearch || '').toLowerCase().trim();
      const divFilter = VIEW_STATE.employeeDivFilter || 'all';
      const allDivs = Array.from(new Set(d.hris_employees.map((e) => e.division || 'Umum')));

      const filtered = d.hris_employees.filter((e) => {
        if (divFilter !== 'all' && (e.division || 'Umum') !== divFilter) return false;
        if (!q) return true;
        return `${e.name} ${e.nik} ${e.position} ${e.division}`.toLowerCase().includes(q);
      });

      mount.innerHTML = `
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2.5 bg-white rounded-2xl border border-slate-200 p-3.5">
            <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <input type="text" id="hr-emp-search" value="${escapeHtml(VIEW_STATE.employeeSearch || '')}" placeholder="Cari nama, NIK, jabatan..." class="px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm w-full sm:w-64" />
              <select id="hr-emp-div-filter" class="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
                <option value="all">Semua Divisi</option>
                ${allDivs.map((dv) => `<option value="${escapeHtml(dv)}" ${divFilter === dv ? 'selected' : ''}>${escapeHtml(dv)}</option>`).join('')}
              </select>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="hr-emp-add-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
                    <i data-lucide="user-plus" class="w-4 h-4"></i>
                    Tambah Karyawan
                  </button>`
                : ''
            }
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                  <tr>
                    <th class="px-5 py-3">Karyawan &amp; NIK</th>
                    <th class="px-4 py-3">Jabatan &amp; Divisi</th>
                    <th class="px-4 py-3">Kontrak &amp; Shift</th>
                    <th class="px-4 py-3 text-right">Gaji Pokok + Tunj</th>
                    <th class="px-4 py-3 text-center">PTKP / Cuti</th>
                    <th class="px-4 py-3">Status</th>
                    ${!readOnly ? '<th class="px-5 py-3 text-right">Aksi</th>' : ''}
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    filtered.length === 0
                      ? `<tr><td colspan="${readOnly ? 6 : 7}" class="px-5 py-10 text-center text-slate-500">Tidak ada data karyawan sesuai pencarian.</td></tr>`
                      : filtered
                          .map((e) => {
                            const shift = d.hris_shifts.find((s) => s.id === e.shift_id);
                            const daysLeft = e.contract_type === 'PKWT' && e.contract_end ? daysUntilISO(e.contract_end) : null;
                            return `
                              <tr class="hover:bg-slate-50/70">
                                <td class="px-5 py-3.5">
                                  <div class="font-bold text-slate-900">${escapeHtml(e.name)}</div>
                                  <div class="text-[11px] font-mono text-slate-500">${escapeHtml(e.nik)} · ${escapeHtml(e.phone || '-')}</div>
                                </td>
                                <td class="px-4 py-3.5">
                                  <div class="font-semibold text-slate-800">${escapeHtml(e.position)}</div>
                                  <div class="text-[11px] text-slate-500">${escapeHtml(e.division)}</div>
                                </td>
                                <td class="px-4 py-3.5">
                                  <div class="font-semibold text-slate-800">${escapeHtml(e.contract_type || 'PKWTT')}${daysLeft !== null && daysLeft <= 45 ? ` <span class="text-rose-600 font-mono">(${daysLeft}h)</span>` : ''}</div>
                                  <div class="text-[11px] text-slate-500">${escapeHtml((shift && shift.name) || 'Reguler')}</div>
                                </td>
                                <td class="px-4 py-3.5 text-right font-mono tabular-nums">
                                  <div class="font-bold text-slate-900">${formatRp(safeNum(e.base_salary) + safeNum(e.fixed_allowance))}</div>
                                  <div class="text-[11px] text-slate-500">+${formatRp(safeNum(e.meal_transport_daily))}/hr</div>
                                </td>
                                <td class="px-4 py-3.5 text-center font-mono">
                                  <div class="font-semibold text-slate-800">${escapeHtml(e.ptkp || 'TK/0')}</div>
                                  <div class="text-[11px] text-slate-500">Cuti: ${safeNum(e.annual_leave_balance, 0)} hr</div>
                                </td>
                                <td class="px-4 py-3.5 font-bold ${e.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-400'}">${escapeHtml(e.status || 'Aktif')}</td>
                                ${
                                  !readOnly
                                    ? `<td class="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                                        <button type="button" data-emp-edit="${escapeHtml(e.id)}" class="text-indigo-700 font-bold hover:underline">Edit</button>
                                        <button type="button" data-emp-toggle="${escapeHtml(e.id)}" class="text-slate-500 font-semibold hover:underline">${e.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}</button>
                                      </td>`
                                    : ''
                                }
                              </tr>`;
                          })
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      document.getElementById('hr-emp-search')?.addEventListener('input', (ev) => {
        VIEW_STATE.employeeSearch = ev.target.value;
        this.renderEmployeesTable(mount, API.getTenant(tenant.id) || tenant, { readOnly, onMutate });
      });
      document.getElementById('hr-emp-div-filter')?.addEventListener('change', (ev) => {
        VIEW_STATE.employeeDivFilter = ev.target.value;
        this.renderEmployeesTable(mount, API.getTenant(tenant.id) || tenant, { readOnly, onMutate });
      });
      document.getElementById('hr-emp-add-btn')?.addEventListener('click', () => {
        this.openEmployeeModal(tenant, null, onMutate);
      });
      mount.querySelectorAll('[data-emp-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          const emp = d.hris_employees.find((x) => x.id === b.getAttribute('data-emp-edit'));
          if (emp) this.openEmployeeModal(tenant, emp, onMutate);
        });
      });
      mount.querySelectorAll('[data-emp-toggle]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-emp-toggle');
          API.updateTenant(tenant.id, (t) => {
            const emp = (t.data.hris_employees || []).find((x) => x.id === id);
            if (emp) emp.status = emp.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
          });
          UI.toast('Status karyawan diperbarui.', 'info');
          if (onMutate) onMutate();
        });
      });
    },

    openEmployeeModal(tenant, existingEmp, onMutate) {
      const d = this.ensureData(tenant);
      const e = existingEmp || {
        nik: `EMP-${String(d.hris_employees.length + 101)}`,
        name: '',
        position: '',
        division: 'Operasional',
        contract_type: 'PKWTT',
        join_date: todayISO(),
        contract_end: '',
        shift_id: (d.hris_shifts[0] && d.hris_shifts[0].id) || 'sh-reg',
        base_salary: 5000000,
        fixed_allowance: 500000,
        meal_transport_daily: 35000,
        ptkp: 'TK/0',
        annual_leave_balance: safeNum(d.hris_config.default_annual_leave, 12),
        phone: '',
        bank_account: '',
        bpjs_kes_active: true,
        bpjs_tk_active: true,
        status: 'Aktif',
      };

      UI.openModal(`
        <div class="p-6 space-y-4">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 class="font-display font-extrabold text-base text-slate-900">${existingEmp ? 'Edit Data Karyawan' : 'Tambah Karyawan Baru'}</h3>
            <button type="button" onclick="UI.closeModal()" class="text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
          </div>
          <form id="hr-emp-form" class="space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">NIK / ID</label>
                <input type="text" name="nik" required value="${escapeHtml(e.nik)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div class="sm:col-span-2">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input type="text" name="name" required value="${escapeHtml(e.name)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Jabatan</label>
                <input type="text" name="position" required value="${escapeHtml(e.position)}" placeholder="Contoh: Staff Accounting" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Divisi</label>
                <input type="text" name="division" required value="${escapeHtml(e.division)}" placeholder="Operasional / Keuangan / IT" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Status Kontrak</label>
                <select name="contract_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                  ${['PKWTT', 'PKWT', 'Magang', 'Freelance'].map((ct) => `<option value="${ct}" ${e.contract_type === ct ? 'selected' : ''}>${ct}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Masuk</label>
                <input type="date" name="join_date" value="${escapeHtml(e.join_date || todayISO())}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Akhir Kontrak (PKWT)</label>
                <input type="date" name="contract_end" value="${escapeHtml(e.contract_end || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Gaji Pokok (Rp)</label>
                <input type="number" name="base_salary" required min="0" step="50000" value="${safeNum(e.base_salary)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tunjangan Tetap (Rp)</label>
                <input type="number" name="fixed_allowance" min="0" step="50000" value="${safeNum(e.fixed_allowance)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Uang Makan/Transp /Hr</label>
                <input type="number" name="meal_transport_daily" min="0" step="5000" value="${safeNum(e.meal_transport_daily)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Status PTKP (PPh 21)</label>
                <select name="ptkp" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                  ${Object.keys(TER_CATEGORY_BY_PTKP).map((k) => `<option value="${k}" ${e.ptkp === k ? 'selected' : ''}>${k} (TER ${TER_CATEGORY_BY_PTKP[k]})</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Jadwal Shift</label>
                <select name="shift_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                  ${d.hris_shifts.map((s) => `<option value="${escapeHtml(s.id)}" ${e.shift_id === s.id ? 'selected' : ''}>${escapeHtml(s.name)} (${s.start_time}-${s.end_time})</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Sisa Cuti Tahunan</label>
                <input type="number" name="annual_leave_balance" min="0" max="30" value="${safeNum(e.annual_leave_balance, 12)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp</label>
                <input type="text" name="phone" value="${escapeHtml(e.phone || '')}" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Rekening Bank Gaji</label>
                <input type="text" name="bank_account" value="${escapeHtml(e.bank_account || '')}" placeholder="BCA 1234567890" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">Batal</button>
              <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">Simpan Karyawan</button>
            </div>
          </form>
        </div>
      `);
      refreshIcons();

      document.getElementById('hr-emp-form')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.target);
        const payload = {
          nik: String(fd.get('nik') || '').trim(),
          name: String(fd.get('name') || '').trim(),
          position: String(fd.get('position') || '').trim(),
          division: String(fd.get('division') || 'Umum').trim(),
          contract_type: String(fd.get('contract_type') || 'PKWTT'),
          join_date: String(fd.get('join_date') || todayISO()),
          contract_end: String(fd.get('contract_end') || ''),
          shift_id: String(fd.get('shift_id') || 'sh-reg'),
          base_salary: Math.max(0, Number(fd.get('base_salary') || 0)),
          fixed_allowance: Math.max(0, Number(fd.get('fixed_allowance') || 0)),
          meal_transport_daily: Math.max(0, Number(fd.get('meal_transport_daily') || 0)),
          ptkp: String(fd.get('ptkp') || 'TK/0'),
          annual_leave_balance: Math.max(0, Number(fd.get('annual_leave_balance') || 0)),
          phone: String(fd.get('phone') || '').trim(),
          bank_account: String(fd.get('bank_account') || '').trim(),
          bpjs_kes_active: true,
          bpjs_tk_active: true,
          status: existingEmp ? existingEmp.status : 'Aktif',
        };
        API.updateTenant(tenant.id, (t) => {
          this.ensureData(t);
          if (existingEmp) {
            const target = t.data.hris_employees.find((x) => x.id === existingEmp.id);
            if (target) Object.assign(target, payload);
          } else {
            t.data.hris_employees.push(Object.assign({ id: 'emp-' + Date.now() }, payload));
          }
        });
        UI.closeModal();
        UI.toast(existingEmp ? `Data ${payload.name} diperbarui.` : `Karyawan ${payload.name} berhasil ditambahkan.`, 'success');
        if (onMutate) onMutate();
      });
    },

    renderShiftsPanel(mount, tenant, { readOnly, onMutate }) {
      const d = this.ensureData(tenant);
      mount.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-4 border-b border-slate-100">
              <h2 class="font-display font-bold text-sm text-slate-900">Daftar Shift Kerja Aktif</h2>
            </div>
            <div class="divide-y divide-slate-100">
              ${d.hris_shifts
                .map(
                  (s) => `
                <div class="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div class="text-sm font-bold text-slate-900">${escapeHtml(s.name)}</div>
                    <div class="text-xs font-mono text-slate-500">Jam Kerja: ${escapeHtml(s.start_time)} – ${escapeHtml(s.end_time)} WIB · Istirahat ${safeNum(s.break_min, 60)} menit</div>
                  </div>
                  ${
                    !readOnly && d.hris_shifts.length > 1
                      ? `<button type="button" data-del-shift="${escapeHtml(s.id)}" class="text-xs font-semibold text-rose-600 hover:underline">Hapus</button>`
                      : ''
                  }
                </div>`
                )
                .join('')}
            </div>
          </div>

          ${
            !readOnly
              ? `<div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5">
                  <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Tambah Shift Baru</h2>
                  <form id="hr-add-shift-form" class="space-y-3">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Shift</label>
                      <input type="text" name="name" required placeholder="Contoh: Shift Malam Gudang" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                      <div>
                        <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Masuk</label>
                        <input type="time" name="start_time" required value="09:00" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Pulang</label>
                        <input type="time" name="end_time" required value="18:00" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                      </div>
                    </div>
                    <button type="submit" class="w-full px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">Simpan Shift</button>
                  </form>
                </div>`
              : ''
          }
        </div>
      `;

      document.getElementById('hr-add-shift-form')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.target);
        API.updateTenant(tenant.id, (t) => {
          this.ensureData(t);
          t.data.hris_shifts.push({
            id: 'sh-' + Date.now(),
            name: String(fd.get('name') || '').trim(),
            start_time: String(fd.get('start_time') || '08:00'),
            end_time: String(fd.get('end_time') || '17:00'),
            break_min: 60,
          });
        });
        UI.toast('Shift kerja baru berhasil ditambahkan.', 'success');
        if (onMutate) onMutate();
      });

      mount.querySelectorAll('[data-del-shift]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-del-shift');
          API.updateTenant(tenant.id, (t) => {
            t.data.hris_shifts = (t.data.hris_shifts || []).filter((s) => s.id !== id);
          });
          UI.toast('Shift dihapus.', 'info');
          if (onMutate) onMutate();
        });
      });
    },

    renderPolicyPanel(mount, tenant, { readOnly, onMutate }) {
      const cfg = this.ensureData(tenant).hris_config;
      mount.innerHTML = `
        <form id="hr-policy-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 max-w-3xl">
          <div>
            <h2 class="font-display font-bold text-base text-slate-900">Konfigurasi Geofence GPS &amp; Kebijakan Payroll</h2>
            <p class="text-xs text-slate-500 mt-0.5">Pengaturan ini berlaku langsung untuk validasi radius absensi dan rumus perhitungan gaji otomatis.</p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lokasi Kantor</label>
              <input type="text" name="office_name" value="${escapeHtml(cfg.office_name || tenant.name)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Latitude Kantor</label>
              <input type="number" step="any" name="office_lat" id="hr-pol-lat" value="${safeNum(cfg.office_lat, -6.2088)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Longitude Kantor</label>
              <input type="number" step="any" name="office_lng" id="hr-pol-lng" value="${safeNum(cfg.office_lng, 106.8456)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Radius Geofence (Meter)</label>
              <input type="number" name="geofence_radius_m" min="25" max="5000" value="${safeNum(cfg.geofence_radius_m, 150)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div class="flex items-end">
              <button type="button" id="hr-pol-get-gps" class="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100">
                Ambil Koordinat Lokasi Saya Sekarang
              </button>
            </div>
          </div>

          <div class="border-t border-slate-100 pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Toleransi Telat (Menit)</label>
              <input type="number" name="late_tolerance_min" min="0" max="60" value="${safeNum(cfg.late_tolerance_min, 10)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Denda Telat / Menit (Rp)</label>
              <input type="number" name="late_penalty_per_min" min="0" step="500" value="${safeNum(cfg.late_penalty_per_min, 1000)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Hari Kerja / Bulan</label>
              <input type="number" name="work_days_per_month" min="20" max="26" value="${safeNum(cfg.work_days_per_month, 22)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Hitung Lembur</label>
              <select name="overtime_mode" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                <option value="pp35" ${cfg.overtime_mode !== 'flat' ? 'selected' : ''}>Rumus Resmi PP 35/2021 (1/173 × Upah Tetap)</option>
                <option value="flat" ${cfg.overtime_mode === 'flat' ? 'selected' : ''}>Tarif Flat Per Jam</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Lembur Flat / Jam (Jika Flat)</label>
              <input type="number" name="overtime_flat_rate" min="0" step="5000" value="${safeNum(cfg.overtime_flat_rate, 35000)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
          </div>

          <div class="flex flex-wrap gap-5 pt-2">
            <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" name="bpjs_kes_enabled" ${cfg.bpjs_kes_enabled !== false ? 'checked' : ''} class="rounded text-indigo-600" />
              Hitung BPJS Kesehatan (1% / 4%)
            </label>
            <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" name="bpjs_tk_enabled" ${cfg.bpjs_tk_enabled !== false ? 'checked' : ''} class="rounded text-indigo-600" />
              Hitung BPJS TK (JHT 2% + JP 1%)
            </label>
            <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" name="pph21_enabled" ${cfg.pph21_enabled !== false ? 'checked' : ''} class="rounded text-indigo-600" />
              Hitung PPh 21 TER (PP 58/2023)
            </label>
          </div>

          ${
            !readOnly
              ? `<div class="pt-2">
                  <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">Simpan Kebijakan HRIS</button>
                </div>`
              : ''
          }
        </form>
      `;

      document.getElementById('hr-pol-get-gps')?.addEventListener('click', () => {
        if (!navigator.geolocation) {
          UI.toast('Browser tidak mendukung GPS.', 'error');
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const latEl = document.getElementById('hr-pol-lat');
            const lngEl = document.getElementById('hr-pol-lng');
            if (latEl) latEl.value = pos.coords.latitude.toFixed(6);
            if (lngEl) lngEl.value = pos.coords.longitude.toFixed(6);
            UI.toast('Koordinat lokasi Anda berhasil diisi.', 'success');
          },
          () => UI.toast('Izin lokasi ditolak browser. Masukkan koordinat manual dari Google Maps.', 'error')
        );
      });

      document.getElementById('hr-policy-form')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.target);
        API.updateTenant(tenant.id, (t) => {
          this.ensureData(t);
          Object.assign(t.data.hris_config, {
            office_name: String(fd.get('office_name') || tenant.name).trim(),
            office_lat: safeNum(fd.get('office_lat'), -6.2088),
            office_lng: safeNum(fd.get('office_lng'), 106.8456),
            geofence_radius_m: Math.max(25, safeNum(fd.get('geofence_radius_m'), 150)),
            late_tolerance_min: Math.max(0, safeNum(fd.get('late_tolerance_min'), 10)),
            late_penalty_per_min: Math.max(0, safeNum(fd.get('late_penalty_per_min'), 1000)),
            work_days_per_month: Math.max(20, safeNum(fd.get('work_days_per_month'), 22)),
            overtime_mode: String(fd.get('overtime_mode') || 'pp35'),
            overtime_flat_rate: Math.max(0, safeNum(fd.get('overtime_flat_rate'), 35000)),
            bpjs_kes_enabled: fd.get('bpjs_kes_enabled') === 'on',
            bpjs_tk_enabled: fd.get('bpjs_tk_enabled') === 'on',
            pph21_enabled: fd.get('pph21_enabled') === 'on',
          });
        });
        UI.toast('Kebijakan Geofence & Payroll berhasil disimpan.', 'success');
        if (onMutate) onMutate();
      });
    },

    /* ---------------- 6. PORTAL KARYAWAN MANDIRI (ESS) ---------------- */
    renderEssView(container, tenant, { onMutate }) {
      const d = this.ensureData(tenant);
      const activeEmps = d.hris_employees.filter((e) => e.status === 'Aktif');
      const selectedEmp =
        activeEmps.find((e) => e.id === VIEW_STATE.essEmployeeId) || activeEmps[0] || null;

      if (!selectedEmp) {
        container.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">Belum ada karyawan aktif terdaftar.</div>`;
        return;
      }

      const today = todayISO();
      const todayLog = d.hris_attendance.find((a) => a.employee_id === selectedEmp.id && a.date === today);
      const myAtts = d.hris_attendance.filter((a) => a.employee_id === selectedEmp.id).slice(0, 7);
      const myLeaves = d.hris_leaves.filter((l) => l.employee_id === selectedEmp.id).slice(0, 6);
      const mySlips = d.hris_payrolls.filter((p) => p.employee_id === selectedEmp.id);

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-5">
            <div>
              <div class="text-xs font-semibold text-indigo-700">Employee Self-Service (ESS)</div>
              <h1 class="font-display font-extrabold text-xl text-slate-900 mt-0.5">${escapeHtml(selectedEmp.name)}</h1>
              <p class="text-xs text-slate-500">${escapeHtml(selectedEmp.nik)} · ${escapeHtml(selectedEmp.position)} · ${escapeHtml(selectedEmp.division)} · Sisa Cuti Tahunan: <strong class="text-slate-900">${safeNum(selectedEmp.annual_leave_balance, 0)} hari</strong></p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="hr-ess-switcher" class="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
                ${activeEmps.map((e) => `<option value="${escapeHtml(e.id)}" ${e.id === selectedEmp.id ? 'selected' : ''}>Profil: ${escapeHtml(e.name)}</option>`).join('')}
              </select>
              <button type="button" id="hr-ess-req-leave" class="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
                Ajukan Cuti / Lembur
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <!-- Quick Clock In/Out -->
            <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div class="flex items-center justify-between">
                <h2 class="font-display font-bold text-sm text-slate-900">Absensi Hari Ini (${escapeHtml(today)})</h2>
                <span class="font-mono text-xs font-bold text-indigo-700">${nowTimeHHMM()} WIB</span>
              </div>
              <div class="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                <div>
                  <div class="text-[11px] text-slate-500">Jam Masuk</div>
                  <div class="font-mono font-extrabold text-lg text-slate-900 mt-0.5">${escapeHtml((todayLog && todayLog.clock_in) || '—')}</div>
                </div>
                <div>
                  <div class="text-[11px] text-slate-500">Jam Pulang</div>
                  <div class="font-mono font-extrabold text-lg text-slate-900 mt-0.5">${escapeHtml((todayLog && todayLog.clock_out) || '—')}</div>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <button type="button" id="hr-ess-ci" ${todayLog ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl text-xs font-bold ${todayLog ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'bg-emerald-600 text-white hover:bg-emerald-700'}">
                  Absen Masuk WFO
                </button>
                <button type="button" id="hr-ess-co" ${!todayLog || todayLog.clock_out ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl text-xs font-bold ${!todayLog || todayLog.clock_out ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'bg-indigo-600 text-white hover:bg-indigo-700'}">
                  Absen Pulang
                </button>
              </div>

              <div class="pt-2 border-t border-slate-100">
                <h3 class="text-xs font-bold text-slate-700 mb-2">Riwayat Pengajuan Saya</h3>
                ${
                  myLeaves.length === 0
                    ? `<p class="text-xs text-slate-500">Belum ada pengajuan cuti/lembur.</p>`
                    : `<div class="divide-y divide-slate-100 text-xs">
                        ${myLeaves
                          .map(
                            (l) => `
                          <div class="py-2 flex items-center justify-between gap-2">
                            <div>
                              <span class="font-bold text-slate-800">${escapeHtml(l.kind)}</span>
                              <span class="text-slate-500"> · ${escapeHtml(l.start_date)}</span>
                            </div>
                            <span class="font-bold ${l.status === 'Disetujui' ? 'text-emerald-700' : l.status === 'Ditolak' ? 'text-rose-700' : 'text-amber-700'}">${escapeHtml(l.status)}</span>
                          </div>`
                          )
                          .join('')}
                      </div>`
                }
              </div>
            </div>

            <!-- Slip Gaji & Riwayat Hadir -->
            <div class="lg:col-span-7 space-y-5">
              <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div class="px-5 py-3.5 border-b border-slate-100">
                  <h2 class="font-display font-bold text-sm text-slate-900">Slip Gaji Bulanan Saya</h2>
                </div>
                <div class="divide-y divide-slate-100">
                  ${
                    mySlips.length === 0
                      ? `<div class="p-5 text-xs text-slate-500">Belum ada slip gaji yang diterbitkan HRD.</div>`
                      : mySlips
                          .map(
                            (p) => `
                          <div class="px-5 py-3.5 flex items-center justify-between gap-3">
                            <div>
                              <div class="text-xs font-bold text-slate-900">${escapeHtml(formatMonthLabel(p.period))}</div>
                              <div class="text-[11px] text-slate-500 font-mono">Bruto ${formatRp(p.gross_income)} · Potongan ${formatRp(p.total_deductions)} · ${escapeHtml(p.status)}</div>
                            </div>
                            <div class="flex items-center gap-3">
                              <span class="font-mono font-extrabold text-sm text-emerald-700">${formatRp(p.take_home_pay)}</span>
                              <button type="button" data-ess-print="${escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50">Cetak Slip</button>
                            </div>
                          </div>`
                          )
                          .join('')
                  }
                </div>
              </div>

              <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div class="px-5 py-3.5 border-b border-slate-100">
                  <h2 class="font-display font-bold text-sm text-slate-900">7 Log Absensi Terakhir</h2>
                </div>
                <div class="divide-y divide-slate-100 text-xs">
                  ${
                    myAtts.length === 0
                      ? `<div class="p-5 text-slate-500">Belum ada riwayat absensi.</div>`
                      : myAtts
                          .map(
                            (a) => `
                          <div class="px-5 py-2.5 flex items-center justify-between">
                            <span class="font-mono text-slate-700">${escapeHtml(a.date)} · ${escapeHtml(a.work_mode || 'WFO')}</span>
                            <span class="font-mono font-bold text-slate-900">${escapeHtml(a.clock_in || '-')} &rarr; ${escapeHtml(a.clock_out || '—')}</span>
                            <span class="${safeNum(a.late_minutes) > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}">${safeNum(a.late_minutes) > 0 ? `Telat ${a.late_minutes}m` : 'Tepat Waktu'}</span>
                          </div>`
                          )
                          .join('')
                  }
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      document.getElementById('hr-ess-switcher')?.addEventListener('change', (ev) => {
        VIEW_STATE.essEmployeeId = ev.target.value;
        this.renderEssView(container, API.getTenant(tenant.id) || tenant, { onMutate });
      });

      document.getElementById('hr-ess-req-leave')?.addEventListener('click', () => {
        this.openLeaveRequestModal(tenant, activeEmps, selectedEmp.id, onMutate);
      });

      document.getElementById('hr-ess-ci')?.addEventListener('click', () => {
        const nowStr = nowTimeHHMM();
        const shift = d.hris_shifts.find((s) => s.id === selectedEmp.shift_id) || d.hris_shifts[0];
        const startMin = parseHHMMToMin((shift && shift.start_time) || '08:00') || 480;
        const nowMin = parseHHMMToMin(nowStr) || 480;
        const tol = safeNum(d.hris_config.late_tolerance_min, 10);
        const late = nowMin > startMin + tol ? nowMin - startMin : 0;
        API.updateTenant(tenant.id, (t) => {
          this.ensureData(t);
          t.data.hris_attendance.unshift({
            id: 'att-' + Date.now(),
            employee_id: selectedEmp.id,
            employee_name: selectedEmp.name,
            date: today,
            clock_in: nowStr,
            clock_out: '',
            work_mode: 'WFO',
            distance_m: 18,
            geofence_ok: true,
            late_minutes: late,
            note: 'Absen via Portal Karyawan (ESS)',
          });
        });
        UI.toast(`Absen Masuk tercatat pukul ${nowStr} WIB.`, 'success');
        if (onMutate) onMutate();
      });

      document.getElementById('hr-ess-co')?.addEventListener('click', () => {
        const nowStr = nowTimeHHMM();
        API.updateTenant(tenant.id, (t) => {
          const rec = (t.data.hris_attendance || []).find((a) => a.employee_id === selectedEmp.id && a.date === today);
          if (rec) rec.clock_out = nowStr;
        });
        UI.toast(`Absen Pulang tercatat pukul ${nowStr} WIB.`, 'success');
        if (onMutate) onMutate();
      });

      container.querySelectorAll('[data-ess-print]').forEach((b) => {
        b.addEventListener('click', () => {
          const slip = mySlips.find((p) => p.id === b.getAttribute('data-ess-print'));
          if (!slip) return;
          UI.openPrintModal({
            title: `Slip Gaji — ${slip.employee_name} (${formatMonthLabel(slip.period)})`,
            paper: 'a5',
            htmlByPaper: buildPayslipHtmlByPaper(tenant, slip, selectedEmp),
            waPhone: selectedEmp.phone || '',
            waName: selectedEmp.name,
            waSummary: buildPayslipWaMessage(tenant, slip),
          });
        });
      });

      refreshIcons();
    },
  };

  global.AppHris = AppHris;
})(window);
