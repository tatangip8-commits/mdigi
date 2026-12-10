/**
 * mdigi Gym, Fitness & Studio (Pilates / Yoga) — Membership, Check-In QR, Kelas & Personal Trainer
 * Modul lengkap manajemen gym modern & boutique fitness studio Indonesia:
 * - Check-In Member Cepat (validasi status Aktif/Freeze/Expired & kuota visit) + Kasir Daily Pass
 * - Manajemen Member & Paket Membership (Bulanan, Kuota Kelas Pilates/Yoga, Freeze Cuti & Perpanjang 1-Klik)
 * - Jadwal Kelas Studio (Pilates Reformer, Yoga, Zumba, HIIT) dengan kapasitas slot & anti-overbook
 * - Personal Trainer (PT): kuota sesi PT, catat sesi selesai, hitung & bayar komisi trainer ke BKU
 * - Pembayaran Tunai, Transfer & QRIS Dinamis 0% + Cetak Struk Thermal 58mm / Nota A5 & WA 1-Klik
 * - Portal Member Mandiri: Kartu Member Digital, Cek Masa Aktif/Kuota, Booking Kelas & Perpanjang QRIS 0%
 */
(function (global) {
  'use strict';

  const VIEW_STATE = {
    checkinQuery: '',
    memberFilter: 'Semua',
    memberSearch: '',
    classFilter: 'Semua',
    portalQuery: 'GYM-001',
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

  function nowTime() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function addDaysIso(baseIso, days) {
    const d = new Date((baseIso || today()) + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return today();
    d.setDate(d.getDate() + Math.round(safeNum(days, 30)));
    return d.toISOString().slice(0, 10);
  }

  function daysUntil(targetIso) {
    const t = new Date(today() + 'T00:00:00');
    const e = new Date(String(targetIso || today()).slice(0, 10) + 'T00:00:00');
    if (Number.isNaN(e.getTime())) return 0;
    return Math.round((e.getTime() - t.getTime()) / 86400000);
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
    if (!d.gym_config || typeof d.gym_config !== 'object') {
      d.gym_config = {
        open_hours: '06:00 – 22:00 WIB',
        daily_pass_price: 75000,
        max_freeze_days: 14,
        remind_before_days: 7,
        studio_rooms: 'Main Gym Floor, Studio Reformer A, Studio Mind & Body B',
        wa_footer: 'Tunjukkan nomor member saat check-in di resepsionis. Perpanjangan paket bisa via QRIS 0% tanpa biaya admin.',
      };
    }
    if (!Array.isArray(d.gym_plans)) d.gym_plans = [];
    if (!Array.isArray(d.gym_members)) d.gym_members = [];
    if (!Array.isArray(d.gym_classes)) d.gym_classes = [];
    if (!Array.isArray(d.gym_trainers)) d.gym_trainers = [];
    if (!Array.isArray(d.gym_checkins)) d.gym_checkins = [];
    if (!Array.isArray(d.gym_payments)) d.gym_payments = [];
    return d;
  }

  function effectiveMemberStatus(m) {
    if (!m) return 'Expired';
    if (m.status === 'Freeze') return 'Freeze';
    if (m.status === 'Expired') return 'Expired';
    const rem = daysUntil(m.expires_at);
    if (rem < 0) return 'Expired';
    return 'Aktif';
  }

  function openPaymentReceipt(tenant, pay) {
    if (!global.UI || typeof global.UI.openPrintModal !== 'function') return;
    const html58 = `
      <div class="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
        <div class="font-bold text-xs uppercase">${esc(tenant.name)}</div>
        <div class="text-[10px] text-slate-500">${esc((tenant.settings && tenant.settings.address) || '')}</div>
        <div class="text-[10px] font-bold mt-1">BUKTI PEMBAYARAN STUDIO</div>
      </div>
      <div class="space-y-1 text-[10px]">
        <div class="flex justify-between"><span>No. Nota</span><span class="font-bold">${esc(pay.invoice_no)}</span></div>
        <div class="flex justify-between"><span>Tanggal</span><span>${esc(pay.tx_date)}</span></div>
        <div class="flex justify-between"><span>Member</span><span>${esc(pay.member_name)} (${esc(pay.member_no || 'Walk-in')})</span></div>
        <div class="flex justify-between"><span>Paket</span><span>${esc(pay.plan_name)}</span></div>
        <div class="flex justify-between"><span>Metode</span><span>${esc(pay.payment_method || 'Tunai')}</span></div>
        <div class="flex justify-between border-t border-dashed border-slate-300 pt-1 font-bold text-xs">
          <span>TOTAL BAYAR</span><span>${rp(pay.amount)}</span>
        </div>
      </div>
      <div class="text-center text-[9px] text-slate-500 border-t border-dashed border-slate-300 mt-2 pt-2">
        ${esc((tenant.settings && tenant.settings.footer_note) || 'Terima kasih & selamat berlatih!')}
      </div>
    `;
    const htmlA5 = `
      <div class="border-b-2 border-slate-900 pb-3 mb-4 flex justify-between items-start">
        <div>
          <h2 class="font-bold text-base uppercase">${esc(tenant.name)}</h2>
          <p class="text-xs text-slate-500">${esc((tenant.settings && tenant.settings.address) || '')}</p>
        </div>
        <div class="text-right text-xs">
          <div class="font-bold text-emerald-700">KWITANSI MEMBERSHIP / PASS</div>
          <div class="font-mono">${esc(pay.invoice_no)}</div>
          <div>${esc(pay.tx_date)}</div>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3 text-xs mb-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div><span class="text-slate-500">Nama Member:</span> <strong class="block">${esc(pay.member_name)} (${esc(pay.member_no || 'Walk-in')})</strong></div>
        <div><span class="text-slate-500">Metode Bayar:</span> <strong class="block">${esc(pay.payment_method || 'Tunai')}</strong></div>
      </div>
      <table class="w-full text-xs border border-slate-200 mb-4">
        <thead class="bg-slate-100"><tr><th class="p-2 text-left">Item / Paket Layanan</th><th class="p-2 text-left">Kategori</th><th class="p-2 text-right">Nominal</th></tr></thead>
        <tbody>
          <tr class="border-t border-slate-200">
            <td class="p-2 font-semibold">${esc(pay.plan_name)}<div class="text-[11px] text-slate-500 font-normal">${esc(pay.notes || '')}</div></td>
            <td class="p-2">${esc(pay.category || 'Membership')}</td>
            <td class="p-2 text-right font-mono font-bold">${rp(pay.amount)}</td>
          </tr>
        </tbody>
      </table>
      <div class="text-xs text-slate-600">${esc((tenant.settings && tenant.settings.footer_note) || 'Simpan bukti pembayaran ini sebagai tanda terima sah.')}</div>
    `;
    global.UI.openPrintModal({
      title: `Struk Pembayaran ${pay.invoice_no}`,
      html58,
      htmlA5,
    });
  }

  function openNewMemberModal(tenant, rerender) {
    const d = ensureData(tenant);
    const activePlans = d.gym_plans.filter((p) => p.is_active !== false);
    const activeTrainers = d.gym_trainers.filter((tr) => tr.status !== 'Nonaktif');

    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Daftar Member Baru</h3>
            <p class="text-xs text-slate-500 mt-0.5">Nomor member otomatis dibuat &amp; pembayaran langsung tercatat ke BKU.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gym-new-member-form" class="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
              <input type="text" name="name" required placeholder="Contoh: Nadia Larasati" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp</label>
              <input type="tel" name="phone" required placeholder="62812..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
              <select name="gender" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Wanita">Wanita</option>
                <option value="Pria">Pria</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
              <select name="payment_method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="QRIS">QRIS Dinamis 0%</option>
                <option value="Transfer Bank">Transfer Bank</option>
                <option value="Tunai">Tunai</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Paket Membership / Kelas</label>
            <select name="plan_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              ${activePlans.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${p.duration_days} hr${p.visit_quota > 0 ? ` · ${p.visit_quota}x kelas` : ' · Unlimited'}) — ${rp(p.price)}</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Personal Trainer (Opsional)</label>
              <select name="pt_trainer_id" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="">Tanpa Personal Trainer</option>
                ${activeTrainers.map((tr) => `<option value="${esc(tr.id)}">${esc(tr.name)} (${esc(tr.specialty)})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Bonus / Sesi PT Awal</label>
              <input type="number" name="pt_sessions_left" min="0" max="100" value="0" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Kesehatan / Target Latihan</label>
            <input type="text" name="notes" placeholder="Contoh: Fat loss / Postur tulang belakang" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Aktifkan Member</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const form = document.getElementById('gym-new-member-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        const phone = String(fd.get('phone') || '').trim();
        const plan = d.gym_plans.find((p) => p.id === String(fd.get('plan_id') || '')) || activePlans[0];
        if (!name || !plan) return;
        const method = String(fd.get('payment_method') || 'QRIS');
        const trId = String(fd.get('pt_trainer_id') || '');
        const trObj = d.gym_trainers.find((t) => t.id === trId);
        const ptSessions = Math.max(0, safeNum(fd.get('pt_sessions_left'), 0));

        const commitCreate = () => {
          let createdPay = null;
          global.API.updateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            const code = `GYM-${String(td.gym_members.length + 1).padStart(3, '0')}`;
            const newMemId = makeId('gm');
            const joinDate = today();
            const expDate = addDaysIso(joinDate, plan.duration_days || 30);
            td.gym_members.unshift({
              id: newMemId,
              member_no: code,
              name,
              phone,
              gender: String(fd.get('gender') || 'Wanita'),
              plan_id: plan.id,
              plan_name: plan.name,
              join_date: joinDate,
              expires_at: expDate,
              remaining_visits: safeNum(plan.visit_quota, 0),
              pt_trainer_id: trObj ? trObj.id : '',
              pt_trainer_name: trObj ? trObj.name : '',
              pt_sessions_left: plan.category === 'Personal Trainer' ? Math.max(ptSessions, safeNum(plan.visit_quota, 8)) : ptSessions,
              freeze_days_used: 0,
              status: 'Aktif',
              notes: String(fd.get('notes') || '').trim(),
            });
            const invNo = `FIT-${String(td.gym_payments.length + 101).slice(-3)}`;
            createdPay = {
              id: makeId('gpay'),
              invoice_no: invNo,
              tx_date: joinDate,
              member_id: newMemId,
              member_no: code,
              member_name: name,
              plan_name: plan.name,
              category: plan.category,
              amount: safeNum(plan.price),
              payment_method: method,
              notes: `Pendaftaran baru · Aktif s.d. ${expDate}`,
            };
            td.gym_payments.unshift(createdPay);
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-gym'),
              date: joinDate,
              type: 'in',
              category: 'Membership Gym & Studio',
              desc: `${invNo} · ${code} ${name} — ${plan.name} (${method})`,
              amount: safeNum(plan.price),
              ref: invNo,
            });
          });
          global.UI.closeModal();
          global.UI.toast(`Member ${name} berhasil diaktifkan!`, 'success');
          rerender();
          if (createdPay) openPaymentReceipt(global.API.getTenant(tenant.id) || tenant, createdPay);
        };

        if (method === 'QRIS' && typeof global.UI.openQrisModal === 'function') {
          global.UI.closeModal();
          global.UI.openQrisModal({
            tenant,
            amount: safeNum(plan.price),
            title: `Pendaftaran ${plan.name}`,
            subtitle: `${name} · QRIS Dinamis 0% potongan`,
            confirmLabel: 'Konfirmasi Pembayaran',
            onConfirm: commitCreate,
          });
        } else {
          commitCreate();
        }
      });
    }
  }

  function openRenewModal(tenant, memberId, rerender) {
    const d = ensureData(tenant);
    const mem = d.gym_members.find((m) => m.id === memberId);
    if (!mem) return;
    const activePlans = d.gym_plans.filter((p) => p.is_active !== false);

    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Perpanjang / Top-Up Paket</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(mem.member_no)} · ${esc(mem.name)} (Exp: ${esc(mem.expires_at)})</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gym-renew-form" class="p-5 space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Paket Perpanjangan / Top-Up</label>
            <select name="plan_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              ${activePlans.map((p) => `<option value="${esc(p.id)}" ${p.id === mem.plan_id ? 'selected' : ''}>${esc(p.name)} (${p.duration_days} hr${p.visit_quota > 0 ? ` · +${p.visit_quota} sesi` : ''}) — ${rp(p.price)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
            <select name="payment_method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              <option value="QRIS">QRIS Dinamis 0%</option>
              <option value="Transfer Bank">Transfer Bank</option>
              <option value="Tunai">Tunai</option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Proses Perpanjangan</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();

    const form = document.getElementById('gym-renew-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const plan = d.gym_plans.find((p) => p.id === String(fd.get('plan_id') || '')) || activePlans[0];
        if (!plan) return;
        const method = String(fd.get('payment_method') || 'QRIS');

        const commitRenew = () => {
          let payRec = null;
          global.API.updateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            const target = td.gym_members.find((x) => x.id === memberId);
            if (!target) return;
            const baseDate = daysUntil(target.expires_at) > 0 ? target.expires_at : today();
            const newExp = addDaysIso(baseDate, plan.duration_days || 30);
            if (plan.category === 'Personal Trainer') {
              target.pt_sessions_left = safeNum(target.pt_sessions_left) + safeNum(plan.visit_quota, 8);
              if (daysUntil(target.expires_at) < 0) target.expires_at = newExp;
            } else {
              target.plan_id = plan.id;
              target.plan_name = plan.name;
              target.expires_at = newExp;
              if (safeNum(plan.visit_quota) > 0) {
                target.remaining_visits = safeNum(target.remaining_visits) + safeNum(plan.visit_quota);
              }
            }
            target.status = 'Aktif';
            const invNo = `FIT-${String(td.gym_payments.length + 101).slice(-3)}`;
            payRec = {
              id: makeId('gpay'),
              invoice_no: invNo,
              tx_date: today(),
              member_id: target.id,
              member_no: target.member_no,
              member_name: target.name,
              plan_name: plan.name,
              category: plan.category,
              amount: safeNum(plan.price),
              payment_method: method,
              notes: `Perpanjangan / Top-Up · Berlaku s.d. ${target.expires_at}`,
            };
            td.gym_payments.unshift(payRec);
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-gym'),
              date: today(),
              type: 'in',
              category: plan.category === 'Personal Trainer' ? 'Paket Personal Trainer' : 'Perpanjangan Membership',
              desc: `${invNo} · ${target.member_no} ${target.name} — ${plan.name} (${method})`,
              amount: safeNum(plan.price),
              ref: invNo,
            });
          });
          global.UI.closeModal();
          global.UI.toast(`Paket ${mem.name} berhasil diperpanjang!`, 'success');
          rerender();
          if (payRec) openPaymentReceipt(global.API.getTenant(tenant.id) || tenant, payRec);
        };

        if (method === 'QRIS' && typeof global.UI.openQrisModal === 'function') {
          global.UI.closeModal();
          global.UI.openQrisModal({
            tenant,
            amount: safeNum(plan.price),
            title: `Perpanjang ${plan.name}`,
            subtitle: `${mem.member_no} · ${mem.name} · QRIS 0%`,
            confirmLabel: 'Konfirmasi Lunas',
            onConfirm: commitRenew,
          });
        } else {
          commitRenew();
        }
      });
    }
  }

  function openDailyPassModal(tenant, rerender) {
    const d = ensureData(tenant);
    const defaultPrice = safeNum(d.gym_config.daily_pass_price, 75000);
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Kasir Walk-In / Daily Pass</h3>
            <p class="text-xs text-slate-500 mt-0.5">Tamu harian non-member langsung check-in &amp; masuk BKU.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gym-daily-form" class="p-5 space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pengunjung</label>
            <input type="text" name="guest_name" required placeholder="Contoh: Raka Pratama" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Daily Pass (Rp)</label>
              <input type="number" name="amount" required min="10000" step="5000" value="${defaultPrice}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Bayar</label>
              <select name="payment_method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="QRIS">QRIS Dinamis 0%</option>
                <option value="Tunai">Tunai</option>
                <option value="Transfer Bank">Transfer Bank</option>
              </select>
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Bayar &amp; Check-In</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('gym-daily-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const guest = String(fd.get('guest_name') || '').trim();
        const amount = Math.max(0, safeNum(fd.get('amount'), defaultPrice));
        const method = String(fd.get('payment_method') || 'QRIS');
        if (!guest) return;

        const commitPass = () => {
          let payRec = null;
          global.API.updateTenant(tenant.id, (t) => {
            const td = ensureData(t);
            const chkNo = `CHK-${String(td.gym_checkins.length + 101).slice(-3)}`;
            td.gym_checkins.unshift({
              id: makeId('chk'),
              checkin_no: chkNo,
              checkin_date: today(),
              checkin_time: nowTime(),
              member_id: '',
              member_no: 'DAILY',
              member_name: guest,
              entry_type: 'Daily Pass',
              note: 'Pengunjung Harian Walk-In',
              trainer_id: '',
              fee_paid: amount,
              payment_method: method,
            });
            const invNo = `FIT-${String(td.gym_payments.length + 101).slice(-3)}`;
            payRec = {
              id: makeId('gpay'),
              invoice_no: invNo,
              tx_date: today(),
              member_id: '',
              member_no: 'DAILY',
              member_name: guest,
              plan_name: 'Daily Pass / Walk-In Gym',
              category: 'Daily Pass',
              amount,
              payment_method: method,
              notes: `Akses harian ${today()}`,
            };
            td.gym_payments.unshift(payRec);
            t.cashflow = t.cashflow || [];
            t.cashflow.unshift({
              id: makeId('cf-dp'),
              date: today(),
              type: 'in',
              category: 'Daily Pass Gym',
              desc: `${invNo} · Daily Pass — ${guest} (${method})`,
              amount,
              ref: invNo,
            });
          });
          global.UI.closeModal();
          global.UI.toast(`Daily Pass ${guest} berhasil dicatat!`, 'success');
          rerender();
          if (payRec) openPaymentReceipt(global.API.getTenant(tenant.id) || tenant, payRec);
        };

        if (method === 'QRIS' && typeof global.UI.openQrisModal === 'function') {
          global.UI.closeModal();
          global.UI.openQrisModal({
            tenant,
            amount,
            title: `Daily Pass — ${guest}`,
            subtitle: 'QRIS Dinamis 0% potongan',
            confirmLabel: 'Konfirmasi & Check-In',
            onConfirm: commitPass,
          });
        } else {
          commitPass();
        }
      });
    }
  }

  function performMemberCheckin(tenant, memberId, entryType, rerender) {
    const d = ensureData(tenant);
    const mem = d.gym_members.find((m) => m.id === memberId);
    if (!mem) return;
    const effStatus = effectiveMemberStatus(mem);
    if (effStatus !== 'Aktif') {
      global.UI.toast(`Check-in ditolak: status ${mem.name} saat ini ${effStatus}. Perpanjang atau aktifkan paket terlebih dahulu.`, 'error');
      return;
    }
    const plan = d.gym_plans.find((p) => p.id === mem.plan_id);
    const usesQuota = plan && safeNum(plan.visit_quota) > 0;
    if (usesQuota && safeNum(mem.remaining_visits) <= 0) {
      global.UI.toast(`Kuota visit ${mem.name} sudah habis (0 tersisa). Silakan top-up paket.`, 'error');
      return;
    }

    global.API.updateTenant(tenant.id, (t) => {
      const td = ensureData(t);
      const target = td.gym_members.find((x) => x.id === memberId);
      if (!target) return;
      if (usesQuota) {
        target.remaining_visits = Math.max(0, safeNum(target.remaining_visits) - 1);
      }
      const chkNo = `CHK-${String(td.gym_checkins.length + 101).slice(-3)}`;
      td.gym_checkins.unshift({
        id: makeId('chk'),
        checkin_no: chkNo,
        checkin_date: today(),
        checkin_time: nowTime(),
        member_id: target.id,
        member_no: target.member_no,
        member_name: target.name,
        entry_type: entryType || 'Gym Check-In',
        note: usesQuota ? `Sisa kuota: ${target.remaining_visits}x` : `Paket ${target.plan_name}`,
        trainer_id: '',
        fee_paid: 0,
        payment_method: '',
      });
    });
    global.UI.toast(`Check-In berhasil: ${mem.name} (${mem.member_no})`, 'success');
    rerender();
  }

  function openNewClassModal(tenant, rerender) {
    const d = ensureData(tenant);
    const trainers = d.gym_trainers.filter((tr) => tr.status !== 'Nonaktif');
    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Jadwal Kelas Studio</h3>
            <p class="text-xs text-slate-500 mt-0.5">Atur kelas Pilates, Yoga, Zumba atau HIIT beserta kuota slot.</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gym-new-class-form" class="p-5 space-y-3">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Kelas</label>
            <input type="text" name="title" required placeholder="Contoh: Reformer Pilates Core & Posture" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
              <select name="category" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="Pilates">Pilates</option>
                <option value="Yoga">Yoga</option>
                <option value="Zumba">Zumba</option>
                <option value="HIIT">HIIT</option>
                <option value="Spinning">Spinning</option>
                <option value="Functional">Functional</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Instruktur / Coach</label>
              <select name="instructor_name" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                ${trainers.map((tr) => `<option value="${esc(tr.name)}">${esc(tr.name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
              <input type="date" name="schedule_date" required value="${today()}" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Mulai</label>
              <input type="time" name="start_time" required value="08:00" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kapasitas</label>
              <input type="number" name="capacity" required min="1" max="60" value="8" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Ruangan Studio</label>
              <input type="text" name="room_name" required value="Studio Reformer A" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Durasi (Menit)</label>
              <input type="number" name="duration_min" required min="20" max="120" value="55" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Jadwal</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('gym-new-class-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const code = `CLS-${String(td.gym_classes.length + 101).slice(-3)}`;
          td.gym_classes.unshift({
            id: makeId('cls'),
            class_code: code,
            title: String(fd.get('title') || '').trim(),
            category: String(fd.get('category') || 'Pilates'),
            instructor_name: String(fd.get('instructor_name') || 'Coach Studio'),
            room_name: String(fd.get('room_name') || 'Studio Utama').trim(),
            schedule_date: String(fd.get('schedule_date') || today()),
            start_time: String(fd.get('start_time') || '08:00'),
            duration_min: Math.max(20, safeNum(fd.get('duration_min'), 55)),
            capacity: Math.max(1, safeNum(fd.get('capacity'), 8)),
            booked_members: [],
            status: 'Terjadwal',
          });
        });
        global.UI.closeModal();
        global.UI.toast('Jadwal kelas studio berhasil ditambahkan.', 'success');
        rerender();
      });
    }
  }

  function openBookClassModal(tenant, classId, rerender) {
    const d = ensureData(tenant);
    const cls = d.gym_classes.find((c) => c.id === classId);
    if (!cls) return;
    const booked = Array.isArray(cls.booked_members) ? cls.booked_members : [];
    const activeMembers = d.gym_members.filter((m) => effectiveMemberStatus(m) === 'Aktif' && !booked.some((b) => b.member_id === m.id));
    if (booked.length >= safeNum(cls.capacity, 8)) {
      global.UI.toast('Slot kelas sudah penuh! Pilih kelas lain atau tambah kapasitas.', 'error');
      return;
    }

    global.UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Booking Slot Kelas</h3>
            <p class="text-xs text-slate-500 mt-0.5">${esc(cls.title)} · ${esc(cls.schedule_date)} ${esc(cls.start_time)} (Sisa ${Math.max(0, cls.capacity - booked.length)} slot)</p>
          </div>
          <button onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="gym-book-cls-form" class="p-5 space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Pilih Member Aktif</label>
            <select name="member_id" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              ${activeMembers.length === 0 ? `<option value="">Semua member aktif sudah terdaftar di kelas ini</option>` : activeMembers.map((m) => `<option value="${esc(m.id)}">${esc(m.member_no)} · ${esc(m.name)} (${m.remaining_visits > 0 ? `Sisa ${m.remaining_visits}x` : esc(m.plan_name)})</option>`).join('')}
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
            <button type="submit" ${activeMembers.length === 0 ? 'disabled' : ''} class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50">Kunci Slot</button>
          </div>
        </form>
      </div>
    `);
    refreshIconsSafe();
    const form = document.getElementById('gym-book-cls-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const mid = String(fd.get('member_id') || '');
        const mem = d.gym_members.find((m) => m.id === mid);
        if (!mem) return;
        global.API.updateTenant(tenant.id, (t) => {
          const td = ensureData(t);
          const targetCls = td.gym_classes.find((c) => c.id === classId);
          const targetMem = td.gym_members.find((m) => m.id === mid);
          if (!targetCls || !targetMem) return;
          targetCls.booked_members = Array.isArray(targetCls.booked_members) ? targetCls.booked_members : [];
          if (targetCls.booked_members.length >= safeNum(targetCls.capacity, 8)) return;
          if (targetCls.booked_members.some((b) => b.member_id === mid)) return;
          targetCls.booked_members.push({ member_id: targetMem.id, member_no: targetMem.member_no, member_name: targetMem.name, booked_at: today() });
          const plan = td.gym_plans.find((p) => p.id === targetMem.plan_id);
          if (plan && safeNum(plan.visit_quota) > 0 && safeNum(targetMem.remaining_visits) > 0) {
            targetMem.remaining_visits -= 1;
          }
          const chkNo = `CHK-${String(td.gym_checkins.length + 101).slice(-3)}`;
          td.gym_checkins.unshift({
            id: makeId('chk'),
            checkin_no: chkNo,
            checkin_date: targetCls.schedule_date,
            checkin_time: targetCls.start_time,
            member_id: targetMem.id,
            member_no: targetMem.member_no,
            member_name: targetMem.name,
            entry_type: 'Kelas Studio',
            note: `${targetCls.title} (${targetCls.room_name})`,
            trainer_id: '',
            fee_paid: 0,
            payment_method: '',
          });
        });
        global.UI.closeModal();
        global.UI.toast(`Slot ${cls.title} berhasil dikunci untuk ${mem.name}.`, 'success');
        rerender();
      });
    }
  }

  function recordPtSession(tenant, memberId, rerender) {
    const d = ensureData(tenant);
    const mem = d.gym_members.find((m) => m.id === memberId);
    if (!mem || safeNum(mem.pt_sessions_left) <= 0) {
      global.UI.toast('Sisa sesi Personal Trainer member ini sudah habis.', 'error');
      return;
    }
    global.API.updateTenant(tenant.id, (t) => {
      const td = ensureData(t);
      const targetMem = td.gym_members.find((m) => m.id === memberId);
      if (!targetMem || safeNum(targetMem.pt_sessions_left) <= 0) return;
      targetMem.pt_sessions_left = Math.max(0, safeNum(targetMem.pt_sessions_left) - 1);
      const trainer = td.gym_trainers.find((tr) => tr.id === targetMem.pt_trainer_id) || td.gym_trainers[0];
      if (trainer) {
        trainer.sessions_done = safeNum(trainer.sessions_done) + 1;
        trainer.commission_unpaid = safeNum(trainer.commission_unpaid) + safeNum(trainer.pt_rate_per_session, 100000);
      }
      const chkNo = `CHK-${String(td.gym_checkins.length + 101).slice(-3)}`;
      td.gym_checkins.unshift({
        id: makeId('chk'),
        checkin_no: chkNo,
        checkin_date: today(),
        checkin_time: nowTime(),
        member_id: targetMem.id,
        member_no: targetMem.member_no,
        member_name: targetMem.name,
        entry_type: 'Sesi PT',
        note: `PT bersama ${trainer ? trainer.name : targetMem.pt_trainer_name} (Sisa ${targetMem.pt_sessions_left} sesi)`,
        trainer_id: trainer ? trainer.id : '',
        fee_paid: 0,
        payment_method: '',
      });
    });
    global.UI.toast(`1 Sesi PT ${mem.name} selesai & komisi trainer otomatis bertambah.`, 'success');
    rerender();
  }

  const AppGym = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Ringkasan Studio', icon: 'layout-dashboard' },
        { id: 'checkin', label: 'Check-In & Daily Pass', icon: 'qr-code' },
        { id: 'member', label: 'Member & Paket', icon: 'users' },
        { id: 'kelas', label: 'Jadwal Kelas', icon: 'calendar-range' },
        { id: 'pt', label: 'Personal Trainer', icon: 'dumbbell' },
        { id: 'portal', label: 'Portal Member', icon: 'id-card' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'wallet' },
        { id: 'pengaturan', label: 'Pengaturan Studio', icon: 'settings' },
      ];
      if (typeof global.API !== 'undefined' && typeof global.API.filterNavItemsByRole === 'function') {
        return global.API.filterNavItemsByRole('gym', role, all, tenant);
      }
      if (role === 'member') return all.filter((i) => i.id === 'portal');
      if (role === 'frontdesk') return all.filter((i) => !['aruskas', 'pengaturan'].includes(i.id));
      return all;
    },

    render(container, tenant, options) {
      const opts = options || {};
      const freshTenant = (global.API && global.API.getTenant(tenant.id)) || tenant;
      const d = ensureData(freshTenant);
      const cfg = d.gym_config;
      const role = opts.role || 'owner';
      const activeTab = opts.activeTab || (role === 'member' ? 'portal' : 'dashboard');
      const canEdit = typeof global.API !== 'undefined' && typeof global.API.canEditTenant === 'function'
        ? global.API.canEditTenant('gym', role, freshTenant)
        : role !== 'member';

      const rerender = () => {
        if (typeof opts.onRefresh === 'function') opts.onRefresh();
        else this.render(container, global.API.getTenant(freshTenant.id) || freshTenant, opts);
      };

      // Shared BKU tab
      if (activeTab === 'aruskas') {
        global.UI.renderCashflowView(container, freshTenant, {
          canEdit,
          onUpdate: rerender,
          title: 'Buku Kas Umum (BKU) — Gym & Studio',
        });
        return;
      }

      // Settings tab
      if (activeTab === 'pengaturan') {
        container.innerHTML = `
          <div class="space-y-6">
            <form id="gym-cfg-form" class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div class="border-b border-slate-100 pb-3">
                <h2 class="font-display font-bold text-base text-slate-900">Kebijakan Operasional Gym &amp; Studio</h2>
                <p class="text-xs text-slate-500 mt-0.5">Atur jam buka, tarif Daily Pass walk-in, batas hari cuti Freeze &amp; pengingat masa aktif.</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Operasional</label>
                  <input type="text" name="open_hours" value="${esc(cfg.open_hours || '06:00 – 22:00 WIB')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Daily Pass (Rp)</label>
                  <input type="number" name="daily_pass_price" min="0" step="5000" value="${safeNum(cfg.daily_pass_price, 75000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Maks. Cuti Freeze (Hari)</label>
                  <input type="number" name="max_freeze_days" min="1" max="90" value="${safeNum(cfg.max_freeze_days, 14)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Reminder Expired (H-Hari)</label>
                  <input type="number" name="remind_before_days" min="1" max="30" value="${safeNum(cfg.remind_before_days, 7)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div class="sm:col-span-2 lg:col-span-4">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Daftar Ruangan Studio</label>
                  <input type="text" name="studio_rooms" value="${esc(cfg.studio_rooms || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="sm:col-span-2 lg:col-span-4">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Footer WhatsApp</label>
                  <input type="text" name="wa_footer" value="${esc(cfg.wa_footer || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
              </div>
              <div class="flex justify-end pt-2 border-t border-slate-100">
                <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Kebijakan Studio</button>
              </div>
            </form>
            <div id="gym-shared-settings"></div>
          </div>
        `;
        const cfgForm = document.getElementById('gym-cfg-form');
        if (cfgForm) {
          cfgForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(cfgForm);
            global.API.updateTenant(freshTenant.id, (t) => {
              const td = ensureData(t);
              td.gym_config = {
                open_hours: String(fd.get('open_hours') || '06:00 – 22:00 WIB').trim(),
                daily_pass_price: Math.max(0, safeNum(fd.get('daily_pass_price'), 75000)),
                max_freeze_days: Math.max(1, safeNum(fd.get('max_freeze_days'), 14)),
                remind_before_days: Math.max(1, safeNum(fd.get('remind_before_days'), 7)),
                studio_rooms: String(fd.get('studio_rooms') || '').trim(),
                wa_footer: String(fd.get('wa_footer') || '').trim(),
              };
            });
            global.UI.toast('Kebijakan Gym & Studio berhasil diperbarui.', 'success');
            rerender();
          });
        }
        const sharedBox = document.getElementById('gym-shared-settings');
        if (sharedBox) {
          global.UI.renderSettingsView(sharedBox, freshTenant, { canEdit, onUpdate: rerender });
        }
        refreshIconsSafe();
        return;
      }

      // Common computed metrics
      const activeMembers = d.gym_members.filter((m) => effectiveMemberStatus(m) === 'Aktif');
      const expiringSoon = activeMembers.filter((m) => {
        const rem = daysUntil(m.expires_at);
        return rem >= 0 && rem <= safeNum(cfg.remind_before_days, 7);
      });
      const todayCheckins = d.gym_checkins.filter((c) => c.checkin_date === today());
      const totalPtLeft = d.gym_members.reduce((s, m) => s + safeNum(m.pt_sessions_left), 0);
      const todayClasses = d.gym_classes.filter((c) => c.schedule_date === today() && c.status !== 'Batal');

      // 1. DASHBOARD
      if (activeTab === 'dashboard') {
        const totalRevenue = d.gym_payments.reduce((s, p) => s + safeNum(p.amount), 0);
        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900">Ringkasan — ${esc(freshTenant.name)}</h1>
                <p class="text-xs text-slate-500 mt-0.5">Pantau kehadiran member, jadwal kelas Pilates/Yoga hari ini, perpanjangan paket &amp; sesi Personal Trainer.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                ${canEdit ? `
                  <button type="button" id="gym-dash-daily" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
                    <i data-lucide="ticket" class="w-4 h-4"></i> Daily Pass
                  </button>
                  <button type="button" id="gym-dash-new-mbr" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                    <i data-lucide="user-plus" class="w-4 h-4"></i> Member Baru
                  </button>
                ` : ''}
              </div>
            </div>

            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs font-semibold text-slate-500">Member Aktif</div>
                <div class="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">${activeMembers.length} <span class="text-xs font-normal text-slate-400">/ ${d.gym_members.length}</span></div>
                <div class="text-[11px] text-emerald-700 mt-1 font-medium">${expiringSoon.length} segera jatuh tempo</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs font-semibold text-slate-500">Check-In Hari Ini</div>
                <div class="font-display font-extrabold text-2xl text-cyan-700 mt-1 tabular-nums">${todayCheckins.length}</div>
                <div class="text-[11px] text-slate-500 mt-1">Jam buka ${esc(cfg.open_hours)}</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs font-semibold text-slate-500">Total Sisa Sesi PT</div>
                <div class="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">${totalPtLeft} <span class="text-xs font-normal text-slate-400">sesi</span></div>
                <div class="text-[11px] text-slate-500 mt-1">${d.gym_trainers.length} Coach / Instruktur</div>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4">
                <div class="text-xs font-semibold text-slate-500">Omzet Membership &amp; Pass</div>
                <div class="font-mono font-extrabold text-lg sm:text-xl text-emerald-700 mt-1 tabular-nums">${rp(totalRevenue)}</div>
                <div class="text-[11px] text-slate-500 mt-1">${d.gym_payments.length} transaksi tercatat</div>
              </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div class="flex items-center justify-between">
                  <h2 class="font-display font-bold text-sm text-slate-900">Jadwal Kelas Studio Hari Ini (${todayClasses.length})</h2>
                  <span class="text-xs font-mono text-slate-500">${today()}</span>
                </div>
                <div class="space-y-2.5">
                  ${todayClasses.length === 0 ? `<div class="text-xs text-slate-500 py-4 text-center">Belum ada kelas terjadwal hari ini.</div>` : todayClasses.map((cls) => {
                    const bookedCount = Array.isArray(cls.booked_members) ? cls.booked_members.length : 0;
                    const pct = Math.min(100, Math.round((bookedCount / Math.max(1, cls.capacity)) * 100));
                    return `
                      <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
                        <div class="flex items-center justify-between gap-2">
                          <div>
                            <div class="font-semibold text-xs text-slate-900">${esc(cls.start_time)} · ${esc(cls.title)}</div>
                            <div class="text-[11px] text-slate-500">${esc(cls.category)} · Coach ${esc(cls.instructor_name)} · ${esc(cls.room_name)}</div>
                          </div>
                          <span class="font-mono text-xs font-bold ${bookedCount >= cls.capacity ? 'text-rose-600' : 'text-emerald-700'}">${bookedCount}/${cls.capacity}</span>
                        </div>
                        <div class="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div class="h-full rounded-full ${bookedCount >= cls.capacity ? 'bg-rose-500' : 'bg-emerald-500'}" style="width:${pct}%"></div>
                        </div>
                      </div>`;
                  }).join('')}
                </div>
              </div>

              <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 class="font-display font-bold text-sm text-slate-900">Member Segera Habis / Perlu Follow-Up</h2>
                <div class="divide-y divide-slate-100">
                  ${expiringSoon.length === 0 ? `<div class="text-xs text-emerald-700 py-4 text-center">Semua member masih memiliki masa aktif aman (&gt; ${cfg.remind_before_days} hari).</div>` : expiringSoon.map((m) => {
                    const rem = daysUntil(m.expires_at);
                    return `
                      <div class="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div class="font-semibold text-slate-900">${esc(m.name)} <span class="font-mono text-slate-400">(${esc(m.member_no)})</span></div>
                          <div class="text-[11px] text-amber-700 font-medium">${esc(m.plan_name)} · Sisa ${rem} hari (${esc(m.expires_at)})</div>
                        </div>
                        <div class="flex items-center gap-1.5">
                          <button type="button" data-wa-exp="${esc(m.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">WA</button>
                          ${canEdit ? `<button type="button" data-renew-mbr="${esc(m.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Perpanjang</button>` : ''}
                        </div>
                      </div>`;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>
        `;
        const bDaily = document.getElementById('gym-dash-daily');
        if (bDaily) bDaily.addEventListener('click', () => openDailyPassModal(freshTenant, rerender));
        const bNew = document.getElementById('gym-dash-new-mbr');
        if (bNew) bNew.addEventListener('click', () => openNewMemberModal(freshTenant, rerender));
        container.querySelectorAll('[data-renew-mbr]').forEach((btn) => {
          btn.addEventListener('click', () => openRenewModal(freshTenant, btn.getAttribute('data-renew-mbr'), rerender));
        });
        container.querySelectorAll('[data-wa-exp]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const m = d.gym_members.find((x) => x.id === btn.getAttribute('data-wa-exp'));
            if (!m) return;
            global.UI.openWaModal({
              phone: m.phone || '',
              recipientName: `${m.name} (${m.member_no})`,
              title: 'Pengingat Perpanjangan Membership',
              message: `Halo Kak *${m.name}*, masa aktif paket *${m.plan_name}* di *${freshTenant.name}* akan berakhir pada *${m.expires_at}*. Yuk perpanjang sekarang via QRIS 0% agar jadwal latihan tetap lancar! ${cfg.wa_footer || ''}`,
            });
          });
        });
        refreshIconsSafe();
        return;
      }

      // 2. CHECK-IN & DAILY PASS
      if (activeTab === 'checkin') {
        const q = String(VIEW_STATE.checkinQuery || '').trim().toLowerCase();
        const matches = d.gym_members.filter((m) => {
          if (!q) return true;
          return String(m.member_no || '').toLowerCase().includes(q) || String(m.name || '').toLowerCase().includes(q) || String(m.phone || '').includes(q);
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Check-In Member &amp; Daily Pass</h1>
                <p class="text-xs text-slate-500 mt-0.5">Scan atau ketik No. Member (mis. GYM-001) untuk validasi otomatis status aktif &amp; sisa kuota.</p>
              </div>
              ${canEdit ? `<button type="button" id="gym-chk-daily-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"><i data-lucide="ticket" class="w-4 h-4"></i> Kasir Daily Pass (${rp(cfg.daily_pass_price)})</button>` : ''}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <input type="text" id="gym-chk-search" value="${esc(VIEW_STATE.checkinQuery)}" placeholder="Ketik No. Member (GYM-001) atau nama member..." class="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${matches.slice(0, 6).map((m) => {
                  const st = effectiveMemberStatus(m);
                  const remDays = daysUntil(m.expires_at);
                  const isOk = st === 'Aktif';
                  return `
                    <div class="p-3.5 rounded-xl border ${isOk ? 'border-slate-200 bg-slate-50/60' : 'border-rose-200 bg-rose-50/40'} flex items-center justify-between gap-3">
                      <div class="min-w-0">
                        <div class="font-semibold text-sm text-slate-900 truncate">${esc(m.name)} <span class="font-mono text-xs text-slate-500">${esc(m.member_no)}</span></div>
                        <div class="text-[11px] text-slate-600 mt-0.5">${esc(m.plan_name)} · Exp ${esc(m.expires_at)} (${remDays >= 0 ? `sisa ${remDays} hr` : `lewat ${Math.abs(remDays)} hr`})</div>
                        <div class="text-[11px] font-semibold mt-0.5 ${st === 'Aktif' ? 'text-emerald-700' : st === 'Freeze' ? 'text-cyan-700' : 'text-rose-600'}">Status: ${st}${m.remaining_visits > 0 ? ` · Kuota ${m.remaining_visits}x` : ''}${m.pt_sessions_left > 0 ? ` · PT ${m.pt_sessions_left} sesi` : ''}</div>
                      </div>
                      <div class="shrink-0">
                        ${isOk && canEdit
                          ? `<button type="button" data-do-checkin="${esc(m.id)}" class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Check-In</button>`
                          : canEdit
                          ? `<button type="button" data-renew-from-chk="${esc(m.id)}" class="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700">Perpanjang</button>`
                          : ''}
                      </div>
                    </div>`;
                }).join('')}
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-100 font-display font-bold text-sm text-slate-900">Riwayat Check-In Terbaru (${d.gym_checkins.length})</div>
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-2.5 text-left">Waktu &amp; Kode</th>
                      <th class="px-4 py-2.5 text-left">Member / Tamu</th>
                      <th class="px-4 py-2.5 text-left">Jenis Kunjungan</th>
                      <th class="px-4 py-2.5 text-left">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${d.gym_checkins.slice(0, 20).map((c) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="px-4 py-2.5 font-mono text-slate-700">${esc(c.checkin_date)} ${esc(c.checkin_time)}<div class="text-[10px] text-slate-400">${esc(c.checkin_no)}</div></td>
                        <td class="px-4 py-2.5 font-semibold text-slate-900">${esc(c.member_name)} <span class="font-mono text-[11px] font-normal text-slate-500">(${esc(c.member_no)})</span></td>
                        <td class="px-4 py-2.5 font-semibold text-emerald-700">${esc(c.entry_type)}</td>
                        <td class="px-4 py-2.5 text-slate-600">${esc(c.note || '-')}${safeNum(c.fee_paid) > 0 ? ` · <strong>${rp(c.fee_paid)}</strong>` : ''}</td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
        const sInp = document.getElementById('gym-chk-search');
        if (sInp) {
          sInp.addEventListener('input', () => {
            VIEW_STATE.checkinQuery = sInp.value;
            this.render(container, freshTenant, opts);
          });
        }
        const dBtn = document.getElementById('gym-chk-daily-btn');
        if (dBtn) dBtn.addEventListener('click', () => openDailyPassModal(freshTenant, rerender));
        container.querySelectorAll('[data-do-checkin]').forEach((btn) => {
          btn.addEventListener('click', () => performMemberCheckin(freshTenant, btn.getAttribute('data-do-checkin'), 'Gym Check-In', rerender));
        });
        container.querySelectorAll('[data-renew-from-chk]').forEach((btn) => {
          btn.addEventListener('click', () => openRenewModal(freshTenant, btn.getAttribute('data-renew-from-chk'), rerender));
        });
        refreshIconsSafe();
        return;
      }

      // 3. MEMBER & PAKET
      if (activeTab === 'member') {
        const list = d.gym_members.filter((m) => {
          const st = effectiveMemberStatus(m);
          if (VIEW_STATE.memberFilter === 'Aktif' && st !== 'Aktif') return false;
          if (VIEW_STATE.memberFilter === 'Segera Habis' && !(st === 'Aktif' && daysUntil(m.expires_at) <= safeNum(cfg.remind_before_days, 7))) return false;
          if (VIEW_STATE.memberFilter === 'Freeze' && st !== 'Freeze') return false;
          if (VIEW_STATE.memberFilter === 'Expired' && st !== 'Expired') return false;
          if (VIEW_STATE.memberSearch) {
            const q = VIEW_STATE.memberSearch.toLowerCase();
            return String(m.name || '').toLowerCase().includes(q) || String(m.member_no || '').toLowerCase().includes(q);
          }
          return true;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Member &amp; Paket Membership</h1>
                <p class="text-xs text-slate-500 mt-0.5">Kelola pendaftaran, perpanjangan QRIS 0%, cuti Freeze (otomatis tambah masa aktif) &amp; kuota kelas.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <input type="text" id="gym-mbr-search" value="${esc(VIEW_STATE.memberSearch)}" placeholder="Cari member..." class="px-3 py-2 rounded-xl border border-slate-200 text-xs w-44" />
                ${canEdit ? `<button type="button" id="gym-add-mbr-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="user-plus" class="w-4 h-4"></i> Member Baru</button>` : ''}
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${['Semua', 'Aktif', 'Segera Habis', 'Freeze', 'Expired'].map((f) => `<button type="button" data-mbr-filter="${f}" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${VIEW_STATE.memberFilter === f ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}">${f}</button>`).join('')}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-2.5 text-left">Member</th>
                      <th class="px-4 py-2.5 text-left">Paket Aktif</th>
                      <th class="px-4 py-2.5 text-left">Masa Aktif &amp; Kuota</th>
                      <th class="px-4 py-2.5 text-center">Status</th>
                      <th class="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${list.length === 0 ? `<tr><td colspan="5" class="p-6 text-center text-slate-500">Tidak ada member pada filter ini.</td></tr>` : list.map((m) => {
                      const st = effectiveMemberStatus(m);
                      const rem = daysUntil(m.expires_at);
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-4 py-3"><div class="font-semibold text-slate-900">${esc(m.name)}</div><div class="font-mono text-[11px] text-slate-500">${esc(m.member_no)} · ${esc(m.phone || '-')}</div></td>
                          <td class="px-4 py-3"><div class="font-medium text-slate-800">${esc(m.plan_name)}</div>${m.pt_trainer_name ? `<div class="text-[11px] text-cyan-700">PT: ${esc(m.pt_trainer_name)} (${m.pt_sessions_left} sesi)</div>` : ''}</td>
                          <td class="px-4 py-3">
                            <div class="font-mono font-semibold text-slate-800">Exp ${esc(m.expires_at)}</div>
                            <div class="text-[11px] ${rem <= 7 && rem >= 0 ? 'text-amber-700 font-semibold' : rem < 0 ? 'text-rose-600' : 'text-slate-500'}">${rem >= 0 ? `Sisa ${rem} hari` : `Expired ${Math.abs(rem)} hr lalu`}${m.remaining_visits > 0 ? ` · ${m.remaining_visits}x kelas` : ''}</div>
                          </td>
                          <td class="px-4 py-3 text-center">
                            <span class="font-semibold ${st === 'Aktif' ? 'text-emerald-700' : st === 'Freeze' ? 'text-cyan-700' : 'text-rose-600'}">${st}</span>
                          </td>
                          <td class="px-4 py-3 text-right">
                            <div class="inline-flex items-center gap-1.5">
                              ${canEdit ? `
                                <button type="button" data-toggle-freeze="${esc(m.id)}" class="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">${st === 'Freeze' ? 'Aktifkan' : 'Freeze'}</button>
                                <button type="button" data-renew-row="${esc(m.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Perpanjang</button>
                              ` : ''}
                            </div>
                          </td>
                        </tr>`;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5">
              <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Daftar Paket Membership &amp; Kelas Studio (${d.gym_plans.length})</h2>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                ${d.gym_plans.map((p) => `
                  <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <div class="text-[11px] font-semibold text-emerald-700">${esc(p.category)}</div>
                    <div class="font-display font-bold text-sm text-slate-900">${esc(p.name)}</div>
                    <div class="font-mono font-extrabold text-base text-slate-900">${rp(p.price)}</div>
                    <div class="text-[11px] text-slate-500">Durasi ${p.duration_days} hari · ${p.visit_quota > 0 ? `${p.visit_quota}x sesi/kelas` : 'Akses Unlimited'}</div>
                  </div>`).join('')}
              </div>
            </div>
          </div>
        `;
        const bAdd = document.getElementById('gym-add-mbr-btn');
        if (bAdd) bAdd.addEventListener('click', () => openNewMemberModal(freshTenant, rerender));
        const inp = document.getElementById('gym-mbr-search');
        if (inp) {
          inp.addEventListener('input', () => {
            VIEW_STATE.memberSearch = inp.value;
            this.render(container, freshTenant, opts);
          });
        }
        container.querySelectorAll('[data-mbr-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            VIEW_STATE.memberFilter = btn.getAttribute('data-mbr-filter');
            this.render(container, freshTenant, opts);
          });
        });
        container.querySelectorAll('[data-renew-row]').forEach((btn) => {
          btn.addEventListener('click', () => openRenewModal(freshTenant, btn.getAttribute('data-renew-row'), rerender));
        });
        container.querySelectorAll('[data-toggle-freeze]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const mid = btn.getAttribute('data-toggle-freeze');
            global.API.updateTenant(freshTenant.id, (t) => {
              const target = ensureData(t).gym_members.find((x) => x.id === mid);
              if (!target) return;
              if (target.status === 'Freeze') {
                target.status = 'Aktif';
                target.expires_at = addDaysIso(target.expires_at, 7);
                target.freeze_days_used = safeNum(target.freeze_days_used) + 7;
              } else {
                target.status = 'Freeze';
              }
            });
            global.UI.toast('Status Freeze member diperbarui (+7 hari saat diaktifkan kembali).', 'info');
            rerender();
          });
        });
        refreshIconsSafe();
        return;
      }

      // 4. JADWAL KELAS STUDIO
      if (activeTab === 'kelas') {
        const list = d.gym_classes.filter((c) => VIEW_STATE.classFilter === 'Semua' || c.category === VIEW_STATE.classFilter);
        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Jadwal Kelas Studio (Pilates, Yoga, Zumba &amp; HIIT)</h1>
                <p class="text-xs text-slate-500 mt-0.5">Kunci slot peserta kelas dengan proteksi anti-overbook &amp; otomatis potong kuota paket kelas.</p>
              </div>
              ${canEdit ? `<button type="button" id="gym-add-cls-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><i data-lucide="calendar-plus" class="w-4 h-4"></i> Tambah Kelas</button>` : ''}
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${['Semua', 'Pilates', 'Yoga', 'Zumba', 'HIIT', 'Spinning', 'Functional'].map((cat) => `<button type="button" data-cls-filter="${cat}" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${VIEW_STATE.classFilter === cat ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}">${cat}</button>`).join('')}
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${list.length === 0 ? `<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Belum ada kelas pada kategori ini.</div>` : list.map((cls) => {
                const booked = Array.isArray(cls.booked_members) ? cls.booked_members : [];
                const full = booked.length >= safeNum(cls.capacity, 8);
                return `
                  <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <div class="text-[11px] font-bold text-emerald-700">${esc(cls.category)} · ${esc(cls.class_code)}</div>
                        <h3 class="font-display font-bold text-base text-slate-900 mt-0.5">${esc(cls.title)}</h3>
                        <div class="text-xs text-slate-500 mt-0.5">${esc(cls.schedule_date)} · ${esc(cls.start_time)} (${cls.duration_min} mnt) · ${esc(cls.room_name)}</div>
                      </div>
                      <span class="font-mono text-xs font-bold ${full ? 'text-rose-600' : 'text-emerald-700'}">${booked.length}/${cls.capacity} slot</span>
                    </div>
                    <div class="text-xs text-slate-600">Instruktur: <strong class="text-slate-900">${esc(cls.instructor_name)}</strong></div>
                    <div class="text-[11px] text-slate-500 bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                      Peserta terdaftar: ${booked.length === 0 ? 'Belum ada peserta' : booked.map((b) => esc(b.member_name)).join(', ')}
                    </div>
                    <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      ${canEdit && !full ? `<button type="button" data-book-cls="${esc(cls.id)}" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Booking Slot Member</button>` : ''}
                      ${full ? `<span class="text-xs font-semibold text-rose-600">Kelas Penuh</span>` : ''}
                    </div>
                  </div>`;
              }).join('')}
            </div>
          </div>
        `;
        const addBtn = document.getElementById('gym-add-cls-btn');
        if (addBtn) addBtn.addEventListener('click', () => openNewClassModal(freshTenant, rerender));
        container.querySelectorAll('[data-cls-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            VIEW_STATE.classFilter = btn.getAttribute('data-cls-filter');
            this.render(container, freshTenant, opts);
          });
        });
        container.querySelectorAll('[data-book-cls]').forEach((btn) => {
          btn.addEventListener('click', () => openBookClassModal(freshTenant, btn.getAttribute('data-book-cls'), rerender));
        });
        refreshIconsSafe();
        return;
      }

      // 5. PERSONAL TRAINER & KOMISI
      if (activeTab === 'pt') {
        const ptClients = d.gym_members.filter((m) => safeNum(m.pt_sessions_left) > 0 || m.pt_trainer_name);
        container.innerHTML = `
          <div class="space-y-6">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Personal Trainer (PT) &amp; Komisi Instruktur</h1>
              <p class="text-xs text-slate-500 mt-0.5">Catat sesi PT selesai (potong kuota otomatis) &amp; bayarkan komisi instruktur langsung ke Buku Kas.</p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              ${d.gym_trainers.map((tr) => `
                <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div>
                    <div class="font-display font-bold text-base text-slate-900">${esc(tr.name)}</div>
                    <div class="text-xs text-slate-500">${esc(tr.specialty)}</div>
                  </div>
                  <div class="grid grid-cols-2 gap-2 text-xs">
                    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-100"><div class="text-slate-500">Fee/Sesi PT</div><div class="font-mono font-bold text-slate-900 mt-0.5">${rp(tr.pt_rate_per_session)}</div></div>
                    <div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100"><div class="text-emerald-700">Sesi Selesai</div><div class="font-mono font-bold text-emerald-800 mt-0.5">${safeNum(tr.sessions_done)} sesi</div></div>
                  </div>
                  <div class="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <div><span class="text-slate-500">Komisi Belum Dibayar:</span><strong class="block font-mono text-amber-700">${rp(tr.commission_unpaid)}</strong></div>
                    ${canEdit && safeNum(tr.commission_unpaid) > 0 ? `<button type="button" data-pay-comm="${esc(tr.id)}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800">Bayar Komisi</button>` : ''}
                  </div>
                </div>`).join('')}
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-100 font-display font-bold text-sm text-slate-900">Daftar Klien Paket Personal Trainer (${ptClients.length})</div>
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th class="px-4 py-2.5 text-left">Member</th>
                      <th class="px-4 py-2.5 text-left">Personal Trainer</th>
                      <th class="px-4 py-2.5 text-center">Sisa Kuota Sesi</th>
                      <th class="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${ptClients.length === 0 ? `<tr><td colspan="4" class="p-6 text-center text-slate-500">Belum ada member dengan paket Personal Trainer.</td></tr>` : ptClients.map((m) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="px-4 py-3"><div class="font-semibold text-slate-900">${esc(m.name)}</div><div class="font-mono text-[11px] text-slate-500">${esc(m.member_no)} · ${esc(m.notes || '-')}</div></td>
                        <td class="px-4 py-3 font-medium text-slate-700">${esc(m.pt_trainer_name || '-')}</td>
                        <td class="px-4 py-3 text-center font-mono font-bold ${safeNum(m.pt_sessions_left) <= 2 ? 'text-rose-600' : 'text-emerald-700'}">${safeNum(m.pt_sessions_left)} sesi</td>
                        <td class="px-4 py-3 text-right">
                          ${canEdit && safeNum(m.pt_sessions_left) > 0 ? `<button type="button" data-done-pt="${esc(m.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Catat 1 Sesi Selesai</button>` : `<span class="text-slate-400">Kuota Habis</span>`}
                        </td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
        container.querySelectorAll('[data-done-pt]').forEach((btn) => {
          btn.addEventListener('click', () => recordPtSession(freshTenant, btn.getAttribute('data-done-pt'), rerender));
        });
        container.querySelectorAll('[data-pay-comm]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const trId = btn.getAttribute('data-pay-comm');
            let paidAmt = 0;
            let trName = '';
            global.API.updateTenant(freshTenant.id, (t) => {
              const tr = ensureData(t).gym_trainers.find((x) => x.id === trId);
              if (!tr || safeNum(tr.commission_unpaid) <= 0) return;
              paidAmt = safeNum(tr.commission_unpaid);
              trName = tr.name;
              tr.commission_unpaid = 0;
              t.cashflow = t.cashflow || [];
              t.cashflow.unshift({
                id: makeId('cf-pt'),
                date: today(),
                type: 'out',
                category: 'Komisi Personal Trainer',
                desc: `Pembayaran komisi sesi PT — ${tr.name}`,
                amount: paidAmt,
                ref: 'PT-COMM',
              });
            });
            if (paidAmt > 0) {
              global.UI.toast(`Komisi ${trName} sebesar ${rp(paidAmt)} berhasil dibayarkan & dicatat di BKU.`, 'success');
              rerender();
            }
          });
        });
        refreshIconsSafe();
        return;
      }

      // 6. PORTAL MEMBER MANDIRI
      const qLower = String(VIEW_STATE.portalQuery || '').trim().toLowerCase();
      const foundMem = d.gym_members.find(
        (m) =>
          String(m.member_no || '').toLowerCase() === qLower ||
          String(m.name || '').toLowerCase().includes(qLower) ||
          String(m.phone || '').includes(qLower)
      ) || d.gym_members[0];

      const memStatus = foundMem ? effectiveMemberStatus(foundMem) : 'Expired';
      const memRemDays = foundMem ? daysUntil(foundMem.expires_at) : 0;
      const memPlan = foundMem ? d.gym_plans.find((p) => p.id === foundMem.plan_id) || d.gym_plans[0] : null;
      const memVisits = foundMem ? d.gym_checkins.filter((c) => c.member_id === foundMem.id).slice(0, 6) : [];

      container.innerHTML = `
        <div class="space-y-5 max-w-4xl mx-auto">
          <div class="bg-white rounded-2xl border border-slate-200 p-5">
            <h1 class="font-display font-extrabold text-xl text-slate-900">Portal Member — ${esc(freshTenant.name)}</h1>
            <p class="text-xs text-slate-500 mt-0.5">Masukkan Nomor Member (mis. <strong>GYM-001</strong>) untuk membuka Kartu Member Digital, cek sisa kuota &amp; jadwal kelas.</p>
            <form id="gym-portal-form" class="mt-3.5 flex gap-2">
              <input type="text" id="gym-portal-input" value="${esc(VIEW_STATE.portalQuery)}" placeholder="Masukkan No. Member (contoh: GYM-001)" class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Cek Pass</button>
            </form>
          </div>

          ${!foundMem ? `<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">Data member tidak ditemukan.</div>` : `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div class="p-4 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div class="font-mono text-xs text-emerald-400 font-bold">DIGITAL MEMBER PASS · ${esc(foundMem.member_no)}</div>
                  <div class="font-display font-extrabold text-xl mt-1">${esc(foundMem.name)}</div>
                  <div class="text-xs text-slate-300 mt-0.5">${esc(foundMem.plan_name)} · Berlaku s.d. <strong>${esc(foundMem.expires_at)}</strong></div>
                </div>
                <div class="text-right">
                  <div class="text-[11px] uppercase tracking-wider text-slate-400">Status Kartu</div>
                  <div class="font-display font-bold text-base ${memStatus === 'Aktif' ? 'text-emerald-400' : 'text-rose-400'}">${memStatus} (${memRemDays >= 0 ? `Sisa ${memRemDays} hr` : 'Expired'})</div>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-3 text-xs">
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-100"><div class="text-slate-500">Sisa Kuota Kelas</div><div class="font-mono font-bold text-slate-900 mt-1">${safeNum(foundMem.remaining_visits) > 0 ? `${foundMem.remaining_visits}x kelas` : 'Unlimited Gym'}</div></div>
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-100"><div class="text-slate-500">Sisa Sesi PT</div><div class="font-mono font-bold text-emerald-700 mt-1">${safeNum(foundMem.pt_sessions_left)} sesi</div></div>
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-100"><div class="text-slate-500">Coach / PT</div><div class="font-semibold text-slate-900 mt-1 truncate">${esc(foundMem.pt_trainer_name || 'Reguler')}</div></div>
              </div>

              ${memPlan ? `
                <div class="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div class="text-xs font-bold text-emerald-900">Perpanjang Paket ${esc(memPlan.name)} (${rp(memPlan.price)})</div>
                    <div class="text-xs text-emerald-800 mt-0.5">Bayar instan via QRIS Dinamis 0% potongan, lalu konfirmasi 1-klik ke WA resepsionis.</div>
                  </div>
                  <button type="button" id="gym-portal-qris-btn" class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Bayar via QRIS 0%</button>
                </div>` : ''}

              <div>
                <div class="text-xs font-bold text-slate-800 mb-2">Riwayat Kunjungan &amp; Kelas Terakhir</div>
                <div class="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden text-xs">
                  ${memVisits.length === 0 ? `<div class="p-4 text-slate-500">Belum ada riwayat check-in.</div>` : memVisits.map((v) => `
                    <div class="px-3.5 py-2.5 flex items-center justify-between">
                      <div><span class="font-semibold text-slate-800">${esc(v.entry_type)}</span> <span class="text-slate-400">· ${esc(v.note || '')}</span></div>
                      <span class="font-mono text-slate-500">${esc(v.checkin_date)} ${esc(v.checkin_time)}</span>
                    </div>`).join('')}
                </div>
              </div>
            </div>
          `}
        </div>
      `;
      const pForm = document.getElementById('gym-portal-form');
      if (pForm) {
        pForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const inp = document.getElementById('gym-portal-input');
          VIEW_STATE.portalQuery = inp ? inp.value : '';
          this.render(container, freshTenant, opts);
        });
      }
      const qBtn = document.getElementById('gym-portal-qris-btn');
      if (qBtn && foundMem && memPlan && typeof global.UI.openQrisModal === 'function') {
        qBtn.addEventListener('click', () => {
          global.UI.openQrisModal({
            tenant: freshTenant,
            amount: safeNum(memPlan.price),
            title: `Perpanjang ${memPlan.name}`,
            subtitle: `${foundMem.member_no} · ${foundMem.name} · QRIS 0%`,
            confirmLabel: 'Konfirmasi ke WA Studio',
            onConfirm: () => {
              global.UI.openWaModal({
                phone: (freshTenant.settings && freshTenant.settings.admin_wa) || '',
                recipientName: `Resepsionis ${freshTenant.name}`,
                title: 'Konfirmasi Perpanjangan Membership QRIS',
                message: `Halo Admin *${freshTenant.name}*, saya *${foundMem.name}* (${foundMem.member_no}) telah membayar perpanjangan paket *${memPlan.name}* sebesar *${rp(memPlan.price)}* via QRIS. Mohon diaktifkan. Terima kasih!`,
              });
            },
          });
        });
      }
      refreshIconsSafe();
    },
  };

  global.AppGym = AppGym;
})(window);
