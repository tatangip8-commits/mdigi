/**
 * mdigi Kas RT/RW, Iuran Warga & DKM Masjid — Transparansi Kas, IPL, Surat Pengantar & Infaq Masjid
 * Modul manajemen lingkungan RT/RW, perumahan/cluster, paguyuban warga, dan DKM Masjid Indonesia:
 * - Tagihan Iuran Bulanan (IPL, Keamanan, Sampah, Kas RT) dengan Generate Massal 1-Klik & Tagih WA
 * - Data KK, Rumah & Warga (Pemilik, Kontrak, Kosong) lengkap jumlah jiwa & kontak darurat
 * - Surat Pengantar RT/RW Resmi (Domisili, KTP/KK, SKTM, Nikah, Izin Keramaian) siap cetak A4
 * - Kas DKM Masjid Terpisah per Pos Dana (Operasional, Pembangunan, Yatim/Sosial, Qurban) + Bukti Donasi 58mm/A5
 * - Pembayaran Iuran & Kotak Infaq Digital via QRIS Dinamis 0% potongan + Buku Kas Umum (BKU) otomatis
 * - Portal Transparansi Warga: Cek Iuran per Blok/Rumah, Papan Saldo Kas RT & DKM, Infaq QRIS 0% & Pengumuman
 */
