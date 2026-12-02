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
              <button type="submit" class="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700">Proses Retur &amp; Kembalikan Stok</button>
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
            r.description || '',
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
      const lines = [
        ['LAPORAN LABA RUGI BERSIH', tenant.name].map(csvEscape).join(','),
        ['Periode', report.period === 'all' ? 'Semua Periode' : report.period].map(csvEscape).join(','),
        '',
        ['Komponen Keuangan', 'Nominal (Rp)'].map(csvEscape).join(','),
        ['Pendapatan / Omzet Efektif', report.effectiveRevenue].map(csvEscape).join(','),
        ['Harga Pokok Penjualan (HPP / Modal)', -report.totalHpp].map(csvEscape).join(','),
        ['Laba / Rugi Kotor', report.grossProfit].map(csvEscape).join(','),
      ];
      Object.keys(report.opexByCat).forEach((cat) => {
        lines.push([`Beban: ${cat}`, -report.opexByCat[cat]].map(csvEscape).join(','));
      });
      lines.push(['Total Beban Operasional', -report.totalOpex].map(csvEscape).join(','));
      lines.push(['Laba / Rugi Operasional', report.operatingProfit].map(csvEscape).join(','));
      lines.push([`Estimasi Pajak (${report.taxRate}%)`, -report.estimatedTax].map(csvEscape).join(','));
      lines.push(['LABA / RUGI BERSIH (NET PROFIT)', report.netProfit].map(csvEscape).join(','));
      lines.push(['Status', report.netProfit < 0 ? 'RUGI / MINUS' : report.netProfit > 0 ? 'UNTUNG BERSIH' : 'IMPAS'].map(csvEscape).join(','));

      const fname = `LabaRugi-${(tenant.subdomain || 'usaha')}-${report.period === 'all' ? 'semua' : report.period}.csv`;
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
       SHARED UI HUB: SUB-TABS DI HALAMAN ARUS KAS / OPERASIONAL
       ======================================================================== */
    renderEnterpriseTabsNav(activeSubTab, tenant) {
      ensureEnterpriseArrays(tenant);
      const openDebts = (tenant.ledger_debts || []).filter((d) => d.status === 'aktif' && Number(d.amount) > Number(d.paid || 0)).length;
      const highAudits = (tenant.audit_logs || []).filter((a) => a.severity === 'high').length;
      const tabs = [
        { id: 'bku', label: 'Buku Kas (BKU)', icon: 'book-open' },
        { id: 'labarugi', label: 'Laba Rugi Bersih', icon: 'trending-up' },
        { id: 'shift', label: 'Tutup Shift Kasir', icon: 'lock' },
        { id: 'kasbon', label: `Kasbon & Hutang${openDebts > 0 ? ' (' + openDebts + ')' : ''}`, icon: 'hand-coins' },
        { id: 'member', label: `Member & Poin (${(tenant.members || []).length})`, icon: 'award' },
        { id: 'audit', label: `Audit Log${highAudits > 0 ? ' (' + highAudits + ')' : ''}`, icon: 'shield-alert' },
      ];
      return `
        <div class="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1.5 shadow-xs">
          ${tabs
            .map(
              (tb) => `
            <button type="button" data-ent-subtab="${tb.id}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                activeSubTab === tb.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }">
              <i data-lucide="${tb.icon}" class="w-3.5 h-3.5"></i>
              <span>${tb.label}</span>
            </button>`
            )
            .join('')}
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

    /* ---------------- SUB-TAB 2: LABA RUGI BERSIH & EXPORT EXCEL/CSV ---------------- */
    renderLabaRugiSubView(container, tenant, { readOnly, reload }) {
      const allMonths = Array.from(
        new Set([currentMonthISO(), ...(tenant.cashflow || []).map((c) => (c.date || '').slice(0, 7)).filter(Boolean)])
      ).sort().reverse();
      const selectedMonth = container.dataset.cfMonth || 'all';
      const taxRate = Number(container.dataset.plTaxRate != null ? container.dataset.plTaxRate : 0.5);
      const r = this.computeNetProfitReport(tenant, selectedMonth, taxRate);
      const isLoss = r.netProfit < 0;

      container.innerHTML = `
        <div class="space-y-5">
          ${this.renderEnterpriseTabsNav('labarugi', tenant)}

          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Laporan Laba Rugi Bersih (Net Profit)</h2>
              <p class="text-sm text-slate-500 mt-0.5">Rekonsiliasi otomatis Omzet, HPP (Modal), Beban Operasional BKU &amp; Estimasi Pajak.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="pl-month-filter" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700">
                <option value="all" ${selectedMonth === 'all' ? 'selected' : ''}>Semua Periode</option>
                ${allMonths.map((m) => `<option value="${m}" ${selectedMonth === m ? 'selected' : ''}>Periode ${m}</option>`).join('')}
              </select>
              <select id="pl-tax-rate" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700">
                <option value="0" ${taxRate === 0 ? 'selected' : ''}>Pajak 0% (Tanpa Pajak)</option>
                <option value="0.5" ${taxRate === 0.5 ? 'selected' : ''}>PPh Final UMKM 0,5%</option>
                <option value="11" ${taxRate === 11 ? 'selected' : ''}>PPN 11%</option>
              </select>
              <button type="button" id="pl-export-csv" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap">
                <i data-lucide="file-spreadsheet" class="w-4 h-4"></i> Ekspor Excel / CSV
              </button>
              <button type="button" id="pl-print-a4" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
                <i data-lucide="printer" class="w-4 h-4"></i> Cetak A4
              </button>
            </div>
          </div>

          <!-- KPI 4 Kolom -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Pendapatan / Omzet</div>
              <div class="font-mono text-xl font-bold text-slate-900 mt-1.5 tabular-nums">${formatRp(r.effectiveRevenue)}</div>
              <div class="text-[11px] text-slate-500 mt-1">Retur / Void: ${formatRp(r.refundTotal)}</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Laba / Rugi Kotor</div>
              <div class="font-mono text-xl font-bold ${r.grossProfit < 0 ? 'text-rose-600' : 'text-emerald-600'} mt-1.5 tabular-nums">${formatSignedRp(r.grossProfit)}</div>
              <div class="text-[11px] text-slate-500 mt-1">HPP / Modal: ${formatRp(r.totalHpp)}</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4">
              <div class="text-xs text-slate-500 font-medium">Total Beban Operasional</div>
              <div class="font-mono text-xl font-bold text-rose-600 mt-1.5 tabular-nums">${formatRp(r.totalOpex)}</div>
              <div class="text-[11px] text-slate-500 mt-1">${Object.keys(r.opexByCat).length} kategori beban BKU</div>
            </div>
            <div class="rounded-xl border p-4 ${isLoss ? 'bg-rose-50 border-rose-300' : 'bg-emerald-50/70 border-emerald-300'}">
              <div class="text-xs font-bold ${isLoss ? 'text-rose-800' : 'text-emerald-800'}">${isLoss ? 'RUGI BERSIH (MINUS)' : 'LABA BERSIH (NET PROFIT)'}</div>
              <div class="font-mono text-xl font-extrabold ${isLoss ? 'text-rose-700' : 'text-emerald-700'} mt-1.5 tabular-nums">${formatSignedRp(r.netProfit)}</div>
              <div class="text-[11px] font-semibold ${isLoss ? 'text-rose-700' : 'text-emerald-700'} mt-1">Margin Bersih: ${r.netMarginPct}%</div>
            </div>
          </div>

          ${
            isLoss
              ? `<div class="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3.5 flex items-start gap-3">
                  <i data-lucide="alert-triangle" class="w-5 h-5 text-rose-600 shrink-0 mt-0.5"></i>
                  <div class="text-xs sm:text-sm text-rose-900">
                    <strong>Peringatan Rugi Bersih:</strong> Usaha mengalami kerugian bersih sebesar <strong class="font-mono">${formatRp(r.netProfit)}</strong> pada periode ini. Evaluasi biaya operasional (${formatRp(r.totalOpex)}) atau margin jual produk Anda.
                  </div>
                </div>`
              : ''
          }

          <!-- Rincian Statement Laba Rugi -->
          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 class="font-display font-bold text-sm text-slate-900">Rincian Laporan Laba Rugi (Income Statement)</h3>
              <span class="text-xs font-mono text-slate-500">${selectedMonth === 'all' ? 'Semua Periode' : 'Periode ' + selectedMonth}</span>
            </div>
            <div class="divide-y divide-slate-100 text-sm">
              <div class="px-5 py-3 flex justify-between"><span class="font-medium text-slate-700">1. Pendapatan / Omzet Usaha (Setelah Retur)</span><span class="font-mono font-bold text-slate-900">${formatRp(r.effectiveRevenue)}</span></div>
              <div class="px-5 py-3 flex justify-between"><span class="text-slate-600">2. Harga Pokok Penjualan (HPP / Modal Barang)</span><span class="font-mono text-rose-600">${r.totalHpp > 0 ? '-' + formatRp(r.totalHpp) : 'Rp 0'}</span></div>
              <div class="px-5 py-3 flex justify-between bg-slate-50/80"><span class="font-bold text-slate-900">Laba / Rugi Kotor (Gross Profit)</span><span class="font-mono font-bold ${r.grossProfit < 0 ? 'text-rose-600' : 'text-emerald-700'}">${formatSignedRp(r.grossProfit)}</span></div>
              ${
                Object.keys(r.opexByCat).length === 0
                  ? `<div class="px-5 py-3 text-xs text-slate-400">Belum ada catatan beban operasional pada periode ini.</div>`
                  : Object.entries(r.opexByCat)
                      .map(
                        ([cat, val]) => `
                    <div class="px-5 py-2.5 flex justify-between text-xs pl-8">
                      <span class="text-slate-600">Beban: ${escapeHtml(cat)}</span>
                      <span class="font-mono text-rose-600">-${formatRp(val)}</span>
                    </div>`
                      )
                      .join('')
              }
              <div class="px-5 py-3 flex justify-between"><span class="font-medium text-slate-700">3. Total Beban Operasional</span><span class="font-mono font-semibold text-rose-600">-${formatRp(r.totalOpex)}</span></div>
              <div class="px-5 py-3 flex justify-between"><span class="text-slate-600">4. Estimasi Pajak Usaha (${r.taxRate}%)</span><span class="font-mono text-slate-700">-${formatRp(r.estimatedTax)}</span></div>
              <div class="px-5 py-4 flex justify-between items-center ${isLoss ? 'bg-rose-50' : 'bg-emerald-50/70'}">
                <span class="font-display font-bold text-base ${isLoss ? 'text-rose-900' : 'text-emerald-900'}">${isLoss ? 'RUGI BERSIH PERIODE (MINUS)' : 'LABA BERSIH PERIODE (NET PROFIT)'}</span>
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
              <div class="border-b-2 border-slate-900 pb-3 flex justify-between items-start">
                <div>
                  <div class="font-display font-bold text-lg text-slate-900">${escapeHtml(tenant.name)}</div>
                  <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
                </div>
                <div class="text-right">
                  <div class="font-display font-bold text-sm">LAPORAN LABA RUGI BERSIH</div>
                  <div class="text-xs text-slate-500">Periode: ${selectedMonth === 'all' ? 'Semua Periode' : selectedMonth}</div>
                </div>
              </div>
              <table class="w-full text-xs border-collapse border border-slate-300">
                <tbody>
                  <tr><td class="border border-slate-300 p-2 font-semibold">Pendapatan / Omzet Usaha</td><td class="border border-slate-300 p-2 text-right font-mono">${formatRp(r.effectiveRevenue)}</td></tr>
                  <tr><td class="border border-slate-300 p-2">Harga Pokok Penjualan (HPP)</td><td class="border border-slate-300 p-2 text-right font-mono text-rose-700">-${formatRp(r.totalHpp)}</td></tr>
                  <tr class="bg-slate-100 font-bold"><td class="border border-slate-300 p-2">Laba / Rugi Kotor</td><td class="border border-slate-300 p-2 text-right font-mono ${r.grossProfit < 0 ? 'text-rose-700' : 'text-emerald-700'}">${formatSignedRp(r.grossProfit)}</td></tr>
                  ${Object.entries(r.opexByCat).map(([cat, val]) => `<tr><td class="border border-slate-300 p-2 pl-5">Beban: ${escapeHtml(cat)}</td><td class="border border-slate-300 p-2 text-right font-mono text-rose-700">-${formatRp(val)}</td></tr>`).join('')}
                  <tr><td class="border border-slate-300 p-2 font-semibold">Total Beban Operasional</td><td class="border border-slate-300 p-2 text-right font-mono text-rose-700">-${formatRp(r.totalOpex)}</td></tr>
                  <tr><td class="border border-slate-300 p-2">Estimasi Pajak (${r.taxRate}%)</td><td class="border border-slate-300 p-2 text-right font-mono">-${formatRp(r.estimatedTax)}</td></tr>
                  <tr class="${isLoss ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'} font-bold text-sm">
                    <td class="border border-slate-300 p-2.5">${isLoss ? 'RUGI BERSIH (MINUS)' : 'LABA BERSIH (NET PROFIT)'}</td>
                    <td class="border border-slate-300 p-2.5 text-right font-mono">${formatSignedRp(r.netProfit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>`;
          UI.openPrintModal({
            title: 'Laporan Laba Rugi Bersih — ' + tenant.name,
            paper: 'A4',
            htmlContent: htmlA4,
            waPhone: tenant.settings.admin_wa,
            waName: 'Owner ' + tenant.name,
            waSummary: `Laporan Laba Rugi Bersih ${tenant.name} (${selectedMonth === 'all' ? 'Semua Periode' : selectedMonth}):\n- Omzet: ${formatRp(r.effectiveRevenue)}\n- HPP: ${formatRp(r.totalHpp)}\n- Beban Ops: ${formatRp(r.totalOpex)}\n- ${isLoss ? 'RUGI BERSIH (MINUS)' : 'LABA BERSIH'}: ${formatSignedRp(r.netProfit)} (${r.netMarginPct}%)`,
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
                ? `<button type="button" id="dbt-add-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap">
                    <i data-lucide="plus" class="w-4 h-4"></i> Catat Kasbon / Hutang Baru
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
      const state = {
        days: Number(container.dataset.ownerDays) || 14,
        topMetric: container.dataset.ownerTopMetric || 'revenue', // 'revenue' | 'qty'
        scenario: container.dataset.ownerScenario || 'realistic', // 'conservative' | 'realistic' | 'optimistic'
      };

      const itemNounMap = {
        toko: 'Produk',
        apotek: 'Obat',
        bengkel: 'Sparepart & Jasa',
        percetakan: 'Bahan & Produk Cetak',
        laundry: 'Layanan Laundry',
        klinik: 'Tindakan & Layanan',
        sekolah: 'Kategori Pembayaran',
        bimbel: 'Paket Bimbel & Kursus',
        pesantren: 'Kategori Pembayaran Santri',
        paud: 'Program & Tagihan PAUD',
        cucimobil: 'Paket Cuci & Add-On',
        barbershop: 'Jasa & Produk Barber',
        servishp: 'Perangkat & Jasa Servis',
        rental: 'Unit Aset Sewa',
        tokoonline: 'Produk Toko Online',
        undangan: 'Amplop & Kas Acara',
      };
      const itemNoun = itemNounMap[tenant.app_type] || 'Produk';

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
          <section class="space-y-5" aria-label="Analitik Visual Owner">
            <!-- Section Header + Segmented Period Control -->
            <div class="flex flex-wrap items-end justify-between gap-3 pt-1">
              <div class="min-w-0">
                <h2 class="font-display font-bold text-base sm:text-lg text-slate-900 tracking-tight">Analitik Visual Owner</h2>
                <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                  <span>Khusus Pemilik Usaha</span>
                  <span aria-hidden="true">·</span>
                  <span>Transaksi aktif non-void</span>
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
                <div class="p-4 sm:p-5">
                  <div class="text-xs font-medium text-slate-500">Rata-rata Penjualan / Hari (${state.days} Hr)</div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1.5">${formatRp(data.dailyAverage)}</div>
                  <div class="text-xs text-slate-500 mt-1.5 flex items-center gap-1.5 flex-wrap">
                    <span>Total ${formatRp(data.totalPeriodRevenue)} (${data.totalPeriodTx} trx)</span>
                    <span aria-hidden="true">·</span>
                    ${trendBadgeHtml}
                  </div>
                </div>

                <div class="p-4 sm:p-5">
                  <div class="text-xs font-medium text-slate-500">${escapeHtml(itemNoun)} Terlaris #1</div>
                  <div class="font-display text-base sm:text-lg font-bold text-slate-900 truncate mt-1.5" title="${bestItem ? escapeHtml(bestItem.name) : ''}">
                    ${bestItem ? escapeHtml(bestItem.name) : 'Belum ada data penjualan'}
                  </div>
                  <div class="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                    ${
                      bestItem
                        ? `<span class="text-emerald-700 font-semibold">${formatRp(bestItem.revenue)}</span> · ${bestItem.qty} unit · ${bestItem.sharePct}% omzet`
                        : 'Catat transaksi pertama untuk melihat peringkat'
                    }
                  </div>
                </div>

                <div class="p-4 sm:p-5">
                  <div class="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                    <span>Proyeksi Omzet Bulan Ini</span>
                    <span class="font-mono text-slate-600 tabular-nums">Hari ${mp.dayOfMonth}/${mp.daysInMonth}</span>
                  </div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold text-emerald-700 tabular-nums mt-1.5">${formatRp(mp.projectedCurrentMonth)}</div>
                  <div class="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                    Aktual ${formatRp(mp.actualMtd)} · Est. 3 Bln: <strong class="text-slate-700">${formatRp(mp.next3MonthsTotal)}</strong>
                  </div>
                </div>
              </div>
            </div>

            <!-- Chart 1: Daily Sales Trend (Full Width Anchor) -->
            <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
              <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <h3 class="font-display font-bold text-sm text-slate-900">Tren Penjualan Harian</h3>
                  <p class="text-xs text-slate-500 mt-0.5">Pergerakan omzet harian dibanding garis rata-rata (${formatRp(data.dailyAverage)}/hari)</p>
                </div>
                <div class="flex items-center gap-4 text-xs text-slate-600">
                  <span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 bg-emerald-600 inline-block"></span> Omzet Harian</span>
                  <span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 border-t border-dashed border-slate-500 inline-block"></span> Rata-rata</span>
                </div>
              </div>
              <div class="h-64 relative w-full">
                <canvas id="owner-daily-trend-chart"></canvas>
              </div>
            </div>

            <!-- Chart 2 & Chart 3: Top Products Comparison + Monthly Revenue Projection -->
            <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <!-- Chart 2: Perbandingan Produk Terlaris -->
              <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col">
                <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div class="min-w-0">
                    <h3 class="font-display font-bold text-sm text-slate-900">Perbandingan ${escapeHtml(itemNoun)} Terlaris</h3>
                    <p class="text-xs text-slate-500 mt-0.5">Top ${Math.min(6, topList.length)} dari ${data.uniqueItemsCount} item aktif terjual</p>
                  </div>
                  <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0" role="group" aria-label="Metrik produk terlaris">
                    <button type="button" data-owner-top-metric="revenue" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.topMetric === 'revenue')}">Omzet (Rp)</button>
                    <button type="button" data-owner-top-metric="qty" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.topMetric === 'qty')}">Qty Terjual</button>
                  </div>
                </div>
                ${
                  topList.length === 0
                    ? `<div class="flex-1 flex flex-col items-center justify-center py-10 text-center space-y-2">
                        <p class="text-sm font-semibold text-slate-700">Belum ada data ${escapeHtml(itemNoun.toLowerCase())} terjual</p>
                        <p class="text-xs text-slate-500 max-w-xs">Grafik perbandingan peringkat terlaris akan muncul otomatis setelah transaksi pertama tercatat.</p>
                      </div>`
                    : `<div class="h-60 relative w-full">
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

              <!-- Chart 3: Proyeksi Pendapatan Bulanan -->
              <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col">
                <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div class="min-w-0">
                    <h3 class="font-display font-bold text-sm text-slate-900">Proyeksi Pendapatan Bulanan</h3>
                    <p class="text-xs text-slate-500 mt-0.5">Aktual vs estimasi sisa bulan &amp; proyeksi 3 bulan ke depan (${data.growthRatePct >= 0 ? '+' : ''}${data.growthRatePct}%/bln)</p>
                  </div>
                  <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0" role="group" aria-label="Skenario proyeksi">
                    <button type="button" data-owner-scenario="conservative" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'conservative')}">Konservatif</button>
                    <button type="button" data-owner-scenario="realistic" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'realistic')}">Realistis</button>
                    <button type="button" data-owner-scenario="optimistic" class="px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${segBtn(state.scenario === 'optimistic')}">Optimis</button>
                  </div>
                </div>
                <div class="h-60 relative w-full">
                  <canvas id="owner-monthly-proj-chart"></canvas>
                </div>
                <div class="mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <div class="text-slate-500">Run-Rate Harian</div>
                    <div class="font-mono font-bold text-slate-900 tabular-nums mt-0.5">${formatRp(mp.dailyRunRate)}</div>
                  </div>
                  <div>
                    <div class="text-slate-500">Est. Akhir Bulan</div>
                    <div class="font-mono font-bold text-cyan-700 tabular-nums mt-0.5">${formatRp(mp.projectedCurrentMonth)}</div>
                  </div>
                  <div>
                    <div class="text-slate-500">Proyeksi 3 Bln</div>
                    <div class="font-mono font-bold text-emerald-700 tabular-nums mt-0.5">${formatRp(mp.next3MonthsTotal)}</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        `;

        // Register Chart 1: Daily Sales Trend
        const dailyLabels = data.dailySeries.map((d) => d.label);
        const dailyValues = data.dailySeries.map((d) => d.revenue);
        const avgLineValues = data.dailySeries.map(() => data.dailyAverage);
        ChartRegistry.register('owner-daily-trend-chart', {
          type: 'line',
          data: {
            labels: dailyLabels,
            datasets: [
              {
                label: 'Omzet Harian',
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
                      return ` Omzet: ${formatRp(ctx.parsed.y)} (${pt ? pt.txCount : 0} trx)`;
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

        // Register Chart 2: Top Products Horizontal Bar
        if (topList.length > 0) {
          const palette = ['#0f172a', '#059669', '#0891b2', '#334155', '#64748b', '#94a3b8'];
          const truncLabel = (s) => (s.length > 22 ? s.slice(0, 21) + '…' : s);
          ChartRegistry.register('owner-top-products-chart', {
            type: 'bar',
            data: {
              labels: topList.map((it) => truncLabel(it.name)),
              datasets: [
                {
                  label: state.topMetric === 'qty' ? 'Qty Terjual' : 'Omzet (Rp)',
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
                        ? ` Terjual: ${it.qty} unit (Omzet ${formatRp(it.revenue)})`
                        : ` Omzet: ${formatRp(it.revenue)} (${it.qty} unit · ${it.sharePct}%)`;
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

        // Register Chart 3: Monthly Revenue Projection (Stacked Bar + Trend Line)
        ChartRegistry.register('owner-monthly-proj-chart', {
          type: 'bar',
          data: {
            labels: mp.months.map((m) => m.label),
            datasets: [
              {
                label: 'Pendapatan Aktual',
                data: mp.months.map((m) => m.actual),
                backgroundColor: '#0f172a',
                borderRadius: 5,
                stack: 'rev',
              },
              {
                label: 'Estimasi Sisa Bulan Ini',
                data: mp.months.map((m) => m.remainder),
                backgroundColor: '#0891b2',
                borderRadius: 5,
                stack: 'rev',
              },
              {
                label: 'Proyeksi Bulanan',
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
  };

  global.EnterpriseSuite = EnterpriseSuite;
})(window);
