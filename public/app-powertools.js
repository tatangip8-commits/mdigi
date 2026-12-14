/* ============================================================================
   mdigi.my.id — Pusat Fitur Pro Lintas 28 Aplikasi (AppPowerTools)
   1. Cetak Struk Bluetooth Thermal Langsung (Web Bluetooth ESC/POS 58mm/80mm)
   2. Shift Kasir & Tutup Buku Harian (Rekonsiliasi Laci Uang)
   3. Export Excel (.xls) / CSV & Import Data Massal (CSV / Paste Excel)
   4. Scanner Barcode & QR via Kamera HP + Barcode Gun USB/Bluetooth
   5. Buku Hutang, Piutang & Pengingat Jatuh Tempo WhatsApp Terpusat
   6. Audit Trail (Log Aktivitas Staf Otomatis Lintas Modul)
   7. Poin Member & Kode Voucher Diskon + Broadcast Promo WhatsApp
   ============================================================================ */
(function (global) {
  'use strict';

  const esc = (v) => (typeof global.escapeHtml === 'function' ? global.escapeHtml(v) : String(v == null ? '' : v));
  const rp = (v) => (typeof global.formatRp === 'function' ? global.formatRp(v) : 'Rp ' + (Number(v) || 0).toLocaleString('id-ID'));
  const fmtDate = (v) => (typeof global.formatDateID === 'function' ? global.formatDateID(v) : String(v || '-'));
  const today = () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10));
  const nowISO = () => new Date().toISOString();
  const safeNum = (v, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb || 0;
  };
  const uid = (prefix) => prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);

  function fmtDateTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yy} ${hh}:${mi}`;
  }

  function getActiveActor() {
    try {
      if (global.BukasApp && typeof global.BukasApp.getActiveActor === 'function') {
        return global.BukasApp.getActiveActor();
      }
    } catch (e) {}
    return { name: 'Staf / Admin', role: 'admin' };
  }

  function ensurePowerToolsData(tenant) {
    if (!tenant.data || typeof tenant.data !== 'object') tenant.data = {};
    if (!Array.isArray(tenant.data.cashflow)) tenant.data.cashflow = [];
    if (!Array.isArray(tenant.audit_logs)) tenant.audit_logs = [];
    if (!tenant.data.powertools || typeof tenant.data.powertools !== 'object') {
      tenant.data.powertools = {};
    }
    const pt = tenant.data.powertools;
    if (!pt.printer || typeof pt.printer !== 'object') {
      pt.printer = {
        paperWidth: 58,
        autoCut: true,
        lastDeviceName: '',
        headerNote: '',
        footerNote: 'Terima kasih atas kunjungan Anda',
      };
    }
    if (!Array.isArray(pt.shifts)) pt.shifts = [];
    if (pt.active_shift === undefined) pt.active_shift = null;
    if (!Array.isArray(pt.debts)) pt.debts = [];
    if (!pt.loyalty || typeof pt.loyalty !== 'object') {
      pt.loyalty = {
        rp_per_point: 10000,
        point_value_rp: 500,
        members: [],
        vouchers: [],
        point_logs: [],
      };
    }
    if (!Array.isArray(pt.loyalty.members)) pt.loyalty.members = [];
    if (!Array.isArray(pt.loyalty.vouchers)) pt.loyalty.vouchers = [];
    if (!Array.isArray(pt.loyalty.point_logs)) pt.loyalty.point_logs = [];
    if (!Array.isArray(pt.scan_history)) pt.scan_history = [];
    if (!Array.isArray(pt.stock_opnames)) pt.stock_opnames = [];
    return pt;
  }

  /* ==========================================================================
     1. WEB BLUETOOTH ESC/POS THERMAL PRINTER ENGINE (58mm & 80mm)
     ========================================================================== */
  const BLE_SERVICES = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    '0000fee7-0000-1000-8000-00805f9b34fb',
    '0000ae30-0000-1000-8000-00805f9b34fb',
  ];

  const BluetoothPrinter = {
    device: null,
    characteristic: null,
    deviceName: '',

    isSupported() {
      return typeof navigator !== 'undefined' && Boolean(navigator.bluetooth && navigator.bluetooth.requestDevice);
    },

    isConnected() {
      return Boolean(this.device && this.device.gatt && this.device.gatt.connected && this.characteristic);
    },

    async connect(tenantId) {
      if (!this.isSupported()) {
        throw new Error('Browser ini belum mendukung Web Bluetooth. Gunakan Google Chrome di Android/Desktop atau tombol RawBT Android.');
      }
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: BLE_SERVICES,
      });
      const server = await device.gatt.connect();
      let writableChar = null;
      const services = await server.getPrimaryServices();
      for (let i = 0; i < services.length; i++) {
        try {
          const chars = await services[i].getCharacteristics();
          for (let j = 0; j < chars.length; j++) {
            const props = chars[j].properties || {};
            if (props.writeWithoutResponse || props.write) {
              writableChar = chars[j];
              break;
            }
          }
          if (writableChar) break;
        } catch (e) {}
      }
      if (!writableChar) {
        try {
          server.disconnect();
        } catch (e) {}
        throw new Error('Printer terhubung, namun karakteristik cetak ESC/POS tidak ditemukan. Pastikan perangkat adalah printer thermal BLE.');
      }
      this.device = device;
      this.characteristic = writableChar;
      this.deviceName = device.name || 'Printer Thermal Bluetooth';
      device.addEventListener('gattserverdisconnected', () => {
        this.characteristic = null;
      });
      if (tenantId && global.API && typeof global.API.updateTenant === 'function') {
        global.API.updateTenant(tenantId, (t) => {
          const pt = ensurePowerToolsData(t);
          pt.printer.lastDeviceName = this.deviceName;
        });
      }
      return this.deviceName;
    },

    disconnect() {
      try {
        if (this.device && this.device.gatt && this.device.gatt.connected) {
          this.device.gatt.disconnect();
        }
      } catch (e) {}
      this.device = null;
      this.characteristic = null;
      this.deviceName = '';
    },

    toAscii(str) {
      return String(str || '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[–—]/g, '-')
        .replace(/[•·]/g, '-')
        .replace(/[^\x20-\x7E\n]/g, '');
    },

    wrapLine(text, width) {
      const clean = this.toAscii(text).trim();
      if (!clean) return [''];
      if (clean.length <= width) return [clean];
      const out = [];
      let rem = clean;
      while (rem.length > width) {
        let cut = rem.lastIndexOf(' ', width);
        if (cut <= 0) cut = width;
        out.push(rem.slice(0, cut).trimEnd());
        rem = rem.slice(cut).trimStart();
      }
      if (rem) out.push(rem);
      return out;
    },

    htmlToLines(htmlString, width) {
      const cols = width === 80 ? 48 : 32;
      const div = document.createElement('div');
      div.innerHTML = String(htmlString || '');
      div.querySelectorAll('script, style, svg, img, button, .no-print').forEach((el) => el.remove());

      const lines = [];
      const pushSep = () => {
        if (lines.length && lines[lines.length - 1] !== '-'.repeat(cols)) {
          lines.push('-'.repeat(cols));
        }
      };

      const walk = (node) => {
        if (!node) return;
        if (node.nodeType === 3) {
          const t = node.textContent.replace(/\s+/g, ' ').trim();
          if (t) this.wrapLine(t, cols).forEach((l) => lines.push(l));
          return;
        }
        if (node.nodeType !== 1) return;
        const tag = node.tagName.toUpperCase();
        if (tag === 'HR') {
          pushSep();
          return;
        }
        if (tag === 'BR') {
          lines.push('');
          return;
        }
        if (tag === 'TR') {
          const cells = Array.from(node.querySelectorAll('th, td')).map((c) => this.toAscii(c.textContent.replace(/\s+/g, ' ').trim()));
          if (cells.length === 2) {
            const left = cells[0];
            const right = cells[1];
            const gap = cols - left.length - right.length;
            if (gap >= 1) {
              lines.push(left + ' '.repeat(gap) + right);
            } else {
              this.wrapLine(left, cols).forEach((l) => lines.push(l));
              lines.push(' '.repeat(Math.max(0, cols - right.length)) + right);
            }
          } else if (cells.length > 0) {
            this.wrapLine(cells.filter(Boolean).join(' | '), cols).forEach((l) => lines.push(l));
          }
          return;
        }
        // Detect 2-column flex row (common in receipt summaries)
        const cls = String(node.className || '');
        if (cls.includes('justify-between') && node.children.length === 2) {
          const left = this.toAscii(node.children[0].textContent.replace(/\s+/g, ' ').trim());
          const right = this.toAscii(node.children[1].textContent.replace(/\s+/g, ' ').trim());
          const gap = cols - left.length - right.length;
          if (gap >= 1) {
            lines.push(left + ' '.repeat(gap) + right);
            return;
          }
        }
        if (/^H[1-4]$/.test(tag)) {
          const txt = this.toAscii(node.textContent.replace(/\s+/g, ' ').trim());
          if (txt) {
            lines.push('**CENTER**' + txt);
          }
          return;
        }
        const isBlock = /^(DIV|P|LI|SECTION|HEADER|FOOTER|ARTICLE|TABLE|THEAD|TBODY)$/.test(tag);
        if (isBlock && node.children.length === 0) {
          const txt = this.toAscii(node.textContent.replace(/\s+/g, ' ').trim());
          if (txt) this.wrapLine(txt, cols).forEach((l) => lines.push(l));
          return;
        }
        for (let i = 0; i < node.childNodes.length; i++) {
          walk(node.childNodes[i]);
        }
        if (cls.includes('border-b') || cls.includes('border-t')) {
          pushSep();
        }
      };

      walk(div);
      return lines.filter((l, idx) => !(l === '' && lines[idx - 1] === ''));
    },

    buildEscPosBytes(lines, opts) {
      const o = opts || {};
      const width = o.paperWidth === 80 ? 48 : 32;
      const bytes = [];
      const pushBytes = (arr) => {
        for (let i = 0; i < arr.length; i++) bytes.push(arr[i]);
      };
      const pushText = (txt) => {
        const clean = this.toAscii(txt);
        for (let i = 0; i < clean.length; i++) bytes.push(clean.charCodeAt(i) & 0x7f);
      };

      // ESC @ Initialize printer
      pushBytes([0x1b, 0x40]);
      // Left align default
      pushBytes([0x1b, 0x61, 0x00]);

      if (o.headerNote) {
        pushBytes([0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01]);
        this.wrapLine(o.headerNote, width).forEach((l) => {
          pushText(l + '\n');
        });
        pushBytes([0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00]);
      }

      lines.forEach((rawLine) => {
        if (rawLine.startsWith('**CENTER**')) {
          const t = rawLine.slice(10);
          pushBytes([0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01]);
          this.wrapLine(t, width).forEach((l) => pushText(l + '\n'));
          pushBytes([0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00]);
        } else {
          pushText(rawLine + '\n');
        }
      });

      if (o.footerNote) {
        pushText('-'.repeat(width) + '\n');
        pushBytes([0x1b, 0x61, 0x01]);
        this.wrapLine(o.footerNote, width).forEach((l) => pushText(l + '\n'));
        pushBytes([0x1b, 0x61, 0x00]);
      }

      // Feed 4 lines
      pushText('\n\n\n\n');
      if (o.autoCut !== false) {
        // GS V 66 0 (partial cut)
        pushBytes([0x1d, 0x56, 0x42, 0x00]);
      }
      return new Uint8Array(bytes);
    },

    async writeBytes(uint8) {
      if (!this.isConnected()) {
        throw new Error('Printer Bluetooth belum tersambung.');
      }
      const chunkSize = 80;
      const char = this.characteristic;
      const canNoResp = Boolean(char.properties && char.properties.writeWithoutResponse);
      for (let i = 0; i < uint8.length; i += chunkSize) {
        const chunk = uint8.slice(i, i + chunkSize);
        if (canNoResp && typeof char.writeValueWithoutResponse === 'function') {
          await char.writeValueWithoutResponse(chunk);
        } else {
          await char.writeValue(chunk);
        }
        await new Promise((r) => setTimeout(r, 28));
      }
    },

    buildRawBtUrl(uint8) {
      let binary = '';
      for (let i = 0; i < uint8.length; i++) binary += String.fromCharCode(uint8[i]);
      return 'rawbt:base64,' + btoa(binary);
    },

    async printHtml(htmlString, opts) {
      const o = opts || {};
      const paperWidth = o.paperWidth === 80 ? 80 : 58;
      const lines = this.htmlToLines(htmlString, paperWidth);
      const payload = this.buildEscPosBytes(lines, {
        paperWidth,
        autoCut: o.autoCut !== false,
        headerNote: o.headerNote || '',
        footerNote: o.footerNote || '',
      });
      if (!this.isConnected()) {
        await this.connect(o.tenantId || '');
      }
      await this.writeBytes(payload);
      return { bytes: payload.length, device: this.deviceName };
    },

    async printTestReceipt(tenant) {
      const pt = ensurePowerToolsData(tenant);
      const width = pt.printer.paperWidth === 80 ? 48 : 32;
      const sep = '-'.repeat(width);
      const lines = [
        '**CENTER**' + (tenant.name || 'mdigi.my.id'),
        '**CENTER**TES CETAK BLUETOOTH ESC/POS',
        sep,
        'Tanggal  : ' + fmtDateTime(nowISO()),
        'Kertas   : Thermal ' + (pt.printer.paperWidth || 58) + 'mm',
        'Status   : TERHUBUNG OK',
        sep,
        'Kopi Susu Gula Aren   Rp 18.000',
        'Roti Bakar Coklat     Rp 15.000',
        sep,
        'TOTAL                 Rp 33.000',
        'METODE                     QRIS',
      ];
      const payload = this.buildEscPosBytes(lines, pt.printer);
      if (!this.isConnected()) {
        await this.connect(tenant.id);
      }
      await this.writeBytes(payload);
      return { bytes: payload.length, device: this.deviceName };
    },
  };

  /* ==========================================================================
     2. AUTOMATIC AUDIT TRAIL DIFF ENGINE (Hooked into API.updateTenant)
     ========================================================================== */
  const COLLECTION_LABELS = {
    cashflow: 'Arus Kas',
    products: 'Produk / Item',
    transactions: 'Transaksi Kasir',
    orders: 'Pesanan / Order',
    students: 'Data Siswa',
    bills: 'Tagihan / SPP',
    savings: 'Tabungan',
    teachers: 'Guru / Pengajar',
    patients: 'Data Pasien',
    visits: 'Rekam Medis / Kunjungan',
    medicines: 'Stok Obat',
    customers: 'Pelanggan',
    vehicles: 'Kendaraan',
    work_orders: 'Work Order',
    members: 'Anggota / Member',
    jamaah: 'Jamaah Umroh',
    jemaat: 'Data Jemaat',
    rooms: 'Kamar Kost',
    bookings: 'Booking Lapangan',
    employees: 'Karyawan',
    payrolls: 'Penggajian / Payroll',
    letters: 'Surat Dinas',
    pets: 'Hewan Peliharaan',
    loans: 'Pinjaman Koperasi',
    classes: 'Kelas',
    guests: 'Tamu Undangan',
    units: 'Unit Rental',
    devices: 'Servis Perangkat',
  };

  let _auditGuard = false;
  function recordAutoAudit(beforeTenant, afterTenant) {
    if (_auditGuard || !beforeTenant || !afterTenant) return;
    try {
      _auditGuard = true;
      const bData = (beforeTenant && beforeTenant.data) || {};
      const aData = (afterTenant && afterTenant.data) || {};
      if (!Array.isArray(afterTenant.audit_logs)) afterTenant.audit_logs = [];

      // Skip if audit_logs itself was already appended in this exact mutation
      const bLogCount = Array.isArray(beforeTenant.audit_logs) ? beforeTenant.audit_logs.length : 0;
      if (afterTenant.audit_logs.length > bLogCount) return;

      const actor = getActiveActor();
      const changes = [];
      let severity = 'info';
      let category = 'Operasional';

      const keys = Array.from(new Set([...Object.keys(bData), ...Object.keys(aData)]));
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === 'powertools') continue;
        const bv = bData[k];
        const av = aData[k];
        if (Array.isArray(bv) || Array.isArray(av)) {
          const bArr = Array.isArray(bv) ? bv : [];
          const aArr = Array.isArray(av) ? av : [];
          const label = COLLECTION_LABELS[k] || k.replace(/_/g, ' ');
          if (aArr.length > bArr.length) {
            changes.push(`Tambah ${aArr.length - bArr.length} data ${label}`);
            if (k === 'cashflow' || k === 'transactions' || k === 'bills') category = 'Keuangan';
          } else if (aArr.length < bArr.length) {
            changes.push(`Hapus ${bArr.length - aArr.length} data ${label}`);
            severity = 'high';
            category = 'Penghapusan';
          } else if (JSON.stringify(bArr) !== JSON.stringify(aArr)) {
            changes.push(`Ubah data ${label}`);
            if (k === 'products' || k === 'medicines') severity = 'medium';
          }
        }
      }

      // Check settings changes
      if (JSON.stringify(beforeTenant.settings || {}) !== JSON.stringify(afterTenant.settings || {})) {
        changes.push('Perubahan Pengaturan Outlet / QRIS / Profil');
        severity = 'high';
        category = 'Pengaturan';
      }

      if (changes.length === 0) return;

      afterTenant.audit_logs.unshift({
        id: uid('aud'),
        at: nowISO(),
        action: changes[0],
        detail: changes.join(' · '),
        category,
        severity,
        actor: `${actor.name || 'Staf'} (${actor.role || 'admin'})`,
      });
      if (afterTenant.audit_logs.length > 300) {
        afterTenant.audit_logs.length = 300;
      }
    } catch (e) {
      // ignore audit diff errors
    } finally {
      _auditGuard = false;
    }
  }

  function appendManualAudit(tenant, action, detail, category, severity) {
    if (!Array.isArray(tenant.audit_logs)) tenant.audit_logs = [];
    const actor = getActiveActor();
    tenant.audit_logs.unshift({
      id: uid('aud'),
      at: nowISO(),
      action: String(action || 'Aktivitas Sistem'),
      detail: String(detail || ''),
      category: category || 'Operasional',
      severity: severity || 'info',
      actor: `${actor.name || 'Staf'} (${actor.role || 'admin'})`,
    });
    if (tenant.audit_logs.length > 300) tenant.audit_logs.length = 300;
  }

  /* ==========================================================================
     3. SHIFT KASIR & REKONSILIASI LACI HELPER
     ========================================================================== */
  function computeShiftMetrics(tenant, shift) {
    const cf = (tenant.data && Array.isArray(tenant.data.cashflow) ? tenant.data.cashflow : []);
    const openedMs = shift && shift.opened_at ? new Date(shift.opened_at).getTime() : 0;
    const closedMs = shift && shift.closed_at ? new Date(shift.closed_at).getTime() : Date.now();
    const openedDay = shift && shift.opened_at ? String(shift.opened_at).slice(0, 10) : today();

    let cashIn = 0;
    let nonCashIn = 0;
    let cashOut = 0;
    let txCount = 0;

    cf.forEach((row) => {
      if (!row) return;
      const rowTs = row.created_at ? new Date(row.created_at).getTime() : null;
      let inRange = false;
      if (rowTs && !Number.isNaN(rowTs)) {
        inRange = rowTs >= openedMs && rowTs <= closedMs;
      } else if (row.date) {
        inRange = String(row.date) >= openedDay && String(row.date) <= (shift && shift.closed_at ? String(shift.closed_at).slice(0, 10) : today());
      }
      if (!inRange) return;
      const amt = Math.abs(safeNum(row.amount, 0));
      const method = String(row.method || row.payment_method || row.note || '').toLowerCase();
      const isNonCash = /qris|transfer|bca|bri|mandiri|bni|ewallet|ovo|gopay|dana|edc|debit|kredit/.test(method);
      if (row.type === 'in') {
        txCount += 1;
        if (isNonCash) nonCashIn += amt;
        else cashIn += amt;
      } else if (row.type === 'out') {
        cashOut += amt;
      }
    });

    const manualIn = safeNum(shift && shift.manual_cash_in, 0);
    const manualOut = safeNum(shift && shift.manual_cash_out, 0);
    const openingCash = safeNum(shift && shift.opening_cash, 0);
    const expectedCash = openingCash + cashIn + manualIn - cashOut - manualOut;

    return {
      openingCash,
      cashIn: cashIn + manualIn,
      nonCashIn,
      cashOut: cashOut + manualOut,
      totalRevenue: cashIn + manualIn + nonCashIn,
      expectedCash,
      txCount,
    };
  }

  /* ==========================================================================
     4. UNIVERSAL DATASET DISCOVERY, EXCEL (.xls) / CSV EXPORT & IMPORT ENGINE
     ========================================================================== */
  function discoverTenantDatasets(tenant) {
    const pt = ensurePowerToolsData(tenant);
    const data = tenant.data || {};
    const list = [];

    const addDataset = (key, label, rows, targetPath) => {
      if (!Array.isArray(rows)) return;
      list.push({
        key,
        label,
        rows,
        count: rows.length,
        targetPath,
      });
    };

    addDataset('cashflow', 'Arus Kas (Pemasukan & Pengeluaran)', data.cashflow, 'cashflow');

    Object.keys(data).forEach((k) => {
      if (k === 'cashflow' || k === 'powertools') return;
      const val = data[k];
      if (Array.isArray(val) && (val.length === 0 || (val[0] && typeof val[0] === 'object'))) {
        const pretty = COLLECTION_LABELS[k] || k.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
        addDataset(k, pretty, val, k);
      }
    });

    addDataset('pt_debts', 'Buku Hutang & Piutang', pt.debts, 'powertools.debts');
    addDataset('pt_shifts', 'Riwayat Shift Kasir', pt.shifts, 'powertools.shifts');
    addDataset('pt_members', 'Member Loyalitas & Poin', pt.loyalty.members, 'powertools.loyalty.members');
    addDataset('pt_vouchers', 'Kode Voucher Diskon', pt.loyalty.vouchers, 'powertools.loyalty.vouchers');
    addDataset('audit_logs', 'Log Aktivitas Staf (Audit Trail)', tenant.audit_logs || [], 'audit_logs');

    return list;
  }

  function flattenRow(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.keys(obj).forEach((k) => {
      const v = obj[k];
      if (v === null || v === undefined) {
        out[k] = '';
      } else if (typeof v === 'object') {
        try {
          out[k] = JSON.stringify(v);
        } catch (e) {
          out[k] = '';
        }
      } else {
        out[k] = String(v);
      }
    });
    return out;
  }

  function extractColumns(rows) {
    const set = [];
    rows.slice(0, 50).forEach((r) => {
      const flat = flattenRow(r);
      Object.keys(flat).forEach((k) => {
        if (!set.includes(k)) set.push(k);
      });
    });
    return set.length ? set : ['id', 'name', 'amount', 'date', 'notes'];
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 300);
  }

  function exportDatasetCsv(filenameBase, rows) {
    const cols = extractColumns(rows);
    const csvCell = (val) => {
      const s = String(val == null ? '' : val);
      if (/[",\n\r;]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    };
    const lines = [cols.map(csvCell).join(',')];
    rows.forEach((r) => {
      const flat = flattenRow(r);
      lines.push(cols.map((c) => csvCell(flat[c])).join(','));
    });
    const bom = '\uFEFF';
    const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `${filenameBase}-${today()}.csv`);
  }

  function exportDatasetExcel(filenameBase, title, rows) {
    const cols = extractColumns(rows);
    const headerCells = cols.map((c) => `<th style="background:#0f172a;color:#ffffff;font-weight:bold;padding:6px 10px;border:1px solid #cbd5e1;">${esc(c)}</th>`).join('');
    const bodyRows = rows
      .map((r) => {
        const flat = flattenRow(r);
        return (
          '<tr>' +
          cols
            .map((c) => `<td style="padding:5px 8px;border:1px solid #e2e8f0;mso-number-format:'\\@';">${esc(flat[c])}</td>`)
            .join('') +
          '</tr>'
        );
      })
      .join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>${esc(title)}</title></head><body><h3>${esc(title)}</h3><p>Diekspor dari mdigi.my.id · ${esc(fmtDateTime(nowISO()))}</p><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></body></html>`;
    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    triggerDownload(blob, `${filenameBase}-${today()}.xls`);
  }

  function parseTabularText(rawText) {
    const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!text) return { headers: [], rows: [] };
    // Auto-detect delimiter (Tab from Excel paste, semicolon, or comma)
    const firstLine = text.split(/\r?\n/)[0] || '';
    let delim = ',';
    if (firstLine.includes('\t')) delim = '\t';
    else if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) delim = ';';

    const records = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field.trim());
          records.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field.trim());
          records.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field.trim());
      records.push(row);
    }

    const nonEmpty = records.filter((r) => r.some((c) => c !== ''));
    if (nonEmpty.length < 2) return { headers: nonEmpty[0] || [], rows: [] };
    const headers = nonEmpty[0].map((h, idx) => String(h || 'kolom_' + (idx + 1)).trim());
    const rows = nonEmpty.slice(1).map((vals) => {
      const obj = {};
      headers.forEach((h, idx) => {
        const raw = vals[idx] !== undefined ? vals[idx] : '';
        // Auto-convert pure numeric money/qty fields except phone/code/nis/nik
        if (/^(amount|price|harga|qty|stock|stok|points|poin|total|paid|nominal|opening_cash|discount|min_spend|quota)$/i.test(h)) {
          const cleaned = raw.replace(/[^0-9.-]/g, '');
          obj[h] = cleaned !== '' && Number.isFinite(Number(cleaned)) ? Number(cleaned) : 0;
        } else {
          obj[h] = raw;
        }
      });
      if (!obj.id) obj.id = uid('imp');
      return obj;
    });
    return { headers, rows };
  }

  /* ==========================================================================
     5. UNIVERSAL BARCODE & QR SCANNER (CAMERA + USB WEDGE + UNIVERSAL SEARCH)
     ========================================================================== */
  function searchTenantByCode(tenant, rawCode) {
    const q = String(rawCode || '').trim().toLowerCase();
    if (!q) return [];
    const pt = ensurePowerToolsData(tenant);
    const matches = [];

    const checkList = (arr, sourceLabel, tabId) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const hay = Object.values(item)
          .filter((v) => typeof v === 'string' || typeof v === 'number')
          .join(' ')
          .toLowerCase();
        if (hay.includes(q)) {
          const title =
            item.name ||
            item.title ||
            item.customer_name ||
            item.student_name ||
            item.patient_name ||
            item.pet_name ||
            item.party_name ||
            item.code ||
            item.sku ||
            item.invoice_no ||
            item.order_no ||
            item.receipt_no ||
            item.id ||
            'Data Cocok';
          const codeHint =
            item.barcode ||
            item.sku ||
            item.code ||
            item.nis ||
            item.invoice_no ||
            item.order_no ||
            item.receipt_no ||
            item.member_code ||
            item.plate_no ||
            item.id ||
            '';
          const priceVal = item.price || item.sell_price || item.amount || item.total || item.spp_amount || null;
          matches.push({
            sourceLabel,
            tabId,
            title: String(title),
            codeHint: String(codeHint),
            priceVal,
            status: item.status || item.payment_status || '',
            extra: item.points !== undefined ? `${item.points} Poin` : item.stock !== undefined ? `Stok: ${item.stock}` : '',
            raw: item,
          });
        }
      });
    };

    const data = tenant.data || {};
    Object.keys(data).forEach((k) => {
      if (k === 'powertools') return;
      if (Array.isArray(data[k])) {
        checkList(data[k], COLLECTION_LABELS[k] || k, k === 'cashflow' ? 'cashflow' : 'dashboard');
      }
    });
    checkList(pt.loyalty.members, 'Member Loyalitas', 'pro_loyalty');
    checkList(pt.loyalty.vouchers, 'Kode Voucher Diskon', 'pro_loyalty');
    checkList(pt.debts, 'Buku Hutang & Piutang', 'pro_debts');

    return matches.slice(0, 20);
  }

  function openScannerModal(tenant, opts) {
    const o = opts || {};
    const freshTenant = (global.API && typeof global.API.getTenant === 'function' && global.API.getTenant(tenant.id)) || tenant;
    let stream = null;
    let rafId = null;
    let active = true;

    const stopCamera = () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
        stream = null;
      }
    };

    const closeModalSafe = () => {
      stopCamera();
      const overlay = document.getElementById('powertools-scanner-overlay');
      if (overlay) overlay.remove();
    };
    closeModalSafe();

    const overlay = document.createElement('div');
    overlay.id = 'powertools-scanner-overlay';
    overlay.className = 'fixed inset-0 z-[72] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto';

    const hasNativeDetector = typeof window.BarcodeDetector === 'function';

    overlay.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto flex flex-col max-h-[90vh]">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Scanner Barcode &amp; QR Universal</h3>
            <p class="text-xs text-slate-500 mt-0.5">Scan lewat kamera HP, barcode gun USB/Bluetooth, atau ketik kode manual</p>
          </div>
          <button type="button" id="pt-scan-close-x" class="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-5 overflow-y-auto space-y-4">
          <div class="rounded-xl bg-slate-950 overflow-hidden relative aspect-video flex items-center justify-center border border-slate-800">
            <video id="pt-scan-video" class="w-full h-full object-cover hidden" playsinline muted></video>
            <div id="pt-scan-guide" class="hidden pointer-events-none absolute inset-0 flex items-center justify-center">
              <div class="w-56 h-36 border-2 border-emerald-400 rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]"></div>
            </div>
            <div id="pt-scan-placeholder" class="text-center px-6 py-8 space-y-3">
              <div class="w-12 h-12 rounded-xl bg-slate-800 text-emerald-400 flex items-center justify-center mx-auto">
                <i data-lucide="scan-line" class="w-6 h-6"></i>
              </div>
              <div class="text-sm font-semibold text-white">Kamera Scanner Siap Diaktifkan</div>
              <p class="text-xs text-slate-400 max-w-sm mx-auto">
                ${
                  hasNativeDetector
                    ? 'Browser mendukung deteksi otomatis EAN-13, Code-128, UPC, dan QR Code secara real-time.'
                    : 'Gunakan Chrome Android/Edge untuk scan kamera otomatis, atau gunakan Barcode Scanner USB/Bluetooth & input manual di bawah.'
                }
              </p>
              <button type="button" id="pt-scan-start-cam" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 transition-colors">
                <i data-lucide="camera" class="w-4 h-4"></i>
                Aktifkan Kamera Belakang
              </button>
            </div>
          </div>

          <form id="pt-scan-manual-form" class="flex flex-col sm:flex-row gap-2">
            <input type="text" id="pt-scan-input" autocomplete="off" placeholder="Arahkan Barcode Scanner USB/BT atau ketik kode SKU / Nota / Member / Voucher..." class="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            <button type="submit" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0">
              <i data-lucide="search" class="w-3.5 h-3.5"></i>
              Cari Kode
            </button>
          </form>

          <div id="pt-scan-status" class="text-xs text-slate-500">Siap memindai kode produk, nomor nota, kartu member, atau kode voucher.</div>
          <div id="pt-scan-results" class="space-y-2"></div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    if (typeof global.refreshIcons === 'function') global.refreshIcons();

    const videoEl = overlay.querySelector('#pt-scan-video');
    const guideEl = overlay.querySelector('#pt-scan-guide');
    const placeholderEl = overlay.querySelector('#pt-scan-placeholder');
    const inputEl = overlay.querySelector('#pt-scan-input');
    const statusEl = overlay.querySelector('#pt-scan-status');
    const resultsEl = overlay.querySelector('#pt-scan-results');

    const handleCode = (code, via) => {
      const clean = String(code || '').trim();
      if (!clean) return;
      if (inputEl) inputEl.value = clean;
      const latest = (global.API && typeof global.API.getTenant === 'function' && global.API.getTenant(freshTenant.id)) || freshTenant;
      const matches = searchTenantByCode(latest, clean);

      if (global.API && typeof global.API.updateTenant === 'function') {
        global.API.updateTenant(latest.id, (t) => {
          const pt = ensurePowerToolsData(t);
          pt.scan_history.unshift({
            id: uid('scn'),
            code: clean,
            via: via || 'manual',
            matched: matches.length,
            at: nowISO(),
          });
          if (pt.scan_history.length > 50) pt.scan_history.length = 50;
        });
      }

      if (typeof o.onDetect === 'function') {
        o.onDetect(clean, matches);
      }

      if (statusEl) {
        statusEl.innerHTML = `Kode terdeteksi: <span class="font-mono font-bold text-slate-900">${esc(clean)}</span> · <span class="${matches.length ? 'text-emerald-700 font-semibold' : 'text-amber-700'}">${matches.length} data cocok ditemukan</span>`;
      }

      if (resultsEl) {
        if (matches.length === 0) {
          resultsEl.innerHTML = `
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
              <div class="text-xs text-slate-600">Tidak ditemukan data dengan kode <strong class="font-mono text-slate-900">${esc(clean)}</strong>. Anda dapat menyalin kode ini untuk input produk/nota baru.</div>
              <button type="button" data-copy-scanned="${esc(clean)}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap">Salin Kode</button>
            </div>
          `;
        } else {
          resultsEl.innerHTML = matches
            .map(
              (m) => `
              <div class="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="text-[11px] text-slate-500">${esc(m.sourceLabel)}${m.codeHint ? ' · <span class="font-mono text-slate-700">' + esc(m.codeHint) + '</span>' : ''}${m.status ? ' · ' + esc(m.status) : ''}</div>
                  <div class="text-sm font-bold text-slate-900 truncate mt-0.5">${esc(m.title)}</div>
                  <div class="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                    ${m.priceVal != null ? rp(m.priceVal) : ''}${m.priceVal != null && m.extra ? ' · ' : ''}${esc(m.extra)}
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <button type="button" data-copy-scanned="${esc(m.codeHint || clean)}" class="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">Salin</button>
                  ${
                    typeof o.onNavigate === 'function'
                      ? `<button type="button" data-goto-tab="${esc(m.tabId)}" class="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 whitespace-nowrap">Buka Menu</button>`
                      : ''
                  }
                </div>
              </div>
            `
            )
            .join('');
        }
        resultsEl.querySelectorAll('[data-copy-scanned]').forEach((b) => {
          b.addEventListener('click', () => {
            const val = b.getAttribute('data-copy-scanned') || '';
            if (navigator.clipboard) navigator.clipboard.writeText(val).catch(() => {});
            if (global.UI) global.UI.toast(`Kode "${val}" disalin ke clipboard.`, 'success');
          });
        });
        resultsEl.querySelectorAll('[data-goto-tab]').forEach((b) => {
          b.addEventListener('click', () => {
            const tab = b.getAttribute('data-goto-tab');
            closeModalSafe();
            if (typeof o.onNavigate === 'function' && tab) o.onNavigate(tab);
          });
        });
      }
    };

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Perangkat/browser tidak mendukung akses kamera.');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stopCamera();
          return;
        }
        videoEl.srcObject = stream;
        await videoEl.play();
        videoEl.classList.remove('hidden');
        guideEl.classList.remove('hidden');
        placeholderEl.classList.add('hidden');
        statusEl.textContent = hasNativeDetector
          ? 'Kamera aktif. Arahkan barcode atau QR code ke dalam bingkai hijau...'
          : 'Kamera aktif (browser tidak memiliki BarcodeDetector bawaan). Gunakan scanner USB atau ketik kode di bawah.';

        if (hasNativeDetector) {
          const detector = new window.BarcodeDetector({
            formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'codabar'],
          });
          let lastCode = '';
          let lastTime = 0;
          const scanLoop = async () => {
            if (!active) return;
            try {
              if (videoEl.readyState >= 2) {
                const codes = await detector.detect(videoEl);
                if (codes && codes.length > 0) {
                  const val = codes[0].rawValue;
                  const now = Date.now();
                  if (val && (val !== lastCode || now - lastTime > 2500)) {
                    lastCode = val;
                    lastTime = now;
                    handleCode(val, 'camera');
                    if (global.UI) global.UI.toast('Kode berhasil dipindai: ' + val, 'success');
                  }
                }
              }
            } catch (e) {}
            if (active) rafId = requestAnimationFrame(scanLoop);
          };
          rafId = requestAnimationFrame(scanLoop);
        }
      } catch (err) {
        statusEl.innerHTML = `<span class="text-rose-600 font-medium">Gagal membuka kamera: ${esc(err && err.message ? err.message : 'Izin kamera ditolak')}. Anda tetap bisa memakai scanner USB atau ketik kode manual.</span>`;
      }
    };

    const startBtn = overlay.querySelector('#pt-scan-start-cam');
    if (startBtn) startBtn.addEventListener('click', startCamera);

    const form = overlay.querySelector('#pt-scan-manual-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleCode(inputEl ? inputEl.value : '', 'manual');
      });
    }

    const closeBtn = overlay.querySelector('#pt-scan-close-x');
    if (closeBtn) closeBtn.addEventListener('click', closeModalSafe);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModalSafe();
    });
    setTimeout(() => {
      if (inputEl) inputEl.focus();
    }, 80);
  }

  /* ==========================================================================
     6. AGGREGATED UNPAID INVOICES FROM ACTIVE APP MODULE (FOR DEBTS OVERVIEW)
     ========================================================================== */
  function collectModuleUnpaidItems(tenant) {
    const data = tenant.data || {};
    const items = [];
    const scanArr = (arr, label) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((r) => {
        if (!r || typeof r !== 'object') return;
        const st = String(r.status || r.payment_status || '').toLowerCase();
        const isUnpaid =
          st === 'belum' ||
          st === 'belum bayar' ||
          st === 'unpaid' ||
          st === 'pending' ||
          st === 'dp' ||
          st === 'cicilan' ||
          st === 'terlambat' ||
          st === 'overdue';
        if (!isUnpaid) return;
        const total = safeNum(r.total || r.amount || r.grand_total || r.price, 0);
        const paid = safeNum(r.paid_amount || r.dp || r.paid, 0);
        const rem = Math.max(0, total - paid);
        if (rem <= 0) return;
        items.push({
          source: label,
          party: r.customer_name || r.student_name || r.owner_name || r.tenant_name || r.member_name || r.name || r.title || 'Pelanggan',
          wa: r.customer_wa || r.owner_wa || r.wa || r.phone || '',
          amount: rem,
          due_date: r.due_date || r.date || r.created_at || '',
          ref: r.invoice_no || r.order_no || r.bill_no || r.title || r.id || '',
        });
      });
    };
    scanArr(data.bills, 'Tagihan');
    scanArr(data.orders, 'Pesanan');
    scanArr(data.invoices, 'Invoice');
    scanArr(data.bookings, 'Booking');
    scanArr(data.groomings, 'Grooming');
    scanArr(data.stays, 'Inap / Hotel');
    scanArr(data.loans, 'Angsuran');
    return items.slice(0, 30);
  }

  /* ==========================================================================
     7. VIEW RENDERERS FOR THE 4 PRO WORKSPACE TABS (COVERING ALL 7 FEATURES)
     ========================================================================== */
  const TAB_STATE = {
    hubSub: 'pro_tools',
    debtFilter: 'all',
    debtSearch: '',
    loyaltySub: 'members',
    toolsSub: 'excel',
    auditSearch: '',
    auditSeverity: 'all',
    selectedDataset: 'cashflow',
    importPreview: null,
    opnameTenantId: '',
    opnameSearch: '',
    opnameFilter: 'all',
    opnameDraft: {},
    opnameNote: '',
  };

  const INVENTORY_ADAPTERS = {
    toko: { key: 'products', label: 'Produk Toko & Grosir', unitDefault: 'pcs' },
    tokoonline: { key: 'products', label: 'Produk Katalog Online', unitDefault: 'pcs' },
    barbershop: { key: 'products', label: 'Produk Retail Barbershop', unitDefault: 'pcs' },
    apotek: { key: 'medicines', label: 'Obat & Alat Kesehatan', unitDefault: 'strip' },
    bengkel: { key: 'parts', label: 'Sparepart & Oli Bengkel', unitDefault: 'pcs' },
    servishp: { key: 'parts', label: 'Sparepart Servis HP', unitDefault: 'pcs' },
    caferesto: { key: 'cafe_ingredients', label: 'Bahan Baku Dapur', unitDefault: 'gr', allowDecimal: true },
    petshop: { key: 'pet_products', label: 'Produk & Pakan Pet Shop', unitDefault: 'pcs' },
  };

  function getInventoryAdapter(tenant) {
    if (!tenant || !tenant.app_type) return null;
    return INVENTORY_ADAPTERS[tenant.app_type] || null;
  }

  function getPowerDomainProfile(tenant) {
    if (global.EnterpriseSuite && typeof global.EnterpriseSuite.getDomainProfile === 'function') {
      return global.EnterpriseSuite.getDomainProfile(tenant && tenant.app_type);
    }
    const nonProfitSet = new Set(['ziswaf', 'pamsimas', 'banksampah', 'gereja', 'warga', 'sekolah', 'pesantren', 'paud', 'eoffice', 'hris', 'undangan', 'koperasi', 'companyprofile']);
    const isNonProfit = nonProfitSet.has(tenant && tenant.app_type);
    return {
      isNonProfit,
      hideHppAndTax: isNonProfit,
      powerHubLabel: isNonProfit ? 'Alat & Ekspor' : 'Alat & Kasir',
      powerSubTabs: isNonProfit ? ['pro_tools', 'pro_shift'] : ['pro_tools', 'pro_shift', 'pro_debts', 'pro_loyalty'],
      kasbonTabLabel: isNonProfit ? 'Piutang & Kewajiban' : 'Hutang & Piutang',
    };
  }

  function getProNavItems(tenant) {
    const dp = getPowerDomainProfile(tenant);
    return [
      { id: 'pro_hub', label: dp.powerHubLabel || 'Alat & Ekspor', icon: 'sliders-horizontal' },
    ];
  }

  function isProTab(tabId) {
    return ['pro_hub', 'pro_shift', 'pro_debts', 'pro_loyalty', 'pro_tools', 'pro_opname'].includes(tabId);
  }

  function renderProView(container, tenant, ctx) {
    const readOnly = Boolean(ctx.readOnly);
    const onMutate = ctx.onMutate || function () {};
    const onNavigate = ctx.onNavigate || function () {};
    const freshTenant = (global.API && typeof global.API.getTenant === 'function' && global.API.getTenant(tenant.id)) || tenant;
    ensurePowerToolsData(freshTenant);

    const dp = getPowerDomainProfile(freshTenant);
    const invAdapter = getInventoryAdapter(freshTenant);
    const baseSubs = Array.isArray(dp.powerSubTabs) && dp.powerSubTabs.length ? dp.powerSubTabs.slice() : ['pro_tools', 'pro_shift'];
    const allowedSubs = invAdapter && !baseSubs.includes('pro_opname') ? ['pro_opname', ...baseSubs] : baseSubs;
    const subMeta = {
      pro_opname: { id: 'pro_opname', label: 'Stok Opname', icon: 'clipboard-check' },
      pro_tools: { id: 'pro_tools', label: dp.isNonProfit ? 'Excel, Impor & Audit' : 'Excel, Scan & Audit', icon: 'file-spreadsheet' },
      pro_shift: { id: 'pro_shift', label: dp.isNonProfit ? 'Printer Thermal & Kas' : 'Shift & Printer BT', icon: 'printer' },
      pro_debts: { id: 'pro_debts', label: dp.kasbonTabLabel || 'Hutang & Piutang', icon: 'book-open-check' },
      pro_loyalty: { id: 'pro_loyalty', label: 'Member & Voucher', icon: 'gift' },
    };

    let activeSub = ctx.activeTab === 'pro_hub' ? TAB_STATE.hubSub : ctx.activeTab;
    if (!allowedSubs.includes(activeSub)) {
      activeSub = allowedSubs[0];
    }
    TAB_STATE.hubSub = activeSub;

    container.innerHTML = `
      <div class="space-y-5">
        <div class="w-full overflow-x-auto no-scrollbar">
          <div class="inline-flex sm:flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-xs min-w-max sm:min-w-0">
            ${allowedSubs
              .map((id) => subMeta[id])
              .filter(Boolean)
              .map(
                (tb) => `
              <button type="button" data-pro-hub-sub="${tb.id}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeSub === tb.id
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
        <div id="pro-hub-body"></div>
      </div>
    `;

    container.querySelectorAll('[data-pro-hub-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        TAB_STATE.hubSub = btn.getAttribute('data-pro-hub-sub') || allowedSubs[0];
        renderProView(container, freshTenant, Object.assign({}, ctx, { activeTab: 'pro_hub' }));
      });
    });

    const bodyEl = container.querySelector('#pro-hub-body');
    if (bodyEl) {
      if (activeSub === 'pro_opname' && invAdapter) {
        renderStockOpnameView(bodyEl, freshTenant, { readOnly, onMutate, adapter: invAdapter });
      } else if (activeSub === 'pro_shift') {
        renderShiftAndPrinterView(bodyEl, freshTenant, { readOnly, onMutate });
      } else if (activeSub === 'pro_debts') {
        renderDebtsView(bodyEl, freshTenant, { readOnly, onMutate });
      } else if (activeSub === 'pro_loyalty') {
        renderLoyaltyView(bodyEl, freshTenant, { readOnly, onMutate });
      } else {
        renderExcelScanAuditView(bodyEl, freshTenant, { readOnly, onMutate, onNavigate });
      }
    }
    if (typeof global.refreshIcons === 'function') global.refreshIcons();
  }

  /* --------------------------------------------------------------------------
     TAB 0: STOK OPNAME & PENYESUAIAN STOK FISIK (CROSS-APP INVENTORY AUDIT)
     -------------------------------------------------------------------------- */
  function renderStockOpnameView(container, tenant, { readOnly, onMutate, adapter }) {
    const pt = ensurePowerToolsData(tenant);
    if (TAB_STATE.opnameTenantId !== tenant.id) {
      TAB_STATE.opnameTenantId = tenant.id;
      TAB_STATE.opnameDraft = {};
      TAB_STATE.opnameSearch = '';
      TAB_STATE.opnameFilter = 'all';
      TAB_STATE.opnameNote = '';
    }

    const rawItems = Array.isArray(tenant.data && tenant.data[adapter.key]) ? tenant.data[adapter.key] : [];
    const getUnitCost = (it) =>
      safeNum(it.cost, safeNum(it.buy_price, safeNum(it.cost_per_unit, safeNum(it.purchase_price, safeNum(it.price, 0)))));
    const getCode = (it) => String(it.sku || it.code || it.barcode || (it.id ? String(it.id).slice(-6).toUpperCase() : '-'));
    const getUnit = (it) => String(it.unit || adapter.unitDefault || 'pcs');

    const rows = rawItems.map((it) => {
      const sysStock = safeNum(it.stock, 0);
      const draft = TAB_STATE.opnameDraft[it.id] || null;
      const hasInput = draft !== null && draft.actual !== '' && draft.actual !== undefined && !Number.isNaN(Number(draft.actual));
      const actualStock = hasInput ? Number(draft.actual) : null;
      const variance = hasInput ? Number((actualStock - sysStock).toFixed(2)) : 0;
      const unitCost = getUnitCost(it);
      const valueImpact = hasInput ? Math.round(variance * unitCost) : 0;
      const reason = (draft && draft.reason) || (variance === 0 ? 'Sesuai' : variance < 0 ? 'Selisih / Susut' : 'Lebih / Koreksi');
      return {
        item: it,
        id: it.id,
        code: getCode(it),
        name: it.name || 'Tanpa Nama',
        category: it.category || '-',
        unit: getUnit(it),
        sysStock,
        actualStock,
        hasInput,
        variance,
        unitCost,
        valueImpact,
        reason,
      };
    });

    const countedRows = rows.filter((r) => r.hasInput);
    const diffRows = countedRows.filter((r) => r.variance !== 0);
    const netValueImpact = diffRows.reduce((s, r) => s + r.valueImpact, 0);

    const q = (TAB_STATE.opnameSearch || '').trim().toLowerCase();
    const filteredRows = rows.filter((r) => {
      if (TAB_STATE.opnameFilter === 'diff' && (!r.hasInput || r.variance === 0)) return false;
      if (TAB_STATE.opnameFilter === 'low' && r.sysStock > safeNum(r.item.min_stock, 5)) return false;
      if (TAB_STATE.opnameFilter === 'uncounted' && r.hasInput) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });

    const openOpnamePrintModal = (session) => {
      const itemsHtml = (session.items || [])
        .map(
          (it, idx) => `
          <tr>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${idx + 1}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;">${esc(it.code)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;">${esc(it.name)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;">${it.system_stock} ${esc(it.unit)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;font-weight:700;">${it.actual_stock} ${esc(it.unit)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;font-weight:700;color:${
              it.variance < 0 ? '#be123c' : it.variance > 0 ? '#047857' : '#475569'
            };">${it.variance > 0 ? '+' : ''}${it.variance}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;">${rp(it.value_impact)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;">${esc(it.reason || '-')}</td>
          </tr>`
        )
        .join('');
      const html = `
        <div style="font-family:Inter,system-ui,sans-serif;color:#0f172a;font-size:12px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;">
            <div>
              <div style="font-size:16px;font-weight:800;">BERITA ACARA STOK OPNAME</div>
              <div style="font-size:13px;font-weight:600;color:#334155;">${esc(tenant.name)}</div>
              <div style="font-size:11px;color:#64748b;">Kategori: ${esc(session.collection_label || adapter.label)}</div>
            </div>
            <div style="text-align:right;font-size:11px;">
              <div><strong>No. Dokumen:</strong> ${esc(session.doc_no)}</div>
              <div><strong>Tanggal:</strong> ${esc(fmtDateTime(session.created_at))}</div>
              <div><strong>Petugas:</strong> ${esc(session.actor_name)}</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px;">
            <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;">
              <div style="font-size:10px;color:#64748b;">SKU Dihitung</div>
              <div style="font-size:15px;font-weight:800;">${session.counted_sku} SKU</div>
            </div>
            <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;">
              <div style="font-size:10px;color:#64748b;">SKU Berselisih</div>
              <div style="font-size:15px;font-weight:800;color:#b45309;">${session.diff_sku} SKU</div>
            </div>
            <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;">
              <div style="font-size:10px;color:#64748b;">Total Selisih Qty</div>
              <div style="font-size:15px;font-weight:800;">+${session.surplus_qty} / -${session.deficit_qty}</div>
            </div>
            <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;">
              <div style="font-size:10px;color:#64748b;">Dampak Nilai Modal</div>
              <div style="font-size:15px;font-weight:800;color:${session.net_value_impact < 0 ? '#be123c' : '#047857'};">${
                session.net_value_impact > 0 ? '+' : ''
              }${rp(session.net_value_impact)}</div>
            </div>
          </div>
          ${session.notes ? `<div style="margin-bottom:12px;padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;"><strong>Catatan Audit:</strong> ${esc(session.notes)}</div>` : ''}
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="padding:6px 8px;border:1px solid #cbd5e1;">No</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">Kode/SKU</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">Nama Item</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">Stok Sistem</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">Stok Fisik</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">Selisih</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">Dampak Rp</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">Keterangan</th>
              </tr>
            </thead>
            <tbody>${itemsHtml}</tbody>
          </table>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:32px;text-align:center;font-size:11px;">
            <div>
              <div>Petugas Stok Opname,</div>
              <div style="height:54px;"></div>
              <div style="font-weight:700;text-decoration:underline;">${esc(session.actor_name)}</div>
            </div>
            <div>
              <div>Mengetahui Pemilik / Kepala Toko,</div>
              <div style="height:54px;"></div>
              <div style="font-weight:700;text-decoration:underline;">( ........................................ )</div>
            </div>
          </div>
        </div>
      `;
      if (global.UI && typeof global.UI.openPrintModal === 'function') {
        global.UI.openPrintModal({
          title: `Berita Acara Stok Opname — ${session.doc_no}`,
          subtitle: `${tenant.name} · ${fmtDateTime(session.created_at)}`,
          bodyHtml: html,
          paper: 'a4',
        });
      }
    };

    const historyList = Array.isArray(pt.stock_opnames) ? pt.stock_opnames : [];

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <h1 class="font-display font-bold text-lg sm:text-xl text-slate-900">Stok Opname &amp; Rekonsiliasi Fisik</h1>
            <p class="text-xs text-slate-500 mt-0.5">Hitung stok fisik ${esc(adapter.label)}, deteksi selisih susut/hilang, sesuaikan stok otomatis &amp; cetak Berita Acara A4.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="pt-opname-fill-match" ${readOnly || rows.length === 0 ? 'disabled' : ''} class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap">
              Isi Fisik = Sistem
            </button>
            <button type="button" id="pt-opname-reset" ${countedRows.length === 0 ? 'disabled' : ''} class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap">
              Reset Hitungan
            </button>
            <button type="button" id="pt-opname-commit" ${readOnly || countedRows.length === 0 ? 'disabled' : ''} class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 whitespace-nowrap shadow-xs">
              <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
              Simpan &amp; Sesuaikan (${countedRows.length})
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-white border border-slate-200 rounded-xl p-3.5">
            <div class="text-[11px] font-medium text-slate-500">Total SKU Terlacak</div>
            <div class="font-mono font-extrabold text-lg text-slate-900 tabular-nums mt-1">${rows.length} <span class="text-xs font-normal text-slate-400">item</span></div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-3.5">
            <div class="text-[11px] font-medium text-slate-500">Sudah Dihitung</div>
            <div class="font-mono font-extrabold text-lg text-cyan-700 tabular-nums mt-1">${countedRows.length} <span class="text-xs font-normal text-slate-400">/ ${rows.length}</span></div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-3.5">
            <div class="text-[11px] font-medium text-slate-500">SKU Ada Selisih</div>
            <div class="font-mono font-extrabold text-lg ${diffRows.length > 0 ? 'text-amber-600' : 'text-slate-900'} tabular-nums mt-1">${diffRows.length} <span class="text-xs font-normal text-slate-400">SKU</span></div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-3.5">
            <div class="text-[11px] font-medium text-slate-500">Estimasi Dampak Modal</div>
            <div class="font-mono font-extrabold text-base sm:text-lg ${netValueImpact < 0 ? 'text-rose-600' : netValueImpact > 0 ? 'text-emerald-700' : 'text-slate-900'} tabular-nums mt-1">${
              netValueImpact > 0 ? '+' : ''
            }${rp(netValueImpact)}</div>
          </div>
        </div>

        <section class="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              ${[
                { id: 'all', label: `Semua (${rows.length})` },
                { id: 'diff', label: `Selisih (${diffRows.length})` },
                { id: 'uncounted', label: `Belum Hitung (${rows.length - countedRows.length})` },
                { id: 'low', label: 'Stok Menipis' },
              ]
                .map(
                  (f) => `<button type="button" data-opname-filter="${f.id}" class="px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    TAB_STATE.opnameFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }">${f.label}</button>`
                )
                .join('')}
            </div>
            <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <input type="search" id="pt-opname-search" value="${esc(TAB_STATE.opnameSearch)}" placeholder="Cari SKU / nama barang..." class="flex-1 sm:w-56 px-3 py-1.5 rounded-lg border border-slate-200 text-xs" />
              <input type="text" id="pt-opname-note" value="${esc(TAB_STATE.opnameNote)}" placeholder="Catatan opname (opsional)" class="flex-1 sm:w-52 px-3 py-1.5 rounded-lg border border-slate-200 text-xs" />
            </div>
          </div>

          ${
            filteredRows.length === 0
              ? `<div class="p-8 text-center text-xs text-slate-500">Tidak ada item yang cocok dengan filter saat ini.</div>`
              : `
            <div class="overflow-x-auto">
              <table class="w-full text-xs">
                <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th class="text-left font-semibold px-3.5 py-2.5">Item &amp; SKU</th>
                    <th class="text-right font-semibold px-3 py-2.5 whitespace-nowrap">Stok Sistem</th>
                    <th class="text-center font-semibold px-3 py-2.5 whitespace-nowrap">Stok Fisik</th>
                    <th class="text-right font-semibold px-3 py-2.5 whitespace-nowrap">Selisih</th>
                    <th class="text-right font-semibold px-3 py-2.5 whitespace-nowrap">Dampak Modal</th>
                    <th class="text-left font-semibold px-3.5 py-2.5 whitespace-nowrap">Alasan / Keterangan</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${filteredRows
                    .map((r) => {
                      const varCls = !r.hasInput
                        ? 'text-slate-400'
                        : r.variance < 0
                        ? 'text-rose-600 font-bold'
                        : r.variance > 0
                        ? 'text-emerald-700 font-bold'
                        : 'text-slate-600 font-semibold';
                      const varTxt = !r.hasInput ? '—' : r.variance === 0 ? '0 (Pas)' : `${r.variance > 0 ? '+' : ''}${r.variance}`;
                      return `
                        <tr class="hover:bg-slate-50/70 ${r.hasInput && r.variance !== 0 ? 'bg-amber-50/35' : ''}">
                          <td class="px-3.5 py-2.5">
                            <div class="font-semibold text-slate-900">${esc(r.name)}</div>
                            <div class="text-[11px] text-slate-500 font-mono">${esc(r.code)} · ${esc(r.category)} · Modal ${rp(r.unitCost)}</div>
                          </td>
                          <td class="px-3 py-2.5 text-right font-mono font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                            ${r.sysStock} <span class="text-[10px] text-slate-400">${esc(r.unit)}</span>
                          </td>
                          <td class="px-3 py-2.5 text-center whitespace-nowrap">
                            <input
                              type="number"
                              min="0"
                              step="${adapter.allowDecimal ? '0.01' : '1'}"
                              data-opname-actual="${esc(r.id)}"
                              value="${r.hasInput ? esc(r.actualStock) : ''}"
                              placeholder="${r.sysStock}"
                              ${readOnly ? 'disabled' : ''}
                              class="w-24 px-2.5 py-1.5 text-right font-mono font-bold rounded-lg border ${
                                r.hasInput ? (r.variance !== 0 ? 'border-amber-400 bg-amber-50/50 text-slate-900' : 'border-emerald-300 bg-emerald-50/40 text-emerald-900') : 'border-slate-200 bg-white'
                              } text-xs tabular-nums"
                            />
                          </td>
                          <td class="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums ${varCls}" data-opname-var="${esc(r.id)}">${varTxt}</td>
                          <td class="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums ${r.valueImpact < 0 ? 'text-rose-600 font-semibold' : r.valueImpact > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'}" data-opname-val="${esc(r.id)}">
                            ${r.hasInput ? (r.valueImpact > 0 ? '+' : '') + rp(r.valueImpact) : '—'}
                          </td>
                          <td class="px-3.5 py-2.5 whitespace-nowrap">
                            <select data-opname-reason="${esc(r.id)}" ${readOnly ? 'disabled' : ''} class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700">
                              ${['Sesuai', 'Rusak / Cacat', 'Hilang / Susut', 'Kadaluarsa', 'Salah Input Kasir', 'Bonus / Retur Supplier', 'Selisih / Susut', 'Lebih / Koreksi']
                                .map((opt) => `<option value="${esc(opt)}" ${r.reason === opt ? 'selected' : ''}>${esc(opt)}</option>`)
                                .join('')}
                            </select>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          }
        </section>

        <section class="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div class="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-sm text-slate-900">Riwayat Berita Acara Stok Opname</h2>
              <p class="text-[11px] text-slate-500">Arsip audit stok fisik yang telah disimpan &amp; diterapkan ke inventaris.</p>
            </div>
            <span class="font-mono text-xs text-slate-500">${historyList.length} sesi</span>
          </div>
          ${
            historyList.length === 0
              ? '<div class="p-6 text-center text-xs text-slate-500">Belum ada riwayat stok opname. Masukkan stok fisik pada tabel di atas lalu klik Simpan &amp; Sesuaikan.</div>'
              : `
            <div class="divide-y divide-slate-100">
              ${historyList
                .slice(0, 15)
                .map(
                  (h) => `
                <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono font-bold text-slate-900">${esc(h.doc_no)}</span>
                      <span class="text-slate-300">·</span>
                      <span class="text-slate-600">${esc(fmtDateTime(h.created_at))}</span>
                      <span class="text-slate-300">·</span>
                      <span class="font-semibold text-slate-700">${esc(h.actor_name)}</span>
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5">
                      ${h.counted_sku} SKU dihitung · <strong class="${h.diff_sku > 0 ? 'text-amber-700' : 'text-emerald-700'}">${h.diff_sku} SKU selisih</strong> · Dampak modal:
                      <strong class="${h.net_value_impact < 0 ? 'text-rose-600' : 'text-emerald-700'}">${h.net_value_impact > 0 ? '+' : ''}${rp(h.net_value_impact)}</strong>
                      ${h.notes ? ` · ${esc(h.notes)}` : ''}
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <button type="button" data-opname-print="${esc(h.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 whitespace-nowrap">Cetak A4</button>
                    <button type="button" data-opname-xls="${esc(h.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-emerald-700 font-semibold hover:bg-emerald-50 whitespace-nowrap">Excel</button>
                  </div>
                </div>
              `
                )
                .join('')}
            </div>
          `
          }
        </section>
      </div>
    `;

    const rerenderSelf = () => {
      const fresh = (global.API && global.API.getTenant && global.API.getTenant(tenant.id)) || tenant;
      renderStockOpnameView(container, fresh, { readOnly, onMutate, adapter });
      if (typeof global.refreshIcons === 'function') global.refreshIcons();
    };

    container.querySelectorAll('[data-opname-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        TAB_STATE.opnameFilter = b.getAttribute('data-opname-filter') || 'all';
        rerenderSelf();
      });
    });

    const searchInput = container.querySelector('#pt-opname-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        TAB_STATE.opnameSearch = searchInput.value;
        rerenderSelf();
        const refocused = container.querySelector('#pt-opname-search');
        if (refocused) {
          refocused.focus();
          refocused.setSelectionRange(refocused.value.length, refocused.value.length);
        }
      });
    }

    const noteInput = container.querySelector('#pt-opname-note');
    if (noteInput) {
      noteInput.addEventListener('input', () => {
        TAB_STATE.opnameNote = noteInput.value;
      });
    }

    container.querySelectorAll('[data-opname-actual]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const id = inp.getAttribute('data-opname-actual');
        const val = inp.value.trim();
        if (val === '') {
          delete TAB_STATE.opnameDraft[id];
        } else {
          const prev = TAB_STATE.opnameDraft[id] || {};
          const num = Math.max(0, Number(val));
          TAB_STATE.opnameDraft[id] = {
            actual: Number.isNaN(num) ? '' : num,
            reason: prev.reason || '',
          };
        }
        rerenderSelf();
      });
    });

    container.querySelectorAll('[data-opname-reason]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = sel.getAttribute('data-opname-reason');
        const prev = TAB_STATE.opnameDraft[id] || {};
        const row = rows.find((r) => String(r.id) === String(id));
        TAB_STATE.opnameDraft[id] = {
          actual: prev.actual !== undefined ? prev.actual : row ? row.sysStock : 0,
          reason: sel.value,
        };
      });
    });

    const fillBtn = container.querySelector('#pt-opname-fill-match');
    if (fillBtn && !readOnly) {
      fillBtn.addEventListener('click', () => {
        rows.forEach((r) => {
          if (!TAB_STATE.opnameDraft[r.id]) {
            TAB_STATE.opnameDraft[r.id] = { actual: r.sysStock, reason: 'Sesuai' };
          }
        });
        global.UI.toast(`Stok fisik diisi sesuai stok sistem untuk item yang belum dihitung.`, 'info');
        rerenderSelf();
      });
    }

    const resetBtn = container.querySelector('#pt-opname-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        TAB_STATE.opnameDraft = {};
        TAB_STATE.opnameNote = '';
        rerenderSelf();
      });
    }

    const commitBtn = container.querySelector('#pt-opname-commit');
    if (commitBtn && !readOnly) {
      commitBtn.addEventListener('click', () => {
        if (countedRows.length === 0) {
          global.UI.toast('Isi minimal 1 stok fisik sebelum menyimpan.', 'warning');
          return;
        }
        const actor = getActiveActor();
        const docNo = 'SO-' + today().replace(/-/g, '') + '-' + String(Math.floor(100 + Math.random() * 900));
        const sessionItems = countedRows.map((r) => ({
          item_id: r.id,
          code: r.code,
          name: r.name,
          unit: r.unit,
          system_stock: r.sysStock,
          actual_stock: r.actualStock,
          variance: r.variance,
          unit_cost: r.unitCost,
          value_impact: r.valueImpact,
          reason: r.reason || (r.variance === 0 ? 'Sesuai' : 'Selisih'),
        }));
        const surplusQty = Number(sessionItems.filter((x) => x.variance > 0).reduce((s, x) => s + x.variance, 0).toFixed(2));
        const deficitQty = Number(sessionItems.filter((x) => x.variance < 0).reduce((s, x) => s + Math.abs(x.variance), 0).toFixed(2));
        const session = {
          id: 'so-' + Date.now(),
          doc_no: docNo,
          created_at: new Date().toISOString(),
          actor_name: actor.name || 'Admin',
          collection_key: adapter.key,
          collection_label: adapter.label,
          counted_sku: sessionItems.length,
          diff_sku: sessionItems.filter((x) => x.variance !== 0).length,
          surplus_qty: surplusQty,
          deficit_qty: deficitQty,
          net_value_impact: sessionItems.reduce((s, x) => s + x.value_impact, 0),
          notes: (TAB_STATE.opnameNote || '').trim(),
          items: sessionItems,
        };

        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          const arr = Array.isArray(t.data[adapter.key]) ? t.data[adapter.key] : [];
          sessionItems.forEach((si) => {
            const target = arr.find((x) => String(x.id) === String(si.item_id));
            if (target) target.stock = si.actual_stock;
          });
          p.stock_opnames.unshift(session);
          if (p.stock_opnames.length > 60) p.stock_opnames = p.stock_opnames.slice(0, 60);
          appendManualAudit(
            t,
            `Stok Opname ${docNo}`,
            `${session.counted_sku} SKU diperiksa, ${session.diff_sku} SKU disesuaikan (dampak ${rp(session.net_value_impact)})`,
            'Inventaris',
            session.diff_sku > 0 ? 'high' : 'medium'
          );
        });

        TAB_STATE.opnameDraft = {};
        TAB_STATE.opnameNote = '';
        global.UI.toast(`Stok opname ${docNo} tersimpan & stok inventaris berhasil disesuaikan!`, 'success');
        onMutate();
        openOpnamePrintModal(session);
      });
    }

    container.querySelectorAll('[data-opname-print]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = historyList.find((x) => String(x.id) === String(btn.getAttribute('data-opname-print')));
        if (s) openOpnamePrintModal(s);
      });
    });

    container.querySelectorAll('[data-opname-xls]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = historyList.find((x) => String(x.id) === String(btn.getAttribute('data-opname-xls')));
        if (!s) return;
        exportDatasetExcel(`stok-opname-${s.doc_no}-${tenant.subdomain}`, `Berita Acara Stok Opname ${s.doc_no} — ${tenant.name}`, s.items || []);
        global.UI.toast(`Excel Stok Opname ${s.doc_no} diunduh.`, 'success');
      });
    });
  }

  /* --------------------------------------------------------------------------
     TAB 1: SHIFT KASIR + BLUETOOTH THERMAL PRINTER ESC/POS (58mm/80mm)
     -------------------------------------------------------------------------- */
  function renderShiftAndPrinterView(container, tenant, { readOnly, onMutate }) {
    const pt = ensurePowerToolsData(tenant);
    const activeShift = pt.active_shift;
    const live = activeShift ? computeShiftMetrics(tenant, activeShift) : null;
    const printer = pt.printer;
    const bleConnected = BluetoothPrinter.isConnected();
    const bleSupported = BluetoothPrinter.isSupported();
    const actor = getActiveActor();

    const buildShiftReceiptHtml = (sh) => {
      const diff = safeNum(sh.variance, 0);
      const statusLabel = diff === 0 ? 'PAS (SEIMBANG)' : diff > 0 ? 'LEBIH +' + rp(diff) : 'KURANG -' + rp(Math.abs(diff));
      return `
        <div class="space-y-2 text-xs font-mono">
          <h3 class="text-center font-bold text-sm">${esc(tenant.name)}</h3>
          <div class="text-center text-[11px]">BERITA ACARA TUTUP SHIFT KASIR</div>
          <hr class="border-slate-300" />
          <div class="flex justify-between"><span>Kasir</span><span>${esc(sh.cashier_name)}</span></div>
          <div class="flex justify-between"><span>Buka</span><span>${esc(fmtDateTime(sh.opened_at))}</span></div>
          <div class="flex justify-between"><span>Tutup</span><span>${esc(fmtDateTime(sh.closed_at))}</span></div>
          <hr class="border-slate-300" />
          <div class="flex justify-between"><span>Modal Awal</span><span>${rp(sh.opening_cash)}</span></div>
          <div class="flex justify-between"><span>Tunai Masuk</span><span>${rp(sh.cash_in)}</span></div>
          <div class="flex justify-between"><span>QRIS / Transfer</span><span>${rp(sh.non_cash_in)}</span></div>
          <div class="flex justify-between"><span>Kas Keluar</span><span>${rp(sh.cash_out)}</span></div>
          <hr class="border-slate-300" />
          <div class="flex justify-between font-bold"><span>Ekspektasi Laci</span><span>${rp(sh.expected_cash)}</span></div>
          <div class="flex justify-between font-bold"><span>Uang Fisik</span><span>${rp(sh.actual_cash)}</span></div>
          <div class="flex justify-between font-bold"><span>Selisih</span><span>${esc(statusLabel)}</span></div>
          ${sh.notes ? `<hr class="border-slate-300" /><div>Catatan: ${esc(sh.notes)}</div>` : ''}
        </div>
      `;
    };

    const buildShiftWaText = (sh) => {
      const diff = safeNum(sh.variance, 0);
      const statusLabel = diff === 0 ? 'PAS' : diff > 0 ? `LEBIH +${rp(diff)}` : `KURANG -${rp(Math.abs(diff))}`;
      return [
        `*LAPORAN TUTUP SHIFT KASIR — ${tenant.name}*`,
        `Kasir: ${sh.cashier_name}`,
        `Waktu: ${fmtDateTime(sh.opened_at)} s.d. ${fmtDateTime(sh.closed_at)}`,
        '',
        `• Modal Awal Laci: ${rp(sh.opening_cash)}`,
        `• Penjualan Tunai: ${rp(sh.cash_in)}`,
        `• Penjualan QRIS/Transfer: ${rp(sh.non_cash_in)}`,
        `• Pengeluaran Laci: ${rp(sh.cash_out)}`,
        `• Total Omzet Shift: *${rp(safeNum(sh.cash_in) + safeNum(sh.non_cash_in))}*`,
        '',
        `• Ekspektasi Laci: ${rp(sh.expected_cash)}`,
        `• Uang Fisik Aktual: *${rp(sh.actual_cash)}*`,
        `• Selisih Laci: *${statusLabel}*`,
        sh.notes ? `• Catatan: ${sh.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    };

    const dp = getPowerDomainProfile(tenant);
    const isNonProfit = Boolean(dp.isNonProfit || dp.hideHppAndTax);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <h1 class="font-display font-bold text-lg sm:text-xl text-slate-900">${isNonProfit ? 'Rekap Kas Harian &amp; Printer Thermal Bluetooth' : 'Shift Kasir &amp; Printer Thermal Bluetooth'}</h1>
            <p class="text-xs text-slate-500 mt-0.5">${isNonProfit ? 'Rekonsiliasi kas harian dan cetak bukti terima langsung ke printer thermal 58mm / 80mm' : 'Rekonsiliasi laci uang harian dan cetak struk langsung ke printer thermal 58mm / 80mm tanpa dialog print'}</p>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="pt-export-shifts-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
              <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5 text-emerald-600"></i>
              ${isNonProfit ? 'Export Excel Rekap Kas' : 'Export Excel Shift'}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <!-- LEFT: REKONSILIASI KAS / SHIFT -->
          <section class="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <h2 class="font-display font-bold text-sm text-slate-900">${isNonProfit ? 'Rekonsiliasi Kas Harian' : 'Rekonsiliasi Shift Kasir'}</h2>
                <p class="text-xs text-slate-500 mt-0.5">
                  ${activeShift ? `Sesi Aktif · Petugas ${esc(activeShift.cashier_name)} · Buka ${esc(fmtDateTime(activeShift.opened_at))}` : 'Belum ada sesi kas aktif saat ini'}
                </p>
              </div>
              <span class="text-xs font-semibold shrink-0 ${activeShift ? 'text-emerald-700' : 'text-slate-500'}">
                ${activeShift ? 'Sesi Berjalan' : 'Belum Dibuka'}
              </span>
            </div>

            <div class="p-5">
              ${
                activeShift
                  ? `
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-5 border-b border-slate-200">
                  <div>
                    <div class="text-[11px] text-slate-500">${isNonProfit ? 'Saldo Awal Kas' : 'Modal Awal'}</div>
                    <div class="font-mono font-bold text-sm text-slate-900 tabular-nums mt-0.5">${rp(live.openingCash)}</div>
                  </div>
                  <div>
                    <div class="text-[11px] text-slate-500">Tunai Masuk</div>
                    <div class="font-mono font-bold text-sm text-emerald-700 tabular-nums mt-0.5">+${rp(live.cashIn)}</div>
                  </div>
                  <div>
                    <div class="text-[11px] text-slate-500">QRIS / Transfer</div>
                    <div class="font-mono font-bold text-sm text-cyan-700 tabular-nums mt-0.5">+${rp(live.nonCashIn)}</div>
                  </div>
                  <div>
                    <div class="text-[11px] text-slate-500">Kas Keluar</div>
                    <div class="font-mono font-bold text-sm text-rose-700 tabular-nums mt-0.5">-${rp(live.cashOut)}</div>
                  </div>
                </div>

                <div class="py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
                  <div>
                    <div class="text-xs text-slate-500">${isNonProfit ? 'Ekspektasi Uang Tunai Fisik' : 'Ekspektasi Uang Fisik di Laci'}</div>
                    <div class="font-mono font-extrabold text-2xl text-slate-900 tabular-nums mt-0.5">${rp(live.expectedCash)}</div>
                  </div>
                  <div class="text-right">
                    <div class="text-xs text-slate-500">${isNonProfit ? `Total Penerimaan Sesi (${live.txCount} catatan)` : `Total Omzet Shift (${live.txCount} transaksi)`}</div>
                    <div class="font-mono font-bold text-base text-emerald-700 tabular-nums mt-0.5">${rp(live.totalRevenue)}</div>
                  </div>
                </div>

                ${
                  !readOnly
                    ? `
                  <form id="pt-shift-adjust-form" class="py-4 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div class="sm:col-span-4">
                      <label class="block text-[11px] font-semibold text-slate-600 mb-1">Tambah / Ambil Kas Laci</label>
                      <select name="adj_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs">
                        <option value="in">Setor Uang Kembalian (+)</option>
                        <option value="out">Ambil Kas Operasional (-)</option>
                      </select>
                    </div>
                    <div class="sm:col-span-5">
                      <label class="block text-[11px] font-semibold text-slate-600 mb-1">Nominal (Rp)</label>
                      <input type="number" name="adj_amount" min="100" required placeholder="50000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
                    </div>
                    <div class="sm:col-span-3">
                      <button type="submit" class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">Catat Laci</button>
                    </div>
                  </form>

                  <form id="pt-close-shift-form" class="pt-4 space-y-3">
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label class="block text-xs font-semibold text-slate-700 mb-1">Hitung Uang Fisik Aktual di Laci (Rp)</label>
                        <input type="number" id="pt-actual-cash-input" name="actual_cash" min="0" required value="${live.expectedCash}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Tutup Shift (Opsional)</label>
                        <input type="text" name="close_notes" placeholder="Misal: Setor ke brankas owner" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                      </div>
                    </div>
                    <div id="pt-live-variance" class="text-xs font-medium text-emerald-700">Selisih laci: Rp 0 (PAS)</div>
                    <div class="flex flex-wrap items-center justify-end gap-2">
                      <button type="submit" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors">
                        <i data-lucide="lock" class="w-3.5 h-3.5"></i>
                        Tutup Shift &amp; Simpan
                      </button>
                    </div>
                  </form>
                `
                    : ''
                }
              `
                  : `
                <form id="pt-open-shift-form" class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Kasir / Petugas</label>
                      <input type="text" name="cashier_name" required value="${esc(actor.name || 'Kasir')}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Modal Awal Laci (Rp)</label>
                      <input type="number" name="opening_cash" min="0" required value="200000" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
                    </div>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Shift (Opsional)</label>
                    <input type="text" name="notes" placeholder="Shift Pagi · 08:00 - 16:00" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
                  </div>
                  ${
                    !readOnly
                      ? `<button type="submit" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 transition-colors">
                          <i data-lucide="play" class="w-3.5 h-3.5"></i>
                          Buka Shift Kasir Sekarang
                        </button>`
                      : '<div class="text-xs text-slate-500">Mode pantau hanya dapat melihat riwayat shift.</div>'
                  }
                </form>
              `
              }
            </div>
          </section>

          <!-- RIGHT: BLUETOOTH THERMAL PRINTER (WEB BLUETOOTH ESC/POS) -->
          <section class="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-sm text-slate-900">Printer Thermal Bluetooth (ESC/POS)</h2>
                <p class="text-xs text-slate-500 mt-0.5">Mendukung RPP02N, Panda, Eppos, VSC, Rongta 58mm &amp; 80mm</p>
              </div>
              <span class="text-xs font-semibold ${bleConnected ? 'text-emerald-700' : 'text-slate-500'}">
                ${bleConnected ? 'Terhubung' : 'Siaga'}
              </span>
            </div>

            <div class="p-5 space-y-4">
              <div class="rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
                <div class="flex justify-between gap-2">
                  <span class="text-slate-500">Status Perangkat</span>
                  <span class="font-semibold text-slate-900">${bleConnected ? esc(BluetoothPrinter.deviceName) : printer.lastDeviceName ? 'Terakhir: ' + esc(printer.lastDeviceName) : 'Belum dipasangkan'}</span>
                </div>
                <div class="flex justify-between gap-2">
                  <span class="text-slate-500">Dukungan Web Bluetooth</span>
                  <span class="font-semibold ${bleSupported ? 'text-emerald-700' : 'text-amber-700'}">${bleSupported ? 'Tersedia di Browser Ini' : 'Gunakan Chrome Android / RawBT'}</span>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="pt-ble-connect-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors whitespace-nowrap">
                  <i data-lucide="bluetooth" class="w-3.5 h-3.5"></i>
                  ${bleConnected ? 'Ganti Printer' : 'Hubungkan Printer Bluetooth'}
                </button>
                <button type="button" id="pt-ble-test-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors whitespace-nowrap">
                  <i data-lucide="printer" class="w-3.5 h-3.5"></i>
                  Tes Cetak Struk
                </button>
                ${
                  bleConnected
                    ? `<button type="button" id="pt-ble-disconnect-btn" class="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50">Putus</button>`
                    : ''
                }
              </div>

              <form id="pt-printer-config-form" class="pt-4 border-t border-slate-200 space-y-3">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Lebar Kertas</label>
                    <select name="paperWidth" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold">
                      <option value="58" ${Number(printer.paperWidth) !== 80 ? 'selected' : ''}>58mm (32 karakter)</option>
                      <option value="80" ${Number(printer.paperWidth) === 80 ? 'selected' : ''}>80mm (48 karakter)</option>
                    </select>
                  </div>
                  <div class="flex items-end pb-1.5">
                    <label class="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input type="checkbox" name="autoCut" ${printer.autoCut !== false ? 'checked' : ''} class="rounded border-slate-300 text-emerald-600" />
                      Auto-Cut Kertas
                    </label>
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Header Tambahan Struk (Opsional)</label>
                  <input type="text" name="headerNote" value="${esc(printer.headerNote || '')}" placeholder="Misal: Cabang Utama · Buka 08:00 - 21:00" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Footer Struk Thermal</label>
                  <input type="text" name="footerNote" value="${esc(printer.footerNote || 'Terima kasih atas kunjungan Anda')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs" />
                </div>
                ${
                  !readOnly
                    ? `<button type="submit" class="px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 transition-colors">Simpan Setelan Printer</button>`
                    : ''
                }
              </form>
            </div>
          </section>
        </div>

        <!-- SHIFT HISTORY TABLE -->
        <section class="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 class="font-display font-bold text-sm text-slate-900">Riwayat Tutup Shift Kasir (${pt.shifts.length})</h2>
            <span class="text-xs text-slate-500">Klik Cetak atau WA untuk laporan ke Owner</span>
          </div>
          ${
            pt.shifts.length === 0
              ? '<div class="p-8 text-center text-xs text-slate-500">Belum ada riwayat shift yang ditutup. Buka shift pertama di atas untuk mulai memantau laci kasir.</div>'
              : `
            <div class="overflow-x-auto">
              <table class="w-full text-xs">
                <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th class="text-left font-semibold px-4 py-2.5">Kasir &amp; Waktu</th>
                    <th class="text-right font-semibold px-4 py-2.5">Modal</th>
                    <th class="text-right font-semibold px-4 py-2.5">Tunai</th>
                    <th class="text-right font-semibold px-4 py-2.5">Non-Tunai</th>
                    <th class="text-right font-semibold px-4 py-2.5">Ekspektasi</th>
                    <th class="text-right font-semibold px-4 py-2.5">Aktual</th>
                    <th class="text-right font-semibold px-4 py-2.5">Selisih</th>
                    <th class="text-right font-semibold px-4 py-2.5">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${pt.shifts
                    .map((sh) => {
                      const diff = safeNum(sh.variance, 0);
                      const diffClass = diff === 0 ? 'text-emerald-700' : diff > 0 ? 'text-cyan-700' : 'text-rose-700';
                      const diffText = diff === 0 ? 'PAS' : (diff > 0 ? '+' : '-') + rp(Math.abs(diff));
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-4 py-2.5">
                            <div class="font-semibold text-slate-900">${esc(sh.cashier_name)}</div>
                            <div class="text-[11px] text-slate-500">${esc(fmtDateTime(sh.opened_at))} → ${esc(fmtDateTime(sh.closed_at))}</div>
                          </td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">${rp(sh.opening_cash)}</td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">${rp(sh.cash_in)}</td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums text-cyan-700">${rp(sh.non_cash_in)}</td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">${rp(sh.expected_cash)}</td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">${rp(sh.actual_cash)}</td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums font-bold ${diffClass}">${esc(diffText)}</td>
                          <td class="px-4 py-2.5 text-right whitespace-nowrap">
                            <button type="button" data-print-shift="${esc(sh.id)}" class="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold mr-1">Cetak</button>
                            <button type="button" data-wa-shift="${esc(sh.id)}" class="px-2.5 py-1 rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-semibold">WA</button>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          }
        </section>
      </div>
    `;

    // Bindings
    const openForm = container.querySelector('#pt-open-shift-form');
    if (openForm && !readOnly) {
      openForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(openForm);
        const cashier = String(fd.get('cashier_name') || actor.name || 'Kasir').trim();
        const opening = Math.max(0, safeNum(fd.get('opening_cash'), 0));
        const notes = String(fd.get('notes') || '').trim();
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          p.active_shift = {
            id: uid('shf'),
            cashier_name: cashier,
            opening_cash: opening,
            manual_cash_in: 0,
            manual_cash_out: 0,
            notes,
            opened_at: nowISO(),
          };
          appendManualAudit(t, 'Buka Shift Kasir', `Kasir ${cashier} membuka shift dengan modal ${rp(opening)}`, 'Keuangan', 'info');
        });
        if (global.UI) global.UI.toast(`Shift kasir ${cashier} berhasil dibuka.`, 'success');
        onMutate();
      });
    }

    const adjForm = container.querySelector('#pt-shift-adjust-form');
    if (adjForm && !readOnly && activeShift) {
      adjForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(adjForm);
        const adjType = fd.get('adj_type') === 'out' ? 'out' : 'in';
        const amt = Math.max(0, safeNum(fd.get('adj_amount'), 0));
        if (amt <= 0) return;
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          if (!p.active_shift) return;
          if (adjType === 'in') p.active_shift.manual_cash_in = safeNum(p.active_shift.manual_cash_in) + amt;
          else p.active_shift.manual_cash_out = safeNum(p.active_shift.manual_cash_out) + amt;
          appendManualAudit(
            t,
            adjType === 'in' ? 'Setor Kas Laci Shift' : 'Ambil Kas Laci Shift',
            `Nominal ${rp(amt)} pada shift ${p.active_shift.cashier_name}`,
            'Keuangan',
            adjType === 'out' ? 'medium' : 'info'
          );
        });
        if (global.UI) global.UI.toast('Mutasi kas laci shift dicatat.', 'success');
        onMutate();
      });
    }

    const actualInput = container.querySelector('#pt-actual-cash-input');
    const varianceEl = container.querySelector('#pt-live-variance');
    if (actualInput && varianceEl && live) {
      actualInput.addEventListener('input', () => {
        const diff = safeNum(actualInput.value, 0) - live.expectedCash;
        if (diff === 0) {
          varianceEl.className = 'text-xs font-medium text-emerald-700';
          varianceEl.textContent = 'Selisih laci: Rp 0 (PAS)';
        } else if (diff > 0) {
          varianceEl.className = 'text-xs font-semibold text-cyan-700';
          varianceEl.textContent = `Selisih laci: LEBIH +${rp(diff)}`;
        } else {
          varianceEl.className = 'text-xs font-semibold text-rose-700';
          varianceEl.textContent = `Selisih laci: KURANG -${rp(Math.abs(diff))}`;
        }
      });
    }

    const closeForm = container.querySelector('#pt-close-shift-form');
    if (closeForm && !readOnly && activeShift) {
      closeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(closeForm);
        const actual = Math.max(0, safeNum(fd.get('actual_cash'), 0));
        const closeNotes = String(fd.get('close_notes') || '').trim();
        let closedRecord = null;
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          if (!p.active_shift) return;
          const m = computeShiftMetrics(t, p.active_shift);
          const variance = actual - m.expectedCash;
          closedRecord = {
            id: p.active_shift.id,
            cashier_name: p.active_shift.cashier_name,
            opened_at: p.active_shift.opened_at,
            closed_at: nowISO(),
            opening_cash: m.openingCash,
            cash_in: m.cashIn,
            non_cash_in: m.nonCashIn,
            cash_out: m.cashOut,
            expected_cash: m.expectedCash,
            actual_cash: actual,
            variance,
            tx_count: m.txCount,
            notes: [p.active_shift.notes, closeNotes].filter(Boolean).join(' · '),
          };
          p.shifts.unshift(closedRecord);
          if (p.shifts.length > 150) p.shifts.length = 150;
          p.active_shift = null;
          appendManualAudit(
            t,
            'Tutup Shift Kasir',
            `Kasir ${closedRecord.cashier_name} · Aktual ${rp(actual)} · Selisih ${variance === 0 ? 'PAS' : rp(variance)}`,
            'Keuangan',
            variance < 0 ? 'high' : 'info'
          );
        });
        if (global.UI) global.UI.toast('Shift ditutup & berita acara tersimpan.', 'success');
        onMutate();
        if (closedRecord && global.UI && typeof global.UI.openPrintModal === 'function') {
          global.UI.openPrintModal({
            title: 'Berita Acara Tutup Shift — ' + closedRecord.cashier_name,
            paper: '58mm',
            html58: buildShiftReceiptHtml(closedRecord),
            htmlA5: buildShiftReceiptHtml(closedRecord),
            waSummary: buildShiftWaText(closedRecord),
            tenant,
          });
        }
      });
    }

    const bleConnectBtn = container.querySelector('#pt-ble-connect-btn');
    if (bleConnectBtn) {
      bleConnectBtn.addEventListener('click', async () => {
        try {
          const devName = await BluetoothPrinter.connect(tenant.id);
          if (global.UI) global.UI.toast('Terhubung ke printer: ' + devName, 'success');
          onMutate();
        } catch (err) {
          if (global.UI) global.UI.toast(err && err.message ? err.message : 'Gagal menghubungkan printer Bluetooth.', 'warning');
        }
      });
    }

    const bleDisconnectBtn = container.querySelector('#pt-ble-disconnect-btn');
    if (bleDisconnectBtn) {
      bleDisconnectBtn.addEventListener('click', () => {
        BluetoothPrinter.disconnect();
        if (global.UI) global.UI.toast('Koneksi printer Bluetooth diputus.', 'info');
        onMutate();
      });
    }

    const bleTestBtn = container.querySelector('#pt-ble-test-btn');
    if (bleTestBtn) {
      bleTestBtn.addEventListener('click', async () => {
        try {
          const res = await BluetoothPrinter.printTestReceipt(tenant);
          if (global.UI) global.UI.toast(`Tes cetak berhasil dikirim ke ${res.device} (${res.bytes} byte).`, 'success');
          onMutate();
        } catch (err) {
          if (global.UI) global.UI.toast(err && err.message ? err.message : 'Gagal mencetak ke Bluetooth.', 'warning');
        }
      });
    }

    const cfgForm = container.querySelector('#pt-printer-config-form');
    if (cfgForm && !readOnly) {
      cfgForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(cfgForm);
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          p.printer.paperWidth = Number(fd.get('paperWidth')) === 80 ? 80 : 58;
          p.printer.autoCut = fd.get('autoCut') === 'on';
          p.printer.headerNote = String(fd.get('headerNote') || '').trim();
          p.printer.footerNote = String(fd.get('footerNote') || '').trim();
        });
        if (global.UI) global.UI.toast('Setelan printer thermal disimpan.', 'success');
        onMutate();
      });
    }

    container.querySelectorAll('[data-print-shift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sh = pt.shifts.find((s) => s.id === btn.getAttribute('data-print-shift'));
        if (!sh || !global.UI) return;
        global.UI.openPrintModal({
          title: 'Berita Acara Shift — ' + sh.cashier_name,
          paper: '58mm',
          html58: buildShiftReceiptHtml(sh),
          htmlA5: buildShiftReceiptHtml(sh),
          waSummary: buildShiftWaText(sh),
          tenant,
        });
      });
    });

    container.querySelectorAll('[data-wa-shift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sh = pt.shifts.find((s) => s.id === btn.getAttribute('data-wa-shift'));
        if (!sh || !global.UI) return;
        global.UI.openWaModal({
          phone: (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '',
          recipientName: 'Owner ' + tenant.name,
          title: 'Laporan Tutup Shift Kasir',
          message: buildShiftWaText(sh),
        });
      });
    });

    const expShiftsBtn = container.querySelector('#pt-export-shifts-btn');
    if (expShiftsBtn) {
      expShiftsBtn.addEventListener('click', () => {
        exportDatasetExcel(`shift-kasir-${tenant.subdomain}`, `Riwayat Shift Kasir — ${tenant.name}`, pt.shifts);
        if (global.UI) global.UI.toast('File Excel riwayat shift berhasil diunduh.', 'success');
      });
    }
  }

  /* --------------------------------------------------------------------------
     TAB 2: BUKU HUTANG, PIUTANG & JATUH TEMPO TERPUSAT
     -------------------------------------------------------------------------- */
  function renderDebtsView(container, tenant, { readOnly, onMutate }) {
    const pt = ensurePowerToolsData(tenant);
    const todayStr = today();
    const debts = pt.debts;
    const syncedUnpaid = collectModuleUnpaidItems(tenant);

    const calcRemaining = (d) => Math.max(0, safeNum(d.amount) - safeNum(d.paid_amount));
    const isOverdue = (d) => calcRemaining(d) > 0 && d.due_date && String(d.due_date) < todayStr;

    const totalPiutang = debts.filter((d) => d.kind === 'piutang').reduce((s, d) => s + calcRemaining(d), 0);
    const totalHutang = debts.filter((d) => d.kind === 'hutang').reduce((s, d) => s + calcRemaining(d), 0);
    const overdueCount = debts.filter(isOverdue).length;
    const syncedTotal = syncedUnpaid.reduce((s, x) => s + x.amount, 0);

    const q = TAB_STATE.debtSearch.trim().toLowerCase();
    const filtered = debts.filter((d) => {
      const rem = calcRemaining(d);
      if (TAB_STATE.debtFilter === 'piutang' && (d.kind !== 'piutang' || rem <= 0)) return false;
      if (TAB_STATE.debtFilter === 'hutang' && (d.kind !== 'hutang' || rem <= 0)) return false;
      if (TAB_STATE.debtFilter === 'overdue' && !isOverdue(d)) return false;
      if (TAB_STATE.debtFilter === 'lunas' && rem > 0) return false;
      if (q && !`${d.party_name} ${d.phone_wa} ${d.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="font-display font-bold text-xl text-slate-900">Buku Hutang, Piutang &amp; Jatuh Tempo</h1>
            <p class="text-xs text-slate-500 mt-0.5">Catat kasbon pelanggan dan hutang supplier, lunas otomatis masuk Arus Kas, dan tagih via WhatsApp 1-klik</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="pt-export-debts-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
              <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5 text-emerald-600"></i>
              Export Excel
            </button>
            ${
              !readOnly
                ? `<button type="button" id="pt-add-debt-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 transition-colors whitespace-nowrap">
                    <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                    Catat Hutang / Piutang
                  </button>`
                : ''
            }
          </div>
        </div>

        <!-- KPI STRIP -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-white border border-slate-200 rounded-xl p-4">
            <div class="text-xs text-slate-500">Total Piutang Belum Lunas</div>
            <div class="font-mono font-extrabold text-lg text-emerald-700 tabular-nums mt-1">${rp(totalPiutang)}</div>
            <div class="text-[11px] text-slate-400 mt-0.5">Tagihan pelanggan / kasbon</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-4">
            <div class="text-xs text-slate-500">Total Hutang ke Supplier</div>
            <div class="font-mono font-extrabold text-lg text-rose-700 tabular-nums mt-1">${rp(totalHutang)}</div>
            <div class="text-[11px] text-slate-400 mt-0.5">Kewajiban pembayaran</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-4">
            <div class="text-xs text-slate-500">Lewat Jatuh Tempo</div>
            <div class="font-mono font-extrabold text-lg ${overdueCount > 0 ? 'text-amber-700' : 'text-slate-900'} tabular-nums mt-1">${overdueCount} catatan</div>
            <div class="text-[11px] text-slate-400 mt-0.5">Perlu segera ditagih / dibayar</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-4">
            <div class="text-xs text-slate-500">Tagihan Modul Belum Lunas</div>
            <div class="font-mono font-extrabold text-lg text-slate-900 tabular-nums mt-1">${rp(syncedTotal)}</div>
            <div class="text-[11px] text-slate-400 mt-0.5">${syncedUnpaid.length} invoice aktif di modul</div>
          </div>
        </div>

        <!-- FILTER & TABLE -->
        <section class="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              ${[
                { id: 'all', label: 'Semua' },
                { id: 'piutang', label: 'Piutang' },
                { id: 'hutang', label: 'Hutang' },
                { id: 'overdue', label: 'Jatuh Tempo' },
                { id: 'lunas', label: 'Lunas' },
              ]
                .map(
                  (f) => `<button type="button" data-debt-filter="${f.id}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    TAB_STATE.debtFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${f.label}</button>`
                )
                .join('')}
            </div>
            <input type="search" id="pt-debt-search" value="${esc(TAB_STATE.debtSearch)}" placeholder="Cari nama pelanggan / supplier..." class="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>

          ${
            filtered.length === 0
              ? '<div class="p-8 text-center text-xs text-slate-500">Belum ada catatan hutang/piutang sesuai filter ini. Klik "Catat Hutang / Piutang" untuk menambahkan.</div>'
              : `
            <div class="overflow-x-auto">
              <table class="w-full text-xs">
                <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th class="text-left font-semibold px-4 py-2.5">Pihak &amp; Keterangan</th>
                    <th class="text-left font-semibold px-4 py-2.5">Jenis &amp; Tempo</th>
                    <th class="text-right font-semibold px-4 py-2.5">Total</th>
                    <th class="text-right font-semibold px-4 py-2.5">Terbayar</th>
                    <th class="text-right font-semibold px-4 py-2.5">Sisa</th>
                    <th class="text-right font-semibold px-4 py-2.5">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${filtered
                    .map((d) => {
                      const rem = calcRemaining(d);
                      const over = isOverdue(d);
                      const statusTxt = rem <= 0 ? 'Lunas' : over ? 'Jatuh Tempo' : 'Berjalan';
                      const statusCls = rem <= 0 ? 'text-emerald-700' : over ? 'text-rose-700 font-bold' : 'text-amber-700';
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-4 py-2.5">
                            <div class="font-semibold text-slate-900">${esc(d.party_name)}</div>
                            <div class="text-[11px] text-slate-500">${esc(d.description || '-')} ${d.phone_wa ? '· ' + esc(d.phone_wa) : ''}</div>
                          </td>
                          <td class="px-4 py-2.5">
                            <div class="font-semibold ${d.kind === 'piutang' ? 'text-emerald-700' : 'text-rose-700'}">${d.kind === 'piutang' ? 'Piutang' : 'Hutang'}</div>
                            <div class="text-[11px] ${statusCls}">${d.due_date ? fmtDate(d.due_date) : 'Tanpa tempo'} · ${statusTxt}</div>
                          </td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">${rp(d.amount)}</td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">${rp(d.paid_amount)}</td>
                          <td class="px-4 py-2.5 text-right font-mono tabular-nums font-bold ${rem > 0 ? 'text-slate-900' : 'text-emerald-700'}">${rp(rem)}</td>
                          <td class="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                            ${
                              rem > 0 && !readOnly
                                ? `<button type="button" data-pay-debt="${esc(d.id)}" class="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700">Bayar</button>`
                                : ''
                            }
                            ${
                              rem > 0
                                ? `<button type="button" data-wa-debt="${esc(d.id)}" class="px-2.5 py-1 rounded-md border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-50">Tagih WA</button>`
                                : ''
                            }
                            ${
                              !readOnly
                                ? `<button type="button" data-del-debt="${esc(d.id)}" class="px-2 py-1 rounded-md border border-slate-200 text-rose-600 hover:bg-rose-50 font-semibold">Hapus</button>`
                                : ''
                            }
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          }
        </section>

        ${
          syncedUnpaid.length > 0
            ? `
          <section class="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 class="font-display font-bold text-sm text-slate-900">Tagihan Otomatis dari Modul Aplikasi (${syncedUnpaid.length})</h2>
              <span class="text-xs text-slate-500">Sinkron otomatis dari pesanan/invoice belum lunas</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-xs">
                <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th class="text-left font-semibold px-4 py-2.5">Sumber</th>
                    <th class="text-left font-semibold px-4 py-2.5">Nama / Ref</th>
                    <th class="text-right font-semibold px-4 py-2.5">Sisa Tagihan</th>
                    <th class="text-right font-semibold px-4 py-2.5">Pengingat</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${syncedUnpaid
                    .map(
                      (u, idx) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="px-4 py-2.5 font-medium text-slate-600">${esc(u.source)}</td>
                        <td class="px-4 py-2.5">
                          <div class="font-semibold text-slate-900">${esc(u.party)}</div>
                          <div class="text-[11px] text-slate-500 font-mono">${esc(u.ref)}</div>
                        </td>
                        <td class="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-rose-700">${rp(u.amount)}</td>
                        <td class="px-4 py-2.5 text-right">
                          <button type="button" data-wa-synced="${idx}" class="px-2.5 py-1 rounded-md border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-50">Tagih WA</button>
                        </td>
                      </tr>
                    `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>
        `
            : ''
        }
      </div>
    `;

    // Bindings
    container.querySelectorAll('[data-debt-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        TAB_STATE.debtFilter = b.getAttribute('data-debt-filter');
        renderDebtsView(container, tenant, { readOnly, onMutate });
        if (typeof global.refreshIcons === 'function') global.refreshIcons();
      });
    });

    const searchEl = container.querySelector('#pt-debt-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        TAB_STATE.debtSearch = searchEl.value;
        renderDebtsView(container, tenant, { readOnly, onMutate });
        const refocused = container.querySelector('#pt-debt-search');
        if (refocused) {
          refocused.focus();
          refocused.setSelectionRange(refocused.value.length, refocused.value.length);
        }
      });
    }

    const addBtn = container.querySelector('#pt-add-debt-btn');
    if (addBtn && !readOnly) {
      addBtn.addEventListener('click', () => {
        global.UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Catat Hutang / Piutang Baru</h3>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="pt-debt-form" class="p-5 space-y-3.5">
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jenis</label>
                  <select name="kind" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="piutang">Piutang (Pelanggan)</option>
                    <option value="hutang">Hutang (Supplier)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jatuh Tempo</label>
                  <input type="date" name="due_date" value="${global.offsetDateISO ? global.offsetDateISO(7) : todayStr}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pelanggan / Supplier</label>
                <input type="text" name="party_name" required placeholder="Contoh: Bpk. Budi / Distributor Maju" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nominal Total (Rp)</label>
                  <input type="number" name="amount" min="100" required placeholder="250000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">DP / Sudah Bayar (Rp)</label>
                  <input type="number" name="paid_amount" min="0" value="0" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp</label>
                <input type="tel" name="phone_wa" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Keterangan / Nomor Nota</label>
                <input type="text" name="description" placeholder="Misal: Nota #INV-041 / Bahan baku" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
                <button type="submit" class="px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700">Simpan Catatan</button>
              </div>
            </form>
          </div>
        `);
        const f = document.getElementById('pt-debt-form');
        if (f) {
          f.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(f);
            const rec = {
              id: uid('dbt'),
              kind: fd.get('kind') === 'hutang' ? 'hutang' : 'piutang',
              party_name: String(fd.get('party_name') || '').trim(),
              phone_wa: global.normalizePhone ? global.normalizePhone(fd.get('phone_wa') || '') : String(fd.get('phone_wa') || '').trim(),
              amount: Math.max(0, safeNum(fd.get('amount'), 0)),
              paid_amount: Math.max(0, safeNum(fd.get('paid_amount'), 0)),
              due_date: String(fd.get('due_date') || ''),
              description: String(fd.get('description') || '').trim(),
              created_at: nowISO(),
              payments: [],
            };
            global.API.updateTenant(tenant.id, (t) => {
              const p = ensurePowerToolsData(t);
              p.debts.unshift(rec);
              appendManualAudit(t, `Catat ${rec.kind === 'piutang' ? 'Piutang' : 'Hutang'}`, `${rec.party_name} · ${rp(rec.amount)}`, 'Keuangan', 'info');
            });
            global.UI.closeModal();
            global.UI.toast('Catatan hutang/piutang disimpan.', 'success');
            onMutate();
          });
        }
      });
    }

    container.querySelectorAll('[data-pay-debt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = debts.find((x) => x.id === btn.getAttribute('data-pay-debt'));
        if (!d) return;
        const rem = calcRemaining(d);
        global.UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Bayar ${d.kind === 'piutang' ? 'Piutang' : 'Hutang'}</h3>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="pt-pay-debt-form" class="p-5 space-y-3.5">
              <div class="text-xs text-slate-600">Pihak: <strong class="text-slate-900">${esc(d.party_name)}</strong> · Sisa: <strong class="font-mono text-rose-700">${rp(rem)}</strong></div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nominal Pembayaran (Rp)</label>
                <input type="number" name="pay_amount" min="1" max="${rem}" required value="${rem}" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono font-bold" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
                <select name="method" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                  <option value="Tunai">Tunai</option>
                  <option value="QRIS">QRIS</option>
                  <option value="Transfer Bank">Transfer Bank</option>
                </select>
              </div>
              <label class="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" name="sync_cashflow" checked class="rounded border-slate-300 text-emerald-600" />
                Otomatis catat ke Arus Kas (${d.kind === 'piutang' ? 'Pemasukan' : 'Pengeluaran'})
              </label>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
                <button type="submit" class="px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700">Konfirmasi Bayar</button>
              </div>
            </form>
          </div>
        `);
        const pf = document.getElementById('pt-pay-debt-form');
        if (pf) {
          pf.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(pf);
            const payAmt = Math.min(rem, Math.max(1, safeNum(fd.get('pay_amount'), rem)));
            const method = String(fd.get('method') || 'Tunai');
            const syncCf = fd.get('sync_cashflow') === 'on';
            global.API.updateTenant(tenant.id, (t) => {
              const p = ensurePowerToolsData(t);
              const target = p.debts.find((x) => x.id === d.id);
              if (!target) return;
              target.paid_amount = safeNum(target.paid_amount) + payAmt;
              if (!Array.isArray(target.payments)) target.payments = [];
              target.payments.unshift({ at: nowISO(), amount: payAmt, method });
              if (syncCf) {
                t.data.cashflow.unshift({
                  id: uid('cf'),
                  date: todayStr,
                  created_at: nowISO(),
                  type: target.kind === 'piutang' ? 'in' : 'out',
                  category: target.kind === 'piutang' ? 'Pelunasan Piutang' : 'Pembayaran Hutang',
                  amount: payAmt,
                  method,
                  note: `${target.kind === 'piutang' ? 'Pelunasan' : 'Bayar'} ${target.party_name}${target.description ? ' — ' + target.description : ''} (${method})`,
                });
              }
              appendManualAudit(t, `Bayar ${target.kind === 'piutang' ? 'Piutang' : 'Hutang'}`, `${target.party_name} sebesar ${rp(payAmt)} (${method})`, 'Keuangan', 'info');
            });
            global.UI.closeModal();
            global.UI.toast(`Pembayaran ${rp(payAmt)} berhasil dicatat.`, 'success');
            onMutate();
          });
        }
      });
    });

    container.querySelectorAll('[data-wa-debt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = debts.find((x) => x.id === btn.getAttribute('data-wa-debt'));
        if (!d) return;
        const rem = calcRemaining(d);
        global.UI.openWaModal({
          phone: d.phone_wa || '',
          recipientName: d.party_name,
          title: `Pengingat ${d.kind === 'piutang' ? 'Tagihan' : 'Pembayaran'} — ${d.party_name}`,
          message: [
            `Halo *${d.party_name}*,`,
            `Kami dari *${tenant.name}* menginformasikan rincian ${d.kind === 'piutang' ? 'tagihan' : 'pembayaran'}:`,
            '',
            d.description ? `• Keterangan: ${d.description}` : '',
            `• Total: ${rp(d.amount)}`,
            `• Sudah Dibayar: ${rp(d.paid_amount)}`,
            `• Sisa Pembayaran: *${rp(rem)}*`,
            d.due_date ? `• Jatuh Tempo: ${fmtDate(d.due_date)}` : '',
            '',
            'Mohon konfirmasi apabila sudah melakukan pelunasan. Terima kasih.',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      });
    });

    container.querySelectorAll('[data-del-debt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-del-debt');
        const target = debts.find((x) => x.id === id);
        if (!target) return;
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          p.debts = p.debts.filter((x) => x.id !== id);
          appendManualAudit(t, 'Hapus Catatan Hutang/Piutang', `${target.party_name} (${rp(target.amount)})`, 'Penghapusan', 'high');
        });
        global.UI.toast('Catatan dihapus.', 'info');
        onMutate();
      });
    });

    container.querySelectorAll('[data-wa-synced]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = syncedUnpaid[Number(btn.getAttribute('data-wa-synced'))];
        if (!u) return;
        global.UI.openWaModal({
          phone: u.wa || '',
          recipientName: u.party,
          title: `Pengingat Tagihan — ${u.party}`,
          message: `Halo *${u.party}*, kami dari *${tenant.name}* mengingatkan tagihan *${u.ref || u.source}* sebesar *${rp(u.amount)}* yang masih belum lunas. Mohon konfirmasi pembayarannya. Terima kasih.`,
        });
      });
    });

    const expBtn = container.querySelector('#pt-export-debts-btn');
    if (expBtn) {
      expBtn.addEventListener('click', () => {
        exportDatasetExcel(`hutang-piutang-${tenant.subdomain}`, `Buku Hutang & Piutang — ${tenant.name}`, debts);
        global.UI.toast('File Excel Hutang & Piutang berhasil diunduh.', 'success');
      });
    }
  }

  /* --------------------------------------------------------------------------
     TAB 3: POIN MEMBER, KODE VOUCHER DISKON & BROADCAST PROMO WHATSAPP
     -------------------------------------------------------------------------- */
  function getMemberTier(points) {
    const p = safeNum(points, 0);
    if (p >= 500) return { name: 'Platinum', cls: 'text-slate-900 font-bold' };
    if (p >= 200) return { name: 'Gold', cls: 'text-amber-700 font-bold' };
    if (p >= 50) return { name: 'Silver', cls: 'text-slate-600 font-semibold' };
    return { name: 'Bronze', cls: 'text-orange-700 font-semibold' };
  }

  function renderLoyaltyView(container, tenant, { readOnly, onMutate }) {
    const pt = ensurePowerToolsData(tenant);
    const loy = pt.loyalty;
    const totalPoints = loy.members.reduce((s, m) => s + safeNum(m.points), 0);
    const activeVouchers = loy.vouchers.filter((v) => v.active !== false && (!v.expires_at || v.expires_at >= today()) && safeNum(v.used) < safeNum(v.quota, 999999));

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="font-display font-bold text-xl text-slate-900">Poin Member &amp; Kode Voucher Diskon</h1>
            <p class="text-xs text-slate-500 mt-0.5">Tingkatkan repeat order pelanggan dengan poin belanja, tukar hadiah, dan kode promo WhatsApp</p>
          </div>
          <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            ${[
              { id: 'members', label: `Member (${loy.members.length})` },
              { id: 'vouchers', label: `Voucher (${loy.vouchers.length})` },
              { id: 'settings', label: 'Aturan Poin' },
            ]
              .map(
                (t) => `<button type="button" data-loy-sub="${t.id}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  TAB_STATE.loyaltySub === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">${t.label}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-white border border-slate-200 rounded-xl p-4">
            <div class="text-xs text-slate-500">Total Member Terdaftar</div>
            <div class="font-mono font-extrabold text-lg text-slate-900 tabular-nums mt-1">${loy.members.length}</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-4">
            <div class="text-xs text-slate-500">Total Poin Beredar</div>
            <div class="font-mono font-extrabold text-lg text-emerald-700 tabular-nums mt-1">${totalPoints.toLocaleString('id-ID')} poin</div>
            <div class="text-[11px] text-slate-400 mt-0.5">Senilai ${rp(totalPoints * safeNum(loy.point_value_rp, 500))}</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-4">
            <div class="text-xs text-slate-500">Voucher Aktif</div>
            <div class="font-mono font-extrabold text-lg text-cyan-700 tabular-nums mt-1">${activeVouchers.length} kode</div>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-4">
            <div class="text-xs text-slate-500">Rasio Poin Belanja</div>
            <div class="font-mono font-extrabold text-sm text-slate-900 tabular-nums mt-1">${rp(loy.rp_per_point || 10000)} = 1 poin</div>
            <div class="text-[11px] text-slate-400 mt-0.5">1 poin = ${rp(loy.point_value_rp || 500)}</div>
          </div>
        </div>

        ${
          TAB_STATE.loyaltySub === 'members'
            ? `
          <section class="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 class="font-display font-bold text-sm text-slate-900">Daftar Member Loyalitas</h2>
              ${
                !readOnly
                  ? `<button type="button" id="pt-add-member-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700">
                      <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
                      Daftar Member Baru
                    </button>`
                  : ''
              }
            </div>
            ${
              loy.members.length === 0
                ? '<div class="p-8 text-center text-xs text-slate-500">Belum ada member terdaftar. Daftarkan pelanggan loyal agar setiap belanja otomatis mengumpulkan poin.</div>'
                : `
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th class="text-left font-semibold px-4 py-2.5">Member &amp; Kode</th>
                      <th class="text-left font-semibold px-4 py-2.5">Tier</th>
                      <th class="text-right font-semibold px-4 py-2.5">Total Belanja</th>
                      <th class="text-right font-semibold px-4 py-2.5">Saldo Poin</th>
                      <th class="text-right font-semibold px-4 py-2.5">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${loy.members
                      .map((m) => {
                        const tier = getMemberTier(m.points);
                        return `
                          <tr class="hover:bg-slate-50/70">
                            <td class="px-4 py-2.5">
                              <div class="font-semibold text-slate-900">${esc(m.name)}</div>
                              <div class="text-[11px] text-slate-500 font-mono">${esc(m.code)} ${m.phone_wa ? '· ' + esc(m.phone_wa) : ''}</div>
                            </td>
                            <td class="px-4 py-2.5 ${tier.cls}">${tier.name}</td>
                            <td class="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">${rp(m.total_spent || 0)}</td>
                            <td class="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">${safeNum(m.points).toLocaleString('id-ID')} poin</td>
                            <td class="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                              ${
                                !readOnly
                                  ? `<button type="button" data-earn-member="${esc(m.id)}" class="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700">+ Poin</button>
                                     <button type="button" data-redeem-member="${esc(m.id)}" class="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100">Tukar</button>`
                                  : ''
                              }
                              <button type="button" data-wa-member="${esc(m.id)}" class="px-2.5 py-1 rounded-md border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-50">WA Promo</button>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
            }
          </section>
        `
            : TAB_STATE.loyaltySub === 'vouchers'
              ? `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section class="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <h2 class="font-display font-bold text-sm text-slate-900">Daftar Kode Voucher Diskon</h2>
                ${
                  !readOnly
                    ? `<button type="button" id="pt-add-voucher-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700">
                        <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                        Buat Voucher
                      </button>`
                    : ''
                }
              </div>
              ${
                loy.vouchers.length === 0
                  ? '<div class="p-8 text-center text-xs text-slate-500">Belum ada voucher diskon. Buat kode promo seperti HEMAT10 atau PROMO25K untuk menarik pembeli.</div>'
                  : `
                <div class="divide-y divide-slate-100">
                  ${loy.vouchers
                    .map(
                      (v) => `
                    <div class="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div class="min-w-0">
                        <div class="flex items-center gap-2">
                          <span class="font-mono font-extrabold text-sm text-slate-900">${esc(v.code)}</span>
                          <span class="text-xs font-semibold ${v.active !== false ? 'text-emerald-700' : 'text-slate-400'}">${v.active !== false ? 'Aktif' : 'Nonaktif'}</span>
                        </div>
                        <div class="text-xs text-slate-600 mt-0.5">
                          Diskon ${v.discount_type === 'percent' ? v.discount_value + '%' : rp(v.discount_value)} · Min. belanja ${rp(v.min_spend || 0)} · Terpakai ${safeNum(v.used)}/${safeNum(v.quota, 100)}
                          ${v.expires_at ? ' · s.d. ' + fmtDate(v.expires_at) : ''}
                        </div>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        ${
                          !readOnly
                            ? `<button type="button" data-toggle-voucher="${esc(v.id)}" class="px-2.5 py-1 rounded-md border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">${v.active !== false ? 'Nonaktifkan' : 'Aktifkan'}</button>
                               <button type="button" data-del-voucher="${esc(v.id)}" class="px-2.5 py-1 rounded-md border border-slate-200 text-xs font-semibold text-rose-600 hover:bg-rose-50">Hapus</button>`
                            : ''
                        }
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              `
              }
            </section>

            <!-- VOUCHER VALIDATOR / APPLY CALCULATOR FOR KASIR -->
            <section class="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 class="font-display font-bold text-sm text-slate-900">Validasi &amp; Terapkan Voucher Kasir</h2>
                <p class="text-xs text-slate-500 mt-0.5">Masukkan kode voucher dari pelanggan untuk menghitung diskon dan mengurangi kuota otomatis</p>
              </div>
              <form id="pt-apply-voucher-form" class="space-y-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Voucher</label>
                  <input type="text" name="code" required placeholder="Contoh: HEMAT10" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono uppercase" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Total Belanja Pelanggan (Rp)</label>
                  <input type="number" name="subtotal" min="0" required placeholder="150000" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono" />
                </div>
                <button type="submit" class="w-full px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">Hitung &amp; Gunakan Voucher</button>
              </form>
              <div id="pt-voucher-result" class="text-xs text-slate-500">Hasil validasi &amp; nominal bayar setelah diskon tampil di sini.</div>
            </section>
          </div>
        `
              : `
          <section class="bg-white border border-slate-200 rounded-xl p-5 max-w-lg">
            <h2 class="font-display font-bold text-sm text-slate-900 mb-3">Pengaturan Rasio Poin Loyalitas</h2>
            <form id="pt-loyalty-settings-form" class="space-y-3.5">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kelipatan Belanja untuk 1 Poin (Rp)</label>
                <input type="number" name="rp_per_point" min="100" required value="${safeNum(loy.rp_per_point, 10000)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nilai Tukar 1 Poin saat Redeem (Rp)</label>
                <input type="number" name="point_value_rp" min="10" required value="${safeNum(loy.point_value_rp, 500)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
              </div>
              ${
                !readOnly
                  ? '<button type="submit" class="px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700">Simpan Aturan Poin</button>'
                  : ''
              }
            </form>
          </section>
        `
        }
      </div>
    `;

    // Bindings
    container.querySelectorAll('[data-loy-sub]').forEach((b) => {
      b.addEventListener('click', () => {
        TAB_STATE.loyaltySub = b.getAttribute('data-loy-sub');
        renderLoyaltyView(container, tenant, { readOnly, onMutate });
        if (typeof global.refreshIcons === 'function') global.refreshIcons();
      });
    });

    const addMemBtn = container.querySelector('#pt-add-member-btn');
    if (addMemBtn && !readOnly) {
      addMemBtn.addEventListener('click', () => {
        global.UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Daftarkan Member Baru</h3>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="pt-member-form" class="p-5 space-y-3.5">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Member</label>
                <input type="text" name="name" required placeholder="Ibu Rina Wijaya" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp</label>
                <input type="tel" name="phone_wa" required placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Bonus Poin Awal (Opsional)</label>
                <input type="number" name="points" min="0" value="10" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700">Batal</button>
                <button type="submit" class="px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700">Simpan Member</button>
              </div>
            </form>
          </div>
        `);
        const mf = document.getElementById('pt-member-form');
        if (mf) {
          mf.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(mf);
            const code = 'MBR-' + String(Math.floor(1000 + Math.random() * 9000));
            global.API.updateTenant(tenant.id, (t) => {
              const p = ensurePowerToolsData(t);
              p.loyalty.members.unshift({
                id: uid('mbr'),
                code,
                name: String(fd.get('name') || '').trim(),
                phone_wa: global.normalizePhone ? global.normalizePhone(fd.get('phone_wa') || '') : String(fd.get('phone_wa') || '').trim(),
                points: Math.max(0, safeNum(fd.get('points'), 0)),
                total_spent: 0,
                joined_at: today(),
              });
              appendManualAudit(t, 'Daftar Member Loyalitas', `${fd.get('name')} (${code})`, 'Loyalitas', 'info');
            });
            global.UI.closeModal();
            global.UI.toast(`Member berhasil terdaftar dengan kode ${code}.`, 'success');
            onMutate();
          });
        }
      });
    }

    container.querySelectorAll('[data-earn-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = loy.members.find((x) => x.id === btn.getAttribute('data-earn-member'));
        if (!m) return;
        global.UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Tambah Poin — ${esc(m.name)}</h3>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="pt-earn-form" class="p-5 space-y-3.5">
              <div class="text-xs text-slate-500">Rasio aktif: ${rp(loy.rp_per_point || 10000)} = 1 poin</div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nominal Belanja Pelanggan (Rp)</label>
                <input type="number" name="spend" min="1000" required placeholder="100000" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono font-bold" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold">Batal</button>
                <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold">Tambahkan Poin</button>
              </div>
            </form>
          </div>
        `);
        const ef = document.getElementById('pt-earn-form');
        if (ef) {
          ef.addEventListener('submit', (e) => {
            e.preventDefault();
            const spend = Math.max(0, safeNum(new FormData(ef).get('spend'), 0));
            const earned = Math.floor(spend / Math.max(100, safeNum(loy.rp_per_point, 10000)));
            global.API.updateTenant(tenant.id, (t) => {
              const p = ensurePowerToolsData(t);
              const target = p.loyalty.members.find((x) => x.id === m.id);
              if (!target) return;
              target.total_spent = safeNum(target.total_spent) + spend;
              target.points = safeNum(target.points) + earned;
              p.loyalty.point_logs.unshift({ id: uid('pl'), member_id: m.id, kind: 'earn', points: earned, spend, at: nowISO() });
              appendManualAudit(t, 'Tambah Poin Member', `${target.name} +${earned} poin dari belanja ${rp(spend)}`, 'Loyalitas', 'info');
            });
            global.UI.closeModal();
            global.UI.toast(`+${earned} poin berhasil ditambahkan ke ${m.name}.`, 'success');
            onMutate();
          });
        }
      });
    });

    container.querySelectorAll('[data-redeem-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = loy.members.find((x) => x.id === btn.getAttribute('data-redeem-member'));
        if (!m) return;
        const pts = safeNum(m.points);
        if (pts <= 0) {
          global.UI.toast('Saldo poin member masih 0.', 'warning');
          return;
        }
        global.UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden my-auto">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Tukar Poin — ${esc(m.name)}</h3>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="pt-redeem-form" class="p-5 space-y-3.5">
              <div class="text-xs text-slate-600">Saldo tersedia: <strong class="font-mono text-emerald-700">${pts} poin</strong> (senilai ${rp(pts * safeNum(loy.point_value_rp, 500))})</div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Jumlah Poin Ditukar</label>
                <input type="number" name="redeem_pts" min="1" max="${pts}" required value="${Math.min(10, pts)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono font-bold" />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold">Batal</button>
                <button type="submit" class="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold">Konfirmasi Tukar</button>
              </div>
            </form>
          </div>
        `);
        const rf = document.getElementById('pt-redeem-form');
        if (rf) {
          rf.addEventListener('submit', (e) => {
            e.preventDefault();
            const rPts = Math.min(pts, Math.max(1, safeNum(new FormData(rf).get('redeem_pts'), 1)));
            const discVal = rPts * safeNum(loy.point_value_rp, 500);
            global.API.updateTenant(tenant.id, (t) => {
              const p = ensurePowerToolsData(t);
              const target = p.loyalty.members.find((x) => x.id === m.id);
              if (!target) return;
              target.points = Math.max(0, safeNum(target.points) - rPts);
              p.loyalty.point_logs.unshift({ id: uid('pl'), member_id: m.id, kind: 'redeem', points: rPts, value_rp: discVal, at: nowISO() });
              appendManualAudit(t, 'Redeem Poin Member', `${target.name} tukar ${rPts} poin (potongan ${rp(discVal)})`, 'Loyalitas', 'info');
            });
            global.UI.closeModal();
            global.UI.toast(`Berhasil tukar ${rPts} poin = potongan ${rp(discVal)}.`, 'success');
            onMutate();
          });
        }
      });
    });

    container.querySelectorAll('[data-wa-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = loy.members.find((x) => x.id === btn.getAttribute('data-wa-member'));
        if (!m) return;
        const promo = activeVouchers[0];
        global.UI.openWaModal({
          phone: m.phone_wa || '',
          recipientName: m.name,
          title: 'Kirim Info Poin & Promo Member',
          message: [
            `Halo *${m.name}* (Member *${getMemberTier(m.points).name}* — ${m.code}),`,
            `Terima kasih telah menjadi pelanggan setia *${tenant.name}*!`,
            '',
            `• Saldo Poin Anda saat ini: *${safeNum(m.points)} poin* (senilai ${rp(safeNum(m.points) * safeNum(loy.point_value_rp, 500))})`,
            promo
              ? `• Kode Voucher Spesial: *${promo.code}* (Diskon ${promo.discount_type === 'percent' ? promo.discount_value + '%' : rp(promo.discount_value)}, min. belanja ${rp(promo.min_spend || 0)})`
              : '',
            '',
            'Tunjukkan pesan ini saat transaksi berikutnya untuk menukar poin atau klaim promo!',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      });
    });

    const addVouchBtn = container.querySelector('#pt-add-voucher-btn');
    if (addVouchBtn && !readOnly) {
      addVouchBtn.addEventListener('click', () => {
        global.UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Buat Kode Voucher Diskon</h3>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form id="pt-voucher-form" class="p-5 space-y-3.5">
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Voucher</label>
                  <input type="text" name="code" required placeholder="HEMAT10" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Diskon</label>
                  <select name="discount_type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                    <option value="percent">Persen (%)</option>
                    <option value="flat">Nominal (Rp)</option>
                  </select>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nilai Diskon</label>
                  <input type="number" name="discount_value" min="1" required placeholder="10" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Min. Belanja (Rp)</label>
                  <input type="number" name="min_spend" min="0" value="50000" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Kuota Pemakaian</label>
                  <input type="number" name="quota" min="1" value="50" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Berlaku Sampai</label>
                  <input type="date" name="expires_at" value="${global.offsetDateISO ? global.offsetDateISO(30) : today()}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold">Batal</button>
                <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold">Simpan Voucher</button>
              </div>
            </form>
          </div>
        `);
        const vf = document.getElementById('pt-voucher-form');
        if (vf) {
          vf.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(vf);
            const code = String(fd.get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
            if (!code) return;
            global.API.updateTenant(tenant.id, (t) => {
              const p = ensurePowerToolsData(t);
              p.loyalty.vouchers.unshift({
                id: uid('vch'),
                code,
                discount_type: fd.get('discount_type') === 'flat' ? 'flat' : 'percent',
                discount_value: Math.max(1, safeNum(fd.get('discount_value'), 10)),
                min_spend: Math.max(0, safeNum(fd.get('min_spend'), 0)),
                quota: Math.max(1, safeNum(fd.get('quota'), 50)),
                used: 0,
                expires_at: String(fd.get('expires_at') || ''),
                active: true,
              });
              appendManualAudit(t, 'Buat Voucher Diskon', `Kode ${code}`, 'Loyalitas', 'info');
            });
            global.UI.closeModal();
            global.UI.toast(`Voucher ${code} berhasil dibuat.`, 'success');
            onMutate();
          });
        }
      });
    }

    container.querySelectorAll('[data-toggle-voucher]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-toggle-voucher');
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          const v = p.loyalty.vouchers.find((x) => x.id === id);
          if (v) v.active = v.active === false;
        });
        onMutate();
      });
    });

    container.querySelectorAll('[data-del-voucher]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-del-voucher');
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          p.loyalty.vouchers = p.loyalty.vouchers.filter((x) => x.id !== id);
        });
        onMutate();
      });
    });

    const applyForm = container.querySelector('#pt-apply-voucher-form');
    const applyRes = container.querySelector('#pt-voucher-result');
    if (applyForm && applyRes) {
      applyForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(applyForm);
        const code = String(fd.get('code') || '').trim().toUpperCase();
        const sub = Math.max(0, safeNum(fd.get('subtotal'), 0));
        const v = loy.vouchers.find((x) => String(x.code || '').toUpperCase() === code);
        if (!v) {
          applyRes.innerHTML = `<div class="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">Kode voucher <strong>${esc(code)}</strong> tidak ditemukan.</div>`;
          return;
        }
        if (v.active === false) {
          applyRes.innerHTML = `<div class="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-medium">Voucher <strong>${esc(code)}</strong> sedang nonaktif.</div>`;
          return;
        }
        if (v.expires_at && v.expires_at < today()) {
          applyRes.innerHTML = `<div class="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">Voucher <strong>${esc(code)}</strong> sudah kedaluwarsa (${fmtDate(v.expires_at)}).</div>`;
          return;
        }
        if (safeNum(v.used) >= safeNum(v.quota, 1)) {
          applyRes.innerHTML = `<div class="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">Kuota voucher <strong>${esc(code)}</strong> sudah habis.</div>`;
          return;
        }
        if (sub < safeNum(v.min_spend, 0)) {
          applyRes.innerHTML = `<div class="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-medium">Minimal belanja untuk voucher ini adalah <strong>${rp(v.min_spend)}</strong>.</div>`;
          return;
        }
        const disc = v.discount_type === 'percent' ? Math.round((sub * Math.min(100, safeNum(v.discount_value))) / 100) : Math.min(sub, safeNum(v.discount_value));
        const finalPay = Math.max(0, sub - disc);
        if (!readOnly) {
          global.API.updateTenant(tenant.id, (t) => {
            const p = ensurePowerToolsData(t);
            const target = p.loyalty.vouchers.find((x) => x.id === v.id);
            if (target) target.used = safeNum(target.used) + 1;
            appendManualAudit(t, 'Pemakaian Voucher Diskon', `Kode ${v.code} · Diskon ${rp(disc)} dari ${rp(sub)}`, 'Loyalitas', 'info');
          });
        }
        applyRes.innerHTML = `
          <div class="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
            <div class="font-bold text-emerald-800">Voucher ${esc(v.code)} Valid &amp; Diterapkan!</div>
            <div class="flex justify-between"><span>Subtotal</span><span class="font-mono">${rp(sub)}</span></div>
            <div class="flex justify-between"><span>Potongan Diskon</span><span class="font-mono font-bold text-emerald-700">-${rp(disc)}</span></div>
            <div class="flex justify-between border-t border-emerald-200 pt-1 font-bold text-sm"><span>Total Bayar</span><span class="font-mono">${rp(finalPay)}</span></div>
          </div>
        `;
        if (global.UI) global.UI.toast(`Voucher ${v.code} diterapkan (-${rp(disc)}).`, 'success');
      });
    }

    const loySetForm = container.querySelector('#pt-loyalty-settings-form');
    if (loySetForm && !readOnly) {
      loySetForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(loySetForm);
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          p.loyalty.rp_per_point = Math.max(100, safeNum(fd.get('rp_per_point'), 10000));
          p.loyalty.point_value_rp = Math.max(10, safeNum(fd.get('point_value_rp'), 500));
        });
        global.UI.toast('Aturan poin loyalitas disimpan.', 'success');
        onMutate();
      });
    }
  }

  /* --------------------------------------------------------------------------
     TAB 4: EXPORT/IMPORT EXCEL & CSV + SCANNER BARCODE/QR + AUDIT TRAIL STAF
     -------------------------------------------------------------------------- */
  function renderExcelScanAuditView(container, tenant, { readOnly, onMutate, onNavigate }) {
    const pt = ensurePowerToolsData(tenant);
    const datasets = discoverTenantDatasets(tenant);
    if (!datasets.some((d) => d.key === TAB_STATE.selectedDataset) && datasets.length > 0) {
      TAB_STATE.selectedDataset = datasets[0].key;
    }
    const activeDs = datasets.find((d) => d.key === TAB_STATE.selectedDataset) || datasets[0];

    const logs = Array.isArray(tenant.audit_logs) ? tenant.audit_logs : [];
    const todayPrefix = today();
    const todayLogs = logs.filter((l) => String(l.at || '').startsWith(todayPrefix)).length;
    const highLogs = logs.filter((l) => l.severity === 'high').length;
    const aq = TAB_STATE.auditSearch.trim().toLowerCase();
    const filteredLogs = logs.filter((l) => {
      if (TAB_STATE.auditSeverity === 'high' && l.severity !== 'high') return false;
      if (TAB_STATE.auditSeverity === 'keuangan' && String(l.category || '').toLowerCase() !== 'keuangan') return false;
      if (aq && !`${l.action} ${l.detail} ${l.actor} ${l.category}`.toLowerCase().includes(aq)) return false;
      return true;
    });

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="font-display font-bold text-xl text-slate-900">Excel Export/Import, Scanner &amp; Audit Trail</h1>
            <p class="text-xs text-slate-500 mt-0.5">Unduh laporan ke Excel, impor data massal dari CSV/Spreadsheet, pindai barcode kamera, dan pantau aktivitas staf</p>
          </div>
          <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            ${[
              { id: 'excel', label: 'Excel & Import' },
              { id: 'scanner', label: 'Scanner QR/Barcode' },
              { id: 'audit', label: `Audit Staf (${logs.length})` },
            ]
              .map(
                (t) => `<button type="button" data-tools-sub="${t.id}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  TAB_STATE.toolsSub === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }">${t.label}</button>`
              )
              .join('')}
          </div>
        </div>

        ${
          TAB_STATE.toolsSub === 'excel'
            ? `
          <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <!-- EXPORT ALL DATASETS -->
            <section class="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-5 py-4 border-b border-slate-200">
                <h2 class="font-display font-bold text-sm text-slate-900">Export Data ke Excel (.xls) &amp; CSV</h2>
                <p class="text-xs text-slate-500 mt-0.5">Otomatis mendeteksi seluruh tabel data pada aplikasi ${esc(tenant.name)}</p>
              </div>
              <div class="divide-y divide-slate-100">
                ${datasets
                  .map(
                    (ds) => `
                  <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50/70">
                    <div class="min-w-0">
                      <div class="text-xs font-bold text-slate-900 truncate">${esc(ds.label)}</div>
                      <div class="text-[11px] text-slate-500 font-mono tabular-nums">${ds.count} baris data</div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button type="button" data-exp-xls="${esc(ds.key)}" class="px-2.5 py-1.5 rounded-md bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 whitespace-nowrap">Excel .xls</button>
                      <button type="button" data-exp-csv="${esc(ds.key)}" class="px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 whitespace-nowrap">CSV</button>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </section>

            <!-- MASS IMPORT CSV / PASTE EXCEL -->
            <section class="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 class="font-display font-bold text-sm text-slate-900">Import Data Massal (CSV / Tempel dari Excel)</h2>
                <p class="text-xs text-slate-500 mt-0.5">Pindahkan ribuan data produk, siswa, pelanggan, atau kas sekaligus tanpa ketik satu per satu</p>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div class="sm:col-span-8">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Target Tabel Tujuan</label>
                  <select id="pt-import-target" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold">
                    ${datasets
                      .filter((d) => d.key !== 'audit_logs' && d.key !== 'pt_shifts')
                      .map((d) => `<option value="${esc(d.key)}" ${d.key === activeDs.key ? 'selected' : ''}>${esc(d.label)} (${d.count} data)</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="sm:col-span-4">
                  <button type="button" id="pt-dl-template-btn" class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">Unduh Template</button>
                </div>
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Unggah File CSV</label>
                <input type="file" id="pt-import-file" accept=".csv,.tsv,.txt" class="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-slate-800" />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Atau Tempel (Paste) Langsung Baris dari Excel / Google Sheets</label>
                <textarea id="pt-import-text" rows="5" placeholder="name,price,stock&#10;Kopi Arabika 250g,65000,25&#10;Teh Hijau Premium,35000,40" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"></textarea>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="pt-preview-import-btn" class="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50">Pratinjau Data</button>
                ${
                  !readOnly
                    ? `<button type="button" id="pt-exec-import-btn" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">Import Sekarang</button>`
                    : '<span class="text-xs text-slate-500">Mode pantau tidak dapat mengimpor data.</span>'
                }
              </div>

              <div id="pt-import-preview-box">
                ${
                  TAB_STATE.importPreview
                    ? `
                  <div class="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-2">
                    <div class="font-bold text-emerald-900">Terdeteksi ${TAB_STATE.importPreview.rows.length} baris valid (${TAB_STATE.importPreview.headers.length} kolom: ${esc(TAB_STATE.importPreview.headers.join(', '))})</div>
                    <div class="overflow-x-auto max-h-40 bg-white rounded border border-emerald-200">
                      <table class="w-full text-[11px]">
                        <thead class="bg-slate-50"><tr>${TAB_STATE.importPreview.headers.slice(0, 6).map((h) => `<th class="px-2 py-1 text-left font-semibold">${esc(h)}</th>`).join('')}</tr></thead>
                        <tbody class="divide-y divide-slate-100">${TAB_STATE.importPreview.rows
                          .slice(0, 5)
                          .map((r) => `<tr>${TAB_STATE.importPreview.headers.slice(0, 6).map((h) => `<td class="px-2 py-1 truncate max-w-[120px]">${esc(r[h])}</td>`).join('')}</tr>`)
                          .join('')}</tbody>
                      </table>
                    </div>
                  </div>
                `
                    : ''
                }
              </div>
            </section>
          </div>
        `
            : TAB_STATE.toolsSub === 'scanner'
              ? `
          <section class="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">Scanner Barcode &amp; QR Kamera HP</h2>
                <p class="text-xs text-slate-500 mt-0.5">Pindai barcode produk, QR nota/order, kode member, atau kode voucher langsung dari kamera perangkat</p>
              </div>
              <button type="button" id="pt-launch-scanner-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                <i data-lucide="scan-line" class="w-4 h-4"></i>
                Buka Kamera Scanner
              </button>
            </div>

            <div class="border-t border-slate-200 pt-4">
              <div class="text-xs font-bold text-slate-800 mb-2.5">Riwayat Pemindaian Terakhir (${pt.scan_history.length})</div>
              ${
                pt.scan_history.length === 0
                  ? '<div class="text-xs text-slate-500 py-4">Belum ada riwayat pemindaian. Klik "Buka Kamera Scanner" atau tombol "Scan" di header atas.</div>'
                  : `
                <div class="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  ${pt.scan_history
                    .slice(0, 15)
                    .map(
                      (s) => `
                    <div class="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div class="min-w-0">
                        <span class="font-mono font-bold text-slate-900">${esc(s.code)}</span>
                        <span class="text-slate-400 mx-1.5">·</span>
                        <span class="${s.matched > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-500'}">${s.matched} hasil cocok</span>
                      </div>
                      <span class="text-[11px] text-slate-400 font-mono shrink-0">${esc(fmtDateTime(s.at))}</span>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              `
              }
            </div>
          </section>
        `
              : `
          <div class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div class="bg-white border border-slate-200 rounded-xl p-4">
                <div class="text-xs text-slate-500">Total Log Tercatat</div>
                <div class="font-mono font-extrabold text-lg text-slate-900 tabular-nums mt-1">${logs.length}</div>
              </div>
              <div class="bg-white border border-slate-200 rounded-xl p-4">
                <div class="text-xs text-slate-500">Aktivitas Hari Ini</div>
                <div class="font-mono font-extrabold text-lg text-emerald-700 tabular-nums mt-1">${todayLogs}</div>
              </div>
              <div class="bg-white border border-slate-200 rounded-xl p-4">
                <div class="text-xs text-slate-500">Aksi Sensitif (Hapus / Pengaturan)</div>
                <div class="font-mono font-extrabold text-lg ${highLogs > 0 ? 'text-rose-700' : 'text-slate-900'} tabular-nums mt-1">${highLogs}</div>
              </div>
            </div>

            <section class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div class="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                  ${[
                    { id: 'all', label: 'Semua' },
                    { id: 'high', label: 'Sensitif / Hapus' },
                    { id: 'keuangan', label: 'Keuangan' },
                  ]
                    .map(
                      (f) => `<button type="button" data-audit-sev="${f.id}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        TAB_STATE.auditSeverity === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }">${f.label}</button>`
                    )
                    .join('')}
                </div>
                <div class="flex items-center gap-2 w-full sm:w-auto">
                  <input type="search" id="pt-audit-search" value="${esc(TAB_STATE.auditSearch)}" placeholder="Cari aksi atau nama staf..." class="flex-1 sm:w-60 px-3 py-1.5 rounded-lg border border-slate-200 text-xs" />
                  <button type="button" id="pt-export-audit-btn" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap">Export Excel</button>
                </div>
              </div>

              ${
                filteredLogs.length === 0
                  ? '<div class="p-8 text-center text-xs text-slate-500">Belum ada aktivitas staf tercatat. Setiap penambahan, perubahan, atau penghapusan data akan otomatis direkam di sini.</div>'
                  : `
                <div class="overflow-x-auto">
                  <table class="w-full text-xs">
                    <thead class="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th class="text-left font-semibold px-4 py-2.5">Waktu</th>
                        <th class="text-left font-semibold px-4 py-2.5">Staf / Pelaku</th>
                        <th class="text-left font-semibold px-4 py-2.5">Aksi &amp; Rincian</th>
                        <th class="text-left font-semibold px-4 py-2.5">Tingkat</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${filteredLogs
                        .slice(0, 100)
                        .map((l) => {
                          const sevCls = l.severity === 'high' ? 'text-rose-700 font-bold' : l.severity === 'medium' ? 'text-amber-700 font-semibold' : 'text-slate-500';
                          const sevLbl = l.severity === 'high' ? 'Sensitif' : l.severity === 'medium' ? 'Perubahan' : 'Normal';
                          return `
                            <tr class="hover:bg-slate-50/70">
                              <td class="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">${esc(fmtDateTime(l.at))}</td>
                              <td class="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">${esc(l.actor || 'Staf')}</td>
                              <td class="px-4 py-2.5">
                                <div class="font-semibold text-slate-900">${esc(l.action)}</div>
                                ${l.detail ? `<div class="text-[11px] text-slate-500">${esc(l.detail)}</div>` : ''}
                              </td>
                              <td class="px-4 py-2.5 whitespace-nowrap ${sevCls}">${sevLbl} · ${esc(l.category || 'Umum')}</td>
                            </tr>
                          `;
                        })
                        .join('')}
                    </tbody>
                  </table>
                </div>
              `
              }
            </section>
          </div>
        `
        }
      </div>
    `;

    // Bindings
    container.querySelectorAll('[data-tools-sub]').forEach((b) => {
      b.addEventListener('click', () => {
        TAB_STATE.toolsSub = b.getAttribute('data-tools-sub');
        renderExcelScanAuditView(container, tenant, { readOnly, onMutate, onNavigate });
        if (typeof global.refreshIcons === 'function') global.refreshIcons();
      });
    });

    container.querySelectorAll('[data-exp-xls]').forEach((b) => {
      b.addEventListener('click', () => {
        const ds = datasets.find((d) => d.key === b.getAttribute('data-exp-xls'));
        if (!ds) return;
        exportDatasetExcel(`${ds.key}-${tenant.subdomain}`, `${ds.label} — ${tenant.name}`, ds.rows);
        global.UI.toast(`File Excel ${ds.label} berhasil diunduh.`, 'success');
      });
    });

    container.querySelectorAll('[data-exp-csv]').forEach((b) => {
      b.addEventListener('click', () => {
        const ds = datasets.find((d) => d.key === b.getAttribute('data-exp-csv'));
        if (!ds) return;
        exportDatasetCsv(`${ds.key}-${tenant.subdomain}`, ds.rows);
        global.UI.toast(`File CSV ${ds.label} berhasil diunduh.`, 'success');
      });
    });

    const targetSelect = container.querySelector('#pt-import-target');
    if (targetSelect) {
      targetSelect.addEventListener('change', () => {
        TAB_STATE.selectedDataset = targetSelect.value;
      });
    }

    const tplBtn = container.querySelector('#pt-dl-template-btn');
    if (tplBtn) {
      tplBtn.addEventListener('click', () => {
        const key = targetSelect ? targetSelect.value : activeDs.key;
        const ds = datasets.find((d) => d.key === key) || activeDs;
        const sample = ds.rows.length > 0 ? ds.rows.slice(0, 2) : [{ id: 'contoh-1', name: 'Contoh Data', amount: 50000, date: today(), note: 'Catatan' }];
        exportDatasetCsv(`template-${ds.key}`, sample);
        global.UI.toast(`Template CSV ${ds.label} diunduh.`, 'success');
      });
    }

    const fileInput = container.querySelector('#pt-import-file');
    const textInput = container.querySelector('#pt-import-text');
    if (fileInput && textInput) {
      fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          textInput.value = String(reader.result || '');
          TAB_STATE.importPreview = parseTabularText(textInput.value);
          renderExcelScanAuditView(container, tenant, { readOnly, onMutate, onNavigate });
          const nextTa = container.querySelector('#pt-import-text');
          if (nextTa) nextTa.value = String(reader.result || '');
          if (typeof global.refreshIcons === 'function') global.refreshIcons();
        };
        reader.readAsText(file);
      });
    }

    const previewBtn = container.querySelector('#pt-preview-import-btn');
    if (previewBtn && textInput) {
      previewBtn.addEventListener('click', () => {
        const raw = textInput.value;
        const parsed = parseTabularText(raw);
        if (!parsed.rows.length) {
          global.UI.toast('Minimal diperlukan 1 baris header dan 1 baris data.', 'warning');
          return;
        }
        TAB_STATE.importPreview = parsed;
        renderExcelScanAuditView(container, tenant, { readOnly, onMutate, onNavigate });
        const nextTa = container.querySelector('#pt-import-text');
        if (nextTa) nextTa.value = raw;
        if (typeof global.refreshIcons === 'function') global.refreshIcons();
      });
    }

    const execImportBtn = container.querySelector('#pt-exec-import-btn');
    if (execImportBtn && !readOnly) {
      execImportBtn.addEventListener('click', () => {
        const raw = textInput ? textInput.value : '';
        const parsed = raw.trim() ? parseTabularText(raw) : TAB_STATE.importPreview;
        if (!parsed || !parsed.rows || parsed.rows.length === 0) {
          global.UI.toast('Tempel data atau unggah file CSV terlebih dahulu.', 'warning');
          return;
        }
        const key = targetSelect ? targetSelect.value : activeDs.key;
        const ds = datasets.find((d) => d.key === key) || activeDs;
        global.API.updateTenant(tenant.id, (t) => {
          const p = ensurePowerToolsData(t);
          if (ds.targetPath === 'powertools.debts') {
            p.debts.unshift(...parsed.rows);
          } else if (ds.targetPath === 'powertools.loyalty.members') {
            p.loyalty.members.unshift(...parsed.rows);
          } else if (ds.targetPath === 'powertools.loyalty.vouchers') {
            p.loyalty.vouchers.unshift(...parsed.rows);
          } else {
            if (!Array.isArray(t.data[ds.targetPath])) t.data[ds.targetPath] = [];
            t.data[ds.targetPath].unshift(...parsed.rows);
          }
          appendManualAudit(t, 'Import Massal CSV/Excel', `Berhasil impor ${parsed.rows.length} baris ke ${ds.label}`, 'Import', 'medium');
        });
        TAB_STATE.importPreview = null;
        global.UI.toast(`${parsed.rows.length} baris berhasil diimpor ke ${ds.label}.`, 'success');
        onMutate();
      });
    }

    const launchScanBtn = container.querySelector('#pt-launch-scanner-btn');
    if (launchScanBtn) {
      launchScanBtn.addEventListener('click', () => {
        openScannerModal(tenant, { onNavigate });
      });
    }

    container.querySelectorAll('[data-audit-sev]').forEach((b) => {
      b.addEventListener('click', () => {
        TAB_STATE.auditSeverity = b.getAttribute('data-audit-sev');
        renderExcelScanAuditView(container, tenant, { readOnly, onMutate, onNavigate });
        if (typeof global.refreshIcons === 'function') global.refreshIcons();
      });
    });

    const auditSearch = container.querySelector('#pt-audit-search');
    if (auditSearch) {
      auditSearch.addEventListener('input', () => {
        TAB_STATE.auditSearch = auditSearch.value;
        renderExcelScanAuditView(container, tenant, { readOnly, onMutate, onNavigate });
        const refocused = container.querySelector('#pt-audit-search');
        if (refocused) {
          refocused.focus();
          refocused.setSelectionRange(refocused.value.length, refocused.value.length);
        }
      });
    }

    const expAuditBtn = container.querySelector('#pt-export-audit-btn');
    if (expAuditBtn) {
      expAuditBtn.addEventListener('click', () => {
        exportDatasetExcel(`audit-trail-${tenant.subdomain}`, `Audit Trail Staf — ${tenant.name}`, filteredLogs);
        global.UI.toast('Log audit staf berhasil diekspor ke Excel.', 'success');
      });
    }
  }

  /* ==========================================================================
     8. CATATAN PEMBARUAN BULANAN (VERSI, FITUR BARU & PERBAIKAN BUG)
     ========================================================================== */
  const LAST_READ_RELEASE_KEY = 'mdigi_last_read_release_v1';

  function getReleaseNotesSafe() {
    if (global.API && typeof global.API.getReleaseNotes === 'function') {
      return global.API.getReleaseNotes();
    }
    return (global.BUKAS_CONFIG && global.BUKAS_CONFIG.defaultReleaseNotes) || [];
  }

  function getLatestVersionSafe() {
    if (global.API && typeof global.API.getLatestVersion === 'function') {
      return global.API.getLatestVersion();
    }
    return (global.BUKAS_CONFIG && global.BUKAS_CONFIG.appVersion) || 'v2.8.0';
  }

  let lastReadReleaseVersion = '';

  function hasUnreadRelease() {
    try {
      const latest = getLatestVersionSafe();
      return Boolean(latest && lastReadReleaseVersion !== latest);
    } catch (e) {
      return false;
    }
  }

  function markReleaseAsRead() {
    try {
      lastReadReleaseVersion = getLatestVersionSafe();
    } catch (e) {}
  }

  function openChangelogModal(opts) {
    const o = opts || {};
    const isStandalone = Boolean(o.isStandalone);
    const tenant = o.tenant || null;
    const notes = getReleaseNotesSafe();
    const latestVer = getLatestVersionSafe();
    const platform = (global.API && global.API.getPlatformConfig && global.API.getPlatformConfig()) || {};
    const ownerWa = platform.owner_wa || (global.BUKAS_CONFIG && global.BUKAS_CONFIG.ownerWa) || '6285946000019';
    const ownerName = platform.owner_name || (global.BUKAS_CONFIG && global.BUKAS_CONFIG.ownerName) || 'Admin mdigi.my.id';
    markReleaseAsRead();

    let activeFilter = 'all'; // 'all' | 'features' | 'bugs'

    const closeChangelog = () => {
      const el = document.getElementById('mdigi-changelog-overlay');
      if (el) el.remove();
    };
    closeChangelog();

    const overlay = document.createElement('div');
    overlay.id = 'mdigi-changelog-overlay';
    overlay.className = 'fixed inset-0 z-[74] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto';

    const renderBody = () => {
      const policyBanner = isStandalone
        ? `
          <div class="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="space-y-1">
              <div class="text-xs font-bold text-amber-950">Lisensi Standalone (Beli Putus) — Versi Tetap</div>
              <p class="text-xs text-amber-900 leading-relaxed">
                Paket Standalone menggunakan versi saat pembelian dan <strong>tidak termasuk update fitur &amp; perbaikan bug bulanan otomatis</strong>. Pembaruan rutin setiap bulan tersedia eksklusif untuk <strong>Member Langganan Aktif</strong>.
              </p>
            </div>
            <button type="button" id="pt-changelog-upgrade-btn" class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0">
              <i data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-400"></i>
              Upgrade Langganan
            </button>
          </div>
        `
        : `
          <div class="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="space-y-0.5">
              <div class="text-xs font-bold text-emerald-950">Update Bulanan Aktif · Eksklusif Member Langganan</div>
              <p class="text-xs text-emerald-800 leading-relaxed">
                Aplikasi Anda selalu otomatis mendapatkan fitur baru &amp; perbaikan bug setiap bulan tanpa biaya tambahan selama langganan aktif.
              </p>
            </div>
            <span class="font-mono text-xs font-extrabold text-emerald-800 whitespace-nowrap shrink-0">Versi ${esc(latestVer)}</span>
          </div>
        `;

      const entriesHtml = notes.length === 0
        ? '<div class="py-10 text-center text-xs text-slate-500">Belum ada catatan rilis yang dipublikasikan.</div>'
        : notes
            .map((rel, idx) => {
              const feats = Array.isArray(rel.new_features) ? rel.new_features.filter(Boolean) : [];
              const bugs = Array.isArray(rel.bug_fixes) ? rel.bug_fixes.filter(Boolean) : [];
              const showFeats = (activeFilter === 'all' || activeFilter === 'features') && feats.length > 0;
              const showBugs = (activeFilter === 'all' || activeFilter === 'bugs') && bugs.length > 0;
              if (!showFeats && !showBugs) return '';
              return `
                <article class="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div class="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2 text-xs">
                        <span class="font-mono font-extrabold text-slate-900">${esc(rel.version || 'v1.0.0')}</span>
                        <span class="text-slate-300">·</span>
                        <span class="text-slate-500">${esc(fmtDate(rel.date))}</span>
                        <span class="text-slate-300">·</span>
                        <span class="text-slate-600 font-medium">${esc(rel.scope || 'Semua 28 Aplikasi')}</span>
                        ${idx === 0 ? '<span class="text-slate-300">·</span><span class="font-bold text-emerald-700">Rilis Terbaru</span>' : ''}
                      </div>
                      <h4 class="font-display font-bold text-sm text-slate-900 mt-1">${esc(rel.title || 'Pembaruan Bulanan')}</h4>
                    </div>
                  </div>
                  <div class="p-4 space-y-4">
                    ${
                      showFeats
                        ? `
                      <div>
                        <div class="text-xs font-bold text-emerald-800 mb-2 flex items-center gap-1.5">
                          <i data-lucide="plus-circle" class="w-3.5 h-3.5 text-emerald-600"></i>
                          Fitur Baru (${feats.length})
                        </div>
                        <ul class="space-y-1.5 text-xs text-slate-700 leading-relaxed list-disc pl-5">
                          ${feats.map((f) => `<li>${esc(f)}</li>`).join('')}
                        </ul>
                      </div>
                    `
                        : ''
                    }
                    ${
                      showBugs
                        ? `
                      <div>
                        <div class="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                          <i data-lucide="wrench" class="w-3.5 h-3.5 text-amber-600"></i>
                          Perbaikan Bug &amp; Stabilitas (${bugs.length})
                        </div>
                        <ul class="space-y-1.5 text-xs text-slate-600 leading-relaxed list-disc pl-5">
                          ${bugs.map((b) => `<li>${esc(b)}</li>`).join('')}
                        </ul>
                      </div>
                    `
                        : ''
                    }
                  </div>
                </article>
              `;
            })
            .filter(Boolean)
            .join('');

      overlay.innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-auto flex flex-col max-h-[88vh]">
          <div class="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
            <div>
              <div class="text-xs text-slate-500">Pembaruan Bulanan · Seluruh 28 Aplikasi mdigi.my.id</div>
              <h3 class="font-display font-extrabold text-base sm:text-lg text-slate-900 mt-0.5">Info Versi, Fitur Baru &amp; Perbaikan Bug</h3>
            </div>
            <button type="button" id="pt-changelog-close-x" class="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div class="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
              ${[
                { id: 'all', label: 'Semua Update' },
                { id: 'features', label: 'Fitur Baru' },
                { id: 'bugs', label: 'Perbaikan Bug' },
              ]
                .map(
                  (f) => `<button type="button" data-cl-filter="${f.id}" class="px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }">${f.label}</button>`
                )
                .join('')}
            </div>
            <span class="text-xs text-slate-500 font-mono">Versi Aktif: <strong class="text-slate-900">${esc(latestVer)}</strong> · ${notes.length} rilis</span>
          </div>

          <div class="p-5 overflow-y-auto flex-1 space-y-4">
            ${policyBanner}
            ${entriesHtml || '<div class="py-8 text-center text-xs text-slate-500">Tidak ada catatan pada filter ini.</div>'}
          </div>

          <div class="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span class="text-[11px] text-slate-500">Update fitur &amp; perbaikan bug dirilis rutin setiap bulan khusus member langganan aktif.</span>
            <button type="button" id="pt-changelog-close-btn" class="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors">Tutup</button>
          </div>
        </div>
      `;

      overlay.querySelectorAll('[data-cl-filter]').forEach((b) => {
        b.addEventListener('click', () => {
          activeFilter = b.getAttribute('data-cl-filter') || 'all';
          renderBody();
        });
      });
      const cx = overlay.querySelector('#pt-changelog-close-x');
      if (cx) cx.addEventListener('click', closeChangelog);
      const cb = overlay.querySelector('#pt-changelog-close-btn');
      if (cb) cb.addEventListener('click', closeChangelog);
      const upBtn = overlay.querySelector('#pt-changelog-upgrade-btn');
      if (upBtn) {
        upBtn.addEventListener('click', () => {
          closeChangelog();
          if (global.UI && typeof global.UI.openWaModal === 'function') {
            global.UI.openWaModal({
              phone: ownerWa,
              recipientName: ownerName,
              title: 'Upgrade ke Langganan Bulanan (Akses Update Tiap Bulan)',
              message: `Halo *${ownerName}*, saya pengguna lisensi Standalone${tenant ? ' (' + tenant.name + ')' : ''} dan ingin beralih/berlangganan bulanan agar selalu mendapatkan update fitur baru & perbaikan bug (${latestVer}) setiap bulan.`,
            });
          }
        });
      }
      if (typeof global.refreshIcons === 'function') global.refreshIcons();
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeChangelog();
    });
    document.body.appendChild(overlay);
    renderBody();
    if (typeof o.onAfterOpen === 'function') o.onAfterOpen();
  }

  global.AppPowerTools = {
    BluetoothPrinter,
    ensurePowerToolsData,
    recordAutoAudit,
    appendManualAudit,
    getProNavItems,
    isProTab,
    renderProView,
    openScannerModal,
    exportDatasetCsv,
    exportDatasetExcel,
    searchTenantByCode,
    openChangelogModal,
    hasUnreadRelease,
    getLatestVersion: getLatestVersionSafe,
    getReleaseNotes: getReleaseNotesSafe,
  };
})(window);