(function (global) {
  'use strict';

  const VIEW_STATE = {
    duesMonth: '',
    duesFilter: 'Semua',
    duesSearch: '',
    houseFilter: 'Semua',
    houseSearch: '',
    dkmFilter: 'Semua',
    portalQuery: 'A-01',
  };

  const DKM_FUNDS = [
    'Kas Operasional Masjid',
    'Dana Pembangunan',
    'Dana Yatim & Sosial',
    'Dana Qurban',
  ];

  const LETTER_TYPES = [
    'Surat Pengantar KTP / KK',
    'Surat Keterangan Domisili',
    'Surat Keterangan Tidak Mampu (SKTM)',
    'Surat Pengantar Nikah (N1–N4)',
    'Surat Keterangan Usaha (SKU)',
    'Izin Keramaian / Hajatan',
  ];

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

  function currMonth() {
    if (typeof global.currentMonthISO === 'function') return global.currentMonthISO();
    return today().slice(0, 7);
  }

  function monthLabel(ym) {
    const parts = String(ym || currMonth()).split('-');
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const idx = Math.max(0, Math.min(11, (parseInt(parts[1], 10) || 1) - 1));
    return `${names[idx]} ${parts[0] || ''}`;
  }

  function romanMonth(isoDate) {
    const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const m = parseInt(String(isoDate || today()).slice(5, 7), 10) || 1;
    return romans[Math.max(0, Math.min(11, m - 1))];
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
    if (!d.warga_config || typeof d.warga_config !== 'object') {
      d.warga_config = {
        rt_rw_label: 'RT 05 / RW 02',
        kelurahan: 'Kel. Mekarsari, Kec. Cimanggis',
        ketua_rt: 'H. Bambang Wijaya',
        bendahara_rt: 'Ibu Ratna Sari',
        ketua_dkm: 'Ust. Ahmad Fauzi',
        mosque_name: 'Masjid Al-Ikhlas',
        security_fee: 75000,
        trash_fee: 35000,
        kas_fee: 40000,
        due_day: 10,
        wa_footer: 'Pembayaran iuran bulanan & infaq masjid dapat melalui QRIS Dinamis 0% tanpa potongan. Terima kasih atas partisipasi warga.',
      };
    }
    if (!Array.isArray(d.warga_households)) d.warga_households = [];
    if (!Array.isArray(d.warga_dues)) d.warga_dues = [];
    if (!Array.isArray(d.warga_letters)) d.warga_letters = [];
    if (!Array.isArray(d.warga_dkm_tx)) d.warga_dkm_tx = [];
    if (!Array.isArray(d.warga_announcements)) d.warga_announcements = [];
    if (!Array.isArray(d.warga_reports)) d.warga_reports = [];
    return d;
  }

  function openDuesReceipt(tenant, bill) {
    if (!global.UI || typeof global.UI.openPrintModal !== 'function') return;
    const cfg = ensureData(tenant).warga_config;
    const html58 = `
      <div class="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="font-bold text-xs uppercase">${esc(tenant.name)}</div>
        <div class="text-[10px] text-slate-500">${esc(cfg.rt_rw_label)} · ${esc(cfg.kelurahan)}</div>
        <div class="text-[10px] font-bold mt-1">KWITANSI IURAN WARGA</div>
      </div>
      <div class="space-y-1 text-[10px]">
        <div class="flex justify-between"><span>No. Kwitansi</span><span class="font-bold">${esc(bill.bill_no)}</span></div>
        <div class="flex justify-between"><span>Periode</span><span>${esc(monthLabel(bill.period_month))}</span></div>
        <div class="flex justify-between"><span>Rumah / KK</span><span>${esc(bill.house_no)} · ${esc(bill.head_name)}</span></div>
        <div class="border-t border-dashed border-slate-300 pt-1 mt-1 space-y-0.5">
          <div class="flex justify-between"><span>Keamanan / Ronda</span><span>${rp(bill.security_fee)}</span></div>
          <div class="flex justify-between"><span>Kebersihan / Sampah</span><span>${rp(bill.trash_fee)}</span></div>
          <div class="flex justify-between"><span>Kas RT / Sosial</span><span>${rp(bill.kas_fee)}</span></div>
          ${safeNum(bill.other_fee) > 0 ? `<div class="flex justify-between"><span>Lain-lain</span><span>${rp(bill.other_fee)}</span></div>` : ''}
        </div>
        <div class="flex justify-between border-t border-dashed border-slate-300 pt-1 font-bold text-xs">
          <span>TOTAL LUNAS</span><span>${rp(bill.total_amount)}</span>
        </div>
        <div class="flex justify-between"><span>Metode / Tgl</span><span>${esc(bill.payment_method || 'Tunai')} · ${esc(bill.paid_date || today())}</span></div>
      </div>
      <div class="text-center text-[9px] text-slate-500 border-t border-dashed border-slate-300 mt-2 pt-2">
        Bendahara: ${esc(cfg.bendahara_rt || 'Bendahara RT')}
      </div>
    `;
    const htmlA5 = `
      <div class="border-b-2 border-slate-900 pb-3 mb-4 flex justify-between items-start">
        <div>
          <h2 class="font-bold text-base uppercase">${esc(tenant.name)}</h2>
          <p class="text-xs text-slate-500">${esc(cfg.rt_rw_label)} · ${esc(cfg.kelurahan)}</p>
        </div>
        <div class="text-right text-xs">
          <div class="font-bold text-emerald-700">TANDA TERIMA IURAN WARGA (IPL)</div>
          <div class="font-mono">${esc(bill.bill_no)}</div>
          <div>Lunas: ${esc(bill.paid_date || today())}</div>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3 text-xs mb-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div><span class="text-slate-500">Rumah / Kepala Keluarga:</span> <strong class="block">${esc(bill.house_no)} — ${esc(bill.head_name)}</strong></div>
        <div><span class="text-slate-500">Periode &amp; Metode:</span> <strong class="block">${esc(monthLabel(bill.period_month))} · ${esc(bill.payment_method || 'Tunai')}</strong></div>
      </div>
      <table class="w-full text-xs border border-slate-200 mb-4">
        <thead class="bg-slate-100"><tr><th class="p-2 text-left">Komponen Iuran</th><th class="p-2 text-right">Nominal</th></tr></thead>
        <tbody class="divide-y divide-slate-200">
          <tr><td class="p-2">Iuran Keamanan / Satpam Lingkungan</td><td class="p-2 text-right font-mono">${rp(bill.security_fee)}</td></tr>
          <tr><td class="p-2">Iuran Kebersihan &amp; Pengangkutan Sampah</td><td class="p-2 text-right font-mono">${rp(bill.trash_fee)}</td></tr>
          <tr><td class="p-2">Iuran Kas RT &amp; Dana Sosial Warga</td><td class="p-2 text-right font-mono">${rp(bill.kas_fee)}</td></tr>
          ${safeNum(bill.other_fee) > 0 ? `<tr><td class="p-2">Iuran Tambahan / Lain-lain</td><td class="p-2 text-right font-mono">${rp(bill.other_fee)}</td></tr>` : ''}
          <tr class="bg-emerald-50 font-bold"><td class="p-2">TOTAL DITERIMA</td><td class="p-2 text-right font-mono text-emerald-800">${rp(bill.total_amount)}</td></tr>
        </tbody>
      </table>
      <div class="flex justify-between text-xs text-slate-600 pt-4">
        <div>Terima kasih atas kontribusi Bapak/Ibu dalam menjaga kenyamanan lingkungan.</div>
        <div class="text-right"><strong>${esc(cfg.bendahara_rt || 'Bendahara RT')}</strong><div class="text-[11px] text-slate-500">Bendahara ${esc(cfg.rt_rw_label)}</div></div>
      </div>
    `;
    global.UI.openPrintModal({
      title: `Kwitansi Iuran ${bill.bill_no}`,
      html58,
      htmlA5,
    });
  }

  function openDkmReceipt(tenant, tx) {
    if (!global.UI || typeof global.UI.openPrintModal !== 'function') return;
    const cfg = ensureData(tenant).warga_config;
    const isIn = tx.direction === 'Masuk';
    const html58 = `
      <div class="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="font-bold text-xs uppercase">DKM ${esc(cfg.mosque_name || tenant.name)}</div>
        <div class="text-[10px] text-slate-500">${esc(cfg.rt_rw_label)} · ${esc(cfg.kelurahan)}</div>
        <div class="text-[10px] font-bold mt-1">${isIn ? 'BUKTI TERIMA INFAQ / DONASI' : 'BUKTI PENGELUARAN DKM'}</div>
      </div>
      <div class="space-y-1 text-[10px]">
        <div class="flex justify-between"><span>No. Bukti</span><span class="font-bold">${esc(tx.tx_no)}</span></div>
        <div class="flex justify-between"><span>Tanggal</span><span>${esc(tx.tx_date)}</span></div>
        <div class="flex justify-between"><span>Pos Dana</span><span>${esc(tx.fund_type)}</span></div>
        <div class="flex justify-between"><span>${isIn ? 'Donatur' : 'Penerima'}</span><span>${esc(tx.donor_or_payee)}</span></div>
        <div class="flex justify-between"><span>Kategori</span><span>${esc(tx.category)}</span></div>
        <div class="flex justify-between border-t border-dashed border-slate-300 pt-1 font-bold text-xs">
          <span>NOMINAL</span><span>${rp(tx.amount)}</span>
        </div>
        <div class="flex justify-between"><span>Metode</span><span>${esc(tx.payment_method || 'Tunai')}</span></div>
      </div>
      <div class="text-center text-[9px] text-slate-500 border-t border-dashed border-slate-300 mt-2 pt-2">
        ${isIn ? 'Jazakumullahu khairan katsiran. Semoga menjadi amal jariyah.' : `Disahkan oleh DKM ${esc(cfg.mosque_name || '')}`}
      </div>
    `;
    const htmlA5 = `
      <div class="border-b-2 border-slate-900 pb-3 mb-4 flex justify-between items-start">
        <div>
          <h2 class="font-bold text-base uppercase">DKM ${esc(cfg.mosque_name || tenant.name)}</h2>
          <p class="text-xs text-slate-500">${esc(cfg.rt_rw_label)} · ${esc(cfg.kelurahan)}</p>
        </div>
        <div class="text-right text-xs">
          <div class="font-bold ${isIn ? 'text-emerald-700' : 'text-rose-700'}">${isIn ? 'TANDA TERIMA INFAQ / ZAKAT / DONASI' : 'BUKTI PENGELUARAN KAS MASJID'}</div>
          <div class="font-mono">${esc(tx.tx_no)} · ${esc(tx.tx_date)}</div>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3 text-xs mb-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div><span class="text-slate-500">${isIn ? 'Diterima Dari (Donatur)' : 'Dibayarkan Kepada'}:</span> <strong class="block">${esc(tx.donor_or_payee)}</strong></div>
        <div><span class="text-slate-500">Pos Dana &amp; Metode:</span> <strong class="block">${esc(tx.fund_type)} · ${esc(tx.payment_method || 'Tunai')}</strong></div>
      </div>
      <table class="w-full text-xs border border-slate-200 mb-4">
        <thead class="bg-slate-100"><tr><th class="p-2 text-left">Uraian Transaksi DKM</th><th class="p-2 text-right">Nominal</th></tr></thead>
        <tbody>
          <tr class="border-t border-slate-200">
            <td class="p-2 font-semibold">${esc(tx.category)}<div class="text-[11px] font-normal text-slate-500">${esc(tx.notes || '')}</div></td>
            <td class="p-2 text-right font-mono font-bold text-sm">${rp(tx.amount)}</td>
          </tr>
        </tbody>
      </table>
      <div class="flex justify-between text-xs text-slate-600 pt-4">
        <div>${isIn ? 'Jazakumullahu khairan katsiran. Semoga Allah melipatgandakan rezeki dan keberkahan bagi keluarga donatur.' : 'Dicatat secara transparan pada Laporan Kas DKM Masjid.'}</div>
        <div class="text-right"><strong>${esc(cfg.ketua_dkm || 'Ketua DKM')}</strong><div class="text-[11px] text-slate-500">Ketua DKM ${esc(cfg.mosque_name || '')}</div></div>
      </div>
    `;
    global.UI.openPrintModal({
      title: `Bukti Kas DKM ${tx.tx_no}`,
      html58,
      htmlA5,
    });
  }

  function openLetterPrintA4(tenant, lt) {
    if (!global.UI || typeof global.UI.openPrintModal !== 'function') return;
    const cfg = ensureData(tenant).warga_config;
    const htmlA4 = `
      <div class="max-w-2xl mx-auto text-slate-900 font-serif text-xs leading-relaxed">
        <div class="text-center border-b-2 border-slate-900 pb-3 mb-5">
          <div class="text-sm font-bold uppercase tracking-wide">PENGURUS ${esc(cfg.rt_rw_label)}</div>
          <div class="text-base font-extrabold uppercase">${esc(tenant.name)}</div>
          <div class="text-[11px] text-slate-600">${esc(cfg.kelurahan)} · ${esc((tenant.settings && tenant.settings.address) || '')}</div>
        </div>
        <div class="text-center mb-5">
          <div class="text-sm font-bold uppercase underline">${esc(lt.letter_type)}</div>
          <div class="font-mono text-xs mt-0.5">Nomor: ${esc(lt.letter_no)}</div>
        </div>
        <p class="mb-3">Yang bertanda tangan di bawah ini, Ketua ${esc(cfg.rt_rw_label)} ${esc(cfg.kelurahan)}, dengan ini menerangkan bahwa:</p>
        <table class="w-full text-xs mb-4">
          <tbody>
            <tr><td class="py-1 w-40 text-slate-600">Nama Lengkap</td><td class="py-1 font-bold">: ${esc(lt.resident_name)}</td></tr>
            <tr><td class="py-1 text-slate-600">NIK / No. Identitas</td><td class="py-1 font-mono">: ${esc(lt.nik || '-')}</td></tr>
            <tr><td class="py-1 text-slate-600">Blok / No. Rumah</td><td class="py-1">: ${esc(lt.house_no)} · ${esc(cfg.rt_rw_label)}</td></tr>
            <tr><td class="py-1 text-slate-600">Keperluan</td><td class="py-1 font-semibold">: ${esc(lt.purpose)}</td></tr>
          </tbody>
        </table>
        <p class="mb-6">Benar bahwa yang bersangkutan adalah warga kami yang berdomisili di lingkungan ${esc(cfg.rt_rw_label)} ${esc(cfg.kelurahan)}. Surat pengantar ini dibuat dengan sebenar-benarnya untuk dapat dipergunakan sebagaimana mestinya.</p>
        <div class="grid grid-cols-2 gap-8 pt-4 text-center">
          <div>
            <div class="text-slate-600">Mengetahui,</div>
            <div class="font-bold">Ketua RW Setempat</div>
            <div class="h-16"></div>
            <div class="border-b border-slate-400 w-40 mx-auto"></div>
          </div>
          <div>
            <div class="text-slate-600">Diterbitkan tanggal ${esc(lt.issue_date)}</div>
            <div class="font-bold">Ketua ${esc(cfg.rt_rw_label)}</div>
            <div class="h-16 flex items-center justify-center">
              <span class="px-2 py-1 border border-emerald-600 text-emerald-700 font-mono text-[10px] rounded">${lt.status === 'Disetujui' ? 'TERVERIFIKASI DIGITAL' : 'DRAFT'}</span>
            </div>
            <div class="font-bold underline">${esc(cfg.ketua_rt || 'Ketua RT')}</div>
          </div>
        </div>
      </div>
    `;
    global.UI.openPrintModal({
      title: `Cetak ${lt.letter_no}`,
      htmlA5: htmlA4,
      html58: `<div class="text-xs font-bold">${esc(lt.letter_type)}</div><div class="text-[10px] font-mono">${esc(lt.letter_no)}</div><div class="text-[10px] mt-1">Warga: ${esc(lt.resident_name)} (${esc(lt.house_no)})</div><div class="text-[10px]">Keperluan: ${esc(lt.purpose)}</div>`,
    });
  }

  function openNewHouseholdModal(tenant, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Data KK &amp; Rumah Warga</h3>
            <p class="text-xs text-slate-500 mt-0.5">Otomatis ikut dalam daftar tagihan iuran bulanan RT/RW.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="warga-new-hh-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Blok / No. Rumah</label>
              <input type="text" name="house_no" required placeholder="Contoh: B-08" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Status Hunian</label>
              <select name="occupancy_status" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Pemilik">Pemilik</option>
                <option value="Kontrak">Kontrak / Sewa</option>
                <option value="Kosong">Rumah Kosong</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Kepala Keluarga</label>
              <input type="text" name="head_name" required placeholder="Contoh: Hendra Kusuma" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp</label>
              <input type="tel" name="phone" required placeholder="62812..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor KK (Opsional)</label>
              <input type="text" name="kk_no" placeholder="327601..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jumlah Anggota Keluarga</label>
              <input type="number" name="members_count" min="1" max="20" value="4" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan (Kendaraan / Lansia / Kontak Darurat)</label>
            <input type="text" name="notes" placeholder="Contoh: 1 Mobil, 2 Motor" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Data KK</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('warga-new-hh-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const houseNo = String(fd.get('house_no') || '').trim().toUpperCase();
        const headName = String(fd.get('head_name') || '').trim();
        if (!houseNo || !headName) return;
        const phone = typeof global.normalizePhone === 'function'
          ? global.normalizePhone(fd.get('phone') || '')
          : String(fd.get('phone') || '').trim();
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          td.warga_households.unshift({
            id: makeId('hh'),
            house_no: houseNo,
            block_name: houseNo.split('-')[0] || 'A',
            kk_no: String(fd.get('kk_no') || '').trim(),
            head_name: headName,
            phone,
            members_count: Math.max(1, safeNum(fd.get('members_count'), 1)),
            occupancy_status: String(fd.get('occupancy_status') || 'Pemilik'),
            notes: String(fd.get('notes') || '').trim(),
            is_active: true,
          });
        });
        global.UI.closeModal();
        global.UI.toast(`Rumah ${houseNo} (${headName}) berhasil ditambahkan.`, 'success');
        rerender();
      });
    }
  }

  function openPayDuesModal(tenant, billId, rerender) {
    const d = ensureData(tenant);
    const bill = d.warga_dues.find((b) => b.id === billId);
    if (!bill) return;
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Terima Pembayaran Iuran</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(bill.house_no)} · ${esc(bill.head_name)} · ${esc(monthLabel(bill.period_month))}</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="warga-pay-dues-form" class="p-5 space-y-4">
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div class="flex justify-between"><span class="text-slate-500">Keamanan</span><span class="font-mono">${rp(bill.security_fee)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Kebersihan / Sampah</span><span class="font-mono">${rp(bill.trash_fee)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Kas RT / Sosial</span><span class="font-mono">${rp(bill.kas_fee)}</span></div>
            <div class="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-sm text-emerald-700"><span>Total Tagihan</span><span class="font-mono">${rp(bill.total_amount)}</span></div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
            <select name="payment_method" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm bg-white">
              <option value="QRIS">QRIS Dinamis 0% (Tanpa Potongan)</option>
              <option value="Transfer Bank">Transfer Bank Kas RT</option>
              <option value="Tunai">Tunai ke Bendahara</option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Proses Lunas</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('warga-pay-dues-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const method = String(new FormData(form).get('payment_method') || 'Tunai');
        const commitPay = () => {
          let paidBill = null;
          global.API.updateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            const target = td.warga_dues.find((x) => x.id === billId);
            if (!target || target.status === 'Lunas') return;
            target.status = 'Lunas';
            target.paid_date = today();
            target.payment_method = method;
            paidBill = Object.assign({}, target);
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-iuran'),
              date: today(),
              type: 'in',
              category: 'Iuran Warga (IPL)',
              desc: `${target.bill_no} · Iuran ${monthLabel(target.period_month)} — ${target.house_no} ${target.head_name} (${method})`,
              amount: safeNum(target.total_amount),
              ref: target.bill_no,
            });
          });
          global.UI.closeModal();
          global.UI.toast(`Iuran ${bill.house_no} (${bill.head_name}) tercatat LUNAS.`, 'success');
          rerender();
          if (paidBill) openDuesReceipt(global.API.getTenant(tenant.id) || tenant, paidBill);
        };

        if (method === 'QRIS' && typeof global.UI.openQrisModal === 'function') {
          global.UI.closeModal();
          global.UI.openQrisModal({
            tenant,
            amount: safeNum(bill.total_amount),
            title: `Iuran ${monthLabel(bill.period_month)} — ${bill.house_no}`,
            subtitle: `${bill.head_name} · QRIS Dinamis 0%`,
            confirmLabel: 'Konfirmasi Lunas & Cetak Kwitansi',
            onConfirm: commitPay,
          });
        } else {
          commitPay();
        }
      });
    }
  }

  function openDkmTxModal(tenant, direction, rerender) {
    const isIn = direction === 'Masuk';
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">${isIn ? 'Catat Infaq, Kotak Jumat & Donasi DKM' : 'Catat Pengeluaran Kas DKM Masjid'}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Otomatis tercatat di Kas DKM terpisah &amp; Buku Kas Umum (BKU).</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="warga-dkm-tx-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Pos Dana DKM</label>
              <select name="fund_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                ${DKM_FUNDS.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
              <input type="text" name="category" required value="${isIn ? 'Kotak Amal Jumat' : 'Operasional & Listrik Masjid'}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">${isIn ? 'Nama Donatur / Hamba Allah' : 'Penerima / Keperluan'}</label>
              <input type="text" name="donor_or_payee" required placeholder="${isIn ? 'Hamba Allah / Bpk. Agus' : 'PLN / Marbot Masjid'}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nominal (Rp)</label>
              <input type="number" name="amount" min="1000" step="1000" required placeholder="500000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode</label>
              <select name="payment_method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Tunai">Tunai / Kotak Amal</option>
                ${isIn ? '<option value="QRIS">QRIS Masjid 0%</option>' : ''}
                <option value="Transfer Bank">Transfer Bank DKM</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">No. WA (Opsional)</label>
              <input type="tel" name="phone" placeholder="62812..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
            <input type="text" name="notes" placeholder="Catatan tambahan..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg ${isIn ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'} text-white text-xs font-semibold">Simpan Transaksi DKM</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('warga-dkm-tx-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const amount = Math.max(0, safeNum(fd.get('amount')));
        const fundType = String(fd.get('fund_type') || DKM_FUNDS[0]);
        const category = String(fd.get('category') || '').trim();
        const donor = String(fd.get('donor_or_payee') || '').trim();
        const method = String(fd.get('payment_method') || 'Tunai');
        const notes = String(fd.get('notes') || '').trim();
        const phone = typeof global.normalizePhone === 'function' ? global.normalizePhone(fd.get('phone') || '') : String(fd.get('phone') || '').trim();
        if (!amount || !donor) return;

        const commitTx = () => {
          let rec = null;
          global.API.updateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            const txNo = `DKM-${String(td.warga_dkm_tx.length + 101).slice(-3)}`;
            rec = {
              id: makeId('dkm'),
              tx_no: txNo,
              tx_date: today(),
              fund_type: fundType,
              direction,
              donor_or_payee: donor,
              phone,
              category,
              amount,
              payment_method: method,
              notes,
            };
            td.warga_dkm_tx.unshift(rec);
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-dkm'),
              date: today(),
              type: isIn ? 'in' : 'out',
              category: `DKM · ${fundType}`,
              desc: `${txNo} · ${category} — ${donor} (${method})`,
              amount,
              ref: txNo,
            });
          });
          global.UI.closeModal();
          global.UI.toast(`Transaksi DKM ${isIn ? 'masuk' : 'keluar'} berhasil dicatat.`, 'success');
          rerender();
          if (rec) openDkmReceipt(global.API.getTenant(tenant.id) || tenant, rec);
        };

        if (isIn && method === 'QRIS' && typeof global.UI.openQrisModal === 'function') {
          global.UI.closeModal();
          global.UI.openQrisModal({
            tenant,
            amount,
            title: `${category} — ${fundType}`,
            subtitle: `Donatur: ${donor} · QRIS Masjid 0%`,
            confirmLabel: 'Konfirmasi & Cetak Bukti',
            onConfirm: commitTx,
          });
        } else {
          commitTx();
        }
      });
    }
  }

  function openNewLetterModal(tenant, rerender) {
    const d = ensureData(tenant);
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Buat Surat Pengantar RT/RW</h3>
            <p class="text-xs text-slate-500 mt-0.5">Penomoran surat otomatis &amp; langsung siap cetak format A4 resmi.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="warga-new-letter-form" class="p-5 space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Rumah / KK Warga</label>
            <select name="household_id" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              ${d.warga_households.map((h) => `<option value="${esc(h.id)}">${esc(h.house_no)} — ${esc(h.head_name)}</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pemohon</label>
              <input type="text" name="resident_name" required placeholder="Nama sesuai KTP" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">NIK (16 Digit)</label>
              <input type="text" name="nik" required placeholder="327601..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Jenis Surat Pengantar</label>
            <select name="letter_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              ${LETTER_TYPES.map((lt) => `<option value="${esc(lt)}">${esc(lt)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Keperluan</label>
            <input type="text" name="purpose" required placeholder="Contoh: Pengurusan perpanjangan KTP & KK di Kelurahan" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Terbitkan Surat</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('warga-new-letter-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const hhId = String(fd.get('household_id') || '');
        const hh = d.warga_households.find((x) => x.id === hhId);
        const residentName = String(fd.get('resident_name') || (hh ? hh.head_name : '')).trim();
        const purpose = String(fd.get('purpose') || '').trim();
        if (!residentName || !purpose) return;
        let createdLt = null;
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const seq = String(td.warga_letters.length + 1).padStart(3, '0');
          const rtCode = String((td.warga_config && td.warga_config.rt_rw_label) || 'RT05').replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase();
          const issueDate = today();
          createdLt = {
            id: makeId('sp'),
            letter_no: `${seq}/SP-${rtCode}/${romanMonth(issueDate)}/${issueDate.slice(0, 4)}`,
            issue_date: issueDate,
            household_id: hh ? hh.id : '',
            house_no: hh ? hh.house_no : '-',
            resident_name: residentName,
            nik: String(fd.get('nik') || '').trim(),
            letter_type: String(fd.get('letter_type') || LETTER_TYPES[0]),
            purpose,
            status: 'Disetujui',
          };
          td.warga_letters.unshift(createdLt);
        });
        global.UI.closeModal();
        global.UI.toast('Surat pengantar RT/RW berhasil diterbitkan.', 'success');
        rerender();
        if (createdLt) openLetterPrintA4(global.API.getTenant(tenant.id) || tenant, createdLt);
      });
    }
  }

  function openNewAnnouncementModal(tenant, rerender) {
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Buat Pengumuman / Agenda Warga</h3>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="warga-new-ann-form" class="p-5 space-y-3.5">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
              <select name="category" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Kerja Bakti">Kerja Bakti</option>
                <option value="Kajian Masjid">Kajian / DKM</option>
                <option value="Rapat Warga">Rapat RT/RW</option>
                <option value="Keamanan">Info Keamanan</option>
                <option value="Posyandu">Posyandu / Sosial</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Kegiatan</label>
              <input type="date" name="event_date" value="${today()}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Judul Pengumuman</label>
            <input type="text" name="title" required placeholder="Contoh: Kerja Bakti Bersih Saluran Air" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Lokasi</label>
            <input type="text" name="location" placeholder="Balai Warga / Masjid Al-Ikhlas" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Isi Pengumuman</label>
            <textarea name="content" rows="3" required placeholder="Detail acara, waktu & himbauan untuk warga..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Terbitkan</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('warga-new-ann-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const title = String(fd.get('title') || '').trim();
        const content = String(fd.get('content') || '').trim();
        if (!title || !content) return;
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          td.warga_announcements.unshift({
            id: makeId('ann'),
            publish_date: today(),
            event_date: String(fd.get('event_date') || today()),
            category: String(fd.get('category') || 'Rapat Warga'),
            title,
            location: String(fd.get('location') || 'Balai Warga').trim(),
            content,
          });
        });
        global.UI.closeModal();
        global.UI.toast('Pengumuman warga berhasil diterbitkan.', 'success');
        rerender();
      });
    }
  }

  function generateMonthlyDuesBatch(tenant, periodMonth, rerender) {
    const pm = periodMonth || currMonth();
    let createdCount = 0;
    global.API.updateTenant(tenant.id, (t) => {
      const td = ensureData(t);
      const cfg = td.warga_config;
      const dueDay = String(Math.max(1, Math.min(28, safeNum(cfg.due_day, 10)))).padStart(2, '0');
      const dueDate = `${pm}-${dueDay}`;
      const sec = safeNum(cfg.security_fee, 75000);
      const trash = safeNum(cfg.trash_fee, 35000);
      const kas = safeNum(cfg.kas_fee, 40000);
      const total = sec + trash + kas;

      td.warga_households
        .filter((h) => h.is_active !== false && h.occupancy_status !== 'Kosong')
        .forEach((h) => {
          const exists = td.warga_dues.some((b) => b.household_id === h.id && b.period_month === pm);
          if (exists) return;
          const seq = String(td.warga_dues.length + 101).slice(-3);
          td.warga_dues.unshift({
            id: makeId('dues'),
            bill_no: `IPL-${pm.replace('-', '')}-${seq}`,
            period_month: pm,
            household_id: h.id,
            house_no: h.house_no,
            head_name: h.head_name,
            phone: h.phone || '',
            security_fee: sec,
            trash_fee: trash,
            kas_fee: kas,
            other_fee: 0,
            total_amount: total,
            due_date: dueDate,
            status: 'Belum Bayar',
            paid_date: '',
            payment_method: '',
          });
          createdCount += 1;
        });
    });
    if (createdCount > 0) {
      global.UI.toast(`Berhasil menerbitkan ${createdCount} tagihan iuran periode ${monthLabel(pm)}.`, 'success');
    } else {
      global.UI.toast(`Semua KK aktif sudah memiliki tagihan untuk ${monthLabel(pm)}.`, 'info');
    }
    rerender();
  }

  const AppWarga = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Ringkasan Kas', icon: 'layout-dashboard' },
        { id: 'iuran', label: 'Iuran Warga', icon: 'receipt' },
        { id: 'warga', label: 'Data KK & Rumah', icon: 'users' },
        { id: 'surat', label: 'Surat & Info', icon: 'file-check-2' },
        { id: 'dkm', label: 'Kas DKM Masjid', icon: 'heart-handshake' },
        { id: 'portal', label: 'Portal Warga', icon: 'shield-check' },
        { id: 'aruskas', label: 'Buku Kas Umum', icon: 'wallet' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      if (global.BUKAS_CONFIG && typeof global.BUKAS_CONFIG.filterNavItemsByRole === 'function') {
        return global.BUKAS_CONFIG.filterNavItemsByRole('warga', role, all, tenant);
      }
      if (role === 'warga') return all.filter((x) => x.id === 'portal');
      if (role === 'sekretaris') return all.filter((x) => !['aruskas', 'pengaturan'].includes(x.id));
      return all;
    },

    render(container, tenant, opts) {
      const freshTenant = (global.API && global.API.getTenant(tenant.id)) || tenant;
      const d = ensureData(freshTenant);
      const cfg = d.warga_config;
      const role = (opts && opts.role) || 'pengurus';
      const activeTab = (opts && opts.activeTab) || (role === 'warga' ? 'portal' : 'dashboard');
      const rerender = (opts && opts.rerender) || (() => this.render(container, freshTenant, opts));
      const canEdit =
        global.BUKAS_CONFIG && typeof global.BUKAS_CONFIG.canRoleAccess === 'function'
          ? global.BUKAS_CONFIG.canRoleAccess('warga', role, 'can_edit', freshTenant)
          : role !== 'warga';

      if (!VIEW_STATE.duesMonth) VIEW_STATE.duesMonth = currMonth();

      // 7. BUKU KAS UMUM (SHARED)
      if (activeTab === 'aruskas') {
        global.UI.renderCashflowView(container, freshTenant, { canEdit, onUpdate: rerender });
        return;
      }

      // 8. PENGATURAN RT/RW & DKM
      if (activeTab === 'pengaturan') {
        container.innerHTML = `
          <div class="space-y-6">
            <form id="warga-cfg-form" class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div class="border-b border-slate-100 pb-3">
                <h2 class="font-display font-bold text-base text-slate-900">Profil RT/RW, DKM Masjid &amp; Tarif Iuran Bulanan</h2>
                <p class="text-xs text-slate-500 mt-0.5">Tarif di bawah ini otomatis dipakai saat menekan tombol "Terbitkan Tagihan Massal 1-Klik".</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Label RT / RW</label>
                  <input type="text" name="rt_rw_label" value="${esc(cfg.rt_rw_label || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Kelurahan / Kecamatan</label>
                  <input type="text" name="kelurahan" value="${esc(cfg.kelurahan || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Masjid / Musholla DKM</label>
                  <input type="text" name="mosque_name" value="${esc(cfg.mosque_name || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Ketua RT</label>
                  <input type="text" name="ketua_rt" value="${esc(cfg.ketua_rt || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Bendahara RT</label>
                  <input type="text" name="bendahara_rt" value="${esc(cfg.bendahara_rt || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Ketua DKM Masjid</label>
                  <input type="text" name="ketua_dkm" value="${esc(cfg.ketua_dkm || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Iuran Keamanan / Bln (Rp)</label>
                  <input type="number" name="security_fee" min="0" step="5000" value="${safeNum(cfg.security_fee, 75000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Iuran Sampah / Bln (Rp)</label>
                  <input type="number" name="trash_fee" min="0" step="5000" value="${safeNum(cfg.trash_fee, 35000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Iuran Kas RT / Bln (Rp)</label>
                  <input type="number" name="kas_fee" min="0" step="5000" value="${safeNum(cfg.kas_fee, 40000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tgl Jatuh Tempo Tiap Bulan</label>
                  <input type="number" name="due_day" min="1" max="28" value="${safeNum(cfg.due_day, 10)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div class="sm:col-span-2">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Footer WhatsApp</label>
                  <input type="text" name="wa_footer" value="${esc(cfg.wa_footer || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
              </div>
              <div class="flex justify-end pt-2 border-t border-slate-100">
                <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Pengaturan RT &amp; DKM</button>
              </div>
            </form>
            <div id="warga-shared-settings"></div>
          </div>
        `;
        const cfgForm = document.getElementById('warga-cfg-form');
        if (cfgForm) {
          cfgForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(cfgForm);
            global.API.updateTenant(freshTenant.id, (t) => {
              const td = ensureData(t);
              td.warga_config = {
                rt_rw_label: String(fd.get('rt_rw_label') || 'RT 05 / RW 02').trim(),
                kelurahan: String(fd.get('kelurahan') || '').trim(),
                mosque_name: String(fd.get('mosque_name') || 'Masjid Al-Ikhlas').trim(),
                ketua_rt: String(fd.get('ketua_rt') || '').trim(),
                bendahara_rt: String(fd.get('bendahara_rt') || '').trim(),
                ketua_dkm: String(fd.get('ketua_dkm') || '').trim(),
                security_fee: Math.max(0, safeNum(fd.get('security_fee'), 75000)),
                trash_fee: Math.max(0, safeNum(fd.get('trash_fee'), 35000)),
                kas_fee: Math.max(0, safeNum(fd.get('kas_fee'), 40000)),
                due_day: Math.max(1, Math.min(28, safeNum(fd.get('due_day'), 10))),
                wa_footer: String(fd.get('wa_footer') || '').trim(),
              };
            });
            global.UI.toast('Pengaturan RT/RW & DKM Masjid berhasil disimpan.', 'success');
            rerender();
          });
        }
        const sharedBox = document.getElementById('warga-shared-settings');
        if (sharedBox) {
          global.UI.renderSettingsView(sharedBox, freshTenant, { canEdit, onUpdate: rerender });
        }
        refreshIconsSafe();
        return;
      }

      // Common computed metrics
      const activeHouseholds = d.warga_households.filter((h) => h.is_active !== false && h.occupancy_status !== 'Kosong');
      const totalResidents = activeHouseholds.reduce((s, h) => s + safeNum(h.members_count, 1), 0);
      const thisMonthDues = d.warga_dues.filter((b) => b.period_month === currMonth());
      const paidThisMonth = thisMonthDues.filter((b) => b.status === 'Lunas');
      const unpaidAll = d.warga_dues.filter((b) => b.status !== 'Lunas');
      const unpaidTotalRp = unpaidAll.reduce((s, b) => s + safeNum(b.total_amount), 0);
      const collectedThisMonthRp = paidThisMonth.reduce((s, b) => s + safeNum(b.total_amount), 0);
      const dkmBalances = {};
      DKM_FUNDS.forEach((f) => { dkmBalances[f] = 0; });
      d.warga_dkm_tx.forEach((tx) => {
        const amt = safeNum(tx.amount);
        const key = dkmBalances[tx.fund_type] !== undefined ? tx.fund_type : DKM_FUNDS[0];
        dkmBalances[key] += tx.direction === 'Masuk' ? amt : -amt;
      });
      const totalDkmBalance = Object.values(dkmBalances).reduce((s, v) => s + v, 0);
      const pendingLetters = d.warga_letters.filter((l) => l.status === 'Menunggu');

      // 1. DASHBOARD
      if (activeTab === 'dashboard') {
        const payRatio = thisMonthDues.length > 0 ? Math.round((paidThisMonth.length / thisMonthDues.length) * 100) : 0;
        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Ringkasan Kas ${esc(cfg.rt_rw_label)} &amp; DKM ${esc(cfg.mosque_name)}</h1>
                <p class="text-xs text-slate-500 mt-0.5">${esc(cfg.kelurahan)} · Ketua RT: ${esc(cfg.ketua_rt)} · Bendahara: ${esc(cfg.bendahara_rt)}</p>
              </div>
              ${canEdit ? `
                <div class="flex flex-wrap gap-2">
                  <button type="button" id="warga-dash-gen-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Terbitkan Iuran ${esc(monthLabel(currMonth()))}
                  </button>
                  <button type="button" id="warga-dash-dkm-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                    <i data-lucide="heart-handshake" class="w-3.5 h-3.5"></i> Catat Infaq DKM
                  </button>
                  <button type="button" id="warga-dash-letter-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
                    <i data-lucide="file-plus" class="w-3.5 h-3.5"></i> Surat Pengantar
                  </button>
                </div>` : ''}
            </div>

            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs font-semibold text-slate-500">KK / Rumah Aktif</div>
                <div class="font-display font-extrabold text-2xl text-slate-900 mt-1">${activeHouseholds.length} <span class="text-xs font-normal text-slate-500">KK</span></div>
                <div class="text-[11px] text-emerald-700 mt-1">${totalResidents} jiwa terdaftar</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs font-semibold text-slate-500">Iuran Lunas (${esc(monthLabel(currMonth()))})</div>
                <div class="font-display font-extrabold text-2xl text-emerald-700 mt-1 font-mono">${rp(collectedThisMonthRp)}</div>
                <div class="text-[11px] text-slate-500 mt-1">${paidThisMonth.length}/${thisMonthDues.length} rumah (${payRatio}%)</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs font-semibold text-slate-500">Tunggakan Iuran</div>
                <div class="font-display font-extrabold text-2xl ${unpaidAll.length > 0 ? 'text-rose-600' : 'text-slate-900'} mt-1 font-mono">${rp(unpaidTotalRp)}</div>
                <div class="text-[11px] text-slate-500 mt-1">${unpaidAll.length} tagihan belum lunas</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs font-semibold text-slate-500">Total Saldo DKM Masjid</div>
                <div class="font-display font-extrabold text-2xl text-cyan-700 mt-1 font-mono">${rp(totalDkmBalance)}</div>
                <div class="text-[11px] text-slate-500 mt-1">${esc(cfg.mosque_name)} (4 Pos Dana)</div>
              </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5">
                <div class="flex items-center justify-between mb-3">
                  <div>
                    <h2 class="font-display font-bold text-sm text-slate-900">Tagihan Iuran Belum Lunas</h2>
                    <p class="text-xs text-slate-500">Kirim pengingat ke WA warga atau terima pembayaran tunai/QRIS 0%.</p>
                  </div>
                  <span class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold">${unpaidAll.length} Tagihan</span>
                </div>
                <div class="divide-y divide-slate-100">
                  ${unpaidAll.length === 0 ? `<div class="py-6 text-center text-xs text-emerald-700 font-semibold">Alhamdulillah, seluruh iuran warga bulan ini sudah lunas!</div>` : unpaidAll.slice(0, 6).map((b) => `
                    <div class="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <div class="font-bold text-slate-900">${esc(b.house_no)} · ${esc(b.head_name)}</div>
                        <div class="text-slate-500">${esc(monthLabel(b.period_month))} · Jatuh tempo ${esc(b.due_date)} · <strong class="font-mono text-slate-800">${rp(b.total_amount)}</strong></div>
                      </div>
                      <div class="flex items-center gap-1.5">
                        ${canEdit ? `<button type="button" data-dash-pay="${esc(b.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Bayar</button>` : ''}
                        <button type="button" data-dash-wa="${esc(b.id)}" class="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100">Tagih WA</button>
                      </div>
                    </div>`).join('')}
                </div>
              </div>

              <div class="lg:col-span-5 space-y-4">
                <div class="bg-white rounded-2xl border border-slate-200 p-5">
                  <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Saldo Pos Dana DKM ${esc(cfg.mosque_name)}</h2>
                  <div class="space-y-2.5 text-xs">
                    ${DKM_FUNDS.map((f) => `
                      <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                        <span class="font-semibold text-slate-700">${esc(f)}</span>
                        <span class="font-mono font-bold text-slate-900">${rp(dkmBalances[f])}</span>
                      </div>`).join('')}
                  </div>
                </div>
                <div class="bg-white rounded-2xl border border-slate-200 p-5">
                  <div class="flex items-center justify-between mb-2">
                    <h2 class="font-display font-bold text-sm text-slate-900">Surat Pengantar &amp; Agenda</h2>
                    <span class="text-[11px] font-semibold text-amber-700">${pendingLetters.length} Menunggu TTD</span>
                  </div>
                  <div class="space-y-2 text-xs">
                    ${d.warga_announcements.slice(0, 2).map((a) => `
                      <div class="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100">
                        <div class="font-bold text-emerald-900">${esc(a.title)}</div>
                        <div class="text-emerald-800 mt-0.5">${esc(a.event_date)} · ${esc(a.location)}</div>
                      </div>`).join('') || '<div class="text-slate-500">Belum ada pengumuman aktif.</div>'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
        const genBtn = document.getElementById('warga-dash-gen-btn');
        if (genBtn) genBtn.addEventListener('click', () => generateMonthlyDuesBatch(freshTenant, currMonth(), rerender));
        const dkmBtn = document.getElementById('warga-dash-dkm-btn');
        if (dkmBtn) dkmBtn.addEventListener('click', () => openDkmTxModal(freshTenant, 'Masuk', rerender));
        const ltBtn = document.getElementById('warga-dash-letter-btn');
        if (ltBtn) ltBtn.addEventListener('click', () => openNewLetterModal(freshTenant, rerender));
        container.querySelectorAll('[data-dash-pay]').forEach((btn) => {
          btn.addEventListener('click', () => openPayDuesModal(freshTenant, btn.getAttribute('data-dash-pay'), rerender));
        });
        container.querySelectorAll('[data-dash-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const b = d.warga_dues.find((x) => x.id === btn.getAttribute('data-dash-wa'));
            if (!b || !global.UI.openWaModal) return;
            global.UI.openWaModal({
              phone: b.phone || '',
              recipientName: `${b.head_name} (${b.house_no})`,
              title: `Pengingat Iuran ${monthLabel(b.period_month)}`,
              message: `Assalamu'alaikum Bapak/Ibu *${b.head_name}* (${b.house_no}), pengingat iuran bulanan *${cfg.rt_rw_label}* periode *${monthLabel(b.period_month)}* sebesar *${rp(b.total_amount)}* (Keamanan ${rp(b.security_fee)}, Sampah ${rp(b.trash_fee)}, Kas RT ${rp(b.kas_fee)}). Jatuh tempo: ${b.due_date}. ${cfg.wa_footer || ''}`,
            });
          });
        });
        refreshIconsSafe();
        return;
      }

      // 2. IURAN WARGA (IPL)
      if (activeTab === 'iuran') {
        const months = Array.from(new Set([currMonth()].concat(d.warga_dues.map((b) => b.period_month)))).sort().reverse();
        const q = String(VIEW_STATE.duesSearch || '').trim().toLowerCase();
        const filtered = d.warga_dues.filter((b) => {
          if (VIEW_STATE.duesMonth !== 'ALL' && b.period_month !== VIEW_STATE.duesMonth) return false;
          if (VIEW_STATE.duesFilter !== 'Semua' && b.status !== VIEW_STATE.duesFilter) return false;
          if (q && !(`${b.house_no} ${b.head_name} ${b.bill_no}`).toLowerCase().includes(q)) return false;
          return true;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Tagihan Iuran Warga (IPL / Keamanan / Sampah)</h1>
                <p class="text-xs text-slate-500 mt-0.5">Tarif standar per rumah: ${rp(safeNum(cfg.security_fee) + safeNum(cfg.trash_fee) + safeNum(cfg.kas_fee))}/bulan · QRIS 0% potongan.</p>
              </div>
              ${canEdit ? `
                <button type="button" id="warga-batch-dues-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Terbitkan Tagihan Massal (${esc(monthLabel(VIEW_STATE.duesMonth === 'ALL' ? currMonth() : VIEW_STATE.duesMonth))})
                </button>` : ''}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
              <select id="warga-dues-month" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
                <option value="ALL" ${VIEW_STATE.duesMonth === 'ALL' ? 'selected' : ''}>Semua Bulan</option>
                ${months.map((m) => `<option value="${esc(m)}" ${VIEW_STATE.duesMonth === m ? 'selected' : ''}>${esc(monthLabel(m))}</option>`).join('')}
              </select>
              <div class="inline-flex p-1 bg-slate-100 rounded-xl text-xs">
                ${['Semua', 'Belum Bayar', 'Lunas'].map((st) => `
                  <button type="button" data-dues-filter="${st}" class="px-3 py-1 rounded-lg font-semibold ${VIEW_STATE.duesFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}">${st}</button>`).join('')}
              </div>
              <input type="text" id="warga-dues-search" value="${esc(VIEW_STATE.duesSearch)}" placeholder="Cari blok / nama KK..." class="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-200 text-xs" />
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-3 text-left font-semibold">Rumah / Kepala Keluarga</th>
                      <th class="px-4 py-3 text-left font-semibold">Periode &amp; Tempo</th>
                      <th class="px-4 py-3 text-right font-semibold">Rincian (Keamanan / Sampah / Kas)</th>
                      <th class="px-4 py-3 text-right font-semibold">Total</th>
                      <th class="px-4 py-3 text-left font-semibold">Status</th>
                      <th class="px-4 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${filtered.length === 0 ? `<tr><td colspan="6" class="px-4 py-8 text-center text-slate-500">Belum ada data tagihan untuk filter ini.</td></tr>` : filtered.map((b) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="px-4 py-3">
                          <div class="font-bold text-slate-900">${esc(b.house_no)} · ${esc(b.head_name)}</div>
                          <div class="font-mono text-[10px] text-slate-400">${esc(b.bill_no)}</div>
                        </td>
                        <td class="px-4 py-3">
                          <div class="font-semibold text-slate-700">${esc(monthLabel(b.period_month))}</div>
                          <div class="text-[11px] text-slate-500">Tempo: ${esc(b.due_date)}</div>
                        </td>
                        <td class="px-4 py-3 text-right font-mono text-[11px] text-slate-600">${rp(b.security_fee)} / ${rp(b.trash_fee)} / ${rp(b.kas_fee)}</td>
                        <td class="px-4 py-3 text-right font-mono font-bold text-slate-900">${rp(b.total_amount)}</td>
                        <td class="px-4 py-3">
                          <span class="px-2 py-0.5 rounded-md font-bold ${b.status === 'Lunas' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">${esc(b.status)}</span>
                          ${b.status === 'Lunas' ? `<div class="text-[10px] text-slate-400 mt-0.5">${esc(b.payment_method)} · ${esc(b.paid_date)}</div>` : ''}
                        </td>
                        <td class="px-4 py-3 text-right">
                          <div class="inline-flex items-center gap-1.5">
                            ${b.status !== 'Lunas' && canEdit ? `<button type="button" data-pay-bill="${esc(b.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Bayar</button>` : ''}
                            ${b.status === 'Lunas' ? `<button type="button" data-print-bill="${esc(b.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50">Kwitansi</button>` : `<button type="button" data-wa-bill="${esc(b.id)}" class="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100">WA</button>`}
                          </div>
                        </td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
        const batchBtn = document.getElementById('warga-batch-dues-btn');
        if (batchBtn) {
          batchBtn.addEventListener('click', () => {
            const pm = VIEW_STATE.duesMonth === 'ALL' ? currMonth() : VIEW_STATE.duesMonth;
            generateMonthlyDuesBatch(freshTenant, pm, rerender);
          });
        }
        const mSel = document.getElementById('warga-dues-month');
        if (mSel) mSel.addEventListener('change', () => { VIEW_STATE.duesMonth = mSel.value; this.render(container, freshTenant, opts); });
        const sInp = document.getElementById('warga-dues-search');
        if (sInp) sInp.addEventListener('input', () => { VIEW_STATE.duesSearch = sInp.value; this.render(container, freshTenant, opts); });
        container.querySelectorAll('[data-dues-filter]').forEach((btn) => {
          btn.addEventListener('click', () => { VIEW_STATE.duesFilter = btn.getAttribute('data-dues-filter'); this.render(container, freshTenant, opts); });
        });
        container.querySelectorAll('[data-pay-bill]').forEach((btn) => {
          btn.addEventListener('click', () => openPayDuesModal(freshTenant, btn.getAttribute('data-pay-bill'), rerender));
        });
        container.querySelectorAll('[data-print-bill]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const b = d.warga_dues.find((x) => x.id === btn.getAttribute('data-print-bill'));
            if (b) openDuesReceipt(freshTenant, b);
          });
        });
        container.querySelectorAll('[data-wa-bill]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const b = d.warga_dues.find((x) => x.id === btn.getAttribute('data-wa-bill'));
            if (!b || !global.UI.openWaModal) return;
            global.UI.openWaModal({
              phone: b.phone || '',
              recipientName: `${b.head_name} (${b.house_no})`,
              title: `Tagihan Iuran ${monthLabel(b.period_month)}`,
              message: `Assalamu'alaikum Bapak/Ibu *${b.head_name}* (${b.house_no}), tagihan iuran *${cfg.rt_rw_label}* bulan *${monthLabel(b.period_month)}* sebesar *${rp(b.total_amount)}* (jatuh tempo ${b.due_date}). ${cfg.wa_footer || ''}`,
            });
          });
        });
        refreshIconsSafe();
        return;
      }

      // 3. DATA KK & RUMAH WARGA
      if (activeTab === 'warga') {
        const q = String(VIEW_STATE.houseSearch || '').trim().toLowerCase();
        const filtered = d.warga_households.filter((h) => {
          if (VIEW_STATE.houseFilter !== 'Semua' && h.occupancy_status !== VIEW_STATE.houseFilter) return false;
          if (q && !(`${h.house_no} ${h.head_name} ${h.kk_no || ''} ${h.phone || ''}`).toLowerCase().includes(q)) return false;
          return true;
        });
        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Buku Induk KK, Rumah &amp; Warga (${esc(cfg.rt_rw_label)})</h1>
                <p class="text-xs text-slate-500 mt-0.5">${activeHouseholds.length} rumah berpenghuni aktif · ${totalResidents} jiwa.</p>
              </div>
              ${canEdit ? `<button type="button" id="warga-add-hh-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="user-plus" class="w-3.5 h-3.5"></i> Tambah KK / Rumah</button>` : ''}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
              <div class="inline-flex p-1 bg-slate-100 rounded-xl text-xs">
                ${['Semua', 'Pemilik', 'Kontrak', 'Kosong'].map((st) => `
                  <button type="button" data-hh-filter="${st}" class="px-3 py-1 rounded-lg font-semibold ${VIEW_STATE.houseFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}">${st}</button>`).join('')}
              </div>
              <input type="text" id="warga-hh-search" value="${esc(VIEW_STATE.houseSearch)}" placeholder="Cari no. rumah, nama KK, no. WA..." class="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 text-xs" />
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-3 text-left font-semibold">Blok / Rumah</th>
                      <th class="px-4 py-3 text-left font-semibold">Kepala Keluarga &amp; No. KK</th>
                      <th class="px-4 py-3 text-left font-semibold">Hunian</th>
                      <th class="px-4 py-3 text-center font-semibold">Jiwa</th>
                      <th class="px-4 py-3 text-left font-semibold">WhatsApp &amp; Catatan</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${filtered.map((h) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="px-4 py-3 font-mono font-bold text-emerald-700">${esc(h.house_no)}</td>
                        <td class="px-4 py-3">
                          <div class="font-bold text-slate-900">${esc(h.head_name)}</div>
                          <div class="font-mono text-[10px] text-slate-400">KK: ${esc(h.kk_no || '-')}</div>
                        </td>
                        <td class="px-4 py-3"><span class="px-2 py-0.5 rounded-md font-semibold ${h.occupancy_status === 'Pemilik' ? 'bg-emerald-50 text-emerald-700' : h.occupancy_status === 'Kontrak' ? 'bg-cyan-50 text-cyan-700' : 'bg-slate-100 text-slate-600'}">${esc(h.occupancy_status)}</span></td>
                        <td class="px-4 py-3 text-center font-mono font-semibold">${safeNum(h.members_count, 0)}</td>
                        <td class="px-4 py-3">
                          <div class="font-mono text-slate-700">${esc(h.phone || '-')}</div>
                          <div class="text-[11px] text-slate-500">${esc(h.notes || '')}</div>
                        </td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
        const addBtn = document.getElementById('warga-add-hh-btn');
        if (addBtn) addBtn.addEventListener('click', () => openNewHouseholdModal(freshTenant, rerender));
        const sInp = document.getElementById('warga-hh-search');
        if (sInp) sInp.addEventListener('input', () => { VIEW_STATE.houseSearch = sInp.value; this.render(container, freshTenant, opts); });
        container.querySelectorAll('[data-hh-filter]').forEach((btn) => {
          btn.addEventListener('click', () => { VIEW_STATE.houseFilter = btn.getAttribute('data-hh-filter'); this.render(container, freshTenant, opts); });
        });
        refreshIconsSafe();
        return;
      }

      // 4. SURAT PENGANTAR RT/RW & PENGUMUMAN
      if (activeTab === 'surat') {
        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Surat Pengantar RT/RW &amp; Pengumuman Warga</h1>
                <p class="text-xs text-slate-500 mt-0.5">Terbitkan surat pengantar resmi A4 dengan penomoran otomatis &amp; bagikan agenda ke WA.</p>
              </div>
              ${canEdit ? `
                <div class="flex gap-2">
                  <button type="button" id="warga-new-letter-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="file-plus" class="w-3.5 h-3.5"></i> Buat Surat Pengantar</button>
                  <button type="button" id="warga-new-ann-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"><i data-lucide="megaphone" class="w-3.5 h-3.5"></i> Tambah Pengumuman</button>
                </div>` : ''}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-100 font-display font-bold text-sm text-slate-900">Arsip &amp; Pengajuan Surat Pengantar</div>
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-2.5 text-left font-semibold">Nomor &amp; Tanggal</th>
                      <th class="px-4 py-2.5 text-left font-semibold">Warga Pemohon</th>
                      <th class="px-4 py-2.5 text-left font-semibold">Jenis &amp; Keperluan</th>
                      <th class="px-4 py-2.5 text-left font-semibold">Status</th>
                      <th class="px-4 py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${d.warga_letters.map((lt) => `
                      <tr>
                        <td class="px-4 py-3 font-mono"><div class="font-bold text-slate-900">${esc(lt.letter_no)}</div><div class="text-[10px] text-slate-400">${esc(lt.issue_date)}</div></td>
                        <td class="px-4 py-3"><div class="font-bold text-slate-900">${esc(lt.resident_name)} (${esc(lt.house_no)})</div><div class="font-mono text-[10px] text-slate-500">NIK: ${esc(lt.nik || '-')}</div></td>
                        <td class="px-4 py-3"><div class="font-semibold text-slate-800">${esc(lt.letter_type)}</div><div class="text-slate-500">${esc(lt.purpose)}</div></td>
                        <td class="px-4 py-3"><span class="px-2 py-0.5 rounded-md font-bold ${lt.status === 'Disetujui' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}">${esc(lt.status)}</span></td>
                        <td class="px-4 py-3 text-right">
                          <div class="inline-flex gap-1.5">
                            ${lt.status === 'Menunggu' && canEdit ? `<button type="button" data-approve-lt="${esc(lt.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold">Setujui</button>` : ''}
                            <button type="button" data-print-lt="${esc(lt.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50">Cetak A4</button>
                          </div>
                        </td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div class="font-display font-bold text-sm text-slate-900">Papan Pengumuman &amp; Agenda Lingkungan</div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                ${d.warga_announcements.map((a) => `
                  <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3">
                    <div>
                      <div class="flex items-center justify-between gap-2 text-[11px] font-bold text-emerald-700">
                        <span>${esc(a.category)}</span>
                        <span class="font-mono text-slate-500">${esc(a.event_date)}</span>
                      </div>
                      <div class="font-display font-bold text-sm text-slate-900 mt-1">${esc(a.title)}</div>
                      <p class="text-xs text-slate-600 mt-1">${esc(a.content)}</p>
                      <div class="text-[11px] text-slate-500 mt-1.5">Lokasi: ${esc(a.location)}</div>
                    </div>
                    <button type="button" data-share-ann="${esc(a.id)}" class="self-start px-3 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-700 text-xs font-semibold hover:bg-emerald-50">Bagikan ke Grup WA</button>
                  </div>`).join('')}
              </div>
            </div>
          </div>
        `;
        const ltBtn = document.getElementById('warga-new-letter-btn');
        if (ltBtn) ltBtn.addEventListener('click', () => openNewLetterModal(freshTenant, rerender));
        const annBtn = document.getElementById('warga-new-ann-btn');
        if (annBtn) annBtn.addEventListener('click', () => openNewAnnouncementModal(freshTenant, rerender));
        container.querySelectorAll('[data-approve-lt]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-approve-lt');
            global.API.updateTenant(freshTenant.id, (t) => {
              const target = ensureData(t).warga_letters.find((x) => x.id === id);
              if (target) target.status = 'Disetujui';
            });
            global.UI.toast('Surat pengantar disetujui & siap dicetak.', 'success');
            rerender();
          });
        });
        container.querySelectorAll('[data-print-lt]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const lt = d.warga_letters.find((x) => x.id === btn.getAttribute('data-print-lt'));
            if (lt) openLetterPrintA4(freshTenant, lt);
          });
        });
        container.querySelectorAll('[data-share-ann]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const a = d.warga_announcements.find((x) => x.id === btn.getAttribute('data-share-ann'));
            if (!a || !global.UI.openWaModal) return;
            global.UI.openWaModal({
              phone: '',
              recipientName: `Grup WA ${cfg.rt_rw_label}`,
              title: `Bagikan Pengumuman: ${a.title}`,
              message: `*PENGUMUMAN ${cfg.rt_rw_label.toUpperCase()} — ${a.category.toUpperCase()}*\n\n*${a.title}*\nTanggal: ${a.event_date}\nLokasi: ${a.location}\n\n${a.content}\n\nTerima kasih,\nPengurus ${tenant.name}`,
            });
          });
        });
        refreshIconsSafe();
        return;
      }

      // 5. KAS DKM MASJID
      if (activeTab === 'dkm') {
        const filteredTx = d.warga_dkm_tx.filter((tx) => VIEW_STATE.dkmFilter === 'Semua' || tx.fund_type === VIEW_STATE.dkmFilter);
        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Kas DKM ${esc(cfg.mosque_name)} — Infaq, Zakat &amp; Qurban</h1>
                <p class="text-xs text-slate-500 mt-0.5">Ketua DKM: ${esc(cfg.ketua_dkm)} · Saldo terpisah per amanah pos dana &amp; transparan bagi jamaah.</p>
              </div>
              ${canEdit ? `
                <div class="flex gap-2">
                  <button type="button" id="warga-dkm-in-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="plus-circle" class="w-3.5 h-3.5"></i> Terima Infaq / Zakat</button>
                  <button type="button" id="warga-dkm-out-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"><i data-lucide="minus-circle" class="w-3.5 h-3.5"></i> Catat Pengeluaran DKM</button>
                </div>` : ''}
            </div>

            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              ${DKM_FUNDS.map((f) => `
                <div class="bg-white rounded-2xl border border-slate-200 p-4">
                  <div class="text-xs font-semibold text-slate-500">${esc(f)}</div>
                  <div class="font-display font-extrabold text-xl text-slate-900 mt-1 font-mono">${rp(dkmBalances[f])}</div>
                </div>`).join('')}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-2">
              ${['Semua'].concat(DKM_FUNDS).map((f) => `
                <button type="button" data-dkm-filter="${esc(f)}" class="px-3 py-1.5 rounded-xl text-xs font-semibold ${VIEW_STATE.dkmFilter === f ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">${esc(f)}</button>`).join('')}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-3 text-left font-semibold">Tanggal &amp; Bukti</th>
                      <th class="px-4 py-3 text-left font-semibold">Pos Dana &amp; Kategori</th>
                      <th class="px-4 py-3 text-left font-semibold">Donatur / Penerima</th>
                      <th class="px-4 py-3 text-right font-semibold">Nominal</th>
                      <th class="px-4 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${filteredTx.map((tx) => `
                      <tr>
                        <td class="px-4 py-3 font-mono"><div class="text-slate-900">${esc(tx.tx_date)}</div><div class="text-[10px] text-slate-400">${esc(tx.tx_no)}</div></td>
                        <td class="px-4 py-3"><div class="font-bold text-slate-900">${esc(tx.category)}</div><div class="text-[11px] text-slate-500">${esc(tx.fund_type)} · ${esc(tx.payment_method || 'Tunai')}</div></td>
                        <td class="px-4 py-3"><div class="font-semibold text-slate-800">${esc(tx.donor_or_payee)}</div><div class="text-[11px] text-slate-500">${esc(tx.notes || '')}</div></td>
                        <td class="px-4 py-3 text-right font-mono font-bold ${tx.direction === 'Masuk' ? 'text-emerald-700' : 'text-rose-600'}">${tx.direction === 'Masuk' ? '+' : '-'}${rp(tx.amount)}</td>
                        <td class="px-4 py-3 text-right"><button type="button" data-print-dkm="${esc(tx.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50">Bukti</button></td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
        const inBtn = document.getElementById('warga-dkm-in-btn');
        if (inBtn) inBtn.addEventListener('click', () => openDkmTxModal(freshTenant, 'Masuk', rerender));
        const outBtn = document.getElementById('warga-dkm-out-btn');
        if (outBtn) outBtn.addEventListener('click', () => openDkmTxModal(freshTenant, 'Keluar', rerender));
        container.querySelectorAll('[data-dkm-filter]').forEach((btn) => {
          btn.addEventListener('click', () => { VIEW_STATE.dkmFilter = btn.getAttribute('data-dkm-filter'); this.render(container, freshTenant, opts); });
        });
        container.querySelectorAll('[data-print-dkm]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tx = d.warga_dkm_tx.find((x) => x.id === btn.getAttribute('data-print-dkm'));
            if (tx) openDkmReceipt(freshTenant, tx);
          });
        });
        refreshIconsSafe();
        return;
      }

      // 6. PORTAL TRANSPARANSI WARGA (DEFAULT TAB FOR 'warga' ROLE)
      const qLower = String(VIEW_STATE.portalQuery || '').trim().toLowerCase();
      const foundHh =
        d.warga_households.find(
          (h) =>
            String(h.house_no || '').toLowerCase() === qLower ||
            String(h.head_name || '').toLowerCase().includes(qLower) ||
            String(h.phone || '').includes(qLower)
        ) || d.warga_households[0];

      const hhBills = foundHh ? d.warga_dues.filter((b) => b.household_id === foundHh.id) : [];
      const cfAll = Array.isArray(freshTenant.cashflow) ? freshTenant.cashflow : [];
      const totalCfIn = cfAll.filter((c) => c.type === 'in').reduce((s, c) => s + safeNum(c.amount), 0);
      const totalCfOut = cfAll.filter((c) => c.type === 'out').reduce((s, c) => s + safeNum(c.amount), 0);
      const netBalance = totalCfIn - totalCfOut;

      container.innerHTML = `
        <div class="space-y-5 max-w-4xl mx-auto">
          <div class="bg-white rounded-2xl border border-slate-200 p-5">
            <h1 class="font-display font-extrabold text-xl text-slate-900">Portal Transparansi Warga — ${esc(freshTenant.name)}</h1>
            <p class="text-xs text-slate-500 mt-0.5">Masukkan Nomor Rumah / Blok (mis. <strong>A-01</strong>) untuk cek status iuran bulanan, bayar via QRIS 0%, dan pantau saldo Kas RT &amp; DKM Masjid.</p>
            <form id="warga-portal-form" class="mt-3.5 flex gap-2">
              <input type="text" id="warga-portal-input" value="${esc(VIEW_STATE.portalQuery)}" placeholder="Masukkan No. Rumah (contoh: A-01)" class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono uppercase" />
              <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Cek Iuran</button>
            </form>
          </div>

          ${foundHh ? `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div class="font-mono text-xs font-bold text-emerald-700">RUMAH ${esc(foundHh.house_no)} · ${esc(cfg.rt_rw_label)}</div>
                  <div class="font-display font-extrabold text-lg text-slate-900">${esc(foundHh.head_name)}</div>
                </div>
                <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">${esc(foundHh.occupancy_status)} · ${safeNum(foundHh.members_count, 1)} Jiwa</span>
              </div>
              <div class="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden text-xs">
                ${hhBills.length === 0 ? `<div class="p-4 text-slate-500">Belum ada tagihan iuran untuk rumah ini.</div>` : hhBills.slice(0, 6).map((b) => `
                  <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div class="font-bold text-slate-900">Iuran ${esc(monthLabel(b.period_month))} <span class="font-mono text-slate-500 font-normal">(${esc(b.bill_no)})</span></div>
                      <div class="text-slate-500">Keamanan ${rp(b.security_fee)} · Sampah ${rp(b.trash_fee)} · Kas RT ${rp(b.kas_fee)}</div>
                    </div>
                    <div class="flex items-center gap-2">
                      <span class="font-mono font-bold text-slate-900">${rp(b.total_amount)}</span>
                      ${b.status === 'Lunas'
                        ? `<span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold">Lunas</span>`
                        : `<button type="button" data-portal-qris-bill="${esc(b.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Bayar QRIS 0%</button>`}
                    </div>
                  </div>`).join('')}
              </div>
            </div>` : ''}

          <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">Papan Transparansi Kas RT &amp; DKM ${esc(cfg.mosque_name)}</h2>
                <p class="text-xs text-slate-500">Laporan pemasukan &amp; pengeluaran terbuka secara real-time untuk seluruh warga.</p>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-100"><div class="text-emerald-700 font-semibold">Total Pemasukan</div><div class="font-mono font-extrabold text-lg text-emerald-900 mt-0.5">${rp(totalCfIn)}</div></div>
              <div class="p-3.5 rounded-xl bg-rose-50 border border-rose-100"><div class="text-rose-700 font-semibold">Total Pengeluaran</div><div class="font-mono font-extrabold text-lg text-rose-900 mt-0.5">${rp(totalCfOut)}</div></div>
              <div class="p-3.5 rounded-xl bg-slate-900 text-white"><div class="text-slate-300 font-semibold">Saldo Kas Gabungan</div><div class="font-mono font-extrabold text-lg text-emerald-400 mt-0.5">${rp(netBalance)}</div></div>
            </div>

            <div class="p-4 rounded-xl bg-cyan-50/70 border border-cyan-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="text-xs font-bold text-cyan-950">Kotak Infaq Digital DKM ${esc(cfg.mosque_name)} (QRIS 0%)</div>
                <div class="text-xs text-cyan-800 mt-0.5">Salurkan infaq Jumat, pembangunan masjid, atau santunan yatim langsung ke rekening DKM tanpa potongan.</div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                ${[25000, 50000, 100000, 250000].map((amt) => `
                  <button type="button" data-infaq-amt="${amt}" class="px-3 py-1.5 rounded-lg bg-cyan-700 text-white text-xs font-mono font-bold hover:bg-cyan-800">${rp(amt)}</button>`).join('')}
              </div>
            </div>

            <div class="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden text-xs">
              ${cfAll.slice(0, 6).map((c) => `
                <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div><span class="font-semibold text-slate-800">${esc(c.category)}</span> <span class="text-slate-500">· ${esc(c.desc)}</span></div>
                  <span class="font-mono font-bold ${c.type === 'in' ? 'text-emerald-700' : 'text-rose-600'}">${c.type === 'in' ? '+' : '-'}${rp(c.amount)}</span>
                </div>`).join('')}
            </div>
          </div>
        </div>
      `;
      const pForm = document.getElementById('warga-portal-form');
      if (pForm) {
        pForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const inp = document.getElementById('warga-portal-input');
          VIEW_STATE.portalQuery = inp ? inp.value : '';
          this.render(container, freshTenant, opts);
        });
      }
      container.querySelectorAll('[data-portal-qris-bill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = d.warga_dues.find((x) => x.id === btn.getAttribute('data-portal-qris-bill'));
          if (!b || !global.UI.openQrisModal) return;
          global.UI.openQrisModal({
            tenant: freshTenant,
            amount: safeNum(b.total_amount),
            title: `Iuran ${monthLabel(b.period_month)} — ${b.house_no}`,
            subtitle: `${b.head_name} · QRIS Dinamis 0%`,
            confirmLabel: 'Konfirmasi via WA Bendahara',
            onConfirm: () => {
              global.UI.openWaModal({
                phone: (freshTenant.settings && freshTenant.settings.admin_wa) || '',
                recipientName: `Bendahara ${cfg.rt_rw_label}`,
                title: 'Konfirmasi Pembayaran Iuran QRIS',
                message: `Assalamu'alaikum Ibu/Bpk Bendahara *${freshTenant.name}*, saya *${b.head_name}* (${b.house_no}) telah membayar iuran *${monthLabel(b.period_month)}* sebesar *${rp(b.total_amount)}* (${b.bill_no}) via QRIS. Mohon diverifikasi. Terima kasih!`,
              });
            },
          });
        });
      });
      container.querySelectorAll('[data-infaq-amt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const amt = safeNum(btn.getAttribute('data-infaq-amt'), 50000);
          if (!global.UI.openQrisModal) return;
          global.UI.openQrisModal({
            tenant: freshTenant,
            amount: amt,
            title: `Infaq Digital DKM ${cfg.mosque_name}`,
            subtitle: '100% langsung masuk rekening DKM · QRIS 0% potongan',
            confirmLabel: 'Konfirmasi ke DKM via WA',
            onConfirm: () => {
              global.UI.openWaModal({
                phone: (freshTenant.settings && freshTenant.settings.admin_wa) || '',
                recipientName: `DKM ${cfg.mosque_name}`,
                title: 'Konfirmasi Infaq Digital',
                message: `Assalamu'alaikum Pengurus DKM *${cfg.mosque_name}*, saya telah menyalurkan infaq sebesar *${rp(amt)}* melalui QRIS Masjid. Semoga bermanfaat untuk kemakmuran masjid.`,
              });
            },
          });
        });
      });
      refreshIconsSafe();
    },
  };

  global.AppWarga = AppWarga;
})(window);
