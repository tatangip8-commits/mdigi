/* ============================================================================
   mdigi.my.id — Enterprise Operations & Financial Logic Suite
   Shared across all 7 verticals:
   1. Retur / Void Transaksi & Pengembalian Stok Otomatis
   2. Tutup Shift Kasir (Rekonsiliasi Laci Kas & Selisih Minus)
   3. Laporan Laba Rugi Bersih (Net Profit) & Ekspor Excel/CSV
   4. Buku Kasbon / Piutang Pelanggan & Hutang Supplier (Jatuh Tempo + WA)
   5. Harga Grosir Bertingkat & Poin Loyalitas Member (WA)
   6. Audit Log (Jejak Aktivitas Staf)
   7. Backup / Restore JSON & Sinkronisasi Cloud Multi-Perangkat
   ============================================================================ */
(function (global) {
  'use strict';

  function getActorLabel() {
    try {
      const app = global.BukasApp;
      if (app && app.state) {
        const role = app.state.tenantRole || 'owner';
        const user = app.state.tenantUserName || '';
        return user ? `${user} (${role})` : String(role).toUpperCase();
      }
    } catch (e) {}
    return 'ADMIN';
  }

  function nowTimestampISO() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function safeNonNeg(val, max = 10000000000) {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(max, Math.round(n));
  }

  function stripDangerousKeys(obj) {
    if (Array.isArray(obj)) return obj.map(stripDangerousKeys);
    if (!obj || typeof obj !== 'object') return obj;
    const out = {};
    Object.keys(obj).forEach((k) => {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      out[k] = stripDangerousKeys(obj[k]);
    });
    return out;
  }

  function csvEscape(v) {
    let s = String(v == null ? '' : v);
    // Defend against CSV/Excel formula injection (=, +, -, @)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function downloadTextFile(filename, content, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    } catch (e) {
      return false;
    }
  }

  function ensureEnterpriseArrays(tenant) {
    if (!tenant) return;
    if (!Array.isArray(tenant.audit_logs)) tenant.audit_logs = [];
    if (!Array.isArray(tenant.shifts)) tenant.shifts = [];
    if (!Array.isArray(tenant.ledger_debts)) tenant.ledger_debts = [];
    if (!Array.isArray(tenant.members)) tenant.members = [];
    if (!tenant.settings) tenant.settings = {};
    if (!tenant.settings.loyalty) {
      tenant.settings.loyalty = {
        earn_per_rp: 10000,
        point_value_rp: 500,
      };
    }
    if (!tenant.settings.cloud_sync) {
      tenant.settings.cloud_sync = {
        endpoint: '',
        token: '',
        last_backup_at: '',
        last_sync_at: '',
      };
    }
  }

  const EnterpriseSuite = {
    /* ========================================================================
       6. AUDIT LOG (JEJAK AKTIVITAS STAF)
       ======================================================================== */
    logAudit(tenantId, { action, category = 'Operasional', detail = '', severity = 'info', actor = '' }) {
      if (!tenantId || !global.API) return;
      API.updateTenant(tenantId, (t) => {
        ensureEnterpriseArrays(t);
        t.audit_logs.unshift({
          id: 'aud-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
          timestamp: nowTimestampISO(),
          date: todayISO(),
          actor: String(actor || getActorLabel()).slice(0, 80),
          category: String(category).slice(0, 60),
          action: String(action || 'Aktivitas').slice(0, 120),
          detail: String(detail || '').slice(0, 400),
          severity: ['info', 'medium', 'high'].includes(severity) ? severity : 'info',
        });
        if (t.audit_logs.length > 300) t.audit_logs.length = 300;
      });
    },

    /* ========================================================================
       5A. HARGA GROSIR BERTINGKAT (TIERED WHOLESALE HELPER)
       ======================================================================== */
    getEffectiveUnitPrice(item, qty) {
      const basePrice = Math.max(0, Number((item && item.price) || 0));
      const minQty = Math.max(0, Math.round(Number((item && item.wholesale_min_qty) || 0)));
      const wsPrice = Math.max(0, Number((item && item.wholesale_price) || 0));
      const q = Math.max(0, Number(qty || 0));
      if (minQty >= 2 && wsPrice > 0 && q >= minQty) {
        return {
          unitPrice: wsPrice,
          basePrice,
          isWholesale: true,
          minQty,
          savedPerUnit: Math.max(0, basePrice - wsPrice),
        };
      }
      return {
        unitPrice: basePrice,
        basePrice,
        isWholesale: false,
        minQty,
        savedPerUnit: 0,
      };
    },

    /* ========================================================================
       5B. POIN LOYALITAS MEMBER (BERBASIS NO. WA)
       ======================================================================== */
    findMemberByPhone(tenant, phone) {
      ensureEnterpriseArrays(tenant);
      const norm = normalizePhone(phone);
      if (!norm) return null;
      return (tenant.members || []).find((m) => normalizePhone(m.phone) === norm) || null;
    },

    getLoyaltyConfig(tenant) {
      ensureEnterpriseArrays(tenant);
      const cfg = (tenant && tenant.settings && tenant.settings.loyalty) || {};
      return {
        earnPerRp: Math.max(1000, Number(cfg.earn_per_rp) || 10000),
        pointValueRp: Math.max(100, Number(cfg.point_value_rp) || 500),
      };
    },

    recordMemberTransaction(tenantId, { phone, name, spentAmount, redeemedPoints = 0 }) {
      const norm = normalizePhone(phone);
      if (!norm) return null;
      const tBefore = API.getTenant(tenantId);
      if (!tBefore) return null;
      const lCfg = this.getLoyaltyConfig(tBefore);
      const safeSpent = safeNonNeg(spentAmount);
      const earned = Math.floor(safeSpent / lCfg.earnPerRp);
      const usedPts = safeNonNeg(redeemedPoints);
      let updatedMember = null;

      API.updateTenant(tenantId, (t) => {
        ensureEnterpriseArrays(t);
        let m = t.members.find((x) => normalizePhone(x.phone) === norm);
        if (!m) {
          m = {
            id: 'mem-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
            name: String(name || 'Pelanggan Member').trim() || 'Pelanggan Member',
            phone: norm,
            points: 0,
            total_spent: 0,
            tx_count: 0,
            joined_date: todayISO(),
            last_visit: todayISO(),
          };
          t.members.unshift(m);
        } else if (name && String(name).trim()) {
          m.name = String(name).trim();
        }
        const actualRedeem = Math.min(Number(m.points || 0), usedPts);
        m.points = Math.max(0, Number(m.points || 0) - actualRedeem + earned);
        m.total_spent = Number(m.total_spent || 0) + safeSpent;
        m.tx_count = Number(m.tx_count || 0) + 1;
        m.last_visit = todayISO();
        updatedMember = Object.assign({}, m, { earned_now: earned, redeemed_now: actualRedeem });
      });

      if (updatedMember && (updatedMember.redeemed_now > 0 || updatedMember.earned_now > 0)) {
        this.logAudit(tenantId, {
          category: 'Loyalitas Member',
          action: `Update Poin Member ${updatedMember.name}`,
          detail: `WA +${norm} · +${updatedMember.earned_now} poin${updatedMember.redeemed_now > 0 ? `, tukar -${updatedMember.redeemed_now} poin` : ''} · Saldo: ${updatedMember.points} poin`,
          severity: 'info',
        });
      }
      return updatedMember;
    },

    /* ========================================================================
       1. RETUR / VOID TRANSAKSI & PENGEMBALIAN STOK OTOMATIS
       ======================================================================== */
    voidTransaction(tenantId, { sourceType, recordId, id, reason }) {
      const targetId = recordId || id;
      const cleanReason = String(reason || '').trim();
      if (!cleanReason) {
        return { ok: false, error: 'Alasan retur / pembatalan wajib diisi.' };
      }

      let result = { ok: false, error: 'Transaksi tidak ditemukan.' };
      API.updateTenant(tenantId, (t) => {
        ensureEnterpriseArrays(t);
        let rec = null;
        let refNo = '';
        let refundAmt = 0;
        let restoredItems = [];

        if (sourceType === 'toko') {
          rec = (t.data.transactions || []).find((x) => x.id === targetId);
          if (!rec) return;
          if (rec.voided) {
            result = { ok: false, error: 'Transaksi ini sudah dibatalkan/diretur sebelumnya.' };
            return;
          }
          rec.voided = true;
          rec.void_reason = cleanReason;
          rec.voided_at = nowTimestampISO();
          rec.voided_by = getActorLabel();
          refNo = rec.receipt_no || rec.id;
          refundAmt = rec.method === 'Kasbon' ? 0 : safeNonNeg(rec.total);
          (rec.items || []).forEach((it) => {
            const p = (t.data.products || []).find((x) => x.id === it.product_id);
            if (p) {
              p.stock = Number(p.stock || 0) + Number(it.qty || 0);
              restoredItems.push(`${p.name} (+${it.qty})`);
            }
          });
          // Cancel open kasbon if this tx created one
          if (rec.method === 'Kasbon') {
            (t.ledger_debts || []).forEach((d) => {
              if (d.ref === refNo && d.status !== 'lunas') {
                d.paid = d.amount;
                d.status = 'void';
                d.notes = (d.notes ? d.notes + ' · ' : '') + 'Dibatalkan/Retur: ' + cleanReason;
              }
            });
          }
        } else if (sourceType === 'apotek') {
          rec = (t.data.sales || []).find((x) => x.id === targetId);
          if (!rec) return;
          if (rec.voided) {
            result = { ok: false, error: 'Nota apotek ini sudah diretur sebelumnya.' };
            return;
          }
          rec.voided = true;
          rec.void_reason = cleanReason;
          rec.voided_at = nowTimestampISO();
          rec.voided_by = getActorLabel();
          refNo = rec.receipt_no || rec.id;
          refundAmt = rec.method === 'Kasbon' ? 0 : safeNonNeg(rec.total);
          (rec.items || []).forEach((it) => {
            const m = (t.data.medicines || []).find((x) => x.id === (it.medicine_id || it.med_id));
            if (m) {
              m.stock = Number(m.stock || 0) + Number(it.qty || 0);
              restoredItems.push(`${m.name} (+${it.qty})`);
            }
          });
          if (rec.method === 'Kasbon') {
            (t.ledger_debts || []).forEach((d) => {
              if (d.ref === refNo && d.status !== 'lunas') {
                d.paid = d.amount;
                d.status = 'void';
                d.notes = (d.notes ? d.notes + ' · ' : '') + 'Dibatalkan/Retur: ' + cleanReason;
              }
            });
          }
        } else if (sourceType === 'bengkel') {
          rec = (t.data.orders || []).find((x) => x.id === targetId);
          if (!rec) return;
          if (rec.voided) {
            result = { ok: false, error: 'Work Order ini sudah dibatalkan sebelumnya.' };
            return;
          }
          rec.voided = true;
          rec.status = 'Dibatalkan / Retur';
          rec.void_reason = cleanReason;
          rec.voided_at = nowTimestampISO();
          rec.voided_by = getActorLabel();
          refNo = rec.wo_no || rec.id;
          refundAmt = safeNonNeg(rec.paid);
          (rec.items || []).forEach((it) => {
            if (it.kind === 'part') {
              const p = (t.data.parts || []).find((x) => x.id === it.ref_id);
              if (p) {
                p.stock = Number(p.stock || 0) + Number(it.qty || 0);
                restoredItems.push(`${p.name} (+${it.qty})`);
              }
            }
          });
        } else if (sourceType === 'percetakan' || sourceType === 'laundry') {
          rec = (t.data.orders || []).find((x) => x.id === targetId);
          if (!rec) return;
          if (rec.voided) {
            result = { ok: false, error: 'Order ini sudah dibatalkan sebelumnya.' };
            return;
          }
          rec.voided = true;
          rec.status = 'Dibatalkan / Retur';
          rec.void_reason = cleanReason;
          rec.voided_at = nowTimestampISO();
          rec.voided_by = getActorLabel();
          refNo = rec.order_no || rec.id;
          refundAmt = safeNonNeg(rec.paid);
        }

        if (!rec) return;

        if (refundAmt > 0) {
          if (!Array.isArray(t.cashflow)) t.cashflow = [];
          t.cashflow.push({
            id: 'cf-void-' + Date.now(),
            date: todayISO(),
            type: 'out',
            category: 'Retur / Pembatalan Nota',
            description: `Retur/Void ${refNo} — Alasan: ${cleanReason}`,
            amount: refundAmt,
            ref: 'VOID-' + refNo,
            is_refund: true,
          });
        }

        result = { ok: true, refNo, refundAmt, restoredItems };
      });

      if (result.ok) {
        this.logAudit(tenantId, {
          category: 'Retur & Void',
          action: `Retur / Void Nota ${result.refNo}`,
          detail: `Alasan: ${cleanReason} · Refund BKU: ${formatRp(result.refundAmt)}${result.restoredItems.length ? ' · Stok kembali: ' + result.restoredItems.join(', ') : ''}`,
          severity: 'high',
        });
      }
      return result;
    },

    openVoidModal(tenantId, { sourceType, recordId, id, refNo, amount, total, onDone }) {
      const targetId = recordId || id;
      const displayAmt = amount !== undefined ? amount : total || 0;
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-rose-200 bg-rose-50/70 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <i data-lucide="rotate-ccw" class="w-4 h-4 text-rose-600"></i>
              <h3 class="font-display font-bold text-base text-rose-900">Retur / Pembatalan (Void)</h3>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-rose-400 hover:bg-rose-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="ent-void-form" class="p-6 space-y-4">
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
              <div class="flex justify-between"><span class="text-slate-500">Nomor Nota</span><strong class="font-mono text-slate-900">${escapeHtml(refNo)}</strong></div>
              <div class="flex justify-between"><span class="text-slate-500">Nominal Nota</span><strong class="font-mono text-rose-700">${formatRp(displayAmt)}</strong></div>
            </div>
            <p class="text-xs text-slate-600 leading-relaxed">
              Tindakan ini akan menandai nota sebagai <strong>VOID / RETUR</strong>, mengembalikan stok barang secara otomatis, mencatat pengembalian kas di Buku Kas Umum (BKU), serta merekamnya di Audit Log Staf.
            </p>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Alasan Retur / Pembatalan *</label>
              <input type="text" name="reason" required placeholder="Contoh: Salah input jumlah / Pelanggan retur barang" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500" />
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
              <button type="submit" class="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700">Proses Retur</button>
            </div>
          </form>
        </div>
      `);
      refreshIcons();
      const form = document.getElementById('ent-void-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const reason = new FormData(form).get('reason');
          const res = this.voidTransaction(tenantId, { sourceType, recordId: targetId, reason });
          if (!res.ok) {
            UI.toast(res.error || 'Gagal memproses retur.', 'error');
            return;
          }
          UI.closeModal();
          UI.toast(`Nota ${res.refNo} berhasil diretur! Stok kembali & koreksi kas ${formatRp(res.refundAmt)} tercatat di BKU.`, 'warning');
          if (typeof onDone === 'function') onDone();
        });
      }
    },

    /* ========================================================================
       4. KASBON / PIUTANG PELANGGAN & HUTANG SUPPLIER
       ======================================================================== */
    addDebtEntry(tenantId, { kind = 'piutang', party_name, party_wa = '', amount, due_date, ref = '', notes = '' }) {
      const safeKind = kind === 'hutang' ? 'hutang' : 'piutang';
      const safeAmt = safeNonNeg(amount);
      if (!party_name || safeAmt <= 0) return null;
      let created = null;
      API.updateTenant(tenantId, (t) => {
        ensureEnterpriseArrays(t);
        created = {
          id: 'dbt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
          kind: safeKind,
          party_name: String(party_name).trim().slice(0, 100),
          party_wa: normalizePhone(party_wa),
          amount: safeAmt,
          paid: 0,
          date: todayISO(),
          due_date: due_date || offsetDateISO(7),
          ref: String(ref || (safeKind === 'piutang' ? 'KSB-' : 'HTG-') + Date.now().toString().slice(-4)).slice(0, 60),
          notes: String(notes || '').trim().slice(0, 250),
          status: 'aktif',
          payments: [],
        };
        t.ledger_debts.unshift(created);
      });
      if (created) {
        this.logAudit(tenantId, {
          category: safeKind === 'piutang' ? 'Kasbon Pelanggan' : 'Hutang Supplier',
          action: `Catat ${safeKind === 'piutang' ? 'Piutang/Kasbon' : 'Hutang'} ${created.party_name}`,
          detail: `Ref ${created.ref} · Nominal ${formatRp(created.amount)} · Jatuh Tempo ${formatDateID(created.due_date)}`,
          severity: 'info',
        });
      }
      return created;
    },

    payDebtInstallment(tenantId, debtId, payAmount, method = 'Tunai') {
      const amt = safeNonNeg(payAmount);
      if (amt <= 0) return { ok: false, error: 'Nominal pembayaran harus lebih dari Rp 0.' };
      let res = { ok: false, error: 'Data kasbon/hutang tidak ditemukan.' };
      API.updateTenant(tenantId, (t) => {
        ensureEnterpriseArrays(t);
        const d = t.ledger_debts.find((x) => x.id === debtId);
        if (!d) return;
        const remaining = Math.max(0, Number(d.amount) - Number(d.paid || 0));
        if (remaining <= 0) {
          res = { ok: false, error: 'Tagihan ini sudah lunas.' };
          return;
        }
        const applied = Math.min(remaining, amt);
        d.paid = Number(d.paid || 0) + applied;
        if (!Array.isArray(d.payments)) d.payments = [];
        d.payments.push({ date: todayISO(), amount: applied, method: String(method || 'Tunai') });
        if (d.paid >= d.amount) d.status = 'lunas';

        if (!Array.isArray(t.cashflow)) t.cashflow = [];
        const isPiutang = d.kind === 'piutang';
        t.cashflow.push({
          id: 'cf-dbt-' + Date.now(),
          date: todayISO(),
          type: isPiutang ? 'in' : 'out',
          category: isPiutang ? 'Pelunasan Kasbon / Piutang' : 'Pembayaran Hutang Supplier',
          description: `${isPiutang ? 'Terima cicilan/lunas kasbon' : 'Bayar hutang supplier'} ${d.party_name} (${method})`,
          amount: applied,
          ref: d.ref,
        });
        res = { ok: true, applied, debt: Object.assign({}, d) };
      });
      if (res.ok) {
        this.logAudit(tenantId, {
          category: res.debt.kind === 'piutang' ? 'Kasbon Pelanggan' : 'Hutang Supplier',
          action: `Pembayaran ${res.debt.ref} (${res.debt.party_name})`,
          detail: `Bayar ${formatRp(res.applied)} via ${method} · Sisa: ${formatRp(Math.max(0, res.debt.amount - res.debt.paid))}`,
          severity: 'info',
        });
      }
      return res;
    },

    /* ========================================================================
       3. PERHITUNGAN LABA RUGI BERSIH (NET PROFIT & LOSS) + EXPORT CSV
       ======================================================================== */
    computeNetProfitReport(tenant, selectedMonth = 'all', taxRatePct = 0) {
      const matchPeriod = (iso) => selectedMonth === 'all' || String(iso || '').startsWith(selectedMonth);
      const cf = (tenant.cashflow || []).filter((c) => matchPeriod(c.date));
      const totalCashIn = cf.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalCashOut = cf.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);

      // Compute Gross Sales & HPP (COGS) from vertical transactions (excluding voided)
      let grossRevenue = 0;
      let totalHpp = 0;
      let refundTotal = cf.filter((c) => c.type === 'out' && (c.is_refund || String(c.category || '').toLowerCase().includes('retur'))).reduce((s, c) => s + Number(c.amount || 0), 0);
      let hasItemizedHpp = false;

      if (tenant.app_type === 'toko') {
        hasItemizedHpp = true;
        const txs = ((tenant.data && tenant.data.transactions) || []).filter((tx) => !tx.voided && matchPeriod(tx.date));
        grossRevenue = txs.reduce((s, tx) => s + Number(tx.total || 0), 0);
        totalHpp = txs.reduce((s, tx) => s + Number(tx.cost_total || 0), 0);
      } else if (tenant.app_type === 'apotek') {
        hasItemizedHpp = true;
        const sales = ((tenant.data && tenant.data.sales) || []).filter((tx) => !tx.voided && matchPeriod(tx.date));
        grossRevenue = sales.reduce((s, tx) => s + Number(tx.total || 0), 0);
        totalHpp = sales.reduce((s, tx) => {
          if (tx.cost_total != null) return s + Number(tx.cost_total || 0);
          const itemCost = (tx.items || []).reduce((k, it) => k + Number(it.qty || 0) * Number(it.cost || 0), 0);
          return s + itemCost;
        }, 0);
      } else if (tenant.app_type === 'bengkel') {
        hasItemizedHpp = true;
        const orders = ((tenant.data && tenant.data.orders) || []).filter((o) => !o.voided && matchPeriod(o.date));
        grossRevenue = orders.reduce((s, o) => s + Number(o.paid || 0), 0);
        totalHpp = orders.reduce((s, o) => s + Number(o.cost_total || 0), 0);
      } else if (tenant.app_type === 'tokoonline') {
        hasItemizedHpp = true;
        const orders = ((tenant.data && tenant.data.orders) || []).filter((o) => o.status !== 'Batal' && matchPeriod(o.date));
        grossRevenue = orders.reduce((s, o) => s + Number(o.paid || o.total || 0), 0);
        totalHpp = orders.reduce((s, o) => s + Number(o.cost_total || 0), 0);
      }

      // Include non-sales cashflow income (or full cashIn for service/school verticals)
      const effectiveRevenue = hasItemizedHpp ? Math.max(grossRevenue, totalCashIn - refundTotal) : Math.max(0, totalCashIn - refundTotal);

      // Operating expenses = cashflow out excluding refunds (already net of revenue)
      const opexRows = cf.filter((c) => c.type === 'out' && !c.is_refund && !String(c.category || '').toLowerCase().includes('retur'));
      const opexByCat = {};
      opexRows.forEach((c) => {
        const cat = c.category || 'Operasional Lainnya';
        opexByCat[cat] = (opexByCat[cat] || 0) + Number(c.amount || 0);
      });
      const totalOpex = opexRows.reduce((s, c) => s + Number(c.amount || 0), 0);

      const grossProfit = effectiveRevenue - totalHpp;
      const operatingProfit = grossProfit - totalOpex;
      const safeTaxRate = Math.min(30, Math.max(0, Number(taxRatePct) || 0));
      const estimatedTax = operatingProfit > 0 ? Math.round((operatingProfit * safeTaxRate) / 100) : 0;
      const netProfit = operatingProfit - estimatedTax;
      const netMarginPct = effectiveRevenue > 0 ? Math.round((netProfit / effectiveRevenue) * 1000) / 10 : 0;

      return {
        period: selectedMonth,
        hasItemizedHpp,
        totalCashIn,
        totalCashOut,
        refundTotal,
        effectiveRevenue,
        totalHpp,
        grossProfit,
        opexByCat,
        totalOpex,
        operatingProfit,
        taxRate: safeTaxRate,
        estimatedTax,
        netProfit,
        netMarginPct,
      };
    },

    exportCashflowCsv(tenant, rows, selectedMonth) {
      const header = ['Tanggal', 'Referensi', 'Jenis', 'Kategori', 'Keterangan', 'Masuk (Rp)', 'Keluar (Rp)', 'Saldo Berjalan (Rp)'];
      const lines = [header.map(csvEscape).join(',')];
      rows.forEach((r) => {
        lines.push(
          [
            r.date || '',
            r.ref || '',
            r.type === 'in' ? 'Pemasukan' : 'Pengeluaran',
            r.category || '',
            r.description || r.desc || r.note || '',
            r.type === 'in' ? Number(r.amount || 0) : 0,
            r.type === 'out' ? Number(r.amount || 0) : 0,
            Number(r.running_balance || 0),
          ]
            .map(csvEscape)
            .join(',')
        );
      });
      const fname = `BKU-${(tenant.subdomain || 'usaha')}-${selectedMonth === 'all' ? 'semua' : selectedMonth}.csv`;
      const ok = downloadTextFile(fname, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
      UI.toast(ok ? `File ${fname} berhasil diunduh (siap buka di Excel).` : 'Gagal mengekspor CSV.', ok ? 'success' : 'error');
    },

    exportProfitLossCsv(tenant, report) {
      const dp = this.getDomainProfile(tenant && tenant.app_type);
      const lines = [
        [dp.reportPrintHeading, tenant.name].map(csvEscape).join(','),
        ['Periode', report.period === 'all' ? 'Semua Periode' : report.period].map(csvEscape).join(','),
        '',
        ['Komponen Keuangan', 'Nominal (Rp)'].map(csvEscape).join(','),
        [dp.reportRevenueLabel, report.effectiveRevenue].map(csvEscape).join(','),
      ];
      if (!dp.hideHppAndTax) {
        lines.push(['Harga Pokok Penjualan (HPP / Modal)', -report.totalHpp].map(csvEscape).join(','));
        lines.push(['Laba / Rugi Kotor', report.grossProfit].map(csvEscape).join(','));
      }
      Object.keys(report.opexByCat).forEach((cat) => {
        lines.push([`${dp.expenseRowPrefix}: ${cat}`, -report.opexByCat[cat]].map(csvEscape).join(','));
      });
      lines.push([dp.reportOpexLabel, -report.totalOpex].map(csvEscape).join(','));
      if (!dp.hideHppAndTax) {
        lines.push(['Laba / Rugi Operasional', report.operatingProfit].map(csvEscape).join(','));
        lines.push([`Estimasi Pajak (${report.taxRate}%)`, -report.estimatedTax].map(csvEscape).join(','));
      }
      lines.push([report.netProfit < 0 ? dp.reportNetNegative : dp.reportNetPositive, report.netProfit].map(csvEscape).join(','));
      lines.push([
        'Status',
        report.netProfit < 0 ? dp.csvStatusNegative : report.netProfit > 0 ? dp.csvStatusPositive : 'SEIMBANG',
      ].map(csvEscape).join(','));

      const fname = `${dp.reportCsvPrefix}-${(tenant.subdomain || 'lembaga')}-${report.period === 'all' ? 'semua' : report.period}.csv`;
      const ok = downloadTextFile(fname, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
      UI.toast(ok ? `Laporan ${fname} berhasil diunduh (Excel/CSV).` : 'Gagal mengekspor CSV.', ok ? 'success' : 'error');
    },

    /* ========================================================================
       7. BACKUP / RESTORE JSON & SINKRONISASI CLOUD MULTI-PERANGKAT
       ======================================================================== */
    buildTenantBackupPayload(tenant) {
      ensureEnterpriseArrays(tenant);
      const clone = stripDangerousKeys(JSON.parse(JSON.stringify(tenant)));
      // Never leak credential hashes inside portable operational backup
      if (clone.settings && clone.settings.auth) delete clone.settings.auth;
      return {
        format: 'mdigi-tenant-backup',
        schema_version: 2,
        exported_at: nowTimestampISO(),
        app_type: clone.app_type,
        subdomain: clone.subdomain,
        tenant_name: clone.name,
        payload: {
          name: clone.name,
          settings: clone.settings,
          data: clone.data,
          cashflow: clone.cashflow || [],
          shifts: clone.shifts || [],
          ledger_debts: clone.ledger_debts || [],
          members: clone.members || [],
          audit_logs: clone.audit_logs || [],
        },
      };
    },

    exportTenantBackupJson(tenant) {
      const bundle = this.buildTenantBackupPayload(tenant);
      const fname = `mdigi-backup-${(tenant.subdomain || 'tenant')}-${todayISO()}.json`;
      const ok = downloadTextFile(fname, JSON.stringify(bundle, null, 2), 'application/json;charset=utf-8');
      if (ok) {
        API.updateTenant(tenant.id, (t) => {
          ensureEnterpriseArrays(t);
          t.settings.cloud_sync.last_backup_at = nowTimestampISO();
        });
        this.logAudit(tenant.id, {
          category: 'Backup & Cloud',
          action: 'Export Backup JSON',
          detail: `Mengunduh arsip data ${fname}`,
          severity: 'medium',
        });
      }
      return ok;
    },

    restoreTenantBackupJson(tenantId, jsonText) {
      const current = API.getTenant(tenantId);
      if (!current) return { ok: false, error: 'Tenant tidak ditemukan.' };
      let parsed;
      try {
        parsed = JSON.parse(String(jsonText || ''));
      } catch (e) {
        return { ok: false, error: 'File bukan JSON yang valid.' };
      }
      if (!parsed || parsed.format !== 'mdigi-tenant-backup' || !parsed.payload || typeof parsed.payload !== 'object') {
        return { ok: false, error: 'Format file backup mdigi.my.id tidak dikenali.' };
      }
      if (parsed.app_type && parsed.app_type !== current.app_type) {
        return {
          ok: false,
          error: `Jenis aplikasi tidak cocok (Backup: ${parsed.app_type}, Aplikasi aktif: ${current.app_type}).`,
        };
      }
      const clean = stripDangerousKeys(parsed.payload);
      API.updateTenant(tenantId, (t) => {
        ensureEnterpriseArrays(t);
        const keepAuth = t.settings && t.settings.auth;
        if (clean.name && typeof clean.name === 'string') t.name = clean.name.trim().slice(0, 120) || t.name;
        if (clean.settings && typeof clean.settings === 'object') {
          const nextSettings = Object.assign({}, t.settings, clean.settings);
          if ('logo' in nextSettings) nextSettings.logo = sanitizeLogoUrl(nextSettings.logo);
          if (keepAuth) nextSettings.auth = keepAuth;
          t.settings = nextSettings;
        }
        if (clean.data && typeof clean.data === 'object') t.data = clean.data;
        if (Array.isArray(clean.cashflow)) t.cashflow = clean.cashflow;
        if (Array.isArray(clean.shifts)) t.shifts = clean.shifts;
        if (Array.isArray(clean.ledger_debts)) t.ledger_debts = clean.ledger_debts;
        if (Array.isArray(clean.members)) t.members = clean.members;
        if (Array.isArray(clean.audit_logs)) t.audit_logs = clean.audit_logs;
        ensureEnterpriseArrays(t);
        t.settings.cloud_sync.last_sync_at = nowTimestampISO();
      });
      this.logAudit(tenantId, {
        category: 'Backup & Cloud',
        action: 'Restore Data dari Backup JSON',
        detail: `Berhasil memulihkan snapshot dari ${parsed.exported_at || 'file backup'}`,
        severity: 'high',
      });
      return { ok: true };
    },

    async pushCloudSync(tenant) {
      ensureEnterpriseArrays(tenant);
      const endpoint = String((tenant.settings.cloud_sync && tenant.settings.cloud_sync.endpoint) || '').trim();
      const token = String((tenant.settings.cloud_sync && tenant.settings.cloud_sync.token) || '').trim();
      if (!/^https:\/\/[a-z0-9.-]+/i.test(endpoint)) {
        return { ok: false, error: 'URL Endpoint Cloud harus menggunakan HTTPS yang valid (misal https://api.domainanda.com/sync).' };
      }
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = 'Bearer ' + token;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(this.buildTenantBackupPayload(tenant)),
        });
        if (!resp.ok) return { ok: false, error: `Server cloud merespons HTTP ${resp.status}.` };
        API.updateTenant(tenant.id, (t) => {
          ensureEnterpriseArrays(t);
          t.settings.cloud_sync.last_sync_at = nowTimestampISO();
        });
        this.logAudit(tenant.id, {
          category: 'Backup & Cloud',
          action: 'Push Sinkronisasi Cloud',
          detail: `Berhasil mengirim snapshot ke ${endpoint}`,
          severity: 'info',
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: 'Gagal terhubung ke endpoint cloud (cek koneksi / CORS server).' };
      }
    },

    /* ========================================================================
       DOMAIN TERMINOLOGY PROFILE (Adaptif untuk 28 Aplikasi: Non-Profit vs Bisnis)
       ======================================================================== */
    getDomainProfile(appType) {
      const t = String(appType || 'toko');
      const itemNounMap = {
        toko: 'Produk',
        apotek: 'Obat & Alkes',
        bengkel: 'Sparepart & Jasa',
        percetakan: 'Bahan & Produk Cetak',
        laundry: 'Layanan Laundry',
        klinik: 'Tindakan & Layanan',
        sekolah: 'Pos Pembayaran',
        bimbel: 'Paket Bimbel & Kursus',
        pesantren: 'Pos Pembayaran Santri',
        paud: 'Pos SPP & Program',
        cucimobil: 'Paket Cuci & Add-On',
        barbershop: 'Jasa & Produk Barber',
        servishp: 'Perangkat & Jasa Servis',
        rental: 'Unit Aset Sewa',
        tokoonline: 'Produk Toko Online',
        undangan: 'Pos Amplop & Dana',
        kost: 'Unit Kamar & Tagihan',
        caferesto: 'Menu & Paket',
        rtrwnet: 'Paket Internet & Voucher',
        umroh: 'Paket Umroh & Haji',
        petshop: 'Layanan & Produk Petshop',
        gym: 'Paket Membership & Kelas',
        olahraga: 'Lapangan & Sewa Alat',
        koperasi: 'Pos Simpanan & Jasa',
        warga: 'Pos Iuran & Infaq',
        gereja: 'Pos Persembahan',
        ziswaf: 'Pos Dana ZISWAF',
        pamsimas: 'Tagihan Air Bersih m³',
        brilink: 'Layanan Agen BRILink & PPOB',
        banksampah: 'Penjualan Sampah Terpilah',
        catering: 'Paket Catering & Bakery PO',
        kontraktor: 'Termin Proyek Konstruksi',
        galongas: 'Produk Air Galon & Gas LPG',
        companyprofile: 'Prospek & Layanan Perusahaan',
        eoffice: 'Pos Anggaran & Kas',
        hris: 'Pos Kas & Payroll',
      };
      const itemNoun = itemNounMap[t] || 'Item';

      const baseCommercial = {
        isNonProfit: false,
        hideHppAndTax: false,
        mode: 'commercial',
        itemNoun,
        leaderLabel: 'Khusus Pemilik Usaha',
        analyticsTitle: 'Analitik Visual Owner',
        analyticsSubtitle: 'Transaksi aktif non-void',
        avgLabel: 'Rata-rata Penjualan / Hari',
        txNoun: 'trx',
        topItemTitle: `${itemNoun} Terlaris #1`,
        topItemEmpty: 'Belum ada data transaksi',
        topItemEmptyHint: 'Catat transaksi pertama untuk melihat peringkat',
        topChartTitle: `Perbandingan ${itemNoun} Terlaris`,
        topChartSubPrefix: 'item aktif terjual',
        topChartEmptyTitle: `Belum ada data ${itemNoun.toLowerCase()} terjual`,
        topChartEmptyDesc: 'Grafik perbandingan peringkat terlaris akan muncul otomatis setelah transaksi pertama tercatat.',
        metricAmountLabel: 'Omzet (Rp)',
        metricQtyLabel: 'Qty Terjual',
        unitNoun: 'unit',
        shareNoun: 'omzet',
        dailyTrendTitle: 'Tren Penjualan Harian',
        dailyTrendSubPrefix: 'Pergerakan omzet harian dibanding garis rata-rata',
        dailySeriesLabel: 'Omzet Harian',
        dailyTooltipPrefix: 'Omzet',
        monthlyCardLabel: 'Proyeksi Omzet Bulan Ini',
        monthlyChartTitle: 'Proyeksi Pendapatan Bulanan',
        monthlyChartSubPrefix: 'Aktual vs estimasi sisa bulan & proyeksi 3 bulan ke depan',
        monthlyStat1: 'Run-Rate Harian',
        monthlyStat2: 'Est. Akhir Bulan',
        monthlyStat3: 'Proyeksi 3 Bln',
        monthlyActualLabel: 'Pendapatan Aktual',
        monthlyRemainderLabel: 'Estimasi Sisa Bulan Ini',
        monthlyForecastLabel: 'Proyeksi Bulanan',
        scenarioLabels: { conservative: 'Konservatif', realistic: 'Realistis', optimistic: 'Optimis' },
        bkuSubtitle: 'Mutasi kas operasional tercatat otomatis dari transaksi kasir, pembayaran & pengeluaran.',
        bkuSurplusTitle: 'Laba / Untung Periode',
        bkuDeficitTitle: 'Rugi / Defisit Periode (Minus)',
        bkuSurplusStatus: 'Status: UNTUNG / SURPLUS',
        bkuDeficitStatus: 'Status: RUGI / MINUS (Pengeluaran > Pemasukan)',
        bkuNeutralStatus: 'Status: IMPAS (Break Even)',
        bkuAlertTitle: 'Catatan Keuangan Minus / Rugi Terdeteksi',
        bkuAlertWord: 'RUGI',
        reportTabLabel: 'Laba Rugi',
        reportTitle: 'Laporan Laba Rugi Bersih',
        reportSubtitle: 'Rekonsiliasi otomatis Omzet, HPP (Modal), Beban Operasional BKU & Estimasi Pajak.',
        reportRevenueLabel: 'Pendapatan / Omzet',
        reportOpexLabel: 'Total Beban Operasional',
        expenseRowPrefix: 'Beban',
        reportNetPositive: 'LABA BERSIH (NET PROFIT)',
        reportNetNegative: 'RUGI BERSIH (MINUS)',
        reportMarginLabel: 'Margin Bersih',
        reportStatementTitle: 'Rincian Laporan Laba Rugi (Income Statement)',
        reportPrintHeading: 'LAPORAN LABA RUGI BERSIH',
        reportCsvPrefix: 'LabaRugi',
        csvStatusPositive: 'UNTUNG BERSIH',
        csvStatusNegative: 'RUGI / MINUS',
        subTabs: ['bku', 'labarugi', 'shift', 'kasbon', 'audit'],
        kasbonTabLabel: 'Hutang & Piutang',
        powerHubLabel: 'Alat & Kasir',
        powerSectionLabel: 'Alat & Tambahan',
        powerSubTabs: ['pro_tools', 'pro_shift', 'pro_debts', 'pro_loyalty'],
        showQuickScan: true,
      };

      const makeNonProfit = (overrides) =>
        Object.assign({}, baseCommercial, {
          isNonProfit: true,
          hideHppAndTax: true,
          mode: 'nonprofit',
          analyticsSubtitle: 'Catatan kas & penerimaan aktif',
          avgLabel: 'Rata-rata Penerimaan / Hari',
          txNoun: 'catatan',
          topItemTitle: `${itemNoun} Utama #1`,
          topItemEmpty: 'Belum ada data penerimaan',
          topItemEmptyHint: 'Catat penerimaan pertama untuk melihat ringkasan kategori',
          topChartTitle: `Komposisi ${itemNoun}`,
          topChartSubPrefix: 'kategori tercatat',
          topChartEmptyTitle: `Belum ada data ${itemNoun.toLowerCase()}`,
          topChartEmptyDesc: 'Grafik komposisi kategori akan muncul otomatis setelah catatan penerimaan pertama tersimpan.',
          metricAmountLabel: 'Nominal (Rp)',
          metricQtyLabel: 'Frekuensi',
          unitNoun: 'kali',
          shareNoun: 'porsi',
          dailyTrendTitle: 'Tren Penerimaan Harian',
          dailyTrendSubPrefix: 'Pergerakan penerimaan harian dibanding rata-rata',
          dailySeriesLabel: 'Penerimaan Harian',
          dailyTooltipPrefix: 'Penerimaan',
          monthlyCardLabel: 'Estimasi Penerimaan Bulan Ini',
          monthlyChartTitle: 'Rekap & Estimasi Bulanan',
          monthlyChartSubPrefix: 'Realisasi aktual per bulan & estimasi 3 bulan berjalan',
          monthlyStat1: 'Rata-rata / Hari',
          monthlyStat2: 'Est. Akhir Bulan',
          monthlyStat3: 'Est. 3 Bln Berikutnya',
          monthlyActualLabel: 'Realisasi Aktual',
          monthlyRemainderLabel: 'Estimasi Sisa Bulan',
          monthlyForecastLabel: 'Estimasi Bulanan',
          scenarioLabels: { conservative: 'Rendah', realistic: 'Normal', optimistic: 'Tinggi' },
          bkuSurplusTitle: 'Surplus Kas Periode',
          bkuDeficitTitle: 'Defisit Kas Periode (Minus)',
          bkuSurplusStatus: 'Status: SURPLUS (Pemasukan > Pengeluaran)',
          bkuDeficitStatus: 'Status: DEFISIT / MINUS (Pengeluaran > Pemasukan)',
          bkuNeutralStatus: 'Status: SEIMBANG (Pemasukan = Pengeluaran)',
          bkuAlertTitle: 'Catatan Defisit Kas Terdeteksi',
          bkuAlertWord: 'DEFISIT',
          reportTabLabel: 'Surplus & Defisit',
          reportTitle: 'Laporan Surplus & Defisit Kas',
          reportSubtitle: 'Rekap transparansi penerimaan dana & realisasi pengeluaran operasional pada periode terpilih.',
          reportRevenueLabel: 'Total Penerimaan Dana',
          reportOpexLabel: 'Total Pengeluaran Operasional',
          expenseRowPrefix: 'Pengeluaran',
          reportNetPositive: 'SURPLUS KAS BERSIH',
          reportNetNegative: 'DEFISIT KAS BERSIH (MINUS)',
          reportMarginLabel: 'Rasio Surplus',
          reportStatementTitle: 'Rincian Realisasi Penerimaan & Pengeluaran Kas',
          reportPrintHeading: 'LAPORAN SURPLUS & DEFISIT KAS',
          reportCsvPrefix: 'LaporanKas',
          csvStatusPositive: 'SURPLUS',
          csvStatusNegative: 'DEFISIT / MINUS',
          subTabs: ['bku', 'labarugi', 'audit'],
          kasbonTabLabel: 'Piutang & Kewajiban',
          powerHubLabel: 'Alat & Ekspor',
          powerSectionLabel: 'Alat & Ekspor',
          powerSubTabs: ['pro_tools', 'pro_shift'],
          showQuickScan: false,
        }, overrides);

      if (t === 'gereja') {
        return makeNonProfit({
          leaderLabel: 'Khusus Majelis & Bendahara',
          analyticsTitle: 'Ringkasan Visual Persembahan & Kas',
          analyticsSubtitle: 'Rekap persembahan, perpuluhan & kas pelayanan aktif',
          avgLabel: 'Rata-rata Persembahan / Hari',
          dailyTrendTitle: 'Tren Persembahan & Penerimaan Harian',
          dailyTrendSubPrefix: 'Pergerakan persembahan & kas masuk dibanding rata-rata',
          dailySeriesLabel: 'Persembahan Harian',
          dailyTooltipPrefix: 'Persembahan',
          monthlyCardLabel: 'Estimasi Persembahan Bulan Ini',
          monthlyChartTitle: 'Rekap & Estimasi Persembahan Bulanan',
          monthlyActualLabel: 'Persembahan Aktual',
          bkuSubtitle: 'Mutasi kas gereja tercatat otomatis dari persembahan, perpuluhan, diakonia & pengeluaran pelayanan.',
          bkuAlertTitle: 'Catatan Defisit Kas Gereja Terdeteksi',
          reportTitle: 'Laporan Surplus & Defisit Kas Gereja',
          reportSubtitle: 'Rekap transparansi persembahan, perpuluhan, dana diakonia & realisasi pengeluaran pelayanan.',
          reportRevenueLabel: 'Total Persembahan & Penerimaan',
          reportOpexLabel: 'Pengeluaran Pelayanan & Operasional',
          reportPrintHeading: 'LAPORAN SURPLUS & DEFISIT KAS GEREJA',
          reportCsvPrefix: 'LaporanKasGereja',
        });
      }

      if (t === 'ziswaf') {
        return makeNonProfit({
          leaderLabel: 'Khusus Ketua LAZ, Amil & Bendahara',
          analyticsTitle: 'Ringkasan Visual Penghimpunan ZISWAF',
          analyticsSubtitle: 'Rekap penghimpunan Zakat, Infaq, Koin & Wakaf (PSAK 109)',
          avgLabel: 'Rata-rata Penghimpunan / Hari',
          dailyTrendTitle: 'Tren Penghimpunan ZISWAF Harian',
          dailyTrendSubPrefix: 'Pergerakan penghimpunan BSZ & Koin Infaq dibanding rata-rata',
          dailySeriesLabel: 'Penghimpunan Harian',
          dailyTooltipPrefix: 'Penghimpunan',
          monthlyCardLabel: 'Estimasi Penghimpunan Bulan Ini',
          monthlyChartTitle: 'Rekap & Estimasi Penghimpunan Bulanan',
          monthlyActualLabel: 'Penghimpunan Aktual',
          bkuSubtitle: 'Mutasi kas lembaga tercatat otomatis dari penghimpunan BSZ, setoran Koin Infaq & penyaluran 5 Pilar (BAST).',
          bkuAlertTitle: 'Catatan Defisit Kas Lembaga Terdeteksi',
          reportTitle: 'Laporan Surplus & Defisit Kas ZISWAF',
          reportSubtitle: 'Rekap transparansi penerimaan ZISWAF & realisasi penyaluran 8 Asnaf pada periode terpilih.',
          reportRevenueLabel: 'Total Penghimpunan ZISWAF',
          reportOpexLabel: 'Total Penyaluran & Operasional Amil',
          reportPrintHeading: 'LAPORAN SURPLUS & DEFISIT KAS ZISWAF',
          reportCsvPrefix: 'LaporanKasZiswaf',
        });
      }

      if (t === 'pamsimas') {
        return makeNonProfit({
          leaderLabel: 'Khusus Ketua & Bendahara KPSPAMS',
          analyticsTitle: 'Ringkasan Visual Tagihan Air Desa',
          analyticsSubtitle: 'Rekap pembayaran rekening air m³ & kas KPSPAMS/HIPPAM aktif',
          avgLabel: 'Rata-rata Penerimaan Air / Hari',
          dailyTrendTitle: 'Tren Penerimaan Rekening Air Harian',
          dailyTrendSubPrefix: 'Pergerakan pelunasan tagihan air dibanding rata-rata',
          dailySeriesLabel: 'Penerimaan Air Harian',
          dailyTooltipPrefix: 'Penerimaan Air',
          monthlyCardLabel: 'Estimasi Penerimaan Bulan Ini',
          monthlyChartTitle: 'Rekap & Estimasi Penerimaan Air Bulanan',
          monthlyActualLabel: 'Penerimaan Aktual',
          bkuSubtitle: 'Mutasi kas KPSPAMS/HIPPAM tercatat otomatis dari pelunasan rekening air, biaya pasang & operasional pipa.',
          bkuAlertTitle: 'Catatan Defisit Kas KPSPAMS Terdeteksi',
          reportTitle: 'Laporan Surplus & Defisit Kas KPSPAMS',
          reportSubtitle: 'Rekap transparansi penerimaan iuran air bersih warga & biaya perawatan pompa/jaringan.',
          reportRevenueLabel: 'Total Penerimaan Rekening Air',
          reportOpexLabel: 'Biaya Operasional & Perawatan Jaringan',
          reportPrintHeading: 'LAPORAN SURPLUS & DEFISIT KAS KPSPAMS',
          reportCsvPrefix: 'LaporanKasPamsimas',
        });
      }

      if (t === 'banksampah') {
        return makeNonProfit({
          leaderLabel: 'Khusus Pengurus Bank Sampah Unit',
          analyticsTitle: 'Ringkasan Visual Bank Sampah Digital',
          analyticsSubtitle: 'Rekap penjualan pengepul/BSI, tabungan nasabah & kas BSU',
          avgLabel: 'Rata-rata Penjualan Pengepul / Hari',
          dailyTrendTitle: 'Tren Penjualan Sampah Terpilah Harian',
          dailyTrendSubPrefix: 'Pergerakan realisasi jual gudang ke pengepul/BSI dibanding rata-rata',
          dailySeriesLabel: 'Penjualan Sampah Harian',
          dailyTooltipPrefix: 'Penjualan',
          monthlyCardLabel: 'Estimasi Penjualan Bulan Ini',
          monthlyChartTitle: 'Rekap & Estimasi Penjualan Sampah Bulanan',
          monthlyActualLabel: 'Penjualan Aktual',
          bkuSubtitle: 'Mutasi kas BSU tercatat otomatis dari penjualan ke pengepul/BSI, pencairan tabungan nasabah & operasional.',
          bkuAlertTitle: 'Catatan Defisit Kas Bank Sampah Terdeteksi',
          reportTitle: 'Laporan Surplus & Defisit Kas Bank Sampah',
          reportSubtitle: 'Rekap transparansi omzet penjualan sampah terpilah, pencairan nasabah & operasional BSU.',
          reportRevenueLabel: 'Total Penjualan ke Pengepul / BSI',
          reportOpexLabel: 'Pencairan Tabungan & Operasional BSU',
          reportPrintHeading: 'LAPORAN SURPLUS & DEFISIT KAS BANK SAMPAH',
          reportCsvPrefix: 'LaporanKasBankSampah',
        });
      }

      if (t === 'warga') {
        return makeNonProfit({
          leaderLabel: 'Khusus Pengurus RT/RW & DKM',
          analyticsTitle: 'Ringkasan Visual Iuran & Kas Warga',
          analyticsSubtitle: 'Rekap iuran warga, infaq & kas lingkungan aktif',
          avgLabel: 'Rata-rata Kas Masuk / Hari',
          dailyTrendTitle: 'Tren Iuran & Kas Masuk Harian',
          dailySeriesLabel: 'Kas Masuk Harian',
          dailyTooltipPrefix: 'Kas Masuk',
          monthlyCardLabel: 'Estimasi Kas Masuk Bulan Ini',
          monthlyChartTitle: 'Rekap & Estimasi Kas Bulanan',
          bkuSubtitle: 'Mutasi kas lingkungan & masjid tercatat otomatis dari iuran warga, infaq, zakat & pengeluaran kegiatan.',
          reportTitle: 'Laporan Surplus & Defisit Kas RT/RW & DKM',
          reportSubtitle: 'Rekap transparansi iuran warga, infaq masjid & realisasi pengeluaran lingkungan.',
          reportRevenueLabel: 'Total Iuran, Infaq & Penerimaan',
          reportOpexLabel: 'Pengeluaran Lingkungan & Masjid',
          reportPrintHeading: 'LAPORAN SURPLUS & DEFISIT KAS RT/RW & DKM',
          reportCsvPrefix: 'LaporanKasWarga',
        });
      }

      if (t === 'sekolah' || t === 'pesantren' || t === 'paud') {
        const orgLabel = t === 'pesantren' ? 'Pondok Pesantren' : t === 'paud' ? 'PAUD / Daycare' : 'Sekolah';
        const leaderMap = {
          sekolah: 'Khusus Kepala Sekolah & Bendahara',
          pesantren: 'Khusus Pimpinan Pondok & Bendahara',
          paud: 'Khusus Pengelola PAUD & Bendahara',
        };
        return makeNonProfit({
          mode: 'education',
          leaderLabel: leaderMap[t],
          analyticsTitle: `Ringkasan Visual Kas & Penerimaan ${orgLabel}`,
          analyticsSubtitle: 'Rekap pembayaran SPP/tagihan & penerimaan kas aktif',
          bkuSubtitle: `Mutasi kas ${orgLabel.toLowerCase()} tercatat otomatis dari pembayaran SPP/tagihan, dana masuk & pengeluaran operasional.`,
          reportTitle: `Laporan Surplus & Defisit Kas ${orgLabel}`,
          reportSubtitle: `Rekap transparansi penerimaan SPP/tagihan & realisasi pengeluaran operasional ${orgLabel.toLowerCase()}.`,
          reportRevenueLabel: 'Total Penerimaan SPP & Dana Masuk',
          reportOpexLabel: 'Pengeluaran Operasional & Gaji',
          reportPrintHeading: `LAPORAN SURPLUS & DEFISIT KAS ${orgLabel.toUpperCase()}`,
          reportCsvPrefix: `LaporanKas-${t}`,
        });
      }

      if (t === 'eoffice') {
        return makeNonProfit({
          mode: 'institution',
          leaderLabel: 'Khusus Pimpinan & Sekretariat',
          analyticsTitle: 'Ringkasan Visual Kas & Anggaran Instansi',
          analyticsSubtitle: 'Catatan realisasi anggaran & operasional aktif',
          bkuSubtitle: 'Mutasi kas sekretariat tercatat otomatis dari realisasi anggaran, dana kegiatan & pengeluaran dinas.',
          reportTitle: 'Laporan Realisasi Anggaran & Kas Instansi',
          reportRevenueLabel: 'Total Dana Masuk / Anggaran',
          reportOpexLabel: 'Realisasi Pengeluaran Dinas',
          reportPrintHeading: 'LAPORAN REALISASI ANGGARAN & KAS',
          reportCsvPrefix: 'RealisasiKas',
        });
      }

      if (t === 'hris') {
        return makeNonProfit({
          mode: 'institution',
          leaderLabel: 'Khusus HRD & Manajemen',
          analyticsTitle: 'Ringkasan Visual Kas & Penggajian',
          analyticsSubtitle: 'Catatan mutasi kas operasional & payroll aktif',
          bkuSubtitle: 'Mutasi kas tercatat otomatis dari dana operasional, penggajian karyawan, kasbon & pengeluaran kantor.',
          reportTitle: 'Laporan Realisasi Kas & Penggajian',
          reportRevenueLabel: 'Total Dana Operasional Masuk',
          reportOpexLabel: 'Total Pengeluaran & Penggajian',
          reportPrintHeading: 'LAPORAN REALISASI KAS & PENGGAJIAN',
          reportCsvPrefix: 'RealisasiPayroll',
          subTabs: ['bku', 'labarugi', 'kasbon', 'audit'],
          kasbonTabLabel: 'Kasbon Karyawan',
          powerSubTabs: ['pro_tools', 'pro_debts'],
        });
      }

      if (t === 'undangan') {
        return makeNonProfit({
          mode: 'institution',
          leaderLabel: 'Khusus Tuan Rumah & Panitia',
          analyticsTitle: 'Ringkasan Visual Amplop & Dana Acara',
          analyticsSubtitle: 'Catatan amplop digital & dana operasional acara',
          avgLabel: 'Rata-rata Amplop / Hari',
          dailyTrendTitle: 'Tren Amplop & Dana Masuk Harian',
          monthlyCardLabel: 'Estimasi Dana Bulan Ini',
          monthlyChartTitle: 'Rekap Amplop & Dana Bulanan',
          bkuSubtitle: 'Mutasi dana acara tercatat otomatis dari amplop digital tamu, dana panitia & pengeluaran vendor.',
          reportTabLabel: 'Rekap Dana',
          reportTitle: 'Rekap Dana & Pengeluaran Acara',
          reportRevenueLabel: 'Total Amplop & Dana Masuk',
          reportOpexLabel: 'Total Pengeluaran Acara',
          reportPrintHeading: 'REKAP DANA & PENGELUARAN ACARA',
          reportCsvPrefix: 'RekapDanaAcara',
        });
      }

      if (t === 'companyprofile') {
        return makeNonProfit({
          mode: 'institution',
          leaderLabel: 'Khusus Owner & Manajemen Perusahaan',
          analyticsTitle: 'Ringkasan Aktivitas Website & Prospek',
          analyticsSubtitle: 'Rekap anggaran pemasaran & aktivitas website profil perusahaan',
          avgLabel: 'Rata-rata Arus / Hari',
          dailyTrendTitle: 'Tren Aktivitas Harian',
          monthlyCardLabel: 'Estimasi Bulan Ini',
          monthlyChartTitle: 'Rekap Bulanan',
          bkuSubtitle: 'Catatan kas operasional pemasaran, domain, dan aktivitas profil perusahaan.',
          reportTabLabel: 'Rekap Kas',
          reportTitle: 'Rekap Kas & Biaya Operasional Website',
          reportRevenueLabel: 'Total Pemasukan',
          reportOpexLabel: 'Total Biaya Operasional',
          reportPrintHeading: 'REKAP KAS OPERASIONAL PERUSAHAAN',
          reportCsvPrefix: 'RekapKasPerusahaan',
        });
      }

      if (t === 'koperasi') {
        return makeNonProfit({
          isNonProfit: false,
          mode: 'cooperative',
          leaderLabel: 'Khusus Pengurus & Pengawas Koperasi',
          analyticsTitle: 'Ringkasan Visual Kas & Simpan Pinjam',
          analyticsSubtitle: 'Aktivitas simpanan, angsuran & jasa koperasi aktif',
          avgLabel: 'Rata-rata Arus Masuk / Hari',
          dailyTrendTitle: 'Tren Arus Masuk Koperasi Harian',
          monthlyCardLabel: 'Estimasi Arus Masuk Bulan Ini',
          monthlyChartTitle: 'Rekap & Estimasi Arus Bulanan',
          bkuSubtitle: 'Mutasi kas koperasi tercatat otomatis dari simpanan anggota, angsuran pinjaman, jasa & biaya operasional.',
          reportTabLabel: 'Laporan SHU',
          reportTitle: 'Laporan Sisa Hasil Usaha (SHU)',
          reportSubtitle: 'Rekap pendapatan jasa koperasi & beban operasional untuk perhitungan Sisa Hasil Usaha (SHU).',
          reportRevenueLabel: 'Total Pendapatan & Jasa Koperasi',
          reportOpexLabel: 'Beban Operasional Koperasi',
          reportNetPositive: 'SISA HASIL USAHA (SHU POSITIF)',
          reportNetNegative: 'DEFISIT PERIODE (MINUS)',
          reportPrintHeading: 'LAPORAN SISA HASIL USAHA (SHU)',
          reportCsvPrefix: 'LaporanSHU',
          subTabs: ['bku', 'labarugi', 'kasbon', 'audit'],
          kasbonTabLabel: 'Piutang & Kewajiban',
          powerSubTabs: ['pro_tools', 'pro_debts', 'pro_shift'],
        });
      }

      // Commercial apps with cleaner non-retail scanner visibility
      const noQuickScanApps = new Set(['kost', 'umroh']);
      if (noQuickScanApps.has(t)) {
        return Object.assign({}, baseCommercial, { showQuickScan: false });
      }
      return baseCommercial;
    },

    /* ========================================================================
       SHARED UI HUB: SUB-TABS DI HALAMAN ARUS KAS / OPERASIONAL
       ======================================================================== */
    renderEnterpriseTabsNav(activeSubTab, tenant) {
      ensureEnterpriseArrays(tenant);
      const dp = this.getDomainProfile(tenant && tenant.app_type);
      const openDebts = (tenant.ledger_debts || []).filter((d) => d.status === 'aktif' && Number(d.amount) > Number(d.paid || 0)).length;
      const highAudits = (tenant.audit_logs || []).filter((a) => a.severity === 'high').length;
      const allTabDefs = {
        bku: { id: 'bku', label: 'Buku Kas (BKU)', icon: 'book-open' },
        labarugi: { id: 'labarugi', label: dp.reportTabLabel, icon: 'trending-up' },
        shift: { id: 'shift', label: 'Tutup Shift', icon: 'lock' },
        kasbon: { id: 'kasbon', label: `${dp.kasbonTabLabel}${openDebts > 0 ? ' (' + openDebts + ')' : ''}`, icon: 'hand-coins' },
        audit: { id: 'audit', label: `Audit Log${highAudits > 0 ? ' (' + highAudits + ')' : ''}`, icon: 'shield-alert' },
      };
      const tabs = (dp.subTabs || ['bku', 'labarugi', 'audit']).map((id) => allTabDefs[id]).filter(Boolean);
      return `
        <div class="w-full overflow-x-auto no-scrollbar">
          <div class="inline-flex sm:flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-xs min-w-max sm:min-w-0">
            ${tabs
              .map(
                (tb) => `
              <button type="button" data-ent-subtab="${tb.id}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeSubTab === tb.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }">
                <i data-lucide="${tb.icon}" class="w-3.5 h-3.5 shrink-0"></i>
                <span>${tb.label}</span>
              </button>`
              )
              .join('')}
          </div>
        </div>
      `;
    },

    renderSubTabContent(subTab, container, tenant, { readOnly, onMutate }) {
      ensureEnterpriseArrays(tenant);
      const reload = () => {
        const fresh = API.getTenant(tenant.id);
        UI.renderCashflowView(container, fresh, { readOnly, onMutate });
      };

      if (subTab === 'labarugi') {
        this.renderLabaRugiSubView(container, tenant, { readOnly, onMutate, reload });
      } else if (subTab === 'shift') {
        this.renderShiftSubView(container, tenant, { readOnly, onMutate, reload });
      } else if (subTab === 'kasbon') {
        this.renderKasbonSubView(container, tenant, { readOnly, onMutate, reload });
      } else if (subTab === 'member') {
        this.renderMemberSubView(container, tenant, { readOnly, onMutate, reload });
      } else if (subTab === 'audit') {
        this.renderAuditSubView(container, tenant, { readOnly, onMutate, reload });
      }
    },

    /* ---------------- SUB-TAB 2: LAPORAN LABA RUGI / SURPLUS-DEFISIT & EXPORT EXCEL/CSV ---------------- */
    renderLabaRugiSubView(container, tenant, { readOnly, reload }) {
      const dp = this.getDomainProfile(tenant && tenant.app_type);
      const allMonths = Array.from(
        new Set([currentMonthISO(), ...(tenant.cashflow || []).map((c) => (c.date || '').slice(0, 7)).filter(Boolean)])
      ).sort().reverse();
      const selectedMonth = container.dataset.cfMonth || 'all';
      const defaultTax = dp.hideHppAndTax ? 0 : 0.5;
      const taxRate = dp.hideHppAndTax ? 0 : Number(container.dataset.plTaxRate != null ? container.dataset.plTaxRate : defaultTax);
      const r = this.computeNetProfitReport(tenant, selectedMonth, taxRate);
      if (dp.hideHppAndTax) {
        r.totalHpp = 0;
        r.grossProfit = r.effectiveRevenue;
        r.operatingProfit = r.effectiveRevenue - r.totalOpex;
        r.estimatedTax = 0;
        r.netProfit = r.operatingProfit;
        r.netMarginPct = r.effectiveRevenue > 0 ? Math.round((r.netProfit / r.effectiveRevenue) * 1000) / 10 : 0;
      }
      const isLoss = r.netProfit < 0;

      container.innerHTML = `
        <div class="space-y-5">
          ${this.renderEnterpriseTabsNav('labarugi', tenant)}

          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="font-display text-lg sm:text-xl font-bold text-slate-900">${escapeHtml(dp.reportTitle)}</h2>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${escapeHtml(dp.reportSubtitle)}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="pl-month-filter" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700">
                <option value="all" ${selectedMonth === 'all' ? 'selected' : ''}>Semua Periode</option>
                ${allMonths.map((m) => `<option value="${m}" ${selectedMonth === m ? 'selected' : ''}>Periode ${m}</option>`).join('')}
              </select>
              ${
                dp.hideHppAndTax
                  ? ''
                  : `<select id="pl-tax-rate" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700">
                      <option value="0" ${taxRate === 0 ? 'selected' : ''}>Pajak 0% (Tanpa Pajak)</option>
                      <option value="0.5" ${taxRate === 0.5 ? 'selected' : ''}>PPh Final UMKM 0,5%</option>
                      <option value="11" ${taxRate === 11 ? 'selected' : ''}>PPN 11%</option>
                    </select>`
              }
              <button type="button" id="pl-export-csv" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                <i data-lucide="file-spreadsheet" class="w-4 h-4 shrink-0"></i> <span>Ekspor Excel</span>
              </button>
              <button type="button" id="pl-print-a4" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
                <i data-lucide="printer" class="w-4 h-4 shrink-0"></i> <span>Cetak A4</span>
              </button>
            </div>
          </div>

          <!-- KPI Ringkasan -->
          <div class="grid grid-cols-1 sm:grid-cols-2 ${dp.hideHppAndTax ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">${escapeHtml(dp.reportRevenueLabel)}</div>
              <div class="font-mono text-xl font-bold text-slate-900 mt-1.5 tabular-nums">${formatRp(r.effectiveRevenue)}</div>
              <div class="text-[11px] text-slate-500 mt-1">${dp.hideHppAndTax ? 'Total kas masuk tercatat di BKU' : `Retur / Void: ${formatRp(r.refundTotal)}`}</div>
            </div>
            ${
              dp.hideHppAndTax
                ? ''
                : `<div class="bg-white rounded-xl border border-slate-200 p-4">
                    <div class="text-xs text-slate-500 font-medium">Laba / Rugi Kotor</div>
                    <div class="font-mono text-xl font-bold ${r.grossProfit < 0 ? 'text-rose-600' : 'text-emerald-600'} mt-1.5 tabular-nums">${formatSignedRp(r.grossProfit)}</div>
                    <div class="text-[11px] text-slate-500 mt-1">HPP / Modal: ${formatRp(r.totalHpp)}</div>
                  </div>`
            }
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">${escapeHtml(dp.reportOpexLabel)}</div>
              <div class="font-mono text-xl font-bold text-rose-600 mt-1.5 tabular-nums">${formatRp(r.totalOpex)}</div>
              <div class="text-[11px] text-slate-500 mt-1">${Object.keys(r.opexByCat).length} kategori pengeluaran BKU</div>
            </div>
            <div class="rounded-xl border p-4 ${isLoss ? 'bg-rose-50 border-rose-300' : 'bg-emerald-50/70 border-emerald-300'}">
              <div class="text-xs font-bold ${isLoss ? 'text-rose-800' : 'text-emerald-800'}">${escapeHtml(isLoss ? dp.reportNetNegative : dp.reportNetPositive)}</div>
              <div class="font-mono text-xl font-extrabold ${isLoss ? 'text-rose-700' : 'text-emerald-700'} mt-1.5 tabular-nums">${formatSignedRp(r.netProfit)}</div>
              <div class="text-[11px] font-semibold ${isLoss ? 'text-rose-700' : 'text-emerald-700'} mt-1">${escapeHtml(dp.reportMarginLabel)}: ${r.netMarginPct}%</div>
            </div>
          </div>

          ${
            isLoss
              ? `<div class="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3.5 flex items-start gap-3">
                  <i data-lucide="alert-triangle" class="w-5 h-5 text-rose-600 shrink-0 mt-0.5"></i>
                  <div class="text-xs sm:text-sm text-rose-900">
                    ${
                      dp.hideHppAndTax
                        ? `<strong>Peringatan Defisit Kas:</strong> Pengeluaran melebihi penerimaan sebesar <strong class="font-mono">${formatRp(Math.abs(r.netProfit))}</strong> pada periode ini. Evaluasi pos pengeluaran (${formatRp(r.totalOpex)}) agar kas tetap sehat.`
                        : `<strong>Peringatan Rugi Bersih:</strong> Usaha mengalami kerugian bersih sebesar <strong class="font-mono">${formatRp(r.netProfit)}</strong> pada periode ini. Evaluasi biaya operasional (${formatRp(r.totalOpex)}) atau margin jual produk Anda.`
                    }
                  </div>
                </div>`
              : ''
          }

          <!-- Rincian Statement Keuangan -->
          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-display font-bold text-sm text-slate-900">${escapeHtml(dp.reportStatementTitle)}</h3>
              <span class="text-xs font-mono text-slate-500">${selectedMonth === 'all' ? 'Semua Periode' : 'Periode ' + selectedMonth}</span>
            </div>
            <div class="divide-y divide-slate-100 text-sm">
              <div class="px-5 py-3 flex items-center justify-between gap-3"><span class="font-medium text-slate-700">1. ${escapeHtml(dp.reportRevenueLabel)}</span><span class="font-mono font-bold text-slate-900 shrink-0 tabular-nums">${formatRp(r.effectiveRevenue)}</span></div>
              ${
                dp.hideHppAndTax
                  ? ''
                  : `<div class="px-5 py-3 flex items-center justify-between gap-3"><span class="text-slate-600">2. Harga Pokok Penjualan (HPP / Modal Barang)</span><span class="font-mono text-rose-600 shrink-0 tabular-nums">${r.totalHpp > 0 ? '-' + formatRp(r.totalHpp) : 'Rp 0'}</span></div>
                     <div class="px-5 py-3 flex items-center justify-between gap-3 bg-slate-50/80"><span class="font-bold text-slate-900">Laba / Rugi Kotor (Gross Profit)</span><span class="font-mono font-bold ${r.grossProfit < 0 ? 'text-rose-600' : 'text-emerald-700'} shrink-0 tabular-nums">${formatSignedRp(r.grossProfit)}</span></div>`
              }
              ${
                Object.keys(r.opexByCat).length === 0
                  ? `<div class="px-5 py-3 text-xs text-slate-400">Belum ada catatan pengeluaran pada periode ini.</div>`
                  : Object.entries(r.opexByCat)
                      .map(
                        ([cat, val]) => `
                    <div class="px-5 py-2.5 flex items-center justify-between gap-3 text-xs pl-8">
                      <span class="text-slate-600 truncate">${escapeHtml(dp.expenseRowPrefix)}: ${escapeHtml(cat)}</span>
                      <span class="font-mono text-rose-600 shrink-0 tabular-nums">-${formatRp(val)}</span>
                    </div>`
                      )
                      .join('')
              }
              <div class="px-5 py-3 flex items-center justify-between gap-3"><span class="font-medium text-slate-700">${dp.hideHppAndTax ? '2' : '3'}. ${escapeHtml(dp.reportOpexLabel)}</span><span class="font-mono font-semibold text-rose-600 shrink-0 tabular-nums">-${formatRp(r.totalOpex)}</span></div>
              ${
                dp.hideHppAndTax
                  ? ''
                  : `<div class="px-5 py-3 flex items-center justify-between gap-3"><span class="text-slate-600">4. Estimasi Pajak Usaha (${r.taxRate}%)</span><span class="font-mono text-slate-700 shrink-0 tabular-nums">-${formatRp(r.estimatedTax)}</span></div>`
              }
              <div class="px-5 py-4 flex flex-wrap items-center justify-between gap-3 ${isLoss ? 'bg-rose-50' : 'bg-emerald-50/70'}">
                <span class="font-display font-bold text-sm sm:text-base ${isLoss ? 'text-rose-900' : 'text-emerald-900'}">${escapeHtml(isLoss ? dp.reportNetNegative : dp.reportNetPositive)}</span>
                <span class="font-mono text-lg font-extrabold ${isLoss ? 'text-rose-700' : 'text-emerald-700'} tabular-nums">${formatSignedRp(r.netProfit)}</span>
              </div>
            </div>
          </div>
        </div>
      `;

      refreshIcons();
      this.bindSubTabButtons(container, tenant, { readOnly, reload });

      const mSel = document.getElementById('pl-month-filter');
      if (mSel) mSel.addEventListener('change', () => { container.dataset.cfMonth = mSel.value; reload(); });
      const tSel = document.getElementById('pl-tax-rate');
      if (tSel) tSel.addEventListener('change', () => { container.dataset.plTaxRate = tSel.value; reload(); });
      const csvBtn = document.getElementById('pl-export-csv');
      if (csvBtn) csvBtn.addEventListener('click', () => this.exportProfitLossCsv(tenant, r));
      const printBtn = document.getElementById('pl-print-a4');
      if (printBtn) {
        printBtn.addEventListener('click', () => {
          const htmlA4 = `
            <div class="space-y-4">
              <div class="border-b-2 border-slate-900 pb-3 flex justify-between items-start gap-4">
                <div>
                  <div class="font-display font-bold text-lg text-slate-900">${escapeHtml(tenant.name)}</div>
                  <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
                </div>
                <div class="text-right">
                  <div class="font-display font-bold text-sm">${escapeHtml(dp.reportPrintHeading)}</div>
                  <div class="text-xs text-slate-500">Periode: ${selectedMonth === 'all' ? 'Semua Periode' : selectedMonth}</div>
                </div>
              </div>
              <table class="w-full text-xs border-collapse border border-slate-300">
                <tbody>
                  <tr><td class="border border-slate-300 p-2 font-semibold">${escapeHtml(dp.reportRevenueLabel)}</td><td class="border border-slate-300 p-2 text-right font-mono">${formatRp(r.effectiveRevenue)}</td></tr>
                  ${
                    dp.hideHppAndTax
                      ? ''
                      : `<tr><td class="border border-slate-300 p-2">Harga Pokok Penjualan (HPP)</td><td class="border border-slate-300 p-2 text-right font-mono text-rose-700">-${formatRp(r.totalHpp)}</td></tr>
                         <tr class="bg-slate-100 font-bold"><td class="border border-slate-300 p-2">Laba / Rugi Kotor</td><td class="border border-slate-300 p-2 text-right font-mono ${r.grossProfit < 0 ? 'text-rose-700' : 'text-emerald-700'}">${formatSignedRp(r.grossProfit)}</td></tr>`
                  }
                  ${Object.entries(r.opexByCat).map(([cat, val]) => `<tr><td class="border border-slate-300 p-2 pl-5">${escapeHtml(dp.expenseRowPrefix)}: ${escapeHtml(cat)}</td><td class="border border-slate-300 p-2 text-right font-mono text-rose-700">-${formatRp(val)}</td></tr>`).join('')}
                  <tr><td class="border border-slate-300 p-2 font-semibold">${escapeHtml(dp.reportOpexLabel)}</td><td class="border border-slate-300 p-2 text-right font-mono text-rose-700">-${formatRp(r.totalOpex)}</td></tr>
                  ${dp.hideHppAndTax ? '' : `<tr><td class="border border-slate-300 p-2">Estimasi Pajak (${r.taxRate}%)</td><td class="border border-slate-300 p-2 text-right font-mono">-${formatRp(r.estimatedTax)}</td></tr>`}
                  <tr class="${isLoss ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'} font-bold text-sm">
                    <td class="border border-slate-300 p-2.5">${escapeHtml(isLoss ? dp.reportNetNegative : dp.reportNetPositive)}</td>
                    <td class="border border-slate-300 p-2.5 text-right font-mono">${formatSignedRp(r.netProfit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>`;
          const waSummaryLines = [
            `${dp.reportTitle} ${tenant.name} (${selectedMonth === 'all' ? 'Semua Periode' : selectedMonth}):`,
            `- ${dp.reportRevenueLabel}: ${formatRp(r.effectiveRevenue)}`,
            !dp.hideHppAndTax ? `- HPP: ${formatRp(r.totalHpp)}` : '',
            `- ${dp.reportOpexLabel}: ${formatRp(r.totalOpex)}`,
            `- ${isLoss ? dp.reportNetNegative : dp.reportNetPositive}: ${formatSignedRp(r.netProfit)} (${r.netMarginPct}%)`,
          ].filter(Boolean).join('\n');
          UI.openPrintModal({
            title: `${dp.reportTitle} — ${tenant.name}`,
            paper: 'A4',
            htmlContent: htmlA4,
            waPhone: tenant.settings.admin_wa,
            waName: tenant.name,
            waSummary: waSummaryLines,
          });
        });
      }
    },

    /* ---------------- SUB-TAB 3: TUTUP SHIFT KASIR (REKONSILIASI LACI) ---------------- */
    renderShiftSubView(container, tenant, { readOnly, onMutate, reload }) {
      const today = todayISO();
      const todayCashIn = (tenant.cashflow || []).filter((c) => c.date === today && c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const todayCashOut = (tenant.cashflow || []).filter((c) => c.date === today && c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
      const shifts = tenant.shifts || [];

      container.innerHTML = `
        <div class="space-y-5">
          ${this.renderEnterpriseTabsNav('shift', tenant)}

          <div>
            <h2 class="font-display text-xl font-bold text-slate-900">Tutup Shift Kasir &amp; Rekonsiliasi Laci Kas</h2>
            <p class="text-sm text-slate-500 mt-0.5">Bandingkan uang fisik di laci kasir dengan catatan kas sistem hari ini untuk mendeteksi selisih lebih/minus.</p>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form id="shift-close-form" class="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div class="font-display font-bold text-sm text-slate-900 border-b border-slate-100 pb-2.5">Form Tutup Shift (${formatDateID(today)})</div>
              <div class="grid grid-cols-2 gap-3 text-xs">
                <div class="rounded-lg bg-emerald-50 border border-emerald-200 p-3">
                  <div class="text-emerald-700">Kas Masuk Hari Ini</div>
                  <div class="font-mono font-bold text-base text-emerald-800 mt-0.5">${formatRp(todayCashIn)}</div>
                </div>
                <div class="rounded-lg bg-rose-50 border border-rose-200 p-3">
                  <div class="text-rose-700">Kas Keluar Hari Ini</div>
                  <div class="font-mono font-bold text-base text-rose-800 mt-0.5">${formatRp(todayCashOut)}</div>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Kasir / Staf</label>
                  <input type="text" name="cashier" required value="${escapeHtml(getActorLabel())}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Modal Awal Laci (Rp)</label>
                  <input type="number" id="sh-opening" name="opening_cash" min="0" step="1000" value="200000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Uang Fisik Dihitung di Laci (Rp) *</label>
                <input type="number" id="sh-actual" name="actual_cash" min="0" step="1000" required placeholder="Masukkan hasil hitung uang fisik" class="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono font-bold" />
              </div>
              <div id="sh-preview" class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
                <div class="flex justify-between"><span class="text-slate-600">Seharusnya di Laci (Modal + Masuk − Keluar)</span><strong id="sh-expected-lbl" class="font-mono text-slate-900">${formatRp(200000 + todayCashIn - todayCashOut)}</strong></div>
                <div class="flex justify-between pt-1.5 border-t border-slate-200"><span class="font-semibold text-slate-700">Selisih Kas</span><strong id="sh-variance-lbl" class="font-mono text-sm text-slate-500">Isi uang fisik dulu</strong></div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Catatan Shift (Opsional)</label>
                <input type="text" name="notes" placeholder="Contoh: Shift Pagi, uang pecahan lengkap" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <label class="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" name="post_variance" value="1" checked class="rounded border-slate-300" />
                <span>Otomatis catat selisih kas (jika minus/lebih) ke Buku Kas Umum (BKU)</span>
              </label>
              <button type="submit" ${readOnly ? 'disabled' : ''} class="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-40 transition-colors">
                Simpan Berita Acara Tutup Shift
              </button>
            </form>

            <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-sm text-slate-900">Riwayat Tutup Shift Kasir</h3>
                <span class="text-xs font-mono text-slate-500">${shifts.length} laporan</span>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-left text-xs">
                  <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th class="py-3 px-4">Waktu &amp; Kasir</th>
                      <th class="py-3 px-4 text-right">Seharusnya</th>
                      <th class="py-3 px-4 text-right">Fisik Laci</th>
                      <th class="py-3 px-4 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${
                      shifts.length === 0
                        ? `<tr><td colspan="4" class="py-10 text-center text-slate-400">Belum ada berita acara tutup shift.</td></tr>`
                        : shifts
                            .map((s) => {
                              const v = Number(s.variance || 0);
                              const cls = v < 0 ? 'text-rose-600 font-bold' : v > 0 ? 'text-amber-700 font-bold' : 'text-emerald-700 font-bold';
                              const badge = v < 0 ? 'KURANG' : v > 0 ? 'LEBIH' : 'KLOP';
                              return `
                            <tr class="${v < 0 ? 'bg-rose-50/40' : ''}">
                              <td class="py-3 px-4">
                                <div class="font-semibold text-slate-900">${escapeHtml(s.cashier)}</div>
                                <div class="text-[11px] font-mono text-slate-500">${escapeHtml(s.closed_at)}</div>
                                ${s.notes ? `<div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(s.notes)}</div>` : ''}
                              </td>
                              <td class="py-3 px-4 text-right font-mono tabular-nums">${formatRp(s.expected_cash)}</td>
                              <td class="py-3 px-4 text-right font-mono font-semibold tabular-nums">${formatRp(s.actual_cash)}</td>
                              <td class="py-3 px-4 text-right font-mono tabular-nums ${cls}">
                                ${formatSignedRp(v)} <span class="ml-1 text-[10px] font-sans px-1.5 py-0.5 rounded ${v < 0 ? 'bg-rose-100 text-rose-700' : v > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}">${badge}</span>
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
        </div>
      `;

      refreshIcons();
      this.bindSubTabButtons(container, tenant, { readOnly, reload });

      const opEl = document.getElementById('sh-opening');
      const acEl = document.getElementById('sh-actual');
      const expLbl = document.getElementById('sh-expected-lbl');
      const varLbl = document.getElementById('sh-variance-lbl');
      const recalcShift = () => {
        const opening = safeNonNeg(opEl ? opEl.value : 0);
        const expected = opening + todayCashIn - todayCashOut;
        if (expLbl) expLbl.textContent = formatRp(expected);
        if (acEl && acEl.value !== '' && varLbl) {
          const actual = safeNonNeg(acEl.value);
          const diff = actual - expected;
          varLbl.className = `font-mono text-sm font-bold ${diff < 0 ? 'text-rose-600' : diff > 0 ? 'text-amber-700' : 'text-emerald-700'}`;
          varLbl.textContent = diff === 0 ? 'Rp 0 (KLOP / SESUAI)' : `${formatSignedRp(diff)} (${diff < 0 ? 'KURANG / MINUS' : 'LEBIH'})`;
        }
      };
      if (opEl) opEl.addEventListener('input', recalcShift);
      if (acEl) acEl.addEventListener('input', recalcShift);

      const form = document.getElementById('shift-close-form');
      if (form && !readOnly) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const opening = safeNonNeg(fd.get('opening_cash'));
          const actual = safeNonNeg(fd.get('actual_cash'));
          const expected = opening + todayCashIn - todayCashOut;
          const variance = actual - expected;
          const cashier = String(fd.get('cashier') || getActorLabel()).trim();
          const notes = String(fd.get('notes') || '').trim();
          const postVar = fd.get('post_variance') === '1';

          API.updateTenant(tenant.id, (t) => {
            ensureEnterpriseArrays(t);
            t.shifts.unshift({
              id: 'sh-' + Date.now(),
              date: today,
              closed_at: nowTimestampISO(),
              cashier,
              opening_cash: opening,
              cash_in: todayCashIn,
              cash_out: todayCashOut,
              expected_cash: expected,
              actual_cash: actual,
              variance,
              notes,
            });
          });

          if (postVar && variance !== 0) {
            API.addCashflow(tenant.id, {
              date: today,
              type: variance < 0 ? 'out' : 'in',
              category: 'Selisih Tutup Shift Kasir',
              description: `Koreksi ${variance < 0 ? 'Kurang/Minus' : 'Lebih'} laci shift ${cashier} (${notes || today})`,
              amount: Math.abs(variance),
              ref: 'SHIFT-' + Date.now().toString().slice(-4),
            });
          }

          this.logAudit(tenant.id, {
            category: 'Tutup Shift',
            action: `Tutup Shift Kasir (${cashier})`,
            detail: `Seharusnya ${formatRp(expected)} · Fisik ${formatRp(actual)} · Selisih ${formatSignedRp(variance)}`,
            severity: variance < 0 ? 'high' : 'info',
          });

          UI.toast(
            variance < 0
              ? `Tutup shift tersimpan dengan SELISIH MINUS ${formatRp(variance)}.`
              : variance > 0
              ? `Tutup shift tersimpan dengan selisih lebih ${formatSignedRp(variance)}.`
              : 'Tutup shift KLOP! Berita acara berhasil disimpan.',
            variance < 0 ? 'warning' : 'success'
          );
          if (onMutate) onMutate();
          else reload();
        });
      }
    },

    /* ---------------- SUB-TAB 4: KASBON / PIUTANG & HUTANG SUPPLIER ---------------- */
    renderKasbonSubView(container, tenant, { readOnly, onMutate, reload }) {
      const debts = tenant.ledger_debts || [];
      const today = todayISO();
      const totalPiutang = debts.filter((d) => d.kind === 'piutang' && d.status === 'aktif').reduce((s, d) => s + Math.max(0, Number(d.amount) - Number(d.paid || 0)), 0);
      const totalHutang = debts.filter((d) => d.kind === 'hutang' && d.status === 'aktif').reduce((s, d) => s + Math.max(0, Number(d.amount) - Number(d.paid || 0)), 0);
      const overdueCount = debts.filter((d) => d.status === 'aktif' && Number(d.amount) > Number(d.paid || 0) && d.due_date && d.due_date < today).length;

      container.innerHTML = `
        <div class="space-y-5">
          ${this.renderEnterpriseTabsNav('kasbon', tenant)}

          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Buku Kasbon Pelanggan &amp; Hutang Supplier</h2>
              <p class="text-sm text-slate-500 mt-0.5">Pantau jatuh tempo, terima cicilan bertahap (masuk BKU otomatis), dan kirim pengingat WA 1-klik.</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="dbt-add-btn" class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                    <i data-lucide="plus" class="w-4 h-4 shrink-0"></i> <span>Catat Hutang</span>
                  </button>`
                : ''
            }
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Total Piutang / Kasbon Pelanggan</div>
              <div class="font-mono text-2xl font-bold text-amber-600 mt-1.5 tabular-nums">${formatRp(totalPiutang)}</div>
              <div class="text-[11px] text-slate-500 mt-1">Uang yang harus ditagih ke pelanggan</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Total Hutang ke Supplier / PBF</div>
              <div class="font-mono text-2xl font-bold text-rose-600 mt-1.5 tabular-nums">${formatRp(totalHutang)}</div>
              <div class="text-[11px] text-slate-500 mt-1">Kewajiban tempo ke pemasok barang</div>
            </div>
            <div class="rounded-xl border p-4 ${overdueCount > 0 ? 'bg-rose-50 border-rose-300' : 'bg-white border-slate-200'}">
              <div class="text-xs font-semibold ${overdueCount > 0 ? 'text-rose-700' : 'text-slate-500'}">Tagihan Lewat Jatuh Tempo</div>
              <div class="font-mono text-2xl font-bold ${overdueCount > 0 ? 'text-rose-600' : 'text-emerald-600'} mt-1.5 tabular-nums">${overdueCount} Catatan</div>
              <div class="text-[11px] ${overdueCount > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'} mt-1">${overdueCount > 0 ? 'Segera tindak lanjuti via WA' : 'Tidak ada yang menunggak tempo'}</div>
            </div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th class="py-3 px-4">Pihak &amp; Jenis</th>
                    <th class="py-3 px-4">Jatuh Tempo</th>
                    <th class="py-3 px-4 text-right">Total</th>
                    <th class="py-3 px-4 text-right">Dibayar</th>
                    <th class="py-3 px-4 text-right">Sisa</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    debts.length === 0
                      ? `<tr><td colspan="6" class="py-10 text-center text-slate-400">Belum ada catatan kasbon pelanggan atau hutang supplier.</td></tr>`
                      : debts
                          .map((d) => {
                            const rem = Math.max(0, Number(d.amount) - Number(d.paid || 0));
                            const isLunas = d.status === 'lunas' || rem === 0;
                            const isVoid = d.status === 'void';
                            const isOverdue = !isLunas && !isVoid && d.due_date && d.due_date < today;
                            return `
                          <tr class="${isOverdue ? 'bg-rose-50/40' : ''}">
                            <td class="py-3 px-4">
                              <div class="flex items-center gap-1.5">
                                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${d.kind === 'piutang' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700'}">${d.kind === 'piutang' ? 'Kasbon' : 'Hutang'}</span>
                                <span class="font-semibold text-slate-900 text-sm">${escapeHtml(d.party_name)}</span>
                              </div>
                              <div class="text-[11px] text-slate-500 font-mono mt-0.5">${escapeHtml(d.ref)}${d.notes ? ' · ' + escapeHtml(d.notes) : ''}</div>
                            </td>
                            <td class="py-3 px-4 whitespace-nowrap">
                              <div class="font-mono ${isOverdue ? 'text-rose-600 font-bold' : 'text-slate-700'}">${formatDateID(d.due_date)}</div>
                              <div class="text-[10px] font-semibold ${isVoid ? 'text-slate-400' : isLunas ? 'text-emerald-600' : isOverdue ? 'text-rose-600' : 'text-slate-500'}">${isVoid ? 'VOID / BATAL' : isLunas ? 'LUNAS' : isOverdue ? 'LEWAT TEMPO' : 'Aktif'}</div>
                            </td>
                            <td class="py-3 px-4 text-right font-mono tabular-nums">${formatRp(d.amount)}</td>
                            <td class="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">${formatRp(d.paid || 0)}</td>
                            <td class="py-3 px-4 text-right font-mono font-bold tabular-nums ${rem > 0 ? 'text-rose-600' : 'text-emerald-700'}">${formatRp(rem)}</td>
                            <td class="py-3 px-4 text-right whitespace-nowrap space-x-1">
                              ${
                                !isLunas && !isVoid && !readOnly
                                  ? `<button type="button" data-dbt-pay="${d.id}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Bayar / Cicil</button>`
                                  : ''
                              }
                              ${
                                !isLunas && !isVoid && d.kind === 'piutang'
                                  ? `<button type="button" data-dbt-wa="${d.id}" class="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100">WA Tagih</button>`
                                  : ''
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

      refreshIcons();
      this.bindSubTabButtons(container, tenant, { readOnly, reload });

      const addBtn = document.getElementById('dbt-add-btn');
      if (addBtn && !readOnly) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Catat Kasbon / Hutang Tempo</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="dbt-form" class="p-6 space-y-3.5">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jenis Catatan</label>
                    <select name="kind" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      <option value="piutang">Kasbon / Piutang Pelanggan</option>
                      <option value="hutang">Hutang ke Supplier / PBF</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jatuh Tempo</label>
                    <input type="date" name="due_date" value="${offsetDateISO(14)}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Pelanggan / Supplier</label>
                    <input type="text" name="party_name" required placeholder="Contoh: Ibu Ani / PT PBF Jaya" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. WhatsApp</label>
                    <input type="tel" name="party_wa" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal Total (Rp)</label>
                    <input type="number" name="amount" min="500" step="500" required placeholder="250000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Keterangan / Faktur</label>
                    <input type="text" name="notes" placeholder="Faktur tempo 14 hr" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Simpan Catatan</button>
                </div>
              </form>
            </div>
          `);
          refreshIcons();
          const f = document.getElementById('dbt-form');
          if (f) {
            f.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(f);
              this.addDebtEntry(tenant.id, {
                kind: fd.get('kind'),
                party_name: fd.get('party_name'),
                party_wa: fd.get('party_wa'),
                amount: fd.get('amount'),
                due_date: fd.get('due_date'),
                notes: fd.get('notes'),
              });
              UI.closeModal();
              UI.toast('Catatan kasbon/hutang berhasil disimpan.', 'success');
              if (onMutate) onMutate();
              else reload();
            });
          }
        });
      }

      container.querySelectorAll('[data-dbt-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const d = debts.find((x) => x.id === btn.getAttribute('data-dbt-pay'));
          if (!d) return;
          const rem = Math.max(0, Number(d.amount) - Number(d.paid || 0));
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-sm text-slate-900">Bayar / Cicil ${escapeHtml(d.party_name)}</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="dbt-pay-form" class="p-5 space-y-3.5">
                <div class="text-xs text-slate-600 flex justify-between bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <span>Sisa Tagihan</span><strong class="font-mono text-rose-700">${formatRp(rem)}</strong>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal Bayar (Rp)</label>
                  <input type="number" name="pay_amount" min="100" max="${rem}" value="${rem}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono font-bold" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Metode Pembayaran</label>
                  <select name="method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="Tunai">Tunai</option>
                    <option value="QRIS">QRIS Dinamis</option>
                    <option value="Transfer">Transfer Bank</option>
                  </select>
                </div>
                <div class="flex justify-end gap-2 pt-1">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Catat ke BKU</button>
                </div>
              </form>
            </div>
          `);
          refreshIcons();
          const pf = document.getElementById('dbt-pay-form');
          if (pf) {
            pf.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(pf);
              const res = this.payDebtInstallment(tenant.id, d.id, fd.get('pay_amount'), fd.get('method'));
              if (!res.ok) {
                UI.toast(res.error, 'error');
                return;
              }
              UI.closeModal();
              UI.toast(`Pembayaran ${formatRp(res.applied)} berhasil dicatat & masuk ke BKU.`, 'success');
              if (onMutate) onMutate();
              else reload();
            });
          }
        });
      });

      container.querySelectorAll('[data-dbt-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const d = debts.find((x) => x.id === btn.getAttribute('data-dbt-wa'));
          if (!d) return;
          const rem = Math.max(0, Number(d.amount) - Number(d.paid || 0));
          UI.openWaModal({
            phone: d.party_wa || tenant.settings.admin_wa,
            recipientName: d.party_name,
            title: 'Pengingat Jatuh Tempo Kasbon',
            message: `Halo ${d.party_name},\n\nMengingatkan tagihan kasbon/tempo di *${tenant.name}* (Ref ${d.ref}):\n- Sisa Tagihan: *${formatRp(rem)}*\n- Jatuh Tempo: *${formatDateID(d.due_date)}*\n${tenant.settings.bank_account ? '\nPembayaran bisa via Tunai/QRIS atau transfer ke ' + tenant.settings.bank_account : ''}\n\nTerima kasih atas kerja samanya.`,
          });
        });
      });
    },

    /* ---------------- SUB-TAB 5: MEMBER & POIN LOYALITAS ---------------- */
    renderMemberSubView(container, tenant, { readOnly, reload }) {
      const members = tenant.members || [];
      const lCfg = this.getLoyaltyConfig(tenant);

      container.innerHTML = `
        <div class="space-y-5">
          ${this.renderEnterpriseTabsNav('member', tenant)}

          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Database Member &amp; Poin Loyalitas</h2>
              <p class="text-sm text-slate-500 mt-0.5">Setiap belanja <strong>${formatRp(lCfg.earnPerRp)}</strong> mendapat <strong>1 Poin</strong> (nilai tukar <strong>${formatRp(lCfg.pointValueRp)}/poin</strong> di Kasir POS).</p>
            </div>
            ${
              !readOnly
                ? `<button type="button" id="mem-add-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap">
                    <i data-lucide="user-plus" class="w-4 h-4"></i> Daftar Member Baru
                  </button>`
                : ''
            }
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th class="py-3 px-4">Nama Member &amp; WA</th>
                    <th class="py-3 px-4 text-right">Kunjungan</th>
                    <th class="py-3 px-4 text-right">Total Belanja</th>
                    <th class="py-3 px-4 text-right">Saldo Poin</th>
                    <th class="py-3 px-4 text-right">Nilai Tukar</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    members.length === 0
                      ? `<tr><td colspan="5" class="py-10 text-center text-slate-400">Belum ada member terdaftar. Masukkan No. WA pelanggan saat checkout di Kasir untuk otomatis mendaftar &amp; kumpulkan poin.</td></tr>`
                      : members
                          .map(
                            (m) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-3 px-4">
                            <div class="font-semibold text-sm text-slate-900">${escapeHtml(m.name)}</div>
                            <div class="font-mono text-[11px] text-slate-500">+${escapeHtml(m.phone)} · Terakhir: ${formatDateID(m.last_visit)}</div>
                          </td>
                          <td class="py-3 px-4 text-right font-mono">${Number(m.tx_count || 0)}×</td>
                          <td class="py-3 px-4 text-right font-mono font-semibold text-slate-900">${formatRp(m.total_spent || 0)}</td>
                          <td class="py-3 px-4 text-right font-mono font-bold text-emerald-700">${Number(m.points || 0)} poin</td>
                          <td class="py-3 px-4 text-right font-mono text-slate-600">${formatRp(Number(m.points || 0) * lCfg.pointValueRp)}</td>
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

      refreshIcons();
      this.bindSubTabButtons(container, tenant, { readOnly, reload });

      const addBtn = document.getElementById('mem-add-btn');
      if (addBtn && !readOnly) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
              <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-sm text-slate-900">Tambah Member Loyalitas</h3>
                <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="mem-form" class="p-5 space-y-3.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Pelanggan *</label>
                  <input type="text" name="name" required placeholder="Contoh: Ibu Dewi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">No. WhatsApp *</label>
                  <input type="tel" name="phone" required placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div class="flex justify-end gap-2 pt-1">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan Member</button>
                </div>
              </form>
            </div>
          `);
          refreshIcons();
          const mf = document.getElementById('mem-form');
          if (mf) {
            mf.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(mf);
              this.recordMemberTransaction(tenant.id, { phone: fd.get('phone'), name: fd.get('name'), spentAmount: 0, redeemedPoints: 0 });
              UI.closeModal();
              UI.toast('Member berhasil didaftarkan.', 'success');
              reload();
            });
          }
        });
      }
    },

    /* ---------------- SUB-TAB 6: AUDIT LOG STAF ---------------- */
    renderAuditSubView(container, tenant, { readOnly, reload }) {
      const logs = tenant.audit_logs || [];
      const sevFilter = container.dataset.auditSev || 'all';
      const filtered = sevFilter === 'all' ? logs : logs.filter((l) => l.severity === sevFilter);

      container.innerHTML = `
        <div class="space-y-5">
          ${this.renderEnterpriseTabsNav('audit', tenant)}

          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Audit Log — Jejak Aktivitas Staf</h2>
              <p class="text-sm text-slate-500 mt-0.5">Rekam jejak otomatis untuk retur/void, transaksi jual rugi, perubahan harga, hapus BKU, dan selisih shift.</p>
            </div>
            <div class="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs">
              ${[
                { id: 'all', label: `Semua (${logs.length})` },
                { id: 'high', label: `Risiko Tinggi (${logs.filter((x) => x.severity === 'high').length})` },
                { id: 'medium', label: 'Perubahan Data' },
              ]
                .map(
                  (f) => `<button type="button" data-aud-sev="${f.id}" class="px-3 py-1.5 rounded-md font-semibold ${sevFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}">${f.label}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th class="py-3 px-4">Waktu</th>
                    <th class="py-3 px-4">Aktor / Peran</th>
                    <th class="py-3 px-4">Kategori &amp; Aksi</th>
                    <th class="py-3 px-4">Detail Aktivitas</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    filtered.length === 0
                      ? `<tr><td colspan="4" class="py-10 text-center text-slate-400">Belum ada jejak audit pada filter ini.</td></tr>`
                      : filtered
                          .map((l) => {
                            const sevCls =
                              l.severity === 'high'
                                ? 'bg-rose-100 text-rose-700'
                                : l.severity === 'medium'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600';
                            return `
                          <tr class="${l.severity === 'high' ? 'bg-rose-50/35' : ''}">
                            <td class="py-3 px-4 font-mono whitespace-nowrap text-slate-500">${escapeHtml(l.timestamp)}</td>
                            <td class="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">${escapeHtml(l.actor)}</td>
                            <td class="py-3 px-4">
                              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${sevCls}">${escapeHtml(l.category)}</span>
                              <div class="font-semibold text-slate-900 mt-1">${escapeHtml(l.action)}</div>
                            </td>
                            <td class="py-3 px-4 text-slate-600">${escapeHtml(l.detail)}</td>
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

      refreshIcons();
      this.bindSubTabButtons(container, tenant, { readOnly, reload });

      container.querySelectorAll('[data-aud-sev]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.auditSev = btn.getAttribute('data-aud-sev');
          reload();
        });
      });
    },

    bindSubTabButtons(container, tenant, { readOnly, reload }) {
      container.querySelectorAll('[data-ent-subtab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.dataset.cfSubTab = btn.getAttribute('data-ent-subtab');
          reload();
        });
      });
    },

    /* ========================================================================
       7B. UI CARD: BACKUP / RESTORE JSON & CLOUD SYNC (IN PENGATURAN)
       ======================================================================== */
    renderBackupSyncSectionHtml(tenant, readOnly) {
      ensureEnterpriseArrays(tenant);
      const cs = tenant.settings.cloud_sync || {};
      return `
        <div class="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">Backup / Restore Data &amp; Sinkronisasi Cloud Multi-Perangkat</h3>
              <p class="text-xs text-slate-500 mt-0.5">Amankan seluruh data transaksi, stok, member &amp; BKU ke file JSON atau sinkronkan ke server cloud HTTPS Anda.</p>
            </div>
            <div class="text-right text-[11px] font-mono text-slate-500">
              <div>Backup terakhir: <strong class="text-slate-800">${escapeHtml(cs.last_backup_at || 'Belum pernah')}</strong></div>
              <div>Sync terakhir: <strong class="text-slate-800">${escapeHtml(cs.last_sync_at || '-')}</strong></div>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div class="font-semibold text-xs text-slate-900">Backup &amp; Restore Lokal (File JSON)</div>
              <p class="text-xs text-slate-500">Unduh arsip lengkap untuk pindah HP/PC atau pulihkan data sewaktu-waktu dengan validasi skema otomatis.</p>
              <div class="flex flex-wrap gap-2">
                <button type="button" id="ent-backup-export-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                  <i data-lucide="download" class="w-3.5 h-3.5"></i> Download Backup (.json)
                </button>
                ${
                  !readOnly
                    ? `<label class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer">
                        <i data-lucide="upload" class="w-3.5 h-3.5"></i> Restore dari JSON
                        <input type="file" id="ent-backup-import-input" accept="application/json,.json" class="hidden" />
                      </label>`
                    : ''
                }
              </div>
            </div>

            <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div class="font-semibold text-xs text-slate-900">Sinkronisasi Cloud Webhook (Multi-Perangkat)</div>
              <input type="url" id="ent-cloud-endpoint" value="${escapeHtml(cs.endpoint || '')}" ${readOnly ? 'disabled' : ''} placeholder="https://api.domainanda.com/mdigi-sync" class="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
              <div class="flex gap-2">
                <input type="password" id="ent-cloud-token" value="${escapeHtml(cs.token || '')}" ${readOnly ? 'disabled' : ''} placeholder="Secret Bearer Token (opsional)" class="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                ${
                  !readOnly
                    ? `<button type="button" id="ent-cloud-save-push-btn" class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                        <i data-lucide="cloud-upload" class="w-3.5 h-3.5"></i> Simpan &amp; Sync
                      </button>`
                    : ''
                }
              </div>
            </div>
          </div>
        </div>
      `;
    },

    bindBackupSyncHandlers(container, tenant, { readOnly, onMutate }) {
      const expBtn = document.getElementById('ent-backup-export-btn');
      if (expBtn) {
        expBtn.addEventListener('click', () => {
          const fresh = API.getTenant(tenant.id);
          const ok = this.exportTenantBackupJson(fresh);
          UI.toast(ok ? 'File backup JSON berhasil diunduh!' : 'Gagal membuat file backup.', ok ? 'success' : 'error');
          if (ok && onMutate) onMutate();
        });
      }

      const impInput = document.getElementById('ent-backup-import-input');
      if (impInput && !readOnly) {
        impInput.addEventListener('change', () => {
          const f = impInput.files && impInput.files[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            const res = this.restoreTenantBackupJson(tenant.id, reader.result);
            if (!res.ok) {
              UI.toast(res.error || 'Gagal memulihkan backup.', 'error');
              return;
            }
            UI.toast('Data berhasil dipulihkan dari file backup JSON!', 'success');
            if (onMutate) onMutate();
          };
          reader.readAsText(f);
        });
      }

      const pushBtn = document.getElementById('ent-cloud-save-push-btn');
      if (pushBtn && !readOnly) {
        pushBtn.addEventListener('click', async () => {
          const ep = String((document.getElementById('ent-cloud-endpoint') || {}).value || '').trim();
          const tk = String((document.getElementById('ent-cloud-token') || {}).value || '').trim();
          API.updateTenant(tenant.id, (t) => {
            ensureEnterpriseArrays(t);
            t.settings.cloud_sync.endpoint = ep;
            t.settings.cloud_sync.token = tk;
          });
          if (!ep) {
            UI.toast('Pengaturan Cloud Sync dikosongkan dan disimpan.', 'info');
            return;
          }
          pushBtn.disabled = true;
          const res = await this.pushCloudSync(API.getTenant(tenant.id));
          pushBtn.disabled = false;
          if (!res.ok) {
            UI.toast(res.error, 'error');
          } else {
            UI.toast('Snapshot data berhasil dikirim ke server cloud!', 'success');
            if (onMutate) onMutate();
          }
        });
      }
    },

    /* ========================================================================
       8. OWNER VISUAL ANALYTICS DASHBOARD (CHART.JS)
          - Grafik 1: Tren Penjualan Harian (Area Line + Rata-rata Harian)
          - Grafik 2: Perbandingan Produk / Layanan Terlaris (Horizontal Bar)
          - Grafik 3: Proyeksi Pendapatan Bulanan (Combo Bar + Trendline)
       ======================================================================== */
    isTenantOwnerRole(appType, role) {
      const r = String(role || '').toLowerCase();
      if (!r) return false;
      const map = {
        toko: ['owner'],
        apotek: ['apoteker', 'owner'],
        klinik: ['dokter', 'owner'],
        percetakan: ['admin', 'owner'],
        laundry: ['admin', 'owner'],
        bengkel: ['admin', 'owner'],
        sekolah: ['bendahara', 'kepsek', 'owner'],
        bimbel: ['owner'],
        pesantren: ['pengasuh', 'owner'],
        paud: ['owner'],
        cucimobil: ['owner'],
        barbershop: ['owner'],
        servishp: ['admin', 'owner'],
        rental: ['owner'],
        tokoonline: ['owner'],
        undangan: ['owner'],
        hris: ['hrd', 'owner'],
        eoffice: ['admin', 'pimpinan', 'owner'],
        caferesto: ['owner'],
        kost: ['owner'],
        rtrwnet: ['owner'],
        olahraga: ['owner'],
        koperasi: ['pengurus', 'owner'],
        gym: ['owner'],
        warga: ['pengurus', 'owner'],
        petshop: ['owner'],
        umroh: ['owner'],
        gereja: ['majelis', 'owner'],
        ziswaf: ['amil', 'owner'],
        pamsimas: ['pengurus', 'owner'],
        brilink: ['owner'],
        banksampah: ['pengurus', 'owner'],
        catering: ['owner'],
        kontraktor: ['owner'],
        galongas: ['owner'],
        companyprofile: ['owner'],
      };
      const allowed = map[appType] || ['owner', 'admin'];
      return allowed.includes(r);
    },

    _extractSalesAndItems(tenant) {
      const sales = []; // { date, revenue, profit }
      const itemMap = {}; // name -> { name, qty, revenue }
      const addItem = (rawName, qty, revenue) => {
        const name = String(rawName || '').trim();
        if (!name) return;
        const q = Number(qty) > 0 ? Number(qty) : 1;
        const rev = Math.max(0, Number(revenue) || 0);
        if (!itemMap[name]) itemMap[name] = { name, qty: 0, revenue: 0 };
        itemMap[name].qty += q;
        itemMap[name].revenue += rev;
      };

      const data = (tenant && tenant.data) || {};
      const appType = tenant && tenant.app_type;

      if (appType === 'toko') {
        (data.transactions || [])
          .filter((tx) => !tx.voided)
          .forEach((tx) => {
            sales.push({ date: String(tx.date || todayISO()).slice(0, 10), revenue: safeNonNeg(tx.total), profit: Number(tx.profit || 0) });
            (tx.items || []).forEach((it) => {
              const sub = it.subtotal !== undefined ? Number(it.subtotal) : Number(it.price || 0) * Number(it.qty || 1);
              addItem(it.name, it.qty, sub);
            });
          });
      } else if (appType === 'apotek') {
        (data.sales || [])
          .filter((tx) => !tx.voided)
          .forEach((tx) => {
            sales.push({ date: String(tx.date || todayISO()).slice(0, 10), revenue: safeNonNeg(tx.total), profit: Number(tx.profit || 0) });
            (tx.items || []).forEach((it) => {
              const sub = it.subtotal !== undefined ? Number(it.subtotal) : Number(it.price || 0) * Number(it.qty || 1);
              addItem(it.name, it.qty, sub);
            });
          });
      } else if (appType === 'bengkel') {
        (data.orders || [])
          .filter((o) => !o.voided)
          .forEach((o) => {
            sales.push({ date: String(o.date || todayISO()).slice(0, 10), revenue: safeNonNeg(o.total || o.paid), profit: Number(o.profit || 0) });
            (o.items || []).forEach((it) => {
              const sub = it.subtotal !== undefined ? Number(it.subtotal) : Number(it.price || 0) * Number(it.qty || 1);
              addItem(it.name, it.qty, sub);
            });
          });
      } else if (appType === 'percetakan') {
        (data.orders || [])
          .filter((o) => !o.voided)
          .forEach((o) => {
            sales.push({ date: String(o.date || todayISO()).slice(0, 10), revenue: safeNonNeg(o.total), profit: 0 });
            addItem(o.material_name || 'Cetak Custom', o.qty || 1, o.total);
          });
      } else if (appType === 'laundry') {
        (data.orders || [])
          .filter((o) => !o.voided)
          .forEach((o) => {
            sales.push({ date: String(o.date || todayISO()).slice(0, 10), revenue: safeNonNeg(o.total), profit: 0 });
            (o.items || []).forEach((it) => {
              const sub = it.subtotal !== undefined ? Number(it.subtotal) : Number(it.price || 0) * Number(it.qty || 1);
              addItem(it.service_name || it.name, it.qty, sub);
            });
          });
      } else if (appType === 'klinik') {
        (data.visits || [])
          .filter((v) => !v.voided && Number(v.total || 0) > 0)
          .forEach((v) => {
            sales.push({ date: String(v.date || todayISO()).slice(0, 10), revenue: safeNonNeg(v.total), profit: 0 });
            (v.items || []).forEach((it) => {
              const sub = it.subtotal !== undefined ? Number(it.subtotal) : Number(it.price || 0) * Number(it.qty || 1);
              addItem(it.name, it.qty || 1, sub);
            });
          });
      } else if (appType === 'bimbel') {
        (data.payments || []).forEach((pay) => {
          sales.push({ date: String(pay.date || todayISO()).slice(0, 10), revenue: safeNonNeg(pay.amount), profit: 0 });
          addItem(pay.package_name || 'Paket Bimbel', 1, pay.amount);
        });
      } else if (appType === 'pesantren') {
        (data.bills || [])
          .filter((b) => b.status === 'lunas')
          .forEach((b) => {
            sales.push({ date: String(b.paid_at || todayISO()).slice(0, 10), revenue: safeNonNeg(b.amount), profit: 0 });
            addItem(b.kind || b.title || 'Syahriah Pondok', 1, b.amount);
          });
      } else if (appType === 'paud') {
        (data.bills || [])
          .filter((b) => b.status === 'lunas')
          .forEach((b) => {
            sales.push({ date: String(b.paid_at || todayISO()).slice(0, 10), revenue: safeNonNeg(b.amount), profit: 0 });
            addItem(b.kind || b.title || 'SPP & Catering PAUD', 1, b.amount);
          });
      } else if (appType === 'cucimobil') {
        (data.orders || [])
          .filter((o) => !o.voided)
          .forEach((o) => {
            const rev = safeNonNeg(o.paid || o.total);
            const profit = Math.max(0, rev - Number(o.commission_amount || 0));
            sales.push({ date: String(o.date || todayISO()).slice(0, 10), revenue: rev, profit });
            (o.items || []).forEach((it) => {
              addItem(it.name || 'Paket Cuci', 1, it.price || 0);
            });
          });
      } else if (appType === 'barbershop') {
        (data.transactions || [])
          .filter((tx) => !tx.voided)
          .forEach((tx) => {
            sales.push({ date: String(tx.date || todayISO()).slice(0, 10), revenue: safeNonNeg(tx.total), profit: Number(tx.profit || 0) });
            (tx.items || []).forEach((it) => {
              const sub = it.subtotal !== undefined ? Number(it.subtotal) : Number(it.price || 0) * Number(it.qty || 1);
              addItem(it.name || 'Layanan Barber', it.qty || 1, sub);
            });
          });
      } else if (appType === 'servishp') {
        (data.tickets || [])
          .filter((tk) => !tk.voided && Number(tk.paid || 0) > 0)
          .forEach((tk) => {
            const rev = safeNonNeg(tk.paid || tk.final_cost);
            const net = rev - Number(tk.part_cost || 0) - Number(tk.tech_commission || 0);
            sales.push({ date: String(tk.completed_at || tk.date || todayISO()).slice(0, 10), revenue: rev, profit: net });
            addItem(tk.category ? `${tk.category} · ${tk.device_model || 'Servis'}` : tk.device_model || 'Jasa Servis', 1, rev);
          });
      } else if (appType === 'rental') {
        (data.rentals || [])
          .filter((r) => r.status !== 'Batal')
          .forEach((r) => {
            const rev = safeNonNeg(r.total) + safeNonNeg(r.late_fee) + safeNonNeg(r.damage_fee);
            sales.push({ date: String(r.date || r.start_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(r.unit_name || 'Unit Rental', Number(r.days || 1), rev);
          });
      } else if (appType === 'tokoonline') {
        (data.orders || [])
          .filter((o) => o.status !== 'Batal')
          .forEach((o) => {
            sales.push({ date: String(o.date || todayISO()).slice(0, 10), revenue: safeNonNeg(o.total), profit: Number(o.profit || 0) });
            (o.items || []).forEach((it) => {
              const sub = it.subtotal !== undefined ? Number(it.subtotal) : Number(it.price || 0) * Number(it.qty || 1);
              addItem(it.name || 'Produk Toko Online', it.qty || 1, sub);
            });
          });
      } else if (appType === 'undangan') {
        (tenant.cashflow || [])
          .filter((c) => c.type === 'in' && !c.is_refund)
          .forEach((c) => {
            sales.push({ date: String(c.date || todayISO()).slice(0, 10), revenue: safeNonNeg(c.amount), profit: safeNonNeg(c.amount) });
            addItem(c.category || 'Amplop Digital / Kas Acara', 1, c.amount);
          });
      } else if (appType === 'hris') {
        (tenant.cashflow || [])
          .filter((c) => c.type === 'in' && !c.is_refund)
          .forEach((c) => {
            sales.push({ date: String(c.date || todayISO()).slice(0, 10), revenue: safeNonNeg(c.amount), profit: safeNonNeg(c.amount) });
            addItem(c.category || 'Anggaran Operasional & Payroll', 1, c.amount);
          });
      } else if (appType === 'eoffice') {
        (tenant.cashflow || [])
          .filter((c) => c.type === 'in' && !c.is_refund)
          .forEach((c) => {
            sales.push({ date: String(c.date || todayISO()).slice(0, 10), revenue: safeNonNeg(c.amount), profit: safeNonNeg(c.amount) });
            addItem(c.category || 'Anggaran Sekretariat & Operasional', 1, c.amount);
          });
      } else if (appType === 'caferesto') {
        (data.cafe_orders || [])
          .filter((o) => o.payment_status === 'Lunas' && !o.voided)
          .forEach((o) => {
            sales.push({ date: String(o.date || todayISO()).slice(0, 10), revenue: safeNonNeg(o.total), profit: Number(o.profit || 0) });
            (o.items || []).forEach((it) => {
              const sub = it.subtotal !== undefined ? Number(it.subtotal) : Number(it.unit_price || 0) * Number(it.qty || 1);
              addItem(it.name || 'Menu Cafe & Resto', it.qty || 1, sub);
            });
          });
      } else if (appType === 'kost') {
        (data.kost_invoices || [])
          .filter((i) => i.status === 'Lunas')
          .forEach((i) => {
            const rev = safeNonNeg(i.total);
            sales.push({ date: String(i.paid_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(`Kamar ${i.room_code || '-'} (${i.period || ''})`, 1, rev);
          });
      } else if (appType === 'rtrwnet') {
        (data.wifi_invoices || [])
          .filter((i) => i.status === 'Lunas')
          .forEach((i) => {
            const rev = safeNonNeg(i.total);
            sales.push({ date: String(i.paid_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(i.package_name || 'Langganan WiFi', 1, rev);
          });
        (data.wifi_vouchers || [])
          .filter((v) => v.status === 'Terjual')
          .forEach((v) => {
            const rev = safeNonNeg(v.price);
            sales.push({ date: String(v.sold_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(`Voucher ${v.profile_name || 'Hotspot'}`, 1, rev);
          });
      } else if (appType === 'olahraga') {
        (data.sport_bookings || [])
          .filter((b) => b.status !== 'Batal' && Number(b.paid_amount || 0) > 0)
          .forEach((b) => {
            const rev = safeNonNeg(b.paid_amount);
            sales.push({ date: String(b.booking_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(`${b.court_name || 'Lapangan'} (${b.sport_type || 'Olahraga'})`, Number(b.duration_hours) || 1, rev);
          });
        (data.sport_addon_sales || []).forEach((s) => {
          const rev = safeNonNeg(s.total);
          sales.push({ date: String(s.sale_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
          (s.items || []).forEach((it) => {
            addItem(it.name || 'Sewa Alat / Kantin', Number(it.qty) || 1, Number(it.price || 0) * (Number(it.qty) || 1));
          });
        });
      } else if (appType === 'koperasi') {
        (data.ksp_installments || [])
          .filter((i) => i.status === 'Lunas')
          .forEach((i) => {
            const rev = safeNonNeg(i.total_due) + safeNonNeg(i.late_fee);
            const profit = safeNonNeg(i.interest_part) + safeNonNeg(i.late_fee);
            sales.push({ date: String(i.paid_date || todayISO()).slice(0, 10), revenue: rev, profit });
            addItem(`Angsuran ${i.loan_no || 'KSP'}`, 1, rev);
          });
        (data.ksp_savings_tx || [])
          .filter((tx) => tx.direction === 'Setor')
          .forEach((tx) => {
            const amt = safeNonNeg(tx.amount);
            sales.push({ date: String(tx.tx_date || todayISO()).slice(0, 10), revenue: amt, profit: 0 });
            addItem(`Simpanan ${tx.saving_type || 'Anggota'}`, 1, amt);
          });
      } else if (appType === 'gym') {
        (data.gym_payments || []).forEach((p) => {
          const rev = safeNonNeg(p.amount);
          sales.push({ date: String(p.tx_date || p.paid_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
          addItem(p.plan_name || p.category || 'Membership Gym', 1, rev);
        });
      } else if (appType === 'warga') {
        (data.warga_dues || [])
          .filter((b) => b.status === 'Lunas')
          .forEach((b) => {
            const rev = safeNonNeg(b.total_amount);
            sales.push({ date: String(b.paid_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(`Iuran Warga ${b.period_month || ''}`.trim(), 1, rev);
          });
        (data.warga_dkm_tx || [])
          .filter((tx) => tx.direction === 'Masuk')
          .forEach((tx) => {
            const rev = safeNonNeg(tx.amount);
            sales.push({ date: String(tx.tx_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(tx.fund_type || 'Infaq DKM Masjid', 1, rev);
          });
      } else if (appType === 'petshop') {
        (data.pet_sales || []).forEach((s) => {
          const rev = safeNonNeg(s.total);
          const prof = safeNonNeg(s.profit);
          sales.push({ date: String(s.tx_date || todayISO()).slice(0, 10), revenue: rev, profit: prof });
          if (Array.isArray(s.items_json) && s.items_json.length > 0) {
            s.items_json.forEach((it) => {
              addItem(it.name || 'Produk Pet Shop', Number(it.qty) || 1, safeNonNeg(it.price) * (Number(it.qty) || 1));
            });
          } else {
            addItem(s.items_summary || 'Penjualan Pet Shop', 1, rev);
          }
        });
        (data.pet_groomings || [])
          .filter((g) => g.payment_status === 'Lunas')
          .forEach((g) => {
            const rev = safeNonNeg(g.price);
            const prof = Math.max(0, rev - safeNonNeg(g.commission_amount));
            sales.push({ date: String(g.paid_date || g.groom_date || todayISO()).slice(0, 10), revenue: rev, profit: prof });
            addItem(g.service_name || 'Jasa Grooming', 1, rev);
          });
        (data.pet_hotel_stays || [])
          .filter((st) => safeNonNeg(st.paid_amount) > 0)
          .forEach((st) => {
            const rev = safeNonNeg(st.paid_amount);
            sales.push({ date: String(st.paid_date || st.check_in || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(`Pet Hotel ${st.kennel_code || 'Suite'}`, Number(st.nights) || 1, rev);
          });
      } else if (appType === 'umroh') {
        (data.umroh_payments || []).forEach((pay) => {
          const rev = safeNonNeg(pay.amount);
          sales.push({ date: String(pay.pay_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
          addItem(pay.package_name || 'Paket Umroh & Tour', 1, rev);
        });
      } else if (appType === 'gereja') {
        (data.gereja_offerings || []).forEach((off) => {
          const rev = safeNonNeg(off.amount);
          sales.push({ date: String(off.offering_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
          addItem(off.category || 'Persembahan Gereja', 1, rev);
        });
      } else if (appType === 'ziswaf') {
        (data.ziswaf_collections || []).forEach((col) => {
          const rev = safeNonNeg(col.amount);
          sales.push({ date: String(col.trans_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
          addItem(col.fund_pool || 'Penghimpunan ZISWAF', 1, rev);
        });
      } else if (appType === 'pamsimas') {
        (data.pamsimas_readings || [])
          .filter((r) => r.status === 'paid')
          .forEach((r) => {
            const rev = safeNonNeg(r.total);
            sales.push({ date: String(r.paid_date || r.read_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(`Blok ${r.block || 'Umum'} (${r.tariff_code || 'R1'})`, Math.max(1, Number(r.usage_m3 || 1)), rev);
          });
      } else if (appType === 'brilink') {
        (data.brilink_transactions || []).forEach((tx) => {
          const fee = safeNonNeg(tx.customer_fee);
          const profit = Number(tx.net_profit || 0);
          sales.push({ date: String(tx.trans_date || todayISO()).slice(0, 10), revenue: fee, profit });
          addItem(tx.service_type || 'Transaksi BRILink', 1, fee);
        });
      } else if (appType === 'banksampah') {
        (data.bs_sales || []).forEach((sl) => {
          const rev = safeNonNeg(sl.revenue);
          const profit = Number(sl.profit || 0);
          sales.push({ date: String(sl.trans_date || todayISO()).slice(0, 10), revenue: rev, profit });
          addItem(sl.cat_name || 'Sampah Terpilah', Math.max(1, Number(sl.weight_kg || 1)), rev);
        });
      } else if (appType === 'catering') {
        (data.cat_orders || []).forEach((o) => {
          const paid = safeNonNeg(o.dp_paid);
          if (paid <= 0) return;
          const m = (data.cat_menus || []).find((x) => x.id === o.menu_id);
          const hppTotal = m ? Number(m.hpp || 0) * Number(o.qty || 1) : 0;
          const profit = Math.max(0, Number(o.total || 0) - hppTotal);
          sales.push({ date: String(o.delivery_date || todayISO()).slice(0, 10), revenue: paid, profit });
          addItem(o.menu_name || 'Paket Catering', Math.max(1, Number(o.qty || 1)), paid);
        });
      } else if (appType === 'kontraktor') {
        (data.knt_termins || [])
          .filter((tr) => tr.status === 'paid')
          .forEach((tr) => {
            const rev = safeNonNeg(tr.amount);
            const prj = (data.knt_projects || []).find((p) => p.id === tr.project_id);
            sales.push({ date: String(tr.paid_date || tr.due_date || todayISO()).slice(0, 10), revenue: rev, profit: rev });
            addItem(prj ? prj.name : tr.title || 'Termin Proyek', 1, rev);
          });
      } else if (appType === 'galongas') {
        (data.gg_orders || []).forEach((o) => {
          const rev = safeNonNeg(o.total);
          const prod = (data.gg_products || []).find((p) => p.id === o.product_id);
          const cost = prod ? Number(prod.cost || 0) * Number(o.qty || 1) : 0;
          sales.push({ date: String(o.trans_date || todayISO()).slice(0, 10), revenue: rev, profit: Math.max(0, rev - cost) });
          addItem(o.product_name || 'Air Galon / Gas LPG', Math.max(1, Number(o.qty || 1)), rev);
        });
      } else {
        // Sekolah & generic fallback from cashflow pemasukan
        (tenant.cashflow || [])
          .filter((c) => c.type === 'in' && !c.is_refund)
          .forEach((c) => {
            sales.push({ date: String(c.date || todayISO()).slice(0, 10), revenue: safeNonNeg(c.amount), profit: 0 });
            addItem(c.category || 'Pemasukan', 1, c.amount);
          });
      }

      // If no sales records yet, fallback to cashflow income so chart reflects BKU inflows
      if (sales.length === 0 && Array.isArray(tenant.cashflow)) {
        tenant.cashflow
          .filter((c) => c.type === 'in' && !c.is_refund)
          .forEach((c) => {
            sales.push({ date: String(c.date || todayISO()).slice(0, 10), revenue: safeNonNeg(c.amount), profit: 0 });
            addItem(c.category || 'Pemasukan Usaha', 1, c.amount);
          });
      }

      const items = Object.keys(itemMap).map((k) => itemMap[k]);
      return { sales, items };
    },

    computeOwnerAnalytics(tenant, { days = 14, scenario = 'realistic' } = {}) {
      const safeDays = [7, 14, 30].includes(Number(days)) ? Number(days) : 14;
      const { sales, items } = this._extractSalesAndItems(tenant);

      // 1. Daily Sales Trend over [today - (days-1) .. today]
      const dailyByIso = {};
      sales.forEach((s) => {
        if (!dailyByIso[s.date]) dailyByIso[s.date] = { revenue: 0, txCount: 0, profit: 0 };
        dailyByIso[s.date].revenue += s.revenue;
        dailyByIso[s.date].txCount += 1;
        dailyByIso[s.date].profit += s.profit;
      });

      const formatShortDay = (iso) => {
        const parts = String(iso).split('-');
        if (parts.length !== 3) return iso;
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        return `${Number(parts[2])} ${months[Math.max(0, Number(parts[1]) - 1)] || ''}`;
      };

      const dailySeries = [];
      let totalPeriodRevenue = 0;
      let totalPeriodTx = 0;
      let activeDaysCount = 0;
      for (let i = safeDays - 1; i >= 0; i--) {
        const iso = offsetDateISO(-i);
        const rec = dailyByIso[iso] || { revenue: 0, txCount: 0, profit: 0 };
        totalPeriodRevenue += rec.revenue;
        totalPeriodTx += rec.txCount;
        if (rec.revenue > 0) activeDaysCount += 1;
        dailySeries.push({
          iso,
          label: formatShortDay(iso),
          revenue: rec.revenue,
          txCount: rec.txCount,
          profit: rec.profit,
        });
      }

      // Previous window for comparison
      let prevPeriodRevenue = 0;
      for (let i = safeDays * 2 - 1; i >= safeDays; i--) {
        const iso = offsetDateISO(-i);
        if (dailyByIso[iso]) prevPeriodRevenue += dailyByIso[iso].revenue;
      }

      const dailyAverage = Math.round(totalPeriodRevenue / safeDays);
      const activeDailyAvg = activeDaysCount > 0 ? Math.round(totalPeriodRevenue / activeDaysCount) : 0;
      let deltaPct = 0;
      let trendDirection = 'flat';
      if (prevPeriodRevenue > 0) {
        deltaPct = Math.round(((totalPeriodRevenue - prevPeriodRevenue) / prevPeriodRevenue) * 1000) / 10;
        trendDirection = deltaPct > 1 ? 'up' : deltaPct < -1 ? 'down' : 'flat';
      } else if (totalPeriodRevenue > 0) {
        deltaPct = 100;
        trendDirection = 'up';
      }

      // 2. Top-Selling Products Comparison
      const totalItemRevenue = items.reduce((s, x) => s + x.revenue, 0);
      const enrichItem = (it) => ({
        name: it.name,
        qty: Math.round(it.qty * 100) / 100,
        revenue: Math.round(it.revenue),
        sharePct: totalItemRevenue > 0 ? Math.round((it.revenue / totalItemRevenue) * 1000) / 10 : 0,
      });
      const topByRevenue = items
        .slice()
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 6)
        .map(enrichItem);
      const topByQty = items
        .slice()
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 6)
        .map(enrichItem);

      // 3. Monthly Revenue Projection (Last 2 months + Current MTD + Remainder + Next 3 months)
      const now = new Date();
      const curYear = now.getFullYear();
      const curMonthIdx = now.getMonth(); // 0..11
      const dayOfMonth = Math.max(1, now.getDate());
      const daysInCurMonth = new Date(curYear, curMonthIdx + 1, 0).getDate();
      const remainingDays = Math.max(0, daysInCurMonth - dayOfMonth);

      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const makeMonthMeta = (offset) => {
        const d = new Date(curYear, curMonthIdx + offset, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        return { ym, label: `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}` };
      };

      const revenueByYm = {};
      sales.forEach((s) => {
        const ym = String(s.date || '').slice(0, 7);
        if (ym.length === 7) revenueByYm[ym] = (revenueByYm[ym] || 0) + s.revenue;
      });

      const curMeta = makeMonthMeta(0);
      const actualMtd = Math.round(revenueByYm[curMeta.ym] || 0);
      const mtdDailyAvg = Math.round(actualMtd / dayOfMonth);
      // Blend MTD pace with active-day velocity so fresh tenants with a few days of sales get sensible monthly projection
      const effectiveDailyRunRate =
        actualMtd > 0
          ? Math.round(Math.max(mtdDailyAvg, dailyAverage, Math.round(activeDailyAvg * 0.65)))
          : Math.round(Math.max(dailyAverage, Math.round(activeDailyAvg * 0.65)));

      const scenarioConfig = {
        conservative: { label: 'Konservatif', monthlyGrowth: -0.05, remainderFactor: 0.9 },
        realistic: { label: 'Realistis', monthlyGrowth: 0.05, remainderFactor: 1.0 },
        optimistic: { label: 'Optimis', monthlyGrowth: 0.14, remainderFactor: 1.12 },
      };
      const sc = scenarioConfig[scenario] || scenarioConfig.realistic;

      const projectedRemainder = Math.round(effectiveDailyRunRate * remainingDays * sc.remainderFactor);
      const projectedCurrentMonth = actualMtd + projectedRemainder;

      const months = [];
      // Past 2 months (actual)
      for (let off = -2; off <= -1; off++) {
        const meta = makeMonthMeta(off);
        const act = Math.round(revenueByYm[meta.ym] || 0);
        months.push({
          ym: meta.ym,
          label: meta.label,
          kind: 'past',
          actual: act,
          remainder: 0,
          forecast: 0,
          total: act,
        });
      }
      // Current month (actual MTD + estimated remainder)
      months.push({
        ym: curMeta.ym,
        label: curMeta.label + ' (Berjalan)',
        kind: 'current',
        actual: actualMtd,
        remainder: projectedRemainder,
        forecast: 0,
        total: projectedCurrentMonth,
      });
      // Next 3 months (forecast)
      let prevBase = projectedCurrentMonth > 0 ? projectedCurrentMonth : effectiveDailyRunRate * 30;
      let next3MonthsTotal = 0;
      for (let off = 1; off <= 3; off++) {
        const meta = makeMonthMeta(off);
        const projected = Math.max(0, Math.round(prevBase * (1 + sc.monthlyGrowth)));
        prevBase = projected;
        next3MonthsTotal += projected;
        months.push({
          ym: meta.ym,
          label: meta.label + ' (Est.)',
          kind: 'forecast',
          actual: 0,
          remainder: 0,
          forecast: projected,
          total: projected,
        });
      }

      return {
        days: safeDays,
        scenario,
        scenarioLabel: sc.label,
        growthRatePct: Math.round(sc.monthlyGrowth * 100),
        dailySeries,
        totalPeriodRevenue,
        totalPeriodTx,
        dailyAverage,
        prevPeriodRevenue,
        deltaPct,
        trendDirection,
        topByRevenue,
        topByQty,
        uniqueItemsCount: items.length,
        monthlyProjection: {
          months,
          actualMtd,
          projectedRemainder,
          projectedCurrentMonth,
          next3MonthsTotal,
          dailyRunRate: effectiveDailyRunRate,
          dayOfMonth,
          daysInMonth: daysInCurMonth,
        },
      };
    },

    renderOwnerAnalyticsDashboard(container, tenant) {
      if (!container || !tenant) return;
      const dp = this.getDomainProfile(tenant.app_type);
      const state = {
        days: Number(container.dataset.ownerDays) || 14,
        topMetric: container.dataset.ownerTopMetric || 'revenue', // 'revenue' | 'qty'
        scenario: container.dataset.ownerScenario || 'realistic', // 'conservative' | 'realistic' | 'optimistic'
      };

      const draw = () => {
        container.dataset.ownerDays = String(state.days);
        container.dataset.ownerTopMetric = state.topMetric;
        container.dataset.ownerScenario = state.scenario;

        const data = this.computeOwnerAnalytics(tenant, { days: state.days, scenario: state.scenario });
        const topList = state.topMetric === 'qty' ? data.topByQty : data.topByRevenue;
        const bestItem = data.topByRevenue[0] || null;
        const mp = data.monthlyProjection;

        const trendBadgeHtml =
          data.trendDirection === 'up'
            ? `<span class="text-emerald-700 font-semibold">Naik +${Math.abs(data.deltaPct)}%</span>`
            : data.trendDirection === 'down'
            ? `<span class="text-rose-600 font-semibold">Turun -${Math.abs(data.deltaPct)}%</span>`
            : `<span class="text-slate-500 font-medium">Stabil (0%)</span>`;

        const segBtn = (active) =>
          active
            ? 'bg-white text-slate-900 shadow-sm font-semibold'
            : 'text-slate-600 hover:text-slate-900 font-medium';

        container.innerHTML = `
          <section class="space-y-5" aria-label="${escapeHtml(dp.analyticsTitle)}">
            <!-- Section Header + Segmented Period Control -->
            <div class="flex flex-wrap items-end justify-between gap-3 pt-1">
              <div class="min-w-0">
                <h2 class="font-display font-bold text-base sm:text-lg text-slate-900 tracking-tight">${escapeHtml(dp.analyticsTitle)}</h2>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                  <span>${escapeHtml(dp.leaderLabel)}</span>
                  <span aria-hidden="true">·</span>
                  <span>${escapeHtml(dp.analyticsSubtitle)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Rentang ${state.days} hari terakhir</span>
                </div>
              </div>
              <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0" role="group" aria-label="Rentang waktu tren">
                ${[7, 14, 30]
                  .map(
                    (d) => `
                  <button type="button" data-owner-days="${d}" class="px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.days === d)}">
                    ${d} Hari
                  </button>`
                  )
                  .join('')}
              </div>
            </div>

            <!-- Executive Summary Strip (Single Elevation, Hairline Dividers, Tabular Figures) -->
            <div class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
              <div class="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100">
                <div class="p-4 sm:p-5 min-w-0">
                  <div class="text-xs font-medium text-slate-500">${escapeHtml(dp.avgLabel)} (${state.days} Hr)</div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1.5">${formatRp(data.dailyAverage)}</div>
                  <div class="text-xs text-slate-500 mt-1.5 flex items-center gap-1.5 flex-wrap">
                    <span>Total ${formatRp(data.totalPeriodRevenue)} (${data.totalPeriodTx} ${escapeHtml(dp.txNoun)})</span>
                    <span aria-hidden="true">·</span>
                    ${trendBadgeHtml}
                  </div>
                </div>

                <div class="p-4 sm:p-5 min-w-0">
                  <div class="text-xs font-medium text-slate-500">${escapeHtml(dp.topItemTitle)}</div>
                  <div class="font-display text-base sm:text-lg font-bold text-slate-900 truncate mt-1.5" title="${bestItem ? escapeHtml(bestItem.name) : ''}">
                    ${bestItem ? escapeHtml(bestItem.name) : escapeHtml(dp.topItemEmpty)}
                  </div>
                  <div class="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                    ${
                      bestItem
                        ? `<span class="text-emerald-700 font-semibold">${formatRp(bestItem.revenue)}</span> · ${bestItem.qty} ${escapeHtml(dp.unitNoun)} · ${bestItem.sharePct}% ${escapeHtml(dp.shareNoun)}`
                        : escapeHtml(dp.topItemEmptyHint)
                    }
                  </div>
                </div>

                <div class="p-4 sm:p-5 min-w-0">
                  <div class="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                    <span>${escapeHtml(dp.monthlyCardLabel)}</span>
                    <span class="font-mono text-slate-600 tabular-nums shrink-0">Hari ${mp.dayOfMonth}/${mp.daysInMonth}</span>
                  </div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold text-emerald-700 tabular-nums mt-1.5">${formatRp(mp.projectedCurrentMonth)}</div>
                  <div class="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                    Aktual ${formatRp(mp.actualMtd)} · Est. 3 Bln: <strong class="text-slate-700">${formatRp(mp.next3MonthsTotal)}</strong>
                  </div>
                </div>
              </div>
            </div>

            <!-- Chart 1: Daily Trend (Full Width Anchor) -->
            <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
              <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div class="min-w-0">
                  <h3 class="font-display font-bold text-sm text-slate-900">${escapeHtml(dp.dailyTrendTitle)}</h3>
                  <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(dp.dailyTrendSubPrefix)} (${formatRp(data.dailyAverage)}/hari)</p>
                </div>
                <div class="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 bg-emerald-600 inline-block"></span> ${escapeHtml(dp.dailySeriesLabel)}</span>
                  <span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 border-t border-dashed border-slate-500 inline-block"></span> Rata-rata</span>
                </div>
              </div>
              <div class="h-60 sm:h-64 relative w-full">
                <canvas id="owner-daily-trend-chart"></canvas>
              </div>
            </div>

            <!-- Chart 2 & Chart 3: Top Categories + Monthly Estimate -->
            <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <!-- Chart 2: Komposisi / Perbandingan Item -->
              <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 flex flex-col min-w-0">
                <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div class="min-w-0">
                    <h3 class="font-display font-bold text-sm text-slate-900">${escapeHtml(dp.topChartTitle)}</h3>
                    <p class="text-xs text-slate-500 mt-0.5">Top ${Math.min(6, topList.length)} dari ${data.uniqueItemsCount} ${escapeHtml(dp.topChartSubPrefix)}</p>
                  </div>
                  <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0" role="group" aria-label="Metrik peringkat">
                    <button type="button" data-owner-top-metric="revenue" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.topMetric === 'revenue')}">${escapeHtml(dp.metricAmountLabel)}</button>
                    <button type="button" data-owner-top-metric="qty" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.topMetric === 'qty')}">${escapeHtml(dp.metricQtyLabel)}</button>
                  </div>
                </div>
                ${
                  topList.length === 0
                    ? `<div class="flex-1 flex flex-col items-center justify-center py-10 text-center space-y-2">
                        <p class="text-sm font-semibold text-slate-700">${escapeHtml(dp.topChartEmptyTitle)}</p>
                        <p class="text-xs text-slate-500 max-w-xs">${escapeHtml(dp.topChartEmptyDesc)}</p>
                      </div>`
                    : `<div class="h-56 sm:h-60 relative w-full">
                        <canvas id="owner-top-products-chart"></canvas>
                      </div>
                      <div class="mt-4 pt-3.5 border-t border-slate-100 space-y-2 text-xs">
                        ${topList
                          .slice(0, 4)
                          .map(
                            (it, idx) => `
                          <div class="flex items-center justify-between gap-3">
                            <div class="min-w-0 flex items-center gap-2">
                              <span class="font-mono text-[11px] font-bold text-slate-400 w-4 shrink-0">${idx + 1}.</span>
                              <span class="font-medium text-slate-800 truncate">${escapeHtml(it.name)}</span>
                            </div>
                            <div class="font-mono tabular-nums text-right shrink-0 text-slate-700">
                              <strong>${formatRp(it.revenue)}</strong>
                              <span class="text-slate-400 ml-1">(${it.qty} · ${it.sharePct}%)</span>
                            </div>
                          </div>`
                          )
                          .join('')}
                      </div>`
                }
              </div>

              <!-- Chart 3: Rekap & Estimasi Bulanan -->
              <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 flex flex-col min-w-0">
                <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div class="min-w-0">
                    <h3 class="font-display font-bold text-sm text-slate-900">${escapeHtml(dp.monthlyChartTitle)}</h3>
                    <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(dp.monthlyChartSubPrefix)} (${data.growthRatePct >= 0 ? '+' : ''}${data.growthRatePct}%/bln)</p>
                  </div>
                  <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0" role="group" aria-label="Skenario estimasi">
                    <button type="button" data-owner-scenario="conservative" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'conservative')}">${escapeHtml(dp.scenarioLabels.conservative)}</button>
                    <button type="button" data-owner-scenario="realistic" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'realistic')}">${escapeHtml(dp.scenarioLabels.realistic)}</button>
                    <button type="button" data-owner-scenario="optimistic" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'optimistic')}">${escapeHtml(dp.scenarioLabels.optimistic)}</button>
                  </div>
                </div>
                <div class="h-56 sm:h-60 relative w-full">
                  <canvas id="owner-monthly-proj-chart"></canvas>
                </div>
                <div class="mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <div class="text-slate-500">${escapeHtml(dp.monthlyStat1)}</div>
                    <div class="font-mono font-bold text-slate-900 tabular-nums mt-0.5">${formatRp(mp.dailyRunRate)}</div>
                  </div>
                  <div>
                    <div class="text-slate-500">${escapeHtml(dp.monthlyStat2)}</div>
                    <div class="font-mono font-bold text-cyan-700 tabular-nums mt-0.5">${formatRp(mp.projectedCurrentMonth)}</div>
                  </div>
                  <div>
                    <div class="text-slate-500">${escapeHtml(dp.monthlyStat3)}</div>
                    <div class="font-mono font-bold text-emerald-700 tabular-nums mt-0.5">${formatRp(mp.next3MonthsTotal)}</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        `;

        // Register Chart 1: Daily Trend
        const dailyLabels = data.dailySeries.map((d) => d.label);
        const dailyValues = data.dailySeries.map((d) => d.revenue);
        const avgLineValues = data.dailySeries.map(() => data.dailyAverage);
        ChartRegistry.register('owner-daily-trend-chart', {
          type: 'line',
          data: {
            labels: dailyLabels,
            datasets: [
              {
                label: dp.dailySeriesLabel,
                data: dailyValues,
                borderColor: '#059669',
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                borderWidth: 2.25,
                fill: true,
                tension: 0.3,
                pointRadius: state.days <= 14 ? 3.5 : 2,
                pointHoverRadius: 5,
                pointBackgroundColor: '#059669',
                pointBorderColor: '#ffffff',
                pointBorderWidth: 1.5,
              },
              {
                label: 'Rata-rata Harian',
                data: avgLineValues,
                borderColor: '#64748b',
                borderDash: [5, 5],
                borderWidth: 1.5,
                fill: false,
                pointRadius: 0,
                pointHoverRadius: 0,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    if (ctx.datasetIndex === 0) {
                      const pt = data.dailySeries[ctx.dataIndex];
                      return ` ${dp.dailyTooltipPrefix}: ${formatRp(ctx.parsed.y)} (${pt ? pt.txCount : 0} ${dp.txNoun})`;
                    }
                    return ` Rata-rata: ${formatRp(ctx.parsed.y)}`;
                  },
                },
              },
            },
            scales: {
              y: {
                beginAtZero: true,
                grid: { color: '#f1f5f9' },
                ticks: { callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID'), font: { size: 11 } },
              },
              x: {
                grid: { display: false },
                ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 10, font: { size: 11 } },
              },
            },
          },
        });

        // Register Chart 2: Top Items Horizontal Bar
        if (topList.length > 0) {
          const palette = ['#0f172a', '#059669', '#0891b2', '#334155', '#64748b', '#94a3b8'];
          const truncLabel = (s) => (s.length > 22 ? s.slice(0, 21) + '…' : s);
          ChartRegistry.register('owner-top-products-chart', {
            type: 'bar',
            data: {
              labels: topList.map((it) => truncLabel(it.name)),
              datasets: [
                {
                  label: state.topMetric === 'qty' ? dp.metricQtyLabel : dp.metricAmountLabel,
                  data: topList.map((it) => (state.topMetric === 'qty' ? it.qty : it.revenue)),
                  backgroundColor: topList.map((_, i) => palette[i % palette.length]),
                  borderRadius: 6,
                  barThickness: 20,
                },
              ],
            },
            options: {
              indexAxis: 'y',
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    title: (items) => {
                      const idx = items[0] ? items[0].dataIndex : 0;
                      return topList[idx] ? topList[idx].name : '';
                    },
                    label: (ctx) => {
                      const it = topList[ctx.dataIndex];
                      if (!it) return '';
                      return state.topMetric === 'qty'
                        ? ` ${dp.metricQtyLabel}: ${it.qty} ${dp.unitNoun} (${formatRp(it.revenue)})`
                        : ` ${dp.dailyTooltipPrefix}: ${formatRp(it.revenue)} (${it.qty} ${dp.unitNoun} · ${it.sharePct}%)`;
                    },
                  },
                },
              },
              scales: {
                x: {
                  beginAtZero: true,
                  grid: { color: '#f1f5f9' },
                  ticks: {
                    font: { size: 11 },
                    callback: (v) =>
                      state.topMetric === 'qty' ? Number(v).toLocaleString('id-ID') : 'Rp ' + Number(v).toLocaleString('id-ID'),
                  },
                },
                y: {
                  grid: { display: false },
                  ticks: { font: { size: 11 } },
                },
              },
            },
          });
        }

        // Register Chart 3: Monthly Summary & Estimate (Stacked Bar + Trend Line)
        ChartRegistry.register('owner-monthly-proj-chart', {
          type: 'bar',
          data: {
            labels: mp.months.map((m) => m.label),
            datasets: [
              {
                label: dp.monthlyActualLabel,
                data: mp.months.map((m) => m.actual),
                backgroundColor: '#0f172a',
                borderRadius: 5,
                stack: 'rev',
              },
              {
                label: dp.monthlyRemainderLabel,
                data: mp.months.map((m) => m.remainder),
                backgroundColor: '#0891b2',
                borderRadius: 5,
                stack: 'rev',
              },
              {
                label: dp.monthlyForecastLabel,
                data: mp.months.map((m) => m.forecast),
                backgroundColor: 'rgba(16, 185, 129, 0.85)',
                borderRadius: 5,
                stack: 'rev',
              },
              {
                type: 'line',
                label: 'Kurva Tren',
                data: mp.months.map((m) => m.total),
                borderColor: '#059669',
                borderDash: [4, 4],
                borderWidth: 2,
                pointRadius: 3,
                pointBackgroundColor: '#059669',
                fill: false,
                tension: 0.3,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'bottom',
                labels: { usePointStyle: true, boxWidth: 8, font: { size: 11 } },
              },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    if (!ctx.parsed.y && ctx.datasetIndex < 3) return null;
                    return ` ${ctx.dataset.label}: ${formatRp(ctx.parsed.y)}`;
                  },
                },
              },
            },
            scales: {
              x: { stacked: true, grid: { display: false }, ticks: { font: { size: 11 } } },
              y: {
                stacked: true,
                beginAtZero: true,
                grid: { color: '#f1f5f9' },
                ticks: { callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID'), font: { size: 11 } },
              },
            },
          },
        });

        // Interactive Controls
        container.querySelectorAll('[data-owner-days]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.days = Number(btn.getAttribute('data-owner-days')) || 14;
            draw();
          });
        });

        container.querySelectorAll('[data-owner-top-metric]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.topMetric = btn.getAttribute('data-owner-top-metric') || 'revenue';
            draw();
          });
        });

        container.querySelectorAll('[data-owner-scenario]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.scenario = btn.getAttribute('data-owner-scenario') || 'realistic';
            draw();
          });
        });
      };

      draw();
    },

    /* ========================================================================
       8B. PLATFORM OWNER VISUAL ANALYTICS (/admin Overview — Owner Only)
       ======================================================================== */
    renderPlatformOwnerAnalyticsDashboard(container, tenants, commissions) {
      if (!container || !Array.isArray(tenants)) return;
      const state = {
        days: Number(container.dataset.saOwnerDays) || 14,
        appMetric: container.dataset.saOwnerAppMetric || 'mrr', // 'mrr' | 'tenants'
        scenario: container.dataset.saOwnerScenario || 'realistic',
      };

      const draw = () => {
        container.dataset.saOwnerDays = String(state.days);
        container.dataset.saOwnerAppMetric = state.appMetric;
        container.dataset.saOwnerScenario = state.scenario;

        // 1. Aggregate daily GMV across all tenants + affiliate sales
        const dailyMap = {};
        tenants.forEach((t) => {
          const { sales } = this._extractSalesAndItems(t);
          sales.forEach((s) => {
            if (!dailyMap[s.date]) dailyMap[s.date] = { revenue: 0, txCount: 0 };
            dailyMap[s.date].revenue += s.revenue;
            dailyMap[s.date].txCount += 1;
          });
        });
        (commissions || []).forEach((c) => {
          const d = String(c.date || '').slice(0, 10);
          if (!d) return;
          if (!dailyMap[d]) dailyMap[d] = { revenue: 0, txCount: 0 };
          dailyMap[d].revenue += safeNonNeg(c.sale_amount);
          dailyMap[d].txCount += 1;
        });

        const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        const fmtDay = (iso) => {
          const p = String(iso).split('-');
          return p.length === 3 ? `${Number(p[2])} ${monthsShort[Number(p[1]) - 1] || ''}` : iso;
        };

        const dailySeries = [];
        let periodTotal = 0;
        let periodTx = 0;
        for (let i = state.days - 1; i >= 0; i--) {
          const iso = offsetDateISO(-i);
          const rec = dailyMap[iso] || { revenue: 0, txCount: 0 };
          periodTotal += rec.revenue;
          periodTx += rec.txCount;
          dailySeries.push({ iso, label: fmtDay(iso), revenue: rec.revenue, txCount: rec.txCount });
        }
        const dailyAvg = Math.round(periodTotal / state.days);

        // 2. Top Products / Modules across Platform
        const platformCfg = API.getPlatformConfig();
        const appMetaMap = (BUKAS_CONFIG && BUKAS_CONFIG.appMeta) || {};
        const appRows = Object.keys(appMetaMap).map((key) => {
          const list = tenants.filter((t) => t.app_type === key);
          const activeCount = list.filter((t) => {
            const st = typeof global.getTenantStatus === 'function' ? global.getTenantStatus(t) : { locked: Boolean(t.suspended) };
            return !st.locked;
          }).length;
          const unitPrice = typeof global.getAppPrice === 'function' ? global.getAppPrice(key, platformCfg) : 49000;
          return {
            key,
            label: (appMetaMap[key] && (appMetaMap[key].shortName || appMetaMap[key].name)) || key,
            activeCount,
            totalCount: list.length,
            mrr: activeCount * unitPrice,
          };
        });
        appRows.sort((a, b) => (state.appMetric === 'tenants' ? b.activeCount - a.activeCount : b.mrr - a.mrr));
        const totalMrr = appRows.reduce((s, r) => s + r.mrr, 0);

        // 3. 6-Month Platform MRR Projection
        const scCfg = {
          conservative: { growth: 0.04, label: 'Konservatif (+4%/bln)' },
          realistic: { growth: 0.1, label: 'Realistis (+10%/bln)' },
          optimistic: { growth: 0.18, label: 'Optimis (+18%/bln)' },
        }[state.scenario] || { growth: 0.1, label: 'Realistis (+10%/bln)' };

        const now = new Date();
        const projMonths = [];
        let baseMrr = totalMrr;
        let sumNext3 = 0;
        for (let off = -1; off <= 4; off++) {
          const d = new Date(now.getFullYear(), now.getMonth() + off, 1);
          const label = `${monthsShort[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
          if (off < 0) {
            const pastVal = Math.round(totalMrr * 0.9);
            projMonths.push({ label, actual: pastVal, forecast: 0, total: pastVal });
          } else if (off === 0) {
            projMonths.push({ label: label + ' (Aktif)', actual: totalMrr, forecast: 0, total: totalMrr });
          } else {
            baseMrr = Math.round(baseMrr * (1 + scCfg.growth));
            if (off <= 3) sumNext3 += baseMrr;
            projMonths.push({ label: label + ' (Est.)', actual: 0, forecast: baseMrr, total: baseMrr });
          }
        }

        const segBtn = (active) =>
          active
            ? 'bg-white text-slate-900 shadow-sm font-semibold'
            : 'text-slate-600 hover:text-slate-900 font-medium';

        container.innerHTML = `
          <section class="space-y-5" aria-label="Analitik Visual Owner Platform">
            <div class="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-base sm:text-lg text-slate-900 tracking-tight">Analitik Visual Owner Platform</h2>
                <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                  <span>Tren transaksi ekosistem tenant</span>
                  <span aria-hidden="true">·</span>
                  <span>Perbandingan modul terlaris</span>
                  <span aria-hidden="true">·</span>
                  <span>Proyeksi MRR bulanan</span>
                </div>
              </div>
              <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0">
                ${[7, 14, 30]
                  .map(
                    (d) => `<button type="button" data-sa-owner-days="${d}" class="px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.days === d)}">${d} Hari</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
              <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <h3 class="font-display font-bold text-sm text-slate-900">Tren Penjualan Harian Seluruh Tenant (${state.days} Hari)</h3>
                  <p class="text-xs text-slate-500 mt-0.5">Akumulasi ${formatRp(periodTotal)} dari ${periodTx} transaksi · Rata-rata ${formatRp(dailyAvg)}/hari</p>
                </div>
              </div>
              <div class="h-60 relative w-full">
                <canvas id="sa-owner-daily-trend-chart"></canvas>
              </div>
            </div>

            <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col">
                <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 class="font-display font-bold text-sm text-slate-900">Perbandingan Modul Aplikasi Terlaris</h3>
                    <p class="text-xs text-slate-500 mt-0.5">Peringkat 7 produk SaaS berdasarkan langganan aktif</p>
                  </div>
                  <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0">
                    <button type="button" data-sa-owner-app-metric="mrr" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.appMetric === 'mrr')}">MRR (Rp)</button>
                    <button type="button" data-sa-owner-app-metric="tenants" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.appMetric === 'tenants')}">Tenant Aktif</button>
                  </div>
                </div>
                <div class="h-60 relative w-full">
                  <canvas id="sa-owner-top-apps-chart"></canvas>
                </div>
              </div>

              <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col">
                <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 class="font-display font-bold text-sm text-slate-900">Proyeksi Pendapatan Bulanan (MRR)</h3>
                    <p class="text-xs text-slate-500 mt-0.5">Skenario ${escapeHtml(scCfg.label)} · Est. 3 bulan ke depan: <strong class="font-mono text-emerald-700">${formatRp(sumNext3)}</strong></p>
                  </div>
                  <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0">
                    <button type="button" data-sa-owner-scenario="conservative" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'conservative')}">Konservatif</button>
                    <button type="button" data-sa-owner-scenario="realistic" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'realistic')}">Realistis</button>
                    <button type="button" data-sa-owner-scenario="optimistic" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'optimistic')}">Optimis</button>
                  </div>
                </div>
                <div class="h-60 relative w-full">
                  <canvas id="sa-owner-mrr-proj-chart"></canvas>
                </div>
              </div>
            </div>
          </section>
        `;

        ChartRegistry.register('sa-owner-daily-trend-chart', {
          type: 'line',
          data: {
            labels: dailySeries.map((d) => d.label),
            datasets: [
              {
                label: 'Transaksi Harian Ekosistem',
                data: dailySeries.map((d) => d.revenue),
                borderColor: '#059669',
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                borderWidth: 2.25,
                fill: true,
                tension: 0.3,
                pointRadius: state.days <= 14 ? 3.5 : 2,
              },
              {
                label: 'Rata-rata Harian',
                data: dailySeries.map(() => dailyAvg),
                borderColor: '#64748b',
                borderDash: [5, 5],
                borderWidth: 1.5,
                fill: false,
                pointRadius: 0,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: (ctx) => ` ${ctx.dataset.label}: ${formatRp(ctx.parsed.y)}`,
                },
              },
            },
            scales: {
              y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID'), font: { size: 11 } } },
              x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 10, font: { size: 11 } } },
            },
          },
        });

        const barColors = ['#0f172a', '#059669', '#0891b2', '#334155', '#475569', '#64748b', '#94a3b8'];
        ChartRegistry.register('sa-owner-top-apps-chart', {
          type: 'bar',
          data: {
            labels: appRows.map((r) => r.label),
            datasets: [
              {
                label: state.appMetric === 'tenants' ? 'Tenant Aktif' : 'MRR (Rp)',
                data: appRows.map((r) => (state.appMetric === 'tenants' ? r.activeCount : r.mrr)),
                backgroundColor: appRows.map((_, i) => barColors[i % barColors.length]),
                borderRadius: 6,
                barThickness: 18,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    const row = appRows[ctx.dataIndex];
                    return state.appMetric === 'tenants'
                      ? ` ${row.activeCount} tenant aktif (MRR ${formatRp(row.mrr)})`
                      : ` MRR: ${formatRp(row.mrr)} (${row.activeCount} tenant aktif)`;
                  },
                },
              },
            },
            scales: {
              x: {
                beginAtZero: true,
                grid: { color: '#f1f5f9' },
                ticks: {
                  font: { size: 11 },
                  callback: (v) => (state.appMetric === 'tenants' ? Number(v) : 'Rp ' + Number(v).toLocaleString('id-ID')),
                },
              },
              y: { grid: { display: false }, ticks: { font: { size: 11 } } },
            },
          },
        });

        ChartRegistry.register('sa-owner-mrr-proj-chart', {
          type: 'bar',
          data: {
            labels: projMonths.map((m) => m.label),
            datasets: [
              { label: 'MRR Aktual', data: projMonths.map((m) => m.actual), backgroundColor: '#0f172a', borderRadius: 5, stack: 'mrr' },
              { label: 'Proyeksi MRR', data: projMonths.map((m) => m.forecast), backgroundColor: 'rgba(16, 185, 129, 0.85)', borderRadius: 5, stack: 'mrr' },
              {
                type: 'line',
                label: 'Tren MRR',
                data: projMonths.map((m) => m.total),
                borderColor: '#0891b2',
                borderDash: [4, 4],
                borderWidth: 2,
                pointRadius: 3,
                fill: false,
                tension: 0.3,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: { size: 11 } } },
              tooltip: {
                callbacks: {
                  label: (ctx) => (!ctx.parsed.y && ctx.datasetIndex < 2 ? null : ` ${ctx.dataset.label}: ${formatRp(ctx.parsed.y)}`),
                },
              },
            },
            scales: {
              x: { stacked: true, grid: { display: false }, ticks: { font: { size: 11 } } },
              y: { stacked: true, beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID'), font: { size: 11 } } },
            },
          },
        });

        container.querySelectorAll('[data-sa-owner-days]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.days = Number(btn.getAttribute('data-sa-owner-days')) || 14;
            draw();
          });
        });
        container.querySelectorAll('[data-sa-owner-app-metric]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.appMetric = btn.getAttribute('data-sa-owner-app-metric') || 'mrr';
            draw();
          });
        });
        container.querySelectorAll('[data-sa-owner-scenario]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.scenario = btn.getAttribute('data-sa-owner-scenario') || 'realistic';
            draw();
          });
        });
      };

      draw();
    },

    /* ========================================================================
       8C. MODERN WEB VISITOR ANALYTICS (/admin Visitor Web)
       ======================================================================== */
    renderPlatformVisitorAnalytics(container, opts) {
      if (!container) return;
      const options = opts || {};
      const state = {
        days: Number(container.dataset.saVisDays) || 14, // 1 | 7 | 14 | 30
        chartMode: container.dataset.saVisMode || 'traffic', // 'traffic' | 'demo'
        pageQuery: container.dataset.saVisPageQuery || '',
        pageSort: container.dataset.saVisPageSort || 'views', // 'views' | 'uniques' | 'demo_starts' | 'bounce_rate'
        logFilter: container.dataset.saVisLogFilter || 'all', // 'all' | 'demo' | 'organic' | 'whatsapp' | 'referral'
      };

      const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString('id-ID');
      const fmtDur = (sec) => {
        const s = Math.max(0, Math.round(Number(sec) || 0));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return `${String(m).padStart(2, '0')}m ${String(r).padStart(2, '0')}d`;
      };
      const fmtRelTime = (iso) => {
        if (!iso) return '-';
        const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
        if (diffSec < 60) return 'Baru saja';
        const diffMin = Math.floor(diffSec / 60);
        if (diffMin < 60) return `${diffMin} mnt lalu`;
        const diffHr = Math.floor(diffMin / 60);
        if (diffHr < 24) return `${diffHr} jam lalu`;
        return formatDateID(String(iso).slice(0, 10));
      };
      const sourceLabelMap = {
        organic: 'Google Search',
        whatsapp: 'WhatsApp',
        direct: 'Langsung (Direct)',
        social: 'Media Sosial',
        referral: 'Link Referensi',
      };
      const sourceColorMap = {
        organic: '#059669',
        whatsapp: '#10b981',
        direct: '#0f172a',
        social: '#0891b2',
        referral: '#d97706',
      };
      const deviceLabelMap = {
        mobile: 'Mobile',
        desktop: 'Desktop',
        tablet: 'Tablet',
      };

      const draw = () => {
        container.dataset.saVisDays = String(state.days);
        container.dataset.saVisMode = state.chartMode;
        container.dataset.saVisPageQuery = state.pageQuery;
        container.dataset.saVisPageSort = state.pageSort;
        container.dataset.saVisLogFilter = state.logFilter;

        const wa = typeof API.getWebAnalytics === 'function' ? API.getWebAnalytics() : null;
        if (!wa || !Array.isArray(wa.daily) || wa.daily.length === 0) {
          container.innerHTML = `
            <div class="bg-white rounded-2xl border border-slate-200/90 p-10 text-center space-y-2">
              <div class="font-display font-bold text-base text-slate-900">Belum Ada Data Visitor Web</div>
              <p class="text-xs text-slate-500">Kunjungan halaman utama dan demo aplikasi akan otomatis terekam di sini.</p>
            </div>
          `;
          return;
        }

        const allDaily = wa.daily.slice();
        const curSlice = allDaily.slice(-state.days);
        const prevSlice = allDaily.slice(-state.days * 2, -state.days);

        const sumMetrics = (arr) => {
          const out = {
            visitors: 0,
            sessions: 0,
            pageviews: 0,
            demo_clicks: 0,
            conversions: 0,
            bounces: 0,
            durWeighted: 0,
            sources: { organic: 0, whatsapp: 0, direct: 0, social: 0, referral: 0 },
            devices: { mobile: 0, desktop: 0, tablet: 0 },
          };
          arr.forEach((d) => {
            const v = Number(d.visitors) || 0;
            const s = Number(d.sessions) || 0;
            out.visitors += v;
            out.sessions += s;
            out.pageviews += Number(d.pageviews) || 0;
            out.demo_clicks += Number(d.demo_clicks) || 0;
            out.conversions += Number(d.conversions) || 0;
            out.bounces += Number(d.bounces) || 0;
            out.durWeighted += (Number(d.avg_duration_sec) || 0) * Math.max(1, s);
            const src = d.sources || {};
            Object.keys(out.sources).forEach((k) => {
              out.sources[k] += Number(src[k]) || 0;
            });
            const dev = d.devices || {};
            Object.keys(out.devices).forEach((k) => {
              out.devices[k] += Number(dev[k]) || 0;
            });
          });
          out.avgDuration = out.sessions > 0 ? Math.round(out.durWeighted / out.sessions) : 0;
          out.bounceRate = out.sessions > 0 ? (out.bounces / out.sessions) * 100 : 0;
          out.pagesPerSession = out.sessions > 0 ? out.pageviews / out.sessions : 0;
          out.demoRate = out.visitors > 0 ? (out.demo_clicks / out.visitors) * 100 : 0;
          return out;
        };

        const cur = sumMetrics(curSlice);
        const prev = sumMetrics(prevSlice);

        const calcDelta = (a, b) => {
          if (!b || b <= 0) return null;
          return ((a - b) / b) * 100;
        };
        const fmtDeltaHtml = (delta, invertGood) => {
          if (delta === null || !Number.isFinite(delta)) {
            return `<span class="text-slate-400">Periode aktif</span>`;
          }
          const isPositive = delta >= 0;
          const isGood = invertGood ? !isPositive : isPositive;
          const tone = isGood ? 'text-emerald-700' : 'text-rose-600';
          const sign = delta > 0 ? '+' : '';
          return `<span class="font-mono font-semibold tabular-nums ${tone}">${sign}${delta.toFixed(1)}%</span> <span class="text-slate-400">vs sebelumnya</span>`;
        };

        const visDelta = calcDelta(cur.visitors, prev.visitors);
        const pvDelta = calcDelta(cur.pageviews, prev.pageviews);
        const durDelta = calcDelta(cur.avgDuration, prev.avgDuration);
        const brDelta = calcDelta(cur.bounceRate, prev.bounceRate);
        const demoDelta = calcDelta(cur.demo_clicks, prev.demo_clicks);

        // Build chart series (Hourly for 1 day, Daily for 7/14/30 days)
        const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        const fmtDay = (iso) => {
          const p = String(iso).split('-');
          return p.length === 3 ? `${Number(p[2])} ${monthsShort[Number(p[1]) - 1] || ''}` : iso;
        };

        let chartLabels = [];
        let seriesVisitors = [];
        let seriesPageviews = [];
        let seriesDemos = [];

        if (state.days === 1) {
          const todayRec = curSlice[0] || { visitors: 0, pageviews: 0, demo_clicks: 0 };
          const curHour = new Date().getHours();
          const weights = [0.015, 0.01, 0.008, 0.007, 0.01, 0.018, 0.032, 0.048, 0.064, 0.078, 0.084, 0.075, 0.068, 0.072, 0.076, 0.074, 0.065, 0.056, 0.052, 0.048, 0.04, 0.028, 0.02, 0.016];
          const maxH = Math.max(8, curHour);
          const wSum = weights.slice(0, maxH + 1).reduce((a, b) => a + b, 0) || 1;
          for (let h = 0; h <= maxH; h++) {
            const share = weights[h] / wSum;
            chartLabels.push(`${String(h).padStart(2, '0')}:00`);
            seriesVisitors.push(Math.max(1, Math.round(todayRec.visitors * share)));
            seriesPageviews.push(Math.max(2, Math.round(todayRec.pageviews * share)));
            seriesDemos.push(Math.max(0, Math.round(todayRec.demo_clicks * share)));
          }
        } else {
          chartLabels = curSlice.map((d) => fmtDay(d.date));
          seriesVisitors = curSlice.map((d) => Number(d.visitors) || 0);
          seriesPageviews = curSlice.map((d) => Number(d.pageviews) || 0);
          seriesDemos = curSlice.map((d) => Number(d.demo_clicks) || 0);
        }

        // Acquisition channels sorted descending
        const totalSrc = Object.values(cur.sources).reduce((a, b) => a + b, 0) || 1;
        const sourceRows = Object.keys(cur.sources)
          .map((key) => ({
            key,
            label: sourceLabelMap[key] || key,
            color: sourceColorMap[key] || '#0f172a',
            count: cur.sources[key],
            pct: (cur.sources[key] / totalSrc) * 100,
          }))
          .sort((a, b) => b.count - a.count);

        // Device breakdown
        const totalDev = Object.values(cur.devices).reduce((a, b) => a + b, 0) || 1;
        const deviceRows = ['mobile', 'desktop', 'tablet'].map((k) => ({
          key: k,
          label: deviceLabelMap[k],
          count: cur.devices[k] || 0,
          pct: ((cur.devices[k] || 0) / totalDev) * 100,
        }));

        // Scale regions & pages cleanly by timeframe ratio vs 30-day baseline
        const full30 = sumMetrics(allDaily.slice(-30));
        const scaleFactor = full30.visitors > 0 ? Math.max(0.05, Math.min(1.5, cur.visitors / full30.visitors)) : 1;

        const regions = (wa.regions || [])
          .map((r) => ({
            city: r.city,
            province: r.province,
            visitors: Math.max(1, Math.round((Number(r.visitors) || 0) * scaleFactor)),
            conversions: Math.max(0, Math.round((Number(r.conversions) || 0) * scaleFactor)),
          }))
          .sort((a, b) => b.visitors - a.visitors);
        const maxRegionVis = Math.max(1, regions[0] ? regions[0].visitors : 1);

        const q = state.pageQuery.trim().toLowerCase();
        const pages = (wa.pages || [])
          .map((p) => ({
            path: p.path,
            title: p.title,
            views: Math.max(1, Math.round((Number(p.views) || 0) * scaleFactor)),
            uniques: Math.max(1, Math.round((Number(p.uniques) || 0) * scaleFactor)),
            avg_sec: Number(p.avg_sec) || 160,
            bounce_rate: Number(p.bounce_rate) || 28.0,
            demo_starts: Math.max(0, Math.round((Number(p.demo_starts) || 0) * scaleFactor)),
          }))
          .filter((p) => !q || p.path.toLowerCase().includes(q) || p.title.toLowerCase().includes(q))
          .sort((a, b) => {
            if (state.pageSort === 'bounce_rate') return a.bounce_rate - b.bounce_rate;
            return (b[state.pageSort] || 0) - (a[state.pageSort] || 0);
          });

        const recentVisits = (wa.recent_visits || [])
          .filter((v) => {
            if (state.logFilter === 'demo') return Boolean(v.is_demo);
            if (state.logFilter === 'organic' || state.logFilter === 'whatsapp' || state.logFilter === 'referral') {
              return v.source === state.logFilter;
            }
            return true;
          })
          .slice(0, 10);

        const segBtn = (active) =>
          active
            ? 'bg-white text-slate-900 shadow-sm font-semibold'
            : 'text-slate-600 hover:text-slate-900 font-medium';

        const periodLabel = state.days === 1 ? 'Hari Ini (Per Jam)' : `${state.days} Hari Terakhir`;

        container.innerHTML = `
          <div class="space-y-5">
            <!-- Control Bar -->
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>Trafik Web &amp; Subdomain mdigi.my.id</span>
                  <span aria-hidden="true">·</span>
                  <span>Periode: <strong class="text-slate-700 font-semibold">${escapeHtml(periodLabel)}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Pelacakan sesi otomatis aktif</span>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                  ${[
                    { d: 1, label: 'Hari Ini' },
                    { d: 7, label: '7 Hari' },
                    { d: 14, label: '14 Hari' },
                    { d: 30, label: '30 Hari' },
                  ]
                    .map(
                      (item) =>
                        `<button type="button" data-sa-vis-days="${item.d}" class="px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.days === item.d)}">${item.label}</button>`
                    )
                    .join('')}
                </div>
                <button type="button" id="sa-vis-export-csv" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
                  <i data-lucide="download" class="w-3.5 h-3.5 text-slate-500"></i>
                  Ekspor CSV
                </button>
              </div>
            </div>

            <!-- 5-Column Single-Elevation KPI Strip -->
            <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden" aria-label="Ringkasan Metrik Visitor">
              <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-px bg-slate-100">
                <div class="p-4 sm:p-5 bg-white">
                  <div class="text-xs font-medium text-slate-500 leading-snug">Pengunjung Unik</div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1.5">${fmtInt(cur.visitors)}</div>
                  <div class="text-[11px] mt-1.5">${fmtDeltaHtml(visDelta, false)}</div>
                </div>
                <div class="p-4 sm:p-5 bg-white">
                  <div class="text-xs font-medium text-slate-500 leading-snug">Total Pageviews</div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1.5">${fmtInt(cur.pageviews)}</div>
                  <div class="text-[11px] mt-1.5 flex flex-wrap items-center gap-1.5">
                    ${fmtDeltaHtml(pvDelta, false)}
                    <span aria-hidden="true" class="text-slate-300">·</span>
                    <span class="font-mono tabular-nums text-slate-500">${cur.pagesPerSession.toFixed(1)} hal/sesi</span>
                  </div>
                </div>
                <div class="p-4 sm:p-5 bg-white">
                  <div class="text-xs font-medium text-slate-500 leading-snug">Rata-rata Durasi</div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1.5">${fmtDur(cur.avgDuration)}</div>
                  <div class="text-[11px] mt-1.5">${fmtDeltaHtml(durDelta, false)}</div>
                </div>
                <div class="p-4 sm:p-5 bg-white">
                  <div class="text-xs font-medium text-slate-500 leading-snug">Bounce Rate</div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold tabular-nums mt-1.5 ${cur.bounceRate <= 38 ? 'text-emerald-600' : 'text-amber-600'}">${cur.bounceRate.toFixed(1)}%</div>
                  <div class="text-[11px] mt-1.5">${fmtDeltaHtml(brDelta, true)}</div>
                </div>
                <div class="p-4 sm:p-5 bg-white col-span-2 md:col-span-1">
                  <div class="text-xs font-medium text-slate-500 leading-snug">Klik Demo &amp; Konversi</div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold text-emerald-600 tabular-nums mt-1.5">${fmtInt(cur.demo_clicks)}</div>
                  <div class="text-[11px] mt-1.5 flex flex-wrap items-center gap-1.5">
                    ${fmtDeltaHtml(demoDelta, false)}
                    <span aria-hidden="true" class="text-slate-300">·</span>
                    <span class="font-mono tabular-nums text-slate-500">${cur.demoRate.toFixed(1)}% rasio demo</span>
                  </div>
                </div>
              </div>
            </section>

            <!-- Primary Traffic Trend Chart (Dominant Visual Anchor) -->
            <section class="bg-white rounded-2xl border border-slate-200/90 p-5">
              <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Tren Kunjungan Website (${escapeHtml(periodLabel)})</h2>
                  <p class="text-xs text-slate-500 mt-0.5">
                    ${
                      state.chartMode === 'traffic'
                        ? `Perbandingan Pengunjung Unik (${fmtInt(cur.visitors)}) dan Total Pageviews (${fmtInt(cur.pageviews)})`
                        : `Perbandingan Pengunjung Unik (${fmtInt(cur.visitors)}) dan Interaksi Coba Demo (${fmtInt(cur.demo_clicks)} klik · ${fmtInt(cur.conversions)} pendaftaran)`
                    }
                  </p>
                </div>
                <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0">
                  <button type="button" data-sa-vis-mode="traffic" class="px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.chartMode === 'traffic')}">Visitor &amp; Pageviews</button>
                  <button type="button" data-sa-vis-mode="demo" class="px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.chartMode === 'demo')}">Konversi Demo</button>
                </div>
              </div>
              <div class="h-72 relative w-full">
                <canvas id="sa-web-visitor-trend-chart"></canvas>
              </div>
            </section>

            <!-- 3-Column Analytical Breakdown: Channels, Devices & Browsers, Top Regions -->
            <section class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <!-- Acquisition Channels -->
              <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col">
                <div class="mb-4">
                  <h3 class="font-display font-bold text-sm text-slate-900">Sumber Trafik (Akuisisi)</h3>
                  <p class="text-xs text-slate-500 mt-0.5">Asal pengunjung dari pencarian, WhatsApp, media sosial &amp; rujukan</p>
                </div>
                <div class="space-y-3.5 flex-1">
                  ${sourceRows
                    .map(
                      (s) => `
                    <div>
                      <div class="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span class="font-semibold text-slate-800 break-words leading-snug">${escapeHtml(s.label)}</span>
                        <span class="font-mono tabular-nums text-slate-700 shrink-0">
                          <strong>${fmtInt(s.count)}</strong>
                          <span class="text-slate-400 ml-1">(${s.pct.toFixed(1)}%)</span>
                        </span>
                      </div>
                      <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div class="h-full rounded-full" style="width:${Math.max(3, s.pct).toFixed(1)}%;background-color:${s.color};"></div>
                      </div>
                    </div>`
                    )
                    .join('')}
                </div>
              </div>

              <!-- Devices & Browsers -->
              <div class="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col">
                <div class="mb-3">
                  <h3 class="font-display font-bold text-sm text-slate-900">Perangkat &amp; Browser</h3>
                  <p class="text-xs text-slate-500 mt-0.5">Distribusi akses HP, komputer &amp; tablet</p>
                </div>
                <div class="h-40 relative w-full my-1">
                  <canvas id="sa-web-visitor-device-chart"></canvas>
                </div>
                <div class="grid grid-cols-3 gap-2 pt-3 mt-3 border-t border-slate-100 text-center">
                  ${deviceRows
                    .map(
                      (d) => `
                    <div>
                      <div class="text-[11px] text-slate-500">${escapeHtml(d.label)}</div>
                      <div class="font-mono text-sm font-bold text-slate-900 tabular-nums mt-0.5">${d.pct.toFixed(1)}%</div>
                      <div class="font-mono text-[11px] text-slate-400 tabular-nums">${fmtInt(d.count)}</div>
                    </div>`
                    )
                    .join('')}
                </div>
                <div class="mt-3 pt-3 border-t border-slate-100 space-y-1.5 text-xs">
                  ${(wa.browsers || [])
                    .map(
                      (b) => `
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-slate-600 break-words leading-snug">${escapeHtml(b.name)}</span>
                      <span class="font-mono font-semibold text-slate-800 tabular-nums shrink-0">${Number(b.share || 0).toFixed(1)}%</span>
                    </div>`
                    )
                    .join('')}
                </div>
              </div>

              <!-- Top Regions (Indonesia) -->
              <div class="lg:col-span-3 bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col">
                <div class="mb-4">
                  <h3 class="font-display font-bold text-sm text-slate-900">Kota Teratas</h3>
                  <p class="text-xs text-slate-500 mt-0.5">Sebaran pengunjung Indonesia</p>
                </div>
                <div class="space-y-3 flex-1">
                  ${regions
                    .slice(0, 7)
                    .map((r) => {
                      const barPct = Math.max(8, Math.round((r.visitors / maxRegionVis) * 100));
                      return `
                        <div>
                          <div class="flex items-baseline justify-between gap-2 text-xs">
                            <span class="font-semibold text-slate-800 break-words leading-snug">${escapeHtml(r.city)}</span>
                            <span class="font-mono font-bold text-slate-900 tabular-nums shrink-0">${fmtInt(r.visitors)}</span>
                          </div>
                          <div class="flex items-center justify-between gap-2 mt-1">
                            <div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden min-w-[40px]">
                              <div class="h-full bg-cyan-600 rounded-full" style="width:${barPct}%"></div>
                            </div>
                            <span class="text-[10px] text-slate-400 text-right leading-snug">${escapeHtml(r.province)}</span>
                          </div>
                        </div>`;
                    })
                    .join('')}
                </div>
              </div>
            </section>

            <!-- Bottom 2-Column High-Density Tables: Top Pages & Live Recent Visits -->
            <section class="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <!-- Top Pages Table -->
              <div class="xl:col-span-7 bg-white rounded-2xl border border-slate-200/90 overflow-hidden flex flex-col">
                <div class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 class="font-display font-bold text-sm text-slate-900">Halaman Paling Banyak Dikunjungi</h3>
                    <p class="text-xs text-slate-500 mt-0.5">Urutkan berdasarkan views, visitor unik, atau klik demo</p>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <div class="relative w-full sm:w-auto">
                      <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                      <input type="text" id="sa-vis-page-search" value="${escapeHtml(state.pageQuery)}" placeholder="Cari URL atau halaman..." class="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 w-full sm:w-44 focus:outline-none focus:border-emerald-500" />
                    </div>
                    <select id="sa-vis-page-sort" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 font-medium focus:outline-none focus:border-emerald-500">
                      <option value="views" ${state.pageSort === 'views' ? 'selected' : ''}>Terbanyak: Views</option>
                      <option value="uniques" ${state.pageSort === 'uniques' ? 'selected' : ''}>Terbanyak: Unik</option>
                      <option value="demo_starts" ${state.pageSort === 'demo_starts' ? 'selected' : ''}>Terbanyak: Demo</option>
                      <option value="bounce_rate" ${state.pageSort === 'bounce_rate' ? 'selected' : ''}>Bounce Terendah</option>
                    </select>
                  </div>
                </div>
                <div class="overflow-x-auto flex-1">
                  <table class="w-full text-xs">
                    <thead>
                      <tr class="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-semibold">
                        <th class="text-left px-5 py-2.5">Halaman</th>
                        <th class="text-right px-3 py-2.5">Views</th>
                        <th class="text-right px-3 py-2.5">Unik</th>
                        <th class="text-right px-3 py-2.5">Durasi</th>
                        <th class="text-right px-3 py-2.5">Bounce</th>
                        <th class="text-right px-5 py-2.5">Klik Demo</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${
                        pages.length === 0
                          ? `<tr><td colspan="6" class="px-5 py-8 text-center text-slate-400">Tidak ada halaman yang cocok dengan pencarian "${escapeHtml(state.pageQuery)}".</td></tr>`
                          : pages
                              .slice(0, 10)
                              .map(
                                (p) => `
                              <tr class="hover:bg-slate-50/70 transition-colors">
                                <td class="px-4 sm:px-5 py-3 min-w-[160px] max-w-[260px]">
                                  <div class="font-semibold text-slate-900 break-words leading-snug">${escapeHtml(p.title)}</div>
                                  <div class="font-mono text-[11px] text-slate-400 break-all leading-snug mt-0.5">${escapeHtml(p.path)}</div>
                                </td>
                                <td class="px-3 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">${fmtInt(p.views)}</td>
                                <td class="px-3 py-3 text-right font-mono text-slate-600 tabular-nums">${fmtInt(p.uniques)}</td>
                                <td class="px-3 py-3 text-right font-mono text-slate-600 tabular-nums">${fmtDur(p.avg_sec)}</td>
                                <td class="px-3 py-3 text-right font-mono tabular-nums ${p.bounce_rate <= 28 ? 'text-emerald-700 font-semibold' : 'text-slate-600'}">${p.bounce_rate.toFixed(1)}%</td>
                                <td class="px-5 py-3 text-right font-mono font-bold text-emerald-700 tabular-nums">${fmtInt(p.demo_starts)}</td>
                              </tr>`
                              )
                              .join('')
                      }
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- Live Recorded Visitor Feed -->
              <div class="xl:col-span-5 bg-white rounded-2xl border border-slate-200/90 overflow-hidden flex flex-col">
                <div class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 class="font-display font-bold text-sm text-slate-900">Aktivitas Kunjungan Terbaru</h3>
                    <p class="text-xs text-slate-500 mt-0.5">Merekam sesi kunjungan aktual di platform</p>
                  </div>
                  <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px]">
                    ${[
                      { id: 'all', label: 'Semua' },
                      { id: 'demo', label: 'Demo' },
                      { id: 'organic', label: 'Google' },
                      { id: 'whatsapp', label: 'WA' },
                    ]
                      .map(
                        (f) =>
                          `<button type="button" data-sa-vis-log="${f.id}" class="px-2 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.logFilter === f.id)}">${f.label}</button>`
                      )
                      .join('')}
                  </div>
                </div>
                <div class="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-[420px]">
                  ${
                    recentVisits.length === 0
                      ? `<div class="p-8 text-center text-xs text-slate-400">Belum ada kunjungan untuk filter ini.</div>`
                      : recentVisits
                          .map(
                            (v) => `
                          <div class="px-5 py-3 hover:bg-slate-50/70 transition-colors flex items-start justify-between gap-3">
                            <div class="min-w-0">
                              <div class="text-xs font-semibold text-slate-900 break-words leading-snug">${escapeHtml(v.title || v.path)}</div>
                              <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                                <span class="font-mono text-slate-600">${escapeHtml(v.path)}</span>
                                <span aria-hidden="true">·</span>
                                <span>${escapeHtml(sourceLabelMap[v.source] || v.source || 'Direct')}</span>
                                <span aria-hidden="true">·</span>
                                <span>${escapeHtml(v.browser || deviceLabelMap[v.device] || 'Browser')}</span>
                              </div>
                            </div>
                            <div class="text-right shrink-0">
                              <div class="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">${escapeHtml(fmtRelTime(v.ts))}</div>
                              <div class="text-[11px] text-slate-400 mt-0.5">${escapeHtml(v.city || 'Indonesia')}${v.is_demo ? ' · <span class="text-emerald-700 font-semibold">Demo</span>' : ''}</div>
                            </div>
                          </div>`
                          )
                          .join('')
                  }
                </div>
              </div>
            </section>
          </div>
        `;

        // Chart 1: Primary Spline Area Trend
        const secondDataset =
          state.chartMode === 'traffic'
            ? {
                label: 'Pageviews',
                data: seriesPageviews,
                borderColor: '#0891b2',
                backgroundColor: 'rgba(8, 145, 178, 0.08)',
                borderWidth: 2,
                fill: true,
                tension: 0.32,
                pointRadius: state.days <= 14 ? 3 : 1.5,
              }
            : {
                label: 'Klik Coba Demo',
                data: seriesDemos,
                borderColor: '#0f172a',
                backgroundColor: 'rgba(15, 23, 42, 0.08)',
                borderWidth: 2,
                fill: true,
                tension: 0.32,
                pointRadius: state.days <= 14 ? 3 : 1.5,
              };

        ChartRegistry.register('sa-web-visitor-trend-chart', {
          type: 'line',
          data: {
            labels: chartLabels,
            datasets: [
              {
                label: 'Pengunjung Unik',
                data: seriesVisitors,
                borderColor: '#059669',
                backgroundColor: 'rgba(16, 185, 129, 0.14)',
                borderWidth: 2.5,
                fill: true,
                tension: 0.32,
                pointRadius: state.days <= 14 ? 3.5 : 2,
              },
              secondDataset,
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'top',
                align: 'end',
                labels: { usePointStyle: true, boxWidth: 8, font: { size: 11 } },
              },
              tooltip: {
                callbacks: {
                  label: (ctx) => ` ${ctx.dataset.label}: ${fmtInt(ctx.parsed.y)}`,
                },
              },
            },
            scales: {
              y: {
                beginAtZero: true,
                grid: { color: '#f1f5f9' },
                ticks: { callback: (v) => fmtInt(v), font: { size: 11 } },
              },
              x: {
                grid: { display: false },
                ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 10, font: { size: 11 } },
              },
            },
          },
        });

        // Chart 2: Device Doughnut
        ChartRegistry.register('sa-web-visitor-device-chart', {
          type: 'doughnut',
          data: {
            labels: deviceRows.map((d) => d.label),
            datasets: [
              {
                data: deviceRows.map((d) => d.count),
                backgroundColor: ['#059669', '#0f172a', '#0891b2'],
                borderWidth: 2,
                hoverOffset: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '68%',
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    const row = deviceRows[ctx.dataIndex];
                    return ` ${row.label}: ${fmtInt(row.count)} (${row.pct.toFixed(1)}%)`;
                  },
                },
              },
            },
          },
        });

        // Bind interactive controls
        container.querySelectorAll('[data-sa-vis-days]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.days = Number(btn.getAttribute('data-sa-vis-days')) || 14;
            draw();
          });
        });
        container.querySelectorAll('[data-sa-vis-mode]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.chartMode = btn.getAttribute('data-sa-vis-mode') || 'traffic';
            draw();
          });
        });
        container.querySelectorAll('[data-sa-vis-log]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.logFilter = btn.getAttribute('data-sa-vis-log') || 'all';
            draw();
          });
        });
        const pageSearchEl = container.querySelector('#sa-vis-page-search');
        if (pageSearchEl) {
          pageSearchEl.addEventListener('input', () => {
            const caret = pageSearchEl.selectionStart;
            state.pageQuery = pageSearchEl.value;
            draw();
            const refreshed = container.querySelector('#sa-vis-page-search');
            if (refreshed) {
              refreshed.focus();
              try {
                refreshed.setSelectionRange(caret, caret);
              } catch (e) {}
            }
          });
        }
        const pageSortEl = container.querySelector('#sa-vis-page-sort');
        if (pageSortEl) {
          pageSortEl.addEventListener('change', () => {
            state.pageSort = pageSortEl.value;
            draw();
          });
        }
        const exportBtn = container.querySelector('#sa-vis-export-csv');
        if (exportBtn) {
          exportBtn.addEventListener('click', () => {
            if (typeof API.exportWebAnalyticsCsv !== 'function') return;
            const csv = API.exportWebAnalyticsCsv(state.days === 1 ? 7 : state.days);
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `mdigi-visitor-web-${state.days}hari-${todayISO()}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            if (global.UI && typeof global.UI.toast === 'function') {
              global.UI.toast('Laporan CSV visitor web berhasil diunduh.', 'success');
            }
          });
        }

        if (typeof global.refreshIcons === 'function') {
          global.refreshIcons();
        }
      };

      draw();
    },
  };

  global.EnterpriseSuite = EnterpriseSuite;
})(window);
