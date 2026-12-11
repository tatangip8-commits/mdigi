/* ==========================================================================
   mdigi.my.id — app-klinik.js
   Modul Lengkap mdigi Klinik & Bidan (app_type: 'klinik')
   Fitur: Dashboard Klinik & Praktek Dokter/Bidan (Pendapatan Bulan Ini,
          Kunjungan Hari Ini, Antrean Aktif, Belum Lunas, Chart.js per Poli),
          Antrean & Pemeriksaan (Pendaftaran Pasien Baru/Lama, Poli Umum,
          KIA / Kebidanan, KB & Imunisasi, Catat Rekam Medis Ringan SOAP + TTV,
          Jadwal Kontrol Berikutnya, Kasir Tindakan + Obat, QRIS Dinamis 0%,
          Auto masuk Arus Kas BKU, Cetak Kwitansi 58mm & Ringkasan Medis A5),
          Database Pasien & Riwayat RM + Pengingat Kontrol WA 1-Klik,
          serta Daftar Tarif Tindakan, Konsultasi & Obat Klinik.
   ========================================================================== */

(function (global) {
  'use strict';

  const KLINIK_POLIS = [
    'Poli Umum / Dokter',
    'KIA & Kehamilan (Bidan)',
    'KB & Kesehatan Ibu',
    'Imunisasi & Anak',
    'Cek Lab Ringan',
  ];

  const VISIT_STATUSES = ['Menunggu', 'Diperiksa', 'Menunggu Bayar', 'Selesai'];

  // Kamus ICD-10 Indonesia / Klinik Pratama, Dokter Umum, KIA & Bidan (65+ diagnosa paling sering)
  const ICD10_COMMON_LIST = [
    { code: 'J06.9', name: 'ISPA Akut (Infeksi Saluran Pernapasan Atas)', cat: 'Respirasi' },
    { code: 'J00', name: 'Nasofaringitis Akut (Common Cold / Pilek)', cat: 'Respirasi' },
    { code: 'J02.9', name: 'Faringitis Akut (Radang Tenggorokan)', cat: 'Respirasi' },
    { code: 'J03.9', name: 'Tonsilitis Akut (Radang Amandel)', cat: 'Respirasi' },
    { code: 'J20.9', name: 'Bronkitis Akut', cat: 'Respirasi' },
    { code: 'J45.9', name: 'Asma Bronkial', cat: 'Respirasi' },
    { code: 'J18.9', name: 'Pneumonia', cat: 'Respirasi' },
    { code: 'J30.4', name: 'Rinitis Alergi', cat: 'Respirasi' },
    { code: 'A09', name: 'Diare & Gastroenteritis Akut (GEA)', cat: 'Infeksi & Cerna' },
    { code: 'A01.0', name: 'Demam Tifoid (Tipes)', cat: 'Infeksi' },
    { code: 'A90', name: 'Demam Dengue (DF)', cat: 'Infeksi' },
    { code: 'A91', name: 'Demam Berdarah Dengue (DBD)', cat: 'Infeksi' },
    { code: 'B34.9', name: 'Infeksi Virus Tidak Spesifik (Febris Viral)', cat: 'Infeksi' },
    { code: 'A15.0', name: 'Tuberkulosis Paru (TB Paru)', cat: 'Infeksi' },
    { code: 'B01.9', name: 'Varisela (Cacar Air)', cat: 'Infeksi' },
    { code: 'B02.9', name: 'Herpes Zoster', cat: 'Infeksi' },
    { code: 'B35.9', name: 'Dermatofitosis (Infeksi Jamur Kulit / Kurap)', cat: 'Kulit' },
    { code: 'B86', name: 'Skabies (Kudis)', cat: 'Kulit' },
    { code: 'K29.7', name: 'Gastritis (Radang Lambung / Maag)', cat: 'Pencernaan' },
    { code: 'K30', name: 'Dispepsia Fungsional', cat: 'Pencernaan' },
    { code: 'K21.9', name: 'GERD (Refluks Asam Lambung)', cat: 'Pencernaan' },
    { code: 'K59.0', name: 'Konstipasi (Sembelit)', cat: 'Pencernaan' },
    { code: 'K64.9', name: 'Hemoroid (Wasir / Ambeien)', cat: 'Pencernaan' },
    { code: 'K12.0', name: 'Stomatitis Aftosa (Sariawan)', cat: 'Mulut & Gigi' },
    { code: 'K02.9', name: 'Karies Gigi', cat: 'Mulut & Gigi' },
    { code: 'K04.0', name: 'Pulpitis (Radang Saraf Gigi)', cat: 'Mulut & Gigi' },
    { code: 'I10', name: 'Hipertensi Esensial (Darah Tinggi)', cat: 'Kardiovaskular' },
    { code: 'I95.9', name: 'Hipotensi (Darah Rendah)', cat: 'Kardiovaskular' },
    { code: 'E11.9', name: 'Diabetes Melitus Tipe 2 Tanpa Komplikasi', cat: 'Metabolik' },
    { code: 'E78.0', name: 'Hiperkolesterolemia (Kolesterol Tinggi)', cat: 'Metabolik' },
    { code: 'E79.0', name: 'Hiperurisemia (Asam Urat Tinggi)', cat: 'Metabolik' },
    { code: 'M10.9', name: 'Artritis Gout (Radang Sendi Asam Urat)', cat: 'Muskuloskeletal' },
    { code: 'M79.1', name: 'Mialgia (Nyeri Otot / Pegal)', cat: 'Muskuloskeletal' },
    { code: 'M54.5', name: 'Low Back Pain / LBP (Nyeri Punggung Bawah)', cat: 'Muskuloskeletal' },
    { code: 'M19.9', name: 'Osteoartritis (Pengapuran Sendi)', cat: 'Muskuloskeletal' },
    { code: 'G43.9', name: 'Migrain', cat: 'Saraf' },
    { code: 'G44.2', name: 'Tension-Type Headache (Sakit Kepala Tegang)', cat: 'Saraf' },
    { code: 'H81.1', name: 'Vertigo (BPPV / Pusing Berputar)', cat: 'Saraf & THT' },
    { code: 'H10.9', name: 'Konjungtivitis (Radang Mata Merah)', cat: 'Mata' },
    { code: 'H00.0', name: 'Hordeolum (Bintitan)', cat: 'Mata' },
    { code: 'H66.9', name: 'Otitis Media (Infeksi Telinga Tengah)', cat: 'THT' },
    { code: 'H60.9', name: 'Otitis Eksterna (Infeksi Liang Telinga)', cat: 'THT' },
    { code: 'L23.9', name: 'Dermatitis Kontak Alergi', cat: 'Kulit' },
    { code: 'L30.9', name: 'Dermatitis / Eksim Tidak Spesifik', cat: 'Kulit' },
    { code: 'L50.9', name: 'Urtikaria (Biduran / Kaligata)', cat: 'Kulit' },
    { code: 'L02.9', name: 'Abses Kulit / Furunkel (Bisul)', cat: 'Kulit' },
    { code: 'N39.0', name: 'Infeksi Saluran Kemih (ISK)', cat: 'Urologi' },
    { code: 'N76.0', name: 'Vaginitis Akut / Keputihan Patologis', cat: 'KIA & Kebidanan' },
    { code: 'N94.6', name: 'Dismenore (Nyeri Haid)', cat: 'KIA & Kebidanan' },
    { code: 'D64.9', name: 'Anemia Tidak Spesifik', cat: 'Hematologi' },
    { code: 'R50.9', name: 'Febris / Demam Belum Diketahui Penyebabnya', cat: 'Gejala Umum' },
    { code: 'R51', name: 'Sefalgia (Sakit Kepala)', cat: 'Gejala Umum' },
    { code: 'R10.4', name: 'Nyeri Abdomen / Sakit Perut', cat: 'Gejala Umum' },
    { code: 'R11', name: 'Mual dan Muntah (Nausea / Vomiting)', cat: 'Gejala Umum' },
    { code: 'R05', name: 'Batuk (Tussis)', cat: 'Gejala Umum' },
    { code: 'T14.0', name: 'Luka Lecet / Vulnus Excoriatum', cat: 'Trauma / Bedah Minor' },
    { code: 'T14.1', name: 'Luka Terbuka / Robek (Vulnus Laceratum)', cat: 'Trauma / Bedah Minor' },
    { code: 'T30.0', name: 'Luka Bakar Ringan (Combustio)', cat: 'Trauma / Bedah Minor' },
    { code: 'Z34.9', name: 'Pemeriksaan Kehamilan Normal (ANC Rutin)', cat: 'KIA & Kebidanan' },
    { code: 'O21.0', name: 'Hiperemesis Gravidarum Ringan (Mual Hamil)', cat: 'KIA & Kebidanan' },
    { code: 'O80', name: 'Persalinan Normal Spontan', cat: 'KIA & Kebidanan' },
    { code: 'Z39.2', name: 'Kontrol Masa Nifas Rutin (PNC)', cat: 'KIA & Kebidanan' },
    { code: 'Z30.9', name: 'Layanan KB / Kontrasepsi (Suntik / Pil / IUD)', cat: 'KIA & Kebidanan' },
    { code: 'Z26.9', name: 'Imunisasi Dasar / Vaksinasi Anak', cat: 'KIA & Anak' },
    { code: 'Z00.0', name: 'Pemeriksaan Kesehatan Umum (Medical Check-Up)', cat: 'Preventif' },
  ];

  function safeNonNegInt(val, maxVal) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const rounded = Math.round(n);
    return typeof maxVal === 'number' ? Math.min(maxVal, rounded) : rounded;
  }

  function buildKlinikReceiptHtml(tenant, visit) {
    const items = visit.items || [];
    const safeLogo = sanitizeLogoUrl(tenant.settings.logo);
    const isPaid = visit.payment_status === 'lunas';

    const html58 = `
      <div class="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
        ${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="Logo" class="w-10 h-10 object-contain mx-auto mb-1" />` : ''}
        <div class="font-bold text-xs">${escapeHtml(tenant.name)}</div>
        <div class="text-[10px] text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
        <div class="text-[10px] text-slate-500">WA: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
      </div>
      <div class="text-center font-bold text-[11px] mb-2">KWITANSI PEMERIKSAAN</div>
      <div class="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between"><span>No. Antrean</span><span class="font-bold">${escapeHtml(visit.queue_no)}</span></div>
        <div class="flex justify-between"><span>Tanggal</span><span>${formatDateID(visit.date)}</span></div>
        <div class="flex justify-between"><span>Pasien</span><span class="font-bold">${escapeHtml(visit.patient_name)}</span></div>
        <div class="flex justify-between"><span>No. RM</span><span>${escapeHtml(visit.patient_rm || '-')}</span></div>
        <div class="flex justify-between"><span>Poli</span><span>${escapeHtml(visit.poli)}</span></div>
        <div class="flex justify-between"><span>Pemeriksa</span><span>${escapeHtml(visit.practitioner || '-')}</span></div>
      </div>
      <div class="space-y-1.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        ${items
          .map(
            (it) => `
          <div class="flex justify-between gap-2">
            <span>${escapeHtml(it.name)} ×${it.qty}</span>
            <span class="font-semibold">${formatRp(it.qty * it.price)}</span>
          </div>`
          )
          .join('')}
      </div>
      <div class="space-y-1 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
        <div class="flex justify-between font-bold text-xs"><span>TOTAL</span><span>${formatRp(visit.total)}</span></div>
        <div class="flex justify-between font-bold ${isPaid ? 'text-emerald-700' : 'text-amber-700'}">
          <span>Status</span>
          <span>${isPaid ? `LUNAS (${escapeHtml(visit.payment_method || '-')})` : 'BELUM LUNAS'}</span>
        </div>
        ${visit.next_control ? `<div class="flex justify-between text-cyan-700 font-semibold"><span>Jadwal Kontrol</span><span>${formatDateID(visit.next_control)}</span></div>` : ''}
      </div>
      <div class="text-center text-[10px] text-slate-600">
        <div>Semoga sehat selalu. Bawa kartu/No. RM saat kontrol kembali.</div>
        <div class="text-[9px] text-slate-400 mt-1">mdigi.my.id · mdigi Klinik &amp; Bidan</div>
      </div>
    `;

    const htmlA5 = `
      <div class="space-y-4">
        <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
          <div class="flex items-center gap-3">
            ${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="Logo" class="w-12 h-12 object-contain" />` : ''}
            <div>
              <div class="font-display font-bold text-lg text-slate-900">${escapeHtml(tenant.name)}</div>
              <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
              <div class="text-xs text-slate-500">WA Klinik: +${escapeHtml(tenant.settings.admin_wa || '')}</div>
            </div>
          </div>
          <div class="text-right">
            <div class="font-display font-bold text-sm">RINGKASAN MEDIS &amp; KWITANSI</div>
            <div class="font-mono text-sm font-bold text-cyan-700">${escapeHtml(visit.queue_no)}</div>
            <div class="text-xs text-slate-500">Tanggal: ${formatDateID(visit.date)}</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div>
            <div class="text-slate-500">Identitas Pasien</div>
            <div class="font-bold text-slate-900 text-sm">${escapeHtml(visit.patient_name)}</div>
            <div class="font-mono text-slate-600">No. RM: ${escapeHtml(visit.patient_rm || '-')}</div>
          </div>
          <div class="text-right">
            <div class="text-slate-500">Unit Pelayanan &amp; Pemeriksa</div>
            <div class="font-bold text-slate-900">${escapeHtml(visit.poli)}</div>
            <div class="text-cyan-700 font-semibold">${escapeHtml(visit.practitioner || '-')}</div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border border-slate-200 rounded-lg p-3">
          <div class="space-y-1.5">
            <div>
              <div class="text-slate-500 font-semibold">S — Subjective (Keluhan &amp; Anamnesa)</div>
              <div class="text-slate-900 mt-0.5">${escapeHtml(visit.complaint || '-')}</div>
              ${visit.soap_s ? `<div class="text-slate-600 text-[11px] mt-0.5">${escapeHtml(visit.soap_s)}</div>` : ''}
            </div>
            <div>
              <div class="text-slate-500 font-semibold">O — Objective (TTV &amp; Pemeriksaan Fisik)</div>
              <div class="font-mono text-slate-700 mt-0.5">TD: ${escapeHtml(visit.bp || '-')} · Nadi: ${escapeHtml(visit.pulse || '-')} · Suhu: ${escapeHtml(visit.temp || '-')} · RR: ${escapeHtml(visit.rr || '-')} · SpO2: ${escapeHtml(visit.spo2 || '-')} · BB: ${escapeHtml(visit.weight || '-')}${visit.height ? ` · TB: ${escapeHtml(visit.height)}` : ''}</div>
              ${visit.soap_o ? `<div class="text-slate-600 text-[11px] mt-0.5">${escapeHtml(visit.soap_o)}</div>` : ''}
            </div>
          </div>
          <div class="space-y-1.5">
            <div>
              <div class="text-slate-500 font-semibold">A — Assessment (Diagnosa &amp; ICD-10)</div>
              <div class="font-bold text-slate-900 mt-0.5">${visit.icd10_code ? `<span class="font-mono text-cyan-800">[${escapeHtml(visit.icd10_code)}]</span> ` : ''}${escapeHtml(visit.diagnosis || visit.icd10_name || '-')}</div>
            </div>
            <div>
              <div class="text-slate-500 font-semibold">P — Plan (Terapi / Resep &amp; Edukasi)</div>
              <div class="text-slate-700 mt-0.5 whitespace-pre-line">${escapeHtml(visit.prescription_notes || '-')}</div>
            </div>
          </div>
        </div>

        <table class="w-full text-xs border border-slate-200">
          <thead class="bg-slate-100 text-slate-600">
            <tr>
              <th class="py-2 px-3 text-left">Tindakan / Layanan / Obat</th>
              <th class="py-2 px-3 text-right">Qty</th>
              <th class="py-2 px-3 text-right">Tarif</th>
              <th class="py-2 px-3 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            ${items
              .map(
                (it) => `
              <tr>
                <td class="py-2 px-3 font-medium text-slate-900">${escapeHtml(it.name)}</td>
                <td class="py-2 px-3 text-right font-mono">${it.qty}</td>
                <td class="py-2 px-3 text-right font-mono">${formatRp(it.price)}</td>
                <td class="py-2 px-3 text-right font-mono font-semibold">${formatRp(it.qty * it.price)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>

        <div class="flex justify-between items-end pt-2">
          <div class="text-xs text-slate-500">
            ${visit.next_control ? `<div class="font-bold text-cyan-800">Jadwal Kontrol Berikutnya: ${formatDateID(visit.next_control)}</div>` : ''}
            <div>Rekening Klinik: ${escapeHtml(tenant.settings.bank_account || '-')}</div>
          </div>
          <div class="w-56 space-y-1 text-xs border-t border-slate-200 pt-2">
            <div class="flex justify-between font-bold text-sm text-slate-900">
              <span>TOTAL BIAYA</span>
              <span class="font-mono">${formatRp(visit.total)}</span>
            </div>
            <div class="flex justify-between font-bold ${isPaid ? 'text-emerald-700' : 'text-amber-700'}">
              <span>Status Bayar</span>
              <span>${isPaid ? `LUNAS (${escapeHtml(visit.payment_method || '-')})` : 'BELUM LUNAS'}</span>
            </div>
          </div>
        </div>
      </div>
    `;

    return { '58mm': html58, A5: htmlA5 };
  }

  function buildKlinikWaMessage(tenant, visit, isControlReminder) {
    if (isControlReminder) {
      return [
        `Halo Bapak/Ibu *${visit.patient_name}* (No. RM: ${visit.patient_rm || '-'}),`,
        `Kami dari *${tenant.name}* mengingatkan jadwal kontrol pemeriksaan Anda:`,
        '',
        `• Poli: ${visit.poli}`,
        `• Pemeriksa: ${visit.practitioner || '-'}`,
        `• Jadwal Kontrol: *${formatDateID(visit.next_control)}*`,
        '',
        'Silakan balas pesan ini untuk konfirmasi kedatangan. Terima kasih, salam sehat!',
      ].join('\n');
    }
    const itemsText = (visit.items || [])
      .map((it) => `• ${it.name} (${it.qty}x) = ${formatRp(it.qty * it.price)}`)
      .join('\n');
    return [
      `Ringkasan Kunjungan *${tenant.name}*`,
      `No. Antrean: *${visit.queue_no}* · ${formatDateID(visit.date)}`,
      `Pasien: *${visit.patient_name}* (${visit.patient_rm || '-'})`,
      `Poli: ${visit.poli} · ${visit.practitioner || '-'}`,
      visit.diagnosis || visit.icd10_code ? `Diagnosa: ${visit.icd10_code ? `[${visit.icd10_code}] ` : ''}${visit.diagnosis || visit.icd10_name || ''}` : '',
      visit.prescription_notes ? `Terapi/Obat: ${visit.prescription_notes}` : '',
      '',
      itemsText,
      '',
      `Total: *${formatRp(visit.total)}* (${visit.payment_status === 'lunas' ? 'LUNAS - ' + (visit.payment_method || '-') : 'BELUM LUNAS'})`,
      visit.next_control ? `Jadwal Kontrol Berikutnya: *${formatDateID(visit.next_control)}*` : '',
      '',
      'Terima kasih atas kepercayaan Anda. Semoga sehat selalu!',
    ]
      .filter((l, idx, arr) => l !== '' || (idx > 0 && arr[idx - 1] !== ''))
      .join('\n');
  }

  const AppKlinik = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Klinik', icon: 'layout-dashboard' },
        { id: 'antrean', label: 'Antrean & Pemeriksaan', icon: 'stethoscope' },
        { id: 'pasien', label: 'Data Pasien & RM', icon: 'users' },
        { id: 'tindakan', label: 'Tarif Tindakan & Obat', icon: 'clipboard-list' },
        { id: 'aruskas', label: 'Arus Kas / BKU', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan Klinik', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('klinik', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[0]];
    },

    render(container, tenant, { activeTab, role, onRefresh }) {
      const readOnly = !API.hasPermission('klinik', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'dashboard';

      if (tab === 'dashboard') {
        this.renderDashboard(container, tenant);
      } else if (tab === 'antrean') {
        this.renderAntreanView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'pasien') {
        this.renderPasienView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'tindakan') {
        this.renderTindakanView(container, tenant, { readOnly, onRefresh });
      } else if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate: onRefresh });
      } else if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate: onRefresh });
      }
    },

    renderDashboard(container, tenant) {
      const patients = tenant.data.patients || [];
      const visits = tenant.data.visits || [];
      const today = todayISO();
      const monthPrefix = today.slice(0, 7);

      const todayVisits = visits.filter((v) => v.date === today);
      const monthPaid = visits
        .filter((v) => String(v.date || '').startsWith(monthPrefix) && v.payment_status === 'lunas')
        .reduce((s, v) => s + Number(v.total || 0), 0);
      const monthCashIn = (tenant.cashflow || []).filter((c) => c.type === 'in' && String(c.date || '').startsWith(monthPrefix)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthCashOut = (tenant.cashflow || []).filter((c) => c.type === 'out' && String(c.date || '').startsWith(monthPrefix)).reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthNetCash = monthCashIn - monthCashOut;
      const activeQueue = visits.filter((v) => v.status === 'Menunggu' || v.status === 'Diperiksa');
      const unpaidVisits = visits.filter((v) => v.payment_status !== 'lunas');
      const upcomingControls = visits.filter((v) => v.next_control && v.next_control >= today).slice(0, 5);

      const poliTotals = {};
      KLINIK_POLIS.forEach((p) => {
        poliTotals[p] = 0;
      });
      visits.forEach((v) => {
        poliTotals[v.poli] = (poliTotals[v.poli] || 0) + Number(v.total || 0);
      });

      const controlRowsHtml = upcomingControls
        .map(
          (v) => `
          <div class="px-5 py-3 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="font-semibold text-sm text-slate-900 truncate">${escapeHtml(v.patient_name)}</div>
              <div class="text-xs text-slate-500">${escapeHtml(v.poli)} · Kontrol <strong class="text-emerald-700">${formatDateID(v.next_control)}</strong></div>
            </div>
            <button type="button" data-kln-remind="${v.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 shrink-0">
              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
            </button>
          </div>`
        )
        .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda ${tenant.name}`,
        subtitle: `${patients.length} Pasien Terdaftar · ${todayVisits.length} Kunjungan Hari Ini`,
        primaryAction: { id: 'kln-goto-antrean', label: 'Daftar Antrean', icon: 'stethoscope', tab: 'antrean' },
        secondaryAction: { id: 'kln-goto-pasien', label: 'Data Pasien', icon: 'users', tab: 'pasien' },
        todos: [
          { label: 'Antrean Aktif', value: activeQueue.length, tone: activeQueue.length > 0 ? 'cyan' : 'neutral', tab: 'antrean', hint: 'Menunggu & diperiksa' },
          { label: 'Belum Bayar', value: unpaidVisits.length, tone: unpaidVisits.length > 0 ? 'amber' : 'neutral', tab: 'antrean', hint: 'Selesaikan tagihan' },
          { label: 'Jadwal Kontrol', value: upcomingControls.length, tone: 'emerald', tab: 'antrean', hint: 'Pengingat WA 1-klik' },
          { label: 'Kunjungan Hari Ini', value: todayVisits.length, tone: 'neutral', tab: 'antrean', hint: 'Semua poli layanan' },
        ],
        shortcuts: [
          { label: 'Antrean & Periksa', icon: 'stethoscope', tab: 'antrean', sub: 'SOAP & resep' },
          { label: 'Data Pasien (RM)', icon: 'users', tab: 'pasien', sub: `${patients.length} rekam medis`, accent: 'bg-sky-50 text-sky-700' },
          { label: 'Tarif & Obat', icon: 'clipboard-list', tab: 'tindakan', sub: 'Tindakan & BHP', accent: 'bg-amber-50 text-amber-700' },
          { label: 'Arus Kas', icon: 'book-open', tab: 'aruskas', sub: 'Laporan BKU', accent: 'bg-slate-100 text-slate-700' },
        ],
        kpis: [
          { label: 'Pendapatan Bulan Ini', value: formatRp(monthPaid), tone: 'emerald', sub: 'Dari kunjungan berstatus Lunas' },
          {
            label: monthNetCash < 0 ? 'Rugi Kas Bulan Ini (Minus)' : 'Laba Kas Bulan Ini',
            value: formatSignedRp(monthNetCash),
            tone: monthNetCash < 0 ? 'rose' : 'emerald',
            sub: `Masuk ${formatRp(monthCashIn)} · Keluar ${formatRp(monthCashOut)}`,
          },
          { label: 'Menunggu Pembayaran', value: `${unpaidVisits.length} tagihan`, tone: unpaidVisits.length > 0 ? 'amber' : 'neutral', sub: `${activeQueue.length} antrean aktif · ${todayVisits.length} hr ini` },
          { label: 'Database Pasien (RM)', value: `${patients.length} RM`, sub: `${upcomingControls.length} jadwal kontrol mendatang` },
        ],
        chart: {
          id: 'klinik-poli-chart',
          title: 'Pendapatan per Unit Poli',
          subtitle: 'Distribusi Poli Umum, KIA Bidan, KB, Imunisasi & Lab',
        },
        list: {
          title: 'Jadwal Kontrol Mendatang',
          subtitle: 'Kirim pengingat kontrol otomatis via WhatsApp',
          actionLabel: 'Lihat Antrean →',
          actionTab: 'antrean',
          emptyText: 'Belum ada jadwal kontrol pasien mendatang.',
          bodyHtml: controlRowsHtml,
        },
      });

      refreshIcons();

      container.querySelectorAll('[data-kln-remind]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const v = visits.find((x) => x.id === btn.getAttribute('data-kln-remind'));
          if (!v) return;
          UI.openWaModal({
            phone: v.patient_wa || tenant.settings.admin_wa,
            recipientName: v.patient_name,
            title: 'Kirim Pengingat Jadwal Kontrol',
            message: buildKlinikWaMessage(tenant, v, true),
          });
        });
      });

      const canvas = document.getElementById('klinik-poli-chart');
      if (canvas && typeof window.Chart === 'function') {
        const labels = Object.keys(poliTotals);
        ChartRegistry.register(
          'klinik-poli-chart',
          new window.Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
              labels: labels.map((l) => l.replace(' (Bidan)', '').replace(' / Dokter', '')),
              datasets: [
                {
                  label: 'Total Layanan (Rp)',
                  data: labels.map((l) => poliTotals[l]),
                  backgroundColor: '#059669',
                  borderRadius: 6,
                },
              ],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                y: {
                  beginAtZero: true,
                  ticks: { callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID') },
                },
              },
            },
          })
        );
      }
    },

    renderAntreanView(container, tenant, { readOnly, onRefresh }) {
      const visits = tenant.data.visits || [];
      const patients = tenant.data.patients || [];
      const services = tenant.data.services || [];
      const practitioners = tenant.data.practitioners || ['dr. Ratna Dewi', 'Bidan Siti Rahma, S.Tr.Keb'];
      let statusFilter = 'all';

      const draw = () => {
        const list = statusFilter === 'all' ? visits : visits.filter((v) => v.status === statusFilter);
        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-bold text-xl text-slate-900">Antrean, Pemeriksaan &amp; Kasir Klinik</h1>
                <p class="text-sm text-slate-500">Daftar pasien masuk, catat rekam medis ringan &amp; tindakan, lalu proses pembayaran Tunai/QRIS.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <div class="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg text-xs">
                  ${[{ id: 'all', label: `Semua (${visits.length})` }, ...VISIT_STATUSES.map((s) => ({ id: s, label: s }))]
                    .map(
                      (f) => `
                    <button type="button" data-kln-filter="${f.id}" class="px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                      statusFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }">${f.label}</button>`
                    )
                    .join('')}
                </div>
                ${
                  !readOnly
                    ? `<button type="button" id="kln-new-visit-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap">
                        <i data-lucide="user-plus" class="w-4 h-4"></i>
                        Daftar Kunjungan
                      </button>`
                    : ''
                }
              </div>
            </div>

            <div class="space-y-3">
              ${
                list.length === 0
                  ? `<div class="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">Belum ada kunjungan pasien pada status ini.</div>`
                  : list
                      .map((v) => {
                        const isPaid = v.payment_status === 'lunas';
                        const statusCls =
                          v.status === 'Selesai'
                            ? 'text-emerald-700'
                            : v.status === 'Diperiksa'
                            ? 'text-cyan-700'
                            : v.status === 'Menunggu Bayar'
                            ? 'text-amber-700'
                            : 'text-slate-700';
                        return `
                          <div class="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div class="space-y-1.5 min-w-0">
                              <div class="flex flex-wrap items-center gap-2 text-xs">
                                <span class="font-mono font-extrabold text-cyan-800">${escapeHtml(v.queue_no)}</span>
                                <span class="text-slate-300">·</span>
                                <span class="font-bold ${statusCls}">${escapeHtml(v.status)}</span>
                                <span class="text-slate-300">·</span>
                                <span class="text-slate-500">${formatDateID(v.date)}</span>
                                <span class="text-slate-300">·</span>
                                <span class="text-slate-600 font-medium">${escapeHtml(v.poli)}</span>
                              </div>
                              <div class="font-display font-bold text-base text-slate-900">
                                ${escapeHtml(v.patient_name)}
                                <span class="font-mono text-xs font-normal text-slate-500 ml-1">(${escapeHtml(v.patient_rm || '-')})</span>
                              </div>
                              <div class="text-xs text-slate-600">
                                Pemeriksa: <strong>${escapeHtml(v.practitioner || '-')}</strong>
                                ${v.complaint ? ` · S: ${escapeHtml(v.complaint)}` : ''}
                                ${v.icd10_code ? ` · <span class="inline-block px-1.5 py-0.5 rounded bg-cyan-50 border border-cyan-200 font-mono text-[10px] font-bold text-cyan-800">${escapeHtml(v.icd10_code)}</span>` : ''}
                                ${v.diagnosis ? ` <strong class="text-slate-900">${escapeHtml(v.diagnosis)}</strong>` : ''}
                              </div>
                              ${
                                (v.items || []).length > 0
                                  ? `<div class="text-xs text-slate-500">Layanan: ${v.items.map((i) => `${escapeHtml(i.name)} (${formatRp(i.price * i.qty)})`).join(' · ')}</div>`
                                  : ''
                              }
                            </div>

                            <div class="flex flex-wrap items-center gap-2 shrink-0">
                              <div class="text-right mr-2">
                                <div class="font-mono font-bold text-base text-slate-900 tabular-nums">${formatRp(v.total || 0)}</div>
                                <div class="text-[11px] font-semibold ${isPaid ? 'text-emerald-700' : 'text-amber-700'}">${isPaid ? `Lunas (${escapeHtml(v.payment_method || '-')})` : 'Belum Lunas'}</div>
                              </div>
                              ${
                                !readOnly
                                  ? `<button type="button" data-kln-exam="${v.id}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs font-semibold hover:bg-cyan-100 whitespace-nowrap">
                                      <i data-lucide="stethoscope" class="w-3.5 h-3.5"></i> Periksa / RM
                                    </button>`
                                  : ''
                              }
                              ${
                                !readOnly && !isPaid && Number(v.total || 0) > 0
                                  ? `<button type="button" data-kln-pay="${v.id}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                                      <i data-lucide="wallet" class="w-3.5 h-3.5"></i> Bayar / QRIS
                                    </button>`
                                  : ''
                              }
                              <button type="button" data-kln-print="${v.id}" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                <i data-lucide="printer" class="w-3.5 h-3.5"></i> Nota
                              </button>
                              <button type="button" data-kln-wa="${v.id}" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                              </button>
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

        container.querySelectorAll('[data-kln-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            statusFilter = btn.getAttribute('data-kln-filter');
            draw();
          });
        });

        const newBtn = document.getElementById('kln-new-visit-btn');
        if (newBtn) {
          newBtn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin mendaftarkan pasien.', 'error');
              return;
            }
            UI.openModal(`
              <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
                <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 class="font-display font-bold text-base text-slate-900">Pendaftaran Antrean Pasien</h3>
                  <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>
                <form id="kln-visit-form" class="p-6 space-y-4">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Pilih Pasien Terdaftar (atau kosongkan untuk Pasien Baru)</label>
                    <select name="patient_id" id="kln-select-patient" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                      <option value="">+ Pasien Baru</option>
                      ${patients.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.rm_no)} — ${escapeHtml(p.name)} (${escapeHtml(p.gender)}, ${p.age} th)</option>`).join('')}
                    </select>
                  </div>
                  <div id="kln-new-patient-fields" class="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <div class="sm:col-span-2">
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap Pasien</label>
                      <input type="text" name="new_name" placeholder="Contoh: Ibu Dewi Lestari" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">No. WA Pasien</label>
                      <input type="tel" name="new_wa" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono" />
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                      <div>
                        <label class="block text-xs font-semibold text-slate-600 mb-1">Usia</label>
                        <input type="number" name="new_age" min="0" max="120" value="28" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-slate-600 mb-1">L/P</label>
                        <select name="new_gender" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-sm">
                          <option value="P">P</option>
                          <option value="L">L</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Poli / Unit Layanan</label>
                      <select name="poli" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                        ${KLINIK_POLIS.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('')}
                      </select>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Dokter / Bidan Pemeriksa</label>
                      <input type="text" name="practitioner" value="${escapeHtml(practitioners[0] || 'dr. Ratna Dewi')}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                    </div>
                    <div class="sm:col-span-2">
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Keluhan Awal &amp; TTV Singkat</label>
                      <input type="text" name="complaint" required placeholder="Contoh: Kontrol kehamilan rutin 24 minggu / Demam 2 hari" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                    </div>
                  </div>
                  <div class="flex justify-end gap-2 pt-2">
                    <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                    <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Masuk Antrean</button>
                  </div>
                </form>
              </div>
            `);

            const selPat = document.getElementById('kln-select-patient');
            const newFields = document.getElementById('kln-new-patient-fields');
            selPat.addEventListener('change', () => {
              newFields.classList.toggle('hidden', Boolean(selPat.value));
            });

            document.getElementById('kln-visit-form').addEventListener('submit', (e) => {
              e.preventDefault();
              if (readOnly) return;
              const fd = new FormData(e.target);
              let patId = String(fd.get('patient_id') || '');
              let patObj = patients.find((p) => p.id === patId);

              if (!patObj) {
                const newName = String(fd.get('new_name') || '').trim();
                if (!newName) {
                  UI.toast('Isi nama pasien baru atau pilih pasien terdaftar.', 'error');
                  return;
                }
                const nextRm = 'RM-' + String(patients.length + 1).padStart(4, '0');
                patObj = {
                  id: 'pat-' + Date.now(),
                  rm_no: nextRm,
                  name: newName,
                  wa: String(fd.get('new_wa') || '').trim(),
                  age: safeNonNegInt(fd.get('new_age'), 120),
                  gender: String(fd.get('new_gender') || 'P'),
                  address: '',
                  allergy: 'Tidak ada',
                };
              }

              const queueNo = 'ANT-' + String(visits.length + 1).padStart(3, '0');
              const defaultConsult = services[0]
                ? [{ service_id: services[0].id, name: services[0].name, price: Number(services[0].price || 0), qty: 1 }]
                : [];
              const initTotal = defaultConsult.reduce((s, it) => s + it.price * it.qty, 0);

              API.updateTenant(tenant.id, (t) => {
                t.data.patients = t.data.patients || [];
                t.data.visits = t.data.visits || [];
                if (!t.data.patients.some((p) => p.id === patObj.id)) {
                  t.data.patients.unshift(patObj);
                }
                t.data.visits.unshift({
                  id: 'vis-' + Date.now(),
                  queue_no: queueNo,
                  date: todayISO(),
                  patient_id: patObj.id,
                  patient_rm: patObj.rm_no,
                  patient_name: patObj.name,
                  patient_wa: patObj.wa,
                  poli: String(fd.get('poli') || KLINIK_POLIS[0]),
                  practitioner: String(fd.get('practitioner') || '').trim(),
                  complaint: String(fd.get('complaint') || '').trim(),
                  bp: '120/80',
                  temp: '36.6°C',
                  weight: '-',
                  diagnosis: '',
                  prescription_notes: '',
                  next_control: '',
                  items: defaultConsult,
                  total: initTotal,
                  payment_status: 'belum',
                  payment_method: '',
                  status: 'Menunggu',
                });
              });

              UI.closeModal();
              UI.toast(`Pasien ${patObj.name} masuk antrean ${queueNo}.`, 'success');
              if (onRefresh) onRefresh();
            });
          });
        }

        container.querySelectorAll('[data-kln-exam]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin mengubah rekam medis.', 'error');
              return;
            }
            const v = visits.find((x) => x.id === btn.getAttribute('data-kln-exam'));
            if (!v) return;
            const selectedIds = new Set((v.items || []).map((i) => i.service_id));

            UI.openModal(`
              <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
                <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 class="font-display font-bold text-base text-slate-900">Rekam Medis SOAP &amp; ICD-10 — ${escapeHtml(v.patient_name)}</h3>
                    <p class="text-xs text-slate-500">${escapeHtml(v.queue_no)} · ${escapeHtml(v.patient_rm)} · ${escapeHtml(v.poli)}</p>
                  </div>
                  <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>
                <form id="kln-exam-form" class="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                  <!-- S: SUBJECTIVE -->
                  <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                    <div class="text-xs font-extrabold text-slate-900 uppercase tracking-wide">S — Subjective (Keluhan &amp; Riwayat)</div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Keluhan Utama</label>
                      <input type="text" name="complaint" value="${escapeHtml(v.complaint || '')}" placeholder="Contoh: Demam 2 hari, batuk berdahak, tenggorokan nyeri" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Riwayat Penyakit Sekarang / Alergi (Opsional)</label>
                      <textarea name="soap_s" rows="2" placeholder="Lama keluhan, obat yang sudah diminum, riwayat alergi obat..." class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs">${escapeHtml(v.soap_s || '')}</textarea>
                    </div>
                  </div>

                  <!-- O: OBJECTIVE & TTV -->
                  <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                    <div class="text-xs font-extrabold text-slate-900 uppercase tracking-wide">O — Objective (Tanda Vital &amp; Pemeriksaan Fisik)</div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Tensi (mmHg)</label>
                        <input type="text" name="bp" value="${escapeHtml(v.bp || '120/80')}" placeholder="120/80" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Nadi (x/mnt)</label>
                        <input type="text" name="pulse" value="${escapeHtml(v.pulse || '80')}" placeholder="80 x/mnt" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Suhu (°C)</label>
                        <input type="text" name="temp" value="${escapeHtml(v.temp || '36.6°C')}" placeholder="36.6°C" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">SpO2 (%)</label>
                        <input type="text" name="spo2" value="${escapeHtml(v.spo2 || '98%')}" placeholder="98%" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Nafas / RR</label>
                        <input type="text" name="rr" value="${escapeHtml(v.rr || '20')}" placeholder="20 x/mnt" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Berat Badan</label>
                        <input type="text" name="weight" value="${escapeHtml(v.weight || '-')}" placeholder="58 kg" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                      </div>
                      <div class="col-span-2">
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Tinggi Badan / Catatan KIA (TFU/DJJ)</label>
                        <input type="text" name="height" value="${escapeHtml(v.height || '')}" placeholder="165 cm / DJJ 140x/mnt" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                      </div>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Hasil Pemeriksaan Fisik</label>
                      <textarea name="soap_o" rows="2" placeholder="Keadaan umum baik, faring hiperemis, paru vesikuler, abdomen supel..." class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs">${escapeHtml(v.soap_o || '')}</textarea>
                    </div>
                  </div>

                  <!-- A: ASSESSMENT + ICD-10 PICKER -->
                  <div class="rounded-xl border border-cyan-200 bg-cyan-50/40 p-3.5 space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <div class="text-xs font-extrabold text-cyan-950 uppercase tracking-wide">A — Assessment &amp; Kode ICD-10</div>
                      <span id="kln-icd-selected-badge" class="font-mono text-[11px] font-bold px-2 py-0.5 rounded ${v.icd10_code ? 'bg-cyan-700 text-white' : 'bg-slate-200 text-slate-600'}">${v.icd10_code ? escapeHtml(v.icd10_code) : 'Belum dipilih'}</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div class="sm:col-span-8">
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Cari Kode / Nama Penyakit ICD-10</label>
                        <input type="search" id="kln-icd-search" placeholder="Ketik: ISPA, J06, Hipertensi, Maag, ANC, Diare..." class="w-full px-3 py-2 rounded-lg border border-cyan-300 bg-white text-xs" />
                      </div>
                      <div class="sm:col-span-4">
                        <label class="block text-[11px] font-semibold text-slate-600 mb-1">Kode ICD-10</label>
                        <input type="text" name="icd10_code" id="kln-icd-code" value="${escapeHtml(v.icd10_code || '')}" placeholder="J06.9" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono font-bold uppercase" />
                      </div>
                    </div>
                    <input type="hidden" name="icd10_name" id="kln-icd-name" value="${escapeHtml(v.icd10_name || '')}" />
                    <div id="kln-icd-results" class="max-h-32 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white"></div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Diagnosa Kerja / Asesmen Klinis</label>
                      <input type="text" name="diagnosis" id="kln-diagnosis-input" value="${escapeHtml(v.diagnosis || '')}" placeholder="Otomatis terisi saat pilih ICD-10 atau ketik manual" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm" />
                    </div>
                  </div>

                  <!-- P: PLAN -->
                  <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                    <div class="text-xs font-extrabold text-slate-900 uppercase tracking-wide">P — Plan (Resep Obat, Tindakan &amp; Kontrol)</div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-600 mb-1">Resep Obat / Anjuran Terapi &amp; Edukasi</label>
                      <textarea name="prescription_notes" rows="2" placeholder="Contoh: R/ Paracetamol 500mg 3x1, Vitamin C 1x1, istirahat cukup &amp; minum air hangat" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm">${escapeHtml(v.prescription_notes || '')}</textarea>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label class="block text-xs font-semibold text-slate-600 mb-1">Status Kunjungan</label>
                        <select name="status" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                          ${VISIT_STATUSES.map((s) => `<option value="${s}" ${v.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                        </select>
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-slate-600 mb-1">Jadwal Kontrol Berikutnya (Opsional)</label>
                        <input type="date" name="next_control" value="${escapeHtml(v.next_control || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1.5">Pilih Tindakan, Layanan &amp; Paket Obat Klinik</label>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2 bg-slate-50 rounded-xl border border-slate-200">
                      ${services
                        .map(
                          (sv) => `
                        <label class="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-slate-200 text-xs cursor-pointer hover:border-cyan-400">
                          <span class="flex items-center gap-2 min-w-0">
                            <input type="checkbox" name="svc_ids" value="${escapeHtml(sv.id)}" ${selectedIds.has(sv.id) ? 'checked' : ''} class="rounded border-slate-300 text-cyan-600" />
                            <span class="truncate font-medium text-slate-800">${escapeHtml(sv.name)}</span>
                          </span>
                          <span class="font-mono font-bold text-slate-900 shrink-0">${formatRp(sv.price)}</span>
                        </label>`
                        )
                        .join('')}
                    </div>
                  </div>
                  <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                    <button type="submit" class="px-5 py-2 rounded-lg bg-cyan-700 text-white text-sm font-semibold hover:bg-cyan-800">Simpan Rekam Medis SOAP</button>
                  </div>
                </form>
              </div>
            `);

            const icdSearchEl = document.getElementById('kln-icd-search');
            const icdResultsEl = document.getElementById('kln-icd-results');
            const icdCodeEl = document.getElementById('kln-icd-code');
            const icdNameEl = document.getElementById('kln-icd-name');
            const icdBadgeEl = document.getElementById('kln-icd-selected-badge');
            const diagInputEl = document.getElementById('kln-diagnosis-input');

            const renderIcdOptions = (queryStr) => {
              if (!icdResultsEl) return;
              const qStr = String(queryStr || '').trim().toLowerCase();
              const matches = qStr
                ? ICD10_COMMON_LIST.filter(
                    (x) =>
                      x.code.toLowerCase().includes(qStr) ||
                      x.name.toLowerCase().includes(qStr) ||
                      x.cat.toLowerCase().includes(qStr)
                  )
                : ICD10_COMMON_LIST.slice(0, 8);
              if (matches.length === 0) {
                icdResultsEl.innerHTML = '<div class="px-3 py-2 text-[11px] text-slate-400">Kode tidak ditemukan di kamus cepat — Anda tetap dapat mengetik kode ICD-10 manual di kolom kanan.</div>';
                return;
              }
              icdResultsEl.innerHTML = matches
                .slice(0, 12)
                .map(
                  (m) => `
                  <button type="button" data-pick-icd="${escapeHtml(m.code)}" data-pick-icd-name="${escapeHtml(m.name)}" class="w-full text-left px-3 py-2 hover:bg-cyan-50 flex items-center justify-between gap-2 text-xs transition-colors">
                    <span class="min-w-0">
                      <span class="font-mono font-bold text-cyan-800 mr-1.5">${escapeHtml(m.code)}</span>
                      <span class="text-slate-800">${escapeHtml(m.name)}</span>
                    </span>
                    <span class="text-[10px] text-slate-400 shrink-0">${escapeHtml(m.cat)}</span>
                  </button>`
                )
                .join('');
              icdResultsEl.querySelectorAll('[data-pick-icd]').forEach((pickBtn) => {
                pickBtn.addEventListener('click', () => {
                  const code = pickBtn.getAttribute('data-pick-icd') || '';
                  const name = pickBtn.getAttribute('data-pick-icd-name') || '';
                  if (icdCodeEl) icdCodeEl.value = code;
                  if (icdNameEl) icdNameEl.value = name;
                  if (diagInputEl) diagInputEl.value = name;
                  if (icdBadgeEl) {
                    icdBadgeEl.textContent = code;
                    icdBadgeEl.className = 'font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-cyan-700 text-white';
                  }
                });
              });
            };
            renderIcdOptions('');
            if (icdSearchEl) {
              icdSearchEl.addEventListener('input', () => renderIcdOptions(icdSearchEl.value));
            }
            if (icdCodeEl) {
              icdCodeEl.addEventListener('input', () => {
                const c = icdCodeEl.value.trim().toUpperCase();
                if (icdBadgeEl) {
                  icdBadgeEl.textContent = c || 'Belum dipilih';
                  icdBadgeEl.className = c
                    ? 'font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-cyan-700 text-white'
                    : 'font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-600';
                }
              });
            }

            document.getElementById('kln-exam-form').addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const chosenIds = fd.getAll('svc_ids');
              const chosenItems = services
                .filter((sv) => chosenIds.includes(sv.id))
                .map((sv) => ({ service_id: sv.id, name: sv.name, price: Number(sv.price || 0), qty: 1 }));
              const nextTotal = chosenItems.reduce((s, it) => s + it.price * it.qty, 0);

              API.updateTenant(tenant.id, (t) => {
                const target = (t.data.visits || []).find((x) => x.id === v.id);
                if (target) {
                  target.bp = String(fd.get('bp') || '').trim();
                  target.pulse = String(fd.get('pulse') || '').trim();
                  target.temp = String(fd.get('temp') || '').trim();
                  target.rr = String(fd.get('rr') || '').trim();
                  target.spo2 = String(fd.get('spo2') || '').trim();
                  target.weight = String(fd.get('weight') || '').trim();
                  target.height = String(fd.get('height') || '').trim();
                  target.complaint = String(fd.get('complaint') || '').trim();
                  target.soap_s = String(fd.get('soap_s') || '').trim();
                  target.soap_o = String(fd.get('soap_o') || '').trim();
                  target.icd10_code = String(fd.get('icd10_code') || '').trim().toUpperCase();
                  target.icd10_name = String(fd.get('icd10_name') || '').trim();
                  target.diagnosis = String(fd.get('diagnosis') || '').trim();
                  target.prescription_notes = String(fd.get('prescription_notes') || '').trim();
                  target.next_control = String(fd.get('next_control') || '');
                  target.status = String(fd.get('status') || target.status);
                  if (chosenItems.length > 0) {
                    target.items = chosenItems;
                    target.total = nextTotal;
                  }
                }
              });

              UI.closeModal();
              UI.toast('Rekam medis SOAP & kode ICD-10 berhasil disimpan.', 'success');
              if (onRefresh) onRefresh();
            });
          });
        });

        container.querySelectorAll('[data-kln-pay]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (readOnly) {
              UI.toast('Mode hanya-baca: Anda tidak memiliki izin memproses pembayaran.', 'error');
              return;
            }
            const v = visits.find((x) => x.id === btn.getAttribute('data-kln-pay'));
            if (!v) return;
            const settle = (method) => {
              API.updateTenant(tenant.id, (t) => {
                const target = (t.data.visits || []).find((x) => x.id === v.id);
                if (target) {
                  target.payment_status = 'lunas';
                  target.payment_method = method;
                  target.status = 'Selesai';
                }
              });
              API.addCashflow(tenant.id, {
                date: todayISO(),
                type: 'in',
                category: 'Layanan Klinik / Bidan',
                description: `Kunjungan ${v.queue_no} - ${v.patient_name} (${v.poli}, ${method})`,
                amount: Number(v.total || 0),
                ref: v.queue_no,
              });
              const updatedTenant = API.getTenant(tenant.id);
              const updatedVisit = (updatedTenant.data.visits || []).find((x) => x.id === v.id);
              UI.closeModal();
              UI.toast(`Pembayaran ${v.queue_no} Lunas (${method}).`, 'success');
              if (onRefresh) onRefresh();
              if (updatedVisit) {
                UI.openPrintModal({
                  title: `Kwitansi Klinik ${updatedVisit.queue_no}`,
                  formats: ['58mm', 'A5'],
                  defaultFormat: '58mm',
                  htmlByFormat: buildKlinikReceiptHtml(updatedTenant, updatedVisit),
                });
              }
            };

            UI.openModal(`
              <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
                <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 class="font-display font-bold text-base text-slate-900">Pembayaran Pasien</h3>
                  <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>
                <div class="p-6 space-y-4">
                  <div class="bg-slate-50 rounded-xl border border-slate-200 p-4 text-center">
                    <div class="text-xs text-slate-500">${escapeHtml(v.patient_name)} · ${escapeHtml(v.queue_no)}</div>
                    <div class="font-mono text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">${formatRp(v.total)}</div>
                  </div>
                  <div class="grid grid-cols-1 gap-2">
                    <button type="button" id="kln-pay-tunai" class="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-bold hover:bg-slate-800">Bayar Tunai</button>
                    <button type="button" id="kln-pay-qris" class="w-full py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Bayar QRIS Dinamis (0% Potongan)</button>
                    <button type="button" id="kln-pay-transfer" class="w-full py-2.5 rounded-lg border border-slate-200 text-slate-700 text-sm font-bold hover:bg-slate-50">Bayar Transfer Bank</button>
                  </div>
                </div>
              </div>
            `);

            document.getElementById('kln-pay-tunai').addEventListener('click', () => settle('Tunai'));
            document.getElementById('kln-pay-transfer').addEventListener('click', () => settle('Transfer'));
            document.getElementById('kln-pay-qris').addEventListener('click', () => {
              UI.openQrisModal({
                tenant,
                amount: Number(v.total || 0),
                title: `QRIS Dinamis — ${v.patient_name}`,
                subtitle: `${v.poli} · ${v.queue_no}`,
                onConfirmPaid: () => settle('QRIS'),
              });
            });
          });
        });

        container.querySelectorAll('[data-kln-print]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const v = visits.find((x) => x.id === btn.getAttribute('data-kln-print'));
            if (!v) return;
            UI.openPrintModal({
              title: `Kwitansi & Ringkasan Medis ${v.queue_no}`,
              formats: ['58mm', 'A5'],
              defaultFormat: 'A5',
              htmlByFormat: buildKlinikReceiptHtml(tenant, v),
            });
          });
        });

        container.querySelectorAll('[data-kln-wa]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const v = visits.find((x) => x.id === btn.getAttribute('data-kln-wa'));
            if (!v) return;
            UI.openWaModal({
              phone: v.patient_wa || tenant.settings.admin_wa,
              recipientName: v.patient_name,
              title: `Kirim Ringkasan Pemeriksaan (${v.queue_no})`,
              message: buildKlinikWaMessage(tenant, v, false),
            });
          });
        });
      };

      draw();
    },

    renderPasienView(container, tenant, { readOnly, onRefresh }) {
      const patients = tenant.data.patients || [];
      const visits = tenant.data.visits || [];

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Data Pasien &amp; Rekam Medis Ringan</h1>
              <p class="text-sm text-slate-500">Arsip nomor RM, riwayat alergi, dan histori kunjungan pasien dokter/bidan.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="kln-add-patient-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap">
                    <i data-lucide="plus" class="w-4 h-4"></i> Tambah Pasien
                  </button>`
                : ''
            }
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th class="py-3.5 px-4">No. RM &amp; Nama</th>
                    <th class="py-3.5 px-4">Usia / L-P</th>
                    <th class="py-3.5 px-4">Kontak WA</th>
                    <th class="py-3.5 px-4">Riwayat Alergi</th>
                    <th class="py-3.5 px-4 text-right">Kunjungan</th>
                    <th class="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    patients.length === 0
                      ? `<tr><td colspan="6" class="py-10 text-center text-slate-500 text-sm">Belum ada pasien terdaftar.</td></tr>`
                      : patients
                          .map((p) => {
                            const historyCount = visits.filter((v) => v.patient_id === p.id || v.patient_rm === p.rm_no).length;
                            return `
                              <tr class="hover:bg-slate-50/70">
                                <td class="py-3 px-4">
                                  <div class="font-semibold text-slate-900">${escapeHtml(p.name)}</div>
                                  <div class="text-xs font-mono text-cyan-700">${escapeHtml(p.rm_no)}</div>
                                </td>
                                <td class="py-3 px-4 text-xs text-slate-600">${p.age} th · ${p.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</td>
                                <td class="py-3 px-4 font-mono text-xs text-slate-600">${escapeHtml(p.wa || '-')}</td>
                                <td class="py-3 px-4 text-xs ${p.allergy && p.allergy !== 'Tidak ada' ? 'text-rose-700 font-semibold' : 'text-slate-500'}">${escapeHtml(p.allergy || 'Tidak ada')}</td>
                                <td class="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">${historyCount}x</td>
                                <td class="py-3 px-4 text-right whitespace-nowrap">
                                  <button type="button" data-kln-rm-view="${p.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">Riwayat RM</button>
                                </td>
                              </tr>
                            `;
                          })
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      const addBtn = document.getElementById('kln-add-patient-btn');
      if (addBtn) {
        addBtn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin menambah pasien.', 'error');
            return;
          }
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Data Pasien</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="kln-patient-form" class="p-6 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap</label>
                  <input type="text" name="name" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Usia (Tahun)</label>
                    <input type="number" name="age" min="0" max="120" value="27" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jenis Kelamin</label>
                    <select name="gender" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                      <option value="P">Perempuan</option>
                      <option value="L">Laki-laki</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">No. WhatsApp</label>
                  <input type="tel" name="wa" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Riwayat Alergi Obat</label>
                  <input type="text" name="allergy" value="Tidak ada" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold">Simpan Pasien</button>
                </div>
              </form>
            </div>
          `);

          document.getElementById('kln-patient-form').addEventListener('submit', (e) => {
            e.preventDefault();
            if (readOnly) return;
            const fd = new FormData(e.target);
            const nextRm = 'RM-' + String(patients.length + 1).padStart(4, '0');
            API.updateTenant(tenant.id, (t) => {
              t.data.patients = t.data.patients || [];
              t.data.patients.unshift({
                id: 'pat-' + Date.now(),
                rm_no: nextRm,
                name: String(fd.get('name') || '').trim(),
                age: safeNonNegInt(fd.get('age'), 120),
                gender: String(fd.get('gender') || 'P'),
                wa: String(fd.get('wa') || '').trim(),
                allergy: String(fd.get('allergy') || 'Tidak ada').trim(),
              });
            });
            UI.closeModal();
            UI.toast(`Pasien baru terdaftar dengan nomor ${nextRm}.`, 'success');
            if (onRefresh) onRefresh();
          });
        });
      }

      container.querySelectorAll('[data-kln-rm-view]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = patients.find((x) => x.id === btn.getAttribute('data-kln-rm-view'));
          if (!p) return;
          const pVisits = visits.filter((v) => v.patient_id === p.id || v.patient_rm === p.rm_no);
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">Riwayat RM — ${escapeHtml(p.name)}</h3>
                  <p class="text-xs text-slate-500">${escapeHtml(p.rm_no)} · Alergi: ${escapeHtml(p.allergy || 'Tidak ada')}</p>
                </div>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <div class="p-6 space-y-3 max-h-[70vh] overflow-y-auto">
                ${
                  pVisits.length === 0
                    ? `<div class="text-sm text-slate-500 text-center py-6">Belum ada riwayat pemeriksaan.</div>`
                    : pVisits
                        .map(
                          (v) => `
                        <div class="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
                          <div class="flex items-center justify-between">
                            <span class="font-bold text-slate-900">${formatDateID(v.date)} · ${escapeHtml(v.poli)}</span>
                            <span class="font-mono text-cyan-700 font-bold">${escapeHtml(v.queue_no)}</span>
                          </div>
                          <div class="text-slate-600">Keluhan: ${escapeHtml(v.complaint || '-')} · TD ${escapeHtml(v.bp || '-')}</div>
                          <div class="text-slate-900 font-semibold">Diagnosa: ${escapeHtml(v.diagnosis || '-')}</div>
                          <div class="text-slate-600">Terapi: ${escapeHtml(v.prescription_notes || '-')}</div>
                        </div>`
                        )
                        .join('')
                }
              </div>
            </div>
          `);
        });
      });
    },

    renderTindakanView(container, tenant, { readOnly, onRefresh }) {
      const services = tenant.data.services || [];
      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-xl text-slate-900">Daftar Tarif Tindakan, Poli &amp; Obat Klinik</h1>
              <p class="text-sm text-slate-500">Atur tarif konsultasi dokter, pemeriksaan bidan/ANC, USG, imunisasi, dan paket obat.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="kln-add-svc-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap">
                    <i data-lucide="plus" class="w-4 h-4"></i> Tambah Layanan
                  </button>`
                : ''
            }
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th class="py-3.5 px-5">Nama Tindakan / Layanan</th>
                    <th class="py-3.5 px-4">Kategori Poli</th>
                    <th class="py-3.5 px-4 text-right">Tarif</th>
                    ${!readOnly ? '<th class="py-3.5 px-5 text-right">Aksi</th>' : ''}
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${services
                    .map(
                      (sv) => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-3.5 px-5 font-semibold text-slate-900">${escapeHtml(sv.name)}</td>
                      <td class="py-3.5 px-4 text-xs text-slate-600">${escapeHtml(sv.category || 'Umum')}</td>
                      <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">${formatRp(sv.price)}</td>
                      ${
                        !readOnly
                          ? `<td class="py-3.5 px-5 text-right">
                              <button type="button" data-kln-del-svc="${sv.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100">Hapus</button>
                            </td>`
                          : ''
                      }
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      refreshIcons();

      const addBtn = document.getElementById('kln-add-svc-btn');
      if (addBtn) {
        addBtn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin menambah tarif.', 'error');
            return;
          }
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Tambah Tarif Tindakan / Obat</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="kln-svc-form" class="p-6 space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Layanan / Tindakan</label>
                  <input type="text" name="name" required placeholder="Contoh: Pemeriksaan USG 2D Kehamilan" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Kategori Poli</label>
                  <select name="category" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    ${KLINIK_POLIS.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('')}
                    <option value="Obat Klinik">Obat Klinik</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Tarif (Rp)</label>
                  <input type="number" name="price" min="0" step="1000" required placeholder="75000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold">Simpan Tarif</button>
                </div>
              </form>
            </div>
          `);

          document.getElementById('kln-svc-form').addEventListener('submit', (e) => {
            e.preventDefault();
            if (readOnly) return;
            const fd = new FormData(e.target);
            API.updateTenant(tenant.id, (t) => {
              t.data.services = t.data.services || [];
              t.data.services.push({
                id: 'ksv-' + Date.now(),
                name: String(fd.get('name') || '').trim(),
                category: String(fd.get('category') || KLINIK_POLIS[0]),
                price: safeNonNegInt(fd.get('price'), 1000000000),
              });
            });
            UI.closeModal();
            UI.toast('Tarif layanan klinik ditambahkan.', 'success');
            if (onRefresh) onRefresh();
          });
        });
      }

      container.querySelectorAll('[data-kln-del-svc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (readOnly) {
            UI.toast('Mode hanya-baca: Anda tidak memiliki izin menghapus tarif.', 'error');
            return;
          }
          const id = btn.getAttribute('data-kln-del-svc');
          API.updateTenant(tenant.id, (t) => {
            t.data.services = (t.data.services || []).filter((s) => s.id !== id);
          });
          UI.toast('Tarif layanan dihapus.', 'warning');
          if (onRefresh) onRefresh();
        });
      });
    },
  };

  global.AppKlinik = AppKlinik;
})(window);
