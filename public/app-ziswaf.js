/**
 * ============================================================================
 * mdigi ZISWAF & LAZ — Manajemen Zakat, Infaq, Shadaqah & Wakaf (Modul #29)
 * Mengacu standar SIMBA BAZNAS, LAZISNU (Koin Infaq / UPZIS), LAZISMU & PSAK 109:
 * - Pemisahan Ledger Dana PSAK 109 (Dana Zakat, Infaq/Sedekah, Wakaf, Amil, DSKL)
 * - Penghimpunan ZISWAF + Auto-split Hak Amil + Bukti Setor Zakat (BSZ) A5/58mm + QRIS 0%
 * - Gerakan Kotak Infaq / KOIN (UPZIS / Ranting / Kolektor Jemput Bulanan)
 * - Database Muzakki (NPWZ) & Mustahik 8 Asnaf + Survei Kelayakan
 * - Penyaluran & Pendayagunaan 5 Pilar Program (Konsumtif & Produktif) + BAST A4
 * - Manajemen Wakaf Uang & Aset Wakaf Produktif + Sertifikat Wakaf A4
 * - Portal Muzakki: Kalkulator Zakat Nisab Otomatis, Cek NPWZ/BSZ & Transparansi Publik
 * ============================================================================
 */
(function (global) {
  'use strict';

  const Utils = {
    escapeHtml: (s) => (typeof global.escapeHtml === 'function' ? global.escapeHtml(s) : String(s == null ? '' : s)),
    formatRp: (n) => (typeof global.formatRp === 'function' ? global.formatRp(n) : 'Rp ' + Number(n || 0).toLocaleString('id-ID')),
    formatDate: (d) => (typeof global.formatDateID === 'function' ? global.formatDateID(d) : String(d || '-')),
    todayISO: () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10)),
    monthISO: () => {
      const t = typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10);
      return t.slice(0, 7);
    },
    openWhatsApp: (phone, message, recipientName) => {
      if (global.UI && typeof global.UI.openWaModal === 'function') {
        global.UI.openWaModal({
          phone: phone || '',
          recipientName: recipientName || 'Muzakki',
          title: 'Kirim Pesan WhatsApp',
          message: message || '',
        });
      }
    },
  };

  const ASNAF_LIST = [
    'Fakir',
    'Miskin',
    'Amil',
    'Muallaf',
    'Riqab',
    'Gharimin',
    'Fisabilillah',
    'Ibnu Sabil',
  ];

  const FUND_POOLS = [
    'Dana Zakat',
    'Dana Infaq/Sedekah',
    'Dana Wakaf',
    'Dana Sosial/DSKL',
  ];

  const SUB_TYPES_BY_POOL = {
    'Dana Zakat': [
      'Zakat Penghasilan / Profesi',
      'Zakat Maal / Tabungan',
      'Zakat Fitrah',
      'Zakat Emas & Perak',
      'Zakat Perdagangan',
      'Zakat Pertanian / Peternakan',
    ],
    'Dana Infaq/Sedekah': [
      'Infaq Tidak Terikat (Umum)',
      'Infaq Terikat / Program Khusus',
      'Sedekah Harian / Jumat Berkah',
      'Setoran Kotak Infaq / KOIN',
    ],
    'Dana Wakaf': [
      'Wakaf Uang Produktif',
      'Wakaf Melalui Uang (Infrastruktur)',
    ],
    'Dana Sosial/DSKL': [
      'Fidyah',
      'Dana Kemanusiaan / Bencana',
      'Kafarat / Dana Sosial Keagamaan',
    ],
  };

  const FIVE_PILLARS = [
    'Pendidikan',
    'Kesehatan',
    'Ekonomi / UMKM',
    'Dakwah & Advokasi',
    'Kemanusiaan & Bencana',
    'Operasional Amil',
  ];

  const WAKAF_TYPES = [
    'Wakaf Uang',
    'Wakaf Tanah / Bangunan',
    'Wakaf Melalui Uang (Masjid/Sumur/Sekolah)',
    'Wakaf Produktif (Kebun/Kios/Usaha)',
  ];

  const uiState = {
    colFilterPool: 'Semua',
    colSearch: '',
    koinRegion: 'Semua',
    koinMonth: Utils.monthISO(),
    muzakkiSearch: '',
    mustahikAsnaf: 'Semua',
    mustahikSearch: '',
    distFilterPillar: 'Semua',
    calcMode: 'profesi',
    npwzQuery: '',
  };

  let activeChart = null;

  function saveData(tenantId, d) {
    if (global.API && typeof global.API.updateTenant === 'function') {
      global.API.updateTenant(tenantId, (t) => {
        t.data = d;
      });
    }
  }

  function getAdminWa(tenant) {
    return (tenant && tenant.settings && tenant.settings.admin_wa) || (tenant && tenant.admin_wa) || '';
  }

  function appendCashflow(tenantId, entry) {
    if (global.API && typeof global.API.addCashflow === 'function') {
      global.API.addCashflow(tenantId, {
        date: entry.date,
        type: entry.type,
        category: entry.category,
        amount: entry.amount,
        description: entry.description || entry.note || '-',
        ref: entry.ref || '-',
      });
    } else if (global.API && typeof global.API.updateTenant === 'function') {
      global.API.updateTenant(tenantId, (t) => {
        if (!Array.isArray(t.cashflow)) t.cashflow = [];
        t.cashflow.push(Object.assign({}, entry, { description: entry.description || entry.note || '-' }));
      });
    }
  }

  function ensureData(tenant) {
    if (!tenant.data || typeof tenant.data !== 'object') tenant.data = {};
    const d = tenant.data;
    if (!d.ziswaf_config) {
      d.ziswaf_config = {
        institution_type: 'Lembaga Amil Zakat / UPZIS / BAZ',
        sk_number: 'SK Operasional LAZ / UPZIS No. 114/ZISWAF/2026',
        chairman_name: 'KH. Ahmad Fauzi, Lc.',
        treasurer_name: 'H. Ridwan Kamiluddin, SE',
        gold_price_gram: 1450000,
        fitrah_rice_kg: 2.5,
        fitrah_nominal: 45000,
        amil_pct_zakat: 12.5,
        amil_pct_infaq: 20,
        wa_footer: 'Jazakumullahu Khairan Katsiran. Semoga harta yang ditunaikan menjadi pembersih jiwa dan pembawa keberkahan.',
      };
    }
    if (!Array.isArray(d.ziswaf_muzakki)) d.ziswaf_muzakki = [];
    if (!Array.isArray(d.ziswaf_mustahik)) d.ziswaf_mustahik = [];
    if (!Array.isArray(d.ziswaf_collections)) d.ziswaf_collections = [];
    if (!Array.isArray(d.ziswaf_koin_boxes)) d.ziswaf_koin_boxes = [];
    if (!Array.isArray(d.ziswaf_koin_pickups)) d.ziswaf_koin_pickups = [];
    if (!Array.isArray(d.ziswaf_distributions)) d.ziswaf_distributions = [];
    if (!Array.isArray(d.ziswaf_wakaf)) d.ziswaf_wakaf = [];
    return d;
  }

  // ==========================================================================
  // ENGINE LEDGER PSAK 109 (PEMISAHAN DANA ZAKAT, INFAQ, WAKAF, AMIL, DSKL)
  // ==========================================================================
  function computePSAK109(d) {
    const pools = {
      zakat: { label: 'Dana Zakat', grossIn: 0, amilDeduct: 0, netIn: 0, distOut: 0, balance: 0 },
      infaq: { label: 'Dana Infaq / Sedekah', grossIn: 0, amilDeduct: 0, netIn: 0, distOut: 0, balance: 0 },
      wakaf: { label: 'Dana Wakaf (Pokok & Manfaat)', grossIn: 0, amilDeduct: 0, netIn: 0, distOut: 0, balance: 0, yieldTotal: 0 },
      dskl: { label: 'Dana Sosial / Fidyah (DSKL)', grossIn: 0, amilDeduct: 0, netIn: 0, distOut: 0, balance: 0 },
      amil: { label: 'Dana Amil', grossIn: 0, amilDeduct: 0, netIn: 0, distOut: 0, balance: 0 },
    };

    (d.ziswaf_collections || []).forEach((c) => {
      const amt = Number(c.amount || 0);
      const amil = Number(c.amil_share || 0);
      const net = Math.max(0, amt - amil);
      if (c.fund_pool === 'Dana Zakat') {
        pools.zakat.grossIn += amt;
        pools.zakat.amilDeduct += amil;
        pools.zakat.netIn += net;
        pools.amil.grossIn += amil;
        pools.amil.netIn += amil;
      } else if (c.fund_pool === 'Dana Infaq/Sedekah') {
        pools.infaq.grossIn += amt;
        pools.infaq.amilDeduct += amil;
        pools.infaq.netIn += net;
        pools.amil.grossIn += amil;
        pools.amil.netIn += amil;
      } else if (c.fund_pool === 'Dana Wakaf') {
        pools.wakaf.grossIn += amt;
        pools.wakaf.netIn += amt;
      } else {
        pools.dskl.grossIn += amt;
        pools.dskl.amilDeduct += amil;
        pools.dskl.netIn += net;
        pools.amil.grossIn += amil;
        pools.amil.netIn += amil;
      }
    });

    // Tambahkan manfaat tahunan wakaf produktif & aset wakaf
    (d.ziswaf_wakaf || []).forEach((w) => {
      pools.wakaf.yieldTotal += Number(w.annual_yield || 0);
    });

    (d.ziswaf_distributions || []).forEach((dist) => {
      const amt = Number(dist.amount || 0);
      if (dist.fund_pool === 'Dana Zakat') pools.zakat.distOut += amt;
      else if (dist.fund_pool === 'Dana Infaq/Sedekah') pools.infaq.distOut += amt;
      else if (dist.fund_pool === 'Dana Wakaf' || dist.fund_pool === 'Hasil Wakaf') pools.wakaf.distOut += amt;
      else if (dist.fund_pool === 'Dana Amil') pools.amil.distOut += amt;
      else pools.dskl.distOut += amt;
    });

    pools.zakat.balance = pools.zakat.netIn - pools.zakat.distOut;
    pools.infaq.balance = pools.infaq.netIn - pools.infaq.distOut;
    pools.wakaf.balance = pools.wakaf.netIn + pools.wakaf.yieldTotal - pools.wakaf.distOut;
    pools.dskl.balance = pools.dskl.netIn - pools.dskl.distOut;
    pools.amil.balance = pools.amil.netIn - pools.amil.distOut;

    const totalHimpun = pools.zakat.grossIn + pools.infaq.grossIn + pools.wakaf.grossIn + pools.dskl.grossIn;
    const totalSalur = pools.zakat.distOut + pools.infaq.distOut + pools.wakaf.distOut + pools.dskl.distOut + pools.amil.distOut;
    const totalSaldo = pools.zakat.balance + pools.infaq.balance + pools.wakaf.balance + pools.dskl.balance + pools.amil.balance;
    const acrPct = totalHimpun > 0 ? Math.min(100, Math.round((totalSalur / totalHimpun) * 100)) : 0;

    return { pools, totalHimpun, totalSalur, totalSaldo, acrPct };
  }

  function openQrisPay(opts) {
    const o = opts || {};
    const tenant = o.tenant || {};
    const amount = Number(o.amount || 0);
    if (global.UI && typeof global.UI.openQrisModal === 'function') {
      global.UI.openQrisModal({
        tenant,
        merchantName: tenant.name || 'Lembaga ZISWAF',
        staticQris: (tenant.settings && tenant.settings.qris_static) || '',
        amount,
        title: o.title || 'Pembayaran ZISWAF QRIS Dinamis 0%',
        subtitle: o.subtitle || tenant.name,
        waPhone: getAdminWa(tenant),
        waName: tenant.name || 'Amil ZISWAF',
        onConfirmPaid: o.onConfirm,
      });
      return;
    }
    if (typeof o.onConfirm === 'function') o.onConfirm();
  }

  // ==========================================================================
  // DOKUMEN CETAK: BSZ (A5/58mm), BAST (A4), SERTIFIKAT WAKAF (A4), PSAK 109 (A4)
  // ==========================================================================
  function openBSZReceipt(tenant, item) {
    const cfg = (tenant.data && tenant.data.ziswaf_config) || {};
    const addr = (tenant.settings && tenant.settings.address) || tenant.address || '';
    const dateStr = Utils.formatDate(item.trans_date || Utils.todayISO());
    const amount = Number(item.amount || 0);
    const isZakat = item.fund_pool === 'Dana Zakat';
    const docHeading = isZakat ? 'BUKTI SETOR ZAKAT (BSZ)' : 'TANDA TERIMA INFAQ / WAKAF';

    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'LAZIS')}</div>
          ${cfg.sk_number ? `<div style="font-size:9px;color:#047857;">${Utils.escapeHtml(cfg.sk_number)}</div>` : ''}
          ${addr ? `<div style="font-size:10px;color:#475569;">${Utils.escapeHtml(addr)}</div>` : ''}
        </div>
        <div style="margin-bottom:6px;">
          <div><strong>${docHeading}</strong></div>
          <div>No: ${Utils.escapeHtml(item.bsz_no || '-')}</div>
          <div>Tgl: ${dateStr}</div>
          <div>Muzakki: ${Utils.escapeHtml(item.muzakki_name || 'Hamba Allah')}</div>
          ${item.muzakki_npwz ? `<div>NPWZ: ${Utils.escapeHtml(item.muzakki_npwz)}</div>` : ''}
          <div>Metode: ${Utils.escapeHtml(item.method || 'QRIS Dinamis 0%')}</div>
        </div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          <div style="font-weight:700;">${Utils.escapeHtml(item.fund_pool)}</div>
          <div style="display:flex;justify-content:space-between;gap:8px;">
            <span>${Utils.escapeHtml(item.sub_type || '-')}</span>
            <span style="font-weight:700;white-space:nowrap;">${Utils.formatRp(amount)}</span>
          </div>
          ${item.program_note ? `<div style="font-size:10px;color:#475569;margin-top:3px;">Ket: ${Utils.escapeHtml(item.program_note)}</div>` : ''}
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;margin-bottom:8px;">
          <span>TOTAL</span>
          <span>${Utils.formatRp(amount)}</span>
        </div>
        ${isZakat ? `<div style="font-size:9px;color:#065f46;margin-bottom:6px;">*Sah sebagai pengurang penghasilan bruto PPh (UU No. 23 Tahun 2011).</div>` : ''}
        <div style="text-align:center;font-size:10px;color:#475569;border-top:1px dashed #94a3b8;padding-top:6px;">
          ${Utils.escapeHtml(cfg.wa_footer || 'Jazakumullahu Khairan Katsiran.')}
        </div>
      </div>`;

    const htmlA5 = `
      <div style="font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #059669;padding-bottom:10px;margin-bottom:14px;">
          <div>
            <div style="font-size:17px;font-weight:800;">${Utils.escapeHtml(tenant.name || 'Lembaga Amil Zakat')}</div>
            <div style="font-size:11px;color:#047857;font-weight:600;">${Utils.escapeHtml(cfg.institution_type || '')} ${cfg.sk_number ? '• ' + Utils.escapeHtml(cfg.sk_number) : ''}</div>
            ${addr ? `<div style="font-size:11px;color:#475569;">${Utils.escapeHtml(addr)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:14px;font-weight:800;color:#047857;">${docHeading}</div>
            <div style="font-family:monospace;font-size:11px;color:#475569;">No: ${Utils.escapeHtml(item.bsz_no || '-')}</div>
            <div style="font-size:11px;color:#475569;">Tanggal: ${dateStr}</div>
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px;">
          <tr><td style="padding:4px 0;width:165px;color:#64748b;">Nama Muzakki / Donatur</td><td style="padding:4px 0;font-weight:700;">: ${Utils.escapeHtml(item.muzakki_name || 'Hamba Allah')}</td></tr>
          <tr><td style="padding:4px 0;color:#64748b;">NPWZ</td><td style="padding:4px 0;font-family:monospace;">: ${Utils.escapeHtml(item.muzakki_npwz || '-')}</td></tr>
          <tr><td style="padding:4px 0;color:#64748b;">Pos Dana (PSAK 109)</td><td style="padding:4px 0;font-weight:700;">: ${Utils.escapeHtml(item.fund_pool)} — ${Utils.escapeHtml(item.sub_type || '')}</td></tr>
          <tr><td style="padding:4px 0;color:#64748b;">Metode Pembayaran</td><td style="padding:4px 0;">: ${Utils.escapeHtml(item.method || 'QRIS Dinamis 0%')}</td></tr>
          ${item.program_note ? `<tr><td style="padding:4px 0;color:#64748b;">Peruntukan / Catatan</td><td style="padding:4px 0;">: ${Utils.escapeHtml(item.program_note)}</td></tr>` : ''}
        </table>
        <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <span style="font-weight:700;color:#065f46;">TOTAL DITERIMA</span>
          <span style="font-family:monospace;font-size:20px;font-weight:800;color:#047857;">${Utils.formatRp(amount)}</span>
        </div>
        ${isZakat ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 12px;font-size:10px;color:#334155;margin-bottom:14px;"><strong>Keterangan Pajak:</strong> Bukti Setor Zakat (BSZ) ini dapat digunakan sebagai bukti pengurang penghasilan kena pajak (PPh) sesuai UU No. 23 Tahun 2011 tentang Pengelolaan Zakat.</div>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:20px;font-size:11px;color:#475569;">
          <div style="max-width:58%;font-style:italic;">"${Utils.escapeHtml(cfg.wa_footer || 'Ajarakallahu fima a\'thaita wa baraka fima abqaita.')}"</div>
          <div style="text-align:center;">
            <div>Amil Penerima / Bendahara</div>
            <div style="height:34px;"></div>
            <div style="border-top:1px solid #94a3b8;padding-top:4px;font-weight:700;color:#0f172a;">${Utils.escapeHtml(item.collector || cfg.treasurer_name || 'Amil ZISWAF')}</div>
          </div>
        </div>
      </div>`;

    const waMsg = `Assalamu'alaikum Bapak/Ibu *${item.muzakki_name || 'Muzakki'}*,\n\nTerima kasih telah menunaikan *${item.sub_type}* (${item.fund_pool}) sebesar *${Utils.formatRp(amount)}* melalui *${tenant.name}*.\n\nNo. BSZ: ${item.bsz_no}\nNPWZ: ${item.muzakki_npwz || '-'}\nTanggal: ${dateStr}\n\n${cfg.wa_footer || 'Jazakumullahu Khairan Katsiran.'}`;

    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `BSZ ${item.bsz_no}`,
        paper: 'A5',
        html58,
        htmlA5,
        tenant,
        waPhone: item.phone_wa || getAdminWa(tenant),
        waName: item.muzakki_name || 'Muzakki',
        waSummary: waMsg,
      });
    }
  }

  function openBASTDocumentA4(tenant, dist) {
    const cfg = (tenant.data && tenant.data.ziswaf_config) || {};
    const addr = (tenant.settings && tenant.settings.address) || tenant.address || '';
    const htmlA4 = `
      <div style="font-family:Georgia,serif;color:#0f172a;line-height:1.65;padding:12px 18px;">
        <div style="text-align:center;border-bottom:3px double #065f46;padding-bottom:12px;margin-bottom:20px;">
          <div style="font-size:19px;font-weight:800;letter-spacing:0.4px;">${Utils.escapeHtml(tenant.name || 'LEMBAGA AMIL ZAKAT')}</div>
          <div style="font-size:12px;color:#047857;font-weight:700;">${Utils.escapeHtml(cfg.institution_type || '')} • ${Utils.escapeHtml(cfg.sk_number || '')}</div>
          <div style="font-size:11px;color:#475569;">${Utils.escapeHtml(addr)}</div>
        </div>
        <div style="text-align:center;margin-bottom:18px;">
          <div style="font-size:15px;font-weight:800;text-decoration:underline;">BERITA ACARA SERAH TERIMA PENYALURAN (BAST)</div>
          <div style="font-family:monospace;font-size:12px;color:#475569;margin-top:3px;">Nomor: ${Utils.escapeHtml(dist.bast_no)}</div>
        </div>
        <p style="font-size:13px;margin-bottom:12px;">Pada hari ini, tanggal <strong>${Utils.formatDate(dist.dist_date)}</strong>, telah dilakukan penyerahan dana bantuan program <strong>${Utils.escapeHtml(dist.program_name)}</strong> oleh <strong>${Utils.escapeHtml(tenant.name)}</strong> kepada penerima manfaat (Mustahik) dengan rincian berikut:</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;width:190px;background:#f8fafc;font-weight:700;">Nama Penerima / Mustahik</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${Utils.escapeHtml(dist.recipient_name)} (${Number(dist.beneficiaries_count || 1)} jiwa)</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Kategori Asnaf</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${Utils.escapeHtml(dist.asnaf || 'Non-Asnaf / Umum')}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Pilar &amp; Sifat Program</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${Utils.escapeHtml(dist.pillar)} • ${Utils.escapeHtml(dist.dist_type || 'Konsumtif')}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Sumber Dana (PSAK 109)</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${Utils.escapeHtml(dist.fund_pool)}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;background:#ecfdf5;font-weight:700;color:#065f46;">Nominal Disalurkan</td><td style="padding:6px 10px;border:1px solid #cbd5e1;background:#ecfdf5;font-family:monospace;font-size:15px;font-weight:800;color:#047857;">${Utils.formatRp(dist.amount)}</td></tr>
          ${dist.notes ? `<tr><td style="padding:6px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Keterangan</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${Utils.escapeHtml(dist.notes)}</td></tr>` : ''}
        </table>
        <p style="font-size:12px;color:#334155;">Demikian Berita Acara Serah Terima ini dibuat dengan sebenarnya sebagai bukti pertanggungjawaban penyaluran dana ZISWAF sesuai syariat dan PSAK 109.</p>
        <div style="display:flex;justify-content:space-between;margin-top:36px;font-size:12px;text-align:center;">
          <div style="width:42%;">
            <div>Yang Menerima (Mustahik),</div>
            <div style="height:52px;"></div>
            <div style="border-top:1px solid #475569;padding-top:4px;font-weight:700;">${Utils.escapeHtml(dist.recipient_name)}</div>
          </div>
          <div style="width:42%;">
            <div>Petugas Penyalur / Amil,</div>
            <div style="height:52px;"></div>
            <div style="border-top:1px solid #475569;padding-top:4px;font-weight:700;">${Utils.escapeHtml(dist.officer_name || cfg.chairman_name || 'Amil Penyalur')}</div>
          </div>
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `BAST ${dist.bast_no}`,
        paper: 'A4',
        htmlA4,
        tenant,
        waPhone: getAdminWa(tenant),
        waName: dist.recipient_name,
        waSummary: `Laporan Penyaluran ${tenant.name} (${dist.bast_no}):\nProgram: ${dist.program_name} (${dist.pillar})\nPenerima: ${dist.recipient_name} (Asnaf ${dist.asnaf})\nSumber: ${dist.fund_pool}\nNominal: ${Utils.formatRp(dist.amount)}`,
      });
    }
  }

  function openWakafCertificateA4(tenant, w) {
    const cfg = (tenant.data && tenant.data.ziswaf_config) || {};
    const addr = (tenant.settings && tenant.settings.address) || tenant.address || '';
    const htmlA4 = `
      <div style="font-family:Georgia,serif;color:#0f172a;padding:20px;border:6px double #065f46;border-radius:8px;background:#fff;">
        <div style="text-align:center;border-bottom:2px solid #047857;padding-bottom:12px;margin-bottom:18px;">
          <div style="font-size:12px;letter-spacing:2px;color:#047857;font-weight:700;">BISMILLAHIRRAHMANIRRAHIM</div>
          <div style="font-size:21px;font-weight:800;margin-top:4px;">SERTIFIKAT WAKAF</div>
          <div style="font-size:12px;color:#334155;">${Utils.escapeHtml(tenant.name)} • ${Utils.escapeHtml(cfg.sk_number || '')}</div>
          <div style="font-family:monospace;font-size:11px;color:#64748b;margin-top:3px;">Nomor Sertifikat: ${Utils.escapeHtml(w.cert_no)}</div>
        </div>
        <p style="font-size:13px;text-align:center;margin-bottom:16px;">Menerangkan bahwa telah diterima dan dicatat ikrar wakaf dengan penuh amanah dari:</p>
        <div style="text-align:center;font-size:20px;font-weight:800;color:#065f46;margin-bottom:16px;">${Utils.escapeHtml(w.wakif_name)}</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
          <tr><td style="padding:6px 10px;border:1px solid #d1fae5;background:#f0fdf4;width:190px;font-weight:700;">Jenis Wakaf</td><td style="padding:6px 10px;border:1px solid #d1fae5;">${Utils.escapeHtml(w.wakaf_type)}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #d1fae5;background:#f0fdf4;font-weight:700;">Tanggal Ikrar</td><td style="padding:6px 10px;border:1px solid #d1fae5;">${Utils.formatDate(w.wakaf_date)}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #d1fae5;background:#f0fdf4;font-weight:700;">Objek / Deskripsi Aset</td><td style="padding:6px 10px;border:1px solid #d1fae5;">${Utils.escapeHtml(w.asset_desc)}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #d1fae5;background:#f0fdf4;font-weight:700;">Nilai Pokok Wakaf</td><td style="padding:6px 10px;border:1px solid #d1fae5;font-family:monospace;font-weight:800;color:#047857;">${Utils.formatRp(w.nominal_value)}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #d1fae5;background:#f0fdf4;font-weight:700;">Peruntukan (Mauquf 'Alaih)</td><td style="padding:6px 10px;border:1px solid #d1fae5;">${Utils.escapeHtml(w.mauquf_alaih || 'Kemaslahatan Umat')}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #d1fae5;background:#f0fdf4;font-weight:700;">Nazhir Pengelola</td><td style="padding:6px 10px;border:1px solid #d1fae5;">${Utils.escapeHtml(w.nazhir_name || tenant.name)}</td></tr>
        </table>
        <p style="font-size:12px;text-align:center;font-style:italic;color:#334155;">"Apabila anak Adam wafat, terputuslah amalnya kecuali tiga perkara: sedekah jariyah (wakaf), ilmu yang bermanfaat, dan anak shalih yang mendoakannya." (HR. Muslim)</p>
        <div style="display:flex;justify-content:space-between;margin-top:30px;font-size:12px;text-align:center;">
          <div style="width:45%;">
            <div>Wakif,</div>
            <div style="height:46px;"></div>
            <div style="border-top:1px solid #64748b;padding-top:4px;font-weight:700;">${Utils.escapeHtml(w.wakif_name)}</div>
          </div>
          <div style="width:45%;">
            <div>Ketua / Nazhir ${Utils.escapeHtml(tenant.name)},</div>
            <div style="height:46px;"></div>
            <div style="border-top:1px solid #64748b;padding-top:4px;font-weight:700;">${Utils.escapeHtml(cfg.chairman_name || 'Ketua Nazhir')}</div>
          </div>
        </div>
        ${addr ? `<div style="text-align:center;font-size:10px;color:#64748b;margin-top:18px;">${Utils.escapeHtml(addr)}</div>` : ''}
      </div>`;

    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Sertifikat Wakaf ${w.cert_no}`,
        paper: 'A4',
        htmlA4,
        tenant,
        waPhone: w.wakif_phone || getAdminWa(tenant),
        waName: w.wakif_name,
        waSummary: `Assalamu'alaikum Bapak/Ibu *${w.wakif_name}*, Sertifikat Wakaf *${w.cert_no}* (${w.wakaf_type} senilai ${Utils.formatRp(w.nominal_value)} — ${w.asset_desc}) telah diterbitkan oleh ${tenant.name}. Semoga menjadi amal jariyah yang mengalir terus pahalanya.`,
      });
    }
  }

  function openPSAK109ReportA4(tenant, d) {
    const cfg = d.ziswaf_config || {};
    const addr = (tenant.settings && tenant.settings.address) || tenant.address || '';
    const rep = computePSAK109(d);
    const rows = [
      rep.pools.zakat,
      rep.pools.infaq,
      rep.pools.wakaf,
      rep.pools.dskl,
      rep.pools.amil,
    ];

    const htmlA4 = `
      <div style="font-family:system-ui,sans-serif;color:#0f172a;padding:10px 14px;font-size:12px;">
        <div style="border-bottom:2px solid #047857;padding-bottom:10px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-start;">
          <div>
            <div style="font-size:18px;font-weight:800;">${Utils.escapeHtml(tenant.name)}</div>
            <div style="font-size:11px;color:#047857;font-weight:700;">${Utils.escapeHtml(cfg.institution_type || '')} • ${Utils.escapeHtml(cfg.sk_number || '')}</div>
            ${addr ? `<div style="font-size:11px;color:#475569;">${Utils.escapeHtml(addr)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:14px;font-weight:800;color:#065f46;">LAPORAN PERUBAHAN DANA</div>
            <div style="font-size:11px;color:#475569;">Standar Akuntansi ZISWAF (PSAK 109)</div>
            <div style="font-size:11px;color:#64748b;">Per Tanggal: ${Utils.formatDate(Utils.todayISO())}</div>
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:16px;">
          <thead>
            <tr style="background:#ecfdf5;text-align:left;">
              <th style="padding:8px;border:1px solid #a7f3d0;">Pos Dana (PSAK 109)</th>
              <th style="padding:8px;border:1px solid #a7f3d0;text-align:right;">Penerimaan Bruto</th>
              <th style="padding:8px;border:1px solid #a7f3d0;text-align:right;">Alokasi Hak Amil</th>
              <th style="padding:8px;border:1px solid #a7f3d0;text-align:right;">Penyaluran / Beban</th>
              <th style="padding:8px;border:1px solid #a7f3d0;text-align:right;">Saldo Akhir</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => `
              <tr>
                <td style="padding:7px 8px;border:1px solid #e2e8f0;font-weight:700;">${Utils.escapeHtml(r.label)}</td>
                <td style="padding:7px 8px;border:1px solid #e2e8f0;text-align:right;font-family:monospace;">${Utils.formatRp(r.grossIn + (r.yieldTotal || 0))}</td>
                <td style="padding:7px 8px;border:1px solid #e2e8f0;text-align:right;font-family:monospace;color:#b45309;">${r.amilDeduct > 0 ? '-' + Utils.formatRp(r.amilDeduct) : '-'}</td>
                <td style="padding:7px 8px;border:1px solid #e2e8f0;text-align:right;font-family:monospace;color:#dc2626;">${Utils.formatRp(r.distOut)}</td>
                <td style="padding:7px 8px;border:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:800;color:#047857;">${Utils.formatRp(r.balance)}</td>
              </tr>`).join('')}
          </tbody>
          <tfoot>
            <tr style="background:#f8fafc;font-weight:800;">
              <td style="padding:8px;border:1px solid #cbd5e1;">TOTAL KESELURUHAN DANA KELOLAAN</td>
              <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;">${Utils.formatRp(rep.totalHimpun)}</td>
              <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;">(Internal Amil)</td>
              <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;">${Utils.formatRp(rep.totalSalur)}</td>
              <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;color:#065f46;">${Utils.formatRp(rep.totalSaldo)}</td>
            </tr>
          </tfoot>
        </table>
        <div style="font-size:11px;color:#475569;margin-bottom:18px;">
          <strong>Rasio Penyaluran terhadap Penghimpunan (ACR):</strong> ${rep.acrPct}% • Total Muzakki Terdaftar: ${(d.ziswaf_muzakki || []).length} • Total Mustahik Terdata: ${(d.ziswaf_mustahik || []).length} • Kotak Infaq/Koin Aktif: ${(d.ziswaf_koin_boxes || []).filter((b) => b.status === 'Aktif').length}
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:28px;font-size:11.5px;text-align:center;">
          <div style="width:42%;">
            <div>Mengetahui, Ketua Lembaga</div>
            <div style="height:44px;"></div>
            <div style="border-top:1px solid #94a3b8;padding-top:4px;font-weight:700;">${Utils.escapeHtml(cfg.chairman_name || 'Ketua LAZ')}</div>
          </div>
          <div style="width:42%;">
            <div>Dibuat Oleh, Bendahara / Akuntansi</div>
            <div style="height:44px;"></div>
            <div style="border-top:1px solid #94a3b8;padding-top:4px;font-weight:700;">${Utils.escapeHtml(cfg.treasurer_name || 'Bendahara')}</div>
          </div>
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Laporan Perubahan Dana PSAK 109 — ${tenant.name}`,
        paper: 'A4',
        htmlA4,
        tenant,
        waPhone: getAdminWa(tenant),
        waName: 'Laporan Transparansi ' + tenant.name,
        waSummary: `Laporan Transparansi ZISWAF (PSAK 109) ${tenant.name} per ${Utils.formatDate(Utils.todayISO())}:\n• Total Penghimpunan: ${Utils.formatRp(rep.totalHimpun)}\n• Total Penyaluran: ${Utils.formatRp(rep.totalSalur)} (ACR ${rep.acrPct}%)\n• Saldo Dana Zakat: ${Utils.formatRp(rep.pools.zakat.balance)}\n• Saldo Dana Infaq/Sedekah: ${Utils.formatRp(rep.pools.infaq.balance)}\n• Saldo Dana Wakaf: ${Utils.formatRp(rep.pools.wakaf.balance)}\n• Saldo Dana Amil: ${Utils.formatRp(rep.pools.amil.balance)}`,
      });
    }
  }

  // ==========================================================================
  // NAVIGATION & ROUTER
  // ==========================================================================
  function getNavItems(role) {
    if (role === 'muzakki') {
      return [{ id: 'portal', label: 'Portal Muzakki', icon: 'globe' }];
    }
    if (role === 'relawan') {
      return [
        { id: 'dashboard', label: 'Dashboard PSAK 109', icon: 'layout-dashboard' },
        { id: 'penghimpunan', label: 'Penghimpunan & BSZ', icon: 'hand-coins' },
        { id: 'koin', label: 'Kotak Infaq / KOIN', icon: 'package' },
        { id: 'mustahik', label: 'Muzakki & Mustahik', icon: 'users' },
        { id: 'penyaluran', label: 'Penyaluran 5 Pilar', icon: 'heart-handshake' },
        { id: 'portal', label: 'Portal & Kalkulator', icon: 'calculator' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard PSAK 109', icon: 'layout-dashboard' },
      { id: 'penghimpunan', label: 'Penghimpunan & BSZ', icon: 'hand-coins' },
      { id: 'koin', label: 'Kotak Infaq / KOIN', icon: 'package' },
      { id: 'mustahik', label: 'Muzakki & Mustahik', icon: 'users' },
      { id: 'penyaluran', label: 'Penyaluran 5 Pilar', icon: 'heart-handshake' },
      { id: 'wakaf', label: 'Wakaf & Produktif', icon: 'landmark' },
      { id: 'portal', label: 'Portal & Kalkulator', icon: 'calculator' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan Lembaga', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'amil';
    const rerender =
      typeof opts.onMutate === 'function'
        ? opts.onMutate
        : typeof opts.onRefresh === 'function'
        ? opts.onRefresh
        : typeof opts.rerender === 'function'
        ? opts.rerender
        : () => {};
    let activeTab = opts.activeTab || (role === 'muzakki' ? 'portal' : 'dashboard');
    if (role === 'muzakki') activeTab = 'portal';

    const d = ensureData(tenant);

    if (activeTab === 'aruskas') {
      UI.renderCashflowView(container, tenant, { readOnly: role === 'relawan', onMutate: rerender });
      return;
    }
    if (activeTab === 'pengaturan') {
      renderPengaturan(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'penghimpunan') {
      renderPenghimpunan(container, tenant, d, rerender, role);
      return;
    }
    if (activeTab === 'koin') {
      renderKoinInfaq(container, tenant, d, rerender, role);
      return;
    }
    if (activeTab === 'mustahik') {
      renderMuzakkiMustahik(container, tenant, d, rerender, role);
      return;
    }
    if (activeTab === 'penyaluran') {
      renderPenyaluran(container, tenant, d, rerender, role);
      return;
    }
    if (activeTab === 'wakaf') {
      renderWakaf(container, tenant, d, rerender, role);
      return;
    }
    if (activeTab === 'portal') {
      renderPortal(container, tenant, d, rerender);
      return;
    }
    renderDashboard(container, tenant, d, rerender);
  }

  // ==========================================================================
  // 1. DASHBOARD PSAK 109 & RINGKASAN EKSEKUTIF
  // ==========================================================================
  function renderDashboard(container, tenant, d, rerender) {
    const cfg = d.ziswaf_config;
    const rep = computePSAK109(d);
    const activeBoxes = d.ziswaf_koin_boxes.filter((b) => b.status === 'Aktif').length;
    const verifiedMustahik = d.ziswaf_mustahik.filter((m) => m.survey_status === 'Terverifikasi').length;
    const pendingSurvey = d.ziswaf_mustahik.filter((m) => m.survey_status === 'Menunggu Survei').length;

    const asnafTotals = ASNAF_LIST.map((a) => ({
      asnaf: a,
      total: d.ziswaf_distributions.filter((x) => x.asnaf === a).reduce((s, x) => s + Number(x.amount || 0), 0),
      count: d.ziswaf_mustahik.filter((m) => m.asnaf === a).length,
    }));

    const recentCols = [...d.ziswaf_collections]
      .sort((a, b) => String(b.trans_date).localeCompare(String(a.trans_date)))
      .slice(0, 5);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Dashboard ZISWAF &amp; Ledger PSAK 109</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(cfg.institution_type || tenant.name)} • ${Utils.escapeHtml(cfg.sk_number || '')}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="zis-dash-add-col" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
              <i data-lucide="hand-coins" class="w-4 h-4"></i> Terima ZISWAF / BSZ
            </button>
            <button type="button" id="zis-dash-add-dist" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm whitespace-nowrap">
              <i data-lucide="heart-handshake" class="w-4 h-4"></i> Catat Penyaluran
            </button>
            <button type="button" id="zis-dash-print-psak" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold whitespace-nowrap">
              <i data-lucide="printer" class="w-4 h-4 text-emerald-600"></i> Cetak Laporan PSAK 109
            </button>
          </div>
        </div>

        <!-- 4 KPI Pemisahan Dana PSAK 109 -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Saldo Dana Zakat</span>
              <i data-lucide="shield-check" class="w-4 h-4 text-emerald-600"></i>
            </div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-emerald-700 mt-2 tabular-nums">${Utils.formatRp(rep.pools.zakat.balance)}</div>
            <div class="text-[11px] text-slate-500 mt-1 tabular-nums">Himpun: ${Utils.formatRp(rep.pools.zakat.grossIn)} • Khusus 8 Asnaf</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Saldo Infaq &amp; Koin</span>
              <i data-lucide="package" class="w-4 h-4 text-teal-600"></i>
            </div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(rep.pools.infaq.balance)}</div>
            <div class="text-[11px] text-slate-500 mt-1 tabular-nums">${activeBoxes} Kotak Infaq / Koin aktif</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Kelolaan Wakaf</span>
              <i data-lucide="landmark" class="w-4 h-4 text-amber-600"></i>
            </div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(rep.pools.wakaf.balance)}</div>
            <div class="text-[11px] text-slate-500 mt-1 tabular-nums">${d.ziswaf_wakaf.length} sertifikat aset &amp; wakaf uang</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Saldo Dana Amil</span>
              <i data-lucide="briefcase" class="w-4 h-4 text-slate-600"></i>
            </div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(rep.pools.amil.balance)}</div>
            <div class="text-[11px] text-slate-500 mt-1 tabular-nums">Hak Amil Zakat ${cfg.amil_pct_zakat}% • Infaq ${cfg.amil_pct_infaq}%</div>
          </div>
        </div>

        <!-- Bar Rasio Penyaluran ACR & Ringkasan Operasional -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5">
            <div class="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Laporan Perubahan Dana (PSAK 109)</h2>
                <p class="text-xs text-slate-500">Pemisahan mutasi antar pos dana secara akuntabel dan anti-tercampur.</p>
              </div>
              <span class="text-xs font-bold text-emerald-700 font-mono tabular-nums">ACR ${rep.acrPct}%</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs border-collapse">
                <thead>
                  <tr class="border-b border-slate-200 text-slate-500">
                    <th class="py-2 pr-3 font-semibold">Pos Dana</th>
                    <th class="py-2 px-2 text-right font-semibold">Penerimaan</th>
                    <th class="py-2 px-2 text-right font-semibold">Hak Amil</th>
                    <th class="py-2 px-2 text-right font-semibold">Penyaluran</th>
                    <th class="py-2 pl-2 text-right font-semibold">Saldo Akhir</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${[rep.pools.zakat, rep.pools.infaq, rep.pools.wakaf, rep.pools.dskl, rep.pools.amil].map((p) => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-2.5 pr-3 font-bold text-slate-800">${Utils.escapeHtml(p.label)}</td>
                      <td class="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">${Utils.formatRp(p.grossIn + (p.yieldTotal || 0))}</td>
                      <td class="py-2.5 px-2 text-right font-mono tabular-nums text-amber-700">${p.amilDeduct > 0 ? '-' + Utils.formatRp(p.amilDeduct) : '—'}</td>
                      <td class="py-2.5 px-2 text-right font-mono tabular-nums text-rose-600">${Utils.formatRp(p.distOut)}</td>
                      <td class="py-2.5 pl-2 text-right font-mono tabular-nums font-extrabold text-emerald-700">${Utils.formatRp(p.balance)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between">
            <div>
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Sebaran Penyaluran 8 Asnaf</h2>
              <p class="text-xs text-slate-500 mb-3">${verifiedMustahik} Mustahik terverifikasi${pendingSurvey > 0 ? ` • ${pendingSurvey} menunggu survei` : ''}</p>
              <div class="h-44 relative">
                <canvas id="zis-asnaf-chart"></canvas>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 pt-3 border-t border-slate-100 text-[11px]">
              ${asnafTotals.slice(0, 6).map((a) => `
                <div class="flex items-center justify-between gap-1">
                  <span class="text-slate-600 truncate">${a.asnaf} (${a.count})</span>
                  <span class="font-mono font-bold text-slate-800 tabular-nums">${a.total > 0 ? Utils.formatRp(a.total).replace('Rp ', '') : '0'}</span>
                </div>`).join('')}
            </div>
          </div>
        </div>

        <!-- Transaksi BSZ Terbaru -->
        <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
          <div class="flex items-center justify-between mb-3">
            <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Penghimpunan &amp; BSZ Terbaru</h2>
            <span class="text-xs text-slate-500 font-semibold">${d.ziswaf_muzakki.length} Muzakki terdaftar</span>
          </div>
          ${recentCols.length === 0 ? `<p class="text-xs text-slate-500 py-4 text-center">Belum ada transaksi penghimpunan ZISWAF.</p>` : `
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-2 pr-3">No. BSZ &amp; Tgl</th>
                  <th class="py-2 px-2">Muzakki</th>
                  <th class="py-2 px-2">Pos Dana &amp; Jenis</th>
                  <th class="py-2 px-2 text-right">Nominal</th>
                  <th class="py-2 pl-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${recentCols.map((c) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-2.5 pr-3">
                      <div class="font-mono font-bold text-slate-800">${Utils.escapeHtml(c.bsz_no)}</div>
                      <div class="text-[11px] text-slate-500">${Utils.formatDate(c.trans_date)}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="font-bold text-slate-800">${Utils.escapeHtml(c.muzakki_name)}</div>
                      <div class="text-[11px] text-slate-500 font-mono">${Utils.escapeHtml(c.muzakki_npwz || 'Non-NPWZ')}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="font-semibold text-emerald-700">${Utils.escapeHtml(c.fund_pool)}</div>
                      <div class="text-[11px] text-slate-500">${Utils.escapeHtml(c.sub_type)} • ${Utils.escapeHtml(c.method)}</div>
                    </td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">${Utils.formatRp(c.amount)}</td>
                    <td class="py-2.5 pl-2 text-right">
                      <button type="button" data-print-bsz="${Utils.escapeHtml(c.id)}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold whitespace-nowrap">
                        <i data-lucide="printer" class="w-3.5 h-3.5 text-emerald-600"></i> BSZ
                      </button>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>`}
        </div>
      </div>
    `;

    // Chart 8 Asnaf
    if (typeof global.Chart !== 'undefined') {
      const canvas = container.querySelector('#zis-asnaf-chart');
      if (canvas) {
        if (activeChart) {
          try { activeChart.destroy(); } catch (_) {}
          activeChart = null;
        }
        const filtered = asnafTotals.filter((a) => a.total > 0);
        const labels = filtered.length ? filtered.map((a) => a.asnaf) : ['Belum ada penyaluran'];
        const values = filtered.length ? filtered.map((a) => a.total) : [1];
        const colors = ['#059669', '#0d9488', '#0284c7', '#d97706', '#7c3aed', '#db2777', '#475569', '#65a30d'];
        activeChart = new global.Chart(canvas.getContext('2d'), {
          type: 'doughnut',
          data: {
            labels,
            datasets: [{ data: values, backgroundColor: colors.slice(0, labels.length), borderWidth: 0 }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '62%',
            plugins: { legend: { display: false } },
          },
        });
      }
    }

    container.querySelector('#zis-dash-add-col')?.addEventListener('click', () => openAddCollectionModal(tenant, d, rerender));
    container.querySelector('#zis-dash-add-dist')?.addEventListener('click', () => openAddDistributionModal(tenant, d, rerender));
    container.querySelector('#zis-dash-print-psak')?.addEventListener('click', () => openPSAK109ReportA4(tenant, d));
    container.querySelectorAll('[data-print-bsz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = d.ziswaf_collections.find((x) => x.id === btn.dataset.printBsz);
        if (item) openBSZReceipt(tenant, item);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 2. PENGHIMPUNAN ZISWAF & BUKTI SETOR ZAKAT (BSZ)
  // ==========================================================================
  function renderPenghimpunan(container, tenant, d, rerender, role) {
    const rep = computePSAK109(d);
    const filtered = [...d.ziswaf_collections]
      .filter((c) => uiState.colFilterPool === 'Semua' || c.fund_pool === uiState.colFilterPool)
      .filter((c) => {
        const q = uiState.colSearch.trim().toLowerCase();
        if (!q) return true;
        return (
          String(c.muzakki_name || '').toLowerCase().includes(q) ||
          String(c.bsz_no || '').toLowerCase().includes(q) ||
          String(c.sub_type || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => String(b.trans_date).localeCompare(String(a.trans_date)));

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Penghimpunan ZISWAF &amp; Bukti Setor Zakat (BSZ)</h1>
            <p class="text-xs text-slate-500 mt-0.5">Terima Zakat, Infaq/Sedekah, Fidyah &amp; Wakaf Uang • Auto-split Hak Amil PSAK 109 &amp; QRIS Dinamis 0%.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="zis-btn-qris-quick" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold whitespace-nowrap">
              <i data-lucide="qr-code" class="w-4 h-4"></i> QRIS Dinamis 0%
            </button>
            <button type="button" id="zis-btn-add-col" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
              <i data-lucide="plus" class="w-4 h-4"></i> Catat Penerimaan &amp; BSZ
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Total Penghimpunan Bruto</div>
            <div class="font-mono text-base font-extrabold text-slate-900 mt-1 tabular-nums">${Utils.formatRp(rep.totalHimpun)}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Zakat Terhimpun</div>
            <div class="font-mono text-base font-extrabold text-emerald-700 mt-1 tabular-nums">${Utils.formatRp(rep.pools.zakat.grossIn)}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Infaq &amp; Sedekah</div>
            <div class="font-mono text-base font-extrabold text-teal-700 mt-1 tabular-nums">${Utils.formatRp(rep.pools.infaq.grossIn)}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Alokasi Hak Amil</div>
            <div class="font-mono text-base font-extrabold text-amber-700 mt-1 tabular-nums">${Utils.formatRp(rep.pools.amil.grossIn)}</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4">
          <div class="flex flex-col sm:flex-row gap-2.5">
            <input id="zis-col-search" type="search" value="${Utils.escapeHtml(uiState.colSearch)}" placeholder="Cari nama muzakki, nomor BSZ, atau jenis zakat..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-xs" />
            <select id="zis-col-pool" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
              <option value="Semua">Semua Pos Dana PSAK 109</option>
              ${FUND_POOLS.map((p) => `<option value="${Utils.escapeHtml(p)}" ${uiState.colFilterPool === p ? 'selected' : ''}>${Utils.escapeHtml(p)}</option>`).join('')}
            </select>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-2 pr-3">No. BSZ / Tgl</th>
                  <th class="py-2 px-2">Muzakki &amp; NPWZ</th>
                  <th class="py-2 px-2">Pos Dana &amp; Jenis</th>
                  <th class="py-2 px-2 text-right">Bruto</th>
                  <th class="py-2 px-2 text-right">Hak Amil</th>
                  <th class="py-2 pl-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${filtered.length === 0 ? `<tr><td colspan="6" class="py-8 text-center text-slate-400">Tidak ada data penghimpunan sesuai filter.</td></tr>` : filtered.map((c) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-2.5 pr-3">
                      <div class="font-mono font-bold text-slate-800">${Utils.escapeHtml(c.bsz_no)}</div>
                      <div class="text-[11px] text-slate-500">${Utils.formatDate(c.trans_date)}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="font-bold text-slate-800">${Utils.escapeHtml(c.muzakki_name)}</div>
                      <div class="text-[11px] text-slate-500 font-mono">${Utils.escapeHtml(c.muzakki_npwz || '-')}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="font-semibold text-emerald-700">${Utils.escapeHtml(c.fund_pool)}</div>
                      <div class="text-[11px] text-slate-500">${Utils.escapeHtml(c.sub_type)} • ${Utils.escapeHtml(c.method)}</div>
                    </td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">${Utils.formatRp(c.amount)}</td>
                    <td class="py-2.5 px-2 text-right font-mono text-amber-700 tabular-nums">${Number(c.amil_share || 0) > 0 ? Utils.formatRp(c.amil_share) : '—'}</td>
                    <td class="py-2.5 pl-2 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        <button type="button" data-bsz-print="${Utils.escapeHtml(c.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold whitespace-nowrap">Cetak BSZ</button>
                        <button type="button" data-bsz-wa="${Utils.escapeHtml(c.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold whitespace-nowrap">WA</button>
                        ${role === 'amil' ? `<button type="button" data-bsz-del="${Utils.escapeHtml(c.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Hapus"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ''}
                      </div>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#zis-btn-add-col')?.addEventListener('click', () => openAddCollectionModal(tenant, d, rerender));
    container.querySelector('#zis-btn-qris-quick')?.addEventListener('click', () => {
      openAddCollectionModal(tenant, d, rerender, { defaultMethod: 'QRIS Dinamis 0%', openQrisDirectly: true });
    });
    container.querySelector('#zis-col-search')?.addEventListener('input', (e) => {
      uiState.colSearch = e.target.value;
      renderPenghimpunan(container, tenant, d, rerender, role);
    });
    container.querySelector('#zis-col-pool')?.addEventListener('change', (e) => {
      uiState.colFilterPool = e.target.value;
      renderPenghimpunan(container, tenant, d, rerender, role);
    });
    container.querySelectorAll('[data-bsz-print]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = d.ziswaf_collections.find((x) => x.id === b.dataset.bszPrint);
        if (item) openBSZReceipt(tenant, item);
      });
    });
    container.querySelectorAll('[data-bsz-wa]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = d.ziswaf_collections.find((x) => x.id === b.dataset.bszWa);
        if (!item) return;
        Utils.openWhatsApp(
          item.phone_wa,
          `Assalamu'alaikum Bapak/Ibu *${item.muzakki_name}*,\n\nTerima kasih atas setoran *${item.sub_type}* (${item.fund_pool}) sebesar *${Utils.formatRp(item.amount)}* di *${tenant.name}*.\nNo. BSZ: ${item.bsz_no}\nNPWZ: ${item.muzakki_npwz || '-'}\nTanggal: ${Utils.formatDate(item.trans_date)}\n\n${d.ziswaf_config.wa_footer || ''}`,
          item.muzakki_name
        );
      });
    });
    container.querySelectorAll('[data-bsz-del]').forEach((b) => {
      b.addEventListener('click', () => {
        d.ziswaf_collections = d.ziswaf_collections.filter((x) => x.id !== b.dataset.bszDel);
        saveData(tenant.id, d);
        UI.toast('Transaksi penghimpunan dihapus.', 'info');
        rerender();
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 3. GERAKAN KOTAK INFAQ / KOIN (ALA KOIN NU / UPZIS / RANTING)
  // ==========================================================================
  function renderKoinInfaq(container, tenant, d, rerender, role) {
    const regions = ['Semua', ...Array.from(new Set(d.ziswaf_koin_boxes.map((b) => b.region).filter(Boolean)))];
    const boxes = d.ziswaf_koin_boxes.filter((b) => uiState.koinRegion === 'Semua' || b.region === uiState.koinRegion);
    const monthPickups = d.ziswaf_koin_pickups.filter((p) => p.period_month === uiState.koinMonth);
    const pickedBoxIds = new Set(monthPickups.map((p) => p.box_id));
    const totalMonthKoin = monthPickups.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalAllKoin = d.ziswaf_koin_pickups.reduce((s, p) => s + Number(p.amount || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Gerakan Kotak Infaq / KOIN (UPZIS &amp; Ranting)</h1>
            <p class="text-xs text-slate-500 mt-0.5">Kelola kaleng/kotak infaq rumah tangga &amp; toko, jadwal jemput bulanan kolektor, serta rekap otomatis ke Dana Infaq PSAK 109.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="zis-btn-add-box" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold whitespace-nowrap">
              <i data-lucide="plus" class="w-4 h-4 text-emerald-600"></i> Daftarkan Kotak Baru
            </button>
            <button type="button" id="zis-btn-pickup-koin" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
              <i data-lucide="hand-coins" class="w-4 h-4"></i> Input Setoran Jemput Koin
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Total Kotak Aktif</div>
            <div class="font-mono text-lg font-extrabold text-slate-900 mt-1 tabular-nums">${d.ziswaf_koin_boxes.filter((b) => b.status === 'Aktif').length} Kotak</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Dijemput (${uiState.koinMonth})</div>
            <div class="font-mono text-lg font-extrabold text-emerald-700 mt-1 tabular-nums">${pickedBoxIds.size} / ${d.ziswaf_koin_boxes.length}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Perolehan Bulan Ini</div>
            <div class="font-mono text-lg font-extrabold text-emerald-700 mt-1 tabular-nums">${Utils.formatRp(totalMonthKoin)}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Akumulasi Koin Infaq</div>
            <div class="font-mono text-lg font-extrabold text-slate-900 mt-1 tabular-nums">${Utils.formatRp(totalAllKoin)}</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div class="flex flex-wrap items-center gap-2">
              <select id="zis-koin-region" class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                ${regions.map((r) => `<option value="${Utils.escapeHtml(r)}" ${uiState.koinRegion === r ? 'selected' : ''}>Wilayah: ${Utils.escapeHtml(r)}</option>`).join('')}
              </select>
              <input id="zis-koin-month" type="month" value="${Utils.escapeHtml(uiState.koinMonth)}" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold" />
            </div>
            <span class="text-xs text-slate-500">Klik <strong>Jemput</strong> untuk mencatat hasil hitung koin bulan terpilih.</span>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-2 pr-3">Kode Kotak</th>
                  <th class="py-2 px-2">Pemegang / Donatur</th>
                  <th class="py-2 px-2">Wilayah &amp; Kolektor</th>
                  <th class="py-2 px-2 text-right">Akumulasi</th>
                  <th class="py-2 px-2">Status ${uiState.koinMonth}</th>
                  <th class="py-2 pl-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${boxes.length === 0 ? `<tr><td colspan="6" class="py-8 text-center text-slate-400">Belum ada kotak infaq terdaftar.</td></tr>` : boxes.map((b) => {
                  const picked = monthPickups.find((p) => p.box_id === b.id);
                  return `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-2.5 pr-3 font-mono font-bold text-slate-800">${Utils.escapeHtml(b.box_code)}</td>
                    <td class="py-2.5 px-2">
                      <div class="font-bold text-slate-800">${Utils.escapeHtml(b.holder_name)}</div>
                      <div class="text-[11px] text-slate-500">${Utils.escapeHtml(b.phone_wa || '-')}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="font-semibold text-slate-700">${Utils.escapeHtml(b.region)}</div>
                      <div class="text-[11px] text-slate-500">Kolektor: ${Utils.escapeHtml(b.collector_name || '-')}</div>
                    </td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">${Utils.formatRp(b.total_collected || 0)}</td>
                    <td class="py-2.5 px-2">
                      ${picked
                        ? `<span class="text-emerald-700 font-bold tabular-nums">Sudah (${Utils.formatRp(picked.amount)})</span>`
                        : `<span class="text-amber-700 font-semibold">Belum Dijemput</span>`}
                    </td>
                    <td class="py-2.5 pl-2 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        <button type="button" data-koin-collect="${Utils.escapeHtml(b.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap">Jemput</button>
                        <button type="button" data-koin-wa="${Utils.escapeHtml(b.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold whitespace-nowrap">WA</button>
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

    container.querySelector('#zis-btn-add-box')?.addEventListener('click', () => openAddKoinBoxModal(tenant, d, rerender));
    container.querySelector('#zis-btn-pickup-koin')?.addEventListener('click', () => openPickupKoinModal(tenant, d, rerender, null));
    container.querySelector('#zis-koin-region')?.addEventListener('change', (e) => {
      uiState.koinRegion = e.target.value;
      renderKoinInfaq(container, tenant, d, rerender, role);
    });
    container.querySelector('#zis-koin-month')?.addEventListener('change', (e) => {
      uiState.koinMonth = e.target.value || Utils.monthISO();
      renderKoinInfaq(container, tenant, d, rerender, role);
    });
    container.querySelectorAll('[data-koin-collect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const box = d.ziswaf_koin_boxes.find((x) => x.id === btn.dataset.koinCollect);
        if (box) openPickupKoinModal(tenant, d, rerender, box);
      });
    });
    container.querySelectorAll('[data-koin-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const box = d.ziswaf_koin_boxes.find((x) => x.id === btn.dataset.koinWa);
        if (!box) return;
        Utils.openWhatsApp(
          box.phone_wa,
          `Assalamu'alaikum Bapak/Ibu *${box.holder_name}*, kami dari kolektor Kotak Infaq/Koin *${tenant.name}* (${box.region}) menginformasikan jadwal penjemputan kotak *${box.box_code}* untuk periode ${uiState.koinMonth}. Jazakumullahu khairan.`,
          box.holder_name
        );
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 4. DATABASE MUZAKKI (NPWZ) & MUSTAHIK (8 ASNAF + SURVEI)
  // ==========================================================================
  function renderMuzakkiMustahik(container, tenant, d, rerender, role) {
    const muzakkiList = d.ziswaf_muzakki.filter((m) => {
      const q = uiState.muzakkiSearch.trim().toLowerCase();
      if (!q) return true;
      return String(m.full_name || '').toLowerCase().includes(q) || String(m.npwz || '').toLowerCase().includes(q);
    });

    const mustahikList = d.ziswaf_mustahik
      .filter((m) => uiState.mustahikAsnaf === 'Semua' || m.asnaf === uiState.mustahikAsnaf)
      .filter((m) => {
        const q = uiState.mustahikSearch.trim().toLowerCase();
        if (!q) return true;
        return String(m.full_name || '').toLowerCase().includes(q) || String(m.region || '').toLowerCase().includes(q) || String(m.mustahik_no || '').toLowerCase().includes(q);
      });

    container.innerHTML = `
      <div class="space-y-6">
        <!-- SECTION MUSTAHIK 8 ASNAF -->
        <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display text-lg sm:text-xl font-extrabold text-slate-900">Database Mustahik (8 Asnaf &amp; Survei Kelayakan)</h1>
              <p class="text-xs text-slate-500 mt-0.5">Klasifikasi 8 Golongan Asnaf sesuai QS. At-Taubah: 60 dan alur verifikasi survei kelayakan SIMBA BAZNAS.</p>
            </div>
            <button type="button" id="zis-btn-add-mustahik" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap">
              <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Mustahik
            </button>
          </div>

          <div class="flex flex-col sm:flex-row gap-2.5">
            <input id="zis-mst-search" type="search" value="${Utils.escapeHtml(uiState.mustahikSearch)}" placeholder="Cari nama mustahik, kode, atau wilayah..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-xs" />
            <select id="zis-mst-asnaf" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
              <option value="Semua">Semua 8 Asnaf (${d.ziswaf_mustahik.length})</option>
              ${ASNAF_LIST.map((a) => `<option value="${a}" ${uiState.mustahikAsnaf === a ? 'selected' : ''}>Asnaf ${a} (${d.ziswaf_mustahik.filter((m) => m.asnaf === a).length})</option>`).join('')}
            </select>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-2 pr-3">Kode &amp; Nama Mustahik</th>
                  <th class="py-2 px-2">Asnaf</th>
                  <th class="py-2 px-2">Wilayah &amp; Tanggungan</th>
                  <th class="py-2 px-2">Status Survei</th>
                  <th class="py-2 pl-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${mustahikList.length === 0 ? `<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada data mustahik pada filter ini.</td></tr>` : mustahikList.map((m) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-2.5 pr-3">
                      <div class="font-bold text-slate-800">${Utils.escapeHtml(m.full_name)}</div>
                      <div class="text-[11px] text-slate-500 font-mono">${Utils.escapeHtml(m.mustahik_no)} ${m.nik ? '• NIK ' + Utils.escapeHtml(m.nik) : ''}</div>
                    </td>
                    <td class="py-2.5 px-2 font-bold text-emerald-700">${Utils.escapeHtml(m.asnaf)}</td>
                    <td class="py-2.5 px-2">
                      <div class="text-slate-700">${Utils.escapeHtml(m.region || '-')}</div>
                      <div class="text-[11px] text-slate-500">${Number(m.dependents || 1)} tanggungan • Penghasilan ${Utils.formatRp(m.monthly_income || 0)}/bln</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <span class="font-bold ${m.survey_status === 'Terverifikasi' ? 'text-emerald-700' : m.survey_status === 'Ditolak' ? 'text-rose-600' : 'text-amber-700'}">${Utils.escapeHtml(m.survey_status)}</span>
                      ${m.survey_notes ? `<div class="text-[11px] text-slate-500 truncate max-w-[200px]">${Utils.escapeHtml(m.survey_notes)}</div>` : ''}
                    </td>
                    <td class="py-2.5 pl-2 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        ${m.survey_status !== 'Terverifikasi' ? `<button type="button" data-verify-mst="${Utils.escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap">Verifikasi</button>` : ''}
                        <button type="button" data-salur-mst="${Utils.escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold whitespace-nowrap">Salurkan</button>
                      </div>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- SECTION MUZAKKI & NPWZ -->
        <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 class="font-display text-lg font-extrabold text-slate-900">Database Muzakki &amp; NPWZ</h2>
              <p class="text-xs text-slate-500 mt-0.5">Nomor Pokok Wajib Zakat (NPWZ) otomatis untuk rekap setoran tahunan dan pengurangan pajak PPh.</p>
            </div>
            <button type="button" id="zis-btn-add-muzakki" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap">
              <i data-lucide="user-check" class="w-4 h-4"></i> Daftarkan Muzakki (NPWZ)
            </button>
          </div>

          <input id="zis-mzk-search" type="search" value="${Utils.escapeHtml(uiState.muzakkiSearch)}" placeholder="Cari nama muzakki atau nomor NPWZ..." class="w-full sm:max-w-md px-3.5 py-2 rounded-xl border border-slate-200 text-xs" />

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-2 pr-3">NPWZ &amp; Nama Muzakki</th>
                  <th class="py-2 px-2">Tipe &amp; Wilayah</th>
                  <th class="py-2 px-2 text-right">Total ZISWAF</th>
                  <th class="py-2 pl-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${muzakkiList.length === 0 ? `<tr><td colspan="4" class="py-6 text-center text-slate-400">Belum ada data muzakki.</td></tr>` : muzakkiList.map((m) => {
                  const totalGive = d.ziswaf_collections
                    .filter((c) => c.muzakki_id === m.id || (c.muzakki_npwz && c.muzakki_npwz === m.npwz))
                    .reduce((s, c) => s + Number(c.amount || 0), 0);
                  return `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-2.5 pr-3">
                      <div class="font-bold text-slate-800">${Utils.escapeHtml(m.full_name)}</div>
                      <div class="text-[11px] text-emerald-700 font-mono font-semibold">${Utils.escapeHtml(m.npwz)}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="text-slate-700">${Utils.escapeHtml(m.muzakki_type || 'Perorangan')}</div>
                      <div class="text-[11px] text-slate-500">${Utils.escapeHtml(m.region || m.address || '-')}</div>
                    </td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">${Utils.formatRp(totalGive)}</td>
                    <td class="py-2.5 pl-2 text-right">
                      <button type="button" data-mzk-wa="${Utils.escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold whitespace-nowrap">Sapa WA</button>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#zis-btn-add-mustahik')?.addEventListener('click', () => openAddMustahikModal(tenant, d, rerender));
    container.querySelector('#zis-btn-add-muzakki')?.addEventListener('click', () => openAddMuzakkiModal(tenant, d, rerender));
    container.querySelector('#zis-mst-search')?.addEventListener('input', (e) => {
      uiState.mustahikSearch = e.target.value;
      renderMuzakkiMustahik(container, tenant, d, rerender, role);
    });
    container.querySelector('#zis-mst-asnaf')?.addEventListener('change', (e) => {
      uiState.mustahikAsnaf = e.target.value;
      renderMuzakkiMustahik(container, tenant, d, rerender, role);
    });
    container.querySelector('#zis-mzk-search')?.addEventListener('input', (e) => {
      uiState.muzakkiSearch = e.target.value;
      renderMuzakkiMustahik(container, tenant, d, rerender, role);
    });
    container.querySelectorAll('[data-verify-mst]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = d.ziswaf_mustahik.find((x) => x.id === btn.dataset.verifyMst);
        if (m) {
          m.survey_status = 'Terverifikasi';
          saveData(tenant.id, d);
          UI.toast(`Mustahik ${m.full_name} terverifikasi layak menerima bantuan.`, 'success');
          rerender();
        }
      });
    });
    container.querySelectorAll('[data-salur-mst]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = d.ziswaf_mustahik.find((x) => x.id === btn.dataset.salurMst);
        if (m) openAddDistributionModal(tenant, d, rerender, m);
      });
    });
    container.querySelectorAll('[data-mzk-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = d.ziswaf_muzakki.find((x) => x.id === btn.dataset.mzkWa);
        if (!m) return;
        Utils.openWhatsApp(
          m.phone_wa,
          `Assalamu'alaikum Bapak/Ibu *${m.full_name}* (NPWZ: ${m.npwz}), semoga selalu sehat dan diberkahi. Kami dari *${tenant.name}* siap melayani penjemputan atau pembayaran Zakat/Infaq Anda bulan ini. Terima kasih.`,
          m.full_name
        );
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 5. PENYALURAN & PENDAYAGUNAAN 5 PILAR PROGRAM + BAST A4
  // ==========================================================================
  function renderPenyaluran(container, tenant, d, rerender, role) {
    const rep = computePSAK109(d);
    const list = [...d.ziswaf_distributions]
      .filter((x) => uiState.distFilterPillar === 'Semua' || x.pillar === uiState.distFilterPillar)
      .sort((a, b) => String(b.dist_date).localeCompare(String(a.dist_date)));

    const totalJiwa = d.ziswaf_distributions.reduce((s, x) => s + Number(x.beneficiaries_count || 1), 0);
    const produktifSum = d.ziswaf_distributions
      .filter((x) => String(x.dist_type || '').includes('Produktif'))
      .reduce((s, x) => s + Number(x.amount || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Penyaluran &amp; Pendayagunaan (5 Pilar Program)</h1>
            <p class="text-xs text-slate-500 mt-0.5">Pendidikan, Kesehatan, Ekonomi/UMKM, Dakwah &amp; Kemanusiaan • Terhubung ke 8 Asnaf &amp; Cetak BAST A4.</p>
          </div>
          <button type="button" id="zis-btn-add-dist" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
            <i data-lucide="plus" class="w-4 h-4"></i> Catat Penyaluran &amp; BAST
          </button>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Total Tersalurkan</div>
            <div class="font-mono text-base font-extrabold text-slate-900 mt-1 tabular-nums">${Utils.formatRp(rep.totalSalur)}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Rasio Penyaluran (ACR)</div>
            <div class="font-mono text-base font-extrabold text-emerald-700 mt-1 tabular-nums">${rep.acrPct}%</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Penerima Manfaat</div>
            <div class="font-mono text-base font-extrabold text-slate-900 mt-1 tabular-nums">${totalJiwa} Jiwa</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-3.5">
            <div class="text-[11px] font-semibold text-slate-500">Pendayagunaan Produktif</div>
            <div class="font-mono text-base font-extrabold text-teal-700 mt-1 tabular-nums">${Utils.formatRp(produktifSum)}</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <select id="zis-dist-pillar" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
              <option value="Semua">Semua Pilar Program</option>
              ${FIVE_PILLARS.map((p) => `<option value="${Utils.escapeHtml(p)}" ${uiState.distFilterPillar === p ? 'selected' : ''}>${Utils.escapeHtml(p)}</option>`).join('')}
            </select>
            <span class="text-xs text-slate-500">Dana Zakat hanya disalurkan kepada 8 Asnaf yang terverifikasi.</span>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-2 pr-3">No. BAST &amp; Tgl</th>
                  <th class="py-2 px-2">Program &amp; Pilar</th>
                  <th class="py-2 px-2">Penerima &amp; Asnaf</th>
                  <th class="py-2 px-2">Sumber Dana</th>
                  <th class="py-2 px-2 text-right">Nominal</th>
                  <th class="py-2 pl-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${list.length === 0 ? `<tr><td colspan="6" class="py-8 text-center text-slate-400">Belum ada catatan penyaluran.</td></tr>` : list.map((x) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="py-2.5 pr-3">
                      <div class="font-mono font-bold text-slate-800">${Utils.escapeHtml(x.bast_no)}</div>
                      <div class="text-[11px] text-slate-500">${Utils.formatDate(x.dist_date)}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="font-bold text-slate-800">${Utils.escapeHtml(x.program_name)}</div>
                      <div class="text-[11px] text-slate-500">${Utils.escapeHtml(x.pillar)} • ${Utils.escapeHtml(x.dist_type || 'Konsumtif')}</div>
                    </td>
                    <td class="py-2.5 px-2">
                      <div class="font-semibold text-slate-800">${Utils.escapeHtml(x.recipient_name)}</div>
                      <div class="text-[11px] text-emerald-700 font-semibold">${Utils.escapeHtml(x.asnaf || 'Umum')} • ${Number(x.beneficiaries_count || 1)} jiwa</div>
                    </td>
                    <td class="py-2.5 px-2 text-slate-700 font-medium">${Utils.escapeHtml(x.fund_pool)}</td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold text-rose-700 tabular-nums">${Utils.formatRp(x.amount)}</td>
                    <td class="py-2.5 pl-2 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        <button type="button" data-bast-print="${Utils.escapeHtml(x.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold whitespace-nowrap">BAST A4</button>
                        ${role === 'amil' ? `<button type="button" data-bast-del="${Utils.escapeHtml(x.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Hapus"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ''}
                      </div>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#zis-btn-add-dist')?.addEventListener('click', () => openAddDistributionModal(tenant, d, rerender));
    container.querySelector('#zis-dist-pillar')?.addEventListener('change', (e) => {
      uiState.distFilterPillar = e.target.value;
      renderPenyaluran(container, tenant, d, rerender, role);
    });
    container.querySelectorAll('[data-bast-print]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = d.ziswaf_distributions.find((x) => x.id === b.dataset.bastPrint);
        if (item) openBASTDocumentA4(tenant, item);
      });
    });
    container.querySelectorAll('[data-bast-del]').forEach((b) => {
      b.addEventListener('click', () => {
        d.ziswaf_distributions = d.ziswaf_distributions.filter((x) => x.id !== b.dataset.bastDel);
        saveData(tenant.id, d);
        UI.toast('Catatan penyaluran dihapus.', 'info');
        rerender();
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 6. WAKAF UANG & ASET WAKAF PRODUKTIF + SERTIFIKAT WAKAF A4
  // ==========================================================================
  function renderWakaf(container, tenant, d, rerender) {
    const totalPokok = d.ziswaf_wakaf.reduce((s, w) => s + Number(w.nominal_value || 0), 0);
    const totalYield = d.ziswaf_wakaf.reduce((s, w) => s + Number(w.annual_yield || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl font-extrabold text-slate-900">Manajemen Wakaf &amp; Aset Produktif</h1>
            <p class="text-xs text-slate-500 mt-0.5">Pencatatan Wakif, Nazhir, nilai pokok abadi wakaf, hasil manfaat produktif, serta cetak Sertifikat Wakaf A4.</p>
          </div>
          <button type="button" id="zis-btn-add-wakaf" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">
            <i data-lucide="landmark" class="w-4 h-4"></i> Catat Ikrar Wakaf
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="bg-white rounded-xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Total Nilai Pokok Aset Wakaf</div>
            <div class="font-mono text-lg font-extrabold text-emerald-700 mt-1 tabular-nums">${Utils.formatRp(totalPokok)}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Hasil Manfaat Wakaf Produktif</div>
            <div class="font-mono text-lg font-extrabold text-slate-900 mt-1 tabular-nums">${Utils.formatRp(totalYield)}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Jumlah Sertifikat Wakaf</div>
            <div class="font-mono text-lg font-extrabold text-slate-900 mt-1 tabular-nums">${d.ziswaf_wakaf.length} Aset / Ikrar</div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${d.ziswaf_wakaf.length === 0 ? `<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Belum ada data ikrar wakaf.</div>` : d.ziswaf_wakaf.map((w) => `
            <div class="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between gap-4">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="font-mono text-[11px] font-bold text-emerald-700">${Utils.escapeHtml(w.cert_no)} • ${Utils.formatDate(w.wakaf_date)}</div>
                    <h3 class="font-display font-bold text-base text-slate-900 mt-0.5">${Utils.escapeHtml(w.asset_desc)}</h3>
                  </div>
                  <span class="text-xs font-bold text-slate-600 whitespace-nowrap">${Utils.escapeHtml(w.status)}</span>
                </div>
                <div class="mt-3 space-y-1 text-xs text-slate-600">
                  <div><strong>Wakif:</strong> ${Utils.escapeHtml(w.wakif_name)}</div>
                  <div><strong>Jenis:</strong> ${Utils.escapeHtml(w.wakaf_type)} • <strong>Nazhir:</strong> ${Utils.escapeHtml(w.nazhir_name)}</div>
                  <div><strong>Peruntukan:</strong> ${Utils.escapeHtml(w.mauquf_alaih || '-')}</div>
                </div>
              </div>
              <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div class="text-[11px] text-slate-500">Nilai Pokok / Hasil Manfaat</div>
                  <div class="font-mono text-sm font-extrabold text-emerald-700 tabular-nums">${Utils.formatRp(w.nominal_value)} ${Number(w.annual_yield || 0) > 0 ? `<span class="text-slate-500 font-normal text-xs">(+${Utils.formatRp(w.annual_yield)}/thn)</span>` : ''}</div>
                </div>
                <button type="button" data-wakaf-cert="${Utils.escapeHtml(w.id)}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 whitespace-nowrap">
                  <i data-lucide="award" class="w-4 h-4 text-emerald-600"></i> Sertifikat A4
                </button>
              </div>
            </div>`).join('')}
        </div>
      </div>
    `;

    container.querySelector('#zis-btn-add-wakaf')?.addEventListener('click', () => openAddWakafModal(tenant, d, rerender));
    container.querySelectorAll('[data-wakaf-cert]').forEach((b) => {
      b.addEventListener('click', () => {
        const w = d.ziswaf_wakaf.find((x) => x.id === b.dataset.wakafCert);
        if (w) openWakafCertificateA4(tenant, w);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 7. PORTAL MUZAKKI: KALKULATOR ZAKAT, CEK NPWZ/BSZ & TRANSPARANSI PUBLIK
  // ==========================================================================
  function renderPortal(container, tenant, d, rerender) {
    const cfg = d.ziswaf_config;
    const rep = computePSAK109(d);
    const goldPrice = Number(cfg.gold_price_gram || 1450000);
    const nisabYear = goldPrice * 85;
    const nisabMonth = Math.round(nisabYear / 12);

    const npwzQ = uiState.npwzQuery.trim().toLowerCase();
    const matchedCols = npwzQ
      ? d.ziswaf_collections.filter(
          (c) =>
            String(c.muzakki_npwz || '').toLowerCase().includes(npwzQ) ||
            String(c.muzakki_name || '').toLowerCase().includes(npwzQ) ||
            String(c.bsz_no || '').toLowerCase().includes(npwzQ)
        )
      : [];

    container.innerHTML = `
      <div class="space-y-5">
        <div class="bg-emerald-900 text-white rounded-2xl p-5 sm:p-6">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div class="text-xs font-bold text-emerald-200 uppercase tracking-wider">Portal Muzakki &amp; Transparansi Publik</div>
              <h1 class="font-display text-xl sm:text-2xl font-extrabold mt-1">${Utils.escapeHtml(tenant.name)}</h1>
              <p class="text-xs sm:text-sm text-emerald-100 mt-1">${Utils.escapeHtml(cfg.institution_type)} • ${Utils.escapeHtml(cfg.sk_number)}</p>
            </div>
            <div class="grid grid-cols-2 gap-3 text-left sm:text-right">
              <div class="bg-white/10 rounded-xl px-4 py-2.5">
                <div class="text-[11px] text-emerald-200">Total Penghimpunan</div>
                <div class="font-mono text-sm sm:text-base font-extrabold tabular-nums">${Utils.formatRp(rep.totalHimpun)}</div>
              </div>
              <div class="bg-white/10 rounded-xl px-4 py-2.5">
                <div class="text-[11px] text-emerald-200">Tersalurkan (ACR ${rep.acrPct}%)</div>
                <div class="font-mono text-sm sm:text-base font-extrabold tabular-nums">${Utils.formatRp(rep.totalSalur)}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <!-- KALKULATOR ZAKAT OTOMATIS -->
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Kalkulator Zakat (Nisab 85 Gram Emas)</h2>
              <p class="text-xs text-slate-500 mt-0.5">Acuan emas ${Utils.formatRp(goldPrice)}/gr • Nisab tahunan ${Utils.formatRp(nisabYear)} (${Utils.formatRp(nisabMonth)}/bln).</p>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              ${[
                { id: 'profesi', label: 'Profesi' },
                { id: 'maal', label: 'Maal / Harta' },
                { id: 'emas', label: 'Emas' },
                { id: 'fitrah', label: 'Fitrah' },
              ].map((m) => `
                <button type="button" data-calc-tab="${m.id}" class="px-3 py-2.5 rounded-xl font-bold border transition whitespace-nowrap ${uiState.calcMode === m.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}">
                  ${m.label}
                </button>`).join('')}
            </div>

            <div id="zis-calc-body" class="space-y-3 text-xs"></div>
          </div>

          <!-- CEK NPWZ & UNDUH BSZ -->
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Cek NPWZ &amp; Unduh Bukti Setor Zakat (BSZ)</h2>
              <p class="text-xs text-slate-500 mt-0.5">Masukkan nomor NPWZ, nama Muzakki, atau nomor BSZ untuk mencetak ulang bukti pengurang PPh.</p>
            </div>
            <div class="flex gap-2">
              <input id="zis-portal-npwz" type="search" value="${Utils.escapeHtml(uiState.npwzQuery)}" placeholder="Contoh: NPWZ-3275-0001 atau nama Anda..." class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs" />
              <button type="button" id="zis-portal-search-btn" class="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap">Cari</button>
            </div>
            ${npwzQ ? `
              <div class="space-y-2 max-h-64 overflow-y-auto">
                ${matchedCols.length === 0 ? `<div class="text-xs text-slate-500 py-4 text-center">Data tidak ditemukan untuk "${Utils.escapeHtml(uiState.npwzQuery)}".</div>` : matchedCols.map((c) => `
                  <div class="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <div class="font-mono font-bold text-xs text-emerald-700">${Utils.escapeHtml(c.bsz_no)} • ${Utils.formatDate(c.trans_date)}</div>
                      <div class="font-bold text-slate-900 text-xs">${Utils.escapeHtml(c.muzakki_name)} — ${Utils.escapeHtml(c.sub_type)}</div>
                      <div class="font-mono text-xs font-bold text-slate-700 tabular-nums">${Utils.formatRp(c.amount)}</div>
                    </div>
                    <button type="button" data-portal-bsz="${Utils.escapeHtml(c.id)}" class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap">Cetak BSZ</button>
                  </div>`).join('')}
              </div>` : `
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 space-y-1.5">
                <div class="font-bold text-slate-800">Ringkasan Transparansi Dana Kelolaan</div>
                <div class="flex justify-between"><span>Saldo Dana Zakat (8 Asnaf)</span><strong class="font-mono text-emerald-700 tabular-nums">${Utils.formatRp(rep.pools.zakat.balance)}</strong></div>
                <div class="flex justify-between"><span>Saldo Dana Infaq &amp; Koin</span><strong class="font-mono text-slate-800 tabular-nums">${Utils.formatRp(rep.pools.infaq.balance)}</strong></div>
                <div class="flex justify-between"><span>Aset &amp; Dana Wakaf</span><strong class="font-mono text-slate-800 tabular-nums">${Utils.formatRp(rep.pools.wakaf.balance)}</strong></div>
              </div>`}
          </div>
        </div>
      </div>
    `;

    function renderCalcForm() {
      const host = container.querySelector('#zis-calc-body');
      if (!host) return;
      if (uiState.calcMode === 'profesi') {
        host.innerHTML = `
          <div>
            <label class="block font-bold text-slate-700 mb-1">Penghasilan / Gaji per Bulan (Rp)</label>
            <input id="zc-income" type="number" min="0" value="12000000" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Bonus / Pendapatan Lain Bulan Ini (Rp)</label>
            <input id="zc-bonus" type="number" min="0" value="0" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm" />
          </div>
          <div id="zc-result" class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2"></div>
        `;
        const recalc = () => {
          const total = Number(host.querySelector('#zc-income')?.value || 0) + Number(host.querySelector('#zc-bonus')?.value || 0);
          const wajib = total >= nisabMonth;
          const zakat = wajib ? Math.round(total * 0.025) : 0;
          host.querySelector('#zc-result').innerHTML = `
            <div class="flex items-center justify-between">
              <span class="font-bold text-emerald-900">${wajib ? 'Wajib Zakat Profesi (2,5%)' : 'Belum Mencapai Nisab Bulanan'}</span>
              <span class="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">${Utils.formatRp(zakat)}</span>
            </div>
            <p class="text-[11px] text-emerald-800">${wajib ? 'Penghasilan Anda melebihi nisab bulanan (' + Utils.formatRp(nisabMonth) + ').' : 'Anda tetap dianjurkan menunaikan Infaq/Sedekah seikhlasnya.'}</p>
            <button type="button" id="zc-pay-btn" class="w-full mt-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">
              ${wajib ? 'Tunaikan Zakat via QRIS Dinamis 0%' : 'Tunaikan Infaq Rp 50.000 via QRIS 0%'}
            </button>`;
          host.querySelector('#zc-pay-btn')?.addEventListener('click', () => {
            openQuickPortalQris(tenant, d, rerender, {
              fund_pool: wajib ? 'Dana Zakat' : 'Dana Infaq/Sedekah',
              sub_type: wajib ? 'Zakat Penghasilan / Profesi' : 'Infaq Tidak Terikat (Umum)',
              amount: wajib ? zakat : 50000,
            });
          });
        };
        host.querySelector('#zc-income')?.addEventListener('input', recalc);
        host.querySelector('#zc-bonus')?.addEventListener('input', recalc);
        recalc();
      } else if (uiState.calcMode === 'maal') {
        host.innerHTML = `
          <div>
            <label class="block font-bold text-slate-700 mb-1">Total Tabungan, Deposito &amp; Aset Lancar 1 Haul (Rp)</label>
            <input id="zc-maal-asset" type="number" min="0" value="150000000" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Utang Jatuh Tempo Tahun Ini (Rp)</label>
            <input id="zc-maal-debt" type="number" min="0" value="0" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm" />
          </div>
          <div id="zc-result" class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2"></div>
        `;
        const recalc = () => {
          const net = Math.max(0, Number(host.querySelector('#zc-maal-asset')?.value || 0) - Number(host.querySelector('#zc-maal-debt')?.value || 0));
          const wajib = net >= nisabYear;
          const zakat = wajib ? Math.round(net * 0.025) : 0;
          host.querySelector('#zc-result').innerHTML = `
            <div class="flex items-center justify-between">
              <span class="font-bold text-emerald-900">${wajib ? 'Wajib Zakat Maal (2,5%)' : 'Belum Mencapai Nisab (85gr Emas)'}</span>
              <span class="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">${Utils.formatRp(zakat)}</span>
            </div>
            <p class="text-[11px] text-emerald-800">Harta bersih: ${Utils.formatRp(net)} • Nisab tahunan: ${Utils.formatRp(nisabYear)}.</p>
            ${wajib ? `<button type="button" id="zc-pay-btn" class="w-full mt-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">Tunaikan Zakat Maal via QRIS 0%</button>` : ''}`;
          host.querySelector('#zc-pay-btn')?.addEventListener('click', () => {
            openQuickPortalQris(tenant, d, rerender, { fund_pool: 'Dana Zakat', sub_type: 'Zakat Maal / Tabungan', amount: zakat });
          });
        };
        host.querySelector('#zc-maal-asset')?.addEventListener('input', recalc);
        host.querySelector('#zc-maal-debt')?.addEventListener('input', recalc);
        recalc();
      } else if (uiState.calcMode === 'emas') {
        host.innerHTML = `
          <div>
            <label class="block font-bold text-slate-700 mb-1">Berat Emas Simpanan 1 Tahun (Gram)</label>
            <input id="zc-gold-gram" type="number" min="0" step="0.5" value="100" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm" />
          </div>
          <div id="zc-result" class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2"></div>
        `;
        const recalc = () => {
          const grams = Number(host.querySelector('#zc-gold-gram')?.value || 0);
          const wajib = grams >= 85;
          const zakat = wajib ? Math.round(grams * goldPrice * 0.025) : 0;
          host.querySelector('#zc-result').innerHTML = `
            <div class="flex items-center justify-between">
              <span class="font-bold text-emerald-900">${wajib ? 'Wajib Zakat Emas (2,5%)' : 'Belum Mencapai Nisab 85 Gram'}</span>
              <span class="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">${Utils.formatRp(zakat)}</span>
            </div>
            ${wajib ? `<button type="button" id="zc-pay-btn" class="w-full mt-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">Tunaikan Zakat Emas via QRIS 0%</button>` : ''}`;
          host.querySelector('#zc-pay-btn')?.addEventListener('click', () => {
            openQuickPortalQris(tenant, d, rerender, { fund_pool: 'Dana Zakat', sub_type: 'Zakat Emas & Perak', amount: zakat });
          });
        };
        host.querySelector('#zc-gold-gram')?.addEventListener('input', recalc);
        recalc();
      } else {
        const fitrahNom = Number(cfg.fitrah_nominal || 45000);
        host.innerHTML = `
          <div>
            <label class="block font-bold text-slate-700 mb-1">Jumlah Jiwa / Anggota Keluarga</label>
            <input id="zc-fitrah-jiwa" type="number" min="1" value="4" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm" />
          </div>
          <div id="zc-result" class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2"></div>
        `;
        const recalc = () => {
          const jiwa = Math.max(1, Number(host.querySelector('#zc-fitrah-jiwa')?.value || 1));
          const total = jiwa * fitrahNom;
          host.querySelector('#zc-result').innerHTML = `
            <div class="flex items-center justify-between">
              <span class="font-bold text-emerald-900">Zakat Fitrah (${jiwa} Jiwa × ${Utils.formatRp(fitrahNom)})</span>
              <span class="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">${Utils.formatRp(total)}</span>
            </div>
            <p class="text-[11px] text-emerald-800">Setara ${(jiwa * Number(cfg.fitrah_rice_kg || 2.5)).toFixed(1)} kg beras berkualitas.</p>
            <button type="button" id="zc-pay-btn" class="w-full mt-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">Tunaikan Zakat Fitrah via QRIS 0%</button>`;
          host.querySelector('#zc-pay-btn')?.addEventListener('click', () => {
            openQuickPortalQris(tenant, d, rerender, { fund_pool: 'Dana Zakat', sub_type: 'Zakat Fitrah', amount: total });
          });
        };
        host.querySelector('#zc-fitrah-jiwa')?.addEventListener('input', recalc);
        recalc();
      }
    }

    renderCalcForm();

    container.querySelectorAll('[data-calc-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.calcMode = btn.dataset.calcTab;
        renderPortal(container, tenant, d, rerender);
      });
    });

    const doSearch = () => {
      uiState.npwzQuery = container.querySelector('#zis-portal-npwz')?.value || '';
      renderPortal(container, tenant, d, rerender);
    };
    container.querySelector('#zis-portal-search-btn')?.addEventListener('click', doSearch);
    container.querySelector('#zis-portal-npwz')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doSearch();
    });
    container.querySelectorAll('[data-portal-bsz]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = d.ziswaf_collections.find((x) => x.id === b.dataset.portalBsz);
        if (item) openBSZReceipt(tenant, item);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  function openQuickPortalQris(tenant, d, rerender, preset) {
    openQrisPay({
      tenant,
      amount: preset.amount,
      title: `${preset.sub_type} (${preset.fund_pool})`,
      subtitle: `${tenant.name} — 0% Potongan`,
      onConfirm: () => {
        const cfg = d.ziswaf_config || {};
        const amilPct = preset.fund_pool === 'Dana Zakat' ? Number(cfg.amil_pct_zakat || 12.5) : preset.fund_pool === 'Dana Infaq/Sedekah' ? Number(cfg.amil_pct_infaq || 20) : 0;
        const amilShare = Math.round((preset.amount * amilPct) / 100);
        const bszNo = 'BSZ-' + new Date().getFullYear() + '-' + String(d.ziswaf_collections.length + 1).padStart(4, '0');
        const rec = {
          id: 'col-' + Date.now(),
          bsz_no: bszNo,
          trans_date: Utils.todayISO(),
          muzakki_id: '',
          muzakki_name: 'Muzakki Portal QRIS',
          muzakki_npwz: '',
          phone_wa: '',
          fund_pool: preset.fund_pool,
          sub_type: preset.sub_type,
          amount: preset.amount,
          amil_share: amilShare,
          net_fund: preset.amount - amilShare,
          method: 'QRIS Dinamis 0%',
          program_note: 'Via Kalkulator Zakat Portal Publik',
          collector: 'Sistem Portal QRIS',
        };
        d.ziswaf_collections.push(rec);
        saveData(tenant.id, d);
        appendCashflow(tenant.id, {
          id: 'cf-zis-' + Date.now(),
          date: rec.trans_date,
          type: 'in',
          category: rec.fund_pool,
          amount: rec.amount,
          description: `${rec.sub_type} — ${rec.muzakki_name} (${bszNo})`,
          ref: bszNo,
        });
        UI.toast(`Pembayaran ${bszNo} tercatat & BSZ siap dicetak.`, 'success');
        rerender();
        openBSZReceipt(tenant, rec);
      },
    });
  }

  // ==========================================================================
  // 8. PENGATURAN LEMBAGA ZISWAF & PARAMETER SYARIAH (NISAB & HAK AMIL)
  // ==========================================================================
  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.ziswaf_config;
    container.innerHTML = `
      <div class="space-y-6">
        <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h2 class="font-display font-bold text-base text-slate-900">Profil Lembaga ZISWAF, Parameter Nisab &amp; Hak Amil PSAK 109</h2>
          <p class="text-xs text-slate-500 mt-0.5">Digunakan otomatis pada kop BSZ, BAST, Sertifikat Wakaf, Kalkulator Zakat, dan Laporan PSAK 109.</p>
          <form id="zis-config-form" class="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Jenis / Afiliasi Lembaga</label>
              <input name="institution_type" value="${Utils.escapeHtml(cfg.institution_type || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nomor SK BAZNAS / Kemenag / UPZIS</label>
              <input name="sk_number" value="${Utils.escapeHtml(cfg.sk_number || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nama Ketua Lembaga / Nazhir</label>
              <input name="chairman_name" value="${Utils.escapeHtml(cfg.chairman_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nama Bendahara / Kepala Keuangan</label>
              <input name="treasurer_name" value="${Utils.escapeHtml(cfg.treasurer_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Harga Emas Acuan Nisab (Rp / gram)</label>
              <input name="gold_price_gram" type="number" min="500000" value="${Number(cfg.gold_price_gram || 1450000)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nominal Zakat Fitrah / Jiwa (Rp)</label>
              <input name="fitrah_nominal" type="number" min="10000" value="${Number(cfg.fitrah_nominal || 45000)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Hak Amil Zakat (%) — Maks 12.5%</label>
              <input name="amil_pct_zakat" type="number" min="0" max="12.5" step="0.5" value="${Number(cfg.amil_pct_zakat ?? 12.5)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Hak Amil Infaq/Sedekah (%) — Maks 20%</label>
              <input name="amil_pct_infaq" type="number" min="0" max="20" step="0.5" value="${Number(cfg.amil_pct_infaq ?? 20)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm" />
            </div>
            <div class="sm:col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Doa &amp; Footer BSZ / Pesan WhatsApp</label>
              <input name="wa_footer" value="${Utils.escapeHtml(cfg.wa_footer || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="sm:col-span-2 flex justify-end">
              <button type="submit" class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">Simpan Pengaturan ZISWAF</button>
            </div>
          </form>
        </div>
        <div id="zis-shared-settings"></div>
      </div>
    `;

    container.querySelector('#zis-config-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      d.ziswaf_config = {
        ...d.ziswaf_config,
        institution_type: String(fd.get('institution_type') || '').trim(),
        sk_number: String(fd.get('sk_number') || '').trim(),
        chairman_name: String(fd.get('chairman_name') || '').trim(),
        treasurer_name: String(fd.get('treasurer_name') || '').trim(),
        gold_price_gram: Number(fd.get('gold_price_gram') || 1450000),
        fitrah_nominal: Number(fd.get('fitrah_nominal') || 45000),
        amil_pct_zakat: Math.min(12.5, Math.max(0, Number(fd.get('amil_pct_zakat') || 0))),
        amil_pct_infaq: Math.min(20, Math.max(0, Number(fd.get('amil_pct_infaq') || 0))),
        wa_footer: String(fd.get('wa_footer') || '').trim(),
      };
      saveData(tenant.id, d);
      UI.toast('Pengaturan Lembaga ZISWAF disimpan.', 'success');
      rerender();
    });

    const sharedHost = container.querySelector('#zis-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // MODALS (PENGHIMPUNAN BSZ, KOIN BOX, JEMPUT KOIN, MUZAKKI, MUSTAHIK, SALUR, WAKAF)
  // ==========================================================================
  function openAddCollectionModal(tenant, d, rerender, opts) {
    const o = opts || {};
    const cfg = d.ziswaf_config || {};
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Catat Penerimaan ZISWAF &amp; Terbitkan BSZ</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="zis-add-col-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Pilih Muzakki Terdaftar (Opsional)</label>
              <select id="zis-col-mzk-select" name="muzakki_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="">-- Input Manual / Hamba Allah --</option>
                ${d.ziswaf_muzakki.map((m) => `<option value="${Utils.escapeHtml(m.id)}">${Utils.escapeHtml(m.full_name)} (${Utils.escapeHtml(m.npwz)})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal Setor</label>
              <input name="trans_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nama Muzakki / Donatur</label>
              <input id="zis-col-mzk-name" name="muzakki_name" required placeholder="Contoh: H. Budi Santoso" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">No. WhatsApp (Kirim BSZ)</label>
              <input id="zis-col-mzk-wa" name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Pos Dana (PSAK 109)</label>
              <select id="zis-col-fund-pool" name="fund_pool" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${FUND_POOLS.map((p) => `<option value="${Utils.escapeHtml(p)}">${Utils.escapeHtml(p)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Jenis ZISWAF</label>
              <select id="zis-col-sub-type" name="sub_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${SUB_TYPES_BY_POOL['Dana Zakat'].map((s) => `<option value="${Utils.escapeHtml(s)}">${Utils.escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nominal (Rp)</label>
              <input name="amount" type="number" min="1000" required placeholder="500000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Metode Pembayaran</label>
              <select name="method" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="QRIS Dinamis 0%" ${o.defaultMethod === 'QRIS Dinamis 0%' ? 'selected' : ''}>QRIS Dinamis 0%</option>
                <option value="Transfer Bank Syariah">Transfer Bank Syariah</option>
                <option value="Tunai / Jemput Zakat">Tunai / Jemput Zakat</option>
              </select>
            </div>
          </div>
          <label class="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
            <input type="checkbox" name="apply_amil" checked class="rounded text-emerald-600" />
            <span>Otomatis pisahkan Hak Amil PSAK 109 (Zakat ${cfg.amil_pct_zakat}%, Infaq ${cfg.amil_pct_infaq}%, Wakaf 0%)</span>
          </label>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Keterangan / Program Terikat (Opsional)</label>
            <input name="program_note" placeholder="Contoh: Zakat profesi bulan ini / Infaq yatim" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-600 whitespace-nowrap">Batal</button>
            <button type="submit" class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap">${o.openQrisDirectly ? 'Tampilkan QRIS & Catat BSZ' : 'Simpan & Terbitkan BSZ'}</button>
          </div>
        </form>
      </div>
    `);

    const selMzk = document.getElementById('zis-col-mzk-select');
    const nameInp = document.getElementById('zis-col-mzk-name');
    const waInp = document.getElementById('zis-col-mzk-wa');
    selMzk?.addEventListener('change', () => {
      const m = d.ziswaf_muzakki.find((x) => x.id === selMzk.value);
      if (m) {
        nameInp.value = m.full_name;
        waInp.value = m.phone_wa || '';
      }
    });

    const poolSel = document.getElementById('zis-col-fund-pool');
    const subSel = document.getElementById('zis-col-sub-type');
    poolSel?.addEventListener('change', () => {
      const optsList = SUB_TYPES_BY_POOL[poolSel.value] || ['Lainnya'];
      subSel.innerHTML = optsList.map((s) => `<option value="${Utils.escapeHtml(s)}">${Utils.escapeHtml(s)}</option>`).join('');
    });

    document.getElementById('zis-add-col-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const amount = Number(fd.get('amount') || 0);
      const pool = String(fd.get('fund_pool') || 'Dana Zakat');
      const subType = String(fd.get('sub_type') || 'Zakat Maal / Tabungan');
      const method = String(fd.get('method') || 'QRIS Dinamis 0%');
      const mzkId = String(fd.get('muzakki_id') || '');
      const mzkObj = d.ziswaf_muzakki.find((x) => x.id === mzkId);
      const applyAmil = fd.get('apply_amil') === 'on';
      let amilPct = 0;
      if (applyAmil) {
        if (pool === 'Dana Zakat') amilPct = Number(cfg.amil_pct_zakat || 12.5);
        else if (pool === 'Dana Infaq/Sedekah') amilPct = Number(cfg.amil_pct_infaq || 20);
      }
      const amilShare = Math.round((amount * amilPct) / 100);
      const bszNo = 'BSZ-' + new Date().getFullYear() + '-' + String(d.ziswaf_collections.length + 1).padStart(4, '0');
      const rec = {
        id: 'col-' + Date.now(),
        bsz_no: bszNo,
        trans_date: String(fd.get('trans_date') || Utils.todayISO()),
        muzakki_id: mzkId,
        muzakki_name: String(fd.get('muzakki_name') || '').trim() || 'Hamba Allah',
        muzakki_npwz: mzkObj ? mzkObj.npwz : '',
        phone_wa: String(fd.get('phone_wa') || '').trim(),
        fund_pool: pool,
        sub_type: subType,
        amount,
        amil_share: amilShare,
        net_fund: amount - amilShare,
        method,
        program_note: String(fd.get('program_note') || '').trim(),
        collector: cfg.treasurer_name || 'Amil ZISWAF',
      };

      const commitRecord = () => {
        d.ziswaf_collections.push(rec);
        saveData(tenant.id, d);
        appendCashflow(tenant.id, {
          id: 'cf-zis-' + Date.now(),
          date: rec.trans_date,
          type: 'in',
          category: rec.fund_pool,
          amount: rec.amount,
          description: `${rec.sub_type} — ${rec.muzakki_name} (${bszNo})`,
          ref: bszNo,
        });
        UI.toast(`Penerimaan ${bszNo} tercatat ke Ledger PSAK 109 & Buku Kas.`, 'success');
        rerender();
        openBSZReceipt(tenant, rec);
      };

      UI.closeModal();
      if (o.openQrisDirectly || method === 'QRIS Dinamis 0%') {
        openQrisPay({
          tenant,
          amount,
          title: `${subType} (${bszNo})`,
          subtitle: `${rec.muzakki_name} • ${pool}`,
          onConfirm: commitRecord,
        });
      } else {
        commitRecord();
      }
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddKoinBoxModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Daftarkan Kotak Infaq / KOIN Baru</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="zis-add-box-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nama Pemegang Kotak / Rumah / Toko</label>
            <input name="holder_name" required placeholder="Contoh: Kel. Bapak H. Slamet" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Wilayah / Ranting / RT</label>
              <input name="region" required placeholder="Ranting 01 / RW 03" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nama Kolektor (UPZIS)</label>
              <input name="collector_name" required placeholder="Ust. Syahrul" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">No. WhatsApp Pemegang Kotak</label>
            <input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Kotak</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('zis-add-box-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const code = 'KOIN-' + String(d.ziswaf_koin_boxes.length + 1).padStart(4, '0');
      d.ziswaf_koin_boxes.push({
        id: 'box-' + Date.now(),
        box_code: code,
        holder_name: String(fd.get('holder_name') || '').trim(),
        phone_wa: String(fd.get('phone_wa') || '').trim(),
        region: String(fd.get('region') || '').trim(),
        collector_name: String(fd.get('collector_name') || '').trim(),
        status: 'Aktif',
        installed_date: Utils.todayISO(),
        total_collected: 0,
        last_pickup_date: '',
      });
      saveData(tenant.id, d);
      UI.closeModal();
      UI.toast(`Kotak Infaq ${code} berhasil didaftarkan.`, 'success');
      rerender();
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function openPickupKoinModal(tenant, d, rerender, selectedBox) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Setoran Jemput Kotak Infaq / KOIN</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="zis-pickup-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Pilih Kotak Infaq</label>
            <select name="box_id" required class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              ${d.ziswaf_koin_boxes.map((b) => `<option value="${Utils.escapeHtml(b.id)}" ${selectedBox && selectedBox.id === b.id ? 'selected' : ''}>${Utils.escapeHtml(b.box_code)} — ${Utils.escapeHtml(b.holder_name)} (${Utils.escapeHtml(b.region)})</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Periode Bulan</label>
              <input name="period_month" type="month" required value="${Utils.escapeHtml(uiState.koinMonth)}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nominal Hasil Hitung (Rp)</label>
              <input name="amount" type="number" min="1000" required placeholder="75000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Catatan Kolektor</label>
            <input name="notes" placeholder="Dihitung bersama pemilik kotak..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan ke Dana Infaq</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('zis-pickup-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const box = d.ziswaf_koin_boxes.find((b) => b.id === fd.get('box_id'));
      if (!box) return;
      const amount = Number(fd.get('amount') || 0);
      const period = String(fd.get('period_month') || Utils.monthISO());
      const today = Utils.todayISO();
      const rcpt = 'KNP-' + new Date().getFullYear() + '-' + String(d.ziswaf_koin_pickups.length + 1).padStart(4, '0');
      d.ziswaf_koin_pickups.push({
        id: 'knp-' + Date.now(),
        receipt_no: rcpt,
        box_id: box.id,
        box_code: box.box_code,
        holder_name: box.holder_name,
        region: box.region,
        collector_name: box.collector_name,
        pickup_date: today,
        period_month: period,
        amount,
        notes: String(fd.get('notes') || '').trim(),
      });
      box.total_collected = Number(box.total_collected || 0) + amount;
      box.last_pickup_date = today;

      // Otomatis masuk Ledger Dana Infaq/Sedekah PSAK 109 + BKU
      const amilPct = Number((d.ziswaf_config && d.ziswaf_config.amil_pct_infaq) || 20);
      const amilShare = Math.round((amount * amilPct) / 100);
      const bszNo = 'BSZ-' + new Date().getFullYear() + '-' + String(d.ziswaf_collections.length + 1).padStart(4, '0');
      d.ziswaf_collections.push({
        id: 'col-kn-' + Date.now(),
        bsz_no: bszNo,
        trans_date: today,
        muzakki_id: '',
        muzakki_name: `${box.holder_name} (${box.box_code})`,
        muzakki_npwz: '',
        phone_wa: box.phone_wa || '',
        fund_pool: 'Dana Infaq/Sedekah',
        sub_type: 'Setoran Kotak Infaq / KOIN',
        amount,
        amil_share: amilShare,
        net_fund: amount - amilShare,
        method: 'Tunai / Jemput Zakat',
        program_note: `Jemput Koin ${period} • ${box.region}`,
        collector: box.collector_name || 'Kolektor UPZIS',
      });
      saveData(tenant.id, d);
      appendCashflow(tenant.id, {
        id: 'cf-kn-' + Date.now(),
        date: today,
        type: 'in',
        category: 'Dana Infaq/Sedekah',
        amount,
        description: `Kotak Infaq ${box.box_code} (${box.holder_name}) periode ${period}`,
        ref: rcpt,
      });
      UI.closeModal();
      UI.toast(`Setoran Koin ${box.box_code} (${Utils.formatRp(amount)}) otomatis masuk Dana Infaq PSAK 109.`, 'success');
      rerender();
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddMuzakkiModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Daftarkan Muzakki Baru (Terbitkan NPWZ)</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="zis-add-mzk-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nama Lengkap / Instansi</label>
            <input name="full_name" required placeholder="Contoh: dr. H. Arif Rahman" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tipe Muzakki</label>
              <select name="muzakki_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="Perorangan">Perorangan</option>
                <option value="Instansi / Perusahaan">Instansi / Perusahaan</option>
                <option value="UPZ / Masjid / Ranting">UPZ / Masjid / Ranting</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">No. WhatsApp</label>
              <input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Alamat / Wilayah</label>
            <input name="region" placeholder="Kelurahan / Kecamatan" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan &amp; Terbitkan NPWZ</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('zis-add-mzk-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const npwz = 'NPWZ-' + new Date().getFullYear() + '-' + String(d.ziswaf_muzakki.length + 1).padStart(4, '0');
      d.ziswaf_muzakki.push({
        id: 'mzk-' + Date.now(),
        npwz,
        full_name: String(fd.get('full_name') || '').trim(),
        phone_wa: String(fd.get('phone_wa') || '').trim(),
        muzakki_type: String(fd.get('muzakki_type') || 'Perorangan'),
        region: String(fd.get('region') || '').trim(),
        join_date: Utils.todayISO(),
      });
      saveData(tenant.id, d);
      UI.closeModal();
      UI.toast(`Muzakki terdaftar dengan nomor ${npwz}.`, 'success');
      rerender();
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddMustahikModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Tambah Data Mustahik (8 Asnaf &amp; Survei)</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="zis-add-mst-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nama Lengkap Mustahik</label>
              <input name="full_name" required placeholder="Contoh: Ibu Siti Aminah" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Golongan 8 Asnaf</label>
              <select name="asnaf" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${ASNAF_LIST.map((a) => `<option value="${a}">${a}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">NIK / KTP (Opsional)</label>
              <input name="nik" placeholder="3275..." class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Wilayah / RT / RW</label>
              <input name="region" required placeholder="Desa / RW 04" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggungan</label>
              <input name="dependents" type="number" min="1" value="3" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Penghasilan/bln</label>
              <input name="monthly_income" type="number" min="0" value="800000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Status Survei</label>
              <select name="survey_status" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="Terverifikasi">Terverifikasi</option>
                <option value="Menunggu Survei">Menunggu Survei</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Catatan Hasil Survei Lapangan</label>
            <input name="survey_notes" placeholder="Kondisi rumah, kebutuhan mendesak, atau rencana modal usaha..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Mustahik</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('zis-add-mst-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const mstNo = 'MST-' + new Date().getFullYear() + '-' + String(d.ziswaf_mustahik.length + 1).padStart(3, '0');
      d.ziswaf_mustahik.push({
        id: 'mst-' + Date.now(),
        mustahik_no: mstNo,
        full_name: String(fd.get('full_name') || '').trim(),
        nik: String(fd.get('nik') || '').trim(),
        region: String(fd.get('region') || '').trim(),
        asnaf: String(fd.get('asnaf') || 'Fakir'),
        dependents: Number(fd.get('dependents') || 1),
        monthly_income: Number(fd.get('monthly_income') || 0),
        survey_status: String(fd.get('survey_status') || 'Terverifikasi'),
        survey_notes: String(fd.get('survey_notes') || '').trim(),
        created_at: Utils.todayISO(),
      });
      saveData(tenant.id, d);
      UI.closeModal();
      UI.toast(`Mustahik ${mstNo} ditambahkan.`, 'success');
      rerender();
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddDistributionModal(tenant, d, rerender, presetMustahik) {
    const rep = computePSAK109(d);
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Catat Penyaluran &amp; Terbitkan BAST A4</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="zis-add-dist-form" class="p-5 space-y-3 text-xs">
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2 text-[11px]">
            <div>Saldo Zakat: <strong class="font-mono text-emerald-700">${Utils.formatRp(rep.pools.zakat.balance)}</strong></div>
            <div>Saldo Infaq: <strong class="font-mono text-teal-700">${Utils.formatRp(rep.pools.infaq.balance)}</strong></div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Sumber Dana (PSAK 109)</label>
              <select name="fund_pool" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="Dana Zakat">Dana Zakat (Khusus 8 Asnaf)</option>
                <option value="Dana Infaq/Sedekah">Dana Infaq/Sedekah</option>
                <option value="Hasil Wakaf">Hasil Manfaat Wakaf</option>
                <option value="Dana Sosial/DSKL">Dana Sosial / DSKL</option>
                <option value="Dana Amil">Dana Amil (Operasional)</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal Penyaluran</label>
              <input name="dist_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Pilar Program</label>
              <select name="pillar" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${FIVE_PILLARS.map((p) => `<option value="${Utils.escapeHtml(p)}">${Utils.escapeHtml(p)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Sifat Penyaluran</label>
              <select name="dist_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="Konsumtif">Konsumtif (Santunan / Sembako / Beasiswa)</option>
                <option value="Produktif / Modal Usaha">Produktif / Pendayagunaan UMKM</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nama Program Penyaluran</label>
            <input name="program_name" required placeholder="Contoh: Beasiswa Yatim Dhuafa / Modal Gerobak UMKM" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nama Penerima / Mustahik</label>
              <input name="recipient_name" required value="${Utils.escapeHtml(presetMustahik ? presetMustahik.full_name : '')}" placeholder="Nama mustahik / kelompok" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Kategori Asnaf</label>
              <select name="asnaf" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${ASNAF_LIST.map((a) => `<option value="${a}" ${presetMustahik && presetMustahik.asnaf === a ? 'selected' : ''}>${a}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nominal Disalurkan (Rp)</label>
              <input name="amount" type="number" min="1000" required placeholder="1500000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Jumlah Penerima (Jiwa)</label>
              <input name="beneficiaries_count" type="number" min="1" value="${presetMustahik ? Number(presetMustahik.dependents || 1) : 1}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Catatan / Keterangan</label>
            <input name="notes" placeholder="Serah terima langsung oleh relawan UPZIS..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan &amp; Cetak BAST</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('zis-add-dist-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const amount = Number(fd.get('amount') || 0);
      const pool = String(fd.get('fund_pool') || 'Dana Zakat');
      const bastNo = 'BAST-' + new Date().getFullYear() + '-' + String(d.ziswaf_distributions.length + 1).padStart(3, '0');
      const rec = {
        id: 'dst-' + Date.now(),
        bast_no: bastNo,
        dist_date: String(fd.get('dist_date') || Utils.todayISO()),
        fund_pool: pool,
        pillar: String(fd.get('pillar') || 'Kemanusiaan & Bencana'),
        dist_type: String(fd.get('dist_type') || 'Konsumtif'),
        asnaf: String(fd.get('asnaf') || 'Fakir'),
        mustahik_id: presetMustahik ? presetMustahik.id : '',
        recipient_name: String(fd.get('recipient_name') || '').trim(),
        beneficiaries_count: Number(fd.get('beneficiaries_count') || 1),
        amount,
        program_name: String(fd.get('program_name') || '').trim(),
        officer_name: (d.ziswaf_config && d.ziswaf_config.chairman_name) || 'Amil Penyalur',
        notes: String(fd.get('notes') || '').trim(),
      };
      d.ziswaf_distributions.push(rec);
      saveData(tenant.id, d);
      appendCashflow(tenant.id, {
        id: 'cf-dst-' + Date.now(),
        date: rec.dist_date,
        type: 'out',
        category: `Penyaluran ${rec.fund_pool}`,
        amount: rec.amount,
        description: `${rec.program_name} — ${rec.recipient_name} (Asnaf ${rec.asnaf})`,
        ref: bastNo,
      });
      UI.closeModal();
      UI.toast(`Penyaluran ${bastNo} tercatat ke PSAK 109 & Buku Kas.`, 'success');
      rerender();
      openBASTDocumentA4(tenant, rec);
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddWakafModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Catat Ikrar Wakaf &amp; Terbitkan Sertifikat A4</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="zis-add-wakaf-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nama Wakif (Pemberi Wakaf)</label>
              <input name="wakif_name" required placeholder="Contoh: H. Abdullah & Keluarga" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">No. WhatsApp Wakif</label>
              <input name="wakif_phone" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Jenis Wakaf</label>
              <select name="wakaf_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${WAKAF_TYPES.map((w) => `<option value="${Utils.escapeHtml(w)}">${Utils.escapeHtml(w)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal Ikrar</label>
              <input name="wakaf_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Objek / Deskripsi Aset Wakaf</label>
            <input name="asset_desc" required placeholder="Contoh: Wakaf Sumur Bor Pesantren / Kios Produktif 24m²" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nilai Pokok Wakaf (Rp)</label>
              <input name="nominal_value" type="number" min="10000" required placeholder="25000000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Hasil Manfaat/Thn (Opsional)</label>
              <input name="annual_yield" type="number" min="0" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Peruntukan (Mauquf 'Alaih)</label>
            <input name="mauquf_alaih" required placeholder="Contoh: Beasiswa santri tahfidz & operasional masjid" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan &amp; Cetak Sertifikat</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('zis-add-wakaf-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const certNo = 'WKF-' + new Date().getFullYear() + '-' + String(d.ziswaf_wakaf.length + 1).padStart(3, '0');
      const rec = {
        id: 'wkf-' + Date.now(),
        cert_no: certNo,
        wakaf_date: String(fd.get('wakaf_date') || Utils.todayISO()),
        wakif_name: String(fd.get('wakif_name') || '').trim(),
        wakif_phone: String(fd.get('wakif_phone') || '').trim(),
        wakaf_type: String(fd.get('wakaf_type') || 'Wakaf Uang'),
        nazhir_name: tenant.name || 'Nazhir LAZ',
        asset_desc: String(fd.get('asset_desc') || '').trim(),
        nominal_value: Number(fd.get('nominal_value') || 0),
        annual_yield: Number(fd.get('annual_yield') || 0),
        mauquf_alaih: String(fd.get('mauquf_alaih') || '').trim(),
        status: 'Aktif Produktif',
      };
      d.ziswaf_wakaf.push(rec);
      saveData(tenant.id, d);
      UI.closeModal();
      UI.toast(`Ikrar Wakaf ${certNo} tercatat.`, 'success');
      rerender();
      openWakafCertificateA4(tenant, rec);
    });
    if (global.refreshIcons) global.refreshIcons();
  }

  global.AppZiswaf = {
    getNavItems,
    render,
  };
})(window);
