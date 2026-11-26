/* ==========================================================================
   bukas.id — config.js
   Konfigurasi Platform, Seed Data 4 Tenant, API CRUD (localStorage),
   Engine QRIS Dinamis (CRC16-CCITT + jsQR), Canvas Logo Resizer,
   Global Modals (WA Preview, Print Preview 58mm/A5/A4, QRIS Dinamis),
   serta Modul Bersama: Arus Kas (BKU) & Pengaturan Tenant.
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'bukas_id_saas_db_v1';

  // Sample valid EMVCo static QRIS payload (merchant generic Indonesia) for instant testing
  const SAMPLE_STATIC_QRIS_OWNER =
    '00020101021126610014COM.GO-JEK.WWW01189360091430000123450210G0000123450303UMI51440014ID.CO.QRIS.WWW0215ID10230001122330303UMI5204599953033605802ID5911MDIGI MY ID6007JAKARTA61051219062070703A016304';

  const SAMPLE_STATIC_QRIS_SEKOLAH =
    '00020101021126610014COM.GO-JEK.WWW01189360091430000881010210G0000881010303UMI51440014ID.CO.QRIS.WWW0215ID10230008811010303UMI5204829953033605802ID5914SDIT AL HIKMAH6006BEKASI61051711162070703A016304';

  const SAMPLE_STATIC_QRIS_PERCETAKAN =
    '00020101021126610014COM.GO-JEK.WWW01189360091430000772020210G0000772020303UMI51440014ID.CO.QRIS.WWW0215ID10230007722020303UMI5204274153033605802ID5916BINTANG PRINTING6007BANDUNG61054011562070703A016304';

  const SAMPLE_STATIC_QRIS_TOKO =
    '00020101021126610014COM.GO-JEK.WWW01189360091430000663030210G0000663030303UMI51440014ID.CO.QRIS.WWW0215ID10230006633030303UMI5204541153033605802ID5914SEMBAKO BERKAH6005DEPOK61051641162070703A016304';

  const SAMPLE_STATIC_QRIS_LAUNDRY =
    '00020101021126610014COM.GO-JEK.WWW01189360091430000554040210G0000554040303UMI51440014ID.CO.QRIS.WWW0215ID10230005544040303UMI5204721053033605802ID5920BERSIH KILAT LAUNDRY6009TANGERANG61051511162070703A016304';

  const SAMPLE_STATIC_QRIS_APOTEK =
    '00020101021126610014COM.GO-JEK.WWW01189360091430000445050210G0000445050303UMI51440014ID.CO.QRIS.WWW0215ID10230004455050303UMI5204591253033605802ID5920APOTEK SEHAT SENTOSA6005BOGOR61051611162070703A016304';

  const SAMPLE_STATIC_QRIS_KLINIK =
    '00020101021126610014COM.GO-JEK.WWW01189360091430000336060210G0000336060303UMI51440014ID.CO.QRIS.WWW0215ID10230003366060303UMI5204801153033605802ID5918KLINIK BUNDA SEHAT6008SEMARANG61055011162070703A016304';

  const SAMPLE_STATIC_QRIS_BENGKEL =
    '00020101021126610014COM.GO-JEK.WWW01189360091430000227070210G0000227070303UMI51440014ID.CO.QRIS.WWW0215ID10230002277070303UMI5204753853033605802ID5917BENGKEL MAJU JAYA6008SURABAYA61056011162070703A016304';

  // Helper date generators relative to today so demo statuses always match requirements
  function offsetDateISO(daysDelta) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + daysDelta);
    return d.toISOString().slice(0, 10);
  }

  function todayISO() {
    return offsetDateISO(0);
  }

  function currentMonthISO() {
    return todayISO().slice(0, 7);
  }

  /* ========================================================================
     1. QRIS DYNAMIC ENGINE (EMVCo CRC16-CCITT + jsQR Browser Reader)
     ======================================================================== */
  const QRISUtil = {
    crc16ccitt(str) {
      let crc = 0xffff;
      for (let i = 0; i < str.length; i++) {
        crc ^= str.charCodeAt(i) << 8;
        for (let j = 0; j < 8; j++) {
          if ((crc & 0x8000) !== 0) {
            crc = ((crc << 1) ^ 0x1021) & 0xffff;
          } else {
            crc = (crc << 1) & 0xffff;
          }
        }
      }
      return crc.toString(16).toUpperCase().padStart(4, '0');
    },

    finalizeStatic(raw) {
      const clean = String(raw || '').trim();
      if (!clean) return '';
      // Ensure valid 4-char CRC if ends with 6304
      if (clean.endsWith('6304')) {
        return clean + this.crc16ccitt(clean);
      }
      const idx63 = clean.lastIndexOf('6304');
      if (idx63 > -1 && clean.length === idx63 + 8) {
        return clean;
      }
      return clean;
    },

    /**
     * Parses top-level EMVCo TLV elements safely without regex collisions
     * (prevents MCC 5411 or sub-tags containing "54..." from colliding with Tag 54).
     */
    parseTopLevelTLV(qrisStr) {
      const tags = [];
      let i = 0;
      const lenTotal = qrisStr.length;
      while (i < lenTotal) {
        if (i + 4 > lenTotal) return null;
        const tag = qrisStr.slice(i, i + 2);
        const lenStr = qrisStr.slice(i + 2, i + 4);
        if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) return null;
        const len = parseInt(lenStr, 10);
        // Allow trailing bare "6304" without 4-char checksum yet
        if (tag === '63' && i + 4 === lenTotal) {
          tags.push({ tag: '63', value: '' });
          i = lenTotal;
          break;
        }
        if (i + 4 + len > lenTotal) return null;
        const value = qrisStr.slice(i + 4, i + 4 + len);
        tags.push({ tag, value });
        i += 4 + len;
      }
      return tags;
    },

    /**
     * Converts static QRIS string into Dynamic QRIS with exact Rupiah amount
     * Steps (strict EMVCo TLV):
     * 1) Parse top-level TLV tags and drop old Tag 63 (CRC) & Tag 54 (Amount)
     * 2) Switch Tag 01 (Point of Initiation Method) to '12' (Dynamic)
     * 3) Insert Tag 54 (integer Rupiah amount) right before Tag 58 (Country Code)
     * 4) Re-serialize TLV and append 6304 + freshly computed CRC16-CCITT checksum
     */
    generateDynamicQRIS(staticQris, amount) {
      const clean = String(staticQris || '').trim();
      const nominal = Math.max(0, Math.round(Number(amount) || 0));
      if (!clean) {
        return { error: 'String QRIS statis belum diatur pada Pengaturan Tenant.' };
      }
      if (!clean.startsWith('000201')) {
        return { error: 'Format string QRIS tidak valid (harus diawali 000201 standar EMVCo).' };
      }

      const parsedTags = this.parseTopLevelTLV(clean);
      if (!parsedTags || parsedTags.length < 3) {
        return { error: 'Struktur TLV QRIS tidak valid. Pastikan string QRIS EMVCo lengkap.' };
      }

      // 1. Filter out old CRC (63) and any existing Amount (54), switch Tag 01 -> 12
      const nextTags = [];
      let hasTag01 = false;
      for (let idx = 0; idx < parsedTags.length; idx++) {
        const item = parsedTags[idx];
        if (item.tag === '63' || item.tag === '54') continue;
        if (item.tag === '01') {
          hasTag01 = true;
          nextTags.push({ tag: '01', value: '12' });
        } else {
          nextTags.push({ tag: item.tag, value: item.value });
        }
      }
      if (!hasTag01) {
        nextTags.splice(1, 0, { tag: '01', value: '12' });
      }

      // 2. Insert Tag 54 before Tag 58 (Country Code) if nominal > 0
      if (nominal > 0) {
        const tag54 = { tag: '54', value: String(nominal) };
        const idx58 = nextTags.findIndex((t) => t.tag === '58');
        if (idx58 !== -1) {
          nextTags.splice(idx58, 0, tag54);
        } else {
          nextTags.push(tag54);
        }
      }

      // 3. Serialize TLV and append 6304 + CRC16-CCITT
      const serialized = nextTags
        .map((t) => t.tag + String(t.value.length).padStart(2, '0') + t.value)
        .join('');
      const withTag63 = serialized + '6304';
      const checksum = this.crc16ccitt(withTag63);
      return {
        payload: withTag63 + checksum,
        checksum,
        nominal,
      };
    },

    /**
     * Reads QRIS text string from an uploaded image purely in browser via jsQR
     */
    decodeQRISFromFile(file) {
      return new Promise((resolve, reject) => {
        if (!file) return reject(new Error('File gambar tidak ditemukan.'));
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.onload = (ev) => {
          const img = new Image();
          img.onerror = () => reject(new Error('Format gambar tidak valid.'));
          img.onload = () => {
            const maxDim = 900;
            let w = img.width;
            let h = img.height;
            if (w > maxDim || h > maxDim) {
              const scale = Math.min(maxDim / w, maxDim / h);
              w = Math.round(w * scale);
              h = Math.round(h * scale);
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const imageData = ctx.getImageData(0, 0, w, h);
            if (typeof window.jsQR !== 'function') {
              return reject(new Error('Library jsQR belum termuat.'));
            }
            const code = window.jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (code && code.data) {
              resolve(code.data.trim());
            } else {
              reject(new Error('QR Code tidak terbaca pada gambar. Pastikan gambar QRIS jelas dan tidak buram.'));
            }
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      });
    },

    renderToElement(el, text, size) {
      if (!el) return;
      el.innerHTML = '';
      if (typeof window.QRCode !== 'function') {
        el.innerHTML = '<div class="p-4 text-xs text-rose-600">QRCode.js tidak tersedia.</div>';
        return;
      }
      new window.QRCode(el, {
        text: text,
        width: size || 210,
        height: size || 210,
        colorDark: '#0f172a',
        colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel.M,
      });
    },
  };

  /* ========================================================================
     2. CANVAS LOGO AUTO-RESIZER (Max 300x300 px WebP/PNG Base64)
     ======================================================================== */
  const ImageUtil = {
    resizeLogo(file, maxSize) {
      const limit = maxSize || 300;
      return new Promise((resolve, reject) => {
        if (!file || !file.type.startsWith('image/')) {
          return reject(new Error('Pilih file gambar PNG, JPG, atau WebP.'));
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca gambar logo.'));
        reader.onload = (ev) => {
          const img = new Image();
          img.onerror = () => reject(new Error('Gambar logo tidak valid.'));
          img.onload = () => {
            let w = img.width;
            let h = img.height;
            if (w > limit || h > limit) {
              const ratio = Math.min(limit / w, limit / h);
              w = Math.max(1, Math.round(w * ratio));
              h = Math.max(1, Math.round(h * ratio));
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);

            let dataUrl = canvas.toDataURL('image/webp', 0.85);
            if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
              dataUrl = canvas.toDataURL('image/png');
            }
            resolve({ dataUrl, width: w, height: h, sizeKb: Math.round((dataUrl.length * 3) / 4 / 1024) });
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      });
    },
  };

  /* ========================================================================
     2B. AUTH UTIL (Web Crypto PBKDF2 Salted Hashing & Subdomain Validation)
     ======================================================================== */
  const AuthUtil = {
    validateSubdomainSlug(raw) {
      let s = String(raw || '').trim().toLowerCase();
      if (!s) return '';
      s = s.replace(/^https?:\/\//, '');
      if (s.includes('.mdigi.my.id')) {
        s = s.replace(/\.mdigi\.my\.id(\/.*)?$/, '');
      }
      if (!/^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$/.test(s)) return '';
      return s;
    },

    normalizeUsername(raw) {
      return String(raw || '').trim().toLowerCase().slice(0, 120);
    },

    _loginAttempts: {},

    checkLoginRateLimit(scopeKey) {
      const rec = this._loginAttempts[scopeKey];
      if (!rec) return null;
      const now = Date.now();
      if (rec.lockedUntil && now < rec.lockedUntil) {
        const secs = Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000));
        return `Terlalu banyak percobaan login gagal. Coba lagi dalam ${secs} detik.`;
      }
      if (rec.lockedUntil && now >= rec.lockedUntil) {
        delete this._loginAttempts[scopeKey];
      }
      return null;
    },

    recordLoginFailure(scopeKey) {
      const now = Date.now();
      const rec = this._loginAttempts[scopeKey] || { count: 0, lockedUntil: 0 };
      if (rec.lockedUntil && now >= rec.lockedUntil) {
        rec.count = 0;
        rec.lockedUntil = 0;
      }
      rec.count += 1;
      if (rec.count >= 5) {
        rec.lockedUntil = now + 60000;
      }
      this._loginAttempts[scopeKey] = rec;
    },

    clearLoginFailures(scopeKey) {
      delete this._loginAttempts[scopeKey];
    },

    generateSalt() {
      const bytes = new Uint8Array(16);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i++) {
          bytes[i] = Math.floor(Math.random() * 256);
        }
      }
      return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    },

    _fallbackHash(str) {
      let h1 = 0xdeadbeef ^ str.length;
      let h2 = 0x41c6ce57 ^ str.length;
      for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).repeat(4);
    },

    async hashPassword(password, saltHex) {
      const pw = String(password || '');
      const salt = String(saltHex || '');
      if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
        try {
          const enc = new TextEncoder();
          const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(pw), { name: 'PBKDF2' }, false, ['deriveBits']);
          const bits = await crypto.subtle.deriveBits(
            { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' },
            keyMaterial,
            256
          );
          return Array.from(new Uint8Array(bits))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
        } catch (e) {
          // Fallback below if subtle crypto is blocked in non-secure context
        }
      }
      return this._fallbackHash(salt + ':' + pw);
    },

    constantTimeEqual(a, b) {
      const sa = String(a || '');
      const sb = String(b || '');
      if (sa.length !== sb.length || sa.length === 0) return false;
      let diff = 0;
      for (let i = 0; i < sa.length; i++) {
        diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
      }
      return diff === 0;
    },

    async verifyPassword(password, saltHex, expectedHash) {
      const computed = await this.hashPassword(password, saltHex);
      return this.constantTimeEqual(computed, expectedHash);
    },
  };

  /* ========================================================================
     3. PLATFORM CONSTANTS, PRICING MATRIX, IMAGES & FAQ
     ======================================================================== */
  const BUKAS_CONFIG = {
    brand: 'mdigi.my.id',
    ownerWa: '6281234567890',
    ownerName: 'Admin mdigi.my.id',
    ownerBank: 'BCA 8820-4451-90 a.n. PT Mdigi Solusi Digital',
    ownerQrisStatic: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_OWNER),

    images: (function () {
      const base =
        global && typeof global.__MDIGI_ASSET_BASE__ === 'string'
          ? global.__MDIGI_ASSET_BASE__.replace(/\/+$/, '')
          : '';
      return {
        hero: base + '/src/assets/images/hero_bukas_workspace_1795599390294.jpg',
        bannerApotekKlinik: base + '/src/assets/images/banner_apotek_klinik_1795718222063.jpg',
        bannerBengkelUmkm: base + '/src/assets/images/banner_bengkel_umkm_1795718223657.jpg',
        sekolah: base + '/src/assets/images/app_bukas_sekolah_1795599391355.jpg',
        percetakan: base + '/src/assets/images/app_bukas_percetakan_1795599391421.jpg',
        toko: base + '/src/assets/images/app_bukas_toko_1795599393658.jpg',
        laundry: base + '/src/assets/images/app_bukas_laundry_1795604524155.jpg',
        apotek: base + '/src/assets/images/app_bukas_apotek_1795716801815.jpg',
        klinik: base + '/src/assets/images/app_bukas_klinik_1795716802790.jpg',
        bengkel: base + '/src/assets/images/app_bukas_bengkel_1795716803014.jpg',
      };
    })(),

    appMeta: {
      sekolah: {
        label: 'mdigi Sekolah',
        short: 'Sekolah',
        tagline: 'SPP, Tabungan Siswa, Penggajian Guru & BKU',
        colorText: 'text-cyan-700',
        colorBg: 'bg-cyan-50',
        demoTenantId: 'tenant-sdit-alhikmah',
        roles: [
          { id: 'bendahara', label: 'Bendahara' },
          { id: 'kepsek', label: 'Kepala Sekolah Read-Only' },
          { id: 'wali', label: 'Portal Wali Murid' },
        ],
      },
      percetakan: {
        label: 'mdigi Percetakan',
        short: 'Percetakan',
        tagline: 'Kalkulator Luas PxL & Lembaran, Tracking Produksi, DP/Pelunasan',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-bintang-printing',
        roles: [
          { id: 'admin', label: 'Admin / Kasir' },
          { id: 'operator', label: 'Operator Produksi' },
        ],
      },
      toko: {
        label: 'mdigi Toko Umum',
        short: 'Toko Umum',
        tagline: 'Kasir POS Cepat, Manajemen Stok & Modal, Laporan Laba Harian',
        colorText: 'text-slate-800',
        colorBg: 'bg-slate-100',
        demoTenantId: 'tenant-toko-berkah',
        roles: [
          { id: 'owner', label: 'Owner / Admin' },
          { id: 'kasir', label: 'Kasir POS' },
        ],
      },
      laundry: {
        label: 'mdigi Laundry',
        short: 'Laundry',
        tagline: 'Kasir Timbang Kiloan & Satuan, Tracking Cucian, Notifikasi WA Siap Ambil',
        colorText: 'text-sky-700',
        colorBg: 'bg-sky-50',
        demoTenantId: 'tenant-bersih-kilat',
        roles: [
          { id: 'admin', label: 'Kasir / Admin' },
          { id: 'operator', label: 'Operator Cuci & Setrika' },
        ],
      },
      apotek: {
        label: 'mdigi Apotek',
        short: 'Apotek',
        tagline: 'Kasir Obat Bebas & Resep Dokter, Pantau Batch & Kedaluwarsa (ED), Etiket WA',
        colorText: 'text-teal-700',
        colorBg: 'bg-teal-50',
        demoTenantId: 'tenant-apotek-sehat',
        roles: [
          { id: 'apoteker', label: 'Apoteker / Owner' },
          { id: 'kasir', label: 'Kasir / TTK' },
        ],
      },
      klinik: {
        label: 'mdigi Klinik & Bidan',
        short: 'Klinik & Bidan',
        tagline: 'Antrean Pasien, Rekam Medis Ringan Dokter/Bidan, Jadwal Kontrol WA & Kasir',
        colorText: 'text-indigo-700',
        colorBg: 'bg-indigo-50',
        demoTenantId: 'tenant-klinik-bunda',
        roles: [
          { id: 'dokter', label: 'Dokter / Bidan Owner' },
          { id: 'resepsionis', label: 'Admin / Pendaftaran' },
        ],
      },
      bengkel: {
        label: 'mdigi Bengkel',
        short: 'Bengkel',
        tagline: 'Kasir Work Order (No. Pol), Stok Sparepart & Oli, Tracking Mekanik & Garansi',
        colorText: 'text-amber-700',
        colorBg: 'bg-amber-50',
        demoTenantId: 'tenant-bengkel-maju',
        roles: [
          { id: 'admin', label: 'Admin / Service Advisor' },
          { id: 'mekanik', label: 'Mekanik' },
        ],
      },
    },

    platformRoles: [
      { id: 'owner', label: 'Owner / Super Admin' },
      { id: 'admin_ops', label: 'Admin Operasional' },
      { id: 'finance', label: 'Staff Keuangan' },
    ],

    roleSchemas: {
      platform: {
        label: 'Platform (Super Admin)',
        desc: 'Atur menu & hak akses tim pengelola platform mdigi.my.id.',
        roles: [
          { id: 'owner', label: 'Owner / Super Admin' },
          { id: 'admin_ops', label: 'Admin Operasional' },
          { id: 'finance', label: 'Staff Keuangan' },
        ],
        permissions: [
          { id: 'overview', label: 'Ringkasan Platform & MRR', group: 'Operasional' },
          { id: 'tenants', label: 'Manajemen Tenant (Tambah, Perpanjang, Kunci)', group: 'Operasional' },
          { id: 'affiliate', label: 'Program Affiliate & Cairkan Komisi', group: 'Operasional' },
          { id: 'catalog', label: 'Harga & Katalog 7 Aplikasi', group: 'Pengaturan' },
          { id: 'platform', label: 'Pembayaran Owner, QRIS & Pengumuman', group: 'Pengaturan' },
          { id: 'roles', label: 'Pengaturan User Role & Hak Akses', group: 'Pengaturan' },
          { id: 'system', label: 'Backup JSON, FAQ & Reset Sistem', group: 'Pengaturan' },
        ],
        lockedCells: { owner: ['roles'] },
      },
      sekolah: {
        label: 'mdigi Sekolah',
        desc: 'Centang menu dan izin edit untuk Bendahara, Kepala Sekolah, dan Wali Murid.',
        roles: [
          { id: 'bendahara', label: 'Bendahara' },
          { id: 'kepsek', label: 'Kepala Sekolah' },
          { id: 'wali', label: 'Wali Murid' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Eksekutif & Grafik', group: 'Menu' },
          { id: 'spp', label: 'SPP & Loket Kasir', group: 'Menu' },
          { id: 'tabungan', label: 'Tabungan Siswa', group: 'Menu' },
          { id: 'gaji', label: 'Penggajian Guru & Staf', group: 'Menu' },
          { id: 'wali', label: 'Portal Wali Murid (Cek NIS)', group: 'Menu' },
          { id: 'cashflow', label: 'Arus Kas (BKU)', group: 'Menu' },
          { id: 'settings', label: 'Pengaturan Sekolah & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input & Ubah Data (Nonaktif = Read-Only)', group: 'Hak Aksi' },
        ],
        lockedCells: { bendahara: ['settings'] },
      },
      percetakan: {
        label: 'mdigi Percetakan',
        desc: 'Centang menu dan izin transaksi untuk Admin/Kasir dan Operator Produksi.',
        roles: [
          { id: 'admin', label: 'Admin / Kasir' },
          { id: 'operator', label: 'Operator Produksi' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Percetakan', group: 'Menu' },
          { id: 'kalkulator', label: 'Kasir Kalkulator Cetak (PxL / Pcs)', group: 'Menu' },
          { id: 'tracking', label: 'Tracking Produksi & Pelunasan', group: 'Menu' },
          { id: 'bahan', label: 'Daftar Bahan & Harga', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Usaha & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Transaksi & Ubah Data', group: 'Hak Aksi' },
        ],
        lockedCells: { admin: ['pengaturan'] },
      },
      toko: {
        label: 'mdigi Toko Umum',
        desc: 'Centang menu dan izin akses untuk Owner/Admin dan Kasir POS.',
        roles: [
          { id: 'owner', label: 'Owner / Admin' },
          { id: 'kasir', label: 'Kasir POS' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Toko & Laba Harian', group: 'Menu' },
          { id: 'pos', label: 'Kasir POS Cepat', group: 'Menu' },
          { id: 'produk', label: 'Produk, Modal & Stok', group: 'Menu' },
          { id: 'riwayat', label: 'Riwayat Struk Transaksi', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Toko & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Ubah Data & Pengaturan', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      laundry: {
        label: 'mdigi Laundry',
        desc: 'Centang menu dan izin akses untuk Kasir/Admin dan Operator Cuci & Setrika.',
        roles: [
          { id: 'admin', label: 'Kasir / Admin' },
          { id: 'operator', label: 'Operator Cuci' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Laundry', group: 'Menu' },
          { id: 'kasir', label: 'Kasir Timbang & Order', group: 'Menu' },
          { id: 'tracking', label: 'Antrean & Tracking Cucian', group: 'Menu' },
          { id: 'layanan', label: 'Daftar Layanan & Tarif', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Laundry & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Transaksi & Ubah Data', group: 'Hak Aksi' },
        ],
        lockedCells: { admin: ['pengaturan'] },
      },
      apotek: {
        label: 'mdigi Apotek',
        desc: 'Centang menu dan izin akses untuk Apoteker/Owner dan Kasir/TTK.',
        roles: [
          { id: 'apoteker', label: 'Apoteker / Owner' },
          { id: 'kasir', label: 'Kasir / TTK' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Apotek & Alert ED', group: 'Menu' },
          { id: 'kasir', label: 'Kasir Obat OTC & Tebus Resep', group: 'Menu' },
          { id: 'obat', label: 'Stok Obat, Batch & Kedaluwarsa', group: 'Menu' },
          { id: 'riwayat', label: 'Riwayat Penjualan & Resep', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Apotek & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Transaksi & Ubah Stok', group: 'Hak Aksi' },
        ],
        lockedCells: { apoteker: ['pengaturan'] },
      },
      klinik: {
        label: 'mdigi Klinik & Bidan',
        desc: 'Centang menu dan izin akses untuk Dokter/Bidan Owner dan Admin Pendaftaran.',
        roles: [
          { id: 'dokter', label: 'Dokter / Bidan' },
          { id: 'resepsionis', label: 'Admin / Pendaftaran' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Klinik & Kontrol', group: 'Menu' },
          { id: 'antrean', label: 'Antrean, Pemeriksaan RM & Kasir', group: 'Menu' },
          { id: 'pasien', label: 'Data Pasien & Riwayat RM', group: 'Menu' },
          { id: 'tindakan', label: 'Tarif Tindakan, Poli & Obat', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Klinik & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input RM & Transaksi', group: 'Hak Aksi' },
        ],
        lockedCells: { dokter: ['pengaturan'] },
      },
      bengkel: {
        label: 'mdigi Bengkel',
        desc: 'Centang menu dan izin akses untuk Admin/Service Advisor dan Mekanik.',
        roles: [
          { id: 'admin', label: 'Admin / Advisor' },
          { id: 'mekanik', label: 'Mekanik' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Bengkel', group: 'Menu' },
          { id: 'wo', label: 'Kasir Work Order (WO) Servis', group: 'Menu' },
          { id: 'tracking', label: 'Tracking Servis & Pelunasan', group: 'Menu' },
          { id: 'stok', label: 'Jasa Servis & Stok Sparepart', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Bengkel & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input WO & Update Status', group: 'Hak Aksi' },
        ],
        lockedCells: { admin: ['pengaturan'] },
      },
    },

    defaultRolePermissions: {
      platform: {
        owner: { overview: true, tenants: true, affiliate: true, catalog: true, platform: true, roles: true, system: true },
        admin_ops: { overview: true, tenants: true, affiliate: true, catalog: true, platform: false, roles: false, system: false },
        finance: { overview: true, tenants: false, affiliate: true, catalog: false, platform: false, roles: false, system: false },
      },
      sekolah: {
        bendahara: { dashboard: true, spp: true, tabungan: true, gaji: true, wali: true, cashflow: true, settings: true, can_edit: true },
        kepsek: { dashboard: true, spp: true, tabungan: true, gaji: true, wali: true, cashflow: true, settings: true, can_edit: false },
        wali: { dashboard: false, spp: false, tabungan: false, gaji: false, wali: true, cashflow: false, settings: false, can_edit: false },
      },
      percetakan: {
        admin: { dashboard: true, kalkulator: true, tracking: true, bahan: true, aruskas: true, pengaturan: true, can_edit: true },
        operator: { dashboard: true, kalkulator: false, tracking: true, bahan: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      toko: {
        owner: { dashboard: true, pos: true, produk: true, riwayat: true, aruskas: true, pengaturan: true, can_edit: true },
        kasir: { dashboard: false, pos: true, produk: false, riwayat: true, aruskas: false, pengaturan: false, can_edit: true },
      },
      laundry: {
        admin: { dashboard: true, kasir: true, tracking: true, layanan: true, aruskas: true, pengaturan: true, can_edit: true },
        operator: { dashboard: true, kasir: false, tracking: true, layanan: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      apotek: {
        apoteker: { dashboard: true, kasir: true, obat: true, riwayat: true, aruskas: true, pengaturan: true, can_edit: true },
        kasir: { dashboard: false, kasir: true, obat: false, riwayat: true, aruskas: false, pengaturan: false, can_edit: true },
      },
      klinik: {
        dokter: { dashboard: true, antrean: true, pasien: true, tindakan: true, aruskas: true, pengaturan: true, can_edit: true },
        resepsionis: { dashboard: true, antrean: true, pasien: true, tindakan: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      bengkel: {
        admin: { dashboard: true, wo: true, tracking: true, stok: true, aruskas: true, pengaturan: true, can_edit: true },
        mekanik: { dashboard: true, wo: false, tracking: true, stok: false, aruskas: false, pengaturan: false, can_edit: true },
      },
    },

    pricing: {
      sekolah: {
        plan: 'Langganan Penuh',
        audience: 'Untuk PAUD, TK, SDIT, Madrasah hingga Yayasan',
        monthly: 29000,
        limit: 'Semua Fitur · Siswa Unlimited',
        demoTitle: 'SDIT Al-Hikmah (5 siswa, 3 guru)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji tagih SPP 1-klik ke WA & QRIS Dinamis',
          'Coba peran Bendahara, Kepala Sekolah & Wali Murid',
          'Data simulasi aman untuk dicoba sepuasnya',
        ],
        features: [
          'Jumlah siswa, kelas & transaksi tanpa batas (Unlimited)',
          'Tagihan SPP rutin & bebas + tagih 1-klik ke WhatsApp wali',
          'Tabungan siswa terpisah & buku tabungan digital',
          'Modul Penggajian Guru & Staf + Slip Gaji 58mm/A5',
          'Portal Wali Murid cek NIS + QRIS Dinamis 0% potongan',
          'Buku Kas Umum (BKU), grafik Chart.js & akses Kepsek Read-Only',
        ],
      },
      percetakan: {
        plan: 'Langganan Penuh',
        audience: 'Untuk usaha digital printing, sablon & percetakan',
        monthly: 49000,
        limit: 'Semua Fitur · Unlimited Nota',
        demoTitle: 'Bintang Digital Printing (5 bahan, 4 order)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kalkulator cetak per m² (P × L) & per lembar',
          'Coba papan tracking produksi & pelunasan DP via QRIS',
          'Uji peran Admin/Kasir dan Operator Produksi',
        ],
        features: [
          'Nota order cetak tanpa batas setiap bulan (Unlimited)',
          'Kalkulator cetak per m² (P × L), per lembar/pcs & finishing',
          'Papan Tracking: Desain → Cetak → Siap Ambil → Selesai',
          'Sistem DP (Uang Muka), pelunasan piutang & QRIS Dinamis 0%',
          'Notifikasi WA otomatis saat order siap diambil & nota 58mm/A5',
          'Peran terpisah Admin/Kasir & Operator + Arus Kas BKU PDF',
        ],
      },
      toko: {
        plan: 'Langganan Penuh',
        audience: 'Untuk toko sembako, warung, retail & minimarket',
        monthly: 39000,
        limit: 'Semua Fitur · Unlimited Produk & Stok',
        demoTitle: 'Toko Sembako Berkah (8 produk, riwayat POS)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir POS cepat dengan diskon, tunai & QRIS Dinamis',
          'Lihat pemotongan stok otomatis & estimasi laba kotor harian',
          'Coba cetak struk Thermal 58mm & kirim struk ke WA',
        ],
        features: [
          'Input produk, SKU & kategori tanpa batas (Unlimited)',
          'Kasir POS cepat + hitung kembalian tunai & QRIS Dinamis 0%',
          'Pemotongan stok otomatis & peringatan stok menipis (< 5 pcs)',
          'Pencatatan harga modal & estimasi laba kotor harian otomatis',
          'Cetak struk Thermal 58mm, riwayat struk & kirim rincian WA',
          'Pemisahan peran Owner/Admin & Kasir POS + Buku Kas Umum',
        ],
      },
      laundry: {
        plan: 'Langganan Penuh',
        audience: 'Untuk laundry kiloan, express, satuan & sepatu',
        monthly: 49000,
        limit: 'Semua Fitur · Unlimited Nota Cucian',
        demoTitle: 'Bersih Kilat Laundry (6 layanan, 4 nota)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir timbang kiloan desimal & satuan dalam 1 nota',
          'Coba tracking 5 tahap cucian & kabari WA siap ambil',
          'Uji peran Kasir/Admin dan Operator Cuci & Setrika',
        ],
        features: [
          'Nota cucian & daftar layanan tanpa batas (Unlimited)',
          'Kasir timbang kiloan (desimal), satuan/pcs & pilihan parfum',
          'Tracking 5 tahap: Antrean → Cuci → Setrika → Siap Ambil → Selesai',
          'Fleksibel bayar Lunas, DP, atau Bayar Saat Ambil (QRIS 0%)',
          'Kabari pelanggan 1-klik ke WA saat cucian siap diambil',
          'Cetak nota Thermal 58mm/A5, peran Operator & Arus Kas BKU',
        ],
      },
      apotek: {
        plan: 'Langganan Penuh',
        audience: 'Untuk apotek mandiri, toko obat & farmasi lokal',
        monthly: 69000,
        limit: 'Semua Fitur · Unlimited SKU Obat & Resep',
        demoTitle: 'Apotek Sehat Sentosa (7 obat, alert ED & resep)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir obat bebas (OTC) & tebus resep dokter + jasa racik',
          'Pantau peringatan otomatis obat mendekati kedaluwarsa (ED)',
          'Cetak struk 58mm + salinan resep A5 & kirim aturan pakai WA',
        ],
        features: [
          'SKU obat, alkes & transaksi penjualan tanpa batas (Unlimited)',
          'Mode kasir Penjualan Bebas (OTC) & Tebus Resep + embalase',
          'Kontrol nomor batch & peringatan otomatis obat hampir/lewat ED',
          'Pemotongan stok otomatis, estimasi laba & QRIS Dinamis 0%',
          'Cetak struk Thermal 58mm, Salinan Resep A5 & aturan pakai WA',
          'Peran terpisah Apoteker/Owner & Kasir TTK + Arus Kas BKU',
        ],
      },
      klinik: {
        plan: 'Langganan Penuh',
        audience: 'Untuk klinik pratama, praktek dokter umum & bidan (PMB)',
        monthly: 69000,
        limit: 'Semua Fitur · Unlimited Pasien & Rekam Medis',
        demoTitle: 'Klinik & PMB Bunda Sehat (4 pasien, antrean & RM)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji pendaftaran antrean Poli Umum, KIA Bidan, KB & Imunisasi',
          'Catat TTV, diagnosa, resep ringan & jadwal kontrol berikutnya',
          'Cetak kwitansi medis 58mm/A5 & kirim pengingat kontrol WA',
        ],
        features: [
          'Database pasien (No. RM) & riwayat kunjungan tanpa batas',
          'Antrean pasien lintas Poli Umum, KIA/Bidan, KB & Imunisasi',
          'Rekam medis ringan (Keluhan, TTV, Diagnosa, Terapi & Alergi)',
          'Kasir tindakan + obat klinik dengan QRIS Dinamis 0% potongan',
          'Pengingat jadwal kontrol 1-klik ke WhatsApp & cetak kwitansi A5',
          'Peran Dokter/Bidan Owner & Admin Pendaftaran + Arus Kas BKU',
        ],
      },
      bengkel: {
        plan: 'Langganan Penuh',
        audience: 'Untuk bengkel motor, mobil, ganti oli & servis kendaraan',
        monthly: 39000,
        limit: 'Semua Fitur · Unlimited Work Order & Sparepart',
        demoTitle: 'Bengkel Maju Jaya Motor (5 sparepart, 4 WO aktif)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir Work Order (No. Polisi, KM, Mekanik, Jasa + Part)',
          'Pantau tracking 5 tahap servis & kabari WA saat unit selesai',
          'Cetak nota servis + garansi 58mm/A5 & pelunasan QRIS Dinamis',
        ],
        features: [
          'Work Order (WO), jasa servis & stok sparepart tanpa batas',
          'Catat No. Polisi, tipe kendaraan, odometer KM, mekanik & garansi',
          'Potong stok oli & sparepart otomatis saat Work Order dibuat',
          'Tracking 5 tahap: Antrean → Cek → Kerja → Siap Ambil → Selesai',
          'Kabari WA otomatis saat kendaraan selesai + QRIS Dinamis 0%',
          'Peran terpisah Admin/Service Advisor & Mekanik + Arus Kas BKU',
        ],
      },
    },

    faqs: [
      {
        q: 'Apakah mdigi.my.id memotong uang dari pembayaran QRIS pelanggan saya?',
        a: 'Tidak sama sekali (0% potongan dari mdigi.my.id). Anda cukup memasukkan gambar QRIS statis milik rekening sekolah atau usaha Anda sendiri. mdigi.my.id mengubahnya secara otomatis menjadi QRIS Dinamis sesuai nominal tagihan menggunakan standar CRC16-CCITT, sehingga dana masuk 100% langsung ke rekening Anda.',
      },
      {
        q: 'Apakah harus menginstal aplikasi berat di HP atau komputer?',
        a: 'Tidak perlu instalasi. mdigi.my.id berjalan langsung di browser HP Android, iPhone, tablet, maupun laptop dengan koneksi internet ringan. Bisa langsung dihubungkan ke printer Bluetooth Thermal 58mm atau printer kantor A4/A5.',
      },
      {
        q: 'Bagaimana jika langganan habis? Apakah data keuangan saya hilang?',
        a: 'Data Anda tetap aman tersimpan. Jika masa aktif berakhir, aplikasi hanya menampilkan layar kunci perpanjangan sementara. Begitu Anda memperpanjang langganan melalui Admin mdigi.my.id, seluruh data siswa, orderan, stok, cucian, dan BKU langsung terbuka kembali utuh.',
      },
      {
        q: 'Bisakah Kepala Sekolah atau Owner memantau laporan tanpa takut salah klik?',
        a: 'Bisa. Di mdigi Sekolah tersedia mode khusus Kepala Sekolah Read-Only yang hanya bisa melihat grafik, mengecek tunggakan, dan mencetak laporan PDF tanpa bisa mengubah atau menghapus transaksi.',
      },
      {
        q: 'Kenapa tidak ada fitur upload foto bukti transfer di dalam aplikasi?',
        a: 'Untuk menjaga aplikasi tetap ringan, cepat, dan biaya langganan tetap terjangkau (mulai Rp 29.000/bulan per aplikasi), seluruh konfirmasi transfer diarahkan langsung ke WhatsApp Bendahara/Admin yang sudah otomatis terisi rincian tagihannya.',
      },
    ],
  };

  /* ========================================================================
     4. SEED DATA LENGKAP 4 TENANT (Sesuai Spesifikasi Prompt)
     ======================================================================== */
  function createSeedDatabase() {
    const m = currentMonthISO();
    const d0 = offsetDateISO(0);
    const d1 = offsetDateISO(-1);
    const d2 = offsetDateISO(-2);
    const d4 = offsetDateISO(-4);
    const d6 = offsetDateISO(-6);
    const d9 = offsetDateISO(-9);
    const d12 = offsetDateISO(-12);

    return {
      platform_config: {
        brand_name: BUKAS_CONFIG.brand,
        owner_wa: BUKAS_CONFIG.ownerWa,
        owner_name: BUKAS_CONFIG.ownerName,
        owner_email: 'halo@mdigi.my.id',
        owner_bank: BUKAS_CONFIG.ownerBank,
        owner_qris_static: BUKAS_CONFIG.ownerQrisStatic,
        price_monthly: 29000,
        app_prices: {
          sekolah: 29000,
          percetakan: 49000,
          toko: 39000,
          laundry: 49000,
          apotek: 69000,
          klinik: 69000,
          bengkel: 39000,
        },
        yearly_months: 10,
        tax_enabled: true,
        tax_rate: 11,
        warning_days: 5,
        demo_public_enabled: true,
        announcement_enabled: false,
        announcement_text: '',
        announcement_tone: 'info',
        enabled_apps: {
          sekolah: true,
          percetakan: true,
          toko: true,
          laundry: true,
          apotek: true,
          klinik: true,
          bengkel: true,
        },
        app_taglines: {
          sekolah: BUKAS_CONFIG.appMeta.sekolah.tagline,
          percetakan: BUKAS_CONFIG.appMeta.percetakan.tagline,
          toko: BUKAS_CONFIG.appMeta.toko.tagline,
          laundry: BUKAS_CONFIG.appMeta.laundry.tagline,
          apotek: BUKAS_CONFIG.appMeta.apotek.tagline,
          klinik: BUKAS_CONFIG.appMeta.klinik.tagline,
          bengkel: BUKAS_CONFIG.appMeta.bengkel.tagline,
        },
        faqs: BUKAS_CONFIG.faqs.map((item) => ({ q: item.q, a: item.a })),
        role_permissions: JSON.parse(JSON.stringify(BUKAS_CONFIG.defaultRolePermissions)),
        auth: {
          initialized: false,
          users: [],
        },
      },
      affiliate_settings: {
        default_commission_pct: 20,
        commission_mode: 'recurring', // 'recurring' | 'first_only'
        min_payout: 50000,
      },
      affiliates: [
        {
          id: 'aff-rizky',
          name: 'Rizky Pratama',
          code: 'RIZKYPRO',
          wa: '6281234001122',
          bank: 'BCA 5210-8834-11 a.n. Rizky Pratama',
          commission_pct: 25,
          status: 'active',
          clicks: 54,
          joined_at: offsetDateISO(-55),
          note: 'Konsultan IT & Operator Yayasan Bekasi',
        },
        {
          id: 'aff-sari',
          name: 'Sari Wulandari',
          code: 'SARIUMKM',
          wa: '6281355667788',
          bank: 'BRI 0421-01-007721-50-2 a.n. Sari Wulandari',
          commission_pct: 20,
          status: 'active',
          clicks: 38,
          joined_at: offsetDateISO(-38),
          note: 'Mentor Komunitas UMKM & Percetakan Bandung',
        },
        {
          id: 'aff-dedi',
          name: 'Dedi Kurniawan',
          code: 'DEDISALES',
          wa: '6281577889900',
          bank: 'Mandiri 132-00-4455667-8 a.n. Dedi Kurniawan',
          commission_pct: 20,
          status: 'active',
          clicks: 19,
          joined_at: offsetDateISO(-21),
          note: 'Sales Lapangan Toko & Sekolah Depok',
        },
      ],
      affiliate_commissions: [
        {
          id: 'comm-1',
          affiliate_id: 'aff-rizky',
          tenant_id: 'tenant-sdit-alhikmah',
          tenant_name: 'SDIT Al-Hikmah',
          app_type: 'sekolah',
          event_type: 'Closing Baru (1 Tahun)',
          sale_amount: 290000,
          commission_pct: 25,
          commission_amount: 72500,
          status: 'paid',
          created_at: offsetDateISO(-45),
          paid_at: offsetDateISO(-30),
          payout_ref: 'TRF-AFF-001',
        },
        {
          id: 'comm-2',
          affiliate_id: 'aff-rizky',
          tenant_id: 'tenant-bersih-kilat',
          tenant_name: 'Bersih Kilat Laundry',
          app_type: 'laundry',
          event_type: 'Closing Baru (1 Tahun)',
          sale_amount: 290000,
          commission_pct: 25,
          commission_amount: 72500,
          status: 'pending',
          created_at: offsetDateISO(-10),
          paid_at: null,
          payout_ref: '',
        },
        {
          id: 'comm-3',
          affiliate_id: 'aff-rizky',
          tenant_id: 'tenant-sdit-alhikmah',
          tenant_name: 'SDIT Al-Hikmah',
          app_type: 'sekolah',
          event_type: 'Perpanjangan +30 Hari',
          sale_amount: 29000,
          commission_pct: 25,
          commission_amount: 7250,
          status: 'pending',
          created_at: offsetDateISO(-3),
          paid_at: null,
          payout_ref: '',
        },
        {
          id: 'comm-4',
          affiliate_id: 'aff-sari',
          tenant_id: 'tenant-bintang-printing',
          tenant_name: 'Bintang Digital Printing',
          app_type: 'percetakan',
          event_type: 'Closing Baru (1 Tahun)',
          sale_amount: 290000,
          commission_pct: 20,
          commission_amount: 58000,
          status: 'paid',
          created_at: offsetDateISO(-28),
          paid_at: offsetDateISO(-14),
          payout_ref: 'TRF-AFF-002',
        },
        {
          id: 'comm-5',
          affiliate_id: 'aff-sari',
          tenant_id: 'tenant-toko-berkah',
          tenant_name: 'Toko Sembako Berkah',
          app_type: 'toko',
          event_type: 'Closing Baru (1 Bulan)',
          sale_amount: 29000,
          commission_pct: 20,
          commission_amount: 5800,
          status: 'pending',
          created_at: offsetDateISO(-8),
          paid_at: null,
          payout_ref: '',
        },
        {
          id: 'comm-6',
          affiliate_id: 'aff-sari',
          tenant_id: 'tenant-bintang-printing',
          tenant_name: 'Bintang Digital Printing',
          app_type: 'percetakan',
          event_type: 'Perpanjangan +1 Tahun',
          sale_amount: 290000,
          commission_pct: 20,
          commission_amount: 58000,
          status: 'pending',
          created_at: offsetDateISO(-2),
          paid_at: null,
          payout_ref: '',
        },
        {
          id: 'comm-7',
          affiliate_id: 'aff-dedi',
          tenant_id: 'tenant-paud-ceria',
          tenant_name: 'PAUD Ceria',
          app_type: 'sekolah',
          event_type: 'Closing Baru (1 Bulan)',
          sale_amount: 29000,
          commission_pct: 20,
          commission_amount: 5800,
          status: 'paid',
          created_at: offsetDateISO(-35),
          paid_at: offsetDateISO(-20),
          payout_ref: 'TRF-AFF-003',
        },
      ],
      tenants: [
        /* ---------------- TENANT 1: SDIT AL-HIKMAH (Sekolah - Aktif) ---------------- */
        {
          id: 'tenant-sdit-alhikmah',
          name: 'SDIT Al-Hikmah',
          subdomain: 'sditalhikmah',
          app_type: 'sekolah',
          plan: 'Langganan Penuh',
          price_monthly: 29000,
          referred_by: 'aff-rizky',
          referred_code: 'RIZKYPRO',
          expired_date: offsetDateISO(25),
          suspended: false,
          created_at: offsetDateISO(-65),
          settings: {
            address: 'Jl. Pendidikan No. 18, Bekasi Timur, Jawa Barat',
            admin_wa: '6281311223344',
            bank_account: 'BSI 7190-2233-44 a.n. Bendahara SDIT Al-Hikmah',
            logo: '',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_SEKOLAH),
            principal_name: 'Ust. H. Ahmad Fauzi, M.Pd',
            treasurer_name: 'Siti Rahmawati, S.E',
          },
          cashflow: [
            { id: 'cf-s1', date: d12, type: 'in', category: 'SPP Rutin', description: 'SPP Bulan Ini - Aisyah Putri Ramadhani (4A)', amount: 350000, ref: 'INV-SPP-001' },
            { id: 'cf-s2', date: d9, type: 'in', category: 'SPP Rutin', description: 'SPP Bulan Ini - Muhammad Rayyan Alfarizi (5B)', amount: 350000, ref: 'INV-SPP-002' },
            { id: 'cf-s3', date: d9, type: 'in', category: 'Tagihan Bebas', description: 'Uang Kegiatan Outing Class - Aisyah Putri (4A)', amount: 150000, ref: 'INV-KGT-001' },
            { id: 'cf-s4', date: d6, type: 'out', category: 'Operasional', description: 'Pembayaran Listrik & Internet Gedung Sekolah', amount: 620000, ref: 'OPR-011' },
            { id: 'cf-s5', date: d4, type: 'in', category: 'SPP Rutin', description: 'SPP Bulan Ini - Khanza Nabila Azzahra (3A)', amount: 350000, ref: 'INV-SPP-003' },
            { id: 'cf-s6', date: d2, type: 'out', category: 'ATK & Kebersihan', description: 'Kertas HVS, Spidol Whiteboard & Kebersihan Kelas', amount: 285000, ref: 'OPR-012' },
            { id: 'cf-s7', date: d1, type: 'in', category: 'Infaq Sarana', description: 'Donasi Komite untuk Perpustakaan', amount: 1200000, ref: 'DON-004' },
          ],
          data: {
            students: [
              { id: 'stu-1', nis: '2024001', name: 'Aisyah Putri Ramadhani', kelas: '4A', wali: 'Bpk. Hendra Gunawan', wa: '6281211001101', spp_amount: 350000 },
              { id: 'stu-2', nis: '2024002', name: 'Muhammad Rayyan Alfarizi', kelas: '5B', wali: 'Ibu Dewi Sartika', wa: '6281211001102', spp_amount: 350000 },
              { id: 'stu-3', nis: '2024003', name: 'Khanza Nabila Azzahra', kelas: '3A', wali: 'Bpk. Budi Santoso', wa: '6281211001103', spp_amount: 350000 },
              { id: 'stu-4', nis: '2024004', name: 'Zaidan Malik Pratama', kelas: '6A', wali: 'Ibu Rina Kartika', wa: '6281211001104', spp_amount: 350000 },
              { id: 'stu-5', nis: '2024005', name: 'Hafizah Humaira Salma', kelas: '2B', wali: 'Bpk. Agus Salim', wa: '6281211001105', spp_amount: 350000 },
            ],
            bills: [
              { id: 'bill-1', student_id: 'stu-1', title: 'SPP Bulan ' + m, kind: 'rutin', amount: 350000, status: 'lunas', paid_at: d12, method: 'Transfer', receipt_no: 'KWT-2026-001' },
              { id: 'bill-2', student_id: 'stu-1', title: 'Kegiatan Outing Class Semester Genap', kind: 'bebas', amount: 150000, status: 'lunas', paid_at: d9, method: 'Tunai', receipt_no: 'KWT-2026-002' },
              { id: 'bill-3', student_id: 'stu-2', title: 'SPP Bulan ' + m, kind: 'rutin', amount: 350000, status: 'lunas', paid_at: d9, method: 'QRIS', receipt_no: 'KWT-2026-003' },
              { id: 'bill-4', student_id: 'stu-3', title: 'SPP Bulan ' + m, kind: 'rutin', amount: 350000, status: 'lunas', paid_at: d4, method: 'Tunai', receipt_no: 'KWT-2026-004' },
              { id: 'bill-5', student_id: 'stu-4', title: 'SPP Bulan ' + m, kind: 'rutin', amount: 350000, status: 'belum', paid_at: null, method: null, receipt_no: null },
              { id: 'bill-6', student_id: 'stu-4', title: 'Ujian Akhir & Buku Paket Kelas 6', kind: 'bebas', amount: 275000, status: 'belum', paid_at: null, method: null, receipt_no: null },
              { id: 'bill-7', student_id: 'stu-5', title: 'SPP Bulan ' + m, kind: 'rutin', amount: 350000, status: 'belum', paid_at: null, method: null, receipt_no: null },
            ],
            savings: [
              { id: 'sav-1', student_id: 'stu-1', date: d12, type: 'setor', amount: 250000, note: 'Setoran awal bulan' },
              { id: 'sav-2', student_id: 'stu-1', date: d4, type: 'setor', amount: 100000, note: 'Tabungan Jumat berkah' },
              { id: 'sav-3', student_id: 'stu-2', date: d9, type: 'setor', amount: 420000, note: 'Tabungan wisata edukasi' },
              { id: 'sav-4', student_id: 'stu-2', date: d2, type: 'tarik', amount: 70000, note: 'Beli buku LKS tambahan' },
              { id: 'sav-5', student_id: 'stu-3', date: d6, type: 'setor', amount: 185000, note: 'Setoran rutin' },
              { id: 'sav-6', student_id: 'stu-4', date: d9, type: 'setor', amount: 300000, note: 'Tabungan kelulusan' },
              { id: 'sav-7', student_id: 'stu-5', date: d1, type: 'setor', amount: 150000, note: 'Setoran perdana' },
            ],
            teachers: [
              { id: 'tch-1', name: 'Ust. Muhammad Iqbal, S.Pd.I', role: 'Wali Kelas 6A & Tahfidz', gaji_pokok: 2400000, tunjangan: 450000, honor_per_jam: 35000, jam_mengajar: 24, potongan: 100000, last_paid_month: '', last_slip_no: '' },
              { id: 'tch-2', name: 'Nurul Hidayah, S.Pd', role: 'Guru Matematika & IPA', gaji_pokok: 2200000, tunjangan: 350000, honor_per_jam: 30000, jam_mengajar: 20, potongan: 75000, last_paid_month: '', last_slip_no: '' },
              { id: 'tch-3', name: 'Rizal Fahmi, S.Kom', role: 'Guru TIK & Operator Tata Usaha', gaji_pokok: 2000000, tunjangan: 300000, honor_per_jam: 25000, jam_mengajar: 16, potongan: 50000, last_paid_month: '', last_slip_no: '' },
            ],
          },
        },

        /* ---------------- TENANT 2: BINTANG DIGITAL PRINTING (Percetakan - Aktif) ---------------- */
        {
          id: 'tenant-bintang-printing',
          name: 'Bintang Digital Printing',
          subdomain: 'bintangprinting',
          app_type: 'percetakan',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          referred_by: 'aff-sari',
          referred_code: 'SARIUMKM',
          expired_date: offsetDateISO(42),
          suspended: false,
          created_at: offsetDateISO(-120),
          settings: {
            address: 'Jl. Soekarno-Hatta No. 214, Bandung, Jawa Barat',
            admin_wa: '6281599887766',
            bank_account: 'Mandiri 131-00-9988776-5 a.n. Bintang Digital Printing',
            logo: '',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_PERCETAKAN),
          },
          cashflow: [
            { id: 'cf-p1', date: d6, type: 'in', category: 'Pelunasan Cetak', description: 'Lunas Order #BDP-001 - CV Karya Mandiri (Banner Flexi)', amount: 580000, ref: 'BDP-001' },
            { id: 'cf-p2', date: d4, type: 'out', category: 'Bahan Baku', description: 'Pembelian Roll Flexi 280gr & Tinta CMYK 4 Liter', amount: 1450000, ref: 'PO-BHN-09' },
            { id: 'cf-p3', date: d2, type: 'in', category: 'DP Order Cetak', description: 'DP Order #BDP-002 - Kedai Kopi Senja (Stiker Vinyl)', amount: 250000, ref: 'BDP-002' },
            { id: 'cf-p4', date: d1, type: 'in', category: 'DP Order Cetak', description: 'DP Order #BDP-003 - Panitia Seminar Nasional (Brosur A5)', amount: 400000, ref: 'BDP-003' },
            { id: 'cf-p5', date: d0, type: 'in', category: 'DP Order Cetak', description: 'DP Order #BDP-004 - Toko Kue Melati (Spanduk Promo)', amount: 150000, ref: 'BDP-004' },
            { id: 'cf-p6', date: d0, type: 'out', category: 'Operasional', description: 'Servis Kepala Print Head & Listrik Workshop', amount: 320000, ref: 'OPR-P02' },
          ],
          data: {
            materials: [
              { id: 'mat-1', name: 'Banner Flexi China 280gr', mode: 'area', price: 25000, unit: 'm²' },
              { id: 'mat-2', name: 'Banner Flexi Korea 440gr', mode: 'area', price: 45000, unit: 'm²' },
              { id: 'mat-3', name: 'Stiker Vinyl Glossy / Matte', mode: 'area', price: 65000, unit: 'm²' },
              { id: 'mat-4', name: 'Art Paper 150gr (Brosur / Flyer A3+)', mode: 'sheet', price: 4500, unit: 'lembar' },
              { id: 'mat-5', name: 'Art Carton 260gr (Kartu Nama / Undangan)', mode: 'sheet', price: 6500, unit: 'lembar' },
            ],
            finishings: [
              { id: 'fin-1', name: 'Mata Ayam / Ring Lubang', price: 15000 },
              { id: 'fin-2', name: 'Laminasi Glossy / Doff', price: 35000 },
              { id: 'fin-3', name: 'Jasa Desain & Layout', price: 50000 },
              { id: 'fin-4', name: 'Potong Kiss-Cut / Die-Cut', price: 25000 },
            ],
            orders: [
              {
                id: 'ord-1',
                order_no: 'BDP-001',
                date: d6,
                customer_name: 'CV Karya Mandiri',
                customer_wa: '6281222334455',
                material_name: 'Banner Flexi Korea 440gr',
                mode: 'area',
                length: 4,
                width: 1.5,
                qty: 2,
                unit_price: 45000,
                finishing_notes: 'Mata Ayam + Lipat Pinggir',
                finishing_cost: 40000,
                total: 580000,
                paid: 580000,
                status: 'Selesai',
                payment_method: 'Transfer',
              },
              {
                id: 'ord-2',
                order_no: 'BDP-002',
                date: d2,
                customer_name: 'Kedai Kopi Senja',
                customer_wa: '6281333445566',
                material_name: 'Stiker Vinyl Glossy / Matte',
                mode: 'area',
                length: 2,
                width: 1,
                qty: 3,
                unit_price: 65000,
                finishing_notes: 'Laminasi Doff + Potong Kiss-Cut',
                finishing_cost: 60000,
                total: 450000,
                paid: 250000,
                status: 'Siap Diambil',
                payment_method: 'QRIS',
              },
              {
                id: 'ord-3',
                order_no: 'BDP-003',
                date: d1,
                customer_name: 'Panitia Seminar Nasional',
                customer_wa: '6281444556677',
                material_name: 'Art Paper 150gr (Brosur / Flyer A3+)',
                mode: 'sheet',
                length: 0,
                width: 0,
                qty: 150,
                unit_price: 4500,
                finishing_notes: 'Laminasi Glossy + Jasa Desain',
                finishing_cost: 85000,
                total: 760000,
                paid: 400000,
                status: 'Proses Cetak',
                payment_method: 'Transfer',
              },
              {
                id: 'ord-4',
                order_no: 'BDP-004',
                date: d0,
                customer_name: 'Toko Kue Melati',
                customer_wa: '6281555667788',
                material_name: 'Banner Flexi China 280gr',
                mode: 'area',
                length: 3,
                width: 1,
                qty: 2,
                unit_price: 25000,
                finishing_notes: 'Mata Ayam + Jasa Desain',
                finishing_cost: 65000,
                total: 215000,
                paid: 150000,
                status: 'Antrean Desain',
                payment_method: 'Tunai',
              },
            ],
          },
        },

        /* ---------------- TENANT 3: TOKO SEMBAKO BERKAH (Toko - Sisa 3 Hari) ---------------- */
        {
          id: 'tenant-toko-berkah',
          name: 'Toko Sembako Berkah',
          subdomain: 'sembakoberkah',
          app_type: 'toko',
          plan: 'Langganan Penuh',
          price_monthly: 39000,
          referred_by: 'aff-sari',
          referred_code: 'SARIUMKM',
          expired_date: offsetDateISO(3), // Hampir habis sisa 3 hari!
          suspended: false,
          created_at: offsetDateISO(-27),
          settings: {
            address: 'Jl. Raya Sawangan No. 45, Depok, Jawa Barat',
            admin_wa: '6281788990011',
            bank_account: 'BRI 0512-01-009876-50-3 a.n. H. Sutrisno (Toko Berkah)',
            logo: '',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_TOKO),
          },
          cashflow: [
            { id: 'cf-t1', date: d4, type: 'out', category: 'Belanja Stok', description: 'Kulakan Beras Premium & Minyak Goreng 2 Karton', amount: 1850000, ref: 'BEL-01' },
            { id: 'cf-t2', date: d2, type: 'in', category: 'Penjualan POS', description: 'Struk #TRX-1001 (Tunai)', amount: 214500, ref: 'TRX-1001' },
            { id: 'cf-t3', date: d1, type: 'in', category: 'Penjualan POS', description: 'Struk #TRX-1002 (QRIS)', amount: 168000, ref: 'TRX-1002' },
            { id: 'cf-t4', date: d0, type: 'in', category: 'Penjualan POS', description: 'Struk #TRX-1003 (Tunai)', amount: 147500, ref: 'TRX-1003' },
            { id: 'cf-t5', date: d0, type: 'in', category: 'Penjualan POS', description: 'Struk #TRX-1004 (QRIS)', amount: 112000, ref: 'TRX-1004' },
            { id: 'cf-t6', date: d0, type: 'out', category: 'Operasional', description: 'Token Listrik & Kantong Belanja', amount: 125000, ref: 'OPR-T04' },
          ],
          data: {
            products: [
              { id: 'prd-1', sku: 'SMB-001', name: 'Beras Pandan Wangi 5kg', category: 'Bahan Pokok', cost: 68000, price: 78000, stock: 18 },
              { id: 'prd-2', sku: 'SMB-002', name: 'Minyak Goreng Bimoli 2L', category: 'Bahan Pokok', cost: 32500, price: 37500, stock: 3 },
              { id: 'prd-3', sku: 'SMB-003', name: 'Gula Pasir Gulaku 1kg', category: 'Bahan Pokok', cost: 15500, price: 18500, stock: 24 },
              { id: 'prd-4', sku: 'SMB-004', name: 'Telur Ayam Negeri 1kg', category: 'Bahan Pokok', cost: 26000, price: 30000, stock: 12 },
              { id: 'prd-5', sku: 'SMB-005', name: 'Indomie Goreng (Isi 5)', category: 'Makanan Instan', cost: 14500, price: 17500, stock: 30 },
              { id: 'prd-6', sku: 'SMB-006', name: 'Kopi Kapal Api Special 165g', category: 'Minuman', cost: 13000, price: 16000, stock: 4 },
              { id: 'prd-7', sku: 'SMB-007', name: 'Kecap Manis Bango 520ml', category: 'Bumbu Dapur', cost: 21500, price: 25500, stock: 14 },
              { id: 'prd-8', sku: 'SMB-008', name: 'Gas LPG 3kg (Isi Ulang)', category: 'Kebutuhan Rumah', cost: 19000, price: 22000, stock: 2 },
            ],
            transactions: [
              {
                id: 'tx-1',
                receipt_no: 'TRX-1001',
                date: d2,
                time: '09:15',
                method: 'Tunai',
                discount: 0,
                subtotal: 214500,
                total: 214500,
                cost_total: 183500,
                profit: 31000,
                cash_received: 220000,
                change: 5500,
                items: [
                  { product_id: 'prd-1', sku: 'SMB-001', name: 'Beras Pandan Wangi 5kg', qty: 2, price: 78000, cost: 68000 },
                  { product_id: 'prd-3', sku: 'SMB-003', name: 'Gula Pasir Gulaku 1kg', qty: 2, price: 18500, cost: 15500 },
                  { product_id: 'prd-5', sku: 'SMB-005', name: 'Indomie Goreng (Isi 5)', qty: 1, price: 17500, cost: 14500 },
                ],
              },
              {
                id: 'tx-2',
                receipt_no: 'TRX-1002',
                date: d1,
                time: '14:32',
                method: 'QRIS',
                discount: 2000,
                subtotal: 170000,
                total: 168000,
                cost_total: 144500,
                profit: 23500,
                cash_received: 168000,
                change: 0,
                items: [
                  { product_id: 'prd-1', sku: 'SMB-001', name: 'Beras Pandan Wangi 5kg', qty: 1, price: 78000, cost: 68000 },
                  { product_id: 'prd-2', sku: 'SMB-002', name: 'Minyak Goreng Bimoli 2L', qty: 2, price: 37500, cost: 32500 },
                  { product_id: 'prd-5', sku: 'SMB-005', name: 'Indomie Goreng (Isi 5)', qty: 1, price: 17500, cost: 14500 },
                ],
              },
              {
                id: 'tx-3',
                receipt_no: 'TRX-1003',
                date: d0,
                time: '08:40',
                method: 'Tunai',
                discount: 0,
                subtotal: 147500,
                total: 147500,
                cost_total: 126500,
                profit: 21000,
                cash_received: 150000,
                change: 2500,
                items: [
                  { product_id: 'prd-4', sku: 'SMB-004', name: 'Telur Ayam Negeri 1kg', qty: 2, price: 30000, cost: 26000 },
                  { product_id: 'prd-2', sku: 'SMB-002', name: 'Minyak Goreng Bimoli 2L', qty: 1, price: 37500, cost: 32500 },
                  { product_id: 'prd-7', sku: 'SMB-007', name: 'Kecap Manis Bango 520ml', qty: 1, price: 25500, cost: 21500 },
                  { product_id: 'prd-8', sku: 'SMB-008', name: 'Gas LPG 3kg (Isi Ulang)', qty: 1, price: 22000, cost: 19000 },
                ],
              },
              {
                id: 'tx-4',
                receipt_no: 'TRX-1004',
                date: d0,
                time: '11:05',
                method: 'QRIS',
                discount: 0,
                subtotal: 112000,
                total: 112000,
                cost_total: 95000,
                profit: 17000,
                cash_received: 112000,
                change: 0,
                items: [
                  { product_id: 'prd-1', sku: 'SMB-001', name: 'Beras Pandan Wangi 5kg', qty: 1, price: 78000, cost: 68000 },
                  { product_id: 'prd-6', sku: 'SMB-006', name: 'Kopi Kapal Api Special 165g', qty: 2, price: 16000, cost: 13000 },
                ],
              },
            ],
          },
        },

        /* ---------------- TENANT 4: PAUD CERIA (Sekolah - Expired / Terkunci) ---------------- */
        {
          id: 'tenant-paud-ceria',
          name: 'PAUD Ceria',
          subdomain: 'paudceria',
          app_type: 'sekolah',
          plan: 'Langganan Penuh',
          price_monthly: 29000,
          referred_by: 'aff-dedi',
          referred_code: 'DEDISALES',
          expired_date: offsetDateISO(-5), // Expired 5 hari lalu -> memicu Layar Kunci Paywall
          suspended: false,
          created_at: offsetDateISO(-35),
          settings: {
            address: 'Jl. Melati Indah No. 7, Bogor, Jawa Barat',
            admin_wa: '6281911220099',
            bank_account: 'BRI 1122-01-004455-50-1 a.n. PAUD Ceria Bogor',
            logo: '',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_SEKOLAH),
            principal_name: 'Ibu Dra. Sri Wahyuni',
            treasurer_name: 'Lina Marlina',
          },
          cashflow: [
            { id: 'cf-pc1', date: d12, type: 'in', category: 'SPP Rutin', description: 'SPP Bulan Ini - Arka Pratama (TK A)', amount: 175000, ref: 'KWT-PC-01' },
          ],
          data: {
            students: [
              { id: 'pc-stu-1', nis: 'PAUD001', name: 'Arka Pratama', kelas: 'TK A', wali: 'Ibu Maya Sari', wa: '6281299001122', spp_amount: 175000 },
              { id: 'pc-stu-2', nis: 'PAUD002', name: 'Nayla Azzahra', kelas: 'TK B', wali: 'Bpk. Dimas Anggara', wa: '6281299001133', spp_amount: 175000 },
            ],
            bills: [
              { id: 'pc-bill-1', student_id: 'pc-stu-1', title: 'SPP Bulan ' + m, kind: 'rutin', amount: 175000, status: 'lunas', paid_at: d12, method: 'Tunai', receipt_no: 'KWT-PC-01' },
              { id: 'pc-bill-2', student_id: 'pc-stu-2', title: 'SPP Bulan ' + m, kind: 'rutin', amount: 175000, status: 'belum', paid_at: null, method: null, receipt_no: null },
            ],
            savings: [
              { id: 'pc-sav-1', student_id: 'pc-stu-1', date: d12, type: 'setor', amount: 100000, note: 'Tabungan awal' },
            ],
            teachers: [
              { id: 'pc-tch-1', name: 'Ibu Nita Kusuma, S.Pd', role: 'Guru Kelas TK A', gaji_pokok: 1600000, tunjangan: 200000, honor_per_jam: 20000, jam_mengajar: 10, potongan: 0, last_paid_month: '', last_slip_no: '' },
            ],
          },
        },

        /* ---------------- TENANT 5: BERSIH KILAT LAUNDRY (Laundry - Aktif) ---------------- */
        {
          id: 'tenant-bersih-kilat',
          name: 'Bersih Kilat Laundry',
          subdomain: 'bersihkilat',
          app_type: 'laundry',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          referred_by: 'aff-rizky',
          referred_code: 'RIZKYPRO',
          expired_date: offsetDateISO(28),
          suspended: false,
          created_at: offsetDateISO(-40),
          settings: {
            address: 'Jl. Kisamaun No. 45, Tangerang, Banten',
            admin_wa: '6281788990011',
            bank_account: 'BCA 6040-8812-33 a.n. Bersih Kilat Laundry',
            logo: '',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_LAUNDRY),
          },
          cashflow: [
            { id: 'cf-l1', date: d4, type: 'in', category: 'Pendapatan Laundry', description: 'Lunas Nota #LND-001 - Ibu Ratna Wulandari', amount: 49500, ref: 'LND-001' },
            { id: 'cf-l2', date: d2, type: 'out', category: 'Bahan Baku', description: 'Deterjen Cair 20L, Parfum Sakura & Plastik Packing', amount: 340000, ref: 'OPR-L01' },
            { id: 'cf-l3', date: d1, type: 'in', category: 'DP Laundry', description: 'DP Nota #LND-002 - Bpk. Fajar Nugroho', amount: 40000, ref: 'LND-002' },
            { id: 'cf-l4', date: d0, type: 'in', category: 'Pendapatan Laundry', description: 'Lunas Nota #LND-004 - Ibu Melisa Putri (QRIS)', amount: 72000, ref: 'LND-004' },
          ],
          data: {
            parfums: ['Sakura Fresh', 'Downy Mistique', 'Ocean Breeze', 'Lavender Soft', 'Tanpa Parfum'],
            services: [
              { id: 'srv-1', name: 'Cuci Kering Lipat Reguler', unit: 'kg', price: 7000, est_label: '2 Hari' },
              { id: 'srv-2', name: 'Cuci Komplit Setrika Uap', unit: 'kg', price: 9000, est_label: '2 Hari' },
              { id: 'srv-3', name: 'Cuci Express 6 Jam Selesai', unit: 'kg', price: 15000, est_label: '6 Jam' },
              { id: 'srv-4', name: 'Cuci Bed Cover Besar / Selimut', unit: 'pcs', price: 35000, est_label: '2 Hari' },
              { id: 'srv-5', name: 'Dry Clean Jas / Kebaya / Gaun', unit: 'pcs', price: 40000, est_label: '3 Hari' },
              { id: 'srv-6', name: 'Cuci Sepatu Deep Clean', unit: 'pasang', price: 30000, est_label: '2 Hari' },
            ],
            orders: [
              {
                id: 'lnd-ord-4',
                order_no: 'LND-004',
                date: d0,
                est_date: offsetDateISO(2),
                customer_name: 'Ibu Melisa Putri',
                customer_wa: '6281288001144',
                parfum: 'Lavender Soft',
                notes: 'Sepatu warna putih mohon hati-hati',
                items: [
                  { service_id: 'srv-1', service_name: 'Cuci Kering Lipat Reguler', unit: 'kg', price: 7000, qty: 6.0, subtotal: 42000 },
                  { service_id: 'srv-6', service_name: 'Cuci Sepatu Deep Clean', unit: 'pasang', price: 30000, qty: 1, subtotal: 30000 },
                ],
                total: 72000,
                paid: 72000,
                payment_method: 'QRIS',
                status: 'Antrean Cuci',
              },
              {
                id: 'lnd-ord-3',
                order_no: 'LND-003',
                date: d1,
                est_date: offsetDateISO(1),
                customer_name: 'Sdr. Dimas Saputra',
                customer_wa: '6281288001133',
                parfum: 'Ocean Breeze',
                notes: 'Kemeja kerja gantung hanger',
                items: [
                  { service_id: 'srv-2', service_name: 'Cuci Komplit Setrika Uap', unit: 'kg', price: 9000, qty: 4.0, subtotal: 36000 },
                ],
                total: 36000,
                paid: 0,
                payment_method: 'Bayar Nanti',
                status: 'Setrika & Packing',
              },
              {
                id: 'lnd-ord-2',
                order_no: 'LND-002',
                date: d1,
                est_date: d0,
                customer_name: 'Bpk. Fajar Nugroho',
                customer_wa: '6281288001122',
                parfum: 'Downy Mistique',
                notes: 'Ambil sore jam 17.00',
                items: [
                  { service_id: 'srv-3', service_name: 'Cuci Express 6 Jam Selesai', unit: 'kg', price: 15000, qty: 3.2, subtotal: 48000 },
                  { service_id: 'srv-4', service_name: 'Cuci Bed Cover Besar / Selimut', unit: 'pcs', price: 35000, qty: 1, subtotal: 35000 },
                ],
                total: 83000,
                paid: 40000,
                payment_method: 'Tunai',
                status: 'Siap Diambil',
              },
              {
                id: 'lnd-ord-1',
                order_no: 'LND-001',
                date: d4,
                est_date: d2,
                customer_name: 'Ibu Ratna Wulandari',
                customer_wa: '6281288001111',
                parfum: 'Sakura Fresh',
                notes: '',
                items: [
                  { service_id: 'srv-2', service_name: 'Cuci Komplit Setrika Uap', unit: 'kg', price: 9000, qty: 5.5, subtotal: 49500 },
                ],
                total: 49500,
                paid: 49500,
                payment_method: 'Transfer',
                status: 'Selesai / Diambil',
              },
            ],
          },
        },
        /* ---------------- TENANT 6: APOTEK SEHAT SENTOSA (Apotek - Aktif) ---------------- */
        {
          id: 'tenant-apotek-sehat',
          name: 'Apotek Sehat Sentosa',
          subdomain: 'apoteksehat',
          app_type: 'apotek',
          plan: 'Langganan Penuh',
          price_monthly: 69000,
          referred_by: 'aff-sari',
          referred_code: 'SARIUMKM',
          expired_date: offsetDateISO(32),
          suspended: false,
          created_at: offsetDateISO(-25),
          settings: {
            address: 'Jl. Pajajaran No. 88, Bogor, Jawa Barat',
            admin_wa: '6281899001122',
            bank_account: 'BCA 0953-2211-88 a.n. Apotek Sehat Sentosa',
            logo: '',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_APOTEK),
          },
          cashflow: [
            { id: 'cf-a1', date: d2, type: 'out', category: 'Kulakan PBF Obat', description: 'Restok Paracetamol, Amoxicillin & Vitamin C dari PBF', amount: 1450000, ref: 'PBF-001' },
            { id: 'cf-a2', date: d1, type: 'in', category: 'Tebus Resep Apotek', description: 'Nota APT-0001 - Ibu Nining Suryani (QRIS)', amount: 94000, ref: 'APT-0001' },
            { id: 'cf-a3', date: d0, type: 'in', category: 'Penjualan Obat Apotek', description: 'Nota APT-0002 - Bpk. Agus Salim (Tunai)', amount: 52000, ref: 'APT-0002' },
          ],
          data: {
            medicines: [
              { id: 'med-1', code: 'OBT-001', name: 'Paracetamol 500mg Kaplet', category: 'Obat Bebas', unit: 'strip', cost: 4500, price: 8000, stock: 45, batch_no: 'PCT-26A', exp_date: offsetDateISO(420), default_dosage: '3x1 kaplet sesudah makan' },
              { id: 'med-2', code: 'OBT-002', name: 'Amoxicillin 500mg Kapsul', category: 'Obat Keras / Resep', unit: 'strip', cost: 7500, price: 13000, stock: 28, batch_no: 'AMX-26B', exp_date: offsetDateISO(310), default_dosage: '3x1 kapsul harus dihabiskan' },
              { id: 'med-3', code: 'OBT-003', name: 'Antasida Doen Tablet Kunyah', category: 'Obat Bebas', unit: 'strip', cost: 4000, price: 7500, stock: 8, batch_no: 'ANT-25C', exp_date: offsetDateISO(55), default_dosage: '3x1 tablet kunyah sebelum makan' },
              { id: 'med-4', code: 'OBT-004', name: 'Cetirizine 10mg Tablet', category: 'Obat Keras / Resep', unit: 'strip', cost: 6000, price: 11000, stock: 22, batch_no: 'CTZ-26D', exp_date: offsetDateISO(280), default_dosage: '1x1 tablet malam hari' },
              { id: 'med-5', code: 'OBT-005', name: 'Vitamin C 500mg + Zinc', category: 'Vitamin & Suplemen', unit: 'botol', cost: 24000, price: 36000, stock: 16, batch_no: 'VTC-26E', exp_date: offsetDateISO(490), default_dosage: '1x1 tablet pagi sesudah makan' },
              { id: 'med-6', code: 'OBT-006', name: 'OBH Combi Batuk Berdahak 100ml', category: 'Bebas Terbatas', unit: 'botol', cost: 16500, price: 24000, stock: 6, batch_no: 'OBH-25F', exp_date: offsetDateISO(42), default_dosage: '3x1 sendok takar sesudah makan' },
              { id: 'med-7', code: 'ALK-001', name: 'Termometer Digital Medis', category: 'Alat Kesehatan', unit: 'pcs', cost: 28000, price: 45000, stock: 9, batch_no: 'TRM-26G', exp_date: offsetDateISO(900), default_dosage: '' },
            ],
            sales: [
              {
                id: 'apt-tx-2',
                receipt_no: 'APT-0002',
                date: d0,
                tx_mode: 'otc',
                patient_name: 'Bpk. Agus Salim',
                patient_wa: '6281277001122',
                doctor_name: '',
                recipe_no: '',
                items: [
                  { medicine_id: 'med-1', code: 'OBT-001', name: 'Paracetamol 500mg Kaplet', unit: 'strip', cost: 4500, price: 8000, qty: 2, dosage: '3x1 kaplet sesudah makan' },
                  { medicine_id: 'med-5', code: 'OBT-005', name: 'Vitamin C 500mg + Zinc', unit: 'botol', cost: 24000, price: 36000, qty: 1, dosage: '1x1 tablet pagi' },
                ],
                subtotal: 52000,
                embalase: 0,
                discount: 0,
                total: 52000,
                profit: 19000,
                method: 'Tunai',
                cash_received: 60000,
              },
              {
                id: 'apt-tx-1',
                receipt_no: 'APT-0001',
                date: d1,
                tx_mode: 'resep',
                patient_name: 'Ibu Nining Suryani',
                patient_wa: '6281277001133',
                doctor_name: 'dr. Hendra Wijaya',
                recipe_no: 'R/2026-041',
                items: [
                  { medicine_id: 'med-2', code: 'OBT-002', name: 'Amoxicillin 500mg Kapsul', unit: 'strip', cost: 7500, price: 13000, qty: 2, dosage: '3x1 kapsul dihabiskan' },
                  { medicine_id: 'med-4', code: 'OBT-004', name: 'Cetirizine 10mg Tablet', unit: 'strip', cost: 6000, price: 11000, qty: 1, dosage: '1x1 malam hari' },
                  { medicine_id: 'med-6', code: 'OBT-006', name: 'OBH Combi Batuk Berdahak 100ml', unit: 'botol', cost: 16500, price: 24000, qty: 2, dosage: '3x1 sendok takar' },
                ],
                subtotal: 85000,
                embalase: 9000,
                discount: 0,
                total: 94000,
                profit: 40000,
                method: 'QRIS',
                cash_received: 94000,
              },
            ],
          },
        },
        /* ---------------- TENANT 7: KLINIK & PMB BUNDA SEHAT (Klinik & Bidan - Aktif) ---------------- */
        {
          id: 'tenant-klinik-bunda',
          name: 'Klinik & PMB Bunda Sehat',
          subdomain: 'bundasehat',
          app_type: 'klinik',
          plan: 'Langganan Penuh',
          price_monthly: 69000,
          referred_by: 'aff-rizky',
          referred_code: 'RIZKYPRO',
          expired_date: offsetDateISO(40),
          suspended: false,
          created_at: offsetDateISO(-20),
          settings: {
            address: 'Jl. Pandanaran No. 32, Semarang, Jawa Tengah',
            admin_wa: '6281911223344',
            bank_account: 'BRI 0325-01-009912-50-4 a.n. Klinik Bunda Sehat',
            logo: '',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_KLINIK),
          },
          cashflow: [
            { id: 'cf-k1', date: d2, type: 'out', category: 'Alkes & BHP Klinik', description: 'Pembelian spuit, sarung tangan medis & strip gula darah', amount: 480000, ref: 'BHP-01' },
            { id: 'cf-k2', date: d1, type: 'in', category: 'Layanan Klinik / Bidan', description: 'Kunjungan ANT-001 - Ibu Rina Kartika (KIA & Kehamilan, QRIS)', amount: 150000, ref: 'ANT-001' },
            { id: 'cf-k3', date: d0, type: 'in', category: 'Layanan Klinik / Bidan', description: 'Kunjungan ANT-002 - Bpk. Slamet Riyadi (Poli Umum, Tunai)', amount: 85000, ref: 'ANT-002' },
          ],
          data: {
            practitioners: ['dr. Ratna Dewi', 'Bidan Siti Rahma, S.Tr.Keb'],
            services: [
              { id: 'ksv-1', name: 'Konsultasi & Pemeriksaan Dokter Umum', category: 'Poli Umum / Dokter', price: 50000 },
              { id: 'ksv-2', name: 'Pemeriksaan Kehamilan (ANC) Bidan', category: 'KIA & Kehamilan (Bidan)', price: 65000 },
              { id: 'ksv-3', name: 'USG 2D Kehamilan + Print', category: 'KIA & Kehamilan (Bidan)', price: 85000 },
              { id: 'ksv-4', name: 'Layanan Suntik KB 3 Bulan', category: 'KB & Kesehatan Ibu', price: 45000 },
              { id: 'ksv-5', name: 'Imunisasi Dasar Bayi / Anak', category: 'Imunisasi & Anak', price: 60000 },
              { id: 'ksv-6', name: 'Cek Gula Darah / Asam Urat / Kolesterol', category: 'Cek Lab Ringan', price: 30000 },
              { id: 'ksv-7', name: 'Paket Obat Oral Klinik (3 Hari)', category: 'Obat Klinik', price: 35000 },
            ],
            patients: [
              { id: 'pat-1', rm_no: 'RM-0001', name: 'Ibu Rina Kartika', age: 29, gender: 'P', wa: '6281399001101', allergy: 'Tidak ada' },
              { id: 'pat-2', rm_no: 'RM-0002', name: 'Bpk. Slamet Riyadi', age: 44, gender: 'L', wa: '6281399001102', allergy: 'Alergi Penisilin' },
              { id: 'pat-3', rm_no: 'RM-0003', name: 'Ibu Ayu Puspita', age: 26, gender: 'P', wa: '6281399001103', allergy: 'Tidak ada' },
              { id: 'pat-4', rm_no: 'RM-0004', name: 'An. Rafa Pratama', age: 4, gender: 'L', wa: '6281399001104', allergy: 'Tidak ada' },
            ],
            visits: [
              {
                id: 'vis-3',
                queue_no: 'ANT-003',
                date: d0,
                patient_id: 'pat-3',
                patient_rm: 'RM-0003',
                patient_name: 'Ibu Ayu Puspita',
                patient_wa: '6281399001103',
                poli: 'KB & Kesehatan Ibu',
                practitioner: 'Bidan Siti Rahma, S.Tr.Keb',
                complaint: 'Jadwal suntik KB rutin 3 bulan',
                bp: '115/75',
                temp: '36.5°C',
                weight: '54 kg',
                diagnosis: 'Akseptor KB Suntik 3 Bulan',
                prescription_notes: 'Kontrol ulang 12 minggu lagi',
                next_control: offsetDateISO(84),
                items: [{ service_id: 'ksv-4', name: 'Layanan Suntik KB 3 Bulan', price: 45000, qty: 1 }],
                total: 45000,
                payment_status: 'belum',
                payment_method: '',
                status: 'Menunggu Bayar',
              },
              {
                id: 'vis-2',
                queue_no: 'ANT-002',
                date: d0,
                patient_id: 'pat-2',
                patient_rm: 'RM-0002',
                patient_name: 'Bpk. Slamet Riyadi',
                patient_wa: '6281399001102',
                poli: 'Poli Umum / Dokter',
                practitioner: 'dr. Ratna Dewi',
                complaint: 'Demam, batuk ringan & pusing 2 hari',
                bp: '130/85',
                temp: '37.8°C',
                weight: '71 kg',
                diagnosis: 'ISPA Ringan',
                prescription_notes: 'Paracetamol 3x1, Vitamin B Kompleks 1x1, banyak minum air hangat',
                next_control: offsetDateISO(5),
                items: [
                  { service_id: 'ksv-1', name: 'Konsultasi & Pemeriksaan Dokter Umum', price: 50000, qty: 1 },
                  { service_id: 'ksv-7', name: 'Paket Obat Oral Klinik (3 Hari)', price: 35000, qty: 1 },
                ],
                total: 85000,
                payment_status: 'lunas',
                payment_method: 'Tunai',
                status: 'Selesai',
              },
              {
                id: 'vis-1',
                queue_no: 'ANT-001',
                date: d1,
                patient_id: 'pat-1',
                patient_rm: 'RM-0001',
                patient_name: 'Ibu Rina Kartika',
                patient_wa: '6281399001101',
                poli: 'KIA & Kehamilan (Bidan)',
                practitioner: 'Bidan Siti Rahma, S.Tr.Keb',
                complaint: 'Kontrol ANC rutin kehamilan 28 minggu',
                bp: '110/70',
                temp: '36.6°C',
                weight: '61 kg',
                diagnosis: 'G1P0A0 Hamil 28 Minggu Sehat, DJJ 144x/mnt',
                prescription_notes: 'Tablet Tambah Darah 1x1 malam, Kalsium 1x1 pagi',
                next_control: offsetDateISO(14),
                items: [
                  { service_id: 'ksv-2', name: 'Pemeriksaan Kehamilan (ANC) Bidan', price: 65000, qty: 1 },
                  { service_id: 'ksv-3', name: 'USG 2D Kehamilan + Print', price: 85000, qty: 1 },
                ],
                total: 150000,
                payment_status: 'lunas',
                payment_method: 'QRIS',
                status: 'Selesai',
              },
            ],
          },
        },
        /* ---------------- TENANT 8: BENGKEL MAJU JAYA MOTOR (Bengkel - Aktif) ---------------- */
        {
          id: 'tenant-bengkel-maju',
          name: 'Bengkel Maju Jaya Motor',
          subdomain: 'majujayamotor',
          app_type: 'bengkel',
          plan: 'Langganan Penuh',
          price_monthly: 39000,
          referred_by: 'aff-dedi',
          referred_code: 'DEDISALES',
          expired_date: offsetDateISO(35),
          suspended: false,
          created_at: offsetDateISO(-18),
          settings: {
            address: 'Jl. Raya Darmo No. 74, Surabaya, Jawa Timur',
            admin_wa: '6281566778899',
            bank_account: 'Mandiri 142-00-8811223-4 a.n. Bengkel Maju Jaya Motor',
            logo: '',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_BENGKEL),
          },
          cashflow: [
            { id: 'cf-b1', date: d4, type: 'out', category: 'Kulakan Sparepart & Oli', description: 'Stok Oli MPX2, Kampas Rem & Busi NGK', amount: 1850000, ref: 'SUP-B01' },
            { id: 'cf-b2', date: d1, type: 'in', category: 'Servis & Sparepart Bengkel', description: 'WO-001 - L 4821 XZ (Bpk. Wahyu, QRIS)', amount: 140000, ref: 'WO-001' },
            { id: 'cf-b3', date: d0, type: 'in', category: 'DP Servis Bengkel', description: 'WO-002 - L 2190 AB (Sdr. Kevin, Tunai)', amount: 100000, ref: 'WO-002' },
          ],
          data: {
            mechanics: ['Bang Rudi', 'Mas Agus', 'Pak Joko'],
            services: [
              { id: 'bsv-1', name: 'Servis Ringan + Cek Rem & Rantai', price: 45000 },
              { id: 'bsv-2', name: 'Servis CVT & Bersihkan Injektor', price: 75000 },
              { id: 'bsv-3', name: 'Jasa Ganti Oli & Filter', price: 15000 },
              { id: 'bsv-4', name: 'Jasa Ganti Kampas Rem / Ban', price: 25000 },
              { id: 'bsv-5', name: 'Tune Up Mobil / Cek Kelistrikan', price: 150000 },
            ],
            parts: [
              { id: 'prt-1', sku: 'OLI-001', name: 'Oli Mesin AHM MPX2 0.8L Matic', cost: 44000, price: 60000, stock: 24 },
              { id: 'prt-2', sku: 'OLI-002', name: 'Oli Gardan Matic 120ml', cost: 13000, price: 20000, stock: 18 },
              { id: 'prt-3', sku: 'REM-001', name: 'Kampas Rem Depan Cakram Ori', cost: 38000, price: 55000, stock: 4 },
              { id: 'prt-4', sku: 'CVT-001', name: 'V-Belt + Roller Set Matic', cost: 115000, price: 155000, stock: 5 },
              { id: 'prt-5', sku: 'BSI-001', name: 'Busi NGK Standar', cost: 16000, price: 25000, stock: 15 },
            ],
            orders: [
              {
                id: 'wo-3',
                wo_no: 'WO-003',
                date: d0,
                plate_no: 'L 5518 KL',
                vehicle_model: 'Yamaha NMAX 155',
                odometer: '18.400',
                customer_name: 'Ibu Lestari',
                customer_wa: '6281233445511',
                mechanic: 'Mas Agus',
                warranty: '14 Hari',
                complaint: 'Servis berkala & rem depan agak dalam',
                items: [
                  { ref_id: 'bsv-1', kind: 'service', name: 'Servis Ringan + Cek Rem & Rantai', price: 45000, qty: 1, subtotal: 45000 },
                  { ref_id: 'prt-3', kind: 'part', name: 'Kampas Rem Depan Cakram Ori', price: 55000, qty: 1, subtotal: 55000 },
                ],
                total: 100000,
                paid: 0,
                payment_method: 'Bayar Nanti',
                status: 'Dikerjakan',
              },
              {
                id: 'wo-2',
                wo_no: 'WO-002',
                date: d0,
                plate_no: 'L 2190 AB',
                vehicle_model: 'Honda Vario 160',
                odometer: '32.100',
                customer_name: 'Sdr. Kevin Pratama',
                customer_wa: '6281233445522',
                mechanic: 'Bang Rudi',
                warranty: '14 Hari',
                complaint: 'Tarikan CVT gredek saat macet, ganti V-Belt & oli',
                items: [
                  { ref_id: 'bsv-2', kind: 'service', name: 'Servis CVT & Bersihkan Injektor', price: 75000, qty: 1, subtotal: 75000 },
                  { ref_id: 'prt-4', kind: 'part', name: 'V-Belt + Roller Set Matic', price: 155000, qty: 1, subtotal: 155000 },
                  { ref_id: 'prt-1', kind: 'part', name: 'Oli Mesin AHM MPX2 0.8L Matic', price: 60000, qty: 1, subtotal: 60000 },
                ],
                total: 290000,
                paid: 100000,
                payment_method: 'Tunai',
                status: 'Siap Diambil',
              },
              {
                id: 'wo-1',
                wo_no: 'WO-001',
                date: d1,
                plate_no: 'L 4821 XZ',
                vehicle_model: 'Honda Beat Street',
                odometer: '12.600',
                customer_name: 'Bpk. Wahyu Hidayat',
                customer_wa: '6281233445533',
                mechanic: 'Pak Joko',
                warranty: '7 Hari',
                complaint: 'Ganti oli mesin, oli gardan & servis rutin',
                items: [
                  { ref_id: 'bsv-1', kind: 'service', name: 'Servis Ringan + Cek Rem & Rantai', price: 45000, qty: 1, subtotal: 45000 },
                  { ref_id: 'prt-1', kind: 'part', name: 'Oli Mesin AHM MPX2 0.8L Matic', price: 60000, qty: 1, subtotal: 60000 },
                  { ref_id: 'prt-2', kind: 'part', name: 'Oli Gardan Matic 120ml', price: 20000, qty: 1, subtotal: 20000 },
                  { ref_id: 'bsv-3', kind: 'service', name: 'Jasa Ganti Oli & Filter', price: 15000, qty: 1, subtotal: 15000 },
                ],
                total: 140000,
                paid: 140000,
                payment_method: 'QRIS',
                status: 'Selesai / Diambil',
              },
            ],
          },
        },
      ],
    };
  }

  /* ========================================================================
     5. API DATA LAYER (Clean localStorage CRUD ready to swap with fetch())
     ======================================================================== */
  let MEMORY_FALLBACK_DB = null;

  function safeStorageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  const API = {
    _read() {
      try {
        const raw = safeStorageGet(STORAGE_KEY);
        if (!raw) {
          if (MEMORY_FALLBACK_DB) return MEMORY_FALLBACK_DB;
          const seed = createSeedDatabase();
          MEMORY_FALLBACK_DB = seed;
          safeStorageSet(STORAGE_KEY, JSON.stringify(seed));
          return seed;
        }
        const parsed = JSON.parse(raw);
        let dirty = false;
        // Auto-migrate: ensure demo tenants for laundry, apotek, klinik & bengkel exist in legacy localStorage sessions
        if (parsed && Array.isArray(parsed.tenants)) {
          const demoIdsToEnsure = [
            'tenant-bersih-kilat',
            'tenant-apotek-sehat',
            'tenant-klinik-bunda',
            'tenant-bengkel-maju',
          ];
          const missingIds = demoIdsToEnsure.filter((id) => !parsed.tenants.some((t) => t.id === id));
          if (missingIds.length > 0) {
            const seed = createSeedDatabase();
            missingIds.forEach((id) => {
              const found = seed.tenants.find((t) => t.id === id);
              if (found) {
                parsed.tenants.push(found);
                dirty = true;
              }
            });
          }
        }
        // Auto-migrate: normalize legacy Starter/Pro tenants to single flat plan without overriding custom Super Admin pricing
        if (parsed && Array.isArray(parsed.tenants)) {
          const defaultMonthly = Number((parsed.platform_config || {}).price_monthly) || 29000;
          parsed.tenants.forEach((t) => {
            const singlePricing = BUKAS_CONFIG.pricing[t.app_type] || BUKAS_CONFIG.pricing.sekolah;
            if (t.plan !== singlePricing.plan) {
              t.plan = singlePricing.plan;
              t.price_monthly = defaultMonthly;
              dirty = true;
            }
          });
        }
        // Auto-migrate: sync legacy bukas.id platform_config & backfill new Super Admin platform settings
        if (parsed) {
          if (!parsed.platform_config) {
            parsed.platform_config = createSeedDatabase().platform_config;
            dirty = true;
          } else {
            const pc = parsed.platform_config;
            if (typeof pc.owner_name === 'string' && pc.owner_name.toLowerCase().includes('bukas')) {
              pc.owner_name = BUKAS_CONFIG.ownerName;
              pc.owner_bank = BUKAS_CONFIG.ownerBank;
              pc.owner_qris_static = BUKAS_CONFIG.ownerQrisStatic;
              dirty = true;
            }
            const defaults = createSeedDatabase().platform_config;
            const hadAppPrices = Boolean(pc.app_prices && typeof pc.app_prices === 'object');
            const keysToBackfill = [
              'brand_name',
              'owner_email',
              'price_monthly',
              'app_prices',
              'yearly_months',
              'tax_enabled',
              'tax_rate',
              'warning_days',
              'demo_public_enabled',
              'announcement_enabled',
              'announcement_text',
              'announcement_tone',
              'enabled_apps',
              'app_taglines',
              'faqs',
              'role_permissions',
              'auth',
            ];
            keysToBackfill.forEach((k) => {
              if (pc[k] === undefined) {
                pc[k] = defaults[k];
                dirty = true;
              }
            });
            // Ensure all 7 app_prices keys exist and migrate legacy flat-29rb tenants when upgrading to tiered app_prices
            ['sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel'].forEach((appKey) => {
              if (pc.app_prices && !(Number(pc.app_prices[appKey]) > 0)) {
                pc.app_prices[appKey] = defaults.app_prices[appKey];
                dirty = true;
              }
            });
            if (!hadAppPrices && Array.isArray(parsed.tenants)) {
              parsed.tenants.forEach((t) => {
                const tiered = defaults.app_prices[t.app_type];
                if (tiered && Number(t.price_monthly) === 29000 && tiered !== 29000) {
                  t.price_monthly = tiered;
                  dirty = true;
                }
              });
            }
            // Backfill newly added verticals (apotek, klinik, bengkel) into enabled_apps, app_taglines & role_permissions
            ['apotek', 'klinik', 'bengkel'].forEach((appKey) => {
              if (pc.enabled_apps && pc.enabled_apps[appKey] === undefined) {
                pc.enabled_apps[appKey] = true;
                dirty = true;
              }
              if (pc.app_taglines && !pc.app_taglines[appKey]) {
                pc.app_taglines[appKey] = BUKAS_CONFIG.appMeta[appKey].tagline;
                dirty = true;
              }
              if (pc.role_permissions && !pc.role_permissions[appKey]) {
                pc.role_permissions[appKey] = JSON.parse(JSON.stringify(BUKAS_CONFIG.defaultRolePermissions[appKey]));
                dirty = true;
              }
            });
            if (Array.isArray(pc.faqs)) {
              pc.faqs.forEach((item) => {
                if (item && typeof item.a === 'string') {
                  if (item.a.includes('untuk semua aplikasi')) {
                    item.a = item.a.replace('untuk semua aplikasi', 'per aplikasi');
                    dirty = true;
                  }
                  if (item.a.includes('(cukup Rp 29.000/bulan per aplikasi)')) {
                    item.a = item.a.replace('(cukup Rp 29.000/bulan per aplikasi)', '(mulai Rp 29.000/bulan per aplikasi)');
                    dirty = true;
                  }
                }
              });
            }
          }
        }
        // Auto-migrate: add Affiliate module structures for existing localStorage sessions
        if (parsed && (!parsed.affiliate_settings || !Array.isArray(parsed.affiliates) || !Array.isArray(parsed.affiliate_commissions))) {
          const seed = createSeedDatabase();
          if (!parsed.affiliate_settings) parsed.affiliate_settings = seed.affiliate_settings;
          if (!Array.isArray(parsed.affiliates)) parsed.affiliates = seed.affiliates;
          if (!Array.isArray(parsed.affiliate_commissions)) parsed.affiliate_commissions = seed.affiliate_commissions;
          if (Array.isArray(parsed.tenants)) {
            const refMap = {
              'tenant-sdit-alhikmah': { referred_by: 'aff-rizky', referred_code: 'RIZKYPRO' },
              'tenant-bintang-printing': { referred_by: 'aff-sari', referred_code: 'SARIUMKM' },
              'tenant-toko-berkah': { referred_by: 'aff-sari', referred_code: 'SARIUMKM' },
              'tenant-paud-ceria': { referred_by: 'aff-dedi', referred_code: 'DEDISALES' },
              'tenant-bersih-kilat': { referred_by: 'aff-rizky', referred_code: 'RIZKYPRO' },
            };
            parsed.tenants.forEach((t) => {
              if (t.referred_by === undefined && refMap[t.id]) {
                t.referred_by = refMap[t.id].referred_by;
                t.referred_code = refMap[t.id].referred_code;
              }
            });
          }
          dirty = true;
        }
        // Auto-migrate: fix legacy 5919BERSIH KILAT LAUNDRY length -> 5920
        if (parsed && Array.isArray(parsed.tenants)) {
          parsed.tenants.forEach((t) => {
            if (t.settings && typeof t.settings.qris_static === 'string' && t.settings.qris_static.includes('5919BERSIH KILAT LAUNDRY')) {
              const fixedRaw = t.settings.qris_static.replace('5919BERSIH KILAT LAUNDRY', '5920BERSIH KILAT LAUNDRY');
              const idx63 = fixedRaw.lastIndexOf('6304');
              const base = idx63 !== -1 ? fixedRaw.slice(0, idx63 + 4) : fixedRaw;
              t.settings.qris_static = QRISUtil.finalizeStatic(base);
              dirty = true;
            }
          });
        }
        // Auto-migrate: sanitize any unsafe tenant logo strings
        if (parsed && Array.isArray(parsed.tenants)) {
          parsed.tenants.forEach((t) => {
            if (t.settings && typeof t.settings.logo === 'string' && t.settings.logo) {
              const safe = sanitizeLogoUrl(t.settings.logo);
              if (safe !== t.settings.logo) {
                t.settings.logo = safe;
                dirty = true;
              }
            }
          });
        }
        if (dirty) {
          safeStorageSet(STORAGE_KEY, JSON.stringify(parsed));
        }
        MEMORY_FALLBACK_DB = parsed;
        return parsed;
      } catch (e) {
        const seed = MEMORY_FALLBACK_DB || createSeedDatabase();
        MEMORY_FALLBACK_DB = seed;
        safeStorageSet(STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
    },

    _write(db) {
      MEMORY_FALLBACK_DB = db;
      safeStorageSet(STORAGE_KEY, JSON.stringify(db));
      return db;
    },

    init() {
      return this._read();
    },

    resetDemo() {
      const seed = createSeedDatabase();
      return this._write(seed);
    },

    getPlatformConfig() {
      return this._read().platform_config;
    },

    updatePlatformConfig(partial) {
      const db = this._read();
      const cur = db.platform_config || createSeedDatabase().platform_config;
      const next = Object.assign({}, cur, partial);
      if (partial.owner_wa !== undefined) {
        next.owner_wa = normalizePhone(partial.owner_wa);
      }
      if (partial.owner_qris_static !== undefined) {
        next.owner_qris_static = QRISUtil.finalizeStatic(partial.owner_qris_static);
      }
      if (partial.price_monthly !== undefined) {
        next.price_monthly = Math.max(1000, Math.round(Number(partial.price_monthly) || 29000));
      }
      if (partial.app_prices && typeof partial.app_prices === 'object') {
        const mergedPrices = Object.assign({}, cur.app_prices || createSeedDatabase().platform_config.app_prices);
        Object.keys(partial.app_prices).forEach((k) => {
          const val = Number(partial.app_prices[k]);
          if (Number.isFinite(val) && val >= 1000) {
            mergedPrices[k] = Math.round(val);
          }
        });
        next.app_prices = mergedPrices;
        const vals = Object.values(mergedPrices).filter((v) => Number(v) > 0);
        if (vals.length > 0) next.price_monthly = Math.min.apply(null, vals);
      }
      if (partial.yearly_months !== undefined) {
        next.yearly_months = Math.min(12, Math.max(6, Math.round(Number(partial.yearly_months) || 10)));
      }
      if (partial.warning_days !== undefined) {
        next.warning_days = Math.min(30, Math.max(1, Math.round(Number(partial.warning_days) || 5)));
      }
      if (partial.tax_enabled !== undefined) {
        next.tax_enabled = Boolean(partial.tax_enabled);
      }
      if (partial.tax_rate !== undefined) {
        const parsedRate = Number(partial.tax_rate);
        next.tax_rate = Number.isFinite(parsedRate) ? Math.min(30, Math.max(0, Math.round(parsedRate * 100) / 100)) : 11;
      }
      db.platform_config = next;
      this._write(db);
      return next;
    },

    getAppPrice(appKey, cfg) {
      return getAppPrice(appKey, cfg || this.getPlatformConfig());
    },

    calculateTax(subtotal, cfg) {
      return calculateTax(subtotal, cfg || this.getPlatformConfig());
    },

    getRolePermissions(scope, tenant) {
      const schema = BUKAS_CONFIG.roleSchemas[scope];
      const base = (BUKAS_CONFIG.defaultRolePermissions && BUKAS_CONFIG.defaultRolePermissions[scope]) || {};
      const pc = this.getPlatformConfig() || {};
      const platformScope = (pc.role_permissions && pc.role_permissions[scope]) || {};
      const tenantScope =
        tenant && tenant.settings && tenant.settings.role_permissions && typeof tenant.settings.role_permissions === 'object'
          ? tenant.settings.role_permissions
          : null;
      const result = {};
      if (!schema) return result;
      schema.roles.forEach((r) => {
        result[r.id] = {};
        const lockedForRole = (schema.lockedCells && schema.lockedCells[r.id]) || [];
        schema.permissions.forEach((p) => {
          if (lockedForRole.includes(p.id)) {
            result[r.id][p.id] = true;
            return;
          }
          if (tenantScope && tenantScope[r.id] && typeof tenantScope[r.id][p.id] === 'boolean') {
            result[r.id][p.id] = tenantScope[r.id][p.id];
          } else if (platformScope[r.id] && typeof platformScope[r.id][p.id] === 'boolean') {
            result[r.id][p.id] = platformScope[r.id][p.id];
          } else {
            result[r.id][p.id] = Boolean(base[r.id] && base[r.id][p.id]);
          }
        });
      });
      return result;
    },

    hasPermission(scope, roleId, permId, tenant) {
      const matrix = this.getRolePermissions(scope, tenant);
      if (!matrix[roleId]) return true;
      return Boolean(matrix[roleId][permId]);
    },

    updatePlatformRolePermissions(scope, matrix) {
      const schema = BUKAS_CONFIG.roleSchemas[scope];
      if (!schema) return null;
      const db = this._read();
      if (!db.platform_config) db.platform_config = createSeedDatabase().platform_config;
      if (!db.platform_config.role_permissions) {
        db.platform_config.role_permissions = JSON.parse(JSON.stringify(BUKAS_CONFIG.defaultRolePermissions));
      }
      const clean = {};
      schema.roles.forEach((r) => {
        clean[r.id] = {};
        const lockedForRole = (schema.lockedCells && schema.lockedCells[r.id]) || [];
        schema.permissions.forEach((p) => {
          clean[r.id][p.id] = lockedForRole.includes(p.id) ? true : Boolean(matrix && matrix[r.id] && matrix[r.id][p.id]);
        });
      });
      db.platform_config.role_permissions[scope] = clean;
      this._write(db);
      return clean;
    },

    resetPlatformRolePermissions(scope) {
      const def = BUKAS_CONFIG.defaultRolePermissions[scope];
      if (!def) return null;
      return this.updatePlatformRolePermissions(scope, JSON.parse(JSON.stringify(def)));
    },

    updateTenantRolePermissions(tenantId, matrixOrNull) {
      return this.updateTenant(tenantId, (t) => {
        if (!t.settings) t.settings = {};
        if (!matrixOrNull) {
          delete t.settings.role_permissions;
          return;
        }
        const schema = BUKAS_CONFIG.roleSchemas[t.app_type];
        if (!schema) return;
        const clean = {};
        schema.roles.forEach((r) => {
          clean[r.id] = {};
          const lockedForRole = (schema.lockedCells && schema.lockedCells[r.id]) || [];
          schema.permissions.forEach((p) => {
            clean[r.id][p.id] = lockedForRole.includes(p.id)
              ? true
              : Boolean(matrixOrNull && matrixOrNull[r.id] && matrixOrNull[r.id][p.id]);
          });
        });
        t.settings.role_permissions = clean;
      });
    },

    /* ---------- AUTH: PLATFORM (/admin) & TENANT SUBDOMAINS ---------- */
    getTenantBySubdomain(subdomainRaw) {
      const slug = AuthUtil.validateSubdomainSlug(subdomainRaw);
      if (!slug) return null;
      return this.getTenants().find((t) => String(t.subdomain || '').trim().toLowerCase() === slug) || null;
    },

    getPlatformAuth() {
      const pc = this.getPlatformConfig() || {};
      const auth = pc.auth && typeof pc.auth === 'object' ? pc.auth : { initialized: false, users: [] };
      const users = Array.isArray(auth.users) ? auth.users : [];
      return {
        initialized: Boolean(auth.initialized && users.length > 0),
        users: users.map((u) => ({
          id: u.id,
          username: u.username,
          name: u.name,
          role: u.role,
          created_at: u.created_at || '',
        })),
      };
    },

    async claimPlatformOwner({ username, name, password }) {
      const normUser = AuthUtil.normalizeUsername(username);
      const cleanName = String(name || 'Owner Platform').trim().slice(0, 120);
      const pw = String(password || '');
      if (!normUser || normUser.length < 3) return { error: 'Username atau email minimal 3 karakter.' };
      if (pw.trim().length < 6 || pw.length > 128) return { error: 'Kata sandi harus 6–128 karakter.' };

      const db = this._read();
      if (!db.platform_config) db.platform_config = createSeedDatabase().platform_config;
      const curAuth = db.platform_config.auth || { initialized: false, users: [] };
      if (curAuth.initialized && Array.isArray(curAuth.users) && curAuth.users.length > 0) {
        return { error: 'Akun Owner Platform sudah diaktifkan sebelumnya. Silakan login.' };
      }

      const salt = AuthUtil.generateSalt();
      const hash = await AuthUtil.hashPassword(pw, salt);
      const ownerRecord = {
        id: 'pu-' + Date.now(),
        username: normUser,
        name: cleanName,
        role: 'owner',
        salt,
        hash,
        created_at: todayISO(),
      };
      db.platform_config.auth = { initialized: true, users: [ownerRecord] };
      this._write(db);
      return { ok: true, user: { id: ownerRecord.id, username: ownerRecord.username, name: ownerRecord.name, role: ownerRecord.role } };
    },

    async createPlatformUser({ username, name, role, password }) {
      const normUser = AuthUtil.normalizeUsername(username);
      const cleanName = String(name || '').trim().slice(0, 120);
      const pw = String(password || '');
      const validRoles = (BUKAS_CONFIG.platformRoles || []).map((r) => r.id);
      if (!normUser || normUser.length < 3) return { error: 'Username/email minimal 3 karakter.' };
      if (!cleanName) return { error: 'Nama pengguna wajib diisi.' };
      if (!validRoles.includes(role)) return { error: 'Role platform tidak valid.' };
      if (pw.trim().length < 6 || pw.length > 128) return { error: 'Kata sandi harus 6–128 karakter.' };

      const db = this._read();
      if (!db.platform_config) db.platform_config = createSeedDatabase().platform_config;
      if (!db.platform_config.auth || !Array.isArray(db.platform_config.auth.users)) {
        db.platform_config.auth = { initialized: false, users: [] };
      }
      if (db.platform_config.auth.users.some((u) => u.username === normUser)) {
        return { error: `Username "${normUser}" sudah terdaftar.` };
      }
      const salt = AuthUtil.generateSalt();
      const hash = await AuthUtil.hashPassword(pw, salt);
      const rec = {
        id: 'pu-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        username: normUser,
        name: cleanName,
        role,
        salt,
        hash,
        created_at: todayISO(),
      };
      db.platform_config.auth.users.push(rec);
      db.platform_config.auth.initialized = true;
      this._write(db);
      return { ok: true, user: { id: rec.id, username: rec.username, name: rec.name, role: rec.role } };
    },

    deletePlatformUser(userId) {
      const db = this._read();
      const users = (db.platform_config && db.platform_config.auth && db.platform_config.auth.users) || [];
      const target = users.find((u) => u.id === userId);
      if (!target) return { error: 'Akun tidak ditemukan.' };
      const ownerCount = users.filter((u) => u.role === 'owner').length;
      if (target.role === 'owner' && ownerCount <= 1) {
        return { error: 'Minimal harus tersisa 1 akun Owner / Super Admin.' };
      }
      db.platform_config.auth.users = users.filter((u) => u.id !== userId);
      this._write(db);
      return { ok: true };
    },

    async authenticatePlatform(username, password) {
      const normUser = AuthUtil.normalizeUsername(username);
      const pw = String(password || '');
      const rateKey = 'platform:' + (normUser || '_anon');
      const lockMsg = AuthUtil.checkLoginRateLimit(rateKey);
      if (lockMsg) return { error: lockMsg };
      if (!normUser || pw.length === 0 || pw.length > 128) {
        AuthUtil.recordLoginFailure(rateKey);
        return { error: 'Username atau kata sandi tidak sesuai.' };
      }
      const db = this._read();
      const users = (db.platform_config && db.platform_config.auth && db.platform_config.auth.users) || [];
      const matched = users.find((u) => u.username === normUser);
      if (!matched) {
        AuthUtil.recordLoginFailure(rateKey);
        return { error: 'Username atau kata sandi tidak sesuai.' };
      }
      const valid = await AuthUtil.verifyPassword(pw, matched.salt, matched.hash);
      if (!valid) {
        AuthUtil.recordLoginFailure(rateKey);
        return { error: 'Username atau kata sandi tidak sesuai.' };
      }
      AuthUtil.clearLoginFailures(rateKey);
      return { ok: true, user: { id: matched.id, username: matched.username, name: matched.name, role: matched.role } };
    },

    getTenantAuth(tenantId) {
      const t = this.getTenant(tenantId);
      const auth = t && t.settings && t.settings.auth && typeof t.settings.auth === 'object' ? t.settings.auth : { initialized: false, users: [] };
      const users = Array.isArray(auth.users) ? auth.users : [];
      return {
        initialized: Boolean(auth.initialized && users.length > 0),
        users: users.map((u) => ({
          id: u.id,
          username: u.username,
          name: u.name,
          role: u.role,
          created_at: u.created_at || '',
        })),
      };
    },

    async claimTenantAdmin(tenantId, { username, name, password }) {
      const t = this.getTenant(tenantId);
      if (!t) return { error: 'Tenant tidak ditemukan.' };
      const normUser = AuthUtil.normalizeUsername(username);
      const cleanName = String(name || 'Admin ' + t.name).trim().slice(0, 120);
      const pw = String(password || '');
      if (!normUser || normUser.length < 3) return { error: 'Username atau email minimal 3 karakter.' };
      if (pw.trim().length < 6 || pw.length > 128) return { error: 'Kata sandi harus 6–128 karakter.' };

      const curAuth = (t.settings && t.settings.auth) || { initialized: false, users: [] };
      if (curAuth.initialized && Array.isArray(curAuth.users) && curAuth.users.length > 0) {
        return { error: 'Akun admin subdomain ini sudah diaktifkan. Silakan login.' };
      }
      const meta = BUKAS_CONFIG.appMeta[t.app_type] || BUKAS_CONFIG.appMeta.sekolah;
      const primaryRole = meta.roles[0].id;
      const salt = AuthUtil.generateSalt();
      const hash = await AuthUtil.hashPassword(pw, salt);
      const adminRec = {
        id: 'tu-' + Date.now(),
        username: normUser,
        name: cleanName,
        role: primaryRole,
        salt,
        hash,
        created_at: todayISO(),
      };
      this.updateTenant(tenantId, (tenant) => {
        if (!tenant.settings) tenant.settings = {};
        tenant.settings.auth = { initialized: true, users: [adminRec] };
      });
      return { ok: true, user: { id: adminRec.id, username: adminRec.username, name: adminRec.name, role: adminRec.role } };
    },

    async createTenantUser(tenantId, { username, name, role, password }) {
      const t = this.getTenant(tenantId);
      if (!t) return { error: 'Tenant tidak ditemukan.' };
      const meta = BUKAS_CONFIG.appMeta[t.app_type] || BUKAS_CONFIG.appMeta.sekolah;
      const validRoles = meta.roles.map((r) => r.id);
      const normUser = AuthUtil.normalizeUsername(username);
      const cleanName = String(name || '').trim().slice(0, 120);
      const pw = String(password || '');
      if (!normUser || normUser.length < 3) return { error: 'Username/email minimal 3 karakter.' };
      if (!cleanName) return { error: 'Nama pengguna wajib diisi.' };
      if (!validRoles.includes(role)) return { error: 'Role tidak valid untuk aplikasi ini.' };
      if (pw.trim().length < 6 || pw.length > 128) return { error: 'Kata sandi harus 6–128 karakter.' };

      const existing = (t.settings && t.settings.auth && Array.isArray(t.settings.auth.users) && t.settings.auth.users) || [];
      if (existing.some((u) => u.username === normUser)) {
        return { error: `Username "${normUser}" sudah terdaftar di subdomain ini.` };
      }
      const salt = AuthUtil.generateSalt();
      const hash = await AuthUtil.hashPassword(pw, salt);
      const rec = {
        id: 'tu-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        username: normUser,
        name: cleanName,
        role,
        salt,
        hash,
        created_at: todayISO(),
      };
      this.updateTenant(tenantId, (tenant) => {
        if (!tenant.settings) tenant.settings = {};
        if (!tenant.settings.auth || !Array.isArray(tenant.settings.auth.users)) {
          tenant.settings.auth = { initialized: true, users: [] };
        }
        tenant.settings.auth.users.push(rec);
        tenant.settings.auth.initialized = true;
      });
      return { ok: true, user: { id: rec.id, username: rec.username, name: rec.name, role: rec.role } };
    },

    deleteTenantUser(tenantId, userId) {
      const t = this.getTenant(tenantId);
      if (!t) return { error: 'Tenant tidak ditemukan.' };
      const meta = BUKAS_CONFIG.appMeta[t.app_type] || BUKAS_CONFIG.appMeta.sekolah;
      const primaryRole = meta.roles[0].id;
      const users = (t.settings && t.settings.auth && Array.isArray(t.settings.auth.users) && t.settings.auth.users) || [];
      const target = users.find((u) => u.id === userId);
      if (!target) return { error: 'Akun tidak ditemukan.' };
      const primaryCount = users.filter((u) => u.role === primaryRole).length;
      if (target.role === primaryRole && primaryCount <= 1) {
        return { error: `Minimal harus tersisa 1 akun ${meta.roles[0].label}.` };
      }
      this.updateTenant(tenantId, (tenant) => {
        tenant.settings.auth.users = users.filter((u) => u.id !== userId);
      });
      return { ok: true };
    },

    async authenticateTenant(tenantId, username, password) {
      const t = this.getTenant(tenantId);
      if (!t) return { error: 'Subdomain pelanggan tidak ditemukan.' };
      const normUser = AuthUtil.normalizeUsername(username);
      const pw = String(password || '');
      const rateKey = 'tenant:' + t.id + ':' + (normUser || '_anon');
      const lockMsg = AuthUtil.checkLoginRateLimit(rateKey);
      if (lockMsg) return { error: lockMsg };
      if (!normUser || pw.length === 0 || pw.length > 128) {
        AuthUtil.recordLoginFailure(rateKey);
        return { error: 'Username atau kata sandi tidak sesuai.' };
      }
      const users = (t.settings && t.settings.auth && Array.isArray(t.settings.auth.users) && t.settings.auth.users) || [];
      const matched = users.find((u) => u.username === normUser);
      if (!matched) {
        AuthUtil.recordLoginFailure(rateKey);
        return { error: 'Username atau kata sandi tidak sesuai.' };
      }
      const valid = await AuthUtil.verifyPassword(pw, matched.salt, matched.hash);
      if (!valid) {
        AuthUtil.recordLoginFailure(rateKey);
        return { error: 'Username atau kata sandi tidak sesuai.' };
      }
      AuthUtil.clearLoginFailures(rateKey);
      return { ok: true, user: { id: matched.id, username: matched.username, name: matched.name, role: matched.role } };
    },

    syncAllTenantsPrice(newPriceOrMap) {
      const db = this._read();
      const pc = db.platform_config || createSeedDatabase().platform_config;
      let count = 0;
      if (newPriceOrMap && typeof newPriceOrMap === 'object') {
        pc.app_prices = Object.assign({}, pc.app_prices || {}, newPriceOrMap);
        db.platform_config = pc;
        (db.tenants || []).forEach((t) => {
          t.price_monthly = getAppPrice(t.app_type, pc);
          count += 1;
        });
        this._write(db);
        return { mode: 'per_app', count };
      }
      if (typeof newPriceOrMap === 'number' && newPriceOrMap >= 1000) {
        const price = Math.round(newPriceOrMap);
        (db.tenants || []).forEach((t) => {
          t.price_monthly = price;
          count += 1;
        });
        if (db.platform_config) db.platform_config.price_monthly = price;
        this._write(db);
        return { mode: 'flat', price, count };
      }
      (db.tenants || []).forEach((t) => {
        t.price_monthly = getAppPrice(t.app_type, pc);
        count += 1;
      });
      this._write(db);
      return { mode: 'per_app', count };
    },

    deleteTenant(id) {
      const db = this._read();
      if (!Array.isArray(db.tenants) || db.tenants.length <= 1) {
        return { error: 'Minimal harus tersisa 1 tenant aktif di sistem.' };
      }
      const idx = db.tenants.findIndex((t) => t.id === id);
      if (idx === -1) return { error: 'Tenant tidak ditemukan.' };
      const removed = db.tenants.splice(idx, 1)[0];
      this._write(db);
      return { ok: true, removed };
    },

    exportDatabaseJSON() {
      const db = sanitizePlainObject(this._read());
      if (db && db.platform_config && db.platform_config.auth) {
        db.platform_config.auth = { initialized: false, users: [] };
      }
      if (db && Array.isArray(db.tenants)) {
        db.tenants.forEach((t) => {
          if (t && t.settings && t.settings.auth) {
            t.settings.auth = { initialized: false, users: [] };
          }
        });
      }
      return JSON.stringify(db, null, 2);
    },

    importDatabaseJSON(rawJson) {
      try {
        const text = String(rawJson || '');
        if (text.length > 5 * 1024 * 1024) {
          return { error: 'Ukuran file backup terlalu besar (maksimal 5 MB).' };
        }
        const rawParsed = JSON.parse(text);
        const parsed = sanitizePlainObject(rawParsed);
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tenants) || parsed.tenants.length === 0) {
          return { error: 'File JSON tidak valid: daftar tenants tidak ditemukan atau kosong.' };
        }
        const currentDb = this._read();
        const currentPlatformAuth =
          currentDb && currentDb.platform_config && currentDb.platform_config.auth
            ? currentDb.platform_config.auth
            : { initialized: false, users: [] };
        const currentTenantAuthMap = {};
        (currentDb.tenants || []).forEach((ct) => {
          if (ct && ct.id && ct.settings && ct.settings.auth) {
            currentTenantAuthMap[ct.id] = ct.settings.auth;
          }
        });

        const allowedApps = ['sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel'];
        const cleanTenants = [];
        const seenSubs = new Set();
        for (let i = 0; i < parsed.tenants.length; i++) {
          const t = parsed.tenants[i];
          if (!t || typeof t !== 'object') continue;
          const slug = AuthUtil.validateSubdomainSlug(t.subdomain);
          const appType = allowedApps.includes(t.app_type) ? t.app_type : 'sekolah';
          if (!slug || seenSubs.has(slug)) continue;
          seenSubs.add(slug);
          t.subdomain = slug;
          t.app_type = appType;
          t.id = String(t.id || 'tenant-' + slug).slice(0, 64);
          t.name = String(t.name || slug).trim().slice(0, 150);
          t.settings = t.settings && typeof t.settings === 'object' ? t.settings : {};
          t.settings.logo = sanitizeLogoUrl(t.settings.logo);
          t.settings.auth = currentTenantAuthMap[t.id] || { initialized: false, users: [] };
          t.cashflow = Array.isArray(t.cashflow) ? t.cashflow : [];
          t.data = t.data && typeof t.data === 'object' ? t.data : {};
          cleanTenants.push(t);
        }
        if (cleanTenants.length === 0) {
          return { error: 'Tidak ada data tenant valid yang ditemukan di file backup.' };
        }
        parsed.tenants = cleanTenants;
        if (!parsed.platform_config || typeof parsed.platform_config !== 'object') {
          parsed.platform_config = createSeedDatabase().platform_config;
        }
        // Preserve existing platform auth credentials so backup import cannot hijack /admin accounts
        parsed.platform_config.auth = currentPlatformAuth;

        this._write(parsed);
        const normalized = this._read();
        return { ok: true, tenantCount: normalized.tenants.length };
      } catch (err) {
        return { error: 'Gagal membaca JSON: ' + (err && err.message ? err.message : 'Format rusak') };
      }
    },

    getStorageStats() {
      const db = this._read();
      const raw = safeStorageGet(STORAGE_KEY) || JSON.stringify(db || {});
      let totalCashflow = 0;
      let totalRecords = 0;
      (db.tenants || []).forEach((t) => {
        totalCashflow += Array.isArray(t.cashflow) ? t.cashflow.length : 0;
        if (t.data) {
          Object.keys(t.data).forEach((k) => {
            if (Array.isArray(t.data[k])) totalRecords += t.data[k].length;
          });
        }
      });
      return {
        bytes: raw.length,
        kb: Math.max(1, Math.round((raw.length / 1024) * 10) / 10),
        tenants: (db.tenants || []).length,
        affiliates: (db.affiliates || []).length,
        commissions: (db.affiliate_commissions || []).length,
        totalCashflow,
        totalRecords,
      };
    },

    getTenants() {
      return this._read().tenants;
    },

    getTenant(id) {
      return this._read().tenants.find((t) => t.id === id) || null;
    },

    updateTenant(id, updaterFn) {
      const db = this._read();
      const idx = db.tenants.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      updaterFn(db.tenants[idx]);
      this._write(db);
      return db.tenants[idx];
    },

    createTenant({ name, subdomain, app_type, admin_wa, duration_days, referred_by }) {
      const db = this._read();
      const matched = BUKAS_CONFIG.pricing[app_type] || BUKAS_CONFIG.pricing.sekolah;
      const cleanSub = (subdomain || name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 24) || 'tenant' + Date.now().toString().slice(-4);

      const id = 'tenant-' + cleanSub + '-' + Date.now().toString().slice(-4);
      const qrisSample =
        app_type === 'sekolah'
          ? SAMPLE_STATIC_QRIS_SEKOLAH
          : app_type === 'percetakan'
          ? SAMPLE_STATIC_QRIS_PERCETAKAN
          : app_type === 'laundry'
          ? SAMPLE_STATIC_QRIS_LAUNDRY
          : app_type === 'apotek'
          ? SAMPLE_STATIC_QRIS_APOTEK
          : app_type === 'klinik'
          ? SAMPLE_STATIC_QRIS_KLINIK
          : app_type === 'bengkel'
          ? SAMPLE_STATIC_QRIS_BENGKEL
          : SAMPLE_STATIC_QRIS_TOKO;

      let appData = {};
      if (app_type === 'sekolah') {
        appData = {
          students: [
            { id: 'stu-init-1', nis: '2026001', name: 'Siswa Contoh Pertama', kelas: '1A', wali: 'Orang Tua Siswa', wa: admin_wa || '6281200000001', spp_amount: 250000 },
          ],
          bills: [
            { id: 'bill-init-1', student_id: 'stu-init-1', title: 'SPP Bulan ' + currentMonthISO(), kind: 'rutin', amount: 250000, status: 'belum', paid_at: null, method: null, receipt_no: null },
          ],
          savings: [],
          teachers: [
            { id: 'tch-init-1', name: 'Guru Contoh Pertama', role: 'Wali Kelas', gaji_pokok: 2000000, tunjangan: 250000, honor_per_jam: 25000, jam_mengajar: 12, potongan: 0, last_paid_month: '', last_slip_no: '' },
          ],
        };
      } else if (app_type === 'percetakan') {
        appData = {
          materials: [
            { id: 'mat-init-1', name: 'Banner Flexi 280gr', mode: 'area', price: 25000, unit: 'm²' },
            { id: 'mat-init-2', name: 'Stiker Vinyl Glossy', mode: 'area', price: 60000, unit: 'm²' },
            { id: 'mat-init-3', name: 'Art Paper 150gr A3+', mode: 'sheet', price: 4500, unit: 'lembar' },
          ],
          finishings: [
            { id: 'fin-1', name: 'Mata Ayam', price: 15000 },
            { id: 'fin-2', name: 'Laminasi Glossy / Doff', price: 30000 },
            { id: 'fin-3', name: 'Jasa Desain', price: 50000 },
          ],
          orders: [],
        };
      } else if (app_type === 'laundry') {
        appData = {
          parfums: ['Sakura Fresh', 'Downy Mistique', 'Ocean Breeze', 'Lavender Soft', 'Tanpa Parfum'],
          services: [
            { id: 'srv-init-1', name: 'Cuci Kering Lipat Reguler', unit: 'kg', price: 7000, est_label: '2 Hari' },
            { id: 'srv-init-2', name: 'Cuci Komplit Setrika Uap', unit: 'kg', price: 9000, est_label: '2 Hari' },
            { id: 'srv-init-3', name: 'Cuci Express 6 Jam', unit: 'kg', price: 15000, est_label: '6 Jam' },
            { id: 'srv-init-4', name: 'Cuci Bed Cover Besar', unit: 'pcs', price: 35000, est_label: '2 Hari' },
          ],
          orders: [],
        };
      } else if (app_type === 'apotek') {
        appData = {
          medicines: [
            { id: 'med-init-1', code: 'OBT-001', name: 'Paracetamol 500mg Kaplet', category: 'Obat Bebas', unit: 'strip', cost: 4500, price: 8000, stock: 30, batch_no: 'PCT-01', exp_date: offsetDateISO(365), default_dosage: '3x1 sesudah makan' },
            { id: 'med-init-2', code: 'OBT-002', name: 'Vitamin C 500mg', category: 'Vitamin & Suplemen', unit: 'botol', cost: 20000, price: 32000, stock: 15, batch_no: 'VTC-01', exp_date: offsetDateISO(400), default_dosage: '1x1 pagi hari' },
          ],
          sales: [],
        };
      } else if (app_type === 'klinik') {
        appData = {
          practitioners: ['dr. Pemeriksa Utama', 'Bidan Pelaksana'],
          services: [
            { id: 'ksv-init-1', name: 'Konsultasi Dokter Umum', category: 'Poli Umum / Dokter', price: 50000 },
            { id: 'ksv-init-2', name: 'Pemeriksaan Kehamilan (ANC) Bidan', category: 'KIA & Kehamilan (Bidan)', price: 65000 },
            { id: 'ksv-init-3', name: 'Paket Obat Oral Klinik', category: 'Obat Klinik', price: 35000 },
          ],
          patients: [],
          visits: [],
        };
      } else if (app_type === 'bengkel') {
        appData = {
          mechanics: ['Mekanik 1', 'Mekanik 2'],
          services: [
            { id: 'bsv-init-1', name: 'Servis Ringan Berkala', price: 45000 },
            { id: 'bsv-init-2', name: 'Jasa Ganti Oli', price: 15000 },
          ],
          parts: [
            { id: 'prt-init-1', sku: 'OLI-001', name: 'Oli Mesin Matic 0.8L', cost: 44000, price: 60000, stock: 20 },
            { id: 'prt-init-2', sku: 'REM-001', name: 'Kampas Rem Depan', cost: 35000, price: 50000, stock: 10 },
          ],
          orders: [],
        };
      } else {
        appData = {
          products: [
            { id: 'prd-init-1', sku: 'PRD-001', name: 'Produk Contoh 1', category: 'Umum', cost: 10000, price: 15000, stock: 25 },
            { id: 'prd-init-2', sku: 'PRD-002', name: 'Produk Contoh 2', category: 'Umum', cost: 18000, price: 24000, stock: 10 },
          ],
          transactions: [],
        };
      }

      const aff = referred_by
        ? (db.affiliates || []).find((a) => a.id === referred_by || a.code === String(referred_by).toUpperCase())
        : null;
      const days = Number(duration_days) || 30;

      const pc = db.platform_config || {};
      const globalMonthly = getAppPrice(app_type, pc);
      const yearlyMonths = Number(pc.yearly_months) || 10;

      const newTenant = {
        id,
        name: name.trim(),
        subdomain: cleanSub,
        app_type,
        plan: matched.plan,
        price_monthly: globalMonthly,
        referred_by: aff ? aff.id : '',
        referred_code: aff ? aff.code : '',
        expired_date: offsetDateISO(days),
        suspended: false,
        created_at: todayISO(),
        settings: {
          address: 'Indonesia',
          admin_wa: normalizePhone(admin_wa || '6281200000000'),
          bank_account: 'Belum diatur',
          logo: '',
          qris_static: QRISUtil.finalizeStatic(qrisSample),
          principal_name: 'Kepala Sekolah',
          treasurer_name: 'Bendahara',
        },
        cashflow: [],
        data: appData,
      };

      db.tenants.push(newTenant);

      // Catat komisi affiliate otomatis saat closing tenant baru
      if (aff && aff.status === 'active') {
        const isYear = days >= 365;
        const saleAmount = isYear ? globalMonthly * yearlyMonths : globalMonthly;
        const pct = Number(aff.commission_pct) || Number((db.affiliate_settings || {}).default_commission_pct) || 20;
        const commAmount = Math.round((saleAmount * pct) / 100);
        if (!Array.isArray(db.affiliate_commissions)) db.affiliate_commissions = [];
        db.affiliate_commissions.unshift({
          id: 'comm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
          affiliate_id: aff.id,
          tenant_id: newTenant.id,
          tenant_name: newTenant.name,
          app_type: newTenant.app_type,
          event_type: isYear ? 'Closing Baru (1 Tahun)' : 'Closing Baru (1 Bulan)',
          sale_amount: saleAmount,
          commission_pct: pct,
          commission_amount: commAmount,
          status: 'pending',
          created_at: todayISO(),
          paid_at: null,
          payout_ref: '',
        });
      }

      this._write(db);
      return newTenant;
    },

    extendSubscription(id, addDays) {
      const db = this._read();
      const idx = db.tenants.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      const tenant = db.tenants[idx];
      const now = new Date();
      now.setHours(12, 0, 0, 0);
      const currentExp = new Date(tenant.expired_date + 'T12:00:00');
      const base = currentExp > now ? currentExp : now;
      base.setDate(base.getDate() + addDays);
      tenant.expired_date = base.toISOString().slice(0, 10);
      tenant.suspended = false;

      // Catat komisi recurring affiliate otomatis jika mode recurring aktif
      const affSettings = db.affiliate_settings || { commission_mode: 'recurring', default_commission_pct: 20 };
      const yearlyMonths = Number((db.platform_config || {}).yearly_months) || 10;
      if (tenant.referred_by && affSettings.commission_mode === 'recurring') {
        const aff = (db.affiliates || []).find((a) => a.id === tenant.referred_by && a.status === 'active');
        if (aff) {
          const isYear = addDays >= 365;
          const monthlyPrice = Number(tenant.price_monthly) || getAppPrice(tenant.app_type, db.platform_config);
          const saleAmount = isYear ? monthlyPrice * yearlyMonths : monthlyPrice;
          const pct = Number(aff.commission_pct) || Number(affSettings.default_commission_pct) || 20;
          const commAmount = Math.round((saleAmount * pct) / 100);
          if (!Array.isArray(db.affiliate_commissions)) db.affiliate_commissions = [];
          db.affiliate_commissions.unshift({
            id: 'comm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
            affiliate_id: aff.id,
            tenant_id: tenant.id,
            tenant_name: tenant.name,
            app_type: tenant.app_type,
            event_type: isYear ? 'Perpanjangan +1 Tahun' : 'Perpanjangan +30 Hari',
            sale_amount: saleAmount,
            commission_pct: pct,
            commission_amount: commAmount,
            status: 'pending',
            created_at: todayISO(),
            paid_at: null,
            payout_ref: '',
          });
        }
      }

      this._write(db);
      return tenant;
    },

    toggleSuspend(id) {
      return this.updateTenant(id, (tenant) => {
        tenant.suspended = !tenant.suspended;
      });
    },

    /* ---------------- AFFILIATE PROGRAM CRUD (SUPER ADMIN OWNER) ---------------- */
    getAffiliateSettings() {
      const db = this._read();
      return db.affiliate_settings || { default_commission_pct: 20, commission_mode: 'recurring', min_payout: 50000 };
    },

    updateAffiliateSettings(partial) {
      const db = this._read();
      db.affiliate_settings = Object.assign(
        { default_commission_pct: 20, commission_mode: 'recurring', min_payout: 50000 },
        db.affiliate_settings || {},
        partial
      );
      this._write(db);
      return db.affiliate_settings;
    },

    getAffiliates() {
      const db = this._read();
      return db.affiliates || [];
    },

    getAffiliate(id) {
      return this.getAffiliates().find((a) => a.id === id) || null;
    },

    getAffiliateByCode(code) {
      if (!code) return null;
      const clean = String(code).trim().toUpperCase();
      return this.getAffiliates().find((a) => a.code.toUpperCase() === clean) || null;
    },

    createAffiliate({ name, code, wa, bank, commission_pct, note }) {
      const db = this._read();
      if (!Array.isArray(db.affiliates)) db.affiliates = [];
      const defaultPct = Number((db.affiliate_settings || {}).default_commission_pct) || 20;
      let cleanCode = String(code || name || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '')
        .slice(0, 14);
      if (!cleanCode) cleanCode = 'MITRA' + Date.now().toString().slice(-4);
      if (db.affiliates.some((a) => a.code.toUpperCase() === cleanCode)) {
        cleanCode = cleanCode.slice(0, 10) + Date.now().toString().slice(-3);
      }
      const item = {
        id: 'aff-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
        name: String(name || '').trim(),
        code: cleanCode,
        wa: normalizePhone(wa || ''),
        bank: String(bank || 'Belum diisi').trim(),
        commission_pct: Math.min(80, Math.max(1, Number(commission_pct) || defaultPct)),
        status: 'active',
        clicks: 0,
        joined_at: todayISO(),
        note: String(note || '').trim(),
      };
      db.affiliates.unshift(item);
      this._write(db);
      return item;
    },

    updateAffiliate(id, partial) {
      const db = this._read();
      const idx = (db.affiliates || []).findIndex((a) => a.id === id);
      if (idx === -1) return null;
      const cur = db.affiliates[idx];
      if (partial.code !== undefined) {
        const cleanCode = String(partial.code)
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '')
          .slice(0, 14);
        if (cleanCode && !db.affiliates.some((a, i) => i !== idx && a.code.toUpperCase() === cleanCode)) {
          cur.code = cleanCode;
        }
      }
      if (partial.name !== undefined) cur.name = String(partial.name).trim();
      if (partial.wa !== undefined) cur.wa = normalizePhone(partial.wa);
      if (partial.bank !== undefined) cur.bank = String(partial.bank).trim();
      if (partial.commission_pct !== undefined) cur.commission_pct = Math.min(80, Math.max(1, Number(partial.commission_pct) || 20));
      if (partial.status !== undefined) cur.status = partial.status === 'inactive' ? 'inactive' : 'active';
      if (partial.note !== undefined) cur.note = String(partial.note).trim();
      this._write(db);
      return cur;
    },

    toggleAffiliateStatus(id) {
      const db = this._read();
      const aff = (db.affiliates || []).find((a) => a.id === id);
      if (!aff) return null;
      aff.status = aff.status === 'active' ? 'inactive' : 'active';
      this._write(db);
      return aff;
    },

    trackAffiliateClick(code) {
      const db = this._read();
      const clean = String(code || '').trim().toUpperCase();
      const aff = (db.affiliates || []).find((a) => a.code.toUpperCase() === clean && a.status === 'active');
      if (!aff) return null;
      aff.clicks = (Number(aff.clicks) || 0) + 1;
      this._write(db);
      return aff;
    },

    getCommissions() {
      const db = this._read();
      return db.affiliate_commissions || [];
    },

    payAffiliateCommissions(affiliateId, payoutRef) {
      const db = this._read();
      const list = db.affiliate_commissions || [];
      const ref = String(payoutRef || '').trim() || 'TRF-AFF-' + Date.now().toString().slice(-4);
      let totalPaid = 0;
      let count = 0;
      list.forEach((c) => {
        if (c.affiliate_id === affiliateId && c.status === 'pending') {
          c.status = 'paid';
          c.paid_at = todayISO();
          c.payout_ref = ref;
          totalPaid += Number(c.commission_amount) || 0;
          count += 1;
        }
      });
      if (count > 0) {
        this._write(db);
      }
      return { totalPaid, count, ref };
    },

    paySingleCommission(commissionId) {
      const db = this._read();
      const item = (db.affiliate_commissions || []).find((c) => c.id === commissionId);
      if (!item || item.status === 'paid') return null;
      item.status = 'paid';
      item.paid_at = todayISO();
      item.payout_ref = 'TRF-AFF-' + Date.now().toString().slice(-4);
      this._write(db);
      return item;
    },

    addCashflow(tenantId, entry) {
      const cleanType = entry && entry.type === 'out' ? 'out' : 'in';
      const numAmt = Number(entry && entry.amount);
      const safeAmount = Number.isFinite(numAmt) ? Math.max(0, Math.round(numAmt)) : 0;
      return this.updateTenant(tenantId, (tenant) => {
        if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
        tenant.cashflow.push({
          id: 'cf-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          date: (entry && entry.date) || todayISO(),
          type: cleanType,
          category: String((entry && entry.category) || (cleanType === 'in' ? 'Pemasukan' : 'Operasional')).slice(0, 100),
          description: String((entry && entry.description) || '-').slice(0, 255),
          amount: safeAmount,
          ref: String((entry && entry.ref) || '-').slice(0, 80),
        });
      });
    },

    deleteCashflow(tenantId, cashflowId) {
      return this.updateTenant(tenantId, (tenant) => {
        if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
        tenant.cashflow = tenant.cashflow.filter((c) => c.id !== cashflowId);
      });
    },

    updateSettings(tenantId, partialSettings) {
      return this.updateTenant(tenantId, (tenant) => {
        const cleanPartial = sanitizePlainObject(partialSettings || {});
        if ('logo' in cleanPartial) {
          cleanPartial.logo = sanitizeLogoUrl(cleanPartial.logo);
        }
        if ('auth' in cleanPartial) {
          delete cleanPartial.auth;
        }
        tenant.settings = Object.assign({}, tenant.settings, cleanPartial);
      });
    },
  };

  /* ========================================================================
     6. FORMATTERS, HELPERS & CHART REGISTRY
     ======================================================================== */
  function formatRp(num) {
    const val = Math.round(Number(num) || 0);
    const abs = Math.abs(val).toLocaleString('id-ID');
    return (val < 0 ? '-Rp ' : 'Rp ') + abs;
  }

  function formatDateID(iso) {
    if (!iso) return '-';
    const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function daysRemaining(expiredDateISO) {
    const today = new Date(todayISO() + 'T12:00:00');
    const exp = new Date(expiredDateISO + 'T12:00:00');
    return Math.round((exp - today) / (1000 * 60 * 60 * 24));
  }

  function getTenantStatus(tenant) {
    if (tenant.suspended) {
      return { code: 'suspended', label: 'Dikunci / Suspend', days: daysRemaining(tenant.expired_date), locked: true };
    }
    const days = daysRemaining(tenant.expired_date);
    if (days < 0) {
      return { code: 'expired', label: 'Expired', days, locked: true };
    }
    const warnDays = Number((API.getPlatformConfig() || {}).warning_days) || 5;
    if (days <= warnDays) {
      return { code: 'warning', label: 'Hampir Habis (' + days + ' hr)', days, locked: false };
    }
    return { code: 'active', label: 'Aktif (' + days + ' hr)', days, locked: false };
  }

  function normalizePhone(phone) {
    let digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return BUKAS_CONFIG.ownerWa;
    if (digits.startsWith('0')) digits = '62' + digits.slice(1);
    if (!digits.startsWith('62')) digits = '62' + digits;
    return digits;
  }

  function buildWaUrl(phone, message) {
    return 'https://wa.me/' + normalizePhone(phone) + '?text=' + encodeURIComponent(message || '');
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeLogoUrl(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 512000) return '';
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
      return trimmed;
    }
    if (/^(\/[a-z0-9_-]+)?\/src\/assets\/images\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
      return trimmed;
    }
    return '';
  }

  function sanitizePlainObject(value, depth) {
    const level = typeof depth === 'number' ? depth : 0;
    if (level > 12 || value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
      return value.map((item) => sanitizePlainObject(item, level + 1));
    }
    const out = {};
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = sanitizePlainObject(value[k], level + 1);
    }
    return out;
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  const ChartRegistry = {
    instances: {},
    register(canvasId, config) {
      if (this.instances[canvasId]) {
        try {
          this.instances[canvasId].destroy();
        } catch (e) {}
        delete this.instances[canvasId];
      }
      const el = document.getElementById(canvasId);
      if (!el || typeof window.Chart !== 'function') return null;
      const chart = new window.Chart(el.getContext('2d'), config);
      this.instances[canvasId] = chart;
      return chart;
    },
    destroyAll() {
      Object.keys(this.instances).forEach((k) => {
        try {
          this.instances[k].destroy();
        } catch (e) {}
      });
      this.instances = {};
    },
  };

  /* ========================================================================
     7. SHARED GLOBAL UI MODALS (Toast, WA Preview, Print Preview, QRIS)
     ======================================================================== */
  const UI = {
    /**
     * Bespoke Typographic SVG Brand Logo for mdigi.my.id
     * Filosofi:
     * - Monogram 'm' 3 pilar bertumbuh = Manajemen Digital & pembukuan rapi multi-usaha
     * - Lengkungan Cyan = aliran transaksi digital ringan tanpa instalasi
     * - Titik Emerald = 100% dana pembayaran QRIS langsung ke rekening usaha Anda (0% potongan)
     */
    renderBrandLogo(opts) {
      const dark = Boolean(opts && opts.dark);
      const size = (opts && opts.size) || 'md'; // 'sm' | 'md' | 'lg'
      const boxCls = size === 'lg' ? 'w-12 h-12' : size === 'sm' ? 'w-7 h-7' : 'w-9 h-9';
      const mainTextCls =
        size === 'lg'
          ? 'text-3xl tracking-[-0.045em]'
          : size === 'sm'
          ? 'text-base tracking-[-0.035em]'
          : 'text-xl tracking-[-0.04em]';
      const domainTextCls = size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-xs' : 'text-sm';
      const wordColor = dark ? 'text-white' : 'text-slate-900';
      const domainColor = dark ? 'text-cyan-400' : 'text-cyan-600';
      const pillBg = dark ? '#1e293b' : '#0f172a';
      const pillStroke = dark ? '#334155' : '#0f172a';

      return `
        <span class="inline-flex items-center gap-2.5 select-none shrink-0" aria-label="mdigi.my.id">
          <svg class="${boxCls} shrink-0" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true">
            <rect x="1" y="1" width="38" height="38" rx="10" fill="${pillBg}" stroke="${pillStroke}" stroke-width="1.5"/>
            <!-- 3 Pilar Bertumbuh membentuk huruf 'm' (Multi-Usaha & Arus Kas Naik) -->
            <path d="M9.5 29V18.5C9.5 16.0147 11.5147 14 14 14C16.4853 14 18.5 16.0147 18.5 18.5V29" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M18.5 29V16C18.5 13.5147 20.5147 11.5 23 11.5C25.4853 11.5 27.5 13.5147 27.5 16V29" stroke="#22d3ee" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
            <!-- Baseline Pembukuan Presisi -->
            <path d="M8.5 32.5H31.5" stroke="#334155" stroke-width="1.4" stroke-linecap="round"/>
            <!-- Titik Pertumbuhan Emerald (100% Dana Masuk Rekening, 0% Potongan) -->
            <circle cx="30.5" cy="10" r="3.2" fill="#10b981"/>
          </svg>
          <span class="inline-flex items-baseline leading-none">
            <span class="font-display font-extrabold ${mainTextCls} ${wordColor}">mdigi</span><span class="font-mono font-bold ${domainTextCls} ${domainColor} ml-0.5">.my.id</span>
          </span>
        </span>
      `;
    },

    toast(message, type) {
      const root = document.getElementById('toast-root');
      if (!root) return;
      const tone =
        type === 'error'
          ? 'bg-slate-900 text-white border-rose-500'
          : type === 'warning'
          ? 'bg-slate-900 text-white border-amber-500'
          : 'bg-slate-900 text-white border-emerald-500';
      const iconName = type === 'error' ? 'alert-circle' : type === 'warning' ? 'alert-triangle' : 'check-circle-2';
      const iconColor = type === 'error' ? 'text-rose-400' : type === 'warning' ? 'text-amber-400' : 'text-emerald-400';

      const el = document.createElement('div');
      el.className = `toast-anim pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm ${tone}`;
      el.innerHTML = `
        <i data-lucide="${iconName}" class="w-4 h-4 mt-0.5 shrink-0 ${iconColor}"></i>
        <div class="flex-1 leading-snug">${escapeHtml(message)}</div>
      `;
      root.appendChild(el);
      refreshIcons();
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(6px)';
        el.style.transition = 'opacity 180ms ease, transform 180ms ease';
        setTimeout(() => el.remove(), 200);
      }, 3400);
    },

    closeModal() {
      const root = document.getElementById('modal-root');
      if (root) root.innerHTML = '';
    },

    openModal(html) {
      const root = document.getElementById('modal-root');
      if (!root) return;
      root.innerHTML = `
        <div class="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto" onclick="if(event.target===this) UI.closeModal()">
          ${html}
        </div>
      `;
      refreshIcons();
    },

    /**
     * Confirmed User Choice: Interactive WhatsApp Message Preview Modal + Copy + Open wa.me
     */
    openWaModal({ phone, recipientName, title, message }) {
      const cleanPhone = normalizePhone(phone);
      const waHref = buildWaUrl(cleanPhone, message);
      const modalHtml = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div class="min-w-0">
              <h3 class="font-display font-bold text-base text-slate-900 truncate">${escapeHtml(title || 'Pratinjau Pesan WhatsApp')}</h3>
              <p class="text-xs text-slate-500 mt-0.5">Tujuan: ${escapeHtml(recipientName || 'WhatsApp')} · <span class="font-mono">+${cleanPhone}</span></p>
            </div>
            <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
          <div class="p-6 space-y-4">
            <div>
              <label for="wa-preview-text" class="block text-xs font-semibold text-slate-600 mb-1.5">Isi Pesan (dapat diedit sebelum dikirim)</label>
              <textarea id="wa-preview-text" rows="8" class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:bg-white">${escapeHtml(message)}</textarea>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button type="button" id="wa-copy-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="copy" class="w-4 h-4"></i>
                Salin Pesan
              </button>
              <a id="wa-open-link" href="${waHref}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="message-circle" class="w-4 h-4"></i>
                Buka di WhatsApp
              </a>
            </div>
          </div>
        </div>
      `;
      this.openModal(modalHtml);

      const ta = document.getElementById('wa-preview-text');
      const link = document.getElementById('wa-open-link');
      const copyBtn = document.getElementById('wa-copy-btn');

      if (ta && link) {
        ta.addEventListener('input', () => {
          link.href = buildWaUrl(cleanPhone, ta.value);
        });
      }
      if (copyBtn && ta) {
        copyBtn.addEventListener('click', () => {
          const fallbackCopy = () => {
            ta.select();
            try {
              document.execCommand('copy');
            } catch (e) {}
            UI.toast('Isi pesan WhatsApp disalin.', 'success');
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
              .writeText(ta.value)
              .then(() => UI.toast('Isi pesan WhatsApp disalin ke clipboard.', 'success'))
              .catch(fallbackCopy);
          } else {
            fallbackCopy();
          }
        });
      }
    },

    /**
     * Confirmed User Choice: On-Screen Print Preview Modal (58mm / A5 / A4) + Browser Print / PDF + WA Summary
     */
    closePrintModal() {
      const root = document.getElementById('print-modal-root');
      if (root) root.innerHTML = '';
    },

    openPrintModal({ title, paper, htmlByPaper, htmlContent, waSummary, waPhone, waName }) {
      const root = document.getElementById('print-modal-root');
      if (!root) return;

      const availablePapers = htmlByPaper ? Object.keys(htmlByPaper) : [paper || '58mm'];
      let activePaper = paper && availablePapers.includes(paper) ? paper : availablePapers[0];

      const renderInner = () => {
        const content = htmlByPaper ? htmlByPaper[activePaper] : htmlContent;
        const paperClass = activePaper === '58mm' ? 'paper-58mm' : activePaper === 'A5' ? 'paper-A5' : 'paper-A4';

        root.innerHTML = `
          <div class="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 overflow-y-auto" onclick="if(event.target===this) UI.closePrintModal()">
            <div class="bg-slate-100 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
              <div class="bg-white px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
                <div class="min-w-0">
                  <h3 class="font-display font-bold text-base text-slate-900 truncate">${escapeHtml(title || 'Pratinjau Cetak Dokumen')}</h3>
                  <p class="text-xs text-slate-500">Pilih ukuran kertas lalu klik Cetak / Simpan PDF</p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  ${
                    availablePapers.length > 1
                      ? `<div class="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                          ${availablePapers
                            .map(
                              (p) => `
                            <button type="button" data-paper-switch="${p}" class="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                              p === activePaper ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                            }">
                              ${p === '58mm' ? 'Thermal 58mm' : 'Kertas ' + p}
                            </button>`
                            )
                            .join('')}
                        </div>`
                      : `<span class="text-xs font-mono font-medium text-slate-600 px-2.5 py-1 bg-slate-100 rounded-md">${
                          activePaper === '58mm' ? 'Thermal 58mm' : 'Kertas ' + activePaper
                        }</span>`
                  }
                  ${
                    waSummary
                      ? `<button type="button" id="print-wa-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0">
                          <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                          Kirim ke WA
                        </button>`
                      : ''
                  }
                  <button type="button" id="print-exec-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0">
                    <i data-lucide="printer" class="w-3.5 h-3.5"></i>
                    Cetak / Simpan PDF
                  </button>
                  <button type="button" onclick="UI.closePrintModal()" class="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors" aria-label="Tutup">
                    <i data-lucide="x" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>
              <div class="flex-1 overflow-y-auto p-6 flex justify-center">
                <div id="print-target" class="bg-white border border-slate-200 shadow-sm rounded-lg p-5 text-slate-900 h-fit ${paperClass}">
                  ${content}
                </div>
              </div>
            </div>
          </div>
        `;
        refreshIcons();

        root.querySelectorAll('[data-paper-switch]').forEach((btn) => {
          btn.addEventListener('click', () => {
            activePaper = btn.getAttribute('data-paper-switch');
            renderInner();
          });
        });

        const printBtn = document.getElementById('print-exec-btn');
        if (printBtn) {
          printBtn.addEventListener('click', () => {
            window.print();
          });
        }

        const waBtn = document.getElementById('print-wa-btn');
        if (waBtn && waSummary) {
          waBtn.addEventListener('click', () => {
            UI.closePrintModal();
            UI.openWaModal({
              phone: waPhone || BUKAS_CONFIG.ownerWa,
              recipientName: waName || 'Pelanggan / Wali',
              title: 'Kirim Ringkasan Dokumen ke WhatsApp',
              message: waSummary,
            });
          });
        }
      };

      renderInner();
    },

    /**
     * Dynamic QRIS Payment Modal (Generates EMVCo Tag 54 + CRC16-CCITT)
     */
    openQrisModal({ title, subtitle, merchantName, staticQris, amount, taxBreakdown, waPhone, waName, waMessage, onConfirmPaid }) {
      const hasTax = Boolean(taxBreakdown && taxBreakdown.enabled && Number(taxBreakdown.rate) > 0);
      const effectiveAmount = hasTax && Number(taxBreakdown.total) > 0 ? Number(taxBreakdown.total) : amount;
      const result = QRISUtil.generateDynamicQRIS(staticQris, effectiveAmount);
      if (result.error) {
        UI.toast(result.error, 'error');
        return;
      }

      const taxRowsHtml = hasTax
        ? `
          <div class="w-full mt-3 pt-2.5 border-t border-slate-200/80 text-xs space-y-1 text-left">
            <div class="flex items-center justify-between text-slate-500">
              <span>Subtotal</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${formatRp(taxBreakdown.subtotal)}</span>
            </div>
            <div class="flex items-center justify-between text-slate-500">
              <span>PPN (${escapeHtml(String(taxBreakdown.rate))}%)</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${formatRp(taxBreakdown.taxAmount)}</span>
            </div>
            <div class="flex items-center justify-between pt-1 border-t border-slate-200/80 text-slate-900 font-bold">
              <span>Total Bayar</span>
              <span class="font-mono text-emerald-700 tabular-nums">${formatRp(result.nominal)}</span>
            </div>
          </div>
        `
        : '';

      const modalHtml = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <h3 class="font-display font-bold text-base text-slate-900 truncate">${escapeHtml(title || 'Pembayaran QRIS Dinamis')}</h3>
              <p class="text-xs text-slate-500 mt-0.5 truncate">${escapeHtml(subtitle || merchantName || '')}</p>
            </div>
            <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
          <div class="p-6 flex flex-col items-center text-center space-y-4">
            <div class="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center">
              <div class="text-xs font-semibold text-slate-500">${escapeHtml(merchantName || 'Merchant QRIS')}</div>
              <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">${formatRp(result.nominal)}</div>
              ${hasTax ? `<div class="text-[11px] text-emerald-700 font-semibold mt-0.5">Termasuk PPN ${escapeHtml(String(taxBreakdown.rate))}%</div>` : ''}
              <div id="dynamic-qris-canvas" class="mt-4 p-3 bg-white rounded-xl border border-slate-200 inline-block"></div>
              <div class="mt-3 text-xs text-slate-500 flex items-center gap-2">
                <span>QRIS Dinamis (010212)</span>
                <span aria-hidden="true">·</span>
                <span class="font-mono text-slate-700">CRC16: ${result.checksum}</span>
              </div>
              ${taxRowsHtml}
            </div>

            <div class="w-full text-left bg-cyan-50/70 border border-cyan-200 rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
              Nominal <strong class="font-mono">${formatRp(result.nominal)}</strong>${hasTax ? ` (sudah termasuk PPN ${escapeHtml(String(taxBreakdown.rate))}%)` : ''} otomatis terkunci saat dipindai aplikasi bank atau e-wallet. Uang masuk 100% langsung ke rekening merchant tanpa potongan platform.
            </div>

            <div class="w-full flex flex-col gap-2">
              ${
                typeof onConfirmPaid === 'function'
                  ? `<button type="button" id="qris-mark-paid-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors">
                      <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                      Tandai Pembayaran Diterima & Catat Kas
                    </button>`
                  : ''
              }
              <div class="grid grid-cols-2 gap-2">
                <button type="button" id="qris-copy-payload-btn" class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors">
                  <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                  Salin String QRIS
                </button>
                <button type="button" id="qris-wa-confirm-btn" class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors">
                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                  Konfirmasi WA
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      this.openModal(modalHtml);
      QRISUtil.renderToElement(document.getElementById('dynamic-qris-canvas'), result.payload, 200);

      const copyBtn = document.getElementById('qris-copy-payload-btn');
      if (copyBtn) {
        copyBtn.addEventListener('click', () => {
          const fallbackCopy = () => {
            try {
              const tmp = document.createElement('textarea');
              tmp.value = result.payload;
              tmp.style.position = 'fixed';
              tmp.style.opacity = '0';
              document.body.appendChild(tmp);
              tmp.select();
              document.execCommand('copy');
              tmp.remove();
            } catch (e) {}
            UI.toast('Payload QRIS Dinamis (CRC16: ' + result.checksum + ') disalin.', 'success');
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
              .writeText(result.payload)
              .then(() => UI.toast('Payload QRIS Dinamis disalin.', 'success'))
              .catch(fallbackCopy);
          } else {
            fallbackCopy();
          }
        });
      }

      const waBtn = document.getElementById('qris-wa-confirm-btn');
      if (waBtn) {
        waBtn.addEventListener('click', () => {
          UI.closeModal();
          UI.openWaModal({
            phone: waPhone || BUKAS_CONFIG.ownerWa,
            recipientName: waName || merchantName || 'Admin',
            title: 'Konfirmasi Pembayaran QRIS via WhatsApp',
            message:
              waMessage ||
              `Halo ${merchantName || 'Admin'}, saya sudah melakukan pembayaran QRIS sebesar ${formatRp(result.nominal)} untuk ${title || 'transaksi'}. Mohon dicek mutasi masuknya. Terima kasih.`,
          });
        });
      }

      const paidBtn = document.getElementById('qris-mark-paid-btn');
      if (paidBtn && typeof onConfirmPaid === 'function') {
        paidBtn.addEventListener('click', () => {
          UI.closeModal();
          onConfirmPaid();
        });
      }
    },

    /* ======================================================================
       8. SHARED MODULE: ARUS KAS / BKU (Tersedia di Semua 3 Aplikasi)
       ====================================================================== */
    renderCashflowView(container, tenant, { readOnly, onMutate }) {
      const allMonths = Array.from(
        new Set([currentMonthISO(), ...tenant.cashflow.map((c) => (c.date || '').slice(0, 7)).filter(Boolean)])
      ).sort().reverse();

      let selectedMonth = container.dataset.cfMonth || 'all';
      if (selectedMonth !== 'all' && !allMonths.includes(selectedMonth)) {
        selectedMonth = 'all';
      }

      const sorted = [...tenant.cashflow].sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));
      let running = 0;
      const withBalance = sorted.map((row) => {
        running += row.type === 'in' ? Number(row.amount) : -Number(row.amount);
        return Object.assign({}, row, { running_balance: running });
      });

      const filtered = selectedMonth === 'all' ? withBalance : withBalance.filter((r) => (r.date || '').startsWith(selectedMonth));

      const totalIn = filtered.filter((r) => r.type === 'in').reduce((s, r) => s + Number(r.amount), 0);
      const totalOut = filtered.filter((r) => r.type === 'out').reduce((s, r) => s + Number(r.amount), 0);
      const netSaldo = totalIn - totalOut;
      const latestRunning = withBalance.length ? withBalance[withBalance.length - 1].running_balance : 0;

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Arus Kas & Buku Kas Umum (BKU)</h2>
              <p class="text-sm text-slate-500 mt-0.5">Mutasi kas operasional tercatat otomatis dari transaksi kasir, pembayaran & pengeluaran.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2.5">
              <select id="cf-month-filter" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="all" ${selectedMonth === 'all' ? 'selected' : ''}>Semua Periode</option>
                ${allMonths.map((m) => `<option value="${m}" ${selectedMonth === m ? 'selected' : ''}>Periode ${m}</option>`).join('')}
              </select>
              <button type="button" id="cf-print-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="printer" class="w-4 h-4"></i>
                Cetak Laporan BKU (A4)
              </button>
              ${
                !readOnly
                  ? `<button type="button" id="cf-add-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0">
                      <i data-lucide="plus" class="w-4 h-4"></i>
                      Catat Kas / Pengeluaran
                    </button>`
                  : ''
              }
            </div>
          </div>

          <!-- KPI 3 Kolom -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Total Pemasukan (${selectedMonth === 'all' ? 'Semua' : selectedMonth})</div>
              <div class="font-mono text-2xl font-bold text-emerald-600 tabular-nums mt-2">${formatRp(totalIn)}</div>
              <div class="text-xs text-slate-500 mt-1">${filtered.filter((r) => r.type === 'in').length} transaksi masuk</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Total Pengeluaran (${selectedMonth === 'all' ? 'Semua' : selectedMonth})</div>
              <div class="font-mono text-2xl font-bold text-rose-600 tabular-nums mt-2">${formatRp(totalOut)}</div>
              <div class="text-xs text-slate-500 mt-1">${filtered.filter((r) => r.type === 'out').length} transaksi keluar</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-5">
              <div class="text-xs font-medium text-slate-500">Saldo Berjalan (Running Balance)</div>
              <div class="font-mono text-2xl font-bold ${latestRunning >= 0 ? 'text-slate-900' : 'text-rose-600'} tabular-nums mt-2">${formatRp(latestRunning)}</div>
              <div class="text-xs text-slate-500 mt-1">Surplus/Defisit periode: <span class="font-mono font-semibold ${netSaldo >= 0 ? 'text-emerald-600' : 'text-rose-600'}">${formatRp(netSaldo)}</span></div>
            </div>
          </div>

          <!-- Chart Arus Kas -->
          <div class="bg-white rounded-xl border border-slate-200 p-5">
            <div class="flex items-center justify-between mb-4">
              <div>
                <h3 class="font-display font-bold text-sm text-slate-900">Grafik Pemasukan vs Pengeluaran</h3>
                <p class="text-xs text-slate-500">Perbandingan arus kas harian pada periode terpilih</p>
              </div>
            </div>
            <div class="h-60 w-full">
              <canvas id="shared-cashflow-chart"></canvas>
            </div>
          </div>

          <!-- Tabel BKU Running Balance -->
          <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-sm text-slate-900">Rincian Mutasi Buku Kas Umum</h3>
              <span class="text-xs text-slate-500 font-mono">${filtered.length} entri</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Tanggal</th>
                    <th class="py-3 px-4">Ref</th>
                    <th class="py-3 px-4">Kategori & Keterangan</th>
                    <th class="py-3 px-4 text-right">Masuk (Debit)</th>
                    <th class="py-3 px-4 text-right">Keluar (Kredit)</th>
                    <th class="py-3 px-4 text-right">Saldo Berjalan</th>
                    ${!readOnly ? '<th class="py-3 px-4 text-right">Aksi</th>' : ''}
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  ${
                    filtered.length === 0
                      ? `<tr><td colspan="${readOnly ? 6 : 7}" class="py-10 text-center text-slate-400">Belum ada transaksi kas pada periode ini.</td></tr>`
                      : [...filtered]
                          .reverse()
                          .map(
                            (r) => `
                        <tr class="hover:bg-slate-50/80 transition-colors">
                          <td class="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">${formatDateID(r.date)}</td>
                          <td class="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">${escapeHtml(r.ref)}</td>
                          <td class="py-3 px-4">
                            <div class="font-medium text-slate-900">${escapeHtml(r.description)}</div>
                            <div class="text-xs text-slate-500">${escapeHtml(r.category)}</div>
                          </td>
                          <td class="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-600 whitespace-nowrap">
                            ${r.type === 'in' ? formatRp(r.amount) : '-'}
                          </td>
                          <td class="py-3 px-4 text-right font-mono tabular-nums font-medium text-rose-600 whitespace-nowrap">
                            ${r.type === 'out' ? formatRp(r.amount) : '-'}
                          </td>
                          <td class="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            ${formatRp(r.running_balance)}
                          </td>
                          ${
                            !readOnly
                              ? `<td class="py-3 px-4 text-right">
                                  <button type="button" data-del-cf="${r.id}" class="text-xs text-slate-400 hover:text-rose-600 p-1.5 rounded-md hover:bg-rose-50 transition-colors" title="Hapus entri">
                                    <i data-lucide="trash-2" class="w-4 h-4"></i>
                                  </button>
                                </td>`
                              : ''
                          }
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

      // Render Chart.js
      const byDate = {};
      filtered.forEach((r) => {
        if (!byDate[r.date]) byDate[r.date] = { in: 0, out: 0 };
        byDate[r.date][r.type] += Number(r.amount);
      });
      const labels = Object.keys(byDate).sort();
      ChartRegistry.register('shared-cashflow-chart', {
        type: 'bar',
        data: {
          labels: labels.length ? labels.map(formatDateID) : ['Belum ada data'],
          datasets: [
            {
              label: 'Pemasukan',
              data: labels.length ? labels.map((d) => byDate[d].in) : [0],
              backgroundColor: '#10b981',
              borderRadius: 6,
            },
            {
              label: 'Pengeluaran',
              data: labels.length ? labels.map((d) => byDate[d].out) : [0],
              backgroundColor: '#f43f5e',
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } },
          },
          scales: {
            y: {
              beginAtZero: true,
              ticks: {
                callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID'),
              },
              grid: { color: '#f1f5f9' },
            },
            x: { grid: { display: false } },
          },
        },
      });

      // Events
      const monthSel = document.getElementById('cf-month-filter');
      if (monthSel) {
        monthSel.addEventListener('change', () => {
          container.dataset.cfMonth = monthSel.value;
          UI.renderCashflowView(container, API.getTenant(tenant.id), { readOnly, onMutate });
        });
      }

      const addBtn = document.getElementById('cf-add-btn');
      if (addBtn && !readOnly) {
        addBtn.addEventListener('click', () => {
          UI.openModal(`
            <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Catat Transaksi Arus Kas</h3>
                <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
              <form id="cf-form" class="p-6 space-y-4">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jenis Mutasi</label>
                    <select name="type" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm">
                      <option value="out">Pengeluaran (Kas Keluar)</option>
                      <option value="in">Pemasukan (Kas Masuk)</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Tanggal</label>
                    <input type="date" name="date" value="${todayISO()}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Kategori</label>
                  <input type="text" name="category" placeholder="Misal: Listrik, Bahan Baku, ATK, Donasi" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Keterangan</label>
                  <input type="text" name="description" placeholder="Rincian transaksi kas..." required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Nominal (Rp)</label>
                    <input type="number" name="amount" min="100" step="100" placeholder="150000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">No. Referensi</label>
                    <input type="text" name="ref" value="KAS-${Date.now().toString().slice(-4)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                  <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
                  <button type="submit" class="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Simpan ke BKU</button>
                </div>
              </form>
            </div>
          `);
          const form = document.getElementById('cf-form');
          if (form) {
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              const fd = new FormData(form);
              API.addCashflow(tenant.id, {
                type: fd.get('type'),
                date: fd.get('date'),
                category: fd.get('category'),
                description: fd.get('description'),
                amount: Number(fd.get('amount')),
                ref: fd.get('ref'),
              });
              UI.closeModal();
              UI.toast('Transaksi arus kas berhasil dicatat.', 'success');
              if (onMutate) onMutate();
            });
          }
        });
      }

      container.querySelectorAll('[data-del-cf]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del-cf');
          API.deleteCashflow(tenant.id, id);
          UI.toast('Entri arus kas dihapus.', 'warning');
          if (onMutate) onMutate();
        });
      });

      const printBtn = document.getElementById('cf-print-btn');
      if (printBtn) {
        printBtn.addEventListener('click', () => {
          const htmlA4 = `
            <div class="space-y-4">
              <div class="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div class="flex items-center gap-3">
                  ${sanitizeLogoUrl(tenant.settings.logo) ? `<img src="${escapeHtml(sanitizeLogoUrl(tenant.settings.logo))}" alt="Logo" class="w-12 h-12 object-contain rounded" />` : ''}
                  <div>
                    <div class="font-display font-bold text-lg text-slate-900">${escapeHtml(tenant.name)}</div>
                    <div class="text-xs text-slate-600">${escapeHtml(tenant.settings.address || '')}</div>
                  </div>
                </div>
                <div class="text-right">
                  <div class="font-display font-bold text-sm text-slate-900">LAPORAN BUKU KAS UMUM (BKU)</div>
                  <div class="text-xs text-slate-500">Periode: ${selectedMonth === 'all' ? 'Semua Periode' : selectedMonth}</div>
                  <div class="text-xs text-slate-500">Dicetak: ${formatDateID(todayISO())}</div>
                </div>
              </div>
              <div class="grid grid-cols-3 gap-3 text-xs">
                <div class="border border-slate-200 rounded p-2.5">
                  <div class="text-slate-500">Total Pemasukan</div>
                  <div class="font-mono font-bold text-emerald-700 text-sm mt-0.5">${formatRp(totalIn)}</div>
                </div>
                <div class="border border-slate-200 rounded p-2.5">
                  <div class="text-slate-500">Total Pengeluaran</div>
                  <div class="font-mono font-bold text-rose-700 text-sm mt-0.5">${formatRp(totalOut)}</div>
                </div>
                <div class="border border-slate-200 rounded p-2.5">
                  <div class="text-slate-500">Saldo Akhir Berjalan</div>
                  <div class="font-mono font-bold text-slate-900 text-sm mt-0.5">${formatRp(latestRunning)}</div>
                </div>
              </div>
              <table class="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr class="bg-slate-100 text-slate-700">
                    <th class="border border-slate-300 p-2 text-left">Tanggal</th>
                    <th class="border border-slate-300 p-2 text-left">Ref</th>
                    <th class="border border-slate-300 p-2 text-left">Keterangan</th>
                    <th class="border border-slate-300 p-2 text-right">Masuk</th>
                    <th class="border border-slate-300 p-2 text-right">Keluar</th>
                    <th class="border border-slate-300 p-2 text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered
                    .map(
                      (r) => `
                    <tr>
                      <td class="border border-slate-300 p-2 font-mono whitespace-nowrap">${formatDateID(r.date)}</td>
                      <td class="border border-slate-300 p-2 font-mono">${escapeHtml(r.ref)}</td>
                      <td class="border border-slate-300 p-2">${escapeHtml(r.description)} <span class="text-slate-500">(${escapeHtml(r.category)})</span></td>
                      <td class="border border-slate-300 p-2 text-right font-mono">${r.type === 'in' ? formatRp(r.amount) : '-'}</td>
                      <td class="border border-slate-300 p-2 text-right font-mono">${r.type === 'out' ? formatRp(r.amount) : '-'}</td>
                      <td class="border border-slate-300 p-2 text-right font-mono font-semibold">${formatRp(r.running_balance)}</td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
              <div class="pt-6 flex justify-between text-xs text-slate-600">
                <div>Dicetak melalui ekosistem <strong class="text-slate-900">mdigi.my.id</strong></div>
                <div class="text-center">
                  <div>Mengetahui, Pimpinan / Admin</div>
                  <div class="h-12"></div>
                  <div class="font-semibold text-slate-900 border-t border-slate-400 pt-1 px-6">${escapeHtml(tenant.name)}</div>
                </div>
              </div>
            </div>
          `;
          UI.openPrintModal({
            title: 'Laporan Buku Kas Umum — ' + tenant.name,
            paper: 'A4',
            htmlContent: htmlA4,
            waPhone: tenant.settings.admin_wa,
            waName: 'Pimpinan / Admin ' + tenant.name,
            waSummary: `Ringkasan BKU ${tenant.name} (${selectedMonth === 'all' ? 'Semua Periode' : selectedMonth}):\n- Pemasukan: ${formatRp(totalIn)}\n- Pengeluaran: ${formatRp(totalOut)}\n- Saldo Berjalan: ${formatRp(latestRunning)}`,
          });
        });
      }
    },

    /* ======================================================================
       8B. SHARED UI: MATRIKS CENTANG USER ROLE & HAK AKSES
       ====================================================================== */
    renderRolePermissionMatrix({ scope, matrix, inputPrefix = 'perm', readOnly = false }) {
      const schema = BUKAS_CONFIG.roleSchemas[scope];
      if (!schema) return '';
      const locked = schema.lockedCells || {};

      return `
        <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table class="w-full text-sm border-collapse">
            <thead>
              <tr class="bg-slate-50 border-b border-slate-200 text-left">
                <th class="px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-600 min-w-[220px]">Hak Akses / Menu</th>
                ${schema.roles
                  .map(
                    (r) => `
                  <th class="px-3 py-3 text-center text-xs font-bold text-slate-800 whitespace-nowrap min-w-[115px]">
                    <div>${escapeHtml(r.label)}</div>
                    ${
                      !readOnly
                        ? `<button type="button" data-role-col-toggle="${escapeHtml(r.id)}" data-role-scope="${escapeHtml(scope)}" class="mt-1 text-[10px] font-semibold text-cyan-700 hover:text-cyan-900 underline underline-offset-2">Pilih Semua</button>`
                        : ''
                    }
                  </th>`
                  )
                  .join('')}
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${schema.permissions
                .map((perm) => {
                  const isActionRow = perm.group === 'Hak Aksi';
                  return `
                    <tr class="${isActionRow ? 'bg-amber-50/40' : 'hover:bg-slate-50/60'}">
                      <td class="px-4 py-3">
                        <div class="font-medium text-slate-800">${escapeHtml(perm.label)}</div>
                        <div class="text-[11px] text-slate-400">${escapeHtml(perm.group)}</div>
                      </td>
                      ${schema.roles
                        .map((r) => {
                          const isLocked = Array.isArray(locked[r.id]) && locked[r.id].includes(perm.id);
                          const isChecked = isLocked ? true : Boolean(matrix && matrix[r.id] && matrix[r.id][perm.id]);
                          const fieldName = `${inputPrefix}__${r.id}__${perm.id}`;
                          return `
                            <td class="px-3 py-3 text-center">
                              <label class="inline-flex items-center justify-center p-1.5 rounded-lg ${
                                readOnly || isLocked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-slate-100'
                              }" title="${isLocked ? 'Wajib aktif agar admin tidak terkunci' : escapeHtml(r.label + ' — ' + perm.label)}">
                                <input
                                  type="checkbox"
                                  name="${escapeHtml(fieldName)}"
                                  data-perm-checkbox="1"
                                  data-perm-scope="${escapeHtml(scope)}"
                                  data-perm-role="${escapeHtml(r.id)}"
                                  data-perm-key="${escapeHtml(perm.id)}"
                                  ${isChecked ? 'checked' : ''}
                                  ${readOnly || isLocked ? 'disabled' : ''}
                                  class="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                />
                              </label>
                            </td>
                          `;
                        })
                        .join('')}
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    },

    /* ======================================================================
       9. SHARED MODULE: PENGATURAN TENANT (Logo <=300px Canvas + jsQR Statis)
       ====================================================================== */
    renderSettingsView(container, tenant, { readOnly, onMutate }) {
      const s = tenant.settings || {};
      const appType = tenant.app_type || 'sekolah';
      const roleSchema = BUKAS_CONFIG.roleSchemas[appType];
      const roleMatrix = API.getRolePermissions(appType, tenant);
      const hasCustomTenantRoles = Boolean(s.role_permissions && typeof s.role_permissions === 'object');
      const tenantAuth = API.getTenantAuth(tenant.id);
      const appRolesList = (BUKAS_CONFIG.appMeta[appType] || BUKAS_CONFIG.appMeta.sekolah).roles;
      container.innerHTML = `
        <div class="space-y-6 max-w-4xl">
          <div>
            <h2 class="font-display text-xl font-bold text-slate-900">Pengaturan Tenant, QRIS &amp; User Role</h2>
            <p class="text-sm text-slate-500 mt-0.5">Kelola profil usaha, logo ringan via Canvas, QRIS statis, serta centang hak akses menu untuk setiap peran pengguna.</p>
          </div>

          <form id="tenant-settings-form" class="space-y-6">
            <!-- Profil & Rekening -->
            <div class="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <h3 class="font-display font-bold text-base text-slate-900">1. Profil Lembaga / Usaha & Rekening</h3>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lembaga / Usaha</label>
                  <input type="text" name="name" value="${escapeHtml(tenant.name)}" ${readOnly ? 'disabled' : ''} required class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm disabled:bg-slate-50" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">No. WhatsApp Admin / Bendahara</label>
                  <input type="text" name="admin_wa" value="${escapeHtml(s.admin_wa || '')}" ${readOnly ? 'disabled' : ''} required placeholder="62812xxxx" class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm font-mono disabled:bg-slate-50" />
                </div>
                <div class="md:col-span-2">
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Alamat (tampil di Kop Struk & Nota)</label>
                  <input type="text" name="address" value="${escapeHtml(s.address || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm disabled:bg-slate-50" />
                </div>
                <div class="md:col-span-2">
                  <label class="block text-xs font-semibold text-slate-600 mb-1">No. Rekening Transfer Resmi</label>
                  <input type="text" name="bank_account" value="${escapeHtml(s.bank_account || '')}" ${readOnly ? 'disabled' : ''} placeholder="BCA 1234567890 a.n. Nama Usaha" class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm disabled:bg-slate-50" />
                </div>
              </div>
              <div class="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 flex items-start gap-2.5">
                <i data-lucide="info" class="w-4 h-4 text-cyan-600 shrink-0 mt-0.5"></i>
                <span>Kebijakan Ringan mdigi.my.id: <strong>Tidak ada fitur upload foto bukti transfer</strong> di dalam aplikasi. Seluruh konfirmasi pembayaran otomatis diarahkan ke WhatsApp Admin di atas agar penyimpanan tetap hemat dan cepat.</span>
              </div>
            </div>

            <!-- Upload Logo Auto-Resize Canvas <= 300x300px -->
            <div class="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div class="flex items-start justify-between gap-4">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">2. Logo Lembaga / Usaha (Auto-Resize Maks 300×300 px)</h3>
                  <p class="text-xs text-slate-500 mt-0.5">Gambar otomatis diperkecil di sisi browser menggunakan HTML5 Canvas ke format WebP/PNG ringan.</p>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-5">
                <div id="logo-preview-box" class="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  ${
                    sanitizeLogoUrl(s.logo)
                      ? `<img src="${escapeHtml(sanitizeLogoUrl(s.logo))}" alt="Logo ${escapeHtml(tenant.name)}" class="w-full h-full object-contain p-1" />`
                      : `<span class="font-display font-bold text-xl text-slate-400">${escapeHtml(tenant.name.slice(0, 2).toUpperCase())}</span>`
                  }
                </div>
                <div class="space-y-2 flex-1 min-w-[220px]">
                  <input type="hidden" name="logo" id="logo-base64-input" value="${escapeHtml(sanitizeLogoUrl(s.logo))}" />
                  ${
                    !readOnly
                      ? `<div class="flex flex-wrap items-center gap-2">
                          <label class="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer transition-colors">
                            <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                            Pilih Gambar Logo
                            <input type="file" id="logo-file-input" accept="image/*" class="hidden" />
                          </label>
                          ${
                            s.logo
                              ? `<button type="button" id="logo-clear-btn" class="px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50">Hapus Logo</button>`
                              : ''
                          }
                        </div>`
                      : ''
                  }
                  <div id="logo-meta-info" class="text-xs text-slate-500">
                    ${s.logo ? 'Logo tersimpan dalam format base64 ringan siap cetak pada struk & kop PDF.' : 'Belum ada logo terpasang (menggunakan inisial otomatis).'}
                  </div>
                </div>
              </div>
            </div>

            <!-- QRIS Statis Reader (jsQR) + Generator QRIS Dinamis Tester -->
            <div class="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div>
                <h3 class="font-display font-bold text-base text-slate-900">3. QRIS Statis & Uji Generator QRIS Dinamis (CRC16-CCITT)</h3>
                <p class="text-xs text-slate-500 mt-0.5">Unggah gambar QRIS statis Anda — browser mengekstrak teks string-nya via <span class="font-mono">jsQR</span> tanpa menyimpan file gambar mentah.</p>
              </div>

              ${
                !readOnly
                  ? `<div class="flex flex-wrap items-center gap-2.5">
                      <label class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700 cursor-pointer transition-colors">
                        <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
                        Baca Gambar QRIS Statis (jsQR)
                        <input type="file" id="qris-file-input" accept="image/*" class="hidden" />
                      </label>
                      <button type="button" id="qris-test-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors">
                        <i data-lucide="scan-line" class="w-3.5 h-3.5"></i>
                        Uji Generate QRIS Dinamis (Rp 50.000)
                      </button>
                    </div>`
                  : `<button type="button" id="qris-test-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors">
                      <i data-lucide="scan-line" class="w-3.5 h-3.5"></i>
                      Uji Pratinjau QRIS Dinamis (Rp 50.000)
                    </button>`
              }

              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">String Payload QRIS Statis Tersimpan</label>
                <textarea name="qris_static" id="qris-static-textarea" rows="3" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:bg-white">${escapeHtml(s.qris_static || '')}</textarea>
                <div class="text-xs text-slate-500 mt-1">Saat transaksi berlangsung, sistem otomatis mengubah <span class="font-mono">010211</span> → <span class="font-mono">010212</span>, menyisipkan tag <span class="font-mono">54</span> nominal, dan menghitung ulang 4 digit checksum <span class="font-mono">CRC16-CCITT</span>.</div>
              </div>
            </div>

            <!-- 4. Pengaturan Centang User Role & Hak Akses Tenant -->
            ${
              roleSchema
                ? `
              <div class="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 class="font-display font-bold text-base text-slate-900">4. Pengaturan Centang User Role (${escapeHtml(roleSchema.label)})</h3>
                    <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(roleSchema.desc)} ${
                      hasCustomTenantRoles
                        ? '<span class="font-semibold text-emerald-700">· Menggunakan pengaturan khusus tenant ini.</span>'
                        : '<span class="font-semibold text-cyan-700">· Mengikuti standar default Platform Super Admin.</span>'
                    }</p>
                  </div>
                  ${
                    !readOnly && hasCustomTenantRoles
                      ? `<button type="button" id="tenant-reset-roles-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0">
                          <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                          Ikuti Standar Platform
                        </button>`
                      : ''
                  }
                </div>

                ${UI.renderRolePermissionMatrix({
                  scope: appType,
                  matrix: roleMatrix,
                  inputPrefix: 'tperm',
                  readOnly,
                })}
              </div>
            `
                : ''
            }

            ${
              !readOnly
                ? `<div class="flex justify-end">
                    <button type="submit" class="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors">
                      <i data-lucide="save" class="w-4 h-4"></i>
                      Simpan Pengaturan Tenant
                    </button>
                  </div>`
                : ''
            }
          </form>

          <!-- 5. Akun Login Subdomain -->
          <div class="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 class="font-display font-bold text-base text-slate-900">5. Akun Login Subdomain (<span class="font-mono text-cyan-700">${escapeHtml(tenant.subdomain)}.mdigi.my.id</span>)</h3>
                <p class="text-xs text-slate-500 mt-0.5">Kelola akun login staf sesuai peran pada halaman login khusus subdomain Anda. Kata sandi tersimpan aman dalam bentuk hash PBKDF2.</p>
              </div>
              <button type="button" id="tenant-open-login-page-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0">
                <i data-lucide="log-in" class="w-3.5 h-3.5 text-cyan-700"></i>
                Buka Halaman Login Subdomain
              </button>
            </div>

            ${
              tenantAuth.users.length > 0
                ? `
              <div class="overflow-x-auto rounded-lg border border-slate-200">
                <table class="w-full text-xs sm:text-sm">
                  <thead>
                    <tr class="bg-slate-50 border-b border-slate-200 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th class="px-4 py-2.5">Nama</th>
                      <th class="px-4 py-2.5">Username / Email</th>
                      <th class="px-4 py-2.5">Peran</th>
                      ${!readOnly ? '<th class="px-4 py-2.5 text-right">Aksi</th>' : ''}
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${tenantAuth.users
                      .map((u) => {
                        const rObj = appRolesList.find((r) => r.id === u.role);
                        return `
                          <tr>
                            <td class="px-4 py-2.5 font-semibold text-slate-900">${escapeHtml(u.name)}</td>
                            <td class="px-4 py-2.5 font-mono text-xs text-slate-600">${escapeHtml(u.username)}</td>
                            <td class="px-4 py-2.5 text-xs font-medium text-cyan-800">${escapeHtml(rObj ? rObj.label : u.role)}</td>
                            ${
                              !readOnly
                                ? `<td class="px-4 py-2.5 text-right"><button type="button" data-del-tenant-user="${escapeHtml(u.id)}" class="text-xs font-semibold text-rose-600 hover:text-rose-800">Hapus</button></td>`
                                : ''
                            }
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
                : `<div class="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
                    Belum ada akun login aktif pada subdomain <span class="font-mono font-semibold">${escapeHtml(tenant.subdomain)}.mdigi.my.id</span>. Tambahkan akun di bawah atau aktifkan langsung melalui halaman login subdomain.
                  </div>`
            }

            ${
              !readOnly
                ? `
              <form id="tenant-add-user-form" class="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-100 items-end">
                <div class="sm:col-span-3">
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">Nama Pengguna</label>
                  <input type="text" name="u_name" required placeholder="Contoh: Ibu Dewi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm" />
                </div>
                <div class="sm:col-span-3">
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">Username / Email</label>
                  <input type="text" name="u_username" required placeholder="kasir@${escapeHtml(tenant.subdomain)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-mono" />
                </div>
                <div class="sm:col-span-2">
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">Peran</label>
                  <select name="u_role" class="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white">
                    ${appRolesList.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`).join('')}
                  </select>
                </div>
                <div class="sm:col-span-2">
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">Kata Sandi</label>
                  <input type="password" name="u_password" required minlength="6" placeholder="Min. 6 karakter" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm" />
                </div>
                <div class="sm:col-span-2">
                  <button type="submit" class="w-full px-3 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors">
                    + Tambah Akun
                  </button>
                </div>
              </form>
            `
                : ''
            }
          </div>
        </div>
      `;

      refreshIcons();

      // Logo resize handler
      const logoFile = document.getElementById('logo-file-input');
      if (logoFile) {
        logoFile.addEventListener('change', async () => {
          const f = logoFile.files && logoFile.files[0];
          if (!f) return;
          try {
            const resized = await ImageUtil.resizeLogo(f, 300);
            const safeDataUrl = sanitizeLogoUrl(resized.dataUrl);
            document.getElementById('logo-base64-input').value = safeDataUrl;
            document.getElementById('logo-preview-box').innerHTML = safeDataUrl
              ? `<img src="${escapeHtml(safeDataUrl)}" alt="Preview Logo" class="w-full h-full object-contain p-1" />`
              : `<span class="font-display font-bold text-xl text-slate-400">${escapeHtml(tenant.name.slice(0, 2).toUpperCase())}</span>`;
            document.getElementById('logo-meta-info').textContent = `Berhasil diperkecil via Canvas: ${resized.width}×${resized.height} px (~${resized.sizeKb} KB). Klik Simpan Pengaturan.`;
            UI.toast(`Logo diperkecil otomatis ke ${resized.width}x${resized.height} px.`, 'success');
          } catch (err) {
            UI.toast(err.message || 'Gagal memproses logo.', 'error');
          }
        });
      }

      const logoClear = document.getElementById('logo-clear-btn');
      if (logoClear) {
        logoClear.addEventListener('click', () => {
          document.getElementById('logo-base64-input').value = '';
          document.getElementById('logo-preview-box').innerHTML = `<span class="font-display font-bold text-xl text-slate-400">${escapeHtml(tenant.name.slice(0, 2).toUpperCase())}</span>`;
          document.getElementById('logo-meta-info').textContent = 'Logo dihapus. Klik Simpan Pengaturan untuk menerapkan.';
        });
      }

      // jsQR image decode handler
      const qrisFile = document.getElementById('qris-file-input');
      if (qrisFile) {
        qrisFile.addEventListener('change', async () => {
          const f = qrisFile.files && qrisFile.files[0];
          if (!f) return;
          try {
            const decoded = await QRISUtil.decodeQRISFromFile(f);
            document.getElementById('qris-static-textarea').value = decoded;
            UI.toast('String QRIS statis berhasil diekstrak dengan jsQR!', 'success');
          } catch (err) {
            UI.toast(err.message || 'Gagal membaca QR dari gambar.', 'error');
          }
        });
      }

      // Test Dynamic QRIS button
      const qrisTest = document.getElementById('qris-test-btn');
      if (qrisTest) {
        qrisTest.addEventListener('click', () => {
          const val = document.getElementById('qris-static-textarea').value;
          UI.openQrisModal({
            title: 'Uji QRIS Dinamis (CRC16-CCITT)',
            subtitle: 'Simulasi nominal Rp 50.000',
            merchantName: tenant.name,
            staticQris: val,
            amount: 50000,
            waPhone: tenant.settings.admin_wa,
            waName: 'Admin ' + tenant.name,
          });
        });
      }

      // Column select-all toggle inside tenant role matrix
      container.querySelectorAll('[data-role-col-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetRole = btn.getAttribute('data-role-col-toggle');
          const boxes = Array.from(
            container.querySelectorAll(`input[data-perm-checkbox="1"][data-perm-role="${targetRole}"]:not(:disabled)`)
          );
          if (boxes.length === 0) return;
          const allChecked = boxes.every((b) => b.checked);
          boxes.forEach((b) => {
            b.checked = !allChecked;
          });
        });
      });

      // Reset tenant role override back to platform default
      const resetTenantRolesBtn = document.getElementById('tenant-reset-roles-btn');
      if (resetTenantRolesBtn && !readOnly) {
        resetTenantRolesBtn.addEventListener('click', () => {
          API.updateTenantRolePermissions(tenant.id, null);
          UI.toast('Hak akses peran dikembalikan mengikuti standar Platform Super Admin.', 'success');
          if (onMutate) onMutate();
        });
      }

      // Save settings form
      const form = document.getElementById('tenant-settings-form');
      if (form && !readOnly) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          API.updateTenant(tenant.id, (t) => {
            t.name = String(fd.get('name') || t.name).trim();
            t.settings.admin_wa = normalizePhone(fd.get('admin_wa'));
            t.settings.address = String(fd.get('address') || '').trim();
            t.settings.bank_account = String(fd.get('bank_account') || '').trim();
            t.settings.logo = sanitizeLogoUrl(fd.get('logo'));
            t.settings.qris_static = String(fd.get('qris_static') || '').trim();
          });

          if (roleSchema) {
            const nextMatrix = {};
            roleSchema.roles.forEach((r) => {
              nextMatrix[r.id] = {};
              roleSchema.permissions.forEach((p) => {
                const cb = form.querySelector(`input[name="tperm__${r.id}__${p.id}"]`);
                nextMatrix[r.id][p.id] = cb ? cb.checked : false;
              });
            });
            API.updateTenantRolePermissions(tenant.id, nextMatrix);
          }

          UI.toast('Pengaturan profil, QRIS & hak akses user role tersimpan.', 'success');
          if (onMutate) onMutate();
        });
      }

      // Open tenant subdomain login page button
      const openSubLoginBtn = document.getElementById('tenant-open-login-page-btn');
      if (openSubLoginBtn) {
        openSubLoginBtn.addEventListener('click', () => {
          if (global.BukasApp && typeof global.BukasApp.openTenantLogin === 'function') {
            global.BukasApp.openTenantLogin(tenant.subdomain);
          }
        });
      }

      // Add subdomain login user
      const addUserForm = document.getElementById('tenant-add-user-form');
      if (addUserForm && !readOnly) {
        addUserForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(addUserForm);
          const res = await API.createTenantUser(tenant.id, {
            name: fd.get('u_name'),
            username: fd.get('u_username'),
            role: fd.get('u_role'),
            password: fd.get('u_password'),
          });
          if (res.error) {
            UI.toast(res.error, 'error');
            return;
          }
          UI.toast(`Akun login "${res.user.username}" berhasil ditambahkan.`, 'success');
          if (onMutate) onMutate();
        });
      }

      // Delete subdomain login user
      if (!readOnly) {
        container.querySelectorAll('[data-del-tenant-user]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const uid = btn.getAttribute('data-del-tenant-user');
            const res = API.deleteTenantUser(tenant.id, uid);
            if (res.error) {
              UI.toast(res.error, 'error');
              return;
            }
            UI.toast('Akun login subdomain dihapus.', 'warning');
            if (onMutate) onMutate();
          });
        });
      }
    },

    /**
     * Unified Indonesian Online-Shop Seller Center Dashboard Layout
     * Used across all 7 tenant vertical apps for a familiar, action-first UX.
     */
    renderSellerDashboard(container, cfg) {
      const {
        title,
        subtitle,
        noticeBannerHtml = '',
        primaryAction = null, // { id, label, icon, tab }
        secondaryAction = null, // { id, label, icon, tab }
        todoTitle = 'Yang Perlu Dilakukan',
        todos = [], // [{ label, value, tone: 'neutral'|'emerald'|'amber'|'rose', tab, hint }]
        shortcuts = [], // [{ label, icon, tab, accent }]
        kpis = [], // [{ label, value, sub, tone, progressPct }]
        chart = null, // { id, title, subtitle, heightClass }
        list = null, // { title, subtitle, countLabel, actionLabel, actionTab, emptyText, bodyHtml }
        onNavigate = null,
      } = cfg || {};

      const navTo = (tabId) => {
        if (!tabId) return;
        if (typeof onNavigate === 'function') {
          onNavigate(tabId);
        } else if (global.BukasApp && typeof global.BukasApp.setActiveTab === 'function') {
          global.BukasApp.setActiveTab(tabId);
        }
      };

      const toneValClass = (tone) => {
        if (tone === 'emerald') return 'text-emerald-600';
        if (tone === 'amber') return 'text-amber-600';
        if (tone === 'rose') return 'text-rose-600';
        if (tone === 'cyan') return 'text-cyan-700';
        return 'text-slate-900';
      };

      const kpiCols =
        kpis.length <= 2
          ? 'grid-cols-1 sm:grid-cols-2'
          : kpis.length === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4';

      container.innerHTML = `
        <div class="space-y-5">
          ${noticeBannerHtml}

          <!-- Compact Storefront-Style Header -->
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h1 class="font-display font-bold text-lg sm:text-xl text-slate-900 tracking-tight truncate">${escapeHtml(title || 'Beranda')}</h1>
              ${subtitle ? `<p class="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">${escapeHtml(subtitle)}</p>` : ''}
            </div>
            <div class="flex items-center gap-2 shrink-0">
              ${
                secondaryAction
                  ? `<button type="button" id="${escapeHtml(secondaryAction.id || 'seller-dash-sec-btn')}" ${
                      secondaryAction.tab ? `data-seller-nav="${escapeHtml(secondaryAction.tab)}"` : ''
                    } class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
                      ${secondaryAction.icon ? `<i data-lucide="${escapeHtml(secondaryAction.icon)}" class="w-4 h-4 text-slate-500"></i>` : ''}
                      ${escapeHtml(secondaryAction.label)}
                    </button>`
                  : ''
              }
              ${
                primaryAction
                  ? `<button type="button" id="${escapeHtml(primaryAction.id || 'seller-dash-pri-btn')}" ${
                      primaryAction.tab ? `data-seller-nav="${escapeHtml(primaryAction.tab)}"` : ''
                    } class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0">
                      ${primaryAction.icon ? `<i data-lucide="${escapeHtml(primaryAction.icon)}" class="w-4 h-4"></i>` : ''}
                      ${escapeHtml(primaryAction.label)}
                    </button>`
                  : ''
              }
            </div>
          </div>

          <!-- 1. YANG PERLU DILAKUKAN (Seller Center Action Strip) -->
          ${
            todos.length > 0
              ? `
            <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
              <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
                <h2 class="font-display font-bold text-sm text-slate-900">${escapeHtml(todoTitle)}</h2>
                <span class="text-[11px] text-slate-400">Klik item untuk langsung proses</span>
              </div>
              <div class="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100">
                ${todos
                  .map(
                    (t) => `
                  <button type="button" ${
                    t.tab ? `data-seller-nav="${escapeHtml(t.tab)}"` : ''
                  } class="p-4 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group focus:outline-none">
                    <div class="font-mono text-2xl font-extrabold tabular-nums ${toneValClass(t.tone)} group-hover:translate-x-0.5 transition-transform">${escapeHtml(String(t.value))}</div>
                    <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1">
                      <span class="truncate">${escapeHtml(t.label)}</span>
                      ${t.tab ? `<i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0 transition-colors"></i>` : ''}
                    </div>
                    ${t.hint ? `<div class="text-[11px] text-slate-400 mt-0.5 truncate">${escapeHtml(t.hint)}</div>` : ''}
                  </button>`
                  )
                  .join('')}
              </div>
            </section>`
              : ''
          }

          <!-- 2. MENU CEPAT (GoBiz / Tokopedia Seller Shortcut Row) -->
          ${
            shortcuts.length > 0
              ? `
            <section class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              ${shortcuts
                .map(
                  (sc) => `
                <button type="button" data-seller-nav="${escapeHtml(sc.tab)}" class="flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
                  <div class="w-9 h-9 rounded-lg ${sc.accent || 'bg-emerald-50 text-emerald-700'} flex items-center justify-center shrink-0">
                    <i data-lucide="${escapeHtml(sc.icon)}" class="w-4 h-4"></i>
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-emerald-700 truncate">${escapeHtml(sc.label)}</div>
                    ${sc.sub ? `<div class="text-[11px] text-slate-400 truncate">${escapeHtml(sc.sub)}</div>` : ''}
                  </div>
                </button>`
                )
                .join('')}
            </section>`
              : ''
          }

          <!-- 3. RINGKASAN PERFORMA (Tabular KPI Cards) -->
          ${
            kpis.length > 0
              ? `
            <section class="grid ${kpiCols} gap-4">
              ${kpis
                .map(
                  (k) => `
                <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
                  <div class="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                    <span class="truncate">${escapeHtml(k.label)}</span>
                    ${k.metaRight ? `<span class="font-mono font-semibold text-slate-700 shrink-0">${escapeHtml(k.metaRight)}</span>` : ''}
                  </div>
                  <div class="font-mono text-xl sm:text-2xl font-extrabold tabular-nums mt-2 ${toneValClass(k.tone)}">${escapeHtml(String(k.value))}</div>
                  ${
                    typeof k.progressPct === 'number'
                      ? `<div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5"><div class="h-full bg-emerald-500 rounded-full" style="width:${Math.max(0, Math.min(100, k.progressPct))}%"></div></div>`
                      : ''
                  }
                  ${k.sub ? `<div class="text-xs text-slate-500 mt-1.5 truncate">${escapeHtml(k.sub)}</div>` : ''}
                </div>`
                )
                .join('')}
            </section>`
              : ''
          }

          <!-- 4. GRAFIK PERFORMA + DAFTAR PRIORITAS -->
          <section class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            ${
              chart
                ? `
              <div class="${list ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200/90 p-5">
                <div class="mb-4">
                  <h2 class="font-display font-bold text-sm text-slate-900">${escapeHtml(chart.title)}</h2>
                  ${chart.subtitle ? `<p class="text-xs text-slate-500 mt-0.5">${escapeHtml(chart.subtitle)}</p>` : ''}
                </div>
                <div class="${chart.heightClass || 'h-64'} relative w-full">
                  <canvas id="${escapeHtml(chart.id)}"></canvas>
                </div>
              </div>`
                : ''
            }

            ${
              list
                ? `
              <div class="${chart ? 'lg:col-span-5' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200/90 overflow-hidden flex flex-col">
                <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <h2 class="font-display font-bold text-sm text-slate-900 truncate">${escapeHtml(list.title)}</h2>
                    ${list.subtitle ? `<p class="text-xs text-slate-500 mt-0.5 truncate">${escapeHtml(list.subtitle)}</p>` : ''}
                  </div>
                  ${
                    list.actionTab && list.actionLabel
                      ? `<button type="button" data-seller-nav="${escapeHtml(list.actionTab)}" class="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0">${escapeHtml(list.actionLabel)}</button>`
                      : list.countLabel
                      ? `<span class="font-mono text-xs font-semibold text-slate-500 shrink-0">${escapeHtml(list.countLabel)}</span>`
                      : ''
                  }
                </div>
                <div class="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-80">
                  ${list.bodyHtml || `<div class="p-8 text-center text-xs sm:text-sm text-slate-500">${escapeHtml(list.emptyText || 'Belum ada data.')}</div>`}
                </div>
              </div>`
                : ''
            }
          </section>
        </div>
      `;

      container.querySelectorAll('[data-seller-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          navTo(btn.getAttribute('data-seller-nav'));
        });
      });
    },
  };

  // Close open print modal or dialog with Escape key
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const printRoot = document.getElementById('print-modal-root');
      if (printRoot && printRoot.innerHTML.trim()) {
        UI.closePrintModal();
        return;
      }
      const modalRoot = document.getElementById('modal-root');
      if (modalRoot && modalRoot.innerHTML.trim()) {
        UI.closeModal();
      }
    });
  }

  function getAppPrice(appKey, cfg) {
    const platformCfg = cfg || (API && typeof API.getPlatformConfig === 'function' ? API.getPlatformConfig() : null) || {};
    const map = platformCfg.app_prices || {};
    if (appKey && Number(map[appKey]) > 0) return Math.round(Number(map[appKey]));
    const def = BUKAS_CONFIG.pricing[appKey];
    if (def && Number(def.monthly) > 0) return Math.round(Number(def.monthly));
    return Math.round(Number(platformCfg.price_monthly) || 29000);
  }

  function calculateTax(subtotal, cfg) {
    const platformCfg = cfg || (API && typeof API.getPlatformConfig === 'function' ? API.getPlatformConfig() : null) || {};
    const base = Math.max(0, Math.round(Number(subtotal) || 0));
    const rawRate = platformCfg.tax_rate === undefined || platformCfg.tax_rate === null ? 11 : Number(platformCfg.tax_rate);
    const enabled = platformCfg.tax_enabled !== false && Number.isFinite(rawRate) && rawRate > 0;
    const rate = enabled ? Math.min(30, Math.max(0, Math.round(rawRate * 100) / 100)) : 0;
    const taxAmount = enabled ? Math.round((base * rate) / 100) : 0;
    const total = base + taxAmount;
    return { subtotal: base, enabled, rate, taxAmount, total };
  }

  // Expose globally for modular scripts
  global.BUKAS_CONFIG = BUKAS_CONFIG;
  global.AuthUtil = AuthUtil;
  global.API = API;
  global.QRISUtil = QRISUtil;
  global.ImageUtil = ImageUtil;
  global.ChartRegistry = ChartRegistry;
  global.UI = UI;
  global.formatRp = formatRp;
  global.getAppPrice = getAppPrice;
  global.calculateTax = calculateTax;
  global.formatDateID = formatDateID;
  global.daysRemaining = daysRemaining;
  global.getTenantStatus = getTenantStatus;
  global.normalizePhone = normalizePhone;
  global.buildWaUrl = buildWaUrl;
  global.escapeHtml = escapeHtml;
  global.sanitizeLogoUrl = sanitizeLogoUrl;
  global.refreshIcons = refreshIcons;
  global.todayISO = todayISO;
  global.offsetDateISO = offsetDateISO;
  global.currentMonthISO = currentMonthISO;
})(window);
