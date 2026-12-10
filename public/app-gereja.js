/**
 * ============================================================================
 * mdigi Manajemen Gereja & Jemaat / ChMS (Modul Vertikal #28)
 * Database Jemaat & Keluarga (KK), Status Baptis/Sidi/Ulang Tahun,
 * Jadwal Ibadah & Roster Pelayan (Pengkhotbah, WL, Musik, Usher, Multimedia),
 * Absensi Ibadah & Sekolah Minggu, Persembahan/Perpuluhan/Diakonia QRIS 0%,
 * Warta Jemaat Digital, Pokok Doa & Layanan Pastoral, Cetak Surat A4 & Portal Jemaat
 * ============================================================================
 */
(function (global) {
  'use strict';

  const Utils = {
    escapeHtml: (s) => (typeof global.escapeHtml === 'function' ? global.escapeHtml(s) : String(s == null ? '' : s)),
    formatRp: (n) => (typeof global.formatRp === 'function' ? global.formatRp(n) : 'Rp ' + Number(n || 0).toLocaleString('id-ID')),
    formatDate: (d) => (typeof global.formatDateID === 'function' ? global.formatDateID(d) : String(d || '-')),
    todayISO: () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10)),
    openWhatsApp: (phone, message, recipientName) => {
      if (global.UI && typeof global.UI.openWaModal === 'function') {
        global.UI.openWaModal({
          phone: phone || '',
          recipientName: recipientName || 'Jemaat',
          title: 'Kirim Pesan WhatsApp',
          message: message || '',
        });
      }
    },
  };

  const SECTORS = ['Wilayah 1 - Utara', 'Wilayah 2 - Selatan', 'Wilayah 3 - Timur', 'Komsel Anugerah', 'Pemuda & Remaja', 'Sekolah Minggu'];
  const MINISTRY_ROLES = ['Jemaat', 'Majelis / Penatua', 'Pemusik', 'WL / Singer', 'Multimedia / Sound', 'Usher / Penyambut', 'Guru Sekolah Minggu', 'Tim Diakonia'];
  const OFFERING_CATEGORIES = ['Persembahan Ibadah Raya', 'Perpuluhan', 'Dana Pembangunan', 'Diakonia & Misi', 'Persembahan Syukur', 'Sekolah Minggu'];
  const PASTORAL_TYPES = ['Pokok Doa', 'Kunjungan Sakit / Duka', 'Daftar Baptis / Sidi', 'Konseling & Pemberkatan Nikah', 'Surat Keterangan Jemaat'];
  const BULLETIN_CATEGORIES = ['Warta Mingguan', 'Renungan Harian', 'Agenda Khusus', 'Transparansi Kas'];

  const uiState = {
    memberSearch: '',
    memberSector: 'Semua',
    serviceFilter: 'Semua',
    offeringFilter: 'Semua',
    pastoralFilter: 'Semua',
    bulletinFilter: 'Semua',
  };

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
        description: entry.description || entry.note || entry.desc || '-',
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
    if (!d.gereja_config) {
      d.gereja_config = {
        denomination: 'Gereja Kristen Umum (Protestan / Katolik / Pantekosta)',
        pastor_name: 'Pdt. Daniel Pratama, M.Th.',
        church_motto: 'Bertumbuh dalam Iman, Melayani dengan Kasih',
        sunday_schedule: 'Ibadah Raya I: 07.30 WIB • Ibadah Raya II: 10.00 WIB • Sekolah Minggu: 10.00 WIB',
        wa_footer: 'Tuhan Yesus memberkati — Sekretariat ' + (tenant.name || 'Gereja'),
      };
    }
    if (!Array.isArray(d.gereja_members)) d.gereja_members = [];
    if (!Array.isArray(d.gereja_services)) d.gereja_services = [];
    if (!Array.isArray(d.gereja_offerings)) d.gereja_offerings = [];
    if (!Array.isArray(d.gereja_bulletins)) d.gereja_bulletins = [];
    if (!Array.isArray(d.gereja_pastoral)) d.gereja_pastoral = [];
    return d;
  }

  function isBirthdayThisMonth(birthDateStr) {
    if (!birthDateStr || birthDateStr.length < 10) return false;
    const nowMonth = new Date().getMonth() + 1;
    const bMonth = Number(String(birthDateStr).slice(5, 7));
    return bMonth === nowMonth;
  }

  function formatBirthDayMonth(birthDateStr) {
    if (!birthDateStr || birthDateStr.length < 10) return '-';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const m = Number(birthDateStr.slice(5, 7)) - 1;
    const day = Number(birthDateStr.slice(8, 10));
    return `${day} ${months[m] || ''}`;
  }

  function openQrisPay(opts) {
    const o = opts || {};
    const tenant = o.tenant || {};
    const amount = Number(o.amount || 0);
    if (global.UI && typeof global.UI.openQrisModal === 'function') {
      global.UI.openQrisModal({
        tenant,
        merchantName: tenant.name || 'Gereja',
        staticQris: (tenant.settings && tenant.settings.qris_static) || '',
        amount,
        title: o.title || 'Persembahan & Perpuluhan QRIS 0%',
        subtitle: o.subtitle || tenant.name,
        waPhone: getAdminWa(tenant),
        waName: tenant.name || 'Bendahara Gereja',
        onConfirmPaid: o.onConfirm,
      });
      return;
    }
    if (typeof o.onConfirm === 'function') o.onConfirm();
  }

  function openOfferingReceipt(opts) {
    const o = opts || {};
    const tenant = o.tenant || {};
    const cfg = (tenant.data && tenant.data.gereja_config) || {};
    const addr = (tenant.settings && tenant.settings.address) || tenant.address || '';
    const refNo = o.refNo || '-';
    const donorName = o.donorName || 'Hamba Tuhan (NN)';
    const category = o.category || 'Persembahan';
    const amount = Number(o.amount || 0);
    const method = o.method || 'QRIS Dinamis 0%';
    const notes = o.notes || '';
    const dateStr = Utils.formatDate(o.date || Utils.todayISO());
    const footerNote = cfg.wa_footer || 'Terima kasih atas persembahan kasih Anda. Tuhan Yesus memberkati.';

    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'Gereja')}</div>
          ${cfg.denomination ? `<div style="font-size:9px;color:#047857;">${Utils.escapeHtml(cfg.denomination)}</div>` : ''}
          ${addr ? `<div style="font-size:10px;color:#475569;">${Utils.escapeHtml(addr)}</div>` : ''}
        </div>
        <div style="margin-bottom:6px;">
          <div><strong>TANDA TERIMA PERSEMBAHAN</strong></div>
          <div>No: ${Utils.escapeHtml(refNo)}</div>
          <div>Tgl: ${dateStr}</div>
          <div>Dari: ${Utils.escapeHtml(donorName)}</div>
          <div>Metode: ${Utils.escapeHtml(method)}</div>
        </div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          <div style="display:flex;justify-content:space-between;gap:8px;">
            <span>${Utils.escapeHtml(category)}</span>
            <span style="font-weight:700;white-space:nowrap;">${Utils.formatRp(amount)}</span>
          </div>
          ${notes ? `<div style="font-size:10px;color:#475569;margin-top:3px;">Ket: ${Utils.escapeHtml(notes)}</div>` : ''}
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;margin-bottom:8px;">
          <span>TOTAL</span>
          <span>${Utils.formatRp(amount)}</span>
        </div>
        <div style="text-align:center;font-size:10px;color:#475569;border-top:1px dashed #94a3b8;padding-top:6px;">
          ${Utils.escapeHtml(footerNote)}
        </div>
      </div>`;

    const htmlA5 = `
      <div style="font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #059669;padding-bottom:10px;margin-bottom:14px;">
          <div>
            <div style="font-size:17px;font-weight:800;">${Utils.escapeHtml(tenant.name || 'Gereja')}</div>
            <div style="font-size:11px;color:#047857;font-weight:600;">${Utils.escapeHtml(cfg.denomination || '')}</div>
            ${addr ? `<div style="font-size:11px;color:#475569;">${Utils.escapeHtml(addr)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:14px;font-weight:800;color:#047857;">TANDA TERIMA PERSEMBAHAN</div>
            <div style="font-family:monospace;font-size:11px;color:#475569;">No: ${Utils.escapeHtml(refNo)}</div>
            <div style="font-size:11px;color:#475569;">Tanggal: ${dateStr}</div>
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px;">
          <tr><td style="padding:5px 0;width:150px;color:#64748b;">Telah diterima dari</td><td style="padding:5px 0;font-weight:700;">: ${Utils.escapeHtml(donorName)}</td></tr>
          <tr><td style="padding:5px 0;color:#64748b;">Pos / Kategori</td><td style="padding:5px 0;font-weight:700;">: ${Utils.escapeHtml(category)}</td></tr>
          <tr><td style="padding:5px 0;color:#64748b;">Metode Pembayaran</td><td style="padding:5px 0;">: ${Utils.escapeHtml(method)}</td></tr>
          ${notes ? `<tr><td style="padding:5px 0;color:#64748b;">Keterangan</td><td style="padding:5px 0;">: ${Utils.escapeHtml(notes)}</td></tr>` : ''}
        </table>
        <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
          <span style="font-weight:700;color:#065f46;">JUMLAH PERSEMBAHAN</span>
          <span style="font-family:monospace;font-size:20px;font-weight:800;color:#047857;">${Utils.formatRp(amount)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:24px;font-size:11px;color:#475569;">
          <div style="max-width:60%;">${Utils.escapeHtml(footerNote)}</div>
          <div style="text-align:center;">
            <div>Bendahara Majelis Gereja</div>
            <div style="height:36px;"></div>
            <div style="border-top:1px solid #94a3b8;padding-top:4px;font-weight:700;color:#0f172a;">${Utils.escapeHtml(cfg.pastor_name || 'Majelis Gereja')}</div>
          </div>
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Tanda Terima ${refNo}`,
        paper: 'A5',
        html58,
        htmlA5,
        tenant,
        waPhone: o.waPhone || getAdminWa(tenant),
        waName: donorName,
        waSummary: `Shalom ${donorName}, terima kasih atas *${category}* sebesar *${Utils.formatRp(amount)}* (No: ${refNo}) di ${tenant.name}. ${footerNote}`,
      });
    } else if (global.UI && typeof global.UI.openModal === 'function') {
      global.UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
          <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-sm text-slate-900">Tanda Terima ${Utils.escapeHtml(refNo)}</h3>
            <div class="flex items-center gap-2">
              <button type="button" onclick="window.print()" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">Cetak</button>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
          </div>
          <div class="p-5">${htmlA5}</div>
        </div>`);
      if (global.refreshIcons) global.refreshIcons();
    }
  }

  function openChurchLetterA4(tenant, member, letterType) {
    const cfg = (tenant.data && tenant.data.gereja_config) || {};
    const addr = (tenant.settings && tenant.settings.address) || tenant.address || '';
    const adminWa = getAdminWa(tenant);
    const refNo = `SRT-GRJ/${new Date().getFullYear()}/${String(Math.floor(100 + Math.random() * 899))}`;
    const docTitle = letterType || 'SURAT KETERANGAN KEANGGOTAAN JEMAAT';
    const htmlA4 = `
      <div style="font-family:Georgia,serif;color:#0f172a;line-height:1.65;padding:12px 18px;">
        <div style="text-align:center;border-bottom:3px double #0f172a;padding-bottom:12px;margin-bottom:20px;">
          <div style="font-size:19px;font-weight:800;letter-spacing:0.5px;">${Utils.escapeHtml(tenant.name || 'GEREJA')}</div>
          <div style="font-size:12px;color:#047857;font-weight:700;">${Utils.escapeHtml(cfg.denomination || '')}</div>
          <div style="font-size:11px;color:#475569;">${Utils.escapeHtml(addr)} ${adminWa ? '• WA Sekretariat: ' + Utils.escapeHtml(adminWa) : ''}</div>
        </div>
        <div style="text-align:center;margin-bottom:22px;">
          <div style="font-size:15px;font-weight:800;text-decoration:underline;letter-spacing:0.5px;">${Utils.escapeHtml(docTitle)}</div>
          <div style="font-size:12px;color:#475569;font-family:monospace;margin-top:4px;">Nomor: ${refNo}</div>
        </div>
        <p style="font-size:13px;margin-bottom:14px;">Majelis dan Gembala Sidang <strong>${Utils.escapeHtml(tenant.name)}</strong> dengan ini menerangkan bahwa:</p>
        <table style="width:100%;font-size:13px;margin-bottom:16px;border-collapse:collapse;">
          <tr><td style="padding:4px 0;width:180px;">Nama Lengkap</td><td style="padding:4px 0;font-weight:700;">: ${Utils.escapeHtml(member.full_name)}</td></tr>
          <tr><td style="padding:4px 0;">Nomor Induk Jemaat</td><td style="padding:4px 0;font-family:monospace;">: ${Utils.escapeHtml(member.member_no)} (${Utils.escapeHtml(member.family_code || '-')})</td></tr>
          <tr><td style="padding:4px 0;">Tanggal Lahir</td><td style="padding:4px 0;">: ${Utils.formatDate(member.birth_date)}</td></tr>
          <tr><td style="padding:4px 0;">Wilayah / Komsel</td><td style="padding:4px 0;">: ${Utils.escapeHtml(member.sector || '-')}</td></tr>
          <tr><td style="padding:4px 0;">Status Baptis / Sidi</td><td style="padding:4px 0;">: ${Utils.escapeHtml(member.status_baptis || '-')} / ${Utils.escapeHtml(member.status_sidi || '-')}</td></tr>
          <tr><td style="padding:4px 0;">Alamat</td><td style="padding:4px 0;">: ${Utils.escapeHtml(member.address || '-')}</td></tr>
        </table>
        <p style="font-size:13px;margin-bottom:14px;">Adalah benar anggota jemaat yang terdaftar aktif dan berkelakuan baik di lingkungan <strong>${Utils.escapeHtml(tenant.name)}</strong>. Surat keterangan ini diterbitkan untuk dipergunakan sebagaimana mestinya dalam pelayanan gerejawi maupun administrasi sipil.</p>
        <p style="font-size:13px;margin-bottom:28px;">Kiranya kasih karunia dan damai sejahtera dari Tuhan Yesus Kristus senantiasa menyertai kita sekalian.</p>
        <div style="display:flex;justify-content:flex-end;">
          <div style="text-align:center;min-width:220px;font-size:13px;">
            <div>Dikeluarkan tanggal ${Utils.formatDate(Utils.todayISO())}</div>
            <div style="font-weight:700;margin-top:2px;">Gembala Sidang / Ketua Majelis</div>
            <div style="height:56px;"></div>
            <div style="font-weight:700;text-decoration:underline;">${Utils.escapeHtml(cfg.pastor_name || 'Pdt. Gembala Sidang')}</div>
          </div>
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `${docTitle} — ${member.full_name}`,
        paper: 'A4',
        htmlA4,
        tenant,
        waPhone: member.phone_wa || adminWa,
        waName: member.full_name,
        waSummary: `Shalom ${member.full_name}, Surat Keterangan Jemaat (${refNo}) dari ${tenant.name} sudah siap diambil atau dicetak.`,
      });
    } else if (global.UI && typeof global.UI.openModal === 'function') {
      global.UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
          <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-sm text-slate-900">Preview Surat Gereja A4</h3>
            <div class="flex items-center gap-2">
              <button type="button" onclick="window.print()" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">Cetak A4 / PDF</button>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
          </div>
          <div class="p-6 max-h-[75vh] overflow-y-auto">${htmlA4}</div>
        </div>`);
      if (global.refreshIcons) global.refreshIcons();
    }
  }

  function openRosterPrintA4(tenant, service) {
    const cfg = (tenant.data && tenant.data.gereja_config) || {};
    const htmlA4 = `
      <div style="font-family:system-ui,sans-serif;color:#0f172a;padding:10px 14px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #059669;padding-bottom:10px;margin-bottom:16px;">
          <div>
            <div style="font-size:18px;font-weight:800;">${Utils.escapeHtml(tenant.name)}</div>
            <div style="font-size:12px;color:#047857;font-weight:600;">${Utils.escapeHtml(cfg.church_motto || '')}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:14px;font-weight:800;color:#047857;">JADWAL PELAYANAN IBADAH</div>
            <div style="font-family:monospace;font-size:11px;color:#475569;">${Utils.escapeHtml(service.service_code)} • ${Utils.formatDate(service.service_date)}</div>
          </div>
        </div>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 16px;margin-bottom:16px;">
          <div style="font-size:16px;font-weight:800;">${Utils.escapeHtml(service.title)}</div>
          <div style="font-size:12px;color:#475569;margin-top:3px;">${Utils.formatDate(service.service_date)} • Pukul ${Utils.escapeHtml(service.service_time)} • ${Utils.escapeHtml(service.location)}</div>
          <div style="font-size:13px;color:#047857;font-weight:700;margin-top:6px;">Tema: "${Utils.escapeHtml(service.theme || '-')}"</div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
          <thead>
            <tr style="background:#ecfdf5;text-align:left;">
              <th style="padding:8px 10px;border:1px solid #d1fae5;width:200px;">Bidang Pelayanan</th>
              <th style="padding:8px 10px;border:1px solid #d1fae5;">Petugas / Pelayan Bertugas</th>
            </tr>
          </thead>
          <tbody>
            <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:700;">Pengkhotbah / Pelayan Firman</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${Utils.escapeHtml(service.preacher || '-')}</td></tr>
            <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:700;">Liturgos / Worship Leader</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${Utils.escapeHtml(service.liturgist || '-')}</td></tr>
            <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:700;">Tim Musik &amp; Singer</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${Utils.escapeHtml(service.musicians || '-')}</td></tr>
            <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:700;">Usher, Kolektan &amp; Multimedia</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${Utils.escapeHtml(service.ushers || '-')}</td></tr>
          </tbody>
        </table>
        <div style="font-size:11px;color:#64748b;">Catatan: Seluruh pelayan dimohon hadir 30 menit sebelum ibadah dimulai untuk doa persiapan bersama.</div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Roster Pelayanan ${service.title}`,
        paper: 'A4',
        htmlA4,
        tenant,
        waPhone: getAdminWa(tenant),
        waName: 'Tim Pelayan ' + tenant.name,
        waSummary: `Shalom Tim Pelayan ${tenant.name}, berikut Roster Pelayanan ${service.title} (${Utils.formatDate(service.service_date)} • ${service.service_time}):\n• Pengkhotbah: ${service.preacher || '-'}\n• WL/Liturgos: ${service.liturgist || '-'}\n• Musik & Singer: ${service.musicians || '-'}\n• Usher & Multimedia: ${service.ushers || '-'}`,
      });
    } else if (global.UI && typeof global.UI.openModal === 'function') {
      global.UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
          <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-sm text-slate-900">Jadwal Pelayan A4</h3>
            <div class="flex items-center gap-2">
              <button type="button" onclick="window.print()" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">Cetak A4</button>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
          </div>
          <div class="p-6 max-h-[75vh] overflow-y-auto">${htmlA4}</div>
        </div>`);
      if (global.refreshIcons) global.refreshIcons();
    }
  }

  function getNavItems(role) {
    if (role === 'jemaat') {
      return [{ id: 'portal', label: 'Portal Jemaat', icon: 'church' }];
    }
    if (role === 'pelayan') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
        { id: 'jemaat', label: 'Data Jemaat & KK', icon: 'users' },
        { id: 'ibadah', label: 'Ibadah & Pelayan', icon: 'calendar-clock' },
        { id: 'warta', label: 'Warta & Renungan', icon: 'newspaper' },
        { id: 'pastoral', label: 'Doa & Pastoral', icon: 'heart-handshake' },
        { id: 'portal', label: 'Portal Jemaat', icon: 'globe' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
      { id: 'jemaat', label: 'Data Jemaat & KK', icon: 'users' },
      { id: 'ibadah', label: 'Ibadah & Pelayan', icon: 'calendar-clock' },
      { id: 'persembahan', label: 'Persembahan & Kas', icon: 'hand-coins' },
      { id: 'warta', label: 'Warta & Renungan', icon: 'newspaper' },
      { id: 'pastoral', label: 'Doa & Pastoral', icon: 'heart-handshake' },
      { id: 'portal', label: 'Portal Jemaat', icon: 'globe' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'majelis';
    const rerender =
      typeof opts.onMutate === 'function'
        ? opts.onMutate
        : typeof opts.onRefresh === 'function'
        ? opts.onRefresh
        : typeof opts.rerender === 'function'
        ? opts.rerender
        : () => {};
    let activeTab = opts.activeTab || (role === 'jemaat' ? 'portal' : 'dashboard');
    if (role === 'jemaat') activeTab = 'portal';

    const d = ensureData(tenant);

    if (activeTab === 'aruskas') {
      UI.renderCashflowView(container, tenant, { readOnly: role === 'pelayan', onMutate: rerender });
      return;
    }
    if (activeTab === 'pengaturan') {
      renderPengaturan(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'jemaat') {
      renderJemaat(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'ibadah') {
      renderIbadah(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'persembahan') {
      renderPersembahan(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'warta') {
      renderWarta(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'pastoral') {
      renderPastoral(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'portal') {
      renderPortal(container, tenant, d, rerender);
      return;
    }
    renderDashboard(container, tenant, d, rerender);
  }

  // ==========================================================================
  // 1. DASHBOARD GEREJA & JEMAAT
  // ==========================================================================
  function renderDashboard(container, tenant, d, rerender) {
    const cfg = d.gereja_config;
    const activeMembers = d.gereja_members.filter((m) => m.status === 'Aktif');
    const uniqueFamilies = new Set(activeMembers.map((m) => m.family_code).filter(Boolean)).size;
    const totalOfferings = d.gereja_offerings.reduce((s, o) => s + Number(o.amount || 0), 0);
    const pendingPastoral = d.gereja_pastoral.filter((p) => p.status !== 'Selesai');
    const birthdays = activeMembers.filter((m) => isBirthdayThisMonth(m.birth_date));
    const upcomingServices = [...d.gereja_services]
      .filter((s) => s.status !== 'Selesai')
      .sort((a, b) => String(a.service_date).localeCompare(String(b.service_date)));

    const offeringByCat = OFFERING_CATEGORIES.map((cat) => {
      const sum = d.gereja_offerings
        .filter((o) => o.category === cat)
        .reduce((s, o) => s + Number(o.amount || 0), 0);
      return { cat, sum };
    }).filter((x) => x.sum > 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Dashboard Pelayanan Gereja</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(cfg.denomination || tenant.name)} • ${Utils.escapeHtml(cfg.pastor_name || '')}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="dash-btn-offering" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
              <i data-lucide="hand-coins" class="w-4 h-4"></i> Catat Persembahan
            </button>
            <button type="button" id="dash-btn-member" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">
              <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Jemaat
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Jemaat Aktif</div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-1">${activeMembers.length}</div>
            <div class="text-[11px] text-slate-500 mt-1">${uniqueFamilies} Kepala Keluarga (KK)</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Persembahan</div>
            <div class="font-mono text-xl sm:text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">${Utils.formatRp(totalOfferings)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${d.gereja_offerings.length} catatan kolekte &amp; perpuluhan</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Doa &amp; Pastoral</div>
            <div class="font-mono text-2xl font-extrabold text-amber-600 tabular-nums mt-1">${pendingPastoral.length}</div>
            <div class="text-[11px] text-slate-500 mt-1">Permohonan butuh tindak lanjut</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Ulang Tahun Bulan Ini</div>
            <div class="font-mono text-2xl font-extrabold text-indigo-600 tabular-nums mt-1">${birthdays.length}</div>
            <div class="text-[11px] text-slate-500 mt-1">Siap disapa &amp; didoakan via WA</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div class="lg:col-span-2 space-y-5">
            <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h2 class="font-display font-bold text-sm text-slate-900">Jadwal Ibadah &amp; Roster Pelayan Terdekat</h2>
                <span class="text-xs font-semibold text-emerald-700">${upcomingServices.length} Jadwal</span>
              </div>
              <div class="divide-y divide-slate-100">
                ${
                  upcomingServices.length === 0
                    ? '<div class="p-6 text-center text-xs text-slate-400">Belum ada jadwal ibadah mendatang.</div>'
                    : upcomingServices
                        .slice(0, 4)
                        .map(
                          (sv) => `
                          <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <div class="flex items-center gap-2 flex-wrap">
                                <span class="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">${Utils.escapeHtml(sv.service_code)}</span>
                                <span class="font-bold text-sm text-slate-900">${Utils.escapeHtml(sv.title)}</span>
                              </div>
                              <div class="text-xs text-slate-500 mt-1">${Utils.formatDate(sv.service_date)} • ${Utils.escapeHtml(sv.service_time)} • ${Utils.escapeHtml(sv.location)}</div>
                              <div class="text-xs text-slate-700 mt-1"><strong>Firman:</strong> ${Utils.escapeHtml(sv.preacher)} • <strong>WL/Liturgos:</strong> ${Utils.escapeHtml(sv.liturgist)}</div>
                              <div class="text-[11px] text-slate-500 mt-0.5">Tema: "${Utils.escapeHtml(sv.theme || '-')}"</div>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                              <button type="button" data-dash-wa-roster="${Utils.escapeHtml(sv.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold">WA Pelayan</button>
                              <button type="button" data-dash-print-roster="${Utils.escapeHtml(sv.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">Cetak A4</button>
                            </div>
                          </div>`
                        )
                        .join('')
                }
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
              <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Ringkasan Transparansi Pos Persembahan</h2>
              <div class="space-y-2.5">
                ${
                  offeringByCat.length === 0
                    ? '<div class="text-xs text-slate-400">Belum ada data persembahan.</div>'
                    : offeringByCat
                        .map((item) => {
                          const pct = totalOfferings > 0 ? Math.round((item.sum / totalOfferings) * 100) : 0;
                          return `
                            <div>
                              <div class="flex items-center justify-between text-xs mb-1">
                                <span class="font-semibold text-slate-700">${Utils.escapeHtml(item.cat)}</span>
                                <span class="font-mono font-bold text-slate-900 tabular-nums">${Utils.formatRp(item.sum)} <span class="text-slate-400 font-normal">(${pct}%)</span></span>
                              </div>
                              <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div class="h-full bg-emerald-500 rounded-full" style="width:${pct}%"></div>
                              </div>
                            </div>`;
                        })
                        .join('')
                }
              </div>
            </div>
          </div>

          <div class="space-y-5">
            <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-100">
                <h2 class="font-display font-bold text-sm text-slate-900">Ulang Tahun Jemaat Bulan Ini</h2>
              </div>
              <div class="divide-y divide-slate-100">
                ${
                  birthdays.length === 0
                    ? '<div class="p-5 text-center text-xs text-slate-400">Tidak ada jemaat berulang tahun bulan ini.</div>'
                    : birthdays
                        .map(
                          (m) => `
                          <div class="px-4 py-3 flex items-center justify-between gap-2">
                            <div class="min-w-0">
                              <div class="font-bold text-xs text-slate-900 truncate">${Utils.escapeHtml(m.full_name)}</div>
                              <div class="text-[11px] text-slate-500">${formatBirthDayMonth(m.birth_date)} • ${Utils.escapeHtml(m.sector || '-')}</div>
                            </div>
                            <button type="button" data-dash-bday-wa="${Utils.escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold shrink-0">Ucapan WA</button>
                          </div>`
                        )
                        .join('')
                }
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-100">
                <h2 class="font-display font-bold text-sm text-slate-900">Pokok Doa &amp; Pastoral Terbaru</h2>
              </div>
              <div class="divide-y divide-slate-100">
                ${
                  pendingPastoral.length === 0
                    ? '<div class="p-5 text-center text-xs text-slate-400">Semua permohonan pastoral sudah tertangani.</div>'
                    : pendingPastoral
                        .slice(0, 4)
                        .map(
                          (p) => `
                          <div class="px-4 py-3 text-xs">
                            <div class="flex items-center justify-between gap-2">
                              <span class="font-bold text-slate-900">${Utils.escapeHtml(p.requester_name)}</span>
                              <span class="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold">${Utils.escapeHtml(p.request_type)}</span>
                            </div>
                            <p class="text-slate-600 mt-1 line-clamp-2">${Utils.escapeHtml(p.details)}</p>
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

    const addOffBtn = container.querySelector('#dash-btn-offering');
    if (addOffBtn) addOffBtn.addEventListener('click', () => openAddOfferingModal(tenant, d, rerender));
    const addMemBtn = container.querySelector('#dash-btn-member');
    if (addMemBtn) addMemBtn.addEventListener('click', () => openAddMemberModal(tenant, d, rerender));

    container.querySelectorAll('[data-dash-wa-roster]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sv = d.gereja_services.find((x) => x.id === btn.dataset.dashWaRoster);
        if (!sv) return;
        const msg = `Shalom Tim Pelayan *${tenant.name}*, berikut pengingat jadwal pelayanan:\n\n*${sv.title}*\n• Tanggal: ${Utils.formatDate(sv.service_date)} (${sv.service_time})\n• Tempat: ${sv.location}\n• Tema: "${sv.theme}"\n• Pengkhotbah: ${sv.preacher}\n• WL / Liturgos: ${sv.liturgist}\n• Pemusik & Singer: ${sv.musicians}\n• Usher & Multimedia: ${sv.ushers}\n\nMohon hadir 30 menit sebelumnya untuk doa persiapan. Tuhan Yesus memberkati.`;
        Utils.openWhatsApp(getAdminWa(tenant), msg, 'Grup Pelayan Gereja');
      });
    });

    container.querySelectorAll('[data-dash-print-roster]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sv = d.gereja_services.find((x) => x.id === btn.dataset.dashPrintRoster);
        if (sv) openRosterPrintA4(tenant, sv);
      });
    });

    container.querySelectorAll('[data-dash-bday-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = d.gereja_members.find((x) => x.id === btn.dataset.dashBdayWa);
        if (!m) return;
        const msg = `Shalom Bapak/Ibu/Sdr. *${m.full_name}*, Majelis & segenap Jemaat *${tenant.name}* mengucapkan *Selamat Ulang Tahun*! Kiranya Tuhan Yesus senantiasa melimpahkan kesehatan, sukacita, panjang umur, dan berkat-Nya yang berlimpah bagi Anda dan keluarga. ${d.gereja_config.wa_footer || ''}`;
        Utils.openWhatsApp(m.phone_wa || '', msg, m.full_name);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 2. DATA JEMAAT & KELUARGA (KK)
  // ==========================================================================
  function renderJemaat(container, tenant, d, rerender) {
    const q = uiState.memberSearch.trim().toLowerCase();
    const filtered = d.gereja_members.filter((m) => {
      if (uiState.memberSector !== 'Semua' && m.sector !== uiState.memberSector) return false;
      if (!q) return true;
      return `${m.member_no} ${m.family_code} ${m.full_name} ${m.phone_wa} ${m.sector} ${m.ministry_role}`.toLowerCase().includes(q);
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Database Jemaat &amp; Keluarga (KK)</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Kelola keanggotaan, wilayah/komsel, status baptis/sidi, bidang pelayanan &amp; cetak surat gereja A4</p>
          </div>
          <button type="button" id="btn-add-member" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
            <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Jemaat Baru
          </button>
        </div>

        <div class="flex flex-col sm:flex-row gap-2.5">
          <input id="gereja-member-search" type="text" value="${Utils.escapeHtml(uiState.memberSearch)}" placeholder="Cari nama jemaat, No. Induk, Kode KK, atau No. WA..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-emerald-500" />
          <select id="gereja-sector-filter" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm">
            <option value="Semua">Semua Wilayah / Komsel</option>
            ${SECTORS.map((sec) => `<option value="${Utils.escapeHtml(sec)}" ${uiState.memberSector === sec ? 'selected' : ''}>${Utils.escapeHtml(sec)}</option>`).join('')}
          </select>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th class="px-4 py-3 font-bold">Jemaat &amp; KK</th>
                  <th class="px-4 py-3 font-bold">Wilayah / Komsel</th>
                  <th class="px-4 py-3 font-bold">Baptis &amp; Sidi</th>
                  <th class="px-4 py-3 font-bold">Pelayanan</th>
                  <th class="px-4 py-3 font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${
                  filtered.length === 0
                    ? '<tr><td colspan="5" class="px-4 py-8 text-center text-slate-400">Belum ada data jemaat yang sesuai filter.</td></tr>'
                    : filtered
                        .map(
                          (m) => `
                          <tr class="hover:bg-slate-50/70">
                            <td class="px-4 py-3">
                              <div class="font-bold text-slate-900">${Utils.escapeHtml(m.full_name)}</div>
                              <div class="text-[11px] text-slate-500 font-mono">${Utils.escapeHtml(m.member_no)} • ${Utils.escapeHtml(m.family_code || '-')} (${Utils.escapeHtml(m.family_role || 'Anggota')})</div>
                              <div class="text-[11px] text-slate-500">Lahir: ${formatBirthDayMonth(m.birth_date)} • WA: ${Utils.escapeHtml(m.phone_wa || '-')}</div>
                            </td>
                            <td class="px-4 py-3">
                              <div class="font-semibold text-slate-800">${Utils.escapeHtml(m.sector || '-')}</div>
                              <div class="text-[11px] text-slate-500 truncate max-w-[180px]">${Utils.escapeHtml(m.address || '-')}</div>
                            </td>
                            <td class="px-4 py-3">
                              <div class="text-slate-700">Baptis: <strong class="${m.status_baptis === 'Sudah Baptis' ? 'text-emerald-700' : 'text-amber-600'}">${Utils.escapeHtml(m.status_baptis)}</strong></div>
                              <div class="text-slate-700">Sidi: <strong class="${m.status_sidi === 'Sudah Sidi' ? 'text-emerald-700' : 'text-slate-600'}">${Utils.escapeHtml(m.status_sidi)}</strong></div>
                            </td>
                            <td class="px-4 py-3">
                              <span class="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">${Utils.escapeHtml(m.ministry_role || 'Jemaat')}</span>
                            </td>
                            <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
                              <button type="button" data-letter-member="${Utils.escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">Surat A4</button>
                              <button type="button" data-wa-member="${Utils.escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold">WA</button>
                            </td>
                          </tr>`
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-member');
    if (addBtn) addBtn.addEventListener('click', () => openAddMemberModal(tenant, d, rerender));

    const searchInp = container.querySelector('#gereja-member-search');
    if (searchInp) {
      searchInp.addEventListener('input', (e) => {
        uiState.memberSearch = e.target.value;
        renderJemaat(container, tenant, d, rerender);
      });
    }

    const secSel = container.querySelector('#gereja-sector-filter');
    if (secSel) {
      secSel.addEventListener('change', (e) => {
        uiState.memberSector = e.target.value;
        renderJemaat(container, tenant, d, rerender);
      });
    }

    container.querySelectorAll('[data-letter-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = d.gereja_members.find((x) => x.id === btn.dataset.letterMember);
        if (m) openChurchLetterA4(tenant, m, 'SURAT KETERANGAN KEANGGOTAAN JEMAAT');
      });
    });

    container.querySelectorAll('[data-wa-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = d.gereja_members.find((x) => x.id === btn.dataset.waMember);
        if (!m) return;
        const msg = `Shalom Bapak/Ibu/Sdr. *${m.full_name}*, kami dari Sekretariat *${tenant.name}* menyapa Anda dan keluarga. Kiranya selalu dalam lindungan dan berkat Tuhan Yesus Kristus.`;
        Utils.openWhatsApp(m.phone_wa || '', msg, m.full_name);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 3. JADWAL IBADAH, ROSTER PELAYAN & KEHADIRAN
  // ==========================================================================
  function renderIbadah(container, tenant, d, rerender) {
    const filtered = d.gereja_services.filter((s) => uiState.serviceFilter === 'Semua' || s.status === uiState.serviceFilter);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Jadwal Ibadah, Roster Pelayan &amp; Kehadiran</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Atur jadwal ibadah raya, sekolah minggu, pengkhotbah, pemusik, WL, usher &amp; catat kehadiran jemaat</p>
          </div>
          <button type="button" id="btn-add-service" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
            <i data-lucide="calendar-plus" class="w-4 h-4"></i> Buat Jadwal Ibadah
          </button>
        </div>

        <div class="flex items-center gap-2">
          ${['Semua', 'Terjadwal', 'Selesai']
            .map(
              (st) => `
              <button type="button" data-service-filter="${st}" class="px-3 py-1.5 rounded-lg text-xs font-bold ${
                uiState.serviceFilter === st ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }">${st}</button>`
            )
            .join('')}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${
            filtered.length === 0
              ? '<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Belum ada jadwal ibadah.</div>'
              : filtered
                  .map(
                    (sv) => `
                    <div class="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div class="flex items-start justify-between gap-2">
                          <div>
                            <span class="font-mono text-[11px] font-bold text-emerald-700">${Utils.escapeHtml(sv.service_code)}</span>
                            <h3 class="font-display font-bold text-base text-slate-900">${Utils.escapeHtml(sv.title)}</h3>
                            <div class="text-xs text-slate-500">${Utils.formatDate(sv.service_date)} • ${Utils.escapeHtml(sv.service_time)} • ${Utils.escapeHtml(sv.location)}</div>
                          </div>
                          <span class="px-2 py-0.5 rounded text-[11px] font-bold ${sv.status === 'Selesai' ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-700'}">${Utils.escapeHtml(sv.status)}</span>
                        </div>

                        <div class="mt-3 p-3 rounded-xl bg-slate-50 text-xs space-y-1">
                          <div><span class="text-slate-500">Tema &amp; Ayat:</span> <strong class="text-slate-900">${Utils.escapeHtml(sv.theme || '-')}</strong></div>
                          <div><span class="text-slate-500">Pengkhotbah:</span> <strong class="text-slate-800">${Utils.escapeHtml(sv.preacher || '-')}</strong></div>
                          <div><span class="text-slate-500">WL / Liturgos:</span> <span class="text-slate-700">${Utils.escapeHtml(sv.liturgist || '-')}</span></div>
                          <div><span class="text-slate-500">Musik &amp; Singer:</span> <span class="text-slate-700">${Utils.escapeHtml(sv.musicians || '-')}</span></div>
                          <div><span class="text-slate-500">Usher &amp; Multimedia:</span> <span class="text-slate-700">${Utils.escapeHtml(sv.ushers || '-')}</span></div>
                        </div>

                        <div class="mt-3 grid grid-cols-3 gap-2 text-center bg-emerald-50/60 border border-emerald-100 rounded-xl p-2 text-xs">
                          <div>
                            <div class="text-[10px] text-slate-500">Dewasa</div>
                            <div class="font-mono font-bold text-slate-900">${Number(sv.attendance_adult || 0)}</div>
                          </div>
                          <div>
                            <div class="text-[10px] text-slate-500">Anak/Pemuda</div>
                            <div class="font-mono font-bold text-slate-900">${Number(sv.attendance_youth || 0)}</div>
                          </div>
                          <div>
                            <div class="text-[10px] text-slate-500">Kolekte</div>
                            <div class="font-mono font-bold text-emerald-700">${Utils.formatRp(sv.offering_total || 0)}</div>
                          </div>
                        </div>
                      </div>

                      <div class="flex flex-wrap justify-end gap-1.5 pt-2 border-t border-slate-100">
                        <button type="button" data-att-service="${Utils.escapeHtml(sv.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Input Kehadiran</button>
                        <button type="button" data-wa-service="${Utils.escapeHtml(sv.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold">WA Roster</button>
                        <button type="button" data-print-service="${Utils.escapeHtml(sv.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">Cetak A4</button>
                      </div>
                    </div>`
                  )
                  .join('')
          }
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-service');
    if (addBtn) addBtn.addEventListener('click', () => openAddServiceModal(tenant, d, rerender));

    container.querySelectorAll('[data-service-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.serviceFilter = btn.dataset.serviceFilter;
        renderIbadah(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-att-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sv = d.gereja_services.find((x) => x.id === btn.dataset.attService);
        if (sv) openAttendanceModal(tenant, d, sv, rerender);
      });
    });

    container.querySelectorAll('[data-wa-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sv = d.gereja_services.find((x) => x.id === btn.dataset.waService);
        if (!sv) return;
        const msg = `Shalom Tim Pelayan *${tenant.name}*, berikut jadwal pelayanan *${sv.title}* (${Utils.formatDate(sv.service_date)} • ${sv.service_time}):\n• Pengkhotbah: ${sv.preacher}\n• WL/Liturgos: ${sv.liturgist}\n• Musik & Singer: ${sv.musicians}\n• Usher & Multimedia: ${sv.ushers}\n• Tema: "${sv.theme}"\nTerima kasih atas pelayanannya, Tuhan Yesus memberkati.`;
        Utils.openWhatsApp(getAdminWa(tenant), msg, 'Tim Pelayan');
      });
    });

    container.querySelectorAll('[data-print-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sv = d.gereja_services.find((x) => x.id === btn.dataset.printService);
        if (sv) openRosterPrintA4(tenant, sv);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 4. PERSEMBAHAN, PERPULUHAN & TRANSPARANSI KAS (QRIS 0%)
  // ==========================================================================
  function renderPersembahan(container, tenant, d, rerender) {
    const filtered = d.gereja_offerings.filter((o) => uiState.offeringFilter === 'Semua' || o.category === uiState.offeringFilter);
    const totalSum = filtered.reduce((s, o) => s + Number(o.amount || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Persembahan, Perpuluhan &amp; Kas Gereja</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Total tercatat (filter aktif): <strong class="font-mono text-emerald-700">${Utils.formatRp(totalSum)}</strong> — otomatis masuk Buku Kas Umum</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="btn-qris-offering" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">
              <i data-lucide="qr-code" class="w-4 h-4"></i> QRIS 0% Gereja
            </button>
            <button type="button" id="btn-add-offering" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
              <i data-lucide="plus" class="w-4 h-4"></i> Catat Persembahan
            </button>
          </div>
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
          ${['Semua', ...OFFERING_CATEGORIES]
            .map(
              (cat) => `
              <button type="button" data-off-filter="${Utils.escapeHtml(cat)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                uiState.offeringFilter === cat ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }">${Utils.escapeHtml(cat)}</button>`
            )
            .join('')}
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th class="px-4 py-3 font-bold">No. Bukti &amp; Tanggal</th>
                  <th class="px-4 py-3 font-bold">Pos Persembahan</th>
                  <th class="px-4 py-3 font-bold">Pemberi / Keterangan</th>
                  <th class="px-4 py-3 font-bold">Metode</th>
                  <th class="px-4 py-3 font-bold text-right">Nominal</th>
                  <th class="px-4 py-3 font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${
                  filtered.length === 0
                    ? '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">Belum ada catatan persembahan.</td></tr>'
                    : [...filtered]
                        .reverse()
                        .map(
                          (o) => `
                          <tr class="hover:bg-slate-50/70">
                            <td class="px-4 py-3">
                              <div class="font-mono font-bold text-slate-900">${Utils.escapeHtml(o.receipt_no)}</div>
                              <div class="text-[11px] text-slate-500">${Utils.formatDate(o.offering_date)}</div>
                            </td>
                            <td class="px-4 py-3 font-semibold text-emerald-700">${Utils.escapeHtml(o.category)}</td>
                            <td class="px-4 py-3">
                              <div class="font-semibold text-slate-800">${Utils.escapeHtml(o.donor_name || 'Hamba Tuhan (NN)')}</div>
                              ${o.notes ? `<div class="text-[11px] text-slate-500">${Utils.escapeHtml(o.notes)}</div>` : ''}
                            </td>
                            <td class="px-4 py-3 text-slate-600">${Utils.escapeHtml(o.method)}</td>
                            <td class="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">${Utils.formatRp(o.amount)}</td>
                            <td class="px-4 py-3 text-right whitespace-nowrap">
                              <button type="button" data-print-off="${Utils.escapeHtml(o.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">Kwitansi</button>
                            </td>
                          </tr>`
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-offering');
    if (addBtn) addBtn.addEventListener('click', () => openAddOfferingModal(tenant, d, rerender));

    const qrisBtn = container.querySelector('#btn-qris-offering');
    if (qrisBtn) {
      qrisBtn.addEventListener('click', () => {
        openQrisPay({
          tenant,
          amount: 100000,
          title: 'QRIS Persembahan & Perpuluhan',
          subtitle: `${tenant.name} — 0% Potongan Admin`,
        });
      });
    }

    container.querySelectorAll('[data-off-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.offeringFilter = btn.dataset.offFilter;
        renderPersembahan(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-print-off]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const off = d.gereja_offerings.find((x) => x.id === btn.dataset.printOff);
        if (!off) return;
        openOfferingReceipt({
          tenant,
          refNo: off.receipt_no,
          date: off.offering_date,
          donorName: off.donor_name,
          category: off.category,
          amount: off.amount,
          method: off.method,
          notes: off.notes,
        });
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 5. WARTA JEMAAT DIGITAL & RENUNGAN
  // ==========================================================================
  function renderWarta(container, tenant, d, rerender) {
    const filtered = d.gereja_bulletins.filter((b) => uiState.bulletinFilter === 'Semua' || b.category === uiState.bulletinFilter);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Warta Jemaat Digital &amp; Renungan</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Terbitkan warta mingguan paperless yang langsung tampil di Portal Jemaat &amp; siap kirim ke grup WA</p>
          </div>
          <button type="button" id="btn-add-bulletin" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
            <i data-lucide="file-plus-2" class="w-4 h-4"></i> Terbitkan Warta / Renungan
          </button>
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
          ${['Semua', ...BULLETIN_CATEGORIES]
            .map(
              (cat) => `
              <button type="button" data-bul-filter="${Utils.escapeHtml(cat)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                uiState.bulletinFilter === cat ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }">${Utils.escapeHtml(cat)}</button>`
            )
            .join('')}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${
            filtered.length === 0
              ? '<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Belum ada warta atau renungan.</div>'
              : [...filtered]
                  .reverse()
                  .map(
                    (b) => `
                    <article class="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between gap-3">
                      <div>
                        <div class="flex items-center justify-between gap-2 text-[11px]">
                          <span class="font-bold text-emerald-700">${Utils.escapeHtml(b.category)} • ${Utils.escapeHtml(b.edition_no)}</span>
                          <span class="text-slate-400">${Utils.formatDate(b.publish_date)}</span>
                        </div>
                        <h3 class="font-display font-bold text-base text-slate-900 mt-1">${Utils.escapeHtml(b.title)}</h3>
                        ${b.bible_verse ? `<div class="text-xs font-semibold text-emerald-700 mt-1 italic">${Utils.escapeHtml(b.bible_verse)}</div>` : ''}
                        <p class="text-xs text-slate-600 mt-2 whitespace-pre-line leading-relaxed">${Utils.escapeHtml(b.content)}</p>
                      </div>
                      <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                        <button type="button" data-wa-bulletin="${Utils.escapeHtml(b.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold">Bagikan ke Grup WA</button>
                      </div>
                    </article>`
                  )
                  .join('')
          }
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-bulletin');
    if (addBtn) addBtn.addEventListener('click', () => openAddBulletinModal(tenant, d, rerender));

    container.querySelectorAll('[data-bul-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.bulletinFilter = btn.dataset.bulFilter;
        renderWarta(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-wa-bulletin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = d.gereja_bulletins.find((x) => x.id === btn.dataset.waBulletin);
        if (!b) return;
        const msg = `*${b.category.toUpperCase()} — ${tenant.name}*\n*${b.title}* (${Utils.formatDate(b.publish_date)})\n${b.bible_verse ? `_${b.bible_verse}_\n\n` : '\n'}${b.content}\n\n${d.gereja_config.wa_footer || ''}`;
        Utils.openWhatsApp(getAdminWa(tenant), msg, 'Grup WA Jemaat');
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 6. POKOK DOA & LAYANAN PASTORAL
  // ==========================================================================
  function renderPastoral(container, tenant, d, rerender) {
    const filtered = d.gereja_pastoral.filter((p) => uiState.pastoralFilter === 'Semua' || p.status === uiState.pastoralFilter);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Pokok Doa &amp; Layanan Pastoral</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Kelola permohonan doa, kunjungan jemaat sakit, pendaftaran baptis/sidi, konseling &amp; surat gereja</p>
          </div>
          <button type="button" id="btn-add-pastoral" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
            <i data-lucide="heart-handshake" class="w-4 h-4"></i> Catat Permohonan Baru
          </button>
        </div>

        <div class="flex items-center gap-2">
          ${['Semua', 'Menunggu', 'Ditindaklanjuti', 'Selesai']
            .map(
              (st) => `
              <button type="button" data-pst-filter="${st}" class="px-3 py-1.5 rounded-lg text-xs font-bold ${
                uiState.pastoralFilter === st ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }">${st}</button>`
            )
            .join('')}
        </div>

        <div class="space-y-3">
          ${
            filtered.length === 0
              ? '<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Belum ada permohonan doa atau layanan pastoral.</div>'
              : [...filtered]
                  .reverse()
                  .map(
                    (p) => `
                    <div class="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div class="space-y-1">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="font-mono text-[11px] font-bold text-slate-500">${Utils.escapeHtml(p.ticket_no)}</span>
                          <span class="font-bold text-sm text-slate-900">${Utils.escapeHtml(p.requester_name)}</span>
                          <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700">${Utils.escapeHtml(p.request_type)}</span>
                          <span class="px-2 py-0.5 rounded text-[10px] font-bold ${
                            p.status === 'Selesai'
                              ? 'bg-slate-100 text-slate-600'
                              : p.status === 'Ditindaklanjuti'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-amber-50 text-amber-700'
                          }">${Utils.escapeHtml(p.status)}</span>
                        </div>
                        <p class="text-xs text-slate-600">${Utils.escapeHtml(p.details)}</p>
                        <div class="text-[11px] text-slate-400">${Utils.formatDate(p.request_date)} • Penanggung jawab: ${Utils.escapeHtml(p.assigned_to || d.gereja_config.pastor_name)}</div>
                      </div>
                      <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                        ${
                          p.status !== 'Selesai'
                            ? `<button type="button" data-pst-next="${Utils.escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">${p.status === 'Menunggu' ? 'Tindak Lanjuti' : 'Tandai Selesai'}</button>`
                            : ''
                        }
                        <button type="button" data-pst-wa="${Utils.escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">Hubungi WA</button>
                      </div>
                    </div>`
                  )
                  .join('')
          }
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-pastoral');
    if (addBtn) addBtn.addEventListener('click', () => openAddPastoralModal(tenant, d, rerender));

    container.querySelectorAll('[data-pst-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.pastoralFilter = btn.dataset.pstFilter;
        renderPastoral(container, tenant, d, rerender);
      });
    });

    container.querySelectorAll('[data-pst-next]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.gereja_pastoral.find((x) => x.id === btn.dataset.pstNext);
        if (!p) return;
        p.status = p.status === 'Menunggu' ? 'Ditindaklanjuti' : 'Selesai';
        saveData(tenant.id, d);
        UI.toast(`Status ${p.ticket_no} diperbarui menjadi ${p.status}.`, 'success');
        rerender();
      });
    });

    container.querySelectorAll('[data-pst-wa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.gereja_pastoral.find((x) => x.id === btn.dataset.pstWa);
        if (!p) return;
        const msg = `Shalom Bapak/Ibu/Sdr. *${p.requester_name}*, kami dari Tim Pastoral *${tenant.name}* telah menerima permohonan *${p.request_type}* Anda (${p.ticket_no}). Kami turut mendoakan dan siap mendampingi Anda. Tuhan Yesus memberkati.`;
        Utils.openWhatsApp(p.phone_wa || '', msg, p.requester_name);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 7. PORTAL JEMAAT MANDIRI
  // ==========================================================================
  function renderPortal(container, tenant, d, rerender) {
    const cfg = d.gereja_config;
    const totalOfferings = d.gereja_offerings.reduce((s, o) => s + Number(o.amount || 0), 0);
    const upcomingServices = [...d.gereja_services]
      .filter((s) => s.status !== 'Selesai')
      .sort((a, b) => String(a.service_date).localeCompare(String(b.service_date)));
    const latestBulletins = [...d.gereja_bulletins].reverse().slice(0, 3);

    container.innerHTML = `
      <div class="space-y-5 max-w-4xl mx-auto">
        <div class="bg-gradient-to-br from-emerald-700 to-teal-800 rounded-2xl p-5 sm:p-6 text-white">
          <div class="text-xs font-semibold text-emerald-200 uppercase tracking-wider">Portal Jemaat Digital</div>
          <h1 class="font-display text-xl sm:text-2xl font-extrabold mt-1">${Utils.escapeHtml(tenant.name)}</h1>
          <p class="text-xs sm:text-sm text-emerald-100 mt-1">${Utils.escapeHtml(cfg.church_motto || 'Bertumbuh dalam Iman, Melayani dengan Kasih')}</p>
          <div class="mt-3 text-xs text-emerald-50/90 bg-white/10 rounded-xl px-3.5 py-2.5">
            ${Utils.escapeHtml(cfg.sunday_schedule || 'Ibadah Raya Minggu 07.30 & 10.00 WIB')}
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <!-- Persembahan & Perpuluhan QRIS 0% -->
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Persembahan &amp; Perpuluhan QRIS 0%</h2>
              <p class="text-xs text-slate-500 mt-0.5">Langsung masuk rekening gereja tanpa potongan biaya admin</p>
            </div>
            <form id="portal-offering-form" class="space-y-3 text-xs">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Jenis Persembahan</label>
                <select name="category" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                  ${OFFERING_CATEGORIES.map((c) => `<option value="${Utils.escapeHtml(c)}">${Utils.escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Nominal (Rp)</label>
                <input id="portal-off-amount" name="amount" type="number" min="5000" value="100000" required class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold text-sm" />
                <div class="grid grid-cols-4 gap-1.5 mt-1.5">
                  ${[50000, 100000, 250000, 500000]
                    .map(
                      (amt) => `<button type="button" data-quick-amt="${amt}" class="py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 font-mono text-[11px] font-bold">${amt / 1000}rb</button>`
                    )
                    .join('')}
                </div>
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Nama Jemaat (Opsional / boleh NN)</label>
                <input name="donor_name" placeholder="Contoh: NN / Kel. Budi Santoso" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">Lanjut Scan QRIS 0%</button>
            </form>
            <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
              <span class="text-slate-500">Total Persembahan Tercatat</span>
              <strong class="font-mono text-emerald-700">${Utils.formatRp(totalOfferings)}</strong>
            </div>
          </div>

          <!-- Form Pokok Doa & Pastoral -->
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Kirim Pokok Doa &amp; Layanan Pastoral</h2>
              <p class="text-xs text-slate-500 mt-0.5">Tim Gembala &amp; Majelis siap mendoakan dan mendampingi Anda</p>
            </div>
            <form id="portal-pastoral-form" class="space-y-3 text-xs">
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block font-bold text-slate-700 mb-1">Nama Anda</label>
                  <input name="requester_name" required placeholder="Nama lengkap" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
                </div>
                <div>
                  <label class="block font-bold text-slate-700 mb-1">No. WhatsApp</label>
                  <input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
                </div>
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Jenis Layanan</label>
                <select name="request_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                  ${PASTORAL_TYPES.map((t) => `<option value="${Utils.escapeHtml(t)}">${Utils.escapeHtml(t)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Pokok Doa / Keterangan</label>
                <textarea name="details" rows="3" required placeholder="Tuliskan pokok doa, permohonan kunjungan sakit, atau pendaftaran baptis/nikah..." class="w-full px-3 py-2 rounded-xl border border-slate-200"></textarea>
              </div>
              <button type="submit" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs">Kirim ke Tim Pastoral</button>
            </form>
          </div>
        </div>

        <!-- Warta Jemaat & Jadwal Ibadah -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
            <h3 class="font-display font-bold text-sm text-slate-900 mb-3">Jadwal Ibadah Minggu Ini</h3>
            <div class="space-y-2.5">
              ${
                upcomingServices.length === 0
                  ? '<div class="text-xs text-slate-400">Belum ada jadwal ibadah terdaftar.</div>'
                  : upcomingServices
                      .slice(0, 4)
                      .map(
                        (sv) => `
                        <div class="p-3 rounded-xl bg-slate-50 text-xs">
                          <div class="font-bold text-slate-900">${Utils.escapeHtml(sv.title)}</div>
                          <div class="text-slate-500 mt-0.5">${Utils.formatDate(sv.service_date)} • ${Utils.escapeHtml(sv.service_time)} • ${Utils.escapeHtml(sv.location)}</div>
                          <div class="text-emerald-700 font-semibold mt-1">Firman: ${Utils.escapeHtml(sv.preacher)} — "${Utils.escapeHtml(sv.theme)}"</div>
                        </div>`
                      )
                      .join('')
              }
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
            <h3 class="font-display font-bold text-sm text-slate-900 mb-3">Warta Jemaat &amp; Renungan Terbaru</h3>
            <div class="space-y-3">
              ${
                latestBulletins.length === 0
                  ? '<div class="text-xs text-slate-400">Belum ada warta terbaru.</div>'
                  : latestBulletins
                      .map(
                        (b) => `
                        <div class="pb-3 border-b border-slate-100 last:border-0 last:pb-0 text-xs">
                          <div class="text-[10px] font-bold text-emerald-700">${Utils.escapeHtml(b.category)} • ${Utils.formatDate(b.publish_date)}</div>
                          <div class="font-bold text-slate-900 mt-0.5">${Utils.escapeHtml(b.title)}</div>
                          ${b.bible_verse ? `<div class="italic text-emerald-700 mt-0.5">${Utils.escapeHtml(b.bible_verse)}</div>` : ''}
                          <p class="text-slate-600 mt-1 line-clamp-3 whitespace-pre-line">${Utils.escapeHtml(b.content)}</p>
                        </div>`
                      )
                      .join('')
              }
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-quick-amt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = container.querySelector('#portal-off-amount');
        if (inp) inp.value = btn.dataset.quickAmt;
      });
    });

    const offForm = container.querySelector('#portal-offering-form');
    if (offForm) {
      offForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(offForm);
        const amount = Number(fd.get('amount') || 0);
        const category = String(fd.get('category') || 'Persembahan Ibadah Raya');
        const donor = String(fd.get('donor_name') || '').trim() || 'Hamba Tuhan (NN)';
        if (amount <= 0) return;
        openQrisPay({
          tenant,
          amount,
          title: `${category} — ${tenant.name}`,
          subtitle: `Dari: ${donor} • QRIS Dinamis 0%`,
          onConfirm: () => {
            const receiptNo = 'PRB-' + new Date().getFullYear() + '-' + String(d.gereja_offerings.length + 1).padStart(3, '0');
            d.gereja_offerings.push({
              id: 'off-' + Date.now(),
              receipt_no: receiptNo,
              offering_date: Utils.todayISO(),
              category,
              donor_name: donor,
              member_id: '',
              service_id: '',
              amount,
              method: 'QRIS Dinamis 0%',
              notes: 'Melalui Portal Jemaat Digital',
            });
            saveData(tenant.id, d);
            appendCashflow(tenant.id, {
              id: 'cf-grj-' + Date.now(),
              date: Utils.todayISO(),
              type: 'in',
              category,
              amount,
              note: `${category} — ${donor} (${receiptNo})`,
            });
            UI.toast('Terima kasih! Persembahan Anda telah tercatat. Tuhan Yesus memberkati.', 'success');
            rerender();
          },
        });
      });
    }

    const pstForm = container.querySelector('#portal-pastoral-form');
    if (pstForm) {
      pstForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(pstForm);
        const ticketNo = 'PST-' + String(d.gereja_pastoral.length + 1).padStart(3, '0');
        d.gereja_pastoral.push({
          id: 'pst-' + Date.now(),
          ticket_no: ticketNo,
          request_date: Utils.todayISO(),
          requester_name: String(fd.get('requester_name') || '').trim(),
          phone_wa: String(fd.get('phone_wa') || '').trim(),
          request_type: String(fd.get('request_type') || 'Pokok Doa'),
          details: String(fd.get('details') || '').trim(),
          assigned_to: d.gereja_config.pastor_name || 'Gembala Sidang',
          status: 'Menunggu',
          is_confidential: true,
        });
        saveData(tenant.id, d);
        pstForm.reset();
        UI.toast(`Permohonan (${ticketNo}) terkirim ke Gembala & Majelis.`, 'success');
        rerender();
      });
    }

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 8. PENGATURAN GEREJA
  // ==========================================================================
  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.gereja_config;
    container.innerHTML = `
      <div class="space-y-6">
        <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h2 class="font-display font-bold text-base text-slate-900">Profil Gereja, Sinode &amp; Kop Surat</h2>
          <p class="text-xs text-slate-500 mt-0.5">Informasi ini tampil otomatis pada Portal Jemaat, Tanda Terima Persembahan, dan Surat Keterangan A4.</p>
          <form id="gereja-config-form" class="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div class="sm:col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Sinode / Denominasi Gereja</label>
              <input name="denomination" value="${Utils.escapeHtml(cfg.denomination || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nama Gembala Sidang / Ketua Majelis</label>
              <input name="pastor_name" value="${Utils.escapeHtml(cfg.pastor_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Motto / Visi Gereja</label>
              <input name="church_motto" value="${Utils.escapeHtml(cfg.church_motto || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="sm:col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Ringkasan Jadwal Ibadah Rutin</label>
              <input name="sunday_schedule" value="${Utils.escapeHtml(cfg.sunday_schedule || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="sm:col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Footer Tanda Terima &amp; Pesan WhatsApp</label>
              <input name="wa_footer" value="${Utils.escapeHtml(cfg.wa_footer || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="sm:col-span-2 flex justify-end">
              <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">Simpan Pengaturan Gereja</button>
            </div>
          </form>
        </div>
        <div id="gereja-shared-settings"></div>
      </div>
    `;

    const form = container.querySelector('#gereja-config-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.gereja_config = {
          ...d.gereja_config,
          denomination: String(fd.get('denomination') || '').trim(),
          pastor_name: String(fd.get('pastor_name') || '').trim(),
          church_motto: String(fd.get('church_motto') || '').trim(),
          sunday_schedule: String(fd.get('sunday_schedule') || '').trim(),
          wa_footer: String(fd.get('wa_footer') || '').trim(),
        };
        saveData(tenant.id, d);
        UI.toast('Pengaturan profil gereja berhasil disimpan.', 'success');
        rerender();
      });
    }
    const sharedHost = container.querySelector('#gereja-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // MODALS
  // ==========================================================================
  function openAddMemberModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Tambah Data Jemaat Baru</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gereja-add-member-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Nama Lengkap</label>
              <input name="full_name" required placeholder="Contoh: Andreas Wijaya" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Kode KK Keluarga</label>
              <input name="family_code" value="KK-${String(d.gereja_members.length + 1).padStart(2, '0')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Peran di Keluarga</label>
              <select name="family_role" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="Kepala Keluarga">Kepala Keluarga</option>
                <option value="Istri">Istri</option>
                <option value="Anak">Anak</option>
                <option value="Pemuda">Pemuda</option>
                <option value="Lansia">Lansia</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal Lahir</label>
              <input name="birth_date" type="date" value="1992-05-15" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">No. WhatsApp</label>
              <input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Wilayah / Komsel</label>
              <select name="sector" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${SECTORS.map((s) => `<option value="${Utils.escapeHtml(s)}">${Utils.escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Bidang Pelayanan</label>
              <select name="ministry_role" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${MINISTRY_ROLES.map((r) => `<option value="${Utils.escapeHtml(r)}">${Utils.escapeHtml(r)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Status Baptis</label>
              <select name="status_baptis" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="Sudah Baptis">Sudah Baptis</option>
                <option value="Belum">Belum</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Status Sidi / Krisma</label>
              <select name="status_sidi" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="Sudah Sidi">Sudah Sidi</option>
                <option value="Katekisasi">Sedang Katekisasi</option>
                <option value="Belum">Belum</option>
              </select>
            </div>
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Alamat Domisili</label>
              <input name="address" placeholder="Alamat lengkap..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Jemaat</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('gereja-add-member-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.gereja_members.push({
          id: 'jmt-' + Date.now(),
          member_no: 'JMT-' + String(d.gereja_members.length + 1).padStart(3, '0'),
          family_code: String(fd.get('family_code') || 'KK-01').trim(),
          full_name: String(fd.get('full_name') || '').trim(),
          gender: 'L',
          birth_date: String(fd.get('birth_date') || ''),
          phone_wa: String(fd.get('phone_wa') || '').trim(),
          address: String(fd.get('address') || '').trim(),
          sector: String(fd.get('sector') || SECTORS[0]),
          family_role: String(fd.get('family_role') || 'Kepala Keluarga'),
          status_baptis: String(fd.get('status_baptis') || 'Sudah Baptis'),
          status_sidi: String(fd.get('status_sidi') || 'Sudah Sidi'),
          ministry_role: String(fd.get('ministry_role') || 'Jemaat'),
          status: 'Aktif',
          notes: '',
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Data jemaat baru berhasil ditambahkan.', 'success');
        rerender();
      });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddServiceModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Buat Jadwal Ibadah &amp; Roster Pelayan</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gereja-add-service-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Nama Ibadah / Kegiatan</label>
              <input name="title" required placeholder="Contoh: Ibadah Raya Minggu II" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal</label>
              <input name="service_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Jam Ibadah</label>
              <input name="service_time" required value="09:00 - 11:00 WIB" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Lokasi / Gedung</label>
              <input name="location" value="Gedung Gereja Utama" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Tema Khotbah &amp; Ayat</label>
              <input name="theme" required placeholder="Contoh: Kasih yang Memulihkan (Yohanes 15:9-12)" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Pengkhotbah</label>
              <input name="preacher" required value="${Utils.escapeHtml(d.gereja_config.pastor_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">WL / Liturgos</label>
              <input name="liturgist" placeholder="Nama WL / Liturgos" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Tim Musik &amp; Singer</label>
              <input name="musicians" placeholder="Contoh: Kevin (Piano), Grace (Singer), Rio (Drum)" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Usher, Kolektan &amp; Multimedia</label>
              <input name="ushers" placeholder="Contoh: Pnt. Hendra, Ibu Ester, Tim Multimedia B" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Jadwal</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('gereja-add-service-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.gereja_services.push({
          id: 'sv-' + Date.now(),
          service_code: 'IBD-' + String(d.gereja_services.length + 1).padStart(3, '0'),
          title: String(fd.get('title') || '').trim(),
          service_date: String(fd.get('service_date') || Utils.todayISO()),
          service_time: String(fd.get('service_time') || '').trim(),
          location: String(fd.get('location') || 'Gedung Gereja Utama').trim(),
          theme: String(fd.get('theme') || '').trim(),
          preacher: String(fd.get('preacher') || '').trim(),
          liturgist: String(fd.get('liturgist') || '').trim(),
          musicians: String(fd.get('musicians') || '').trim(),
          ushers: String(fd.get('ushers') || '').trim(),
          attendance_adult: 0,
          attendance_youth: 0,
          offering_total: 0,
          status: 'Terjadwal',
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Jadwal ibadah & roster pelayan berhasil disimpan.', 'success');
        rerender();
      });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAttendanceModal(tenant, d, sv, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Catat Kehadiran &amp; Kolekte</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gereja-att-form" class="p-5 space-y-3 text-xs">
          <div class="p-3 rounded-xl bg-slate-50">
            <div class="font-bold text-slate-900">${Utils.escapeHtml(sv.title)}</div>
            <div class="text-slate-500">${Utils.formatDate(sv.service_date)} • ${Utils.escapeHtml(sv.service_time)}</div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Hadir Dewasa</label>
              <input name="attendance_adult" type="number" min="0" value="${Number(sv.attendance_adult || 0)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Hadir Anak / Pemuda</label>
              <input name="attendance_youth" type="number" min="0" value="${Number(sv.attendance_youth || 0)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Total Kolekte Ibadah (Rp)</label>
            <input name="offering_total" type="number" min="0" value="${Number(sv.offering_total || 0)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Status Ibadah</label>
            <select name="status" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="Selesai" ${sv.status === 'Selesai' ? 'selected' : ''}>Selesai</option>
              <option value="Terjadwal" ${sv.status === 'Terjadwal' ? 'selected' : ''}>Terjadwal</option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Rekap</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('gereja-att-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        sv.attendance_adult = Number(fd.get('attendance_adult') || 0);
        sv.attendance_youth = Number(fd.get('attendance_youth') || 0);
        sv.offering_total = Number(fd.get('offering_total') || 0);
        sv.status = String(fd.get('status') || 'Selesai');
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Rekap kehadiran & kolekte ibadah diperbarui.', 'success');
        rerender();
      });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddOfferingModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Catat Persembahan / Perpuluhan</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gereja-add-offering-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Pos Persembahan</label>
            <select name="category" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              ${OFFERING_CATEGORIES.map((c) => `<option value="${Utils.escapeHtml(c)}">${Utils.escapeHtml(c)}</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal</label>
              <input name="offering_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Metode</label>
              <select name="method" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="QRIS Dinamis 0%">QRIS Dinamis 0%</option>
                <option value="Tunai / Kantong Kolekte">Tunai / Kantong Kolekte</option>
                <option value="Transfer Bank">Transfer Bank</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nominal (Rp)</label>
            <input name="amount" type="number" min="1000" required placeholder="Contoh: 500000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold text-sm" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nama Pemberi (Boleh kosong / NN)</label>
            <input name="donor_name" placeholder="Contoh: Hamba Tuhan (NN) / Ibadah Raya I" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Keterangan</label>
            <input name="notes" placeholder="Catatan tambahan..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan &amp; Masuk Kas</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('gereja-add-offering-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const amount = Number(fd.get('amount') || 0);
        const category = String(fd.get('category') || 'Persembahan Ibadah Raya');
        const donor = String(fd.get('donor_name') || '').trim() || 'Hamba Tuhan (NN)';
        const offDate = String(fd.get('offering_date') || Utils.todayISO());
        const receiptNo = 'PRB-' + new Date().getFullYear() + '-' + String(d.gereja_offerings.length + 1).padStart(3, '0');
        d.gereja_offerings.push({
          id: 'off-' + Date.now(),
          receipt_no: receiptNo,
          offering_date: offDate,
          category,
          donor_name: donor,
          member_id: '',
          service_id: '',
          amount,
          method: String(fd.get('method') || 'QRIS Dinamis 0%'),
          notes: String(fd.get('notes') || '').trim(),
        });
        saveData(tenant.id, d);
        appendCashflow(tenant.id, {
          id: 'cf-grj-' + Date.now(),
          date: offDate,
          type: 'in',
          category,
          amount,
          note: `${category} — ${donor} (${receiptNo})`,
        });
        UI.closeModal();
        UI.toast(`Persembahan ${receiptNo} berhasil dicatat ke Buku Kas.`, 'success');
        rerender();
      });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddBulletinModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Terbitkan Warta Jemaat / Renungan</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gereja-add-bulletin-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Kategori</label>
              <select name="category" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${BULLETIN_CATEGORIES.map((c) => `<option value="${Utils.escapeHtml(c)}">${Utils.escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal Terbit</label>
              <input name="publish_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Judul Warta / Renungan</label>
            <input name="title" required placeholder="Contoh: Warta Jemaat Minggu Ini &amp; Agenda Diakonia" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Ayat Nats / Renungan (Opsional)</label>
            <input name="bible_verse" placeholder="Contoh: Filipi 4:13 — Segala perkara dapat kutanggung..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Isi Warta / Pengumuman</label>
            <textarea name="content" rows="4" required placeholder="Tulis isi warta jemaat, agenda komsel, atau renungan harian..." class="w-full px-3 py-2 rounded-xl border border-slate-200"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Publikasikan</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('gereja-add-bulletin-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.gereja_bulletins.push({
          id: 'wrt-' + Date.now(),
          edition_no: 'WRT-' + new Date().getFullYear() + '-' + String(d.gereja_bulletins.length + 1).padStart(2, '0'),
          publish_date: String(fd.get('publish_date') || Utils.todayISO()),
          category: String(fd.get('category') || 'Warta Mingguan'),
          title: String(fd.get('title') || '').trim(),
          bible_verse: String(fd.get('bible_verse') || '').trim(),
          content: String(fd.get('content') || '').trim(),
          is_pinned: false,
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Warta jemaat dipublikasikan ke Portal Jemaat.', 'success');
        rerender();
      });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  function openAddPastoralModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Catat Permohonan Doa / Pastoral</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gereja-add-pastoral-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nama Jemaat / Pemohon</label>
            <input name="requester_name" required placeholder="Nama pemohon..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">No. WhatsApp</label>
            <input name="phone_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Jenis Layanan</label>
            <select name="request_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              ${PASTORAL_TYPES.map((t) => `<option value="${Utils.escapeHtml(t)}">${Utils.escapeHtml(t)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Rincian Pokok Doa / Kebutuhan</label>
            <textarea name="details" rows="3" required placeholder="Tuliskan keterangan permohonan..." class="w-full px-3 py-2 rounded-xl border border-slate-200"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Permohonan</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('gereja-add-pastoral-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.gereja_pastoral.push({
          id: 'pst-' + Date.now(),
          ticket_no: 'PST-' + String(d.gereja_pastoral.length + 1).padStart(3, '0'),
          request_date: Utils.todayISO(),
          requester_name: String(fd.get('requester_name') || '').trim(),
          phone_wa: String(fd.get('phone_wa') || '').trim(),
          request_type: String(fd.get('request_type') || 'Pokok Doa'),
          details: String(fd.get('details') || '').trim(),
          assigned_to: d.gereja_config.pastor_name || 'Gembala Sidang',
          status: 'Menunggu',
          is_confidential: false,
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Permohonan pastoral tercatat.', 'success');
        rerender();
      });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  global.AppGereja = {
    getNavItems,
    render,
  };
})(window);
