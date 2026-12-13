/**
 * ============================================================================
 * mdigi Kontraktor, Proyek RAB & Tukang — Kontrol Kas Proyek (Modul #34)
 * - Kontrol Anggaran RAB vs Realisasi Biaya (Material + Subkon + Upah) per Proyek
 * - Jadwal Termin Klien (DP/Termin 1/2/Pelunasan) + Cetak Invoice / Kwitansi A4
 * - Pencatatan Nota Belanja Material & Subkon terpisah per proyek
 * - Absensi Harian, Kasbon & Hitung Otomatis Slip Upah Mingguan Tukang (58mm/A5)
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
        global.UI.openWaModal({ phone: phone || '', recipientName: recipientName || 'Klien', title: 'Kirim Pesan WhatsApp', message: message || '' });
      }
    },
  };

  const uiState = {
    projectFilter: 'ALL',
  };

  let activeChart = null;

  function saveData(tenantId, d) {
    if (global.API && typeof global.API.updateTenant === 'function') {
      global.API.updateTenant(tenantId, (t) => { t.data = d; });
    }
  }

  function appendCashflow(tenantId, entry) {
    if (global.API && typeof global.API.addCashflow === 'function') {
      global.API.addCashflow(tenantId, {
        date: entry.date,
        type: entry.type,
        category: entry.category,
        amount: entry.amount,
        description: entry.description || '-',
        ref: entry.ref || '-',
      });
    }
  }

  function ensureData(tenant) {
    if (!tenant.data || typeof tenant.data !== 'object') tenant.data = {};
    const d = tenant.data;
    if (!d.knt_config) d.knt_config = { director_name: 'Direktur Proyek', company_npwp: '-', wa_footer: 'Terima kasih atas kepercayaan Anda.' };
    if (!Array.isArray(d.knt_projects)) d.knt_projects = [];
    if (!Array.isArray(d.knt_termins)) d.knt_termins = [];
    if (!Array.isArray(d.knt_expenses)) d.knt_expenses = [];
    if (!Array.isArray(d.knt_workers)) d.knt_workers = [];
    if (!Array.isArray(d.knt_payrolls)) d.knt_payrolls = [];
    return d;
  }

  function calcProjectStats(d, proj) {
    const terminPaid = d.knt_termins.filter((t) => t.project_id === proj.id && t.status === 'Lunas').reduce((s, t) => s + Number(t.amount || 0), 0);
    const matSpent = d.knt_expenses.filter((e) => e.project_id === proj.id).reduce((s, e) => s + Number(e.amount || 0), 0);
    const laborPaid = d.knt_payrolls.filter((p) => p.project_id === proj.id).reduce((s, p) => s + Number(p.gross_pay || 0), 0);
    const totalSpent = matSpent + laborPaid;
    const rabPct = Number(proj.rab_budget) > 0 ? Math.round((totalSpent / Number(proj.rab_budget)) * 100) : 0;
    const estMargin = Number(proj.contract_value || 0) - totalSpent;
    return { terminPaid, matSpent, laborPaid, totalSpent, rabPct, estMargin };
  }

  function openTerminInvoiceA4(tenant, trm, proj, d) {
    const cfg = d.knt_config || {};
    const bank = (tenant.settings && tenant.settings.bank_account) || '-';
    const htmlA4 = `
      <div style="font-family:system-ui,sans-serif;color:#0f172a;padding:18px;line-height:1.55;">
        <div style="display:flex;justify-content:space-between;border-bottom:3px solid #ea580c;padding-bottom:12px;margin-bottom:18px;">
          <div>
            <div style="font-size:19px;font-weight:800;">${Utils.escapeHtml(tenant.name || 'KONTRAKTOR')}</div>
            <div style="font-size:11px;color:#475569;">${Utils.escapeHtml((tenant.settings && tenant.settings.address) || '')}</div>
            ${cfg.company_npwp ? `<div style="font-size:11px;color:#475569;">NPWP: ${Utils.escapeHtml(cfg.company_npwp)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:16px;font-weight:800;color:#c2410c;">${trm.status === 'Lunas' ? 'KWITANSI TERMIN' : 'INVOICE TERMIN PROYEK'}</div>
            <div style="font-family:monospace;font-size:12px;">No: ${Utils.escapeHtml(trm.inv_no)}</div>
            <div style="font-size:11px;">Jatuh Tempo: ${Utils.formatDate(trm.due_date)}</div>
          </div>
        </div>
        <div style="margin-bottom:16px;font-size:12px;">
          <div><strong>Kepada Yth:</strong> ${Utils.escapeHtml(proj ? proj.client_name : '-')}</div>
          <div><strong>Proyek:</strong> ${Utils.escapeHtml(proj ? proj.name : '-')} (${Utils.escapeHtml(proj ? proj.location : '-')})</div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
          <thead><tr style="background:#fff7ed;"><th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Uraian Termin Pembayaran</th><th style="padding:8px;border:1px solid #cbd5e1;text-align:right;">Nominal</th></tr></thead>
          <tbody>
            <tr><td style="padding:10px;border:1px solid #cbd5e1;">${Utils.escapeHtml(trm.title)}</td><td style="padding:10px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;font-weight:800;">${Utils.formatRp(trm.amount)}</td></tr>
          </tbody>
        </table>
        <div style="font-size:12px;background:#f8fafc;border:1px solid #e2e8f0;padding:10px;border-radius:6px;margin-bottom:24px;">
          <strong>Pembayaran Transfer ke:</strong> ${Utils.escapeHtml(bank)}<br/>
          <strong>Status Pembayaran:</strong> ${Utils.escapeHtml(trm.status)} ${trm.paid_date ? '(' + Utils.formatDate(trm.paid_date) + ')' : ''}
        </div>
        <div style="text-align:right;font-size:12px;">
          <div>Hormat Kami,</div>
          <div style="height:48px;"></div>
          <div style="font-weight:700;">${Utils.escapeHtml(cfg.director_name || 'Direktur Proyek')}</div>
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({
        title: `Invoice ${trm.inv_no}`,
        paper: 'A4',
        htmlA4,
        tenant,
        waPhone: (proj && proj.client_wa) || '',
        waName: (proj && proj.client_name) || 'Klien',
        waSummary: `Yth. Bapak/Ibu *${proj ? proj.client_name : 'Klien'}*,\nBerikut tagihan termin proyek *${proj ? proj.name : ''}* (${trm.inv_no}):\n• Uraian: ${trm.title}\n• Nominal: *${Utils.formatRp(trm.amount)}*\n• Status: *${trm.status}*\nRekening: ${bank}`,
      });
    }
  }

  function openWageSlip(tenant, pay, proj) {
    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name)}</div>
          <div style="font-size:10px;">SLIP UPAH MINGGUAN TUKANG</div>
        </div>
        <div>No: ${Utils.escapeHtml(pay.slip_no)} • ${Utils.formatDate(pay.pay_date)}</div>
        <div>Nama: <strong>${Utils.escapeHtml(pay.worker_name)}</strong></div>
        <div>Proyek: ${Utils.escapeHtml(proj ? proj.name : '-')}</div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          <div style="display:flex;justify-content:space-between;"><span>Kehadiran</span><span>${pay.days_worked} hari</span></div>
          <div style="display:flex;justify-content:space-between;"><span>Upah Kotor + Lembur</span><span>${Utils.formatRp(pay.gross_pay)}</span></div>
          <div style="display:flex;justify-content:space-between;color:#be123c;"><span>Potong Kasbon</span><span>-${Utils.formatRp(pay.kasbon_deduct)}</span></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;"><span>UPAH BERSIH DITERIMA</span><span>${Utils.formatRp(pay.net_pay)}</span></div>
      </div>`;
    if (global.UI && typeof global.UI.openPrintPreview === 'function') {
      global.UI.openPrintPreview({ title: `Slip Upah ${pay.slip_no}`, paper: '58mm', html58, htmlA5: html58, tenant, waPhone: '', waName: pay.worker_name, waSummary: `Slip Upah *${pay.worker_name}* (${pay.slip_no}):\nHadir: ${pay.days_worked} hari\nUpah Kotor: ${Utils.formatRp(pay.gross_pay)}\nPotong Kasbon: -${Utils.formatRp(pay.kasbon_deduct)}\n*Upah Bersih: ${Utils.formatRp(pay.net_pay)}*` });
    }
  }

  function getNavItems(role) {
    if (role === 'mandor') {
      return [
        { id: 'dashboard', label: 'Dashboard Proyek', icon: 'layout-dashboard' },
        { id: 'proyek', label: 'Proyek & RAB', icon: 'building-2' },
        { id: 'material', label: 'Nota Material', icon: 'package' },
        { id: 'tukang', label: 'Tukang & Kasbon', icon: 'hard-hat' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard Proyek', icon: 'layout-dashboard' },
      { id: 'proyek', label: 'Proyek & RAB', icon: 'building-2' },
      { id: 'termin', label: 'Termin & Invoice A4', icon: 'file-text' },
      { id: 'material', label: 'Nota Material', icon: 'package' },
      { id: 'tukang', label: 'Tukang & Kasbon', icon: 'hard-hat' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan CV', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'owner';
    const rerender = typeof opts.onMutate === 'function' ? opts.onMutate : typeof opts.onRefresh === 'function' ? opts.onRefresh : () => {};
    const activeTab = opts.activeTab || 'dashboard';
    const d = ensureData(tenant);

    if (activeTab === 'aruskas') { UI.renderCashflowView(container, tenant, { readOnly: role === 'mandor', onMutate: rerender }); return; }
    if (activeTab === 'proyek') { renderProyek(container, tenant, d, rerender); return; }
    if (activeTab === 'termin') { renderTermin(container, tenant, d, rerender); return; }
    if (activeTab === 'material') { renderMaterial(container, tenant, d, rerender); return; }
    if (activeTab === 'tukang') { renderTukang(container, tenant, d, rerender); return; }
    if (activeTab === 'pengaturan') { renderPengaturan(container, tenant, d, rerender); return; }
    renderDashboard(container, tenant, d, rerender);
  }

  function renderDashboard(container, tenant, d, rerender) {
    const totalContract = d.knt_projects.reduce((s, p) => s + Number(p.contract_value || 0), 0);
    const totalRab = d.knt_projects.reduce((s, p) => s + Number(p.rab_budget || 0), 0);
    const totalSpent = d.knt_projects.reduce((s, p) => s + calcProjectStats(d, p).totalSpent, 0);
    const totalKasbon = d.knt_workers.reduce((s, w) => s + Number(w.kasbon || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Dashboard Kontraktor &amp; Kontrol RAB Proyek</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(tenant.name)} • ${d.knt_projects.length} proyek berjalan</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="knt-quick-mat" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm whitespace-nowrap">+ Catat Nota Material</button>
            <button type="button" id="knt-quick-tukang" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap">Absensi &amp; Upah Tukang</button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Total Nilai Kontrak</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${Utils.formatRp(totalContract)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Target RAB: ${Utils.formatRp(totalRab)}</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Realisasi Biaya Proyek</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-orange-700 mt-2 tabular-nums">${Utils.formatRp(totalSpent)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${totalRab > 0 ? Math.round((totalSpent / totalRab) * 100) : 0}% dari total RAB</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Estimasi Margin Laba</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-emerald-700 mt-2 tabular-nums">${Utils.formatRp(totalContract - totalSpent)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Kontrak dikurangi realisasi</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Saldo Kasbon Tukang</div>
            <div class="font-mono text-lg sm:text-xl font-extrabold text-rose-600 mt-2 tabular-nums">${Utils.formatRp(totalKasbon)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${d.knt_workers.length} tukang &amp; kenek aktif</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h2 class="font-display font-bold text-sm sm:text-base text-slate-900 mb-3">Perbandingan Nilai Kontrak, Target RAB &amp; Realisasi Biaya per Proyek</h2>
          <div class="h-64"><canvas id="knt-rab-chart"></canvas></div>
        </div>
      </div>`;

    container.querySelector('#knt-quick-mat')?.addEventListener('click', () => renderMaterial(container, tenant, d, rerender));
    container.querySelector('#knt-quick-tukang')?.addEventListener('click', () => renderTukang(container, tenant, d, rerender));

    if (global.Chart) {
      if (activeChart) { try { activeChart.destroy(); } catch (_) {} activeChart = null; }
      const canvas = container.querySelector('#knt-rab-chart');
      if (canvas) {
        activeChart = new global.Chart(canvas.getContext('2d'), {
          type: 'bar',
          data: {
            labels: d.knt_projects.map((p) => p.name.slice(0, 26)),
            datasets: [
              { label: 'Nilai Kontrak', data: d.knt_projects.map((p) => p.contract_value), backgroundColor: '#0f172a', borderRadius: 6 },
              { label: 'Target RAB', data: d.knt_projects.map((p) => p.rab_budget), backgroundColor: '#f59e0b', borderRadius: 6 },
              { label: 'Realisasi Biaya', data: d.knt_projects.map((p) => calcProjectStats(d, p).totalSpent), backgroundColor: '#ea580c', borderRadius: 6 },
            ],
          },
          options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
        });
      }
    }
  }

  function renderProyek(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div><h1 class="font-display text-xl font-extrabold text-slate-900">Daftar Proyek &amp; Kontrol Serapan RAB</h1><p class="text-xs text-slate-500 mt-0.5">Pisahkan kas setiap proyek agar terlihat jelas mana proyek untung dan mana yang mendekati batas RAB.</p></div>
          <button type="button" id="knt-add-prj" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold whitespace-nowrap">+ Tambah Proyek Baru</button>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${d.knt_projects.map((p) => {
            const st = calcProjectStats(d, p);
            const warn = st.rabPct >= 85;
            return `
              <div class="bg-white rounded-2xl border ${warn ? 'border-rose-300' : 'border-slate-200/80'} p-5 text-xs space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="font-mono font-bold text-orange-700">${Utils.escapeHtml(p.code)} • ${Utils.escapeHtml(p.status)}</div>
                    <h3 class="font-display font-bold text-base text-slate-900 mt-0.5">${Utils.escapeHtml(p.name)}</h3>
                    <div class="text-slate-500">${Utils.escapeHtml(p.client_name)} • ${Utils.escapeHtml(p.location)}</div>
                  </div>
                  <button type="button" data-prj-prog="${Utils.escapeHtml(p.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold text-slate-700 whitespace-nowrap">Progres ${p.progress_pct}%</button>
                </div>
                <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                  <div><div class="text-slate-500">Nilai Kontrak</div><div class="font-mono font-bold text-slate-900">${Utils.formatRp(p.contract_value)}</div></div>
                  <div><div class="text-slate-500">Target RAB</div><div class="font-mono font-bold text-amber-700">${Utils.formatRp(p.rab_budget)}</div></div>
                  <div><div class="text-slate-500">Realisasi Biaya</div><div class="font-mono font-bold ${warn ? 'text-rose-600' : 'text-orange-700'}">${Utils.formatRp(st.totalSpent)} (${st.rabPct}%)</div></div>
                  <div><div class="text-slate-500">Termin Masuk</div><div class="font-mono font-bold text-emerald-700">${Utils.formatRp(st.terminPaid)}</div></div>
                </div>
                <div class="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div class="${warn ? 'bg-rose-600' : 'bg-orange-500'} h-2 rounded-full" style="width:${Math.min(100, st.rabPct)}%"></div>
                </div>
              </div>`;
          }).join('') || '<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Belum ada proyek terdaftar.</div>'}
        </div>
      </div>`;

    container.querySelector('#knt-add-prj')?.addEventListener('click', () => {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between"><h3 class="font-display font-bold text-base text-slate-900">Tambah Proyek Konstruksi / Renovasi</h3><button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button></div>
          <form id="knt-np-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Nama Proyek</label><input name="name" required placeholder="Renovasi Rumah 2 Lantai Pak Andi" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Nama Klien</label><input name="client_name" required class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">WA Klien</label><input name="client_wa" placeholder="0812..." class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Lokasi Proyek</label><input name="location" required class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Nilai Kontrak (Rp)</label><input name="contract_value" type="number" min="100000" required value="150000000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">Target Anggaran RAB (Rp)</label><input name="rab_budget" type="number" min="100000" required value="120000000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold">Simpan Proyek</button></div>
          </form>
        </div>`);
      document.getElementById('knt-np-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        d.knt_projects.unshift({
          id: 'prj-' + Date.now(),
          code: 'PRJ-' + new Date().getFullYear() + '-' + String(d.knt_projects.length + 1).padStart(2, '0'),
          name: String(fd.get('name')).trim(),
          client_name: String(fd.get('client_name')).trim(),
          client_wa: String(fd.get('client_wa') || '').trim(),
          location: String(fd.get('location')).trim(),
          contract_value: Number(fd.get('contract_value') || 0),
          rab_budget: Number(fd.get('rab_budget') || 0),
          progress_pct: 0,
          status: 'Berjalan',
          start_date: Utils.todayISO(),
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Proyek baru ditambahkan.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });

    container.querySelectorAll('[data-prj-prog]').forEach((b) => b.addEventListener('click', () => {
      const p = d.knt_projects.find((x) => x.id === b.dataset.prjProg);
      if (!p) return;
      p.progress_pct = Math.min(100, Number(p.progress_pct || 0) + 10);
      if (p.progress_pct >= 100) p.status = 'Selesai';
      saveData(tenant.id, d);
      UI.toast(`Progres ${p.name} naik ke ${p.progress_pct}%.`, 'success');
      rerender();
    }));
  }

  function renderTermin(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div><h1 class="font-display text-xl font-extrabold text-slate-900">Jadwal Termin Pembayaran Klien &amp; Invoice A4</h1><p class="text-xs text-slate-500 mt-0.5">Kelola DP, Termin Progres &amp; Retensi, cetak Invoice/Kwitansi A4 resmi &amp; kirim WA klien.</p></div>
          <button type="button" id="knt-add-trm" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold whitespace-nowrap">+ Buat Tagihan Termin</button>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead><tr class="border-b border-slate-200 text-slate-500"><th class="py-2 pr-3">Invoice / Jatuh Tempo</th><th class="py-2 px-2">Proyek &amp; Uraian Termin</th><th class="py-2 px-2 text-right">Nominal</th><th class="py-2 px-2">Status</th><th class="py-2 pl-2 text-right">Aksi</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${d.knt_termins.map((t) => {
                const p = d.knt_projects.find((x) => x.id === t.project_id);
                return `
                  <tr>
                    <td class="py-2.5 pr-3"><div class="font-mono font-bold text-slate-800">${Utils.escapeHtml(t.inv_no)}</div><div class="text-[11px] text-slate-500">Tempo: ${Utils.formatDate(t.due_date)}</div></td>
                    <td class="py-2.5 px-2"><div class="font-bold text-slate-900">${Utils.escapeHtml(p ? p.name : '-')}</div><div class="text-[11px] text-slate-500">${Utils.escapeHtml(t.title)}</div></td>
                    <td class="py-2.5 px-2 text-right font-mono font-extrabold text-slate-900">${Utils.formatRp(t.amount)}</td>
                    <td class="py-2.5 px-2"><span class="font-bold ${t.status === 'Lunas' ? 'text-emerald-700' : 'text-amber-700'}">${Utils.escapeHtml(t.status)}</span></td>
                    <td class="py-2.5 pl-2 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        ${t.status !== 'Lunas' ? `<button type="button" data-trm-pay="${Utils.escapeHtml(t.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold whitespace-nowrap">Tandai Lunas</button>` : ''}
                        <button type="button" data-trm-print="${Utils.escapeHtml(t.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold text-slate-700 whitespace-nowrap">Invoice A4</button>
                      </div>
                    </td>
                  </tr>`;
              }).join('') || '<tr><td colspan="5" class="py-8 text-center text-slate-400">Belum ada jadwal termin.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#knt-add-trm')?.addEventListener('click', () => {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between"><h3 class="font-display font-bold text-base text-slate-900">Buat Tagihan Termin Klien</h3><button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button></div>
          <form id="knt-nt-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Pilih Proyek</label><select name="project_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">${d.knt_projects.map((p) => `<option value="${Utils.escapeHtml(p.id)}">${Utils.escapeHtml(p.name)}</option>`).join('')}</select></div>
            <div><label class="block font-bold text-slate-700 mb-1">Uraian Termin</label><input name="title" required placeholder="Termin 2 (30%) Finishing Atap & Cat" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Nominal (Rp)</label><input name="amount" type="number" min="10000" required class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
              <div><label class="block font-bold text-slate-700 mb-1">Jatuh Tempo</label><input name="due_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold">Simpan Termin</button></div>
          </form>
        </div>`);
      document.getElementById('knt-nt-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        d.knt_termins.unshift({ id: 'trm-' + Date.now(), inv_no: 'INV-PRJ-' + String(d.knt_termins.length + 1).padStart(3, '0'), project_id: String(fd.get('project_id')), title: String(fd.get('title')).trim(), amount: Number(fd.get('amount') || 0), due_date: String(fd.get('due_date')), status: 'Belum Lunas', paid_date: '' });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Tagihan termin dibuat.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });

    container.querySelectorAll('[data-trm-pay]').forEach((b) => b.addEventListener('click', () => {
      const t = d.knt_termins.find((x) => x.id === b.dataset.trmPay);
      if (!t) return;
      const p = d.knt_projects.find((x) => x.id === t.project_id);
      t.status = 'Lunas';
      t.paid_date = Utils.todayISO();
      saveData(tenant.id, d);
      appendCashflow(tenant.id, { date: t.paid_date, type: 'in', category: 'Termin Proyek Klien', amount: t.amount, description: `${t.title} — ${p ? p.name : ''}`, ref: t.inv_no });
      UI.toast(`Termin ${t.inv_no} lunas & masuk Buku Kas.`, 'success');
      rerender();
    }));
    container.querySelectorAll('[data-trm-print]').forEach((b) => b.addEventListener('click', () => {
      const t = d.knt_termins.find((x) => x.id === b.dataset.trmPrint);
      if (t) openTerminInvoiceA4(tenant, t, d.knt_projects.find((x) => x.id === t.project_id), d);
    }));
  }

  function renderMaterial(container, tenant, d, rerender) {
    const list = d.knt_expenses.filter((e) => uiState.projectFilter === 'ALL' || e.project_id === uiState.projectFilter);
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div><h1 class="font-display text-xl font-extrabold text-slate-900">Nota Belanja Material &amp; Subkon per Proyek</h1><p class="text-xs text-slate-500 mt-0.5">Otomatis terhubung ke realisasi RAB masing-masing proyek &amp; Buku Kas Umum.</p></div>
          <div class="flex flex-wrap gap-2">
            <select id="knt-mat-filter" class="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-bold">
              <option value="ALL">Semua Proyek</option>
              ${d.knt_projects.map((p) => `<option value="${Utils.escapeHtml(p.id)}" ${uiState.projectFilter === p.id ? 'selected' : ''}>${Utils.escapeHtml(p.name)}</option>`).join('')}
            </select>
            <button type="button" id="knt-add-mat" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold whitespace-nowrap">+ Catat Nota Material</button>
          </div>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead><tr class="border-b border-slate-200 text-slate-500"><th class="py-2 pr-3">Ref / Tgl</th><th class="py-2 px-2">Proyek &amp; Toko/Subkon</th><th class="py-2 px-2">Rincian Belanja</th><th class="py-2 pl-2 text-right">Nominal</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${list.map((e) => {
                const p = d.knt_projects.find((x) => x.id === e.project_id);
                return `<tr><td class="py-2.5 pr-3"><div class="font-mono font-bold">${Utils.escapeHtml(e.ref_no)}</div><div class="text-[11px] text-slate-500">${Utils.formatDate(e.trans_date)}</div></td><td class="py-2.5 px-2"><div class="font-bold text-slate-900">${Utils.escapeHtml(p ? p.name : '-')}</div><div class="text-[11px] text-orange-700">${Utils.escapeHtml(e.vendor)} • ${Utils.escapeHtml(e.category)}</div></td><td class="py-2.5 px-2 text-slate-700">${Utils.escapeHtml(e.desc)}</td><td class="py-2.5 pl-2 text-right font-mono font-extrabold text-rose-700">${Utils.formatRp(e.amount)}</td></tr>`;
              }).join('') || '<tr><td colspan="4" class="py-8 text-center text-slate-400">Belum ada catatan belanja material.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#knt-mat-filter')?.addEventListener('change', (e) => { uiState.projectFilter = e.target.value; renderMaterial(container, tenant, d, rerender); });
    container.querySelector('#knt-add-mat')?.addEventListener('click', () => {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between"><h3 class="font-display font-bold text-base text-slate-900">Catat Nota Belanja Material / Subkon</h3><button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button></div>
          <form id="knt-nm-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Proyek</label><select name="project_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">${d.knt_projects.map((p) => `<option value="${Utils.escapeHtml(p.id)}">${Utils.escapeHtml(p.name)}</option>`).join('')}</select></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Kategori</label><select name="category" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"><option>Material Bangunan</option><option>Material Finishing</option><option>Subkon / Borongan</option><option>Sewa Alat / Transport</option></select></div>
              <div><label class="block font-bold text-slate-700 mb-1">Nominal Nota (Rp)</label><input name="amount" type="number" min="1000" required class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Nama Toko Bangunan / Vendor</label><input name="vendor" required placeholder="TB Sumber Makmur" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div><label class="block font-bold text-slate-700 mb-1">Rincian Item</label><input name="desc" required placeholder="Semen 30 sak, Pasir 1 truk, Cat tembok" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold">Simpan Nota</button></div>
          </form>
        </div>`);
      document.getElementById('knt-nm-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const refNo = 'MAT-' + String(d.knt_expenses.length + 1).padStart(3, '0');
        const amt = Number(fd.get('amount') || 0);
        d.knt_expenses.unshift({ id: 'exp-' + Date.now(), ref_no: refNo, project_id: String(fd.get('project_id')), trans_date: Utils.todayISO(), category: String(fd.get('category')), vendor: String(fd.get('vendor')).trim(), desc: String(fd.get('desc')).trim(), amount: amt });
        saveData(tenant.id, d);
        appendCashflow(tenant.id, { date: Utils.todayISO(), type: 'out', category: 'Belanja Material Proyek', amount: amt, description: `${fd.get('vendor')} — ${fd.get('desc')}`, ref: refNo });
        UI.closeModal();
        UI.toast(`Nota ${refNo} tercatat ke RAB proyek & BKU.`, 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });
  }

  function renderTukang(container, tenant, d, rerender) {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div><h1 class="font-display text-xl font-extrabold text-slate-900">Absensi Harian, Kasbon &amp; Bayaran Mingguan Tukang</h1><p class="text-xs text-slate-500 mt-0.5">Catat kehadiran harian &amp; kasbon tengah minggu — hitung otomatis upah bersih tiap hari Sabtu + cetak Slip 58mm.</p></div>
          <button type="button" id="knt-add-wk" class="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap">+ Tambah Tukang / Kenek</button>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead><tr class="border-b border-slate-200 text-slate-500"><th class="py-2 pr-3">Tukang &amp; Proyek</th><th class="py-2 px-2 text-right">Tarif/Hr</th><th class="py-2 px-2 text-right">Hadir &amp; Lembur</th><th class="py-2 px-2 text-right">Kasbon</th><th class="py-2 px-2 text-right">Upah Bersih</th><th class="py-2 pl-2 text-right">Aksi Cepat</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${d.knt_workers.map((w) => {
                const p = d.knt_projects.find((x) => x.id === w.project_id);
                const gross = Math.round(Number(w.days_worked || 0) * Number(w.daily_rate || 0) + Number(w.overtime_pay || 0));
                const net = Math.max(0, gross - Number(w.kasbon || 0));
                return `
                  <tr>
                    <td class="py-2.5 pr-3"><div class="font-bold text-slate-900">${Utils.escapeHtml(w.name)}</div><div class="text-[11px] text-slate-500">${Utils.escapeHtml(w.role)} • ${Utils.escapeHtml(p ? p.name : '-')}</div></td>
                    <td class="py-2.5 px-2 text-right font-mono">${Utils.formatRp(w.daily_rate)}</td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold">${w.days_worked} hr${Number(w.overtime_pay) > 0 ? `<div class="text-[10px] text-emerald-700">+Lembur ${Utils.formatRp(w.overtime_pay)}</div>` : ''}</td>
                    <td class="py-2.5 px-2 text-right font-mono font-bold text-rose-600">${Utils.formatRp(w.kasbon)}</td>
                    <td class="py-2.5 px-2 text-right font-mono font-extrabold text-emerald-700">${Utils.formatRp(net)}</td>
                    <td class="py-2.5 pl-2 text-right">
                      <div class="inline-flex flex-wrap items-center justify-end gap-1">
                        <button type="button" data-wk-day="${Utils.escapeHtml(w.id)}" class="px-2 py-1.5 rounded-lg border border-slate-200 font-bold hover:bg-slate-50">+1 Hr</button>
                        <button type="button" data-wk-ksb="${Utils.escapeHtml(w.id)}" class="px-2 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-bold hover:bg-rose-100">+Kasbon</button>
                        <button type="button" data-wk-pay="${Utils.escapeHtml(w.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap">Bayar &amp; Slip</button>
                      </div>
                    </td>
                  </tr>`;
              }).join('') || '<tr><td colspan="6" class="py-8 text-center text-slate-400">Belum ada data tukang.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    container.querySelector('#knt-add-wk')?.addEventListener('click', () => {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between"><h3 class="font-display font-bold text-base text-slate-900">Tambah Tukang / Kenek</h3><button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button></div>
          <form id="knt-nw-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Nama Tukang</label><input name="name" required placeholder="Pak Budi (Tukang Cat)" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold text-slate-700 mb-1">Posisi</label><select name="role" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"><option>Kepala Tukang</option><option>Tukang</option><option>Kenek</option></select></div>
              <div><label class="block font-bold text-slate-700 mb-1">Tarif Harian (Rp)</label><input name="daily_rate" type="number" min="50000" required value="160000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
            </div>
            <div><label class="block font-bold text-slate-700 mb-1">Penugasan Proyek</label><select name="project_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">${d.knt_projects.map((p) => `<option value="${Utils.escapeHtml(p.id)}">${Utils.escapeHtml(p.name)}</option>`).join('')}</select></div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold">Simpan</button></div>
          </form>
        </div>`);
      document.getElementById('knt-nw-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        d.knt_workers.push({ id: 'wk-' + Date.now(), name: String(fd.get('name')).trim(), role: String(fd.get('role')), project_id: String(fd.get('project_id')), daily_rate: Number(fd.get('daily_rate') || 150000), days_worked: 0, overtime_pay: 0, kasbon: 0, phone_wa: '' });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Data tukang ditambahkan.', 'success');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    });

    container.querySelectorAll('[data-wk-day]').forEach((b) => b.addEventListener('click', () => {
      const w = d.knt_workers.find((x) => x.id === b.dataset.wkDay);
      if (w) { w.days_worked = Number(w.days_worked || 0) + 1; saveData(tenant.id, d); UI.toast(`Absen +1 hari untuk ${w.name}.`, 'success'); rerender(); }
    }));
    container.querySelectorAll('[data-wk-ksb]').forEach((b) => b.addEventListener('click', () => {
      const w = d.knt_workers.find((x) => x.id === b.dataset.wkKsb);
      if (!w) return;
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
          <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between"><h3 class="font-display font-bold text-sm text-slate-900">Catat Kasbon: ${Utils.escapeHtml(w.name)}</h3><button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button></div>
          <form id="knt-ksb-form" class="p-5 space-y-3 text-xs">
            <div><label class="block font-bold text-slate-700 mb-1">Nominal Kasbon (Rp)</label><input name="amount" type="number" min="10000" required value="100000" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono font-bold" /></div>
            <div class="flex justify-end gap-2"><button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold">Catat Kasbon</button></div>
          </form>
        </div>`);
      document.getElementById('knt-ksb-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const amt = Number(new FormData(e.target).get('amount') || 0);
        w.kasbon = Number(w.kasbon || 0) + amt;
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast(`Kasbon ${Utils.formatRp(amt)} dicatat untuk ${w.name}.`, 'info');
        rerender();
      });
      if (global.refreshIcons) global.refreshIcons();
    }));
    container.querySelectorAll('[data-wk-pay]').forEach((b) => b.addEventListener('click', () => {
      const w = d.knt_workers.find((x) => x.id === b.dataset.wkPay);
      if (!w) return;
      const gross = Math.round(Number(w.days_worked || 0) * Number(w.daily_rate || 0) + Number(w.overtime_pay || 0));
      if (gross <= 0) { UI.toast('Belum ada hari hadir untuk dibayarkan.', 'error'); return; }
      const deduct = Math.min(gross, Number(w.kasbon || 0));
      const net = gross - deduct;
      const slipNo = 'UPH-' + new Date().getFullYear() + '-' + String(d.knt_payrolls.length + 1).padStart(3, '0');
      const pay = { id: 'pay-' + Date.now(), slip_no: slipNo, pay_date: Utils.todayISO(), worker_id: w.id, worker_name: w.name, project_id: w.project_id, days_worked: w.days_worked, gross_pay: gross, kasbon_deduct: deduct, net_pay: net };
      d.knt_payrolls.unshift(pay);
      w.days_worked = 0;
      w.overtime_pay = 0;
      w.kasbon = Math.max(0, Number(w.kasbon || 0) - deduct);
      saveData(tenant.id, d);
      appendCashflow(tenant.id, { date: pay.pay_date, type: 'out', category: 'Upah Mingguan Tukang', amount: net, description: `Upah ${w.name} (${pay.days_worked} hr, potong kasbon ${Utils.formatRp(deduct)})`, ref: slipNo });
      UI.toast(`Slip upah ${slipNo} dibayarkan (${Utils.formatRp(net)}) & masuk BKU.`, 'success');
      rerender();
      openWageSlip(tenant, pay, d.knt_projects.find((x) => x.id === w.project_id));
    }));
  }

  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.knt_config;
    container.innerHTML = `
      <div class="space-y-5">
        <h1 class="font-display text-xl font-extrabold text-slate-900">Pengaturan CV / Kontraktor</h1>
        <form id="knt-cfg-form" class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs max-w-2xl">
          <div><label class="block font-bold text-slate-700 mb-1">Direktur / Penanggung Jawab</label><input name="director_name" value="${Utils.escapeHtml(cfg.director_name || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" /></div>
          <div><label class="block font-bold text-slate-700 mb-1">NPWP Perusahaan (Opsional)</label><input name="company_npwp" value="${Utils.escapeHtml(cfg.company_npwp || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" /></div>
          <div><label class="block font-bold text-slate-700 mb-1">Catatan Kaki Invoice</label><textarea name="wa_footer" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-200">${Utils.escapeHtml(cfg.wa_footer || '')}</textarea></div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-orange-600 text-white font-bold">Simpan Pengaturan</button>
        </form>
        <div id="knt-shared-settings"></div>
      </div>`;
    container.querySelector('#knt-cfg-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      cfg.director_name = String(fd.get('director_name') || '').trim();
      cfg.company_npwp = String(fd.get('company_npwp') || '').trim();
      cfg.wa_footer = String(fd.get('wa_footer') || '').trim();
      saveData(tenant.id, d);
      UI.toast('Pengaturan kontraktor disimpan.', 'success');
      rerender();
    });
    const sharedHost = container.querySelector('#knt-shared-settings');
    if (sharedHost && global.UI && typeof global.UI.renderSettingsView === 'function') {
      global.UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  global.AppKontraktor = { getNavItems, render };
})(window);
