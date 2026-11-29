/**
 * mdigi E-Office — Persuratan Dinas, Disposisi, TTE QR & Arsip Digital Perkantoran
 * Modul profesional untuk Perusahaan, UMKM, BUMN, Yayasan, dan Instansi di Indonesia.
 * Fitur:
 * - Buku Agenda Surat Masuk (penomoran agenda otomatis, sifat surat, lampiran scan/link)
 * - Surat Keluar & Penomoran Otomatis (kode klasifikasi + bulan Romawi + counter tahunan)
 * - Persetujuan Pimpinan & Tanda Tangan Elektronik QR Verifikasi + Cetak Kop Surat Resmi A4
 * - Lembar Disposisi Digital, Tracking Tindak Lanjut Staf & Notifikasi WhatsApp
 * - Arsip Digital Terklasifikasi & Jadwal Retensi Dokumen (JRA) dengan Pengingat Kedaluwarsa
 * - Notulen Rapat (MoM + Action Items Checklist) & Memo Internal Lintas Divisi
 * - Buku Kas Operasional Sekretariat (ATK/Kurir/Meterai) & Pengaturan Tata Naskah
 */
(function (global) {
  'use strict';

  /* ---------------- UTILITAS DASAR ---------------- */
  const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  const DEFAULT_CLASSIFICATIONS = [
    { code: '000', name: 'Umum & Kesekretariatan', retention_years: 2 },
    { code: '100', name: 'Legalitas, Akta & Perizinan', retention_years: 10 },
    { code: '200', name: 'SDM & Kepegawaian', retention_years: 5 },
    { code: '300', name: 'Keuangan, Pajak & Audit', retention_years: 10 },
    { code: '400', name: 'Operasional, Proyek & Pengadaan', retention_years: 5 },
    { code: '500', name: 'Perjanjian, MoU & Kerja Sama', retention_years: 5 },
    { code: '600', name: 'Pemasaran, Klien & Humas', retention_years: 3 },
  ];

  const DEFAULT_UNITS = [
    'Direksi / Pimpinan',
    'Sekretariat & Tata Usaha',
    'Divisi Keuangan & Pajak',
    'Divisi HRD & Umum',
    'Divisi Operasional & Proyek',
    'Divisi Pemasaran & Klien',
    'Divisi IT & Digital',
    'Divisi Legal & Kepatuhan',
  ];

  const LETTER_TEMPLATES = {
    'SK': {
      label: 'Surat Keputusan (SK)',
      code: 'SK-DIR',
      classification: '100',
      subject: 'Keputusan Direksi tentang Penetapan Tim Kerja Tahun Berjalan',
      body:
        'Menimbang bahwa untuk kelancaran operasional dan pencapaian target perusahaan, dipandang perlu menetapkan susunan tim pelaksana.\n\n' +
        'MEMUTUSKAN:\n' +
        'Pertama: Menetapkan personil sebagaimana terlampir sebagai pelaksana tugas sesuai uraian jabatan.\n' +
        'Kedua: Keputusan ini berlaku sejak tanggal ditetapkan dengan ketentuan apabila terdapat kekeliruan akan diperbaiki sebagaimana mestinya.',
    },
    'ST': {
      label: 'Surat Tugas / Perjalanan Dinas',
      code: 'ST',
      classification: '200',
      subject: 'Surat Tugas Kunjungan Klien & Koordinasi Lapangan',
      body:
        'Yang bertanda tangan di bawah ini menugaskan kepada:\n' +
        'Nama / Jabatan : (Isi nama & jabatan personil)\n' +
        'Tanggal Tugas  : (Isi tanggal pelaksanaan)\n' +
        'Lokasi / Tujuan: (Isi instansi atau kota tujuan)\n\n' +
        'Untuk melaksanakan koordinasi dan penyampaian dokumen resmi perusahaan. Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.',
    },
    'UND': {
      label: 'Surat Undangan Rapat Resmi',
      code: 'UND',
      classification: '000',
      subject: 'Undangan Rapat Evaluasi Kinerja & Rencana Kerja Kuartalan',
      body:
        'Dengan hormat,\n\n' +
        'Sehubungan dengan agenda evaluasi berkala perusahaan, kami mengundang Bapak/Ibu untuk hadir pada:\n' +
        'Hari / Tanggal : (Isi hari & tanggal)\n' +
        'Waktu          : 09:00 – 11:30 WIB\n' +
        'Tempat         : Ruang Rapat Utama / Hybrid Meeting\n' +
        'Agenda         : Evaluasi capaian dan penjadwalan program kerja berikutnya.\n\n' +
        'Atas perhatian dan kehadirannya kami ucapkan terima kasih.',
    },
    'PNW': {
      label: 'Surat Penawaran / Kerja Sama',
      code: 'PNW',
      classification: '500',
      subject: 'Penawaran Kerja Sama Layanan & Pengadaan Tahunan',
      body:
        'Dengan hormat,\n\n' +
        'Bersama surat ini kami mengajukan penawaran kerja sama layanan profesional sesuai rincian spesifikasi dan jadwal implementasi terlampir.\n\n' +
        'Penawaran ini berlaku selama 30 (tiga puluh) hari kalender sejak tanggal diterbitkan. Kami terbuka untuk diskusi dan penyesuaian teknis sesuai kebutuhan instansi/perusahaan Bapak/Ibu.',
    },
    'SKET': {
      label: 'Surat Keterangan Resmi',
      code: 'SKET',
      classification: '200',
      subject: 'Surat Keterangan Status Kerja & Pengalaman',
      body:
        'Yang bertanda tangan di bawah ini menerangkan bahwa yang bersangkutan benar merupakan karyawan aktif dengan kinerja dan integritas yang baik di lingkungan perusahaan kami.\n\n' +
        'Demikian surat keterangan ini dibuat dengan sebenar-benarnya untuk dapat dipergunakan sebagaimana mestinya.',
    },
    'ND': {
      label: 'Nota Dinas / Instruksi Internal',
      code: 'ND',
      classification: '000',
      subject: 'Nota Dinas Penerapan Prosedur Administrasi & Pelaporan Bulanan',
      body:
        'Sehubungan dengan peningkatan tertib administrasi dan percepatan pelaporan akhir bulan, diminta kepada seluruh Kepala Divisi agar menyampaikan rekapitulasi laporan paling lambat tanggal 28 setiap bulannya.\n\n' +
        'Atas kerja sama dan kepatuhannya disampaikan terima kasih.',
    },
  };

  function safeNum(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback || 0;
  }

  function toRomanMonth(monthNum) {
    const idx = Math.max(1, Math.min(12, Math.floor(safeNum(monthNum, 1)))) - 1;
    return ROMAN_MONTHS[idx] || 'I';
  }

  function parseDateParts(iso) {
    const str = String(iso || todayISO());
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
    if (!m) {
      const now = new Date();
      return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    }
    return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  }

  function formatDateID(iso) {
    if (!iso) return '—';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const p = parseDateParts(iso);
    return `${String(p.day).padStart(2, '0')} ${months[p.month - 1] || 'Jan'} ${p.year}`;
  }

  function daysUntil(iso) {
    if (!iso) return null;
    const target = new Date(iso + 'T00:00:00');
    const now = new Date(todayISO() + 'T00:00:00');
    if (isNaN(target.getTime()) || isNaN(now.getTime())) return null;
    return Math.round((target.getTime() - now.getTime()) / 86400000);
  }

  function addYearsISO(iso, years) {
    const p = parseDateParts(iso);
    const y = p.year + Math.max(1, Math.round(safeNum(years, 5)));
    return `${y}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  }

  function generateAgendaNumber(incomingList, dateISO) {
    const p = parseDateParts(dateISO);
    const roman = toRomanMonth(p.month);
    const sameYearCount = (incomingList || []).filter((item) => String(item.received_date || item.letter_date || '').startsWith(String(p.year))).length;
    const seq = String(sameYearCount + 1).padStart(3, '0');
    return `AGD/${seq}/${roman}/${p.year}`;
  }

  function generateLetterNumber(cfg, outgoingList, categoryCode, dateISO) {
    const p = parseDateParts(dateISO);
    const roman = toRomanMonth(p.month);
    const orgCode = String((cfg && cfg.org_code) || 'SKN').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'SKN';
    const cat = String(categoryCode || 'UM').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'UM';
    const sameYear = (outgoingList || []).filter((item) => String(item.letter_date || '').startsWith(String(p.year)));
    let maxSeq = sameYear.length;
    sameYear.forEach((item) => {
      const match = /^(\d{1,4})\//.exec(String(item.letter_no || '').trim());
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxSeq) maxSeq = num;
      }
    });
    const seq = String(maxSeq + 1).padStart(3, '0');
    return `${seq}/${cat}/${orgCode}/${roman}/${p.year}`;
  }

  function generateMemoNumber(memosList, dateISO) {
    const p = parseDateParts(dateISO);
    const roman = toRomanMonth(p.month);
    const seq = String((memosList || []).length + 1).padStart(3, '0');
    return `MEMO/${seq}/${roman}/${p.year}`;
  }

  function generateVerifyCode(letterNo, signerName, dateISO) {
    const raw = `${String(letterNo || '')}|${String(signerName || '')}|${String(dateISO || '')}|mdigi-eoffice`;
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (c + i * 31);
      h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    const p1 = h1.toString(36).toUpperCase().padStart(6, '0').slice(0, 4);
    const p2 = h2.toString(36).toUpperCase().padStart(6, '0').slice(0, 4);
    return `TTE-${p1}-${p2}`;
  }

  function buildQrSvg(text, size) {
    const px = safeNum(size, 96);
    const grid = 21;
    const cell = px / grid;
    let seed = 2166136261;
    const str = String(text || 'mdigi-eoffice');
    for (let i = 0; i < str.length; i++) {
      seed ^= str.charCodeAt(i);
      seed = Math.imul(seed, 16777619) >>> 0;
    }
    const nextBit = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) & 1) === 1;
    };
    const isFinder = (r, c) => {
      const inTL = r < 7 && c < 7;
      const inTR = r < 7 && c >= grid - 7;
      const inBL = r >= grid - 7 && c < 7;
      if (!inTL && !inTR && !inBL) return null;
      const lr = inBL ? r - (grid - 7) : r;
      const lc = inTR ? c - (grid - 7) : c;
      if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
      if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
      return false;
    };
    let rects = '';
    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const f = isFinder(r, c);
        const on = f !== null ? f : nextBit();
        if (on) {
          rects += `<rect x="${(c * cell).toFixed(2)}" y="${(r * cell).toFixed(2)}" width="${(cell + 0.2).toFixed(2)}" height="${(cell + 0.2).toFixed(2)}" fill="#0F172A"/>`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}" style="display:block;background:#fff;border:1px solid #cbd5e1;padding:3px;border-radius:4px;">${rects}</svg>`;
  }

  function downloadCsv(filename, headers, rows) {
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const lines = [headers.map(esc).join(',')].concat(rows.map((r) => r.map(esc).join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function compressAttachmentFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('File lampiran tidak ditemukan'));
        return;
      }
      if (!String(file.type || '').startsWith('image/')) {
        reject(new Error('Lampiran unggah langsung mendukung gambar (JPG/PNG/WebP). Untuk PDF, gunakan tautan Google Drive / URL dokumen.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak valid'));
        img.onload = () => {
          const maxW = 900;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- INITIALISASI DATA TENANT ---------------- */
  function ensureData(tenant) {
    if (!tenant.data) tenant.data = {};
    const d = tenant.data;
    if (!d.eoffice_config || typeof d.eoffice_config !== 'object') {
      d.eoffice_config = {
        org_code: 'SKN',
        city: 'Jakarta',
        signer_name: 'Drs. Hendra Wijaya, M.M.',
        signer_title: 'Direktur Utama',
        signer_nip: 'DIR-2021-001',
        letterhead_sub: 'Tata Usaha, Persuratan Dinas & Manajemen Arsip Digital',
        units: DEFAULT_UNITS.slice(),
      };
    }
    if (!Array.isArray(d.eoffice_config.units) || !d.eoffice_config.units.length) {
      d.eoffice_config.units = DEFAULT_UNITS.slice();
    }
    if (!Array.isArray(d.eoffice_classifications) || !d.eoffice_classifications.length) {
      d.eoffice_classifications = DEFAULT_CLASSIFICATIONS.map((c) => Object.assign({}, c));
    }
    if (!Array.isArray(d.eoffice_incoming)) d.eoffice_incoming = [];
    if (!Array.isArray(d.eoffice_outgoing)) d.eoffice_outgoing = [];
    if (!Array.isArray(d.eoffice_dispositions)) d.eoffice_dispositions = [];
    if (!Array.isArray(d.eoffice_archives)) d.eoffice_archives = [];
    if (!Array.isArray(d.eoffice_minutes)) d.eoffice_minutes = [];
    if (!Array.isArray(d.eoffice_memos)) d.eoffice_memos = [];
    return d;
  }

  function saveTenantData(tenant, d) {
    if (tenant) tenant.data = d;
    API.updateTenant(tenant.id, (t) => {
      t.data = d;
    });
  }

  function openFormModal(title, bodyHtml, maxWidthClass) {
    const mw = maxWidthClass || 'max-w-xl';
    UI.openModal(`
      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full ${mw} overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h3 class="font-display font-bold text-base text-slate-900 dark:text-white truncate">${escapeHtml(title || 'Formulir E-Office')}</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <div class="p-5 max-h-[82vh] overflow-y-auto">
          ${bodyHtml}
        </div>
      </div>
    `);
  }

  /* ---------------- NAVIGASI & PERAN ---------------- */
  function getNavItems(role, tenant) {
    const all = [
      { id: 'dashboard', label: 'Ringkasan E-Office', icon: 'layout-dashboard' },
      { id: 'masuk', label: 'Surat Masuk', icon: 'mail-open' },
      { id: 'keluar', label: 'Surat Keluar & TTE', icon: 'send' },
      { id: 'disposisi', label: 'Disposisi & Tugas', icon: 'git-branch' },
      { id: 'arsip', label: 'Arsip Digital & JRA', icon: 'archive' },
      { id: 'notulen', label: 'Notulen & Memo', icon: 'clipboard-list' },
      { id: 'aruskas', label: 'Kas Sekretariat', icon: 'wallet' },
      { id: 'pengaturan', label: 'Kop & Tata Naskah', icon: 'settings' },
    ];
    if (global.API && typeof global.API.hasPermission === 'function') {
      return all.filter((item) => global.API.hasPermission('eoffice', role, item.id, tenant));
    }
    if (role === 'staf') {
      return all.filter((i) => ['dashboard', 'disposisi', 'keluar', 'arsip', 'notulen'].includes(i.id));
    }
    if (role === 'pimpinan') {
      return all.filter((i) => i.id !== 'pengaturan');
    }
    return all;
  }

  function getDefaultTab(role, tenant) {
    const items = getNavItems(role, tenant);
    if (role === 'staf' && items.some((x) => x.id === 'disposisi')) return 'disposisi';
    return (items[0] && items[0].id) || 'dashboard';
  }

  /* ---------------- STATE LOKAL UI ---------------- */
  const uiState = {
    inSearch: '',
    inStatus: 'ALL',
    inPriority: 'ALL',
    outSearch: '',
    outStatus: 'ALL',
    dispFilter: 'ALL',
    archSearch: '',
    archClass: 'ALL',
    notulenSub: 'minutes',
  };

  /* ---------------- HELPER STATUS VISUAL ---------------- */
  function priorityClass(p) {
    if (p === 'Sangat Segera') return 'text-rose-700 dark:text-rose-400 font-semibold';
    if (p === 'Segera' || p === 'Penting') return 'text-amber-700 dark:text-amber-400 font-semibold';
    if (p === 'Rahasia') return 'text-indigo-700 dark:text-indigo-400 font-semibold';
    return 'text-slate-600 dark:text-slate-400';
  }

  function statusClass(s) {
    if (s === 'Selesai' || s === 'Disetujui & Terbit' || s === 'Aktif') return 'text-emerald-700 dark:text-emerald-400 font-semibold';
    if (s === 'Menunggu TTE' || s === 'Menunggu' || s === 'Baru' || s === 'Didisposisikan') return 'text-amber-700 dark:text-amber-400 font-semibold';
    if (s === 'Diproses' || s === 'Draft') return 'text-blue-700 dark:text-blue-400 font-semibold';
    if (s === 'Ditolak' || s === 'Inaktif') return 'text-rose-700 dark:text-rose-400 font-semibold';
    return 'text-slate-600 dark:text-slate-400';
  }

  /* ---------------- CETAK SURAT KELUAR RESMI (KOP + TTE QR) ---------------- */
  function openPrintOutgoingLetter(tenant, letter) {
    const d = ensureData(tenant);
    const cfg = d.eoffice_config;
    const isSigned = letter.status === 'Disetujui & Terbit' && letter.verify_code;
    const verifyUrl = `https://${tenant.subdomain || 'office'}.mdigi.my.id/verify/${letter.verify_code || 'DRAFT'}`;
    const qrSvg = isSigned ? buildQrSvg(verifyUrl, 86) : '';
    const bodyHtml = escapeHtml(letter.body || '')
      .split('\n')
      .map((line) => (line.trim() ? `<p style="margin:0 0 8px 0;text-align:justify;">${line}</p>` : '<p style="margin:0 0 8px 0;">&nbsp;</p>'))
      .join('');

    const html = `
      <div style="font-family:'Times New Roman',Georgia,serif;color:#0f172a;max-width:740px;margin:0 auto;padding:12px 18px;line-height:1.55;font-size:13px;">
        <div style="display:flex;align-items:center;gap:16px;border-bottom:3px double #0f172a;padding-bottom:12px;margin-bottom:18px;">
          ${tenant.settings && tenant.settings.logo ? `<img src="${escapeHtml(tenant.settings.logo)}" style="width:64px;height:64px;object-fit:contain;" alt="Logo"/>` : `<div style="width:56px;height:56px;border:2px solid #0f172a;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:700;font-family:sans-serif;font-size:16px;">${escapeHtml(cfg.org_code || 'EO')}</div>`}
          <div style="flex:1;text-align:center;">
            <div style="font-size:18px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">${escapeHtml(tenant.name)}</div>
            <div style="font-size:12px;color:#334155;">${escapeHtml(cfg.letterhead_sub || 'Tata Usaha & Persuratan Resmi')}</div>
            <div style="font-size:11px;color:#475569;">${escapeHtml((tenant.settings && tenant.settings.address) || '')} ${tenant.settings && tenant.settings.admin_wa ? '· Telp/WA: ' + escapeHtml(tenant.settings.admin_wa) : ''}</div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px;gap:16px;">
          <table style="font-size:12.5px;border-collapse:collapse;">
            <tr><td style="padding:1px 10px 1px 0;vertical-align:top;">Nomor</td><td style="padding:1px 6px 1px 0;">:</td><td style="font-weight:700;font-family:monospace;">${escapeHtml(letter.letter_no)}</td></tr>
            <tr><td style="padding:1px 10px 1px 0;vertical-align:top;">Sifat</td><td style="padding:1px 6px 1px 0;">:</td><td>${escapeHtml(letter.priority || 'Biasa')}</td></tr>
            <tr><td style="padding:1px 10px 1px 0;vertical-align:top;">Lampiran</td><td style="padding:1px 6px 1px 0;">:</td><td>${escapeHtml(letter.attachment_note || '-')}</td></tr>
            <tr><td style="padding:1px 10px 1px 0;vertical-align:top;">Perihal</td><td style="padding:1px 6px 1px 0;">:</td><td style="font-weight:700;">${escapeHtml(letter.subject)}</td></tr>
          </table>
          <div style="text-align:right;font-size:12.5px;white-space:nowrap;">
            ${escapeHtml(cfg.city || 'Jakarta')}, ${escapeHtml(formatDateID(letter.letter_date))}
          </div>
        </div>

        <div style="margin-bottom:16px;font-size:13px;">
          <div>Kepada Yth.</div>
          <div style="font-weight:700;">${escapeHtml(letter.recipient)}</div>
          ${letter.recipient_org ? `<div>${escapeHtml(letter.recipient_org)}</div>` : ''}
          <div>Di Tempat</div>
        </div>

        <div style="margin-bottom:26px;">
          ${bodyHtml}
        </div>

        <div style="display:flex;justify-content:flex-end;margin-top:24px;">
          <div style="width:270px;text-align:left;">
            <div style="font-size:12.5px;margin-bottom:8px;">${escapeHtml(letter.signer_title || cfg.signer_title || 'Direktur Utama')},</div>
            ${
              isSigned
                ? `<div style="display:flex;align-items:center;gap:10px;padding:8px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;margin-bottom:8px;">
                    <div>${qrSvg}</div>
                    <div style="font-family:sans-serif;font-size:10px;line-height:1.4;color:#334155;">
                      <div style="font-weight:700;color:#0f172a;">Ditandatangani Elektronik</div>
                      <div>Kode: <strong>${escapeHtml(letter.verify_code)}</strong></div>
                      <div>Tgl: ${escapeHtml(formatDateID(letter.signed_at || letter.letter_date))}</div>
                      <div style="color:#059669;font-weight:600;">Terverifikasi E-Office</div>
                    </div>
                  </div>`
                : `<div style="height:68px;border:1px dashed #94a3b8;border-radius:6px;display:flex;align-items:center;justify-content:center;font-family:sans-serif;font-size:11px;color:#64748b;margin-bottom:8px;">[DRAFT — BELUM DITANDATANGANI]</div>`
            }
            <div style="font-weight:700;text-decoration:underline;">${escapeHtml(letter.signer_name || cfg.signer_name || 'Pimpinan')}</div>
            ${cfg.signer_nip ? `<div style="font-size:11px;color:#475569;">ID/NIP: ${escapeHtml(cfg.signer_nip)}</div>` : ''}
          </div>
        </div>

        ${letter.cc_list ? `<div style="margin-top:20px;font-size:11.5px;border-top:1px solid #e2e8f0;padding-top:8px;"><strong>Tembusan:</strong> ${escapeHtml(letter.cc_list)}</div>` : ''}
      </div>
    `;
    UI.openPrintModal({
      title: `Cetak Surat Keluar — ${letter.letter_no}`,
      paper: 'A4',
      htmlContent: html,
      waPhone: (tenant.settings && tenant.settings.admin_wa) || '',
      waName: letter.recipient,
      waSummary: `*Surat Resmi — ${tenant.name}*\nNomor: *${letter.letter_no}*\nPerihal: *${letter.subject}*${letter.verify_code ? `\nKode TTE: *${letter.verify_code}*` : ''}`,
    });
  }

  /* ---------------- CETAK LEMBAR DISPOSISI A4 ---------------- */
  function openPrintDispositionSheet(tenant, incoming, dispList) {
    const d = ensureData(tenant);
    const cfg = d.eoffice_config;
    const rows = (dispList || [])
      .map(
        (dp, idx) => `
      <tr>
        <td style="border:1px solid #334155;padding:6px;text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #334155;padding:6px;"><strong>${escapeHtml(dp.to_unit)}</strong>${dp.to_person ? `<br/><span style="font-size:11px;color:#475569;">PIC: ${escapeHtml(dp.to_person)}</span>` : ''}</td>
        <td style="border:1px solid #334155;padding:6px;"><strong>${escapeHtml(dp.instruction)}</strong>${dp.note ? `<br/><span style="font-size:11px;">Catatan: ${escapeHtml(dp.note)}</span>` : ''}</td>
        <td style="border:1px solid #334155;padding:6px;text-align:center;">${escapeHtml(dp.urgency)}<br/><span style="font-size:11px;">Tenggat: ${escapeHtml(formatDateID(dp.deadline))}</span></td>
        <td style="border:1px solid #334155;padding:6px;">${escapeHtml(dp.status)}${dp.followup_note ? `<br/><span style="font-size:11px;color:#0f766e;">${escapeHtml(dp.followup_note)}</span>` : ''}</td>
      </tr>`
      )
      .join('');

    const html = `
      <div style="font-family:sans-serif;color:#0f172a;max-width:740px;margin:0 auto;padding:10px 14px;font-size:12px;">
        <div style="text-align:center;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;">
          <div style="font-size:16px;font-weight:700;text-transform:uppercase;">${escapeHtml(tenant.name)}</div>
          <div style="font-size:13px;font-weight:700;margin-top:4px;letter-spacing:1px;">LEMBAR DISPOSISI SURAT MASUK</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px;">
          <tr>
            <td style="border:1px solid #334155;padding:6px;width:50%;"><strong>No. Agenda:</strong> ${escapeHtml(incoming.agenda_no)}</td>
            <td style="border:1px solid #334155;padding:6px;width:50%;"><strong>Tgl. Diterima:</strong> ${escapeHtml(formatDateID(incoming.received_date))}</td>
          </tr>
          <tr>
            <td style="border:1px solid #334155;padding:6px;"><strong>No. Surat Asal:</strong> ${escapeHtml(incoming.letter_no)}</td>
            <td style="border:1px solid #334155;padding:6px;"><strong>Tgl. Surat:</strong> ${escapeHtml(formatDateID(incoming.letter_date))}</td>
          </tr>
          <tr>
            <td style="border:1px solid #334155;padding:6px;"><strong>Pengirim / Instansi:</strong> ${escapeHtml(incoming.sender)}</td>
            <td style="border:1px solid #334155;padding:6px;"><strong>Sifat / Klasifikasi:</strong> ${escapeHtml(incoming.priority)} · Kode ${escapeHtml(incoming.classification || '000')}</td>
          </tr>
          <tr>
            <td colspan="2" style="border:1px solid #334155;padding:6px;"><strong>Perihal:</strong> ${escapeHtml(incoming.subject)}</td>
          </tr>
          ${incoming.summary ? `<tr><td colspan="2" style="border:1px solid #334155;padding:6px;"><strong>Ringkasan Isi:</strong> ${escapeHtml(incoming.summary)}</td></tr>` : ''}
        </table>
        <div style="font-weight:700;margin-bottom:6px;">Riwayat Instruksi &amp; Tindak Lanjut Disposisi:</div>
        <table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:20px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="border:1px solid #334155;padding:6px;width:32px;">No</th>
              <th style="border:1px solid #334155;padding:6px;text-align:left;">Tujuan Unit / PIC</th>
              <th style="border:1px solid #334155;padding:6px;text-align:left;">Instruksi &amp; Catatan</th>
              <th style="border:1px solid #334155;padding:6px;width:110px;">Prioritas</th>
              <th style="border:1px solid #334155;padding:6px;text-align:left;">Status Tindak Lanjut</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="5" style="border:1px solid #334155;padding:12px;text-align:center;color:#64748b;">Belum ada disposisi tercatat.</td></tr>'}
          </tbody>
        </table>
        <div style="display:flex;justify-content:space-between;margin-top:24px;font-size:11.5px;">
          <div>Dicetak: ${escapeHtml(formatDateID(todayISO()))}</div>
          <div style="text-align:center;width:220px;">
            <div>Mengetahui,</div>
            <div style="height:48px;"></div>
            <div style="font-weight:700;text-decoration:underline;">${escapeHtml(cfg.signer_name || 'Pimpinan')}</div>
            <div>${escapeHtml(cfg.signer_title || 'Direktur Utama')}</div>
          </div>
        </div>
      </div>
    `;
    UI.openPrintModal({
      title: `Lembar Disposisi — ${incoming.agenda_no}`,
      paper: 'A4',
      htmlContent: html,
      waPhone: (tenant.settings && tenant.settings.admin_wa) || '',
      waName: tenant.name,
      waSummary: `*Lembar Disposisi — ${tenant.name}*\nAgenda: *${incoming.agenda_no}*\nPengirim: ${incoming.sender}\nPerihal: *${incoming.subject}*`,
    });
  }

  /* ---------------- CETAK NOTULEN RAPAT (MoM) ---------------- */
  function openPrintMeetingMinutes(tenant, mom) {
    const itemsHtml = (mom.action_items || [])
      .map(
        (ai, i) => `
      <tr>
        <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;">${i + 1}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(ai.task)}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(ai.pic || '-')}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;">${escapeHtml(formatDateID(ai.due))}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;font-weight:700;color:${ai.done ? '#059669' : '#d97706'};">${ai.done ? 'Selesai' : 'Terbuka'}</td>
      </tr>`
      )
      .join('');

    const html = `
      <div style="font-family:sans-serif;color:#0f172a;max-width:740px;margin:0 auto;padding:10px 14px;font-size:12.5px;line-height:1.5;">
        <div style="border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;">
          <div style="font-size:16px;font-weight:700;">${escapeHtml(tenant.name)}</div>
          <div style="font-size:13px;font-weight:700;color:#1d4ed8;margin-top:2px;">NOTULEN RAPAT (MINUTES OF MEETING)</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px;">
          <tr><td style="padding:4px 8px;background:#f8fafc;border:1px solid #cbd5e1;width:150px;"><strong>Judul Rapat</strong></td><td style="padding:4px 8px;border:1px solid #cbd5e1;"><strong>${escapeHtml(mom.title)}</strong></td></tr>
          <tr><td style="padding:4px 8px;background:#f8fafc;border:1px solid #cbd5e1;"><strong>Tanggal &amp; Waktu</strong></td><td style="padding:4px 8px;border:1px solid #cbd5e1;">${escapeHtml(formatDateID(mom.meeting_date))} · ${escapeHtml(mom.meeting_time || '09:00 WIB')}</td></tr>
          <tr><td style="padding:4px 8px;background:#f8fafc;border:1px solid #cbd5e1;"><strong>Lokasi / Media</strong></td><td style="padding:4px 8px;border:1px solid #cbd5e1;">${escapeHtml(mom.location || 'Ruang Rapat')}</td></tr>
          <tr><td style="padding:4px 8px;background:#f8fafc;border:1px solid #cbd5e1;"><strong>Pimpinan Rapat</strong></td><td style="padding:4px 8px;border:1px solid #cbd5e1;">${escapeHtml(mom.chair || '-')}</td></tr>
          <tr><td style="padding:4px 8px;background:#f8fafc;border:1px solid #cbd5e1;"><strong>Peserta Hadir</strong></td><td style="padding:4px 8px;border:1px solid #cbd5e1;">${escapeHtml(mom.attendees || '-')}</td></tr>
        </table>
        <div style="margin-bottom:12px;">
          <div style="font-weight:700;margin-bottom:4px;">Pembahasan &amp; Keputusan Rapat:</div>
          <div style="border:1px solid #cbd5e1;padding:10px;border-radius:4px;white-space:pre-line;">${escapeHtml(mom.decisions || '-')}</div>
        </div>
        <div style="font-weight:700;margin-bottom:6px;">Daftar Tindak Lanjut (Action Items):</div>
        <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="border:1px solid #cbd5e1;padding:6px;width:32px;">No</th>
              <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">Tugas / Tindak Lanjut</th>
              <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;width:130px;">PIC</th>
              <th style="border:1px solid #cbd5e1;padding:6px;width:100px;">Tenggat</th>
              <th style="border:1px solid #cbd5e1;padding:6px;width:80px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml || '<tr><td colspan="5" style="border:1px solid #cbd5e1;padding:10px;text-align:center;color:#64748b;">Tidak ada action item.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
    UI.openPrintModal({
      title: `Notulen Rapat — ${mom.title}`,
      paper: 'A4',
      htmlContent: html,
      waPhone: (tenant.settings && tenant.settings.admin_wa) || '',
      waName: tenant.name,
      waSummary: `*Notulen Rapat — ${tenant.name}*\nJudul: *${mom.title}*\nTanggal: ${formatDateID(mom.meeting_date)}`,
    });
  }

  /* ---------------- MODAL FORM: SURAT MASUK ---------------- */
  function openIncomingModal(tenant, existing, rerender) {
    const d = ensureData(tenant);
    const isEdit = !!existing;
    const item = existing || {
      id: 'in-' + Date.now(),
      agenda_no: generateAgendaNumber(d.eoffice_incoming, todayISO()),
      letter_no: '',
      letter_date: todayISO(),
      received_date: todayISO(),
      sender: '',
      subject: '',
      classification: (d.eoffice_classifications[0] && d.eoffice_classifications[0].code) || '000',
      priority: 'Biasa',
      summary: '',
      attachment_url: '',
      attachment_image: '',
      status: 'Baru',
    };

    const classOpts = d.eoffice_classifications
      .map((c) => `<option value="${escapeHtml(c.code)}" ${item.classification === c.code ? 'selected' : ''}>${escapeHtml(c.code)} — ${escapeHtml(c.name)}</option>`)
      .join('');

    openFormModal(
      isEdit ? 'Edit Surat Masuk' : 'Registrasi Surat Masuk Baru',
      `
      <form id="eoffice-in-form" class="space-y-3.5 text-sm">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nomor Agenda (Otomatis)</label>
            <input name="agenda_no" required value="${escapeHtml(item.agenda_no)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nomor Surat Asal *</label>
            <input name="letter_no" required placeholder="Contoh: 120/INV/MITRA/XI/2026" value="${escapeHtml(item.letter_no)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tanggal Surat *</label>
            <input type="date" name="letter_date" required value="${escapeHtml(item.letter_date)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tanggal Diterima *</label>
            <input type="date" name="received_date" required value="${escapeHtml(item.received_date)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Pengirim / Instansi Asal *</label>
          <input name="sender" required placeholder="Contoh: Dinas Penanaman Modal & PTSP / PT Mitra Utama" value="${escapeHtml(item.sender)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Perihal / Judul Surat *</label>
          <input name="subject" required placeholder="Contoh: Undangan Klarifikasi Dokumen Perizinan Usaha" value="${escapeHtml(item.subject)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Kode Klasifikasi</label>
            <select name="classification" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">${classOpts}</select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Sifat Surat</label>
            <select name="priority" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              ${['Biasa', 'Penting', 'Segera', 'Sangat Segera', 'Rahasia'].map((p) => `<option value="${p}" ${item.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Status</label>
            <select name="status" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              ${['Baru', 'Didisposisikan', 'Diproses', 'Selesai'].map((st) => `<option value="${st}" ${item.status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Ringkasan Isi Surat</label>
          <textarea name="summary" rows="2" placeholder="Pokok isi surat atau catatan penting dari sekretariat..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">${escapeHtml(item.summary || '')}</textarea>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tautan Dokumen PDF / Drive (Opsional)</label>
            <input name="attachment_url" type="url" placeholder="https://drive.google.com/..." value="${escapeHtml(item.attachment_url || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Unggah Foto Scan Surat (JPG/PNG)</label>
            <input type="file" id="eoffice-in-file" accept="image/*" class="w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200" />
            <input type="hidden" name="attachment_image" value="${escapeHtml(item.attachment_image || '')}" />
            <div id="eoffice-in-img-status" class="text-[11px] text-slate-500 mt-1">${item.attachment_image ? 'Lampiran foto scan tersimpan.' : 'Opsional, otomatis dikompresi.'}</div>
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">${isEdit ? 'Simpan Perubahan' : 'Simpan Surat Masuk'}</button>
        </div>
      </form>
    `
    );

    const fileInput = document.getElementById('eoffice-in-file');
    const form = document.getElementById('eoffice-in-form');
    if (fileInput && form) {
      fileInput.addEventListener('change', async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (!f) return;
        try {
          const dataUrl = await compressAttachmentFile(f);
          form.querySelector('input[name="attachment_image"]').value = dataUrl;
          const stEl = document.getElementById('eoffice-in-img-status');
          if (stEl) stEl.textContent = 'Foto scan berhasil dikompresi dan siap disimpan.';
        } catch (err) {
          UI.toast(err.message || 'Gagal memproses foto scan', 'error');
        }
      });
    }
    if (form) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const rec = {
          id: item.id,
          agenda_no: String(fd.get('agenda_no') || '').trim() || generateAgendaNumber(d.eoffice_incoming, todayISO()),
          letter_no: String(fd.get('letter_no') || '').trim(),
          letter_date: String(fd.get('letter_date') || todayISO()),
          received_date: String(fd.get('received_date') || todayISO()),
          sender: String(fd.get('sender') || '').trim(),
          subject: String(fd.get('subject') || '').trim(),
          classification: String(fd.get('classification') || '000'),
          priority: String(fd.get('priority') || 'Biasa'),
          status: String(fd.get('status') || 'Baru'),
          summary: String(fd.get('summary') || '').trim(),
          attachment_url: String(fd.get('attachment_url') || '').trim(),
          attachment_image: String(fd.get('attachment_image') || ''),
        };
        if (isEdit) {
          const idx = d.eoffice_incoming.findIndex((x) => x.id === item.id);
          if (idx >= 0) d.eoffice_incoming[idx] = rec;
        } else {
          d.eoffice_incoming.unshift(rec);
        }
        saveTenantData(tenant, d);
        UI.closeModal();
        UI.toast(isEdit ? 'Surat masuk diperbarui.' : `Surat masuk ${rec.agenda_no} berhasil diregistrasi.`, 'success');
        rerender();
      });
    }
  }

  /* ---------------- MODAL FORM: BUAT DISPOSISI ---------------- */
  function openDispositionModal(tenant, incomingItem, rerender) {
    const d = ensureData(tenant);
    const units = d.eoffice_config.units || DEFAULT_UNITS;
    const incomingOptions = d.eoffice_incoming
      .map(
        (inc) =>
          `<option value="${escapeHtml(inc.id)}" ${incomingItem && incomingItem.id === inc.id ? 'selected' : ''}>${escapeHtml(inc.agenda_no)} — ${escapeHtml(inc.subject)} (${escapeHtml(inc.sender)})</option>`
      )
      .join('');

    openFormModal(
      'Terbitkan Disposisi Surat Masuk',
      `
      <form id="eoffice-disp-form" class="space-y-3.5 text-sm">
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Pilih Surat Masuk *</label>
          <select name="incoming_id" required class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">${incomingOptions}</select>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Diteruskan ke Divisi / Unit *</label>
            <select name="to_unit" required class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              ${units.map((u) => `<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nama PIC / Penerima Tugas</label>
            <input name="to_person" placeholder="Contoh: Rina Kartika (Kepala Keuangan)" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Instruksi Disposisi *</label>
            <select name="instruction" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              ${['Tindak Lanjuti', 'Koordinasikan', 'Buat Jawaban Resmi', 'Hadiri / Wakili', 'Telaah & Laporkan', 'Arsipkan'].map((ins) => `<option value="${ins}">${ins}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tingkat Urgensi</label>
            <select name="urgency" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              ${['Biasa', 'Segera', 'Sangat Segera'].map((u) => `<option value="${u}">${u}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tenggat Waktu *</label>
            <input type="date" name="deadline" required value="${escapeHtml(offsetDateISO(3))}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">No. WhatsApp PIC (Opsional untuk pengingat)</label>
          <input name="to_wa" placeholder="Contoh: 6281234567890" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Catatan Pimpinan / Arahan Khusus</label>
          <textarea name="note" rows="3" placeholder="Tuliskan arahan konkret yang perlu ditindaklanjuti..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"></textarea>
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">Kirim Disposisi</button>
        </div>
      </form>
    `
    );

    const form = document.getElementById('eoffice-disp-form');
    if (form) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const incId = String(fd.get('incoming_id') || '');
        const inc = d.eoffice_incoming.find((x) => x.id === incId);
        if (!inc) {
          UI.toast('Surat masuk tidak ditemukan.', 'error');
          return;
        }
        const disp = {
          id: 'disp-' + Date.now(),
          incoming_id: inc.id,
          agenda_no: inc.agenda_no,
          letter_subject: inc.subject,
          from_role: d.eoffice_config.signer_title || 'Direktur Utama',
          to_unit: String(fd.get('to_unit') || ''),
          to_person: String(fd.get('to_person') || '').trim(),
          to_wa: String(fd.get('to_wa') || '').trim(),
          instruction: String(fd.get('instruction') || 'Tindak Lanjuti'),
          urgency: String(fd.get('urgency') || 'Biasa'),
          deadline: String(fd.get('deadline') || offsetDateISO(3)),
          note: String(fd.get('note') || '').trim(),
          status: 'Menunggu',
          followup_note: '',
          created_at: todayISO(),
          completed_at: '',
        };
        d.eoffice_dispositions.unshift(disp);
        if (inc.status === 'Baru') inc.status = 'Didisposisikan';
        saveTenantData(tenant, d);
        UI.closeModal();
        UI.toast(`Disposisi untuk ${disp.to_unit} berhasil diterbitkan.`, 'success');
        rerender();
      });
    }
  }

  /* ---------------- MODAL FORM: SURAT KELUAR ---------------- */
  function openOutgoingModal(tenant, existing, role, rerender) {
    const d = ensureData(tenant);
    const cfg = d.eoffice_config;
    const isEdit = !!existing;
    const defaultNo = generateLetterNumber(cfg, d.eoffice_outgoing, 'ND', todayISO());
    const item = existing || {
      id: 'out-' + Date.now(),
      letter_no: defaultNo,
      template_key: 'ND',
      letter_date: todayISO(),
      recipient: '',
      recipient_org: '',
      subject: '',
      classification: '000',
      priority: 'Biasa',
      attachment_note: '-',
      cc_list: '',
      body: '',
      signer_name: cfg.signer_name || 'Direktur Utama',
      signer_title: cfg.signer_title || 'Direktur Utama',
      status: role === 'pimpinan' ? 'Menunggu TTE' : 'Menunggu TTE',
      verify_code: '',
      signed_at: '',
    };

    const tplBtns = Object.keys(LETTER_TEMPLATES)
      .map(
        (k) =>
          `<button type="button" data-tpl="${k}" class="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:border-blue-300 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap">${escapeHtml(LETTER_TEMPLATES[k].label)}</button>`
      )
      .join('');

    const classOpts = d.eoffice_classifications
      .map((c) => `<option value="${escapeHtml(c.code)}" ${item.classification === c.code ? 'selected' : ''}>${escapeHtml(c.code)} — ${escapeHtml(c.name)}</option>`)
      .join('');

    openFormModal(
      isEdit ? 'Edit Draft Surat Keluar' : 'Buat Surat Keluar & Penomoran Otomatis',
      `
      <form id="eoffice-out-form" class="space-y-3.5 text-sm">
        ${
          !isEdit
            ? `<div>
                <div class="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Pilih Template Cepat (Isi Otomatis + Kode Nomor):</div>
                <div class="flex flex-wrap gap-1.5">${tplBtns}</div>
              </div>`
            : ''
        }
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nomor Surat Resmi *</label>
            <input name="letter_no" required value="${escapeHtml(item.letter_no)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tanggal Surat *</label>
            <input type="date" name="letter_date" required value="${escapeHtml(item.letter_date)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tujuan / Penerima *</label>
            <input name="recipient" required placeholder="Contoh: Direktur Utama PT Maju Bersama" value="${escapeHtml(item.recipient)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Instansi / Alamat Tujuan</label>
            <input name="recipient_org" placeholder="Contoh: Jakarta Selatan" value="${escapeHtml(item.recipient_org || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Perihal Surat *</label>
          <input name="subject" required value="${escapeHtml(item.subject)}" placeholder="Perihal resmi surat keluar..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Klasifikasi</label>
            <select name="classification" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">${classOpts}</select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Sifat Surat</label>
            <select name="priority" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              ${['Biasa', 'Penting', 'Segera', 'Rahasia'].map((p) => `<option value="${p}" ${item.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Lampiran</label>
            <input name="attachment_note" value="${escapeHtml(item.attachment_note || '-')}" placeholder="Contoh: 1 Berkas" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Isi Naskah Surat *</label>
          <textarea name="body" rows="6" required placeholder="Tuliskan isi lengkap surat resmi..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 leading-relaxed">${escapeHtml(item.body || '')}</textarea>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Penandatangan</label>
            <input name="signer_name" value="${escapeHtml(item.signer_name || cfg.signer_name)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Jabatan Penandatangan</label>
            <input name="signer_title" value="${escapeHtml(item.signer_title || cfg.signer_title)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tembusan (Opsional)</label>
            <input name="cc_list" value="${escapeHtml(item.cc_list || '')}" placeholder="Arsip, Divisi Keuangan" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div class="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div class="text-xs text-slate-500">Status awal: <strong>${isEdit ? escapeHtml(item.status) : 'Menunggu TTE Pimpinan'}</strong></div>
          <div class="flex gap-2">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Batal</button>
            <button type="submit" name="mode" value="draft" class="px-3.5 py-2 rounded-lg border border-blue-600 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 font-medium">Simpan Draft</button>
            <button type="submit" name="mode" value="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">Ajukan TTE Pimpinan</button>
          </div>
        </div>
      </form>
    `,
      'max-w-2xl'
    );

    const form = document.getElementById('eoffice-out-form');
    if (form) {
      let submitMode = 'submit';
      form.querySelectorAll('button[type="submit"]').forEach((btn) => {
        btn.addEventListener('click', () => {
          submitMode = btn.value || 'submit';
        });
      });
      form.querySelectorAll('[data-tpl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tpl = LETTER_TEMPLATES[btn.getAttribute('data-tpl')];
          if (!tpl) return;
          const dateVal = form.querySelector('input[name="letter_date"]').value || todayISO();
          form.querySelector('input[name="letter_no"]').value = generateLetterNumber(cfg, d.eoffice_outgoing, tpl.code, dateVal);
          form.querySelector('select[name="classification"]').value = tpl.classification;
          form.querySelector('input[name="subject"]').value = tpl.subject;
          form.querySelector('textarea[name="body"]').value = tpl.body;
          UI.toast(`Template ${tpl.label} diterapkan.`, 'info');
        });
      });
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const rec = {
          id: item.id,
          letter_no: String(fd.get('letter_no') || '').trim(),
          letter_date: String(fd.get('letter_date') || todayISO()),
          recipient: String(fd.get('recipient') || '').trim(),
          recipient_org: String(fd.get('recipient_org') || '').trim(),
          subject: String(fd.get('subject') || '').trim(),
          classification: String(fd.get('classification') || '000'),
          priority: String(fd.get('priority') || 'Biasa'),
          attachment_note: String(fd.get('attachment_note') || '-').trim(),
          cc_list: String(fd.get('cc_list') || '').trim(),
          body: String(fd.get('body') || '').trim(),
          signer_name: String(fd.get('signer_name') || cfg.signer_name).trim(),
          signer_title: String(fd.get('signer_title') || cfg.signer_title).trim(),
          status: submitMode === 'draft' ? 'Draft' : 'Menunggu TTE',
          verify_code: item.status === 'Disetujui & Terbit' ? item.verify_code : '',
          signed_at: item.status === 'Disetujui & Terbit' ? item.signed_at : '',
        };
        if (isEdit) {
          const idx = d.eoffice_outgoing.findIndex((x) => x.id === item.id);
          if (idx >= 0) d.eoffice_outgoing[idx] = rec;
        } else {
          d.eoffice_outgoing.unshift(rec);
        }
        saveTenantData(tenant, d);
        UI.closeModal();
        UI.toast(submitMode === 'draft' ? 'Draft surat keluar disimpan.' : `Surat ${rec.letter_no} diajukan untuk TTE Pimpinan.`, 'success');
        rerender();
      });
    }
  }

  /* ---------------- MODAL FORM: ARSIP DIGITAL ---------------- */
  function openArchiveModal(tenant, existing, rerender) {
    const d = ensureData(tenant);
    const isEdit = !!existing;
    const item = existing || {
      id: 'arc-' + Date.now(),
      doc_no: '',
      title: '',
      classification: (d.eoffice_classifications[0] && d.eoffice_classifications[0].code) || '000',
      doc_date: todayISO(),
      retention_years: 5,
      retention_until: addYearsISO(todayISO(), 5),
      physical_location: 'Lemari A · Ordner 01',
      access_level: 'Umum',
      file_url: '',
      notes: '',
      status: 'Aktif',
    };

    const classOpts = d.eoffice_classifications
      .map((c) => `<option value="${escapeHtml(c.code)}" data-ret="${c.retention_years}" ${item.classification === c.code ? 'selected' : ''}>${escapeHtml(c.code)} — ${escapeHtml(c.name)} (JRA ${c.retention_years} thn)</option>`)
      .join('');

    openFormModal(
      isEdit ? 'Edit Dokumen Arsip Digital' : 'Simpan Dokumen ke Arsip Digital',
      `
      <form id="eoffice-arc-form" class="space-y-3.5 text-sm">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nomor Dokumen / Surat *</label>
            <input name="doc_no" required placeholder="Contoh: MOU/012/NKM/2026" value="${escapeHtml(item.doc_no)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Kode Klasifikasi &amp; JRA *</label>
            <select name="classification" id="eoffice-arc-class" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">${classOpts}</select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Judul / Nama Dokumen *</label>
          <input name="title" required placeholder="Contoh: Perjanjian Sewa Gedung Kantor Pusat 2026-2028" value="${escapeHtml(item.title)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tanggal Dokumen</label>
            <input type="date" name="doc_date" value="${escapeHtml(item.doc_date)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Retensi / Berlaku s.d.</label>
            <input type="date" name="retention_until" value="${escapeHtml(item.retention_until)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tingkat Akses</label>
            <select name="access_level" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              ${['Umum', 'Terbatas', 'Rahasia'].map((a) => `<option value="${a}" ${item.access_level === a ? 'selected' : ''}>${a}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Lokasi Penyimpanan Fisik / Rak</label>
            <input name="physical_location" value="${escapeHtml(item.physical_location || '')}" placeholder="Contoh: Lemari B · Rak 2 · Ordner Legal" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tautan File Digital (PDF / Drive)</label>
            <input name="file_url" type="url" value="${escapeHtml(item.file_url || '')}" placeholder="https://drive.google.com/..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Keterangan / Kata Kunci Pencarian</label>
          <textarea name="notes" rows="2" placeholder="Catatan isi dokumen, pihak terkait, atau status perpanjangan..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">${escapeHtml(item.notes || '')}</textarea>
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">${isEdit ? 'Simpan Perubahan' : 'Arsipkan Dokumen'}</button>
        </div>
      </form>
    `
    );

    const form = document.getElementById('eoffice-arc-form');
    if (form) {
      const clsSel = form.querySelector('#eoffice-arc-class');
      if (clsSel && !isEdit) {
        clsSel.addEventListener('change', () => {
          const opt = clsSel.options[clsSel.selectedIndex];
          const yrs = Number(opt && opt.getAttribute('data-ret')) || 5;
          const docDate = form.querySelector('input[name="doc_date"]').value || todayISO();
          form.querySelector('input[name="retention_until"]').value = addYearsISO(docDate, yrs);
        });
      }
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const rec = {
          id: item.id,
          doc_no: String(fd.get('doc_no') || '').trim(),
          title: String(fd.get('title') || '').trim(),
          classification: String(fd.get('classification') || '000'),
          doc_date: String(fd.get('doc_date') || todayISO()),
          retention_until: String(fd.get('retention_until') || addYearsISO(todayISO(), 5)),
          physical_location: String(fd.get('physical_location') || '').trim(),
          access_level: String(fd.get('access_level') || 'Umum'),
          file_url: String(fd.get('file_url') || '').trim(),
          notes: String(fd.get('notes') || '').trim(),
          status: item.status || 'Aktif',
        };
        if (isEdit) {
          const idx = d.eoffice_archives.findIndex((x) => x.id === item.id);
          if (idx >= 0) d.eoffice_archives[idx] = rec;
        } else {
          d.eoffice_archives.unshift(rec);
        }
        saveTenantData(tenant, d);
        UI.closeModal();
        UI.toast(isEdit ? 'Arsip digital diperbarui.' : 'Dokumen berhasil disimpan ke Arsip Digital.', 'success');
        rerender();
      });
    }
  }

  /* ---------------- MODAL FORM: NOTULEN RAPAT & MEMO ---------------- */
  function openMinuteModal(tenant, rerender) {
    const d = ensureData(tenant);
    openFormModal(
      'Catat Notulen Rapat (Minutes of Meeting)',
      `
      <form id="eoffice-mom-form" class="space-y-3.5 text-sm">
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Judul / Agenda Rapat *</label>
          <input name="title" required placeholder="Contoh: Rapat Koordinasi Bulanan Manajemen & Operasional" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tanggal Rapat *</label>
            <input type="date" name="meeting_date" required value="${escapeHtml(todayISO())}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Waktu</label>
            <input name="meeting_time" value="09:00 - 11:00 WIB" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Lokasi / Link</label>
            <input name="location" value="Ruang Rapat Utama" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Pimpinan Rapat</label>
            <input name="chair" value="${escapeHtml(d.eoffice_config.signer_name || 'Direktur Utama')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Peserta Hadir</label>
            <input name="attendees" placeholder="Seluruh Kepala Divisi, Sekretaris" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Ringkasan Pembahasan &amp; Keputusan *</label>
          <textarea name="decisions" rows="3" required placeholder="1. Penetapan target proyek Q4&#10;2. Digitalisasi seluruh arsip kontrak sebelum akhir bulan" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"></textarea>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Action Items (Satu per baris, format: Tugas | PIC | YYYY-MM-DD)</label>
          <textarea name="actions_raw" rows="3" placeholder="Finalisasi kontrak vendor | Divisi Legal | ${offsetDateISO(5)}&#10;Kirim laporan kas bulanan | Divisi Keuangan | ${offsetDateISO(3)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"></textarea>
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">Simpan Notulen</button>
        </div>
      </form>
    `,
      'max-w-2xl'
    );

    const form = document.getElementById('eoffice-mom-form');
    if (form) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const rawLines = String(fd.get('actions_raw') || '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        const actionItems = rawLines.map((line, idx) => {
          const parts = line.split('|').map((p) => p.trim());
          return {
            id: 'ai-' + Date.now() + '-' + idx,
            task: parts[0] || line,
            pic: parts[1] || 'Sekretariat',
            due: /^\d{4}-\d{2}-\d{2}$/.test(parts[2] || '') ? parts[2] : offsetDateISO(5),
            done: false,
          };
        });
        d.eoffice_minutes.unshift({
          id: 'mom-' + Date.now(),
          title: String(fd.get('title') || '').trim(),
          meeting_date: String(fd.get('meeting_date') || todayISO()),
          meeting_time: String(fd.get('meeting_time') || '09:00 WIB').trim(),
          location: String(fd.get('location') || 'Ruang Rapat').trim(),
          chair: String(fd.get('chair') || '').trim(),
          attendees: String(fd.get('attendees') || '').trim(),
          decisions: String(fd.get('decisions') || '').trim(),
          action_items: actionItems,
        });
        saveTenantData(tenant, d);
        UI.closeModal();
        UI.toast('Notulen rapat berhasil disimpan.', 'success');
        rerender();
      });
    }
  }

  function openMemoModal(tenant, rerender) {
    const d = ensureData(tenant);
    const units = ['Seluruh Divisi'].concat(d.eoffice_config.units || DEFAULT_UNITS);
    openFormModal(
      'Terbitkan Memo / Pengumuman Internal',
      `
      <form id="eoffice-memo-form" class="space-y-3.5 text-sm">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nomor Memo</label>
            <input name="memo_no" required value="${escapeHtml(generateMemoNumber(d.eoffice_memos, todayISO()))}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Target Divisi</label>
            <select name="target_unit" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              ${units.map((u) => `<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Judul Memo / Pengumuman *</label>
            <input name="title" required placeholder="Contoh: Jadwal Penutupan Buku & Pengumpulan Kwitansi Akhir Bulan" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Prioritas</label>
            <select name="priority" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              <option value="Biasa">Biasa</option>
              <option value="Penting">Penting</option>
              <option value="Segera">Segera</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Isi Memo Internal *</label>
          <textarea name="content" rows="4" required placeholder="Tuliskan informasi atau instruksi internal perusahaan..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"></textarea>
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">Publikasikan Memo</button>
        </div>
      </form>
    `
    );

    const form = document.getElementById('eoffice-memo-form');
    if (form) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        d.eoffice_memos.unshift({
          id: 'memo-' + Date.now(),
          memo_no: String(fd.get('memo_no') || '').trim(),
          memo_date: todayISO(),
          author: d.eoffice_config.signer_title || 'Sekretariat',
          target_unit: String(fd.get('target_unit') || 'Seluruh Divisi'),
          priority: String(fd.get('priority') || 'Biasa'),
          title: String(fd.get('title') || '').trim(),
          content: String(fd.get('content') || '').trim(),
          read_count: 1,
        });
        saveTenantData(tenant, d);
        UI.closeModal();
        UI.toast('Memo internal berhasil dipublikasikan.', 'success');
        rerender();
      });
    }
  }

  /* ---------------- RENDER TAB 1: DASHBOARD ---------------- */
  function renderDashboard(container, tenant, role, rerender) {
    const d = ensureData(tenant);
    const curMonth = todayISO().slice(0, 7);
    const inThisMonth = d.eoffice_incoming.filter((x) => String(x.received_date || '').startsWith(curMonth)).length;
    const pendingDisp = d.eoffice_dispositions.filter((x) => x.status !== 'Selesai');
    const pendingSign = d.eoffice_outgoing.filter((x) => x.status === 'Menunggu TTE');
    const signedOut = d.eoffice_outgoing.filter((x) => x.status === 'Disetujui & Terbit').length;
    const expiringArchives = d.eoffice_archives.filter((a) => {
      const rem = daysUntil(a.retention_until);
      return rem !== null && rem <= 60;
    });

    const priorityDisps = pendingDisp.slice(0, 5);
    const recentMoms = d.eoffice_minutes.slice(0, 3);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Ringkasan E-Office &amp; Tata Naskah</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">${escapeHtml(tenant.name)} · Kode Organisasi <span class="font-mono font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(d.eoffice_config.org_code)}</span> · ${escapeHtml(formatDateID(todayISO()))}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${
              role !== 'staf'
                ? `<button id="eo-dash-add-in" class="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0">+ Surat Masuk</button>`
                : ''
            }
            <button id="eo-dash-add-out" class="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0">+ Buat Surat Keluar</button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div class="text-xs font-medium text-slate-500 dark:text-slate-400">Surat Masuk</div>
            <div class="mt-1.5 flex items-baseline justify-between">
              <div class="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">${d.eoffice_incoming.length}</div>
              <div class="text-xs text-slate-500 dark:text-slate-400 tabular-nums">${inThisMonth} bulan ini</div>
            </div>
          </div>
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div class="text-xs font-medium text-slate-500 dark:text-slate-400">Disposisi Aktif</div>
            <div class="mt-1.5 flex items-baseline justify-between">
              <div class="text-2xl font-bold text-amber-600 dark:text-amber-400 font-mono tabular-nums">${pendingDisp.length}</div>
              <div class="text-xs text-slate-500 dark:text-slate-400">perlu tindak lanjut</div>
            </div>
          </div>
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div class="text-xs font-medium text-slate-500 dark:text-slate-400">Surat Keluar &amp; TTE</div>
            <div class="mt-1.5 flex items-baseline justify-between">
              <div class="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">${signedOut}</div>
              <div class="text-xs text-amber-600 dark:text-amber-400 font-medium tabular-nums">${pendingSign.length} tunggu TTE</div>
            </div>
          </div>
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div class="text-xs font-medium text-slate-500 dark:text-slate-400">Arsip Digital Terdaftar</div>
            <div class="mt-1.5 flex items-baseline justify-between">
              <div class="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">${d.eoffice_archives.length}</div>
              <div class="text-xs ${expiringArchives.length ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-500 dark:text-slate-400'} tabular-nums">${expiringArchives.length} mendekati JRA</div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 class="font-semibold text-sm text-slate-900 dark:text-white">Antrean Disposisi &amp; Tindak Lanjut</h3>
              <span class="text-xs text-slate-500 tabular-nums">${pendingDisp.length} aktif</span>
            </div>
            <div class="divide-y divide-slate-100 dark:divide-slate-800">
              ${
                priorityDisps.length
                  ? priorityDisps
                      .map((dp) => {
                        const rem = daysUntil(dp.deadline);
                        const dueLabel = rem === null ? '' : rem < 0 ? `Lewat ${Math.abs(rem)} hari` : rem === 0 ? 'Jatuh tempo hari ini' : `Sisa ${rem} hari`;
                        return `
                        <div class="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <div class="min-w-0">
                            <div class="text-sm font-semibold text-slate-900 dark:text-white truncate">${escapeHtml(dp.letter_subject)}</div>
                            <div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                              <span class="font-mono">${escapeHtml(dp.agenda_no)}</span>
                              <span>·</span>
                              <span>${escapeHtml(dp.to_unit)}</span>
                              <span>·</span>
                              <span>${escapeHtml(dp.instruction)}</span>
                            </div>
                          </div>
                          <div class="flex items-center gap-3 shrink-0 text-xs">
                            <span class="${priorityClass(dp.urgency)}">${escapeHtml(dp.urgency)}</span>
                            <span class="text-slate-400">·</span>
                            <span class="${rem !== null && rem <= 1 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-500'} tabular-nums">${escapeHtml(dueLabel)}</span>
                          </div>
                        </div>`;
                      })
                      .join('')
                  : '<div class="px-5 py-8 text-center text-sm text-slate-500">Seluruh disposisi sudah ditindaklanjuti.</div>'
              }
            </div>
          </div>

          <div class="lg:col-span-5 space-y-5">
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 class="font-semibold text-sm text-slate-900 dark:text-white">Menunggu Tanda Tangan QR (TTE)</h3>
                <span class="text-xs text-amber-600 dark:text-amber-400 font-semibold tabular-nums">${pendingSign.length} surat</span>
              </div>
              <div class="divide-y divide-slate-100 dark:divide-slate-800">
                ${
                  pendingSign.length
                    ? pendingSign
                        .slice(0, 4)
                        .map(
                          (out) => `
                        <div class="px-5 py-3 flex items-center justify-between gap-3">
                          <div class="min-w-0">
                            <div class="text-sm font-medium text-slate-900 dark:text-white truncate">${escapeHtml(out.subject)}</div>
                            <div class="text-xs text-slate-500 font-mono mt-0.5">${escapeHtml(out.letter_no)} · ${escapeHtml(out.recipient)}</div>
                          </div>
                          ${
                            role !== 'staf'
                              ? `<button data-quick-sign="${escapeHtml(out.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0">TTE QR</button>`
                              : `<span class="text-xs text-amber-600 font-medium whitespace-nowrap">Menunggu</span>`
                          }
                        </div>`
                        )
                        .join('')
                    : '<div class="px-5 py-6 text-center text-xs text-slate-500">Tidak ada surat menunggu tanda tangan pimpinan.</div>'
                }
              </div>
            </div>

            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 class="font-semibold text-sm text-slate-900 dark:text-white">Pengingat Retensi &amp; Masa Berlaku Arsip</h3>
                <span class="text-xs text-slate-500 tabular-nums">≤ 60 hari</span>
              </div>
              <div class="divide-y divide-slate-100 dark:divide-slate-800">
                ${
                  expiringArchives.length
                    ? expiringArchives
                        .slice(0, 4)
                        .map((a) => {
                          const rem = daysUntil(a.retention_until);
                          return `
                          <div class="px-5 py-3 flex items-center justify-between gap-3">
                            <div class="min-w-0">
                              <div class="text-sm font-medium text-slate-900 dark:text-white truncate">${escapeHtml(a.title)}</div>
                              <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(a.doc_no)} · ${escapeHtml(a.physical_location || 'Digital')}</div>
                            </div>
                            <div class="text-xs font-semibold tabular-nums whitespace-nowrap ${rem <= 15 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}">
                              ${rem < 0 ? `Lewat ${Math.abs(rem)} hr` : `${rem} hr lagi`}
                            </div>
                          </div>`;
                        })
                        .join('')
                    : '<div class="px-5 py-6 text-center text-xs text-slate-500">Semua dokumen arsip masih dalam masa berlaku aman.</div>'
                }
              </div>
            </div>
          </div>
        </div>

        ${
          recentMoms.length
            ? `
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 class="font-semibold text-sm text-slate-900 dark:text-white">Notulen Rapat Terbaru</h3>
              <span class="text-xs text-slate-500 tabular-nums">${d.eoffice_minutes.length} notulen tercatat</span>
            </div>
            <div class="divide-y divide-slate-100 dark:divide-slate-800">
              ${recentMoms
                .map((m) => {
                  const totalAi = (m.action_items || []).length;
                  const doneAi = (m.action_items || []).filter((x) => x.done).length;
                  return `
                  <div class="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div class="text-sm font-semibold text-slate-900 dark:text-white">${escapeHtml(m.title)}</div>
                      <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(formatDateID(m.meeting_date))} · ${escapeHtml(m.location)} · Pimpinan: ${escapeHtml(m.chair)}</div>
                    </div>
                    <div class="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums whitespace-nowrap">Action Items: ${doneAi}/${totalAi} selesai</div>
                  </div>`;
                })
                .join('')}
            </div>
          </div>`
            : ''
        }
      </div>
    `;

    const btnIn = container.querySelector('#eo-dash-add-in');
    if (btnIn) btnIn.addEventListener('click', () => openIncomingModal(tenant, null, rerender));
    const btnOut = container.querySelector('#eo-dash-add-out');
    if (btnOut) btnOut.addEventListener('click', () => openOutgoingModal(tenant, null, role, rerender));

    container.querySelectorAll('[data-quick-sign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-quick-sign');
        const out = d.eoffice_outgoing.find((x) => x.id === id);
        if (!out) return;
        out.status = 'Disetujui & Terbit';
        out.signed_at = todayISO();
        out.verify_code = generateVerifyCode(out.letter_no, out.signer_name, out.signed_at);
        saveTenantData(tenant, d);
        UI.toast(`Surat ${out.letter_no} disetujui & ditandatangani elektronik (${out.verify_code}).`, 'success');
        rerender();
      });
    });
  }

  /* ---------------- RENDER TAB 2: SURAT MASUK ---------------- */
  function renderIncoming(container, tenant, role, rerender) {
    const d = ensureData(tenant);
    const q = uiState.inSearch.trim().toLowerCase();
    const filtered = d.eoffice_incoming.filter((item) => {
      if (uiState.inStatus !== 'ALL' && item.status !== uiState.inStatus) return false;
      if (uiState.inPriority !== 'ALL' && item.priority !== uiState.inPriority) return false;
      if (q) {
        const hay = `${item.agenda_no} ${item.letter_no} ${item.sender} ${item.subject} ${item.classification}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Buku Agenda Surat Masuk</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Registrasi surat masuk, penerbitan lembar disposisi, dan pengarsipan otomatis.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="eo-in-csv" class="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0">Ekspor CSV</button>
            <button id="eo-in-add" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0">+ Registrasi Surat Masuk</button>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col md:flex-row gap-3">
          <input id="eo-in-search" value="${escapeHtml(uiState.inSearch)}" placeholder="Cari no. agenda, no. surat, pengirim, atau perihal..." class="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          <div class="flex gap-2">
            <select id="eo-in-status" class="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              <option value="ALL">Semua Status</option>
              ${['Baru', 'Didisposisikan', 'Diproses', 'Selesai'].map((s) => `<option value="${s}" ${uiState.inStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
            <select id="eo-in-priority" class="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              <option value="ALL">Semua Sifat</option>
              ${['Biasa', 'Penting', 'Segera', 'Sangat Segera', 'Rahasia'].map((p) => `<option value="${p}" ${uiState.inPriority === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th class="px-4 py-3 font-semibold">No. Agenda / Surat</th>
                  <th class="px-4 py-3 font-semibold">Pengirim &amp; Perihal</th>
                  <th class="px-4 py-3 font-semibold">Tgl Terima</th>
                  <th class="px-4 py-3 font-semibold">Sifat · Status</th>
                  <th class="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${
                  filtered.length
                    ? filtered
                        .map((item) => {
                          const dispCount = d.eoffice_dispositions.filter((dp) => dp.incoming_id === item.id).length;
                          return `
                          <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td class="px-4 py-3 align-top whitespace-nowrap">
                              <div class="font-mono text-xs font-semibold text-slate-900 dark:text-white">${escapeHtml(item.agenda_no)}</div>
                              <div class="font-mono text-[11px] text-slate-500 mt-0.5">${escapeHtml(item.letter_no)}</div>
                              <div class="text-[11px] text-slate-400 mt-0.5">Kode ${escapeHtml(item.classification || '000')}</div>
                            </td>
                            <td class="px-4 py-3 align-top max-w-md">
                              <div class="font-semibold text-slate-900 dark:text-white">${escapeHtml(item.subject)}</div>
                              <div class="text-xs text-slate-600 dark:text-slate-300 mt-0.5">${escapeHtml(item.sender)}</div>
                              ${item.summary ? `<div class="text-xs text-slate-500 mt-1 line-clamp-2">${escapeHtml(item.summary)}</div>` : ''}
                              <div class="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-x-2">
                                <span>${dispCount} disposisi</span>
                                ${item.attachment_url ? `<span>·</span><a href="${escapeHtml(item.attachment_url)}" target="_blank" rel="noopener noreferrer" class="text-blue-600 dark:text-blue-400 hover:underline">Buka Tautan PDF</a>` : ''}
                                ${item.attachment_image ? `<span>·</span><button data-in-view-img="${escapeHtml(item.id)}" class="text-blue-600 dark:text-blue-400 hover:underline">Lihat Scan</button>` : ''}
                              </div>
                            </td>
                            <td class="px-4 py-3 align-top whitespace-nowrap text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                              <div>${escapeHtml(formatDateID(item.received_date))}</div>
                              <div class="text-[11px] text-slate-400">Surat: ${escapeHtml(formatDateID(item.letter_date))}</div>
                            </td>
                            <td class="px-4 py-3 align-top whitespace-nowrap text-xs">
                              <div class="${priorityClass(item.priority)}">${escapeHtml(item.priority)}</div>
                              <div class="mt-0.5 ${statusClass(item.status)}">${escapeHtml(item.status)}</div>
                            </td>
                            <td class="px-4 py-3 align-top text-right whitespace-nowrap">
                              <div class="inline-flex items-center gap-1.5">
                                <button data-in-disp="${escapeHtml(item.id)}" class="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">Disposisi</button>
                                <button data-in-print="${escapeHtml(item.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Cetak</button>
                                <button data-in-archive="${escapeHtml(item.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Arsipkan</button>
                                <button data-in-edit="${escapeHtml(item.id)}" class="px-2 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white">Edit</button>
                              </div>
                            </td>
                          </tr>`;
                        })
                        .join('')
                    : `<tr><td colspan="5" class="px-4 py-10 text-center text-sm text-slate-500">Belum ada surat masuk yang sesuai filter.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#eo-in-add');
    if (addBtn) addBtn.addEventListener('click', () => openIncomingModal(tenant, null, rerender));
    const csvBtn = container.querySelector('#eo-in-csv');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        downloadCsv(
          `agenda-surat-masuk-${todayISO()}.csv`,
          ['No Agenda', 'No Surat', 'Tgl Surat', 'Tgl Terima', 'Pengirim', 'Perihal', 'Klasifikasi', 'Sifat', 'Status'],
          filtered.map((x) => [x.agenda_no, x.letter_no, x.letter_date, x.received_date, x.sender, x.subject, x.classification, x.priority, x.status])
        );
        UI.toast('Buku Agenda Surat Masuk berhasil diekspor ke CSV.', 'success');
      });
    }
    const searchEl = container.querySelector('#eo-in-search');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        uiState.inSearch = e.target.value;
        rerender();
      });
    }
    const statusEl = container.querySelector('#eo-in-status');
    if (statusEl) {
      statusEl.addEventListener('change', (e) => {
        uiState.inStatus = e.target.value;
        rerender();
      });
    }
    const prioEl = container.querySelector('#eo-in-priority');
    if (prioEl) {
      prioEl.addEventListener('change', (e) => {
        uiState.inPriority = e.target.value;
        rerender();
      });
    }

    container.querySelectorAll('[data-in-disp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inc = d.eoffice_incoming.find((x) => x.id === btn.getAttribute('data-in-disp'));
        if (inc) openDispositionModal(tenant, inc, rerender);
      });
    });
    container.querySelectorAll('[data-in-print]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inc = d.eoffice_incoming.find((x) => x.id === btn.getAttribute('data-in-print'));
        if (!inc) return;
        const rel = d.eoffice_dispositions.filter((dp) => dp.incoming_id === inc.id);
        openPrintDispositionSheet(tenant, inc, rel);
      });
    });
    container.querySelectorAll('[data-in-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inc = d.eoffice_incoming.find((x) => x.id === btn.getAttribute('data-in-edit'));
        if (inc) openIncomingModal(tenant, inc, rerender);
      });
    });
    container.querySelectorAll('[data-in-view-img]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inc = d.eoffice_incoming.find((x) => x.id === btn.getAttribute('data-in-view-img'));
        if (!inc || !inc.attachment_image) return;
        openFormModal(
          `Lampiran Scan — ${inc.agenda_no}`,
          `<div class="space-y-3"><img src="${escapeHtml(inc.attachment_image)}" alt="Scan Surat" class="w-full rounded-lg border border-slate-200 dark:border-slate-700"/><div class="text-xs text-slate-500">${escapeHtml(inc.subject)}</div></div>`,
          'max-w-2xl'
        );
      });
    });
    container.querySelectorAll('[data-in-archive]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inc = d.eoffice_incoming.find((x) => x.id === btn.getAttribute('data-in-archive'));
        if (!inc) return;
        const already = d.eoffice_archives.some((a) => a.doc_no === inc.letter_no);
        if (already) {
          UI.toast('Surat ini sudah tercatat di Arsip Digital.', 'info');
          return;
        }
        const clsObj = d.eoffice_classifications.find((c) => c.code === inc.classification) || { retention_years: 5 };
        d.eoffice_archives.unshift({
          id: 'arc-' + Date.now(),
          doc_no: inc.letter_no || inc.agenda_no,
          title: `[Surat Masuk] ${inc.subject}`,
          classification: inc.classification || '000',
          doc_date: inc.letter_date || todayISO(),
          retention_until: addYearsISO(inc.letter_date || todayISO(), clsObj.retention_years || 5),
          physical_location: `Ordner Surat Masuk ${parseDateParts(inc.received_date).year}`,
          access_level: inc.priority === 'Rahasia' ? 'Rahasia' : 'Umum',
          file_url: inc.attachment_url || '',
          notes: `Pengirim: ${inc.sender}. ${inc.summary || ''}`.trim(),
          status: 'Aktif',
        });
        inc.status = 'Selesai';
        saveTenantData(tenant, d);
        UI.toast(`Surat ${inc.agenda_no} berhasil masuk Arsip Digital.`, 'success');
        rerender();
      });
    });
  }

  /* ---------------- RENDER TAB 3: SURAT KELUAR & TTE QR ---------------- */
  function renderOutgoing(container, tenant, role, rerender) {
    const d = ensureData(tenant);
    const q = uiState.outSearch.trim().toLowerCase();
    const filtered = d.eoffice_outgoing.filter((item) => {
      if (uiState.outStatus !== 'ALL' && item.status !== uiState.outStatus) return false;
      if (q) {
        const hay = `${item.letter_no} ${item.recipient} ${item.subject} ${item.verify_code || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Surat Keluar, Penomoran &amp; TTE QR</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Generator nomor surat otomatis, template naskah dinas, persetujuan TTE QR, dan cetak Kop Surat A4.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="eo-out-csv" class="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0">Ekspor CSV</button>
            <button id="eo-out-add" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0">+ Buat Surat Keluar</button>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row gap-3">
          <input id="eo-out-search" value="${escapeHtml(uiState.outSearch)}" placeholder="Cari nomor surat, penerima, perihal, atau kode TTE..." class="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          <select id="eo-out-status" class="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
            <option value="ALL">Semua Status</option>
            ${['Draft', 'Menunggu TTE', 'Disetujui & Terbit', 'Ditolak'].map((s) => `<option value="${s}" ${uiState.outStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th class="px-4 py-3 font-semibold">Nomor &amp; Tanggal</th>
                  <th class="px-4 py-3 font-semibold">Tujuan &amp; Perihal</th>
                  <th class="px-4 py-3 font-semibold">Penandatangan</th>
                  <th class="px-4 py-3 font-semibold">Status &amp; Kode TTE</th>
                  <th class="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${
                  filtered.length
                    ? filtered
                        .map((item) => {
                          const canSign = role !== 'staf' && item.status !== 'Disetujui & Terbit';
                          return `
                          <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td class="px-4 py-3 align-top whitespace-nowrap">
                              <div class="font-mono text-xs font-semibold text-slate-900 dark:text-white">${escapeHtml(item.letter_no)}</div>
                              <div class="text-[11px] text-slate-500 mt-0.5 tabular-nums">${escapeHtml(formatDateID(item.letter_date))}</div>
                              <div class="text-[11px] text-slate-400 mt-0.5">Kode ${escapeHtml(item.classification || '000')} · ${escapeHtml(item.priority || 'Biasa')}</div>
                            </td>
                            <td class="px-4 py-3 align-top max-w-md">
                              <div class="font-semibold text-slate-900 dark:text-white">${escapeHtml(item.subject)}</div>
                              <div class="text-xs text-slate-600 dark:text-slate-300 mt-0.5">Kepada: ${escapeHtml(item.recipient)}${item.recipient_org ? ` (${escapeHtml(item.recipient_org)})` : ''}</div>
                            </td>
                            <td class="px-4 py-3 align-top whitespace-nowrap text-xs">
                              <div class="font-medium text-slate-800 dark:text-slate-200">${escapeHtml(item.signer_name)}</div>
                              <div class="text-slate-500">${escapeHtml(item.signer_title)}</div>
                            </td>
                            <td class="px-4 py-3 align-top whitespace-nowrap text-xs">
                              <div class="${statusClass(item.status)}">${escapeHtml(item.status)}</div>
                              ${
                                item.verify_code
                                  ? `<div class="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">${escapeHtml(item.verify_code)}</div>`
                                  : `<div class="text-[11px] text-slate-400 mt-0.5">Belum terbit TTE</div>`
                              }
                            </td>
                            <td class="px-4 py-3 align-top text-right whitespace-nowrap">
                              <div class="inline-flex items-center gap-1.5">
                                ${canSign ? `<button data-out-sign="${escapeHtml(item.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Setujui &amp; TTE</button>` : ''}
                                <button data-out-print="${escapeHtml(item.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Cetak A4</button>
                                <button data-out-wa="${escapeHtml(item.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Kirim WA</button>
                                ${item.status !== 'Disetujui & Terbit' ? `<button data-out-edit="${escapeHtml(item.id)}" class="px-2 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white">Edit</button>` : ''}
                              </div>
                            </td>
                          </tr>`;
                        })
                        .join('')
                    : `<tr><td colspan="5" class="px-4 py-10 text-center text-sm text-slate-500">Belum ada surat keluar sesuai filter.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#eo-out-add');
    if (addBtn) addBtn.addEventListener('click', () => openOutgoingModal(tenant, null, role, rerender));
    const csvBtn = container.querySelector('#eo-out-csv');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        downloadCsv(
          `agenda-surat-keluar-${todayISO()}.csv`,
          ['No Surat', 'Tanggal', 'Tujuan', 'Instansi', 'Perihal', 'Klasifikasi', 'Penandatangan', 'Status', 'Kode TTE'],
          filtered.map((x) => [x.letter_no, x.letter_date, x.recipient, x.recipient_org || '', x.subject, x.classification, x.signer_name, x.status, x.verify_code || ''])
        );
        UI.toast('Buku Agenda Surat Keluar diekspor ke CSV.', 'success');
      });
    }
    const searchEl = container.querySelector('#eo-out-search');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        uiState.outSearch = e.target.value;
        rerender();
      });
    }
    const stEl = container.querySelector('#eo-out-status');
    if (stEl) {
      stEl.addEventListener('change', (e) => {
        uiState.outStatus = e.target.value;
        rerender();
      });
    }

    container.querySelectorAll('[data-out-sign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const out = d.eoffice_outgoing.find((x) => x.id === btn.getAttribute('data-out-sign'));
        if (!out) return;
        out.status = 'Disetujui & Terbit';
        out.signed_at = todayISO();
        out.verify_code = generateVerifyCode(out.letter_no, out.signer_name, out.signed_at);
        // Otomatis masuk Arsip Digital jika belum ada
        if (!d.eoffice_archives.some((a) => a.doc_no === out.letter_no)) {
          const clsObj = d.eoffice_classifications.find((c) => c.code === out.classification) || { retention_years: 5 };
          d.eoffice_archives.unshift({
            id: 'arc-' + Date.now(),
            doc_no: out.letter_no,
            title: `[Surat Keluar] ${out.subject}`,
            classification: out.classification || '000',
            doc_date: out.letter_date,
            retention_until: addYearsISO(out.letter_date, clsObj.retention_years || 5),
            physical_location: `Arsip Surat Keluar ${parseDateParts(out.letter_date).year}`,
            access_level: out.priority === 'Rahasia' ? 'Rahasia' : 'Umum',
            file_url: '',
            notes: `Tujuan: ${out.recipient}. Terverifikasi TTE: ${out.verify_code}.`,
            status: 'Aktif',
          });
        }
        saveTenantData(tenant, d);
        UI.toast(`Surat ${out.letter_no} disetujui dengan TTE QR (${out.verify_code}) & otomatis terarsip.`, 'success');
        rerender();
      });
    });

    container.querySelectorAll('[data-out-print]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const out = d.eoffice_outgoing.find((x) => x.id === btn.getAttribute('data-out-print'));
        if (out) openPrintOutgoingLetter(tenant, out);
      });
    });
    container.querySelectorAll('[data-out-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const out = d.eoffice_outgoing.find((x) => x.id === btn.getAttribute('data-out-edit'));
        if (out) openOutgoingModal(tenant, out, role, rerender);
      });
    });
    container.querySelectorAll('[data-out-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const out = d.eoffice_outgoing.find((x) => x.id === btn.getAttribute('data-out-wa'));
        if (!out) return;
        const msg =
          `*Pemberitahuan Surat Resmi — ${tenant.name}*\n\n` +
          `Kepada Yth. *${out.recipient}*\n` +
          `Nomor Surat: *${out.letter_no}*\n` +
          `Tanggal: ${formatDateID(out.letter_date)}\n` +
          `Perihal: *${out.subject}*\n` +
          (out.verify_code ? `Kode Verifikasi TTE: *${out.verify_code}*\n` : '') +
          `\nMohon konfirmasi penerimaan dokumen ini. Terima kasih.`;
        UI.openWaModal({
          phone: (tenant.settings && tenant.settings.admin_wa) || '',
          recipientName: out.recipient,
          title: `Kirim Notifikasi Surat ${out.letter_no}`,
          message: msg,
        });
      });
    });
  }

  /* ---------------- RENDER TAB 4: DISPOSISI & TRACKING ---------------- */
  function renderDispositions(container, tenant, role, rerender) {
    const d = ensureData(tenant);
    const filtered = d.eoffice_dispositions.filter((dp) => {
      if (uiState.dispFilter === 'ALL') return true;
      return dp.status === uiState.dispFilter;
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Disposisi Digital &amp; Tracking Tindak Lanjut</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Delegasikan surat masuk ke divisi terkait, pantau tenggat, dan catat progres penyelesaian.</p>
          </div>
          ${
            role !== 'staf' && d.eoffice_incoming.length
              ? `<button id="eo-disp-add" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0">+ Terbitkan Disposisi</button>`
              : ''
          }
        </div>

        <div class="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
          ${['ALL', 'Menunggu', 'Diproses', 'Selesai']
            .map(
              (st) => `
            <button data-disp-tab="${st}" class="px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              uiState.dispFilter === st
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }">${st === 'ALL' ? 'Semua' : st}</button>`
            )
            .join('')}
        </div>

        <div class="space-y-3">
          ${
            filtered.length
              ? filtered
                  .map((dp) => {
                    const rem = daysUntil(dp.deadline);
                    return `
                    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div class="space-y-1.5 min-w-0">
                        <div class="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                          <span class="font-mono font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(dp.agenda_no)}</span>
                          <span>·</span>
                          <span class="${priorityClass(dp.urgency)}">${escapeHtml(dp.urgency)}</span>
                          <span>·</span>
                          <span class="${statusClass(dp.status)}">${escapeHtml(dp.status)}</span>
                          <span>·</span>
                          <span class="tabular-nums">Tenggat ${escapeHtml(formatDateID(dp.deadline))}${rem !== null && dp.status !== 'Selesai' ? (rem < 0 ? ` (Lewat ${Math.abs(rem)} hr)` : ` (${rem} hr lagi)`) : ''}</span>
                        </div>
                        <div class="text-base font-semibold text-slate-900 dark:text-white">${escapeHtml(dp.letter_subject)}</div>
                        <div class="text-xs text-slate-600 dark:text-slate-300">
                          <strong>Tujuan:</strong> ${escapeHtml(dp.to_unit)}${dp.to_person ? ` (${escapeHtml(dp.to_person)})` : ''} · <strong>Instruksi:</strong> ${escapeHtml(dp.instruction)}
                        </div>
                        ${dp.note ? `<div class="text-xs text-slate-500 dark:text-slate-400">Arahan Pimpinan: "${escapeHtml(dp.note)}"</div>` : ''}
                        ${dp.followup_note ? `<div class="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-1.5 rounded-lg inline-block mt-1">Tindak Lanjut: ${escapeHtml(dp.followup_note)}</div>` : ''}
                      </div>
                      <div class="flex flex-wrap items-center gap-2 shrink-0">
                        ${
                          dp.status !== 'Selesai'
                            ? `<button data-disp-update="${escapeHtml(dp.id)}" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap">Update Progres</button>`
                            : `<span class="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Tuntas ${escapeHtml(formatDateID(dp.completed_at))}</span>`
                        }
                        <button data-disp-wa="${escapeHtml(dp.id)}" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">Kirim WA</button>
                      </div>
                    </div>`;
                  })
                  .join('')
              : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">Belum ada disposisi pada kategori ini.</div>`
          }
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#eo-disp-add');
    if (addBtn) addBtn.addEventListener('click', () => openDispositionModal(tenant, null, rerender));

    container.querySelectorAll('[data-disp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.dispFilter = btn.getAttribute('data-disp-tab') || 'ALL';
        rerender();
      });
    });

    container.querySelectorAll('[data-disp-update]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dp = d.eoffice_dispositions.find((x) => x.id === btn.getAttribute('data-disp-update'));
        if (!dp) return;
        openFormModal(
          `Update Tindak Lanjut — ${dp.agenda_no}`,
          `
          <form id="eoffice-disp-upd" class="space-y-3.5 text-sm">
            <div class="text-xs text-slate-500">Perihal: <strong class="text-slate-800 dark:text-slate-200">${escapeHtml(dp.letter_subject)}</strong></div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Status Tindak Lanjut</label>
              <select name="status" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                ${['Menunggu', 'Diproses', 'Selesai'].map((s) => `<option value="${s}" ${dp.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Laporan / Catatan Penyelesaian *</label>
              <textarea name="followup_note" rows="3" required placeholder="Jelaskan hasil tindak lanjut atau nomor surat jawaban yang sudah dikirim..." class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">${escapeHtml(dp.followup_note || '')}</textarea>
            </div>
            <div class="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200">Batal</button>
              <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">Simpan Progres</button>
            </div>
          </form>
        `
        );
        const f = document.getElementById('eoffice-disp-upd');
        if (f) {
          f.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const fd = new FormData(f);
            dp.status = String(fd.get('status') || 'Diproses');
            dp.followup_note = String(fd.get('followup_note') || '').trim();
            if (dp.status === 'Selesai') {
              dp.completed_at = todayISO();
              const inc = d.eoffice_incoming.find((x) => x.id === dp.incoming_id);
              const allDone = d.eoffice_dispositions.filter((x) => x.incoming_id === dp.incoming_id).every((x) => x.status === 'Selesai');
              if (inc && allDone) inc.status = 'Selesai';
            } else {
              const inc = d.eoffice_incoming.find((x) => x.id === dp.incoming_id);
              if (inc && inc.status === 'Didisposisikan') inc.status = 'Diproses';
            }
            saveTenantData(tenant, d);
            UI.closeModal();
            UI.toast('Progres tindak lanjut disposisi diperbarui.', 'success');
            rerender();
          });
        }
      });
    });

    container.querySelectorAll('[data-disp-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dp = d.eoffice_dispositions.find((x) => x.id === btn.getAttribute('data-disp-wa'));
        if (!dp) return;
        const msg =
          `*Disposisi Surat Masuk — ${tenant.name}*\n\n` +
          `No. Agenda: *${dp.agenda_no}*\n` +
          `Perihal: *${dp.letter_subject}*\n` +
          `Tujuan: ${dp.to_unit}${dp.to_person ? ` (${dp.to_person})` : ''}\n` +
          `Instruksi: *${dp.instruction}* (${dp.urgency})\n` +
          `Tenggat: *${formatDateID(dp.deadline)}*\n` +
          (dp.note ? `Catatan Pimpinan: ${dp.note}\n` : '') +
          `\nMohon segera ditindaklanjuti melalui portal E-Office.`;
        UI.openWaModal({
          phone: dp.to_wa || (tenant.settings && tenant.settings.admin_wa) || '',
          recipientName: dp.to_person || dp.to_unit,
          title: `Kirim Disposisi ${dp.agenda_no}`,
          message: msg,
        });
      });
    });
  }

  /* ---------------- RENDER TAB 5: ARSIP DIGITAL & JRA ---------------- */
  function renderArchives(container, tenant, role, rerender) {
    const d = ensureData(tenant);
    const q = uiState.archSearch.trim().toLowerCase();
    const filtered = d.eoffice_archives.filter((a) => {
      if (role === 'staf' && a.access_level === 'Rahasia') return false;
      if (uiState.archClass !== 'ALL' && a.classification !== uiState.archClass) return false;
      if (q) {
        const hay = `${a.doc_no} ${a.title} ${a.physical_location} ${a.notes} ${a.classification}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Arsip Digital &amp; Jadwal Retensi (JRA)</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Penyimpanan terstruktur dengan kode klasifikasi, pemetaan rak fisik, hak akses, dan pengingat masa berlaku.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="eo-arc-csv" class="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0">Ekspor Daftar Arsip</button>
            <button id="eo-arc-add" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0">+ Tambah Arsip Digital</button>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row gap-3">
          <input id="eo-arc-search" value="${escapeHtml(uiState.archSearch)}" placeholder="Cari nomor dokumen, judul kontrak, rak fisik, atau kata kunci..." class="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          <select id="eo-arc-class" class="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
            <option value="ALL">Semua Klasifikasi</option>
            ${d.eoffice_classifications.map((c) => `<option value="${escapeHtml(c.code)}" ${uiState.archClass === c.code ? 'selected' : ''}>${escapeHtml(c.code)} — ${escapeHtml(c.name)}</option>`).join('')}
          </select>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th class="px-4 py-3 font-semibold">Kode &amp; No. Dokumen</th>
                  <th class="px-4 py-3 font-semibold">Nama Dokumen &amp; Lokasi Fisik</th>
                  <th class="px-4 py-3 font-semibold">Retensi / Berlaku s.d.</th>
                  <th class="px-4 py-3 font-semibold">Akses</th>
                  <th class="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${
                  filtered.length
                    ? filtered
                        .map((a) => {
                          const rem = daysUntil(a.retention_until);
                          const retNote = rem === null ? '' : rem < 0 ? `Lewat ${Math.abs(rem)} hr` : rem <= 60 ? `${rem} hr lagi` : 'Aman';
                          const retCls = rem !== null && rem <= 15 ? 'text-rose-600 dark:text-rose-400 font-semibold' : rem !== null && rem <= 60 ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-500';
                          return `
                          <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td class="px-4 py-3 align-top whitespace-nowrap">
                              <div class="font-mono text-xs font-semibold text-slate-900 dark:text-white">${escapeHtml(a.doc_no)}</div>
                              <div class="text-[11px] text-slate-500 mt-0.5">Klasifikasi ${escapeHtml(a.classification)} · ${escapeHtml(formatDateID(a.doc_date))}</div>
                            </td>
                            <td class="px-4 py-3 align-top max-w-md">
                              <div class="font-semibold text-slate-900 dark:text-white">${escapeHtml(a.title)}</div>
                              <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(a.physical_location || 'Repository Digital')}</div>
                              ${a.notes ? `<div class="text-xs text-slate-500 mt-0.5 line-clamp-2">${escapeHtml(a.notes)}</div>` : ''}
                            </td>
                            <td class="px-4 py-3 align-top whitespace-nowrap text-xs tabular-nums">
                              <div class="text-slate-800 dark:text-slate-200">${escapeHtml(formatDateID(a.retention_until))}</div>
                              <div class="mt-0.5 ${retCls}">${escapeHtml(retNote)}</div>
                            </td>
                            <td class="px-4 py-3 align-top whitespace-nowrap text-xs">
                              <span class="${a.access_level === 'Rahasia' ? 'text-rose-600 dark:text-rose-400 font-semibold' : a.access_level === 'Terbatas' ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-slate-600 dark:text-slate-300'}">${escapeHtml(a.access_level)}</span>
                            </td>
                            <td class="px-4 py-3 align-top text-right whitespace-nowrap">
                              <div class="inline-flex items-center gap-1.5">
                                ${a.file_url ? `<a href="${escapeHtml(a.file_url)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 text-xs font-medium hover:bg-blue-50 dark:hover:bg-blue-950/40">Buka File</a>` : ''}
                                <button data-arc-edit="${escapeHtml(a.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Edit</button>
                              </div>
                            </td>
                          </tr>`;
                        })
                        .join('')
                    : `<tr><td colspan="5" class="px-4 py-10 text-center text-sm text-slate-500">Belum ada arsip digital yang cocok dengan pencarian.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#eo-arc-add');
    if (addBtn) addBtn.addEventListener('click', () => openArchiveModal(tenant, null, rerender));
    const csvBtn = container.querySelector('#eo-arc-csv');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        downloadCsv(
          `daftar-arsip-digital-${todayISO()}.csv`,
          ['No Dokumen', 'Judul', 'Klasifikasi', 'Tanggal', 'Retensi Sampai', 'Lokasi Fisik', 'Hak Akses', 'Tautan'],
          filtered.map((a) => [a.doc_no, a.title, a.classification, a.doc_date, a.retention_until, a.physical_location, a.access_level, a.file_url || ''])
        );
        UI.toast('Daftar Arsip Digital diekspor ke CSV.', 'success');
      });
    }
    const sEl = container.querySelector('#eo-arc-search');
    if (sEl) {
      sEl.addEventListener('input', (e) => {
        uiState.archSearch = e.target.value;
        rerender();
      });
    }
    const cEl = container.querySelector('#eo-arc-class');
    if (cEl) {
      cEl.addEventListener('change', (e) => {
        uiState.archClass = e.target.value;
        rerender();
      });
    }
    container.querySelectorAll('[data-arc-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const arc = d.eoffice_archives.find((x) => x.id === btn.getAttribute('data-arc-edit'));
        if (arc) openArchiveModal(tenant, arc, rerender);
      });
    });
  }

  /* ---------------- RENDER TAB 6: NOTULEN RAPAT & MEMO ---------------- */
  function renderNotulenAndMemo(container, tenant, role, rerender) {
    const d = ensureData(tenant);
    const isMinutes = uiState.notulenSub !== 'memos';

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Notulen Rapat &amp; Memo Internal</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">Dokumentasikan keputusan rapat dengan checklist tindak lanjut serta pengumuman resmi lintas divisi.</p>
          </div>
          <div class="flex items-center gap-2">
            <button id="eo-mom-add" class="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0">+ Catat Notulen</button>
            <button id="eo-memo-add" class="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0">+ Buat Memo Internal</button>
          </div>
        </div>

        <div class="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
          <button data-notulen-sub="minutes" class="px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            isMinutes ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
          }">Notulen Rapat (${d.eoffice_minutes.length})</button>
          <button data-notulen-sub="memos" class="px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            !isMinutes ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
          }">Memo &amp; Pengumuman (${d.eoffice_memos.length})</button>
        </div>

        ${
          isMinutes
            ? `<div class="space-y-4">
                ${
                  d.eoffice_minutes.length
                    ? d.eoffice_minutes
                        .map((m) => {
                          const items = m.action_items || [];
                          return `
                          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5">
                            <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div>
                                <h3 class="text-base font-bold text-slate-900 dark:text-white">${escapeHtml(m.title)}</h3>
                                <div class="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                                  <span>${escapeHtml(formatDateID(m.meeting_date))} · ${escapeHtml(m.meeting_time)}</span>
                                  <span>·</span>
                                  <span>${escapeHtml(m.location)}</span>
                                  <span>·</span>
                                  <span>Pimpinan: ${escapeHtml(m.chair)}</span>
                                </div>
                              </div>
                              <div class="flex items-center gap-1.5 shrink-0">
                                <button data-mom-print="${escapeHtml(m.id)}" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Cetak MoM</button>
                                <button data-mom-wa="${escapeHtml(m.id)}" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Bagikan WA</button>
                              </div>
                            </div>
                            <div class="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3">${escapeHtml(m.decisions)}</div>
                            ${
                              items.length
                                ? `<div class="space-y-1.5">
                                    <div class="text-xs font-semibold text-slate-700 dark:text-slate-300">Action Items (${items.filter((x) => x.done).length}/${items.length} selesai)</div>
                                    ${items
                                      .map(
                                        (ai) => `
                                      <label class="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-xs">
                                        <span class="flex items-center gap-2.5 min-w-0">
                                          <input type="checkbox" data-mom-toggle="${escapeHtml(m.id)}|${escapeHtml(ai.id)}" ${ai.done ? 'checked' : ''} class="rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                                          <span class="${ai.done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200 font-medium'}">${escapeHtml(ai.task)}</span>
                                        </span>
                                        <span class="text-slate-500 whitespace-nowrap shrink-0 tabular-nums">${escapeHtml(ai.pic)} · ${escapeHtml(formatDateID(ai.due))}</span>
                                      </label>`
                                      )
                                      .join('')}
                                  </div>`
                                : ''
                            }
                          </div>`;
                        })
                        .join('')
                    : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">Belum ada notulen rapat tercatat.</div>`
                }
              </div>`
            : `<div class="space-y-3">
                ${
                  d.eoffice_memos.length
                    ? d.eoffice_memos
                        .map(
                          (mm) => `
                        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div class="text-xs text-slate-500 flex flex-wrap gap-x-2">
                                <span class="font-mono font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(mm.memo_no)}</span>
                                <span>·</span>
                                <span>${escapeHtml(formatDateID(mm.memo_date))}</span>
                                <span>·</span>
                                <span>Tujuan: ${escapeHtml(mm.target_unit)}</span>
                                <span>·</span>
                                <span class="${priorityClass(mm.priority)}">${escapeHtml(mm.priority)}</span>
                              </div>
                              <h3 class="text-base font-semibold text-slate-900 dark:text-white mt-0.5">${escapeHtml(mm.title)}</h3>
                            </div>
                            <button data-memo-wa="${escapeHtml(mm.id)}" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap self-start">Sebarkan WA</button>
                          </div>
                          <p class="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">${escapeHtml(mm.content)}</p>
                        </div>`
                        )
                        .join('')
                    : `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">Belum ada memo internal dipublikasikan.</div>`
                }
              </div>`
        }
      </div>
    `;

    const addMom = container.querySelector('#eo-mom-add');
    if (addMom) addMom.addEventListener('click', () => openMinuteModal(tenant, rerender));
    const addMemo = container.querySelector('#eo-memo-add');
    if (addMemo) addMemo.addEventListener('click', () => openMemoModal(tenant, rerender));

    container.querySelectorAll('[data-notulen-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.notulenSub = btn.getAttribute('data-notulen-sub') || 'minutes';
        rerender();
      });
    });

    container.querySelectorAll('[data-mom-toggle]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const parts = String(chk.getAttribute('data-mom-toggle') || '').split('|');
        const mom = d.eoffice_minutes.find((m) => m.id === parts[0]);
        const ai = mom && (mom.action_items || []).find((x) => x.id === parts[1]);
        if (!ai) return;
        ai.done = !!chk.checked;
        saveTenantData(tenant, d);
        rerender();
      });
    });

    container.querySelectorAll('[data-mom-print]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mom = d.eoffice_minutes.find((m) => m.id === btn.getAttribute('data-mom-print'));
        if (mom) openPrintMeetingMinutes(tenant, mom);
      });
    });

    container.querySelectorAll('[data-mom-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mom = d.eoffice_minutes.find((m) => m.id === btn.getAttribute('data-mom-wa'));
        if (!mom) return;
        const aiText = (mom.action_items || [])
          .map((a, i) => `${i + 1}. ${a.done ? '[Selesai]' : '[Terbuka]'} ${a.task} (PIC: ${a.pic}, Tenggat: ${formatDateID(a.due)})`)
          .join('\n');
        const msg = `*Notulen Rapat — ${tenant.name}*\nJudul: *${mom.title}*\nTanggal: ${formatDateID(mom.meeting_date)} (${mom.meeting_time})\nLokasi: ${mom.location}\n\n*Keputusan:*\n${mom.decisions}\n\n*Tindak Lanjut:*\n${aiText || '-'}`;
        UI.openWaModal({
          phone: (tenant.settings && tenant.settings.admin_wa) || '',
          recipientName: tenant.name,
          title: 'Bagikan Notulen Rapat',
          message: msg,
        });
      });
    });

    container.querySelectorAll('[data-memo-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mm = d.eoffice_memos.find((x) => x.id === btn.getAttribute('data-memo-wa'));
        if (!mm) return;
        const msg = `*MEMO INTERNAL (${mm.memo_no}) — ${tenant.name}*\nKepada: *${mm.target_unit}*\nPerihal: *${mm.title}*\n\n${mm.content}`;
        UI.openWaModal({
          phone: (tenant.settings && tenant.settings.admin_wa) || '',
          recipientName: mm.target_unit,
          title: `Sebarkan ${mm.memo_no}`,
          message: msg,
        });
      });
    });
  }

  /* ---------------- RENDER TAB 8: KONFIGURASI TATA NASKAH & KOP ---------------- */
  function renderEofficeSettings(container, tenant, { readOnly, onMutate }) {
    const d = ensureData(tenant);
    const cfg = d.eoffice_config;

    container.innerHTML = `
      <div class="space-y-6">
        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 class="text-base font-bold text-slate-900 dark:text-white mb-1">Konfigurasi Kop Surat, Penomoran &amp; Penandatangan TTE</h3>
          <p class="text-xs text-slate-500 mb-4">Pengaturan ini dipakai otomatis oleh generator nomor surat keluar dan cetakan Kop Surat A4.</p>
          <form id="eo-cfg-form" class="space-y-3.5 text-sm">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Kode Organisasi (Nomor Surat)</label>
                <input name="org_code" required value="${escapeHtml(cfg.org_code || 'SKN')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Kota Penerbitan Surat</label>
                <input name="city" required value="${escapeHtml(cfg.city || 'Jakarta')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Subjudul Kop Surat</label>
                <input name="letterhead_sub" value="${escapeHtml(cfg.letterhead_sub || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nama Penandatangan Utama</label>
                <input name="signer_name" required value="${escapeHtml(cfg.signer_name || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Jabatan Penandatangan</label>
                <input name="signer_title" required value="${escapeHtml(cfg.signer_title || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">ID / NIP Penandatangan</label>
                <input name="signer_nip" value="${escapeHtml(cfg.signer_nip || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Daftar Unit / Divisi Tujuan Disposisi (pisahkan dengan koma)</label>
              <input name="units_csv" value="${escapeHtml((cfg.units || []).join(', '))}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
            </div>
            ${
              readOnly
                ? ''
                : `<div class="flex justify-end">
                    <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">Simpan Tata Naskah</button>
                  </div>`
            }
          </form>
        </div>

        <div id="eo-shared-settings"></div>
      </div>
    `;

    const form = container.querySelector('#eo-cfg-form');
    if (form && !readOnly) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        d.eoffice_config.org_code = String(fd.get('org_code') || 'SKN').trim().toUpperCase();
        d.eoffice_config.city = String(fd.get('city') || 'Jakarta').trim();
        d.eoffice_config.letterhead_sub = String(fd.get('letterhead_sub') || '').trim();
        d.eoffice_config.signer_name = String(fd.get('signer_name') || '').trim();
        d.eoffice_config.signer_title = String(fd.get('signer_title') || '').trim();
        d.eoffice_config.signer_nip = String(fd.get('signer_nip') || '').trim();
        const units = String(fd.get('units_csv') || '')
          .split(',')
          .map((u) => u.trim())
          .filter(Boolean);
        if (units.length) d.eoffice_config.units = units;
        saveTenantData(tenant, d);
        UI.toast('Pengaturan Kop Surat & Tata Naskah disimpan.', 'success');
        if (onMutate) onMutate();
      });
    }

    const sharedHost = container.querySelector('#eo-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly, onMutate });
    }
  }

  /* ---------------- ENTRYPOINT RENDER ---------------- */
  function render(container, tenant, optsOrTab, legacyRole, legacyCtx) {
    ensureData(tenant);
    const isOptsObj = optsOrTab && typeof optsOrTab === 'object';
    const role = isOptsObj ? optsOrTab.role || 'admin' : legacyRole || 'admin';
    const rawTab = isOptsObj ? optsOrTab.activeTab : optsOrTab;
    const onMutate = isOptsObj
      ? optsOrTab.onMutate || optsOrTab.onRefresh || (() => render(container, tenant, optsOrTab))
      : (legacyCtx && legacyCtx.rerender) || (() => render(container, tenant, rawTab, role, legacyCtx));
    const readOnly =
      global.API && typeof global.API.hasPermission === 'function'
        ? !global.API.hasPermission('eoffice', role, 'can_edit', tenant)
        : false;
    const allowedTabs = getNavItems(role, tenant).map((n) => n.id);
    const effectiveTab = rawTab && allowedTabs.includes(rawTab) ? rawTab : getDefaultTab(role, tenant);

    if (effectiveTab === 'dashboard') {
      renderDashboard(container, tenant, role, onMutate);
    } else if (effectiveTab === 'masuk') {
      renderIncoming(container, tenant, role, onMutate);
    } else if (effectiveTab === 'keluar') {
      renderOutgoing(container, tenant, role, onMutate);
    } else if (effectiveTab === 'disposisi') {
      renderDispositions(container, tenant, role, onMutate);
    } else if (effectiveTab === 'arsip') {
      renderArchives(container, tenant, role, onMutate);
    } else if (effectiveTab === 'notulen') {
      renderNotulenAndMemo(container, tenant, role, onMutate);
    } else if (effectiveTab === 'aruskas') {
      UI.renderCashflowView(container, tenant, { readOnly, onMutate });
    } else if (effectiveTab === 'pengaturan') {
      renderEofficeSettings(container, tenant, { readOnly, onMutate });
    } else {
      renderDashboard(container, tenant, role, onMutate);
    }

    if (typeof global.refreshIcons === 'function') {
      global.refreshIcons();
    }
  }

  global.AppEoffice = {
    toRomanMonth,
    generateAgendaNumber,
    generateLetterNumber,
    generateMemoNumber,
    generateVerifyCode,
    buildQrSvg,
    getNavItems,
    getDefaultTab,
    ensureData,
    render,
  };
})(window);
