/* ==========================================================================
   mdigi.my.id — config.js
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

    _jsQrPromise: null,
    _pendingRenders: [],

    _ensureJsQR() {
      if (typeof window.jsQR === 'function') return Promise.resolve(window.jsQR);
      if (this._jsQrPromise) return this._jsQrPromise;
      this._jsQrPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
        s.async = true;
        s.onload = () => {
          if (typeof window.jsQR === 'function') resolve(window.jsQR);
          else reject(new Error('Library jsQR tidak tersedia setelah dimuat.'));
        };
        s.onerror = () => {
          this._jsQrPromise = null;
          reject(new Error('Gagal memuat pemindai QRIS (jsQR). Periksa koneksi internet Anda.'));
        };
        document.head.appendChild(s);
      });
      return this._jsQrPromise;
    },

    flushPending() {
      if (typeof window.QRCode !== 'function' || !this._pendingRenders.length) return;
      const queue = this._pendingRenders.splice(0, this._pendingRenders.length);
      queue.forEach((item) => {
        if (item.el && document.contains(item.el)) {
          this.renderToElement(item.el, item.text, item.size);
        }
      });
    },

    /**
     * Reads QRIS text string from an uploaded image purely in browser via jsQR (lazy-loaded on demand)
     */
    decodeQRISFromFile(file) {
      return this._ensureJsQR().then(
        () =>
          new Promise((resolve, reject) => {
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
          })
      );
    },

    renderToElement(el, text, size) {
      if (!el) return;
      el.innerHTML = '';
      if (typeof window.QRCode !== 'function') {
        this._pendingRenders.push({ el, text, size });
        el.innerHTML = '<div class="p-4 text-xs text-slate-500">Menyiapkan kode QR...</div>';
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
        hero: base + '/src/assets/images/hero_mdigi_office_1795852905991.jpg',
        bannerApotekKlinik: base + '/src/assets/images/banner_mdigi_kesehatan_1795852908122.jpg',
        bannerBengkelUmkm: base + '/src/assets/images/banner_mdigi_ekosistem_1795852908965.jpg',
        sekolah: base + '/src/assets/images/app_bukas_sekolah_1795599391355.jpg',
        percetakan: base + '/src/assets/images/app_bukas_percetakan_1795599391421.jpg',
        toko: base + '/src/assets/images/app_bukas_toko_1795599393658.jpg',
        laundry: base + '/src/assets/images/app_bukas_laundry_1795604524155.jpg',
        apotek: base + '/src/assets/images/app_bukas_apotek_1795716801815.jpg',
        klinik: base + '/src/assets/images/app_bukas_klinik_1795716802790.jpg',
        bengkel: base + '/src/assets/images/app_bukas_bengkel_1795716803014.jpg',
        bimbel: base + '/src/assets/images/app_mdigi_bimbel_1795850001982.jpg',
        pesantren: base + '/src/assets/images/app_mdigi_pesantren_1795850004049.jpg',
        paud: base + '/src/assets/images/app_mdigi_paud_1795850004884.jpg',
        cucimobil: base + '/src/assets/images/app_mdigi_cucimobil_1795862775390.jpg',
        barbershop: base + '/src/assets/images/app_mdigi_barbershop_1795862775947.jpg',
        servishp: base + '/src/assets/images/app_mdigi_servishp_1795862778176.jpg',
        rental: base + '/src/assets/images/app_mdigi_rental_1795862778092.jpg',
        tokoonline: base + '/src/assets/images/app_mdigi_tokoonline_1795865325422.jpg',
        prdKopiGayo: base + '/src/assets/images/prd_kopi_gayo_1795865325661.jpg',
        prdKeripikPisang: base + '/src/assets/images/prd_keripik_pisang_1795865325908.jpg',
        prdMaduHutan: base + '/src/assets/images/prd_madu_hutan_1795865328388.jpg',
        prdSambalRoast: base + '/src/assets/images/prd_sambal_roast_1795865331068.jpg',
        undangan: base + '/src/assets/images/app_mdigi_undangan_1795870566512.jpg',
        undanganWedding: base + '/src/assets/images/undangan_wedding_floral_1795870568343.jpg',
        undanganInstansi: base + '/src/assets/images/undangan_instansi_hall_1795870570592.jpg',
        hris: base + '/src/assets/images/app_mdigi_hris_1795980071829.jpg',
        eoffice: base + '/src/assets/images/app_mdigi_eoffice_1795981627708.jpg',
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
      bimbel: {
        label: 'mdigi Bimbel & Kursus',
        short: 'Bimbel',
        tagline: 'Absensi Potong Kuota Otomatis, Perpanjangan Paket QRIS 0% & Hitung Honor Tentor',
        colorText: 'text-blue-700',
        colorBg: 'bg-blue-50',
        demoTenantId: 'tenant-bimbel-cerdas',
        roles: [
          { id: 'owner', label: 'Owner / Admin Bimbel' },
          { id: 'tentor', label: 'Tentor / Pengajar' },
        ],
      },
      pesantren: {
        label: 'mdigi Pesantren & Tahfidz',
        short: 'Pesantren',
        tagline: 'Syahriah Pondok, Buku Mutabaah Tahfidz, Uang Saku Cashless & Portal Wali Santri',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-pondok-tahfidz',
        roles: [
          { id: 'pengasuh', label: 'Pengasuh / Bendahara' },
          { id: 'ustadz', label: 'Ustadz / Musyrif' },
          { id: 'wali', label: 'Portal Wali Santri' },
        ],
      },
      paud: {
        label: 'mdigi PAUD & Daycare',
        short: 'PAUD & Daycare',
        tagline: 'Buku Penghubung Harian ke WA Ortu, Antar-Jemput + Denda Telat & SPP Catering',
        colorText: 'text-rose-700',
        colorBg: 'bg-rose-50',
        demoTenantId: 'tenant-paud-ceria',
        roles: [
          { id: 'owner', label: 'Kepala / Owner PAUD' },
          { id: 'bunda', label: 'Bunda / Guru Kelas' },
        ],
      },
      cucimobil: {
        label: 'mdigi Cuci Mobil & Motor',
        short: 'Cuci Mobil',
        tagline: 'Kasir Plat Nomor, Antrean 4 Tahap, Komisi Tukang Cuci & Kartu Loyalitas 5x Gratis 1x',
        colorText: 'text-sky-700',
        colorBg: 'bg-sky-50',
        demoTenantId: 'tenant-kilat-doorsmeer',
        roles: [
          { id: 'owner', label: 'Owner / Kasir' },
          { id: 'pencuci', label: 'Tim Pencuci' },
        ],
      },
      barbershop: {
        label: 'mdigi Barbershop & Salon',
        short: 'Barbershop',
        tagline: 'Kasir Jasa + Produk Retail, Komisi Capster Terpisah, Booking Kursi & WA Repeat Order',
        colorText: 'text-amber-800',
        colorBg: 'bg-amber-50',
        demoTenantId: 'tenant-barber-raja',
        roles: [
          { id: 'owner', label: 'Owner / Kasir' },
          { id: 'capster', label: 'Capster / Terapis' },
        ],
      },
      servishp: {
        label: 'mdigi Servis HP & Elektronik',
        short: 'Servis HP',
        tagline: 'Terima Unit & IMEI, Konfirmasi Biaya WA, Stok Sparepart, Garansi & Laba Bersih Otomatis',
        colorText: 'text-cyan-700',
        colorBg: 'bg-cyan-50',
        demoTenantId: 'tenant-dokter-gadget',
        roles: [
          { id: 'admin', label: 'Owner / Front Desk' },
          { id: 'teknisi', label: 'Teknisi Servis' },
        ],
      },
      rental: {
        label: 'mdigi Rental & Sewa',
        short: 'Rental & Sewa',
        tagline: 'Kalender Anti Double-Booking, Jaminan KTP & Deposit, Denda Telat Otomatis & ROI Unit',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-nusantara-rental',
        roles: [
          { id: 'owner', label: 'Owner / Admin Rental' },
          { id: 'petugas', label: 'Petugas Serah-Terima' },
        ],
      },
      tokoonline: {
        label: 'mdigi Toko Online UMKM',
        short: 'Toko Online',
        tagline: 'Etalase Web + Keranjang WA, Auto-Kompres WebP ≤60 KB, Mode CDN R2 & 0-EP Static JSON',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-kopi-nusantara',
        roles: [
          { id: 'owner', label: 'Owner / Admin Toko' },
          { id: 'cs', label: 'Admin CS / Packing' },
          { id: 'pembeli', label: 'Etalase Pembeli' },
        ],
      },
      undangan: {
        label: 'mdigi Undangan & Event',
        short: 'Undangan Digital',
        tagline: 'Undangan Resmi Instansi & Pernikahan, Unduh Kartu Gambar Anti-Phishing, QR Check-In & RSVP',
        icon: 'mail-open',
        colorText: 'text-amber-700',
        colorBg: 'bg-amber-50',
        demoTenantId: 'tenant-undangan-raya',
        roles: [
          { id: 'owner', label: 'Owner / WO / Admin Instansi' },
          { id: 'panitia', label: 'Panitia Registrasi & Check-In' },
        ],
      },
      hris: {
        label: 'mdigi HRIS & Payroll',
        short: 'HRIS & Payroll',
        tagline: 'Absensi GPS/Swafoto, Cuti & Lembur, Payroll BPJS & PPh 21 TER, Slip Gaji WA',
        icon: 'briefcase',
        colorText: 'text-indigo-700',
        colorBg: 'bg-indigo-50',
        demoTenantId: 'tenant-nusantara-corp',
        roles: [
          { id: 'hrd', label: 'Owner / HRD & Payroll' },
          { id: 'manager', label: 'Manajer Divisi' },
          { id: 'karyawan', label: 'Portal Karyawan (ESS)' },
        ],
      },
      eoffice: {
        label: 'mdigi E-Office & Arsip',
        short: 'E-Office & Arsip',
        tagline: 'Surat Masuk/Keluar, Disposisi Digital, TTE QR Kop Surat, Arsip JRA & Notulen',
        icon: 'file-text',
        colorText: 'text-blue-700',
        colorBg: 'bg-blue-50',
        demoTenantId: 'tenant-sinergi-office',
        roles: [
          { id: 'admin', label: 'Admin Tata Usaha / Sekretaris' },
          { id: 'pimpinan', label: 'Direktur / Pimpinan' },
          { id: 'staf', label: 'Staf / Kepala Bagian' },
        ],
      },
    },

    seo: {
      siteName: 'mdigi.my.id',
      rootDomain: 'mdigi.my.id',
      defaultOrigin: 'https://mdigi.my.id',
      locale: 'id_ID',
      defaultImageKey: 'hero',
      defaultRobots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
      privateRobots: 'noindex, nofollow',
      views: {
        landing: {
          title: 'mdigi.my.id — 18 Aplikasi E-Office, HRIS Payroll, Kasir, Toko Online & Bisnis Mulai 29rb',
          description:
            'Kelola E-Office Persuratan & Arsip Digital, HRIS Absensi GPS & Payroll PPh 21 TER, Undangan Digital, Toko Online UMKM, Cuci Mobil, Barbershop, Servis HP, Rental, Sekolah, Bimbel, Pesantren, PAUD, Apotek, Klinik, Bengkel, Toko, Laundry & Percetakan. QRIS 0%!',
          keywords:
            'aplikasi e-office indonesia, persuratan dinas disposisi digital, arsip digital jra, tanda tangan elektronik qr, aplikasi hris umkm, aplikasi absensi gps swafoto, aplikasi payroll bpjs pph 21 ter, aplikasi undangan digital, aplikasi toko online umkm, aplikasi kasir, aplikasi pembukuan umkm, mdigi.my.id',
          canonicalPath: '/',
          ogType: 'website',
          imageKey: 'hero',
          imageAlt: 'Kantor mdigi.my.id — Platform 18 Aplikasi E-Office, HRIS Payroll, Kasir, Toko Online & Pembukuan UMKM Indonesia',
          robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
        },
        landingCategories: {
          jasa: {
            title: 'Aplikasi Bisnis Jasa: Cuci Mobil, Barbershop, Servis HP & Rental — mdigi.my.id',
            description:
              'Kelola antrean doorsmeer, komisi tukang cuci & capster, tiket servis HP/laptop + garansi, dan jadwal rental anti double-booking dengan QRIS 0% & nota WA.',
            keywords:
              'aplikasi cuci mobil doorsmeer, aplikasi barbershop salon, aplikasi servis hp elektronik, aplikasi rental mobil kamera, hitung komisi otomatis, mdigi.my.id',
            imageKey: 'cucimobil',
          },
          pendidikan: {
            title: 'Aplikasi Pendidikan: Sekolah, Bimbel, Pesantren & PAUD — mdigi.my.id',
            description:
              'Digitalisasi administrasi SPP sekolah, kuota pertemuan bimbel, syahriah & tahfidz pesantren, serta buku penghubung PAUD/Daycare dengan QRIS 0% potongan.',
            keywords:
              'aplikasi spp sekolah, aplikasi bimbel kursus, aplikasi pesantren tahfidz, aplikasi paud daycare, buku penghubung orang tua, qris pendidikan, mdigi.my.id',
            imageKey: 'sekolah',
          },
          kesehatan: {
            title: 'Aplikasi Apotek & Klinik Bidan Online — mdigi.my.id',
            description:
              'Atur stok obat batch & kedaluwarsa (ED), tebus resep, antrean poli, rekam medis ringan, dan pengingat kontrol pasien via WhatsApp untuk Apotek & Klinik.',
            keywords:
              'aplikasi apotek, aplikasi stok obat batch ed, aplikasi klinik bidan, rekam medis ringan, antrean poli pasien, kasir kesehatan, mdigi.my.id',
            imageKey: 'bannerApotekKlinik',
          },
          retail: {
            title: 'Aplikasi Toko Online UMKM, Kasir Toko, Bengkel, Laundry & Percetakan — mdigi.my.id',
            description:
              'Bangun toko online UMKM hemat storage (WebP & CDN 0-EP), kasir POS toko, work order bengkel, tracking laundry & percetakan dengan struk 58mm & QRIS 0% potongan.',
            keywords:
              'aplikasi toko online umkm, katalog produk whatsapp, aplikasi kasir toko, aplikasi bengkel work order, aplikasi laundry kiloan, aplikasi percetakan digital, struk thermal 58mm, qris umkm, mdigi.my.id',
            imageKey: 'tokoonline',
          },
        },
        'platform-login': {
          title: 'Login Super Admin Platform — mdigi.my.id',
          description:
            'Masuk ke panel administrator platform mdigi.my.id untuk mengelola tenant, katalog aplikasi, langganan, dan program affiliate.',
          keywords: 'login admin mdigi.my.id, panel super admin saas',
          canonicalPath: '/admin',
          ogType: 'website',
          imageKey: 'hero',
          robots: 'noindex, nofollow',
        },
        superadmin: {
          title: 'Panel Super Admin — mdigi.my.id',
          titleWithTabTemplate: '{tabLabel} · Super Admin — mdigi.my.id',
          description:
            'Dashboard kendali utama platform multi-tenant mdigi.my.id untuk pemantauan MRR, manajemen tenant aktif, pengaturan harga, dan komisi affiliate.',
          keywords: 'dashboard super admin mdigi.my.id, manajemen tenant saas',
          canonicalPath: '/admin',
          ogType: 'website',
          imageKey: 'hero',
          robots: 'noindex, nofollow',
          tabs: {
            overview: 'Ringkasan Platform',
            tenants: 'Manajemen Tenant',
            affiliate: 'Program Affiliate',
            catalog: 'Katalog & Harga Aplikasi',
            platform: 'Pengaturan Platform',
            roles: 'Role & Hak Akses',
            system: 'Backup & Sistem',
          },
        },
        'tenant-not-found': {
          title: 'Subdomain Tidak Ditemukan — mdigi.my.id',
          description:
            'Alamat subdomain yang Anda akses belum terdaftar di ekosistem mdigi.my.id. Pilih subdomain terdaftar atau daftar aplikasi baru sekarang.',
          keywords: 'subdomain mdigi.my.id, login pelanggan mdigi',
          canonicalPath: '/',
          ogType: 'website',
          imageKey: 'hero',
          robots: 'noindex, nofollow',
        },
        'tenant-public': {
          titleTemplate: '{tenantName} — {appShort} Resmi ({subdomain}.mdigi.my.id)',
          descriptionTemplate:
            'Halaman resmi {tenantName} ({subdomain}.mdigi.my.id). Lihat katalog produk, daftar harga layanan, jam operasional, dan pesan langsung via WhatsApp atau QRIS 0%.',
          ogType: 'website',
          robots: 'index, follow, max-image-preview:large',
        },
        'tenant-login': {
          titleTemplate: 'Login Admin {tenantName} — {appLabel}',
          descriptionTemplate:
            'Portal login resmi {tenantName} berbasis {appLabel} ({subdomain}.mdigi.my.id). Masuk dengan cepat dari HP atau komputer untuk mengelola operasional harian.',
          ogType: 'website',
          robots: 'noindex, nofollow',
        },
        'tenant-paywall': {
          titleTemplate: 'Perpanjangan Langganan {tenantName} — {appLabel}',
          descriptionTemplate:
            'Masa aktif layanan {appLabel} untuk {tenantName} sedang dikunci sementara. Perpanjang langganan via QRIS Dinamis untuk membuka kembali seluruh data.',
          ogType: 'website',
          robots: 'noindex, nofollow',
        },
        tenant: {
          titleTemplate: '{tenantName} — {appLabel}',
          titleWithTabTemplate: '{tabLabel} · {tenantName} ({appShort})',
          descriptionTemplate:
            '{tenantName} menggunakan {appLabel} di {subdomain}.mdigi.my.id untuk {tagline}. Dilengkapi QRIS Dinamis 0% potongan, cetak struk 58mm & laporan otomatis.',
          ogType: 'website',
          robots: 'index, follow, max-image-preview:large',
        },
      },
      apps: {
        sekolah: {
          titleSuffix: 'mdigi Sekolah',
          defaultTitle: 'mdigi Sekolah — Aplikasi SPP, Tabungan & BKU',
          descriptionTemplate:
            'Kelola pembayaran SPP, tabungan siswa, penggajian guru, portal wali murid & BKU {tenantName} secara transparan dengan {appLabel} (QRIS 0% & cetak struk).',
          loginDescriptionTemplate:
            'Portal login Bendahara, Kepala Sekolah & Wali Murid {tenantName}. Cek tagihan SPP, tabungan siswa, dan laporan keuangan sekolah via {appLabel}.',
          keywords:
            'aplikasi spp sekolah, tabungan siswa, penggajian guru, buku kas umum sekolah, portal wali murid, {tenantName}, mdigi sekolah',
          schemaCategory: 'EducationalApplication',
          imageKey: 'sekolah',
        },
        bimbel: {
          titleSuffix: 'mdigi Bimbel & Kursus',
          defaultTitle: 'mdigi Bimbel — Absensi Kuota & Honor Tentor',
          descriptionTemplate:
            'Atur absensi potong kuota pertemuan otomatis, perpanjangan paket belajar QRIS 0%, dan perhitungan honor tentor {tenantName} bersama {appLabel}.',
          loginDescriptionTemplate:
            'Masuk ke sistem {tenantName} ({appLabel}) untuk absensi siswa, pantau sisa kuota belajar, dan kelola jadwal serta honor tentor secara akurat.',
          keywords:
            'aplikasi bimbel, aplikasi kursus, absensi potong kuota pertemuan, honor tentor otomatis, tagihan paket les, {tenantName}, mdigi bimbel',
          schemaCategory: 'EducationalApplication',
          imageKey: 'bimbel',
        },
        pesantren: {
          titleSuffix: 'mdigi Pesantren & Tahfidz',
          defaultTitle: 'mdigi Pesantren — Syahriah, Tahfidz & Uang Saku',
          descriptionTemplate:
            'Digitalisasi syahriah pondok, buku mutabaah setoran tahfidz, dompet uang saku cashless & portal wali santri {tenantName} dengan {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Pengasuh, Ustadz/Musyrif & Wali Santri {tenantName}. Pantau hafalan tahfidz, syahriah, dan saldo uang saku santri via {appLabel}.',
          keywords:
            'aplikasi pesantren, aplikasi tahfidz, pembayaran syahriah pondok, uang saku cashless santri, portal wali santri, {tenantName}, mdigi pesantren',
          schemaCategory: 'EducationalApplication',
          imageKey: 'pesantren',
        },
        paud: {
          titleSuffix: 'mdigi PAUD & Daycare',
          defaultTitle: 'mdigi PAUD & Daycare — Buku Penghubung & SPP',
          descriptionTemplate:
            'Kirim buku penghubung harian anak ke WA orang tua, catat absensi antar-jemput & denda telat, serta tagih SPP catering {tenantName} via {appLabel}.',
          loginDescriptionTemplate:
            'Masuk ke aplikasi {tenantName} ({appLabel}) untuk mengisi buku penghubung harian anak, absensi jemput, dan laporan SPP PAUD & Daycare.',
          keywords:
            'aplikasi paud, aplikasi daycare, buku penghubung harian anak, absensi antar jemput tk, spp catering daycare, {tenantName}, mdigi paud',
          schemaCategory: 'EducationalApplication',
          imageKey: 'paud',
        },
        percetakan: {
          titleSuffix: 'mdigi Percetakan',
          defaultTitle: 'mdigi Percetakan — Kalkulator Cetak & Tracking',
          descriptionTemplate:
            'Hitung order cetak per m2 (P x L) & lembaran, kelola DP/pelunasan, pantau progres produksi & kirim nota WA {tenantName} dengan {appLabel}.',
          loginDescriptionTemplate:
            'Masuk ke kasir & papan produksi {tenantName} ({appLabel}) untuk kalkulator harga cetak otomatis, antrean mesin, dan pelunasan piutang pelanggan.',
          keywords:
            'aplikasi percetakan, kalkulator cetak m2 banner, kasir digital printing, tracking produksi percetakan, nota dp pelunasan, {tenantName}, mdigi percetakan',
          schemaCategory: 'BusinessApplication',
          imageKey: 'percetakan',
        },
        toko: {
          titleSuffix: 'mdigi Toko Umum',
          defaultTitle: 'mdigi Toko Umum — Kasir POS, Stok & Laba Rugi',
          descriptionTemplate:
            'Layani transaksi kasir POS cepat, pantau stok & HPP modal, cetak struk thermal 58mm, dan cek laba harian {tenantName} menggunakan {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Owner & Kasir {tenantName} ({appLabel}). Catat penjualan retail, stok barang, pembayaran QRIS 0%, dan laporan laba rugi harian.',
          keywords:
            'aplikasi kasir toko, pos retail umkm, manajemen stok barang, cetak struk bluetooth 58mm, laporan laba rugi toko, {tenantName}, mdigi toko',
          schemaCategory: 'BusinessApplication',
          imageKey: 'toko',
        },
        laundry: {
          titleSuffix: 'mdigi Laundry',
          defaultTitle: 'mdigi Laundry — Kasir Kiloan & Notifikasi WA',
          descriptionTemplate:
            'Kelola kasir timbang laundry kiloan & satuan, tracking status cuci-setrika-selesai, serta kirim notifikasi WA siap ambil {tenantName} via {appLabel}.',
          loginDescriptionTemplate:
            'Masuk ke sistem kasir & operator {tenantName} ({appLabel}) untuk mencatat order cucian kiloan/satuan, tracking proses, dan nota WhatsApp.',
          keywords:
            'aplikasi kasir laundry, laundry kiloan dan satuan, tracking status cucian, notifikasi wa laundry siap ambil, {tenantName}, mdigi laundry',
          schemaCategory: 'BusinessApplication',
          imageKey: 'laundry',
        },
        apotek: {
          titleSuffix: 'mdigi Apotek',
          defaultTitle: 'mdigi Apotek — Kasir Obat, Batch & Alert ED',
          descriptionTemplate:
            'Kelola penjualan obat OTC & tebus resep dokter, pantau nomor batch & peringatan kedaluwarsa (ED), serta cetak etiket {tenantName} dengan {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Apoteker & Kasir {tenantName} ({appLabel}) untuk transaksi obat bebas/resep, kontrol stok batch/ED, dan pembukuan apotek.',
          keywords:
            'aplikasi apotek, kasir obat resep otc, manajemen stok batch obat, alert kedaluwarsa obat ed, etiket obat, {tenantName}, mdigi apotek',
          schemaCategory: 'MedicalApplication',
          imageKey: 'apotek',
        },
        klinik: {
          titleSuffix: 'mdigi Klinik & Bidan',
          defaultTitle: 'mdigi Klinik & Bidan — Antrean & Rekam Medis',
          descriptionTemplate:
            'Atur antrean poli pasien, rekam medis ringan dokter/bidan, pengingat jadwal kontrol via WhatsApp, dan kasir tindakan {tenantName} dengan {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Dokter, Bidan & Admin Pendaftaran {tenantName} ({appLabel}) untuk mengelola antrean pasien, rekam medis, dan kasir klinik.',
          keywords:
            'aplikasi klinik bidan, antrean poli pasien, rekam medis ringan klinik, jadwal kontrol pasien wa, kasir tindakan medis, {tenantName}, mdigi klinik',
          schemaCategory: 'MedicalApplication',
          imageKey: 'klinik',
        },
        bengkel: {
          titleSuffix: 'mdigi Bengkel',
          defaultTitle: 'mdigi Bengkel — Work Order, Sparepart & Mekanik',
          descriptionTemplate:
            'Catat Work Order servis (No. Polisi & KM), kelola stok sparepart/oli, tracking pengerjaan mekanik & garansi servis {tenantName} via {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Service Advisor & Mekanik {tenantName} ({appLabel}) untuk work order kendaraan, stok suku cadang, dan nota servis bengkel.',
          keywords:
            'aplikasi bengkel, kasir work order bengkel, stok sparepart dan oli, tracking servis mekanik, garansi bengkel motor mobil, {tenantName}, mdigi bengkel',
          schemaCategory: 'BusinessApplication',
          imageKey: 'bengkel',
        },
        cucimobil: {
          titleSuffix: 'mdigi Cuci Mobil & Motor',
          defaultTitle: 'mdigi Cuci Mobil — Kasir Plat Nomor, Antrean & Komisi',
          descriptionTemplate:
            'Kelola kasir plat nomor, antrean 4 tahap doorsmeer, komisi tukang cuci otomatis, kartu loyalitas 5x gratis 1x & notifikasi WA {tenantName} via {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Owner, Kasir & Tim Pencuci {tenantName} ({appLabel}) untuk antrean cuci mobil/motor, komisi pencuci, dan kartu member loyalitas.',
          keywords:
            'aplikasi cuci mobil, aplikasi doorsmeer, kasir steam motor mobil, komisi tukang cuci, kartu loyalitas cuci mobil, {tenantName}, mdigi cuci mobil',
          schemaCategory: 'BusinessApplication',
          imageKey: 'cucimobil',
        },
        barbershop: {
          titleSuffix: 'mdigi Barbershop & Salon',
          defaultTitle: 'mdigi Barbershop — Kasir Jasa, Produk & Komisi Capster',
          descriptionTemplate:
            'Kelola kasir jasa cukur + produk grooming, hitung komisi capster terpisah, antrean booking kursi & pengingat WA repeat order {tenantName} via {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Owner, Kasir & Capster {tenantName} ({appLabel}) untuk transaksi pangkas/salon, stok pomade, booking kursi, dan rekap komisi.',
          keywords:
            'aplikasi barbershop, aplikasi salon kecantikan, kasir pangkas rambut, komisi capster otomatis, booking kursi barbershop, {tenantName}, mdigi barbershop',
          schemaCategory: 'BusinessApplication',
          imageKey: 'barbershop',
        },
        servishp: {
          titleSuffix: 'mdigi Servis HP & Elektronik',
          defaultTitle: 'mdigi Servis HP — Tanda Terima IMEI, Sparepart & Garansi',
          descriptionTemplate:
            'Catat tanda terima servis HP/laptop (IMEI/SN), kirim konfirmasi biaya via WA, pantau stok sparepart, garansi & hitung laba bersih {tenantName} via {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Front Desk & Teknisi {tenantName} ({appLabel}) untuk tiket servis gadget, stok LCD/baterai, garansi servis, dan komisi teknisi.',
          keywords:
            'aplikasi servis hp, aplikasi servis laptop elektronik, tanda terima imei, stok sparepart lcd baterai, garansi servis hp, {tenantName}, mdigi servis hp',
          schemaCategory: 'BusinessApplication',
          imageKey: 'servishp',
        },
        rental: {
          titleSuffix: 'mdigi Rental & Sewa',
          defaultTitle: 'mdigi Rental — Anti Double-Booking, Deposit & Denda Telat',
          descriptionTemplate:
            'Kelola jadwal sewa anti double-booking, jaminan KTP & deposit, kalkulator denda keterlambatan otomatis & ROI per unit {tenantName} via {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Admin & Petugas {tenantName} ({appLabel}) untuk kontrak sewa mobil/motor/kamera/PS, tracking unit keluar, deposit, dan pengingat WA.',
          keywords:
            'aplikasi rental mobil motor, aplikasi sewa kamera ps outdoor, anti double booking, denda telat sewa otomatis, manajemen deposit rental, {tenantName}, mdigi rental',
          schemaCategory: 'BusinessApplication',
          imageKey: 'rental',
        },
        tokoonline: {
          titleSuffix: 'mdigi Toko Online UMKM',
          defaultTitle: 'mdigi Toko Online UMKM — Etalase Web, Auto-WebP & Checkout WA',
          descriptionTemplate:
            'Belanja langsung di {tenantName} ({subdomain}.mdigi.my.id) — etalase toko online UMKM berbasis {appLabel} dengan keranjang belanja, QRIS Dinamis 0%, checkout WhatsApp & pelacakan resi.',
          loginDescriptionTemplate:
            'Portal login Owner, CS & Etalase Pembeli {tenantName} ({appLabel}). Kelola katalog produk auto-WebP, pesanan online, nomor resi, dan mode hemat hosting 0-EP.',
          keywords:
            'toko online umkm, katalog whatsapp, etalase toko online ringan, auto kompres webp, cloudflare r2 umkm, checkout qris 0 persen, {tenantName}, mdigi toko online',
          schemaCategory: 'BusinessApplication',
          imageKey: 'tokoonline',
        },
        undangan: {
          titleSuffix: 'mdigi Undangan Digital & Event',
          defaultTitle: 'mdigi Undangan Digital — Resmi Instansi, Pernikahan & Kartu Gambar Anti-Link',
          descriptionTemplate:
            'Undangan resmi {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Unduh kartu undangan gambar PNG/JPG (anti-link/anti-phishing), RSVP real-time, QR Check-In & Amplop Digital QRIS 0%.',
          loginDescriptionTemplate:
            'Portal login Panitia, WO & Admin {tenantName} ({appLabel}). Kelola daftar tamu, cetak kartu undangan gambar personal, scan QR check-in hari-H, dan rekap RSVP/angpao.',
          keywords:
            'undangan digital pernikahan, undangan resmi instansi dinas, undangan gambar png anti penipuan, qr code check in tamu, rsvp katering, amplop digital qris, {tenantName}, mdigi undangan',
          schemaCategory: 'LifestyleApplication',
          imageKey: 'undangan',
        },
        hris: {
          titleSuffix: 'mdigi HRIS, Absensi & Payroll',
          defaultTitle: 'mdigi HRIS & Payroll — Absensi GPS/Swafoto, Cuti/Lembur, BPJS & PPh 21 TER',
          descriptionTemplate:
            'Portal HRIS & Payroll resmi {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Absensi GPS Geofencing, approval cuti/lembur, payroll BPJS & PPh 21 TER (PP 58/2023), serta slip gaji WhatsApp.',
          loginDescriptionTemplate:
            'Portal login HRD, Manajer & Karyawan {tenantName} ({appLabel}). Kelola absensi harian GPS, pengajuan cuti/lembur, penggajian otomatis, dan slip gaji elektronik.',
          keywords:
            'aplikasi hris indonesia, absensi online gps swafoto, payroll otomatis bpjs pph 21 ter, slip gaji whatsapp, cuti lembur karyawan, {tenantName}, mdigi hris',
          schemaCategory: 'BusinessApplication',
          imageKey: 'hris',
        },
        eoffice: {
          titleSuffix: 'mdigi E-Office, Persuratan & Arsip Digital',
          defaultTitle: 'mdigi E-Office — Persuratan Dinas, Disposisi Digital, TTE QR & Arsip JRA',
          descriptionTemplate:
            'Portal E-Office resmi {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Buku agenda surat masuk/keluar, penomoran otomatis, lembar disposisi, TTE QR Kop Surat, arsip digital JRA & notulen rapat.',
          loginDescriptionTemplate:
            'Portal login Tata Usaha, Direktur & Staf {tenantName} ({appLabel}). Kelola surat masuk/keluar, disposisi, tanda tangan elektronik QR, dan arsip perusahaan.',
          keywords:
            'aplikasi e-office indonesia, aplikasi persuratan dinas, surat masuk surat keluar, disposisi digital, arsip digital jra, tanda tangan elektronik qr, notulen rapat mom, {tenantName}, mdigi eoffice',
          schemaCategory: 'BusinessApplication',
          imageKey: 'eoffice',
        },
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
          { id: 'visitors', label: 'Analitik Visitor Web & Trafik', group: 'Operasional' },
          { id: 'tenants', label: 'Manajemen Tenant (Tambah, Perpanjang, Kunci)', group: 'Operasional' },
          { id: 'licenses', label: 'Paket Standalone White-Label & Lisensi', group: 'Operasional' },
          { id: 'affiliate', label: 'Program Affiliate & Cairkan Komisi', group: 'Operasional' },
          { id: 'catalog', label: 'Harga & Katalog 18 Aplikasi', group: 'Pengaturan' },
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
      bimbel: {
        label: 'mdigi Bimbel & Kursus',
        desc: 'Centang menu dan izin akses untuk Owner/Admin Bimbel dan Tentor Pengajar.',
        roles: [
          { id: 'owner', label: 'Owner / Admin' },
          { id: 'tentor', label: 'Tentor / Pengajar' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Bimbel & Analitik', group: 'Menu' },
          { id: 'absensi', label: 'Absensi & Potong Kuota Otomatis', group: 'Menu' },
          { id: 'siswa', label: 'Data Siswa & Perpanjangan Paket', group: 'Menu' },
          { id: 'tentor', label: 'Data Tentor & Hitung Honor', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Bimbel & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Absensi & Transaksi', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      pesantren: {
        label: 'mdigi Pesantren & Tahfidz',
        desc: 'Centang menu dan izin akses untuk Pengasuh/Bendahara, Ustadz/Musyrif, dan Wali Santri.',
        roles: [
          { id: 'pengasuh', label: 'Pengasuh / Bendahara' },
          { id: 'ustadz', label: 'Ustadz / Musyrif' },
          { id: 'wali', label: 'Wali Santri' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Pondok & Analitik', group: 'Menu' },
          { id: 'syahriah', label: 'Syahriah & Tagihan Pondok', group: 'Menu' },
          { id: 'tahfidz', label: 'Buku Mutabaah Tahfidz', group: 'Menu' },
          { id: 'saku', label: 'Dompet Uang Saku Cashless', group: 'Menu' },
          { id: 'izin', label: 'Perizinan & Kedisiplinan Santri', group: 'Menu' },
          { id: 'wali', label: 'Portal Wali Santri (Cek NIS)', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Pondok & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Data & Transaksi', group: 'Hak Aksi' },
        ],
        lockedCells: { pengasuh: ['pengaturan'] },
      },
      paud: {
        label: 'mdigi PAUD & Daycare',
        desc: 'Centang menu dan izin akses untuk Kepala/Owner PAUD dan Bunda/Guru Kelas.',
        roles: [
          { id: 'owner', label: 'Kepala / Owner PAUD' },
          { id: 'bunda', label: 'Bunda / Guru Kelas' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard PAUD & Analitik', group: 'Menu' },
          { id: 'penghubung', label: 'Buku Penghubung Harian & WA', group: 'Menu' },
          { id: 'antarjemput', label: 'Antar-Jemput & Denda Telat', group: 'Menu' },
          { id: 'tagihan', label: 'Tagihan SPP & Catering', group: 'Menu' },
          { id: 'anak', label: 'Data Anak, Alergi & Penjemput', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan PAUD & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Laporan & Tagihan', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      cucimobil: {
        label: 'mdigi Cuci Mobil & Motor',
        desc: 'Centang menu dan izin akses untuk Owner/Kasir dan Tim Pencuci.',
        roles: [
          { id: 'owner', label: 'Owner / Kasir' },
          { id: 'pencuci', label: 'Tim Pencuci' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Cuci & Analitik', group: 'Menu' },
          { id: 'kasir', label: 'Kasir Masuk Plat Nomor', group: 'Menu' },
          { id: 'antrean', label: 'Papan Antrean 4 Tahap', group: 'Menu' },
          { id: 'komisi', label: 'Komisi Pencuci & Paket', group: 'Menu' },
          { id: 'member', label: 'Member Loyalitas (5x Gratis 1x)', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Doorsmeer & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Order & Update Status', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      barbershop: {
        label: 'mdigi Barbershop & Salon',
        desc: 'Centang menu dan izin akses untuk Owner/Kasir dan Capster/Terapis.',
        roles: [
          { id: 'owner', label: 'Owner / Kasir' },
          { id: 'capster', label: 'Capster / Terapis' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Barber & Analitik', group: 'Menu' },
          { id: 'kasir', label: 'Kasir Jasa & Produk Retail', group: 'Menu' },
          { id: 'antrean', label: 'Booking & Antrean Kursi', group: 'Menu' },
          { id: 'capster', label: 'Komisi Capster & Katalog', group: 'Menu' },
          { id: 'pelanggan', label: 'Pelanggan & WA Repeat Order', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Barbershop & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Transaksi & Antrean', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      servishp: {
        label: 'mdigi Servis HP & Elektronik',
        desc: 'Centang menu dan izin akses untuk Owner/Front Desk dan Teknisi Servis.',
        roles: [
          { id: 'admin', label: 'Owner / Front Desk' },
          { id: 'teknisi', label: 'Teknisi Servis' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Servis & Analitik', group: 'Menu' },
          { id: 'terima', label: 'Terima Unit & Tanda Terima IMEI', group: 'Menu' },
          { id: 'progres', label: 'Papan Progres & Garansi', group: 'Menu' },
          { id: 'sparepart', label: 'Stok Sparepart & Modal', group: 'Menu' },
          { id: 'teknisi', label: 'Teknisi & Rekap Komisi', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Konter & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Tiket & Update Progres', group: 'Hak Aksi' },
        ],
        lockedCells: { admin: ['pengaturan'] },
      },
      rental: {
        label: 'mdigi Rental & Sewa',
        desc: 'Centang menu dan izin akses untuk Owner/Admin Rental dan Petugas Serah-Terima.',
        roles: [
          { id: 'owner', label: 'Owner / Admin Rental' },
          { id: 'petugas', label: 'Petugas Serah-Terima' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Rental & Analitik', group: 'Menu' },
          { id: 'sewa', label: 'Sewa Baru (Anti Double-Booking)', group: 'Menu' },
          { id: 'transaksi', label: 'Unit Keluar, Kembali & Denda', group: 'Menu' },
          { id: 'unit', label: 'Katalog Unit Aset & ROI', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Rental & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Buat Kontrak & Terima Kembali', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      tokoonline: {
        label: 'mdigi Toko Online UMKM',
        desc: 'Centang menu dan hak akses untuk Owner/Admin Toko, CS/Packing, dan Etalase Pembeli.',
        roles: [
          { id: 'owner', label: 'Owner / Admin Toko' },
          { id: 'cs', label: 'Admin CS / Packing' },
          { id: 'pembeli', label: 'Etalase Pembeli' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Toko & Analitik Owner', group: 'Menu' },
          { id: 'etalase', label: 'Etalase Pembeli (Storefront & Keranjang)', group: 'Menu' },
          { id: 'pesanan', label: 'Pesanan Masuk, Resi & Label 58mm', group: 'Menu' },
          { id: 'produk', label: 'Katalog Produk & Auto-Kompres WebP', group: 'Menu' },
          { id: 'media', label: 'Storage Guard, Cloudflare R2 & 0-EP JSON', group: 'Menu' },
          { id: 'aruskas', label: 'Arus Kas / BKU', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Toko & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Edit Produk, Order & Pengaturan', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'], pembeli: ['etalase'] },
      },
      undangan: {
        label: 'mdigi Undangan & Event',
        desc: 'Centang menu dan hak akses untuk Owner/WO/Admin Instansi dan Panitia Registrasi Hari-H.',
        roles: [
          { id: 'owner', label: 'Owner / WO / Admin Instansi' },
          { id: 'panitia', label: 'Panitia Registrasi & Check-In' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Beranda, Statistik RSVP & Analitik', group: 'Menu' },
          { id: 'kartu', label: 'Studio Kartu Gambar (Anti-Phishing)', group: 'Menu' },
          { id: 'tamu', label: 'Daftar Tamu, Impor Massal & Ekspor CSV', group: 'Menu' },
          { id: 'checkin', label: 'Pos Check-In QR & Suvenir Hari-H', group: 'Menu' },
          { id: 'acara', label: 'Editor Acara, Mode Instansi/Nikah & Galeri WebP', group: 'Menu' },
          { id: 'aruskas', label: 'Rekap Angpao & Kas Acara (BKU)', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Subdomain, Logo & QRIS', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Edit Acara, Tamu & Check-In', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      hris: {
        label: 'mdigi HRIS & Payroll',
        desc: 'Centang menu dan hak akses untuk Owner/HRD, Manajer Divisi, dan Portal Karyawan (ESS).',
        roles: [
          { id: 'hrd', label: 'Owner / HRD & Payroll' },
          { id: 'manager', label: 'Manajer Divisi' },
          { id: 'karyawan', label: 'Portal Karyawan (ESS)' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Beranda Eksekutif HRD & Tren Kehadiran', group: 'Menu' },
          { id: 'absensi', label: 'Absensi Online GPS/Geofence & Swafoto', group: 'Menu' },
          { id: 'cuti', label: 'Approval Cuti, Izin, Sakit & Lembur', group: 'Menu' },
          { id: 'payroll', label: 'Payroll BPJS, PPh 21 TER & Slip Gaji WA', group: 'Menu' },
          { id: 'karyawan', label: 'Database Karyawan, Shift & Aturan Geofence', group: 'Menu' },
          { id: 'ess', label: 'Portal Karyawan Mandiri (ESS)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) Pengeluaran Gaji', group: 'Menu' },
          { id: 'pengaturan', label: 'Pengaturan Perusahaan & Subdomain', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Edit Karyawan, Approval & Proses Payroll', group: 'Hak Aksi' },
        ],
        lockedCells: { hrd: ['pengaturan'], karyawan: ['ess'] },
      },
      eoffice: {
        label: 'mdigi E-Office & Arsip',
        desc: 'Centang menu dan hak akses untuk Admin Tata Usaha, Direktur/Pimpinan, dan Staf/Kepala Bagian.',
        roles: [
          { id: 'admin', label: 'Admin Tata Usaha / Sekretaris' },
          { id: 'pimpinan', label: 'Direktur / Pimpinan' },
          { id: 'staf', label: 'Staf / Kepala Bagian' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan E-Office & Antrean Prioritas', group: 'Menu' },
          { id: 'masuk', label: 'Buku Agenda Surat Masuk & Scan Lampiran', group: 'Menu' },
          { id: 'keluar', label: 'Surat Keluar, Penomoran Otomatis & TTE QR', group: 'Menu' },
          { id: 'disposisi', label: 'Lembar Disposisi & Tracking Tindak Lanjut', group: 'Menu' },
          { id: 'arsip', label: 'Arsip Digital, Kode Klasifikasi & Retensi JRA', group: 'Menu' },
          { id: 'notulen', label: 'Notulen Rapat (MoM) & Memo Internal', group: 'Menu' },
          { id: 'aruskas', label: 'Kas Operasional Sekretariat & ATK (BKU)', group: 'Menu' },
          { id: 'pengaturan', label: 'Konfigurasi Kop Surat & Tata Naskah', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Edit Surat, Disposisi & Persetujuan TTE', group: 'Hak Aksi' },
        ],
        lockedCells: { admin: ['pengaturan'], staf: ['disposisi'] },
      },
    },

    defaultRolePermissions: {
      platform: {
        owner: { overview: true, visitors: true, tenants: true, licenses: true, affiliate: true, catalog: true, platform: true, roles: true, system: true },
        admin_ops: { overview: true, visitors: true, tenants: true, licenses: false, affiliate: true, catalog: true, platform: false, roles: false, system: false },
        finance: { overview: true, visitors: true, tenants: false, licenses: false, affiliate: true, catalog: false, platform: false, roles: false, system: false },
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
      bimbel: {
        owner: { dashboard: true, absensi: true, siswa: true, tentor: true, aruskas: true, pengaturan: true, can_edit: true },
        tentor: { dashboard: true, absensi: true, siswa: true, tentor: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      pesantren: {
        pengasuh: { dashboard: true, syahriah: true, tahfidz: true, saku: true, izin: true, wali: true, aruskas: true, pengaturan: true, can_edit: true },
        ustadz: { dashboard: true, syahriah: false, tahfidz: true, saku: true, izin: true, wali: true, aruskas: false, pengaturan: false, can_edit: true },
        wali: { dashboard: false, syahriah: false, tahfidz: false, saku: false, izin: false, wali: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      paud: {
        owner: { dashboard: true, penghubung: true, antarjemput: true, tagihan: true, anak: true, aruskas: true, pengaturan: true, can_edit: true },
        bunda: { dashboard: true, penghubung: true, antarjemput: true, tagihan: false, anak: true, aruskas: false, pengaturan: false, can_edit: true },
      },
      cucimobil: {
        owner: { dashboard: true, kasir: true, antrean: true, komisi: true, member: true, aruskas: true, pengaturan: true, can_edit: true },
        pencuci: { dashboard: true, kasir: false, antrean: true, komisi: false, member: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      barbershop: {
        owner: { dashboard: true, kasir: true, antrean: true, capster: true, pelanggan: true, aruskas: true, pengaturan: true, can_edit: true },
        capster: { dashboard: true, kasir: false, antrean: true, capster: false, pelanggan: true, aruskas: false, pengaturan: false, can_edit: true },
      },
      servishp: {
        admin: { dashboard: true, terima: true, progres: true, sparepart: true, teknisi: true, aruskas: true, pengaturan: true, can_edit: true },
        teknisi: { dashboard: true, terima: false, progres: true, sparepart: true, teknisi: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      rental: {
        owner: { dashboard: true, sewa: true, transaksi: true, unit: true, aruskas: true, pengaturan: true, can_edit: true },
        petugas: { dashboard: true, sewa: true, transaksi: true, unit: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      tokoonline: {
        owner: { dashboard: true, etalase: true, pesanan: true, produk: true, media: true, aruskas: true, pengaturan: true, can_edit: true },
        cs: { dashboard: true, etalase: true, pesanan: true, produk: true, media: false, aruskas: false, pengaturan: false, can_edit: true },
        pembeli: { dashboard: false, etalase: true, pesanan: false, produk: false, media: false, aruskas: false, pengaturan: false, can_edit: false },
      },
      undangan: {
        owner: { dashboard: true, kartu: true, tamu: true, checkin: true, acara: true, aruskas: true, pengaturan: true, can_edit: true },
        panitia: { dashboard: true, kartu: true, tamu: true, checkin: true, acara: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      hris: {
        hrd: { dashboard: true, absensi: true, cuti: true, payroll: true, karyawan: true, ess: true, aruskas: true, pengaturan: true, can_edit: true },
        manager: { dashboard: true, absensi: true, cuti: true, payroll: false, karyawan: true, ess: true, aruskas: false, pengaturan: false, can_edit: true },
        karyawan: { dashboard: false, absensi: false, cuti: false, payroll: false, karyawan: false, ess: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      eoffice: {
        admin: { dashboard: true, masuk: true, keluar: true, disposisi: true, arsip: true, notulen: true, aruskas: true, pengaturan: true, can_edit: true },
        pimpinan: { dashboard: true, masuk: true, keluar: true, disposisi: true, arsip: true, notulen: true, aruskas: true, pengaturan: false, can_edit: true },
        staf: { dashboard: true, masuk: false, keluar: true, disposisi: true, arsip: true, notulen: true, aruskas: false, pengaturan: false, can_edit: true },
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
          'Jumlah siswa, kelas & transaksi tanpa batas (Unlimited) + Halaman Publik Sekolah',
          'Tagihan SPP rutin & bebas + tagih 1-klik ke WhatsApp wali murid',
          'Tabungan siswa terpisah, buku tabungan digital & cetak mutasi',
          'Modul Penggajian Guru & Staf otomatis + Slip Gaji 58mm/A5',
          'Portal Wali Murid cek NIS + bayar QRIS Dinamis 0% potongan',
          'Notifikasi operasional otomatis tunggakan SPP & jatuh tempo tagihan (aktif di HP)',
          'Buku Kas Umum (BKU) bisa dibuka offline, grafik Chart.js & akses Kepsek Read-Only',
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
          'Nota order cetak tanpa batas + Etalase Katalog Publik untuk terima order online',
          'Kalkulator cetak otomatis per m² (P × L), per lembar/pcs & biaya finishing',
          'Papan Tracking Produksi: Desain → Cetak → Siap Ambil → Selesai',
          'Sistem DP (Uang Muka), pelunasan piutang & QRIS Dinamis 0% potongan',
          'Notifikasi real-time order baru, antrean produksi & order siap diambil meski app ditutup',
          'Kabari pelanggan 1-klik ke WhatsApp saat cetakan selesai + cetak nota 58mm/A5',
          'Peran terpisah Admin/Kasir & Operator Produksi + Arus Kas BKU PDF (akses offline)',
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
          'Input produk, SKU, barcode & kategori tanpa batas (Unlimited) + Katalog Publik',
          'Kasir POS cepat + hitung kembalian tunai, diskon & QRIS Dinamis 0% potongan',
          'Pemotongan stok otomatis + notifikasi real-time stok kritis & habis di HP Owner',
          'Pencatatan HPP harga modal & laporan laba kotor harian otomatis',
          'Cetak struk Thermal Bluetooth 58mm, riwayat struk & kirim rincian ke WhatsApp',
          'Pemisahan peran Owner/Admin & Kasir POS agar stok dan laporan laba tetap aman',
          'Buku Kas Umum (BKU) dapat diakses offline & sinkron otomatis saat sinyal pulih',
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
          'Nota cucian & daftar layanan tanpa batas (Unlimited) + Halaman Daftar Tarif Publik',
          'Kasir timbang kiloan (desimal), satuan/pcs, ekspres & pilihan parfum',
          'Tracking 5 tahap: Antrean → Cuci → Setrika → Siap Ambil → Selesai',
          'Fleksibel bayar Lunas, DP, atau Bayar Saat Ambil dengan QRIS Dinamis 0% potongan',
          'Notifikasi real-time cucian siap diambil & tenggat ekspres langsung ke HP Admin',
          'Kabari pelanggan 1-klik ke WhatsApp saat cucian wangi & siap diambil',
          'Cetak nota Thermal 58mm/A5, peran Operator terpisah & Arus Kas BKU akses offline',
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
          'SKU obat, alkes & transaksi penjualan tanpa batas (Unlimited) + Katalog Publik',
          'Mode kasir Penjualan Bebas (OTC) & Tebus Resep Dokter + biaya tuslah/embalase',
          'Kontrol nomor batch + notifikasi otomatis obat hampir/lewat ED (≤90 hari) ke HP',
          'Pemotongan stok otomatis, peringatan stok kritis, estimasi laba & QRIS Dinamis 0%',
          'Cetak struk Thermal 58mm, Salinan Resep A5 & kirim etiket aturan pakai via WA',
          'Peran terpisah Apoteker/Owner & Kasir TTK dengan kontrol hak akses ketat',
          'Laporan penjualan & Buku Kas Umum (BKU) dapat diakses offline & cetak PDF',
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
          'Database pasien (No. RM) & riwayat kunjungan tanpa batas + Info Layanan Publik',
          'Antrean pasien lintas Poli Umum, KIA/Bidan, KB & Imunisasi secara real-time',
          'Rekam medis ringan lengkap (Keluhan, TTV, Diagnosa, Terapi & Peringatan Alergi)',
          'Notifikasi otomatis pasien menunggu bayar, antrean masuk & jadwal kontrol hari ini',
          'Kasir tindakan + obat klinik dengan QRIS Dinamis 0% potongan & cetak kwitansi A5',
          'Pengingat jadwal kontrol pasien 1-klik ke WhatsApp untuk meningkatkan kunjungan ulang',
          'Peran Dokter/Bidan Owner & Admin Pendaftaran + Arus Kas BKU akses offline',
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
          'Work Order (WO), jasa servis & stok sparepart tanpa batas + Halaman Publik Bengkel',
          'Catat No. Polisi, tipe kendaraan, odometer KM, mekanik & masa garansi servis',
          'Potong stok oli & sparepart otomatis saat Work Order dibuat + alert stok menipis',
          'Tracking 5 tahap: Antrean → Cek → Kerja → Siap Ambil → Selesai',
          'Notifikasi real-time progres Work Order, unit siap diambil & stok oli kritis di HP',
          'Kabari pelanggan 1-klik ke WhatsApp saat unit selesai + QRIS Dinamis 0% & nota 58mm',
          'Peran terpisah Admin/Service Advisor & Mekanik + Arus Kas BKU akses offline',
        ],
      },
      bimbel: {
        plan: 'Langganan Penuh',
        audience: 'Untuk lembaga bimbel, les privat, kursus bahasa, coding & musik',
        monthly: 49000,
        limit: 'Semua Fitur · Siswa, Paket & Tentor Unlimited',
        demoTitle: 'Bimbel Cerdas Nusantara (5 siswa, 4 paket, 3 tentor)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji absen hadir yang otomatis memotong kuota paket pertemuan',
          'Kirim WA otomatis sisa kuota belajar & materi ke orang tua',
          'Hitung & bayar honor tentor otomatis dari sesi mengajar ke BKU',
        ],
        features: [
          'Sistem paket berbasis kuota (4x, 8x, 12x pertemuan) potong otomatis saat absen',
          'Notifikasi real-time siswa sisa kuota ≤2x / habis agar perpanjangan paket tepat waktu',
          'Perpanjangan paket via Tunai, Transfer & QRIS Dinamis 0% potongan langsung ke rekening',
          'Hitung honor tentor otomatis per sesi mengajar + cetak slip honor 58mm/A5 ke BKU',
          'Kirim laporan materi & kehadiran belajar 1-klik ke WhatsApp orang tua',
          'Halaman Publik daftar program kursus untuk mempermudah pendaftaran siswa baru',
          'Peran Owner/Admin & Tentor + Grafik Analitik Owner & Arus Kas BKU akses offline',
        ],
      },
      pesantren: {
        plan: 'Langganan Penuh',
        audience: 'Untuk pondok pesantren, rumah tahfidz, TPQ & boarding school',
        monthly: 69000,
        limit: 'Semua Fitur · Santri Unlimited + Portal Wali',
        demoTitle: 'Pondok Tahfidz Al-Falah (5 santri, mutabaah & saku cashless)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji Buku Mutabaah Tahfidz (Ziyadah/Murajaah) + kirim WA wali',
          'Kelola dompet uang saku cashless santri terpisah dari kas pondok',
          'Uji Portal Wali Santri (cek NIS, bayar Syahriah QRIS 0% & cek hafalan)',
        ],
        features: [
          'Loket Syahriah / SPP pondok & uang makan dengan QRIS Dinamis 0% potongan',
          'Buku Mutabaah Tahfidz digital (Ziyadah, Murajaah, Juz, Halaman & Predikat)',
          'Dompet uang saku cashless santri (top-up wali & jajan kantin aman terpisah dari kas)',
          'Perizinan pulang/sakit santri + notifikasi real-time santri izin di luar pondok & tunggakan',
          'Kirim surat izin resmi & laporan setoran hafalan 1-klik ke WhatsApp wali santri',
          'Portal Wali Santri mandiri (cek NIS: tagihan, progres tahfidz & saldo uang saku)',
          'Peran Pengasuh/Bendahara, Ustadz/Musyrif & Wali + Arus Kas BKU akses offline',
        ],
      },
      paud: {
        plan: 'Langganan Penuh',
        audience: 'Untuk PAUD, Kelompok Bermain (KB), TK & Daycare (Penitipan Anak)',
        monthly: 69000,
        limit: 'Semua Fitur · Anak Didik Unlimited + Buku Penghubung',
        demoTitle: 'PAUD & Daycare Ceria Kids (5 anak, buku penghubung & antar-jemput)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Isi Buku Penghubung Harian (mood, makan, tidur, suhu °C) & kirim WA',
          'Uji check-in/out antar-jemput dengan hitung denda telat otomatis',
          'Kelola SPP, catering, info alergi anak & daftar penjemput resmi',
        ],
        features: [
          'Buku Penghubung Digital harian (mood, porsi makan, tidur siang, suhu °C & catatan)',
          '1-klik kirim laporan perkembangan anak yang hangat ke WhatsApp orang tua',
          'Absensi antar-jemput aman (catat pengantar, verifikasi penjemput resmi & denda telat)',
          'Notifikasi real-time anak belum dijemput, keterlambatan jemput & tunggakan SPP/catering',
          'Profil anak lengkap dengan peringatan alergi makanan/obat untuk keamanan kelas',
          'Tagihan SPP, catering & denda otomatis via QRIS Dinamis 0% + cetak kuitansi resmi',
          'Peran Kepala/Owner PAUD & Bunda Kelas + Grafik Analitik & BKU akses offline',
        ],
      },
      cucimobil: {
        plan: 'Langganan Penuh',
        audience: 'Untuk usaha cuci mobil hidrolik, steam motor, auto detailing & doorsmeer',
        monthly: 49000,
        limit: 'Semua Fitur · Kendaraan & Komisi Unlimited',
        demoTitle: 'Kilat Doorsmeer & Auto Wash (4 pencuci, 5 antrean & kartu loyalitas)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir cepat berbasis Plat Nomor + deteksi kartu loyalitas 5x gratis 1x',
          'Coba papan antrean 4 tahap & kabari pelanggan via WA saat mobil kinclong',
          'Hitung & cairkan komisi tukang cuci (% atau flat/unit) langsung ke BKU',
        ],
        features: [
          'Kasir masuk cepat berbasis Plat Nomor, ukuran kendaraan & add-on detailing/waxing',
          'Kartu member loyalitas otomatis per plat nomor (Cuci 5x Gratis 1x tanpa kartu fisik)',
          'Papan antrean 4 tahap real-time (Antre → Dicuci → Vakum/Wax → Siap Ambil)',
          'Notifikasi real-time status antrean & kendaraan siap diambil langsung ke HP Kasir/Owner',
          'Hitung komisi tukang cuci otomatis (% atau flat per unit) + cetak slip komisi ke BKU',
          'Kabari pelanggan 1-klik ke WhatsApp saat kendaraan kinclong + QRIS Dinamis 0% & 58mm',
          'Peran Owner/Kasir & Tim Pencuci + Grafik Analitik Owner & Arus Kas BKU akses offline',
        ],
      },
      barbershop: {
        plan: 'Langganan Penuh',
        audience: 'Untuk barbershop modern, pangkas rambut, salon kecantikan, spa & refleksi',
        monthly: 49000,
        limit: 'Semua Fitur · Capster, Jasa & Produk Unlimited',
        demoTitle: 'Raja Barbershop & Grooming (3 capster, jasa + pomade & antrean)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir gabungan Jasa Cukur + Produk Pomade dengan potong stok otomatis',
          'Lihat hitung komisi capster terpisah (% jasa vs % penjualan produk)',
          'Coba booking antrean kursi & pengingat WA pelanggan yang belum balik ≥21 hari',
        ],
        features: [
          'Kasir gabungan Jasa Cukur/Treatment + Produk Retail (pomade, serum, clay, tonik)',
          'Hitung komisi capster/terapis terpisah (% jasa vs % upsell produk) langsung ke BKU',
          'Booking slot & antrean kursi per capster + Halaman Publik daftar harga & jadwal',
          'Notifikasi real-time booking kursi masuk, antrean aktif & stok produk grooming menipis',
          'Riwayat gaya potong pelanggan + pengingat WA repeat order otomatis (≥21 hari)',
          'QRIS Dinamis 0% potongan, cetak struk Thermal 58mm & estimasi laba bersih harian',
          'Peran Owner/Kasir & Capster/Terapis + Grafik Analitik Owner & BKU akses offline',
        ],
      },
      servishp: {
        plan: 'Langganan Penuh',
        audience: 'Untuk konter servis HP, laptop, komputer, AC & reparasi elektronik',
        monthly: 49000,
        limit: 'Semua Fitur · Tiket Servis, IMEI & Sparepart Unlimited',
        demoTitle: 'Dokter Gadget & Laptop Care (3 teknisi, stok LCD/Baterai & garansi)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Cetak Tanda Terima Servis 58mm/A5 lengkap dengan IMEI/SN & kelengkapan',
          'Kirim persetujuan (ACC) estimasi biaya ke WA pelanggan sebelum pengerjaan',
          'Hitung laba bersih otomatis (Biaya − Modal Sparepart − Komisi Teknisi)',
        ],
        features: [
          'Form terima servis lengkap (Merk/Tipe, IMEI/SN, keluhan, kelengkapan, pola & DP)',
          'Papan progres 5 tahap + tombol WA minta ACC estimasi biaya & kabari unit selesai',
          'Notifikasi real-time tiket menunggu ACC biaya, unit siap diambil & stok sparepart kritis',
          'Manajemen stok sparepart (LCD, baterai, IC, SSD) potong otomatis per tiket servis',
          'Kalkulator laba bersih & komisi teknisi otomatis langsung tercatat ke Buku Kas (BKU)',
          'Pelacak masa garansi otomatis (7/14/30/90 hari) + QRIS Dinamis 0% & nota 58mm/A5',
          'Peran Owner/Front Desk & Teknisi Servis + Grafik Analitik Owner & BKU akses offline',
        ],
      },
      rental: {
        plan: 'Langganan Penuh',
        audience: 'Untuk rental mobil/motor, sewa kamera, PlayStation, alat camping & tenda',
        monthly: 59000,
        limit: 'Semua Fitur · Unit Aset & Kontrak Sewa Unlimited',
        demoTitle: 'Nusantara Rent Car & Gear (6 unit armada/kamera, anti double-booking)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji validasi Anti Double-Booking yang menolak bentrok jadwal per unit',
          'Coba pengembalian unit dengan kalkulator denda telat & potong deposit otomatis',
          'Pantau laporan ROI & frekuensi sewa tiap unit aset + pengingat WA jatuh tempo',
        ],
        features: [
          'Kalender & validasi Anti Double-Booking otomatis agar 1 unit tidak ter-order 2 kali',
          'Catat jaminan identitas (E-KTP/SIM/STNK), uang deposit & checklist kondisi unit',
          'Notifikasi real-time unit terlambat kembali & jatuh tempo hari ini langsung ke HP',
          'Kalkulator denda keterlambatan per jam otomatis + potong deposit & cetak kontrak 58mm',
          'Laporan performa & ROI pendapatan per unit aset + tombol Mode Servis armada',
          'Halaman Publik katalog armada/unit + pengingat WA jatuh tempo 1-klik & QRIS 0%',
          'Peran Owner/Admin & Petugas Serah-Terima + Grafik Analitik Owner & BKU akses offline',
        ],
      },
      tokoonline: {
        plan: 'Langganan Penuh',
        audience: 'Untuk toko online UMKM, brand lokal, kuliner kemasan, fashion & reseller',
        monthly: 49000,
        limit: 'Semua Fitur · Anti Penuh Storage & 0-EP Ready',
        demoTitle: 'Kopi & Cemilan Nusantara Store (5 produk, etalase, auto-WebP & resi)',
        demoHighlights: [
          'Langsung buka tanpa daftar — coba peran Owner, CS & Etalase Pembeli',
          'Uji belanja di Etalase: pilih varian, keranjang, ongkir otomatis & checkout WA/QRIS',
          'Uji Auto-Kompresi Foto WebP (≤60 KB) di browser & Mode URL Cloudflare R2 (0 KB)',
          'Download catalog.json (Static 0-EP Mode) & cetak label pengiriman 58mm',
        ],
        features: [
          'Etalase Toko Online modern + filter kategori, varian, keranjang & pelacakan pesanan',
          'Auto-Kompresi Foto ke WebP ≤60 KB langsung di browser (hemat hingga 98% storage)',
          'Mode Link Gambar CDN / Cloudflare R2 (0 KB disk) + Export Static JSON (0 Entry Process)',
          'Notifikasi real-time pesanan masuk baru, menunggu verifikasi bayar & stok produk menipis',
          'Checkout QRIS Dinamis 0% potongan, Transfer Bank, COD & kirim order 1-klik ke WA',
          'Pipeline Pesanan (Bayar → Packing → Input Resi WA → Selesai) + Cetak Label 58mm',
          'Potong stok otomatis, hitung laba HPP, Buku Kas Umum (BKU) akses offline & Grafik Owner',
        ],
      },
      undangan: {
        plan: 'Langganan Penuh',
        audience: 'Untuk Wedding Organizer (WO), EO, Instansi Pemerintah/Dinas, Kampus & Pasangan Pengantin',
        monthly: 39000,
        limit: 'Semua Fitur · Tamu Unlimited & Unduh Gambar HD',
        demoTitle: 'Raka & Nadia / Acara Resmi Instansi (Kartu Gambar PNG, QR Check-In & RSVP)',
        demoHighlights: [
          'Unduh Kartu Undangan Gambar PNG/JPG per nama tamu — kirim WA aman tanpa link/APK',
          'Bisa beralih 1-klik antara Mode Pernikahan Elegan & Mode Surat Resmi Instansi (Kop + No. Surat)',
          'Pos Check-In QR & Penukaran Suvenir Hari-H + Ekspor CSV Manifes Katering',
          'Halaman publik subdomain (?to=Nama+Tamu), Countdown, RSVP, Wishes Wall & Amplop QRIS 0%',
        ],
        features: [
          'Studio Kartu Undangan Gambar HD (1080×1440 & Story) anti-phishing tanpa harus klik link',
          '2 Mode Instan: Pernikahan (4 tema premium) & Acara Resmi Instansi (Kop Surat, No. Surat, NIP)',
          'Generator Teks WA Aman Tanpa Link + Impor Massal Tamu & Unduh Gambar PNG per Tamu',
          'Pos Check-In QR Hari-H, tanda VIP/Nomor Meja & pelacak pengambilan suvenir/seminar kit',
          'Notifikasi real-time konfirmasi kehadiran (RSVP) baru & pantauan tamu VIP belum check-in',
          'Halaman Publik Subdomain (?to=Nama+Tamu), Countdown, Google Maps, Simpan Kalender (.ics)',
          'Amplop Digital QRIS Dinamis 0% + Galeri Auto-Kompres WebP ≤60 KB & Static JSON 0-EP',
        ],
      },
      hris: {
        plan: 'Langganan Penuh',
        audience: 'Untuk PT, CV, Kantor Cabang, Startup, Pabrik, Agensi & UMKM Berkembang',
        monthly: 69000,
        limit: 'Semua Fitur · Karyawan Unlimited & Payroll Otomatis',
        demoTitle: 'PT Nusantara Karya Mandiri (6 karyawan, 3 divisi, GPS Geofence & Payroll PPh 21 TER)',
        demoHighlights: [
          'Uji Absensi Online GPS/Geofencing (radius meter) + Swafoto + deteksi telat otomatis',
          'Approval Cuti Tahunan (potong kuota otomatis), Izin, Sakit & Lembur PP 35/2021',
          'Hitung Payroll otomatis: BPJS Kesehatan 1%/4%, BPJS TK (JHT+JP) & PPh 21 TER (PP 58/2023)',
          'Cetak Slip Gaji A4/A5/58mm, kirim ringkasan via WA & catat gaji otomatis ke Buku Kas (BKU)',
        ],
        features: [
          'Absensi Online GPS Geofencing (Haversine) + Swafoto + mode WFO, WFH & Dinas Luar',
          'Approval Cuti Tahunan (saldo cuti live), Izin, Sakit & Lembur terhubung langsung ke Payroll',
          'Notifikasi real-time pengajuan cuti/lembur menunggu ACC, keterlambatan & kontrak PKWT habis',
          'Mesin Payroll Indonesia: Gaji Pokok, Tunjangan, Lembur PP 35/2021, BPJS Kes/TK & PPh 21 TER',
          'Bayar Gaji 1-Klik langsung tercatat sebagai pengeluaran di Buku Kas Umum (BKU)',
          'Cetak Slip Gaji Profesional (A4/A5/Thermal 58mm), kirim via WhatsApp & Ekspor CSV Payroll',
          'Database Karyawan PKWT/PKWTT, Shift Kerja & Portal Karyawan Mandiri (ESS) installable di HP',
        ],
      },
      eoffice: {
        plan: 'Langganan Penuh',
        audience: 'Untuk PT, CV, Instansi, Yayasan, Sekolah, Klinik, BUMN & Kantor Cabang',
        monthly: 59000,
        limit: 'Semua Fitur · Surat, Disposisi & Arsip Unlimited',
        demoTitle: 'PT Sinergi Karya Nusantara (Surat Masuk/Keluar, Disposisi, TTE QR & Arsip JRA)',
        demoHighlights: [
          'Coba Buku Agenda Surat Masuk dengan nomor agenda otomatis & unggah foto scan',
          'Buat Surat Keluar dari 6 template resmi + generator nomor surat bulan Romawi otomatis',
          'Setujui surat dengan Tanda Tangan Elektronik QR (TTE) & cetak Kop Surat Resmi A4',
          'Terbitkan Lembar Disposisi Digital, pantau Arsip JRA & kelola Notulen Rapat (MoM)',
        ],
        features: [
          'Buku Agenda Surat Masuk & Keluar dengan penomoran otomatis (Kode/Unit/Bulan Romawi/Tahun)',
          '6 Template Naskah Resmi Siap Pakai (SK, Surat Tugas, Undangan, Penawaran, Keterangan, Nota Dinas)',
          'Alur Approval Pimpinan & Tanda Tangan Elektronik QR Verifikasi + Cetak Kop Surat Resmi A4',
          'Lembar Disposisi Digital dengan instruksi, tenggat, tracking progres staf & pengingat WhatsApp',
          'Notifikasi real-time surat masuk baru, disposisi mendekati tenggat, antrean TTE & retensi JRA',
          'Arsip Digital Terklasifikasi (000–600), pemetaan rak fisik & pengingat Jadwal Retensi (JRA)',
          'Notulen Rapat (MoM) dengan checklist Action Items, Memo Internal & Buku Kas Sekretariat',
        ],
      },
    },

    faqs: [
      {
        q: 'Apakah aplikasi bisa diinstall di HP Android dan iPhone seperti aplikasi asli?',
        a: 'Bisa! Seluruh 18 aplikasi mdigi.my.id dibangun dengan teknologi Progressive Web App (PWA) modern. Cukup klik tombol "Pasang App" di Chrome Android atau "Tambahkan ke Layar Utama" di Safari iPhone/iPad agar aplikasi tampil layar penuh dengan ikon sendiri di HP—jauh lebih ringan daripada aplikasi konvensional, sekaligus tetap dapat dibuka dari tablet dan laptop.',
      },
      {
        q: 'Apakah notifikasi operasional tetap aktif meskipun aplikasi sedang ditutup?',
        a: 'Ya! Semua aplikasi dilengkapi Pusat Notifikasi Operasional & Service Worker Web Push. Setelah Anda mengaktifkan izin notifikasi, pemberitahuan status penting—seperti pesanan baru, cucian/servis siap diambil, stok menipis, obat mendekati ED, pengajuan cuti, hingga disposisi surat & TTE—akan tetap muncul di layar HP Android, iPhone (iOS 16.4+ yang dipasang ke Layar Utama), maupun laptop walaupun tab aplikasi sedang ditutup.',
      },
      {
        q: 'Apakah mdigi.my.id memotong uang dari pembayaran QRIS pelanggan saya?',
        a: 'Tidak sama sekali (0% potongan dari mdigi.my.id). Anda cukup memasukkan gambar QRIS statis milik rekening sekolah atau usaha Anda sendiri. mdigi.my.id mengubahnya secara otomatis menjadi QRIS Dinamis sesuai nominal tagihan menggunakan standar CRC16-CCITT, sehingga dana masuk 100% langsung ke rekening Anda.',
      },
      {
        q: 'Apakah laporan keuangan tetap bisa dibuka saat internet mati (offline)?',
        a: 'Ya! Berkat caching PWA & Background Sync, laporan keuangan (Arus Kas / BKU) yang telah dimuat tetap dapat dibuka meski koneksi internet terputus, lalu otomatis tersinkronisasi kembali ketika perangkat kembali online.',
      },
      {
        q: 'Bagaimana jika langganan habis? Apakah data usaha saya hilang?',
        a: 'Data Anda tetap aman tersimpan. Jika masa aktif berakhir, aplikasi hanya menampilkan layar kunci perpanjangan sementara. Begitu Anda memperpanjang langganan melalui Admin mdigi.my.id, seluruh data transaksi, stok, arsip, dan BKU langsung terbuka kembali utuh.',
      },
      {
        q: 'Bisakah Owner atau Pimpinan memantau laporan tanpa takut salah klik?',
        a: 'Bisa. Setiap aplikasi mendukung pemisahan peran (Multi-Role RBAC) seperti Owner/Pimpinan, Admin/Kasir, Operator/Teknisi, hingga mode Read-Only khusus pantau laporan & grafik PDF tanpa risiko mengubah atau menghapus transaksi.',
      },
      {
        q: 'Apakah tersedia paket beli putus (White-Label) tanpa biaya langganan bulanan?',
        a: 'Tersedia! Anda bisa membeli lisensi Standalone White-Label sekali bayar (Rp 199.000 per lisensi untuk semua aplikasi) tanpa biaya langganan bulanan. Anda akan mendapatkan paket aplikasi khusus 1 modul terpilih dengan logo & domain sendiri, tetap mendukung install PWA Android/iPhone & notifikasi Web Push, lengkap dengan Web Installer 1 Klik & kunci aktivasi lisensi resmi.',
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
          bimbel: 49000,
          pesantren: 69000,
          paud: 69000,
          cucimobil: 49000,
          barbershop: 49000,
          servishp: 49000,
          rental: 59000,
          tokoonline: 49000,
          undangan: 39000,
          hris: 69000,
          eoffice: 59000,
        },
        app_buyout_prices: {
          sekolah: 199000,
          percetakan: 199000,
          toko: 199000,
          laundry: 199000,
          apotek: 199000,
          klinik: 199000,
          bengkel: 199000,
          bimbel: 199000,
          pesantren: 199000,
          paud: 199000,
          cucimobil: 199000,
          barbershop: 199000,
          servishp: 199000,
          rental: 199000,
          tokoonline: 199000,
          undangan: 199000,
          hris: 199000,
          eoffice: 199000,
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
          bimbel: true,
          pesantren: true,
          paud: true,
          cucimobil: true,
          barbershop: true,
          servishp: true,
          rental: true,
          tokoonline: true,
          undangan: true,
          hris: true,
          eoffice: true,
        },
        app_taglines: {
          sekolah: BUKAS_CONFIG.appMeta.sekolah.tagline,
          percetakan: BUKAS_CONFIG.appMeta.percetakan.tagline,
          toko: BUKAS_CONFIG.appMeta.toko.tagline,
          laundry: BUKAS_CONFIG.appMeta.laundry.tagline,
          apotek: BUKAS_CONFIG.appMeta.apotek.tagline,
          klinik: BUKAS_CONFIG.appMeta.klinik.tagline,
          bengkel: BUKAS_CONFIG.appMeta.bengkel.tagline,
          bimbel: BUKAS_CONFIG.appMeta.bimbel.tagline,
          pesantren: BUKAS_CONFIG.appMeta.pesantren.tagline,
          paud: BUKAS_CONFIG.appMeta.paud.tagline,
          cucimobil: BUKAS_CONFIG.appMeta.cucimobil.tagline,
          barbershop: BUKAS_CONFIG.appMeta.barbershop.tagline,
          servishp: BUKAS_CONFIG.appMeta.servishp.tagline,
          rental: BUKAS_CONFIG.appMeta.rental.tagline,
          tokoonline: BUKAS_CONFIG.appMeta.tokoonline.tagline,
          undangan: BUKAS_CONFIG.appMeta.undangan.tagline,
          hris: BUKAS_CONFIG.appMeta.hris.tagline,
          eoffice: BUKAS_CONFIG.appMeta.eoffice.tagline,
        },
        faqs: BUKAS_CONFIG.faqs.map((item) => ({ q: item.q, a: item.a })),
        role_permissions: JSON.parse(JSON.stringify(BUKAS_CONFIG.defaultRolePermissions)),
        auth: {
          initialized: false,
          users: [],
        },
      },
      affiliate_settings: {
        // Pengaturan Komisi Langganan (SaaS / Aplikasi Bulanan & Tahunan)
        subscription_commission_enabled: true,
        subscription_commission_type: 'flat', // 'flat' | 'percent'
        subscription_commission_flat: 10000,
        default_commission_pct: 20,
        commission_mode: 'recurring', // 'recurring' | 'first_only'
        // Pengaturan Komisi Jual Lisensi White-Label (Beli Putus)
        whitelabel_commission_enabled: true,
        whitelabel_commission_type: 'flat', // 'flat' | 'percent'
        whitelabel_commission_flat: 10000,
        whitelabel_commission_pct: 10,
        // Pengaturan Umum Pencairan & Pendaftaran
        min_payout: 50000,
        registration_open: true,
        closed_message: '',
        commission_flat_10k_v1: true,
      },
      affiliates: [
        {
          id: 'aff-rizky',
          name: 'Rizky Pratama',
          code: 'RIZKYPRO',
          wa: '6281234001122',
          bank: 'BCA 5210-8834-11 a.n. Rizky Pratama',
          subscription_commission_type: 'flat',
          subscription_commission_flat: 10000,
          commission_pct: 20,
          whitelabel_commission_type: 'flat',
          whitelabel_commission_flat: 10000,
          whitelabel_commission_pct: 10,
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
          subscription_commission_type: 'flat',
          subscription_commission_flat: 10000,
          commission_pct: 20,
          whitelabel_commission_type: 'flat',
          whitelabel_commission_flat: 10000,
          whitelabel_commission_pct: 10,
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
          subscription_commission_type: 'flat',
          subscription_commission_flat: 10000,
          commission_pct: 20,
          whitelabel_commission_type: 'flat',
          whitelabel_commission_flat: 10000,
          whitelabel_commission_pct: 10,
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
          commission_type: 'flat',
          sale_amount: 290000,
          commission_pct: 0,
          commission_amount: 10000,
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
          commission_type: 'flat',
          sale_amount: 290000,
          commission_pct: 0,
          commission_amount: 10000,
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
          commission_type: 'flat',
          sale_amount: 29000,
          commission_pct: 0,
          commission_amount: 10000,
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
          commission_type: 'flat',
          sale_amount: 290000,
          commission_pct: 0,
          commission_amount: 10000,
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
          commission_type: 'flat',
          sale_amount: 29000,
          commission_pct: 0,
          commission_amount: 10000,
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
          commission_type: 'flat',
          sale_amount: 290000,
          commission_pct: 0,
          commission_amount: 10000,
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
          commission_type: 'flat',
          sale_amount: 29000,
          commission_pct: 0,
          commission_amount: 10000,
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
        {
          id: 'tenant-bimbel-cerdas',
          name: 'Bimbel Cerdas Nusantara',
          subdomain: 'bimbelcerdas',
          app_type: 'bimbel',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          expired_date: offsetDateISO(180),
          locked_manual: false,
          referred_by: 'aff-rizky',
          settings: {
            admin_wa: '6281234567890',
            address: 'Jl. Diponegoro No. 45, Kota Bandung',
            footer_note: 'Bimbel Cerdas Nusantara — Belajar Terarah, Prestasi Melesat',
            logo: '',
            qris_static: SAMPLE_STATIC_QRIS_SEKOLAH,
          },
          cashflow: [
            { id: 'bcf-1', date: d9, type: 'in', category: 'Paket Bimbel', description: 'Paket 12x Intensif UTBK - Naufal Pratama (Transfer)', amount: 750000, ref: 'BIM-001' },
            { id: 'bcf-2', date: d6, type: 'in', category: 'Paket Bimbel', description: 'Paket 8x Matematika SMP - Aulia Zahra (QRIS)', amount: 450000, ref: 'BIM-002' },
            { id: 'bcf-3', date: d4, type: 'in', category: 'Paket Bimbel', description: 'Paket 8x English Conversation - Keira Putri (Tunai)', amount: 480000, ref: 'BIM-003' },
            { id: 'bcf-4', date: d2, type: 'out', category: 'Honor Tentor', description: 'Honor Kak Nadia, S.Pd. (6 sesi mengajar)', amount: 330000, ref: 'HNR-001' },
            { id: 'bcf-5', date: d1, type: 'in', category: 'Paket Bimbel', description: 'Paket 12x Privat SD - Fathan Alfarizi (QRIS)', amount: 680000, ref: 'BIM-004' },
            { id: 'bcf-6', date: d0, type: 'in', category: 'Paket Bimbel', description: 'Paket 8x Coding Kids - Darren Wijaya (Transfer)', amount: 520000, ref: 'BIM-005' },
          ],
          data: {
            packages: [
              { id: 'pkg-1', name: 'Paket 8x Matematika & IPA', program: 'SMP / SD', sessions: 8, price: 450000 },
              { id: 'pkg-2', name: 'Paket 12x Intensif UTBK', program: 'SMA / SNBT', sessions: 12, price: 750000 },
              { id: 'pkg-3', name: 'Paket 8x English Conversation', program: 'Bahasa Inggris', sessions: 8, price: 480000 },
              { id: 'pkg-4', name: 'Paket 8x Coding & Logika', program: 'Teknologi Kids', sessions: 8, price: 520000 },
            ],
            students: [
              { id: 'bstu-1', name: 'Naufal Pratama', level: 'SMA Kelas 12', program: 'SMA / SNBT', package_name: 'Paket 12x Intensif UTBK', quota_total: 12, quota_remaining: 2, parent_name: 'Bpk. Gunawan', parent_wa: '6281234567891' },
              { id: 'bstu-2', name: 'Aulia Zahra', level: 'SMP Kelas 9', program: 'SMP / SD', package_name: 'Paket 8x Matematika & IPA', quota_total: 8, quota_remaining: 1, parent_name: 'Ibu Rahmawati', parent_wa: '6281234567892' },
              { id: 'bstu-3', name: 'Keira Putri', level: 'SMP Kelas 7', program: 'Bahasa Inggris', package_name: 'Paket 8x English Conversation', quota_total: 8, quota_remaining: 6, parent_name: 'Ibu Melisa', parent_wa: '6281234567893' },
              { id: 'bstu-4', name: 'Fathan Alfarizi', level: 'SD Kelas 6', program: 'SMP / SD', package_name: 'Paket 8x Matematika & IPA', quota_total: 8, quota_remaining: 5, parent_name: 'Bpk. Farhan', parent_wa: '6281234567894' },
              { id: 'bstu-5', name: 'Darren Wijaya', level: 'SD Kelas 5', program: 'Teknologi Kids', package_name: 'Paket 8x Coding & Logika', quota_total: 8, quota_remaining: 0, parent_name: 'Ibu Sherly', parent_wa: '6281234567895' },
            ],
            tutors: [
              { id: 'tut-1', name: 'Kak Nadia, S.Pd.', subject: 'Matematika & Fisika', rate_per_session: 55000, wa: '6281300001001' },
              { id: 'tut-2', name: 'Mr. Bagas, S.S.', subject: 'English Conversation', rate_per_session: 60000, wa: '6281300001002' },
              { id: 'tut-3', name: 'Kak Reza, S.Kom.', subject: 'Coding & Penalaran UTBK', rate_per_session: 65000, wa: '6281300001003' },
            ],
            sessions: [
              { id: 'ses-1', date: d0, student_id: 'bstu-1', tutor_id: 'tut-3', tutor_name: 'Kak Reza, S.Kom.', status: 'Hadir', topic: 'Penalaran Kuantitatif UTBK (Skor Tryout 720)', quota_after: 2, tutor_fee: 65000, paid_to_tutor: false },
              { id: 'ses-2', date: d0, student_id: 'bstu-2', tutor_id: 'tut-1', tutor_name: 'Kak Nadia, S.Pd.', status: 'Hadir', topic: 'Persamaan Kuadrat & Latihan Soal UN', quota_after: 1, tutor_fee: 55000, paid_to_tutor: false },
              { id: 'ses-3', date: d1, student_id: 'bstu-3', tutor_id: 'tut-2', tutor_name: 'Mr. Bagas, S.S.', status: 'Hadir', topic: 'Daily Speaking & Pronunciation Drill', quota_after: 6, tutor_fee: 60000, paid_to_tutor: false },
              { id: 'ses-4', date: d2, student_id: 'bstu-4', tutor_id: 'tut-1', tutor_name: 'Kak Nadia, S.Pd.', status: 'Hadir', topic: 'Pecahan & Bangun Ruang SD', quota_after: 5, tutor_fee: 55000, paid_to_tutor: true },
            ],
            payments: [
              { id: 'bpay-1', date: d0, receipt_no: 'BIM-005', student_id: 'bstu-5', student_name: 'Darren Wijaya', parent_wa: '6281234567895', package_name: 'Paket 8x Coding & Logika', sessions: 8, quota_after: 8, amount: 520000, method: 'Transfer' },
              { id: 'bpay-2', date: d1, receipt_no: 'BIM-004', student_id: 'bstu-4', student_name: 'Fathan Alfarizi', parent_wa: '6281234567894', package_name: 'Paket 8x Matematika & IPA', sessions: 8, quota_after: 8, amount: 680000, method: 'QRIS' },
              { id: 'bpay-3', date: d4, receipt_no: 'BIM-003', student_id: 'bstu-3', student_name: 'Keira Putri', parent_wa: '6281234567893', package_name: 'Paket 8x English Conversation', sessions: 8, quota_after: 8, amount: 480000, method: 'Tunai' },
              { id: 'bpay-4', date: d6, receipt_no: 'BIM-002', student_id: 'bstu-2', student_name: 'Aulia Zahra', parent_wa: '6281234567892', package_name: 'Paket 8x Matematika & IPA', sessions: 8, quota_after: 8, amount: 450000, method: 'QRIS' },
              { id: 'bpay-5', date: d9, receipt_no: 'BIM-001', student_id: 'bstu-1', student_name: 'Naufal Pratama', parent_wa: '6281234567891', package_name: 'Paket 12x Intensif UTBK', sessions: 12, quota_after: 12, amount: 750000, method: 'Transfer' },
            ],
            tutor_payouts: [
              { id: 'tp-1', slip_no: 'HNR-001', date: d2, tutor_id: 'tut-1', tutor_name: 'Kak Nadia, S.Pd.', tutor_wa: '6281300001001', subject: 'Matematika & Fisika', session_count: 6, amount: 330000 },
            ],
          },
        },
        {
          id: 'tenant-pondok-tahfidz',
          name: 'Pondok Tahfidz Al-Falah',
          subdomain: 'pondokalfalah',
          app_type: 'pesantren',
          plan: 'Langganan Penuh',
          price_monthly: 69000,
          expired_date: offsetDateISO(180),
          locked_manual: false,
          referred_by: null,
          settings: {
            admin_wa: '6281234567890',
            address: 'Jl. Pesantren Raya No. 18, Sleman, Yogyakarta',
            footer_note: 'Pondok Tahfidz Al-Falah — Mencetak Generasi Qurani Berakhlak Mulia',
            logo: '',
            qris_static: SAMPLE_STATIC_QRIS_SEKOLAH,
          },
          cashflow: [
            { id: 'pcf-1', date: d9, type: 'in', category: 'Syahriah Bulanan', description: 'Syahriah & Makan - Abdullah Azzam (Transfer)', amount: 850000, ref: 'SYH-001' },
            { id: 'pcf-2', date: d6, type: 'in', category: 'Syahriah Bulanan', description: 'Syahriah & Makan - Fatimah Az-Zahra (QRIS)', amount: 850000, ref: 'SYH-002' },
            { id: 'pcf-3', date: d4, type: 'out', category: 'Dapur & Konsumsi', description: 'Belanja beras & lauk dapur santri pekan 1', amount: 620000, ref: 'DPR-001' },
            { id: 'pcf-4', date: d2, type: 'in', category: 'Kitab & Seragam', description: 'Kitab Tahfidz & Mushaf - Umar Al-Farizi (Tunai)', amount: 350000, ref: 'SYH-003' },
            { id: 'pcf-5', date: d0, type: 'in', category: 'Syahriah Bulanan', description: 'Syahriah & Makan - Aisyah Humaira (QRIS)', amount: 850000, ref: 'SYH-004' },
          ],
          data: {
            santri: [
              { id: 'snt-1', nis: 'SNT-01', name: 'Abdullah Azzam', kamar: 'Asrama Abu Bakar 1', halaqah: 'Ust. Ahmad Hafidz', current_juz: 8, wali: 'Bpk. H. Sulaiman', wa: '6281234567901' },
              { id: 'snt-2', nis: 'SNT-02', name: 'Fatimah Az-Zahra', kamar: 'Asrama Khadijah 2', halaqah: 'Ustadzah Halimah', current_juz: 12, wali: 'Ibu Hj. Aminah', wa: '6281234567902' },
              { id: 'snt-3', nis: 'SNT-03', name: 'Umar Al-Farizi', kamar: 'Asrama Abu Bakar 2', halaqah: 'Ust. Ahmad Hafidz', current_juz: 5, wali: 'Bpk. Ridwan', wa: '6281234567903' },
              { id: 'snt-4', nis: 'SNT-04', name: 'Aisyah Humaira', kamar: 'Asrama Khadijah 1', halaqah: 'Ustadzah Halimah', current_juz: 15, wali: 'Bpk. Syamsuddin', wa: '6281234567904' },
              { id: 'snt-5', nis: 'SNT-05', name: 'Salman Al-Farisi', kamar: 'Asrama Umar 1', halaqah: 'Ust. Luqman', current_juz: 4, wali: 'Ibu Kartini', wa: '6281234567905' },
            ],
            bills: [
              { id: 'pb-1', santri_id: 'snt-1', title: 'Syahriah & Uang Makan ' + m, kind: 'Syahriah Bulanan', amount: 850000, status: 'lunas', paid_at: d9, method: 'Transfer', receipt_no: 'SYH-001' },
              { id: 'pb-2', santri_id: 'snt-2', title: 'Syahriah & Uang Makan ' + m, kind: 'Syahriah Bulanan', amount: 850000, status: 'lunas', paid_at: d6, method: 'QRIS', receipt_no: 'SYH-002' },
              { id: 'pb-3', santri_id: 'snt-3', title: 'Syahriah & Uang Makan ' + m, kind: 'Syahriah Bulanan', amount: 850000, status: 'belum', paid_at: null, method: null, receipt_no: null },
              { id: 'pb-4', santri_id: 'snt-4', title: 'Syahriah & Uang Makan ' + m, kind: 'Syahriah Bulanan', amount: 850000, status: 'lunas', paid_at: d0, method: 'QRIS', receipt_no: 'SYH-004' },
              { id: 'pb-5', santri_id: 'snt-5', title: 'Syahriah & Uang Makan ' + m, kind: 'Syahriah Bulanan', amount: 850000, status: 'belum', paid_at: null, method: null, receipt_no: null },
            ],
            tahfidz: [
              { id: 'thf-1', date: d0, santri_id: 'snt-1', type: 'Ziyadah', juz: 8, surah: 'QS. Al-Anfal ayat 1–25', grade: 'Mumtaz', ustadz: 'Ust. Ahmad Hafidz', note: 'Tajwid rapi, bacaan tartil' },
              { id: 'thf-2', date: d0, santri_id: 'snt-2', type: 'Muraja\'ah', juz: 12, surah: 'QS. Yusuf ayat 1–50', grade: 'Mumtaz', ustadz: 'Ustadzah Halimah', note: 'Sangat lancar tanpa teguran' },
              { id: 'thf-3', date: d1, santri_id: 'snt-3', type: 'Ziyadah', juz: 5, surah: 'QS. An-Nisa ayat 24–40', grade: 'Jayyid Jiddan', ustadz: 'Ust. Ahmad Hafidz', note: 'Perhatikan panjang mad wajib' },
              { id: 'thf-4', date: d1, santri_id: 'snt-4', type: 'Ziyadah', juz: 15, surah: 'QS. Al-Isra ayat 1–30', grade: 'Mumtaz', ustadz: 'Ustadzah Halimah', note: 'MasyaAllah sangat kuat hafalannya' },
            ],
            wallet_tx: [
              { id: 'wtx-1', date: d6, santri_id: 'snt-1', type: 'topup', amount: 200000, note: 'Titipan uang saku bulanan dari wali' },
              { id: 'wtx-2', date: d2, santri_id: 'snt-1', type: 'spend', amount: 25000, note: 'Belanja kantin & sabun mandi' },
              { id: 'wtx-3', date: d6, santri_id: 'snt-2', type: 'topup', amount: 150000, note: 'Titipan uang saku wali' },
              { id: 'wtx-4', date: d1, santri_id: 'snt-2', type: 'spend', amount: 18000, note: 'Jajan koperasi pondok' },
              { id: 'wtx-5', date: d4, santri_id: 'snt-3', type: 'topup', amount: 100000, note: 'Titipan uang saku' },
              { id: 'wtx-6', date: d0, santri_id: 'snt-3', type: 'spend', amount: 85000, note: 'Laundry & perlengkapan alat tulis' },
              { id: 'wtx-7', date: d4, santri_id: 'snt-4', type: 'topup', amount: 250000, note: 'Titipan uang saku wali' },
              { id: 'wtx-8', date: d2, santri_id: 'snt-5', type: 'topup', amount: 120000, note: 'Titipan uang saku wali' },
            ],
            permits: [
              { id: 'prm-1', santri_id: 'snt-5', reason: 'Izin kontrol gigi & acara keluarga', picker: 'Ibu Kartini (Ibu Kandung)', date_out: d1, date_return: offsetDateISO(1), status: 'Di Luar Pondok' },
              { id: 'prm-2', santri_id: 'snt-1', reason: 'Izin menghadiri walimah kakak', picker: 'Bpk. H. Sulaiman', date_out: d6, date_return: d4, status: 'Sudah Kembali' },
            ],
          },
        },
        {
          id: 'tenant-paud-ceria',
          name: 'PAUD & Daycare Ceria Kids',
          subdomain: 'paudceria',
          app_type: 'paud',
          plan: 'Langganan Penuh',
          price_monthly: 69000,
          expired_date: offsetDateISO(180),
          locked_manual: false,
          referred_by: null,
          settings: {
            admin_wa: '6281234567890',
            address: 'Jl. Melati Indah No. 9, Bintaro, Tangerang Selatan',
            footer_note: 'PAUD & Daycare Ceria Kids — Tumbuh Ceria, Aman & Penuh Kasih',
            logo: '',
            qris_static: SAMPLE_STATIC_QRIS_SEKOLAH,
          },
          cashflow: [
            { id: 'dcf-1', date: d9, type: 'in', category: 'SPP Bulanan', description: 'SPP Full Daycare - Arka Ramadhan (Transfer)', amount: 1250000, ref: 'PAUD-001' },
            { id: 'dcf-2', date: d6, type: 'in', category: 'SPP Bulanan', description: 'SPP & Catering - Alesha Kirana (QRIS)', amount: 1450000, ref: 'PAUD-002' },
            { id: 'dcf-3', date: d4, type: 'out', category: 'Dapur & Catering', description: 'Belanja sayur organik, buah & susu anak', amount: 540000, ref: 'CAT-001' },
            { id: 'dcf-4', date: d2, type: 'in', category: 'Catering Makan Siang', description: 'Catering Sehat - Kenzo Mahendra (QRIS)', amount: 350000, ref: 'PAUD-003' },
            { id: 'dcf-5', date: d0, type: 'in', category: 'SPP Bulanan', description: 'SPP Playgroup - Mikayla Putri (Transfer)', amount: 850000, ref: 'PAUD-004' },
          ],
          data: {
            pickup_cutoff: '17:00',
            late_fee_per_hour: 25000,
            children: [
              { id: 'ch-1', name: 'Arka Ramadhan', group: 'Toddler (1.5-3 thn)', age: '2.5 Tahun', parent_name: 'Ibu Maya', parent_wa: '6281234567911', authorized_pickups: 'Ibu Maya, Ayah Dimas, Nenek Ratna', allergies: 'Alergi Udang & Kacang', monthly_fee: 1250000 },
              { id: 'ch-2', name: 'Alesha Kirana', group: 'Playgroup / KB', age: '3.5 Tahun', parent_name: 'Ibu Dinda', parent_wa: '6281234567912', authorized_pickups: 'Ibu Dinda, Ayah Reza', allergies: 'Tidak ada', monthly_fee: 1450000 },
              { id: 'ch-3', name: 'Kenzo Mahendra', group: 'Daycare Bayi (6-18 bln)', age: '14 Bulan', parent_name: 'Ibu Clara', parent_wa: '6281234567913', authorized_pickups: 'Ibu Clara, Ayah Kevin, Mbak Siti', allergies: 'Intoleransi Susu Sapi (Pakai Soya)', monthly_fee: 1500000 },
              { id: 'ch-4', name: 'Mikayla Putri', group: 'Playgroup / KB', age: '4 Tahun', parent_name: 'Ibu Nisa', parent_wa: '6281234567914', authorized_pickups: 'Ibu Nisa, Ayah Wahyu', allergies: 'Tidak ada', monthly_fee: 850000 },
              { id: 'ch-5', name: 'Rayyan Malik', group: 'TK A / TK B', age: '5 Tahun', parent_name: 'Bpk. Hendra', parent_wa: '6281234567915', authorized_pickups: 'Bpk. Hendra, Ibu Lestari', allergies: 'Tidak ada', monthly_fee: 950000 },
            ],
            daily_logs: [
              { id: 'log-1', date: d0, child_id: 'ch-1', mood: 'Ceria & Aktif', temp_c: 36.5, meal: 'Habis 100% (Lahap)', nap: '13:00 - 14:45 (Pulas)', activity: 'Finger painting pelangi, menyusun balok & senam ceria', note: 'Hari ini Arka sudah mau berbagi mainan dengan teman!' },
              { id: 'log-2', date: d0, child_id: 'ch-2', mood: 'Tenang & Nyaman', temp_c: 36.6, meal: 'Habis 75%', nap: '13:15 - 14:30 (Nyenyak)', activity: 'Storytelling fabel, mencocokkan bentuk geometri & bernyanyi', note: 'Mohon besok bawakan botol minum cadangan ya Bunda.' },
              { id: 'log-3', date: d0, child_id: 'ch-3', mood: 'Ceria & Aktif', temp_c: 36.7, meal: 'Habis 100% (Lahap)', nap: '12:30 - 14:30 (2 Jam)', activity: 'Stimulasi motorik halus, tummy time & musik klasik bayi', note: 'MPASI bubur ayam brokoli habis bersih, BAB normal 1x.' },
            ],
            pickups: [
              { id: 'pk-1', date: d0, child_id: 'ch-1', check_in: '07:45', dropped_by: 'Ayah Dimas', check_out: '', picked_by: '', late_minutes: 0, late_fee: 0, billed: false },
              { id: 'pk-2', date: d0, child_id: 'ch-2', check_in: '08:00', dropped_by: 'Ibu Dinda', check_out: '', picked_by: '', late_minutes: 0, late_fee: 0, billed: false },
              { id: 'pk-3', date: d0, child_id: 'ch-3', check_in: '07:30', dropped_by: 'Ibu Clara', check_out: '17:35', picked_by: 'Ayah Kevin', late_minutes: 35, late_fee: 25000, billed: true },
            ],
            bills: [
              { id: 'db-1', child_id: 'ch-1', title: 'SPP Full Daycare ' + m, kind: 'SPP Bulanan', amount: 1250000, status: 'lunas', paid_at: d9, method: 'Transfer', receipt_no: 'PAUD-001' },
              { id: 'db-2', child_id: 'ch-2', title: 'SPP & Catering ' + m, kind: 'SPP Bulanan', amount: 1450000, status: 'lunas', paid_at: d6, method: 'QRIS', receipt_no: 'PAUD-002' },
              { id: 'db-3', child_id: 'ch-3', title: 'SPP Daycare Bayi ' + m, kind: 'SPP Bulanan', amount: 1500000, status: 'belum', paid_at: null, method: null, receipt_no: null },
              { id: 'db-4', child_id: 'ch-3', title: 'Denda Telat Jemput (' + formatDateID(d0) + ' · 17:35)', kind: 'Denda Telat Jemput', amount: 25000, status: 'belum', paid_at: null, method: null, receipt_no: null },
              { id: 'db-5', child_id: 'ch-4', title: 'SPP Playgroup ' + m, kind: 'SPP Bulanan', amount: 850000, status: 'lunas', paid_at: d0, method: 'Transfer', receipt_no: 'PAUD-004' },
              { id: 'db-6', child_id: 'ch-5', title: 'SPP & Catering TK ' + m, kind: 'SPP Bulanan', amount: 950000, status: 'belum', paid_at: null, method: null, receipt_no: null },
            ],
          },
        },
        {
          id: 'tenant-kilat-doorsmeer',
          name: 'Kilat Doorsmeer & Auto Wash',
          subdomain: 'kilat-wash',
          app_type: 'cucimobil',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          admin_wa: '6281277001122',
          expired_date: offsetDateISO(58),
          suspended: false,
          referred_by: 'aff-rizky',
          created_at: offsetDateISO(-18),
          settings: {
            logo: '',
            address: 'Jl. Raya Margonda No. 118, Depok',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_BENGKEL),
            footer: 'Terima kasih telah mencuci di Kilat Doorsmeer · Cuci 5x Gratis 1x!',
          },
          cashflow: [
            { id: 'cf-cw-1', date: d9, type: 'in', category: 'Jasa Cuci Kendaraan', desc: 'CW-10201 · B 1824 KJA (Avanza Veloz) [QRIS]', amount: 65000 },
            { id: 'cf-cw-2', date: d6, type: 'in', category: 'Jasa Cuci Kendaraan', desc: 'CW-10202 · B 2290 TZR (Fortuner VRZ) + Wax [Transfer]', amount: 115000 },
            { id: 'cf-cw-3', date: d4, type: 'in', category: 'Jasa Cuci Kendaraan', desc: 'CW-10203 · B 4412 EFG (Honda PCX 160) [Tunai]', amount: 25000 },
            { id: 'cf-cw-4', date: d2, type: 'in', category: 'Jasa Cuci Kendaraan', desc: 'CW-10204 · B 1455 RFT (Honda Brio RS) + Fogging [QRIS]', amount: 90000 },
            { id: 'cf-cw-5', date: d1, type: 'out', category: 'Belanja Bahan Cuci', desc: 'Restok Snow Wash Shampoo 20L & Semir Ban', amount: 185000 },
            { id: 'cf-cw-6', date: d0, type: 'in', category: 'Jasa Cuci Kendaraan', desc: 'CW-10205 · B 1998 JKT (Innova Zenix) + Wax [QRIS]', amount: 95000 },
          ],
          data: {
            loyalty_target: 5,
            washers: [
              { id: 'wsh-1', name: 'Bang Dedi', role: 'Tim Hidrolik 1', commission_type: 'percent', commission_value: 25 },
              { id: 'wsh-2', name: 'Mas Agus', role: 'Tim Hidrolik 2', commission_type: 'percent', commission_value: 25 },
              { id: 'wsh-3', name: 'Ujang', role: 'Tim Steam Motor', commission_type: 'flat', commission_value: 8000 },
              { id: 'wsh-4', name: 'Rian', role: 'Detailer & Wax', commission_type: 'percent', commission_value: 30 },
            ],
            services: [
              { id: 'cws-1', name: 'Cuci Steam Motor Standar', size: 'Motor', price: 20000, is_addon: false, desc: 'Cuci salju + semir ban' },
              { id: 'cws-2', name: 'Cuci Motor Premium Wax', size: 'Motor', price: 30000, is_addon: false, desc: 'Cuci salju + polish bodi & helm' },
              { id: 'cws-3', name: 'Cuci Hidrolik City Car', size: 'City Car / Small', price: 45000, is_addon: false, desc: 'Bodi + kolong + vakum interior' },
              { id: 'cws-4', name: 'Cuci Hidrolik MPV / Medium', size: 'MPV / Medium', price: 55000, is_addon: false, desc: 'Bodi + kolong + vakum 3 baris' },
              { id: 'cws-5', name: 'Cuci Hidrolik SUV / Big', size: 'SUV / Big', price: 65000, is_addon: false, desc: 'Cuci menyeluruh + semir ban premium' },
              { id: 'cws-6', name: 'Add-On Waxing Body Kilap', size: 'Semua', price: 40000, is_addon: true, desc: 'Coating kilap & efek daun talas' },
              { id: 'cws-7', name: 'Add-On Fogging Disinfektan Kabin', size: 'Semua', price: 45000, is_addon: true, desc: 'Hilangkan bau apek & bakteri AC' },
              { id: 'cws-8', name: 'Add-On Jamur Kaca Full', size: 'Semua', price: 75000, is_addon: true, desc: 'Pembersihan kerak air kaca mobil' },
            ],
            members: [
              { id: 'cwm-1', plate_no: 'B 1998 JKT', vehicle_name: 'Toyota Innova Zenix', vehicle_size: 'MPV / Medium', name: 'Pak Hendra Wijaya', wa: '6281299110022', stamps: 4, total_visits: 9, total_spent: 540000, last_visit: d0 },
              { id: 'cwm-2', plate_no: 'B 1455 RFT', vehicle_name: 'Honda Brio RS', vehicle_size: 'City Car / Small', name: 'Mba Nadia Putri', wa: '6281388220033', stamps: 5, total_visits: 5, total_spent: 265000, last_visit: d2 },
              { id: 'cwm-3', plate_no: 'B 2290 TZR', vehicle_name: 'Toyota Fortuner VRZ', vehicle_size: 'SUV / Big', name: 'Pak Ardiansyah', wa: '6281177330044', stamps: 2, total_visits: 7, total_spent: 620000, last_visit: d6 },
              { id: 'cwm-4', plate_no: 'B 4412 EFG', vehicle_name: 'Honda PCX 160', vehicle_size: 'Motor', name: 'Mas Fajar', wa: '6285611440055', stamps: 3, total_visits: 3, total_spent: 75000, last_visit: d4 },
            ],
            orders: [
              {
                id: 'cwo-1', receipt_no: 'CW-10205', date: d0, time: '09:15', plate_no: 'B 1998 JKT', vehicle_size: 'MPV / Medium', vehicle_name: 'Toyota Innova Zenix',
                customer_name: 'Pak Hendra Wijaya', customer_wa: '6281299110022', washer_id: 'wsh-1', washer_name: 'Bang Dedi', commission_amount: 23750, commission_paid: false,
                items: [{ id: 'cws-4', name: 'Cuci Hidrolik MPV / Medium', price: 55000, is_addon: false }, { id: 'cws-6', name: 'Add-On Waxing Body Kilap', price: 40000, is_addon: true }],
                discount_loyalty: 0, used_free_wash: false, total: 95000, paid: 95000, method: 'QRIS', stage: 'Siap Ambil', note: 'Lap kaca dalam ekstra bersih',
              },
              {
                id: 'cwo-2', receipt_no: 'CW-10206', date: d0, time: '10:05', plate_no: 'B 2711 PQR', vehicle_size: 'SUV / Big', vehicle_name: 'Mitsubishi Pajero Sport',
                customer_name: 'Pak Wahyu', customer_wa: '6281288007766', washer_id: 'wsh-2', washer_name: 'Mas Agus', commission_amount: 27500, commission_paid: false,
                items: [{ id: 'cws-5', name: 'Cuci Hidrolik SUV / Big', price: 65000, is_addon: false }, { id: 'cws-7', name: 'Add-On Fogging Disinfektan Kabin', price: 45000, is_addon: true }],
                discount_loyalty: 0, used_free_wash: false, total: 110000, paid: 0, method: 'Belum Bayar', stage: 'Dicuci', note: 'Kolong berlumpur habis keluar kota',
              },
              {
                id: 'cwo-3', receipt_no: 'CW-10207', date: d0, time: '10:30', plate_no: 'B 5590 KLM', vehicle_size: 'Motor', vehicle_name: 'Yamaha NMAX Turbo',
                customer_name: 'Mas Dimas', customer_wa: '6285712349988', washer_id: 'wsh-3', washer_name: 'Ujang', commission_amount: 8000, commission_paid: false,
                items: [{ id: 'cws-2', name: 'Cuci Motor Premium Wax', price: 30000, is_addon: false }],
                discount_loyalty: 0, used_free_wash: false, total: 30000, paid: 30000, method: 'Tunai', stage: 'Antre', note: '',
              },
              {
                id: 'cwo-4', receipt_no: 'CW-10204', date: d2, time: '14:20', plate_no: 'B 1455 RFT', vehicle_size: 'City Car / Small', vehicle_name: 'Honda Brio RS',
                customer_name: 'Mba Nadia Putri', customer_wa: '6281388220033', washer_id: 'wsh-4', washer_name: 'Rian', commission_amount: 27000, commission_paid: false,
                items: [{ id: 'cws-3', name: 'Cuci Hidrolik City Car', price: 45000, is_addon: false }, { id: 'cws-7', name: 'Add-On Fogging Disinfektan Kabin', price: 45000, is_addon: true }],
                discount_loyalty: 0, used_free_wash: false, total: 90000, paid: 90000, method: 'QRIS', stage: 'Selesai', note: '',
              },
              {
                id: 'cwo-5', receipt_no: 'CW-10202', date: d6, time: '11:10', plate_no: 'B 2290 TZR', vehicle_size: 'SUV / Big', vehicle_name: 'Toyota Fortuner VRZ',
                customer_name: 'Pak Ardiansyah', customer_wa: '6281177330044', washer_id: 'wsh-1', washer_name: 'Bang Dedi', commission_amount: 28750, commission_paid: true,
                items: [{ id: 'cws-5', name: 'Cuci Hidrolik SUV / Big', price: 65000, is_addon: false }, { id: 'cws-6', name: 'Add-On Waxing Body Kilap', price: 50000, is_addon: true }],
                discount_loyalty: 0, used_free_wash: false, total: 115000, paid: 115000, method: 'Transfer', stage: 'Selesai', note: '',
              },
            ],
            commission_payouts: [],
          },
        },
        {
          id: 'tenant-barber-raja',
          name: 'Raja Barbershop & Grooming',
          subdomain: 'raja-barber',
          app_type: 'barbershop',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          admin_wa: '6281377889900',
          expired_date: offsetDateISO(52),
          suspended: false,
          referred_by: 'aff-sari',
          created_at: offsetDateISO(-16),
          settings: {
            logo: '',
            address: 'Jl. Kemang Selatan Raya No. 45, Jakarta Selatan',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_TOKO),
            footer: 'Tampil rapi & percaya diri bersama Raja Barbershop!',
          },
          cashflow: [
            { id: 'cf-bb-1', date: d9, type: 'in', category: 'Transaksi Barbershop', desc: 'BRB-20101 · Gentlemen Cut + Pomade [QRIS]', amount: 115000 },
            { id: 'cf-bb-2', date: d6, type: 'in', category: 'Transaksi Barbershop', desc: 'BRB-20102 · Fade Haircut + Creambath [Tunai]', amount: 95000 },
            { id: 'cf-bb-3', date: d4, type: 'in', category: 'Transaksi Barbershop', desc: 'BRB-20103 · Full Grooming Package [QRIS]', amount: 135000 },
            { id: 'cf-bb-4', date: d2, type: 'out', category: 'Belanja Produk Retail', desc: 'Restok Waterbased Pomade & Hair Powder', amount: 320000 },
            { id: 'cf-bb-5', date: d1, type: 'in', category: 'Transaksi Barbershop', desc: 'BRB-20104 · Gentlemen Cut + Hair Powder [QRIS]', amount: 105000 },
            { id: 'cf-bb-6', date: d0, type: 'in', category: 'Transaksi Barbershop', desc: 'BRB-20105 · Gentlemen Cut + Beard Trim + Clay [QRIS]', amount: 145000 },
          ],
          data: {
            capsters: [
              { id: 'cap-1', name: 'Bro Randy', specialty: 'Master Fade & Pompadour', service_comm_pct: 40, product_comm_pct: 10 },
              { id: 'cap-2', name: 'Bro Gilang', specialty: 'Classic Cut & Hair Tattoo', service_comm_pct: 35, product_comm_pct: 10 },
              { id: 'cap-3', name: 'Bro Kevin', specialty: 'Coloring & Korean Perm', service_comm_pct: 40, product_comm_pct: 12 },
            ],
            services: [
              { id: 'bsv-1', name: 'Gentlemen Cut + Wash + Massage', category: 'Haircut', duration: '45 mnt', price: 55000 },
              { id: 'bsv-2', name: 'Skin Fade / Taper Premium', category: 'Haircut', duration: '45 mnt', price: 65000 },
              { id: 'bsv-3', name: 'Beard Trim & Hot Towel Shave', category: 'Grooming', duration: '25 mnt', price: 30000 },
              { id: 'bsv-4', name: 'Creambath Mint & Scalp Tonic', category: 'Treatment', duration: '35 mnt', price: 45000 },
              { id: 'bsv-5', name: 'Kids Haircut (<12 Th)', category: 'Haircut', duration: '30 mnt', price: 40000 },
              { id: 'bsv-6', name: 'Full Grooming VIP Package', category: 'Paket', duration: '75 mnt', price: 120000 },
            ],
            products: [
              { id: 'bpr-1', name: 'Waterbased Pomade 100g', cost: 35000, price: 65000, stock: 14 },
              { id: 'bpr-2', name: 'Matte Hair Clay Natural 80g', cost: 38000, price: 70000, stock: 9 },
              { id: 'bpr-3', name: 'Volumizing Hair Powder', cost: 26000, price: 50000, stock: 11 },
              { id: 'bpr-4', name: 'Beard Growth Oil Serum 30ml', cost: 42000, price: 80000, stock: 3 },
            ],
            bookings: [
              { id: 'bk-1', date: d0, slot_time: '11:00', customer_name: 'Mas Bagas Pratama', customer_wa: '6281234009911', capster_id: 'cap-1', capster_name: 'Bro Randy', service_id: 'bsv-2', service_name: 'Skin Fade / Taper Premium', status: 'Dilayani' },
              { id: 'bk-2', date: d0, slot_time: '13:30', customer_name: 'Pak Reza Kurniawan', customer_wa: '6281355661122', capster_id: 'cap-2', capster_name: 'Bro Gilang', service_id: 'bsv-1', service_name: 'Gentlemen Cut + Wash + Massage', status: 'Menunggu' },
              { id: 'bk-3', date: d0, slot_time: '15:00', customer_name: 'Mas Alvin Saputra', customer_wa: '6285677882233', capster_id: 'cap-3', capster_name: 'Bro Kevin', service_id: 'bsv-6', service_name: 'Full Grooming VIP Package', status: 'Menunggu' },
            ],
            customers: [
              { id: 'bbc-1', name: 'Mas Farhan Hakim', wa: '6281290001122', favorite_capster: 'Bro Randy', last_style: 'Mid Fade + Comma Hair', last_visit: d0, visits: 8, total_spent: 780000 },
              { id: 'bbc-2', name: 'Pak Anton Susilo', wa: '6281380003344', favorite_capster: 'Bro Gilang', last_style: 'Executive Side Part (No. 2)', last_visit: offsetDateISO(-26), visits: 5, total_spent: 425000 },
              { id: 'bbc-3', name: 'Mas Yoga Permana', wa: '6285790005566', favorite_capster: 'Bro Randy', last_style: 'Two Block French Crop', last_visit: offsetDateISO(-31), visits: 4, total_spent: 310000 },
              { id: 'bbc-4', name: 'Mas Dika Ramadhan', wa: '6281180007788', favorite_capster: 'Bro Kevin', last_style: 'Low Taper + Hair Powder', last_visit: d1, visits: 6, total_spent: 540000 },
            ],
            transactions: [
              {
                id: 'btx-1', receipt_no: 'BRB-20105', date: d0, time: '10:10', capster_id: 'cap-1', capster_name: 'Bro Randy', customer_name: 'Mas Farhan Hakim', customer_wa: '6281290001122',
                style_note: 'Mid Fade + Comma Hair',
                items: [
                  { id: 'bsv-1', kind: 'service', name: 'Gentlemen Cut + Wash + Massage', price: 55000, cost: 0, qty: 1, subtotal: 55000 },
                  { id: 'bsv-3', kind: 'service', name: 'Beard Trim & Hot Towel Shave', price: 30000, cost: 0, qty: 1, subtotal: 30000 },
                  { id: 'bpr-2', kind: 'product', name: 'Matte Hair Clay Natural 80g', price: 60000, cost: 38000, qty: 1, subtotal: 60000 },
                ],
                service_total: 85000, product_total: 60000, commission_service: 34000, commission_product: 6000, commission_total: 40000, commission_paid: false,
                total: 145000, profit: 67000, method: 'QRIS',
              },
              {
                id: 'btx-2', receipt_no: 'BRB-20104', date: d1, time: '16:40', capster_id: 'cap-3', capster_name: 'Bro Kevin', customer_name: 'Mas Dika Ramadhan', customer_wa: '6281180007788',
                style_note: 'Low Taper + Hair Powder',
                items: [
                  { id: 'bsv-1', kind: 'service', name: 'Gentlemen Cut + Wash + Massage', price: 55000, cost: 0, qty: 1, subtotal: 55000 },
                  { id: 'bpr-3', kind: 'product', name: 'Volumizing Hair Powder', price: 50000, cost: 26000, qty: 1, subtotal: 50000 },
                ],
                service_total: 55000, product_total: 50000, commission_service: 22000, commission_product: 6000, commission_total: 28000, commission_paid: false,
                total: 105000, profit: 51000, method: 'QRIS',
              },
              {
                id: 'btx-3', receipt_no: 'BRB-20103', date: d4, time: '14:15', capster_id: 'cap-2', capster_name: 'Bro Gilang', customer_name: 'Mas Bima', customer_wa: '6281233445566',
                style_note: 'Full Grooming',
                items: [{ id: 'bsv-6', kind: 'service', name: 'Full Grooming VIP Package', price: 135000, cost: 0, qty: 1, subtotal: 135000 }],
                service_total: 135000, product_total: 0, commission_service: 47250, commission_product: 0, commission_total: 47250, commission_paid: true,
                total: 135000, profit: 87750, method: 'QRIS',
              },
              {
                id: 'btx-4', receipt_no: 'BRB-20101', date: d9, time: '18:05', capster_id: 'cap-1', capster_name: 'Bro Randy', customer_name: 'Mas Farhan Hakim', customer_wa: '6281290001122',
                style_note: 'Mid Fade',
                items: [
                  { id: 'bsv-2', kind: 'service', name: 'Skin Fade / Taper Premium', price: 65000, cost: 0, qty: 1, subtotal: 65000 },
                  { id: 'bpr-1', kind: 'product', name: 'Waterbased Pomade 100g', price: 50000, cost: 35000, qty: 1, subtotal: 50000 },
                ],
                service_total: 65000, product_total: 50000, commission_service: 26000, commission_product: 5000, commission_total: 31000, commission_paid: true,
                total: 115000, profit: 49000, method: 'QRIS',
              },
            ],
          },
        },
        {
          id: 'tenant-dokter-gadget',
          name: 'Dokter Gadget & Laptop Care',
          subdomain: 'dokter-gadget',
          app_type: 'servishp',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          admin_wa: '6281255443322',
          expired_date: offsetDateISO(61),
          suspended: false,
          referred_by: 'aff-rizky',
          created_at: offsetDateISO(-15),
          settings: {
            logo: '',
            address: 'ITC Roxy Mas Lt. 2 Blok C No. 18, Jakarta Pusat',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_BENGKEL),
            footer: 'Garansi berlaku sesuai nota & segel utuh · Dokter Gadget Care',
          },
          cashflow: [
            { id: 'cf-sh-1', date: d9, type: 'in', category: 'Pelunasan Servis', desc: 'SRV-30101 · iPhone 13 Pro (Ganti LCD OLED) [Transfer]', amount: 1450000 },
            { id: 'cf-sh-2', date: d6, type: 'out', category: 'Belanja Sparepart', desc: 'Stok LCD iPhone, Baterai Original & SSD NVMe', amount: 1650000 },
            { id: 'cf-sh-3', date: d4, type: 'in', category: 'Pelunasan Servis', desc: 'SRV-30102 · Asus ROG Strix (Upgrade SSD + Repaste) [QRIS]', amount: 850000 },
            { id: 'cf-sh-4', date: d1, type: 'in', category: 'Pelunasan Servis', desc: 'SRV-30103 · Samsung A54 (Ganti Baterai + Port Charger) [QRIS]', amount: 425000 },
            { id: 'cf-sh-5', date: d0, type: 'in', category: 'DP Servis Elektronik', desc: 'DP SRV-30104 · MacBook Air M1 (Layar Bergaris)', amount: 500000 },
          ],
          data: {
            technicians: [
              { id: 'tech-1', name: 'Mas Hendro', specialty: 'Spesialis iPhone & Board Level (IC)', comm_pct: 30 },
              { id: 'tech-2', name: 'Mas Arif', specialty: 'Spesialis Android & LCD/Baterai', comm_pct: 25 },
              { id: 'tech-3', name: 'Mas Teguh', specialty: 'Spesialis Laptop & MacBook', comm_pct: 30 },
            ],
            parts: [
              { id: 'prt-1', sku: 'LCD-IP13', name: 'LCD OLED iPhone 13 / 13 Pro', cost: 720000, price: 1150000, stock: 5 },
              { id: 'prt-2', sku: 'BAT-SAM54', name: 'Baterai Original Samsung A54', cost: 135000, price: 250000, stock: 8 },
              { id: 'prt-3', sku: 'SSD-512', name: 'SSD NVMe 512GB Gen3', cost: 420000, price: 620000, stock: 4 },
              { id: 'prt-4', sku: 'LCD-IP11', name: 'LCD Incell iPhone 11', cost: 240000, price: 450000, stock: 2 },
              { id: 'prt-5', sku: 'CHG-USBC', name: 'Flexible Port Charger Type-C Universal', cost: 45000, price: 120000, stock: 12 },
            ],
            tickets: [
              {
                id: 'srv-1', ticket_no: 'SRV-30104', date: d0, customer_name: 'Ibu Karina Dewi', customer_wa: '6281299881122', category: 'Laptop',
                device_model: 'MacBook Air M1 2020', serial_no: 'C02F9182Q6L4', accessories: 'Unit + Charger MagSafe',
                issue: 'Layar bergaris vertikal & engsel agak kendor', tech_id: 'tech-3', tech_name: 'Mas Teguh', tech_comm_pct: 30,
                estimated_cost: 2400000, final_cost: 2400000, part_id: '', part_name: '', part_cost: 1400000, tech_commission: 300000, commission_paid: false,
                dp_amount: 500000, paid: 500000, method: 'Transfer', stage: 'Konfirmasi Biaya', warranty_days: 90, warranty_until: '', completed_at: '',
              },
              {
                id: 'srv-2', ticket_no: 'SRV-30105', date: d0, customer_name: 'Mas Ilham Jaya', customer_wa: '6281377665544', category: 'Smartphone',
                device_model: 'iPhone 11 128GB', serial_no: '356789012345671', accessories: 'Unit Saja (Tanpa SIM)',
                issue: 'LCD retak habis jatuh, touchscreen ghost touch', tech_id: 'tech-1', tech_name: 'Mas Hendro', tech_comm_pct: 30,
                estimated_cost: 550000, final_cost: 550000, part_id: 'prt-4', part_name: 'LCD Incell iPhone 11', part_cost: 240000, tech_commission: 93000, commission_paid: false,
                dp_amount: 0, paid: 0, method: 'Belum Bayar', stage: 'Siap Ambil', warranty_days: 30, warranty_until: '', completed_at: '',
              },
              {
                id: 'srv-3', ticket_no: 'SRV-30106', date: d0, customer_name: 'Mba Rina Astuti', customer_wa: '6285611223344', category: 'Smartphone',
                device_model: 'Xiaomi Redmi Note 12', serial_no: '864219054321987', accessories: 'Unit + Case Hitam',
                issue: 'Tidak mau mengecas, konektor kendor', tech_id: 'tech-2', tech_name: 'Mas Arif', tech_comm_pct: 25,
                estimated_cost: 185000, final_cost: 185000, part_id: 'prt-5', part_name: 'Flexible Port Charger Type-C Universal', part_cost: 45000, tech_commission: 35000, commission_paid: false,
                dp_amount: 0, paid: 0, method: 'Belum Bayar', stage: 'Pengerjaan', warranty_days: 14, warranty_until: '', completed_at: '',
              },
              {
                id: 'srv-4', ticket_no: 'SRV-30103', date: d1, customer_name: 'Pak Budi Santoso', customer_wa: '6281244556677', category: 'Smartphone',
                device_model: 'Samsung Galaxy A54 5G', serial_no: '354433221100998', accessories: 'Unit Saja',
                issue: 'Baterai kembung & boros', tech_id: 'tech-2', tech_name: 'Mas Arif', tech_comm_pct: 25,
                estimated_cost: 425000, final_cost: 425000, part_id: 'prt-2', part_name: 'Baterai Original Samsung A54', part_cost: 135000, tech_commission: 72500, commission_paid: false,
                dp_amount: 0, paid: 425000, method: 'QRIS', stage: 'Selesai', warranty_days: 30, warranty_until: offsetDateISO(29), completed_at: d1,
              },
              {
                id: 'srv-5', ticket_no: 'SRV-30102', date: d4, customer_name: 'Mas Raka Pratama', customer_wa: '6281199008877', category: 'Laptop',
                device_model: 'Asus ROG Strix G15', serial_no: 'M9NRKD00129384', accessories: 'Unit + Adaptor + Tas',
                issue: 'Upgrade SSD 512GB, instal ulang & ganti thermal paste', tech_id: 'tech-3', tech_name: 'Mas Teguh', tech_comm_pct: 30,
                estimated_cost: 850000, final_cost: 850000, part_id: 'prt-3', part_name: 'SSD NVMe 512GB Gen3', part_cost: 420000, tech_commission: 129000, commission_paid: false,
                dp_amount: 200000, paid: 850000, method: 'QRIS', stage: 'Selesai', warranty_days: 30, warranty_until: offsetDateISO(26), completed_at: d4,
              },
              {
                id: 'srv-6', ticket_no: 'SRV-30101', date: d9, customer_name: 'Ibu Sinta Maharani', customer_wa: '6281211335577', category: 'Smartphone',
                device_model: 'iPhone 13 Pro 256GB', serial_no: '358877665544332', accessories: 'Unit Saja',
                issue: 'Layar green screen, ganti LCD OLED', tech_id: 'tech-1', tech_name: 'Mas Hendro', tech_comm_pct: 30,
                estimated_cost: 1450000, final_cost: 1450000, part_id: 'prt-1', part_name: 'LCD OLED iPhone 13 / 13 Pro', part_cost: 720000, tech_commission: 219000, commission_paid: true,
                dp_amount: 500000, paid: 1450000, method: 'Transfer', stage: 'Selesai', warranty_days: 30, warranty_until: offsetDateISO(21), completed_at: d9,
              },
            ],
          },
        },
        {
          id: 'tenant-nusantara-rental',
          name: 'Nusantara Rent Car & Gear',
          subdomain: 'nusantara-rent',
          app_type: 'rental',
          plan: 'Langganan Penuh',
          price_monthly: 59000,
          admin_wa: '6281288776655',
          expired_date: offsetDateISO(64),
          suspended: false,
          referred_by: 'aff-sari',
          created_at: offsetDateISO(-14),
          settings: {
            logo: '',
            address: 'Jl. Setiabudi No. 82, Bandung',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_BENGKEL),
            footer: 'Berkendara & berkarya aman bersama Nusantara Rent Car & Gear',
          },
          cashflow: [
            { id: 'cf-rt-1', date: d9, type: 'in', category: 'Pendapatan Sewa', desc: 'RNT-40101 · Toyota Innova Reborn (3 hr) — Pak Darmawan [Transfer]', amount: 1650000 },
            { id: 'cf-rt-2', date: d6, type: 'in', category: 'Pendapatan Sewa', desc: 'RNT-40102 · Sony A7 IV + Lensa 24-70mm (2 hr) — Studio Kreatif [QRIS]', amount: 700000 },
            { id: 'cf-rt-3', date: d4, type: 'out', category: 'Perawatan Armada', desc: 'Servis berkala & ganti oli Toyota Avanza', amount: 480000 },
            { id: 'cf-rt-4', date: d2, type: 'in', category: 'Pendapatan Sewa', desc: 'RNT-40103 · Honda Brio Satya AT (2 hr) — Mba Chika [QRIS]', amount: 650000 },
            { id: 'cf-rt-5', date: d1, type: 'in', category: 'Pendapatan Sewa', desc: 'RNT-40104 · Toyota Avanza Veloz AT (3 hr) — Pak Ferry [Transfer]', amount: 1200000 },
            { id: 'cf-rt-6', date: d0, type: 'in', category: 'Pendapatan Sewa', desc: 'RNT-40105 · PlayStation 5 Disc + 2 Stik (2 hr) — Mas Andre [QRIS]', amount: 300000 },
          ],
          data: {
            units: [
              { id: 'unt-1', code: 'D 1842 ABC', name: 'Toyota Innova Reborn Diesel AT', category: 'Mobil', daily_rate: 550000, late_fee_per_hour: 55000, default_deposit: 500000, status: 'Tersedia' },
              { id: 'unt-2', code: 'D 1490 VZ', name: 'Toyota Avanza Veloz AT 2024', category: 'Mobil', daily_rate: 400000, late_fee_per_hour: 40000, default_deposit: 400000, status: 'Tersedia' },
              { id: 'unt-3', code: 'D 1122 BR', name: 'Honda Brio Satya AT', category: 'Mobil', daily_rate: 325000, late_fee_per_hour: 35000, default_deposit: 300000, status: 'Tersedia' },
              { id: 'unt-4', code: 'CAM-A74', name: 'Sony A7 IV + Lensa 24-70mm GM', category: 'Kamera & Lensa', daily_rate: 350000, late_fee_per_hour: 45000, default_deposit: 500000, status: 'Tersedia' },
              { id: 'unt-5', code: 'PS5-001', name: 'PlayStation 5 Disc + 2 DualSense', category: 'PlayStation / Konsol', daily_rate: 150000, late_fee_per_hour: 20000, default_deposit: 200000, status: 'Tersedia' },
              { id: 'unt-6', code: 'D 5510 NMX', name: 'Yamaha NMAX 155 Connected', category: 'Motor', daily_rate: 125000, late_fee_per_hour: 15000, default_deposit: 150000, status: 'Servis' },
            ],
            rentals: [
              {
                id: 'rnt-1', code: 'RNT-40104', date: d1, unit_id: 'unt-2', unit_name: 'Toyota Avanza Veloz AT 2024', unit_code: 'D 1490 VZ', category: 'Mobil',
                daily_rate: 400000, late_fee_per_hour: 40000, start_date: d1, end_date: offsetDateISO(2), end_time: '18:00', days: 3,
                customer_name: 'Pak Ferry Gunawan', customer_wa: '6281290112233', collateral: 'E-KTP + SIM A Asli', deposit: 400000,
                total: 1200000, paid: 1200000, late_hours: 0, late_fee: 0, damage_fee: 0, method: 'Transfer', status: 'Disewa',
                condition_note: 'BBM penuh 8/8, bodi mulus, dongkrak lengkap', returned_at: '',
              },
              {
                id: 'rnt-2', code: 'RNT-40103', date: d2, unit_id: 'unt-3', unit_name: 'Honda Brio Satya AT', unit_code: 'D 1122 BR', category: 'Mobil',
                daily_rate: 325000, late_fee_per_hour: 35000, start_date: d2, end_date: d1, end_time: '17:00', days: 2,
                customer_name: 'Mba Chika Amelia', customer_wa: '6281388990011', collateral: 'E-KTP + Kartu Pegawai', deposit: 300000,
                total: 650000, paid: 650000, late_hours: 0, late_fee: 0, damage_fee: 0, method: 'QRIS', status: 'Disewa',
                condition_note: 'Unit belum kembali (overdue — uji hitung denda otomatis)', returned_at: '',
              },
              {
                id: 'rnt-3', code: 'RNT-40105', date: d0, unit_id: 'unt-5', unit_name: 'PlayStation 5 Disc + 2 DualSense', unit_code: 'PS5-001', category: 'PlayStation / Konsol',
                daily_rate: 150000, late_fee_per_hour: 20000, start_date: d0, end_date: offsetDateISO(2), end_time: '20:00', days: 2,
                customer_name: 'Mas Andre Wijaya', customer_wa: '6285711229900', collateral: 'E-KTP Asli', deposit: 200000,
                total: 300000, paid: 300000, late_hours: 0, late_fee: 0, damage_fee: 0, method: 'QRIS', status: 'Disewa',
                condition_note: 'Kabel HDMI, 2 stik normal, game FC25 & GTA V terpasang', returned_at: '',
              },
              {
                id: 'rnt-4', code: 'RNT-40102', date: d6, unit_id: 'unt-4', unit_name: 'Sony A7 IV + Lensa 24-70mm GM', unit_code: 'CAM-A74', category: 'Kamera & Lensa',
                daily_rate: 350000, late_fee_per_hour: 45000, start_date: d6, end_date: d4, end_time: '19:00', days: 2,
                customer_name: 'Studio Kreatif Bandung', customer_wa: '6281122334455', collateral: 'E-KTP + NPWP Perusahaan', deposit: 500000,
                total: 700000, paid: 700000, late_hours: 0, late_fee: 0, damage_fee: 0, method: 'QRIS', status: 'Selesai',
                condition_note: 'Kembali tepat waktu, sensor bersih', returned_at: d4,
              },
              {
                id: 'rnt-5', code: 'RNT-40101', date: d9, unit_id: 'unt-1', unit_name: 'Toyota Innova Reborn Diesel AT', unit_code: 'D 1842 ABC', category: 'Mobil',
                daily_rate: 550000, late_fee_per_hour: 55000, start_date: d9, end_date: d6, end_time: '18:00', days: 3,
                customer_name: 'Pak Darmawan', customer_wa: '6281277665544', collateral: 'E-KTP + SIM A', deposit: 500000,
                total: 1650000, paid: 1650000, late_hours: 0, late_fee: 0, damage_fee: 0, method: 'Transfer', status: 'Selesai',
                condition_note: 'Kembali mulus, BBM penuh', returned_at: d6,
              },
            ],
          },
        },
        {
          id: 'tenant-kopi-nusantara',
          name: 'Kopi & Cemilan Nusantara Store',
          subdomain: 'kopi-nusantara',
          app_type: 'tokoonline',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          admin_wa: '6281299887766',
          expired_date: offsetDateISO(180),
          suspended: false,
          referred_by: 'aff-rizky',
          created_at: offsetDateISO(-18),
          settings: {
            logo: '',
            address: 'Jl. Kemang Raya No. 45, Jakarta Selatan',
            admin_wa: '6281299887766',
            bank_account: 'BCA 5210-8833-19 a.n. Kopi Nusantara UMKM',
            qris_static: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_TOKO),
            footer: 'Terima kasih telah mendukung produk asli UMKM Nusantara!',
          },
          cashflow: [
            { id: 'cf-to-1', date: d9, type: 'in', category: 'Penjualan Toko Online', description: 'ORD-70101 · Ibu Nadia Rahma [QRIS Dinamis]', amount: 235000, ref: 'ORD-70101' },
            { id: 'cf-to-2', date: d6, type: 'in', category: 'Penjualan Toko Online', description: 'ORD-70102 · Pak Hendra Gunawan [Transfer Bank]', amount: 310000, ref: 'ORD-70102' },
            { id: 'cf-to-3', date: d4, type: 'out', category: 'Kemasan & Packing', description: 'Beli kardus packing, bubble wrap & stiker thermal 58mm', amount: 145000, ref: 'EXP-PACK' },
            { id: 'cf-to-4', date: d2, type: 'in', category: 'Penjualan Toko Online', description: 'ORD-70103 · Kak Dinda Permata [QRIS Dinamis]', amount: 185000, ref: 'ORD-70103' },
            { id: 'cf-to-5', date: d1, type: 'in', category: 'Penjualan Toko Online', description: 'ORD-70104 · Mas Fajar Siddiq [QRIS Dinamis]', amount: 263000, ref: 'ORD-70104' },
            { id: 'cf-to-6', date: d0, type: 'in', category: 'Penjualan Toko Online', description: 'ORD-70105 · Ibu Kartini Sari [Transfer Bank]', amount: 175000, ref: 'ORD-70105' },
          ],
          data: {
            store_config: {
              tagline: 'Kopi specialty roasting segar, madu hutan murni & cemilan UMKM Nusantara — siap kirim hari yang sama!',
              open_hours: '08:00 – 21:00 WIB',
              free_shipping_min: 150000,
              local_courier_fee: 10000,
              expedition_fee: 18000,
              allow_cod: true,
            },
            media_config: {
              max_width: 800,
              webp_quality: 0.75,
              target_max_kb: 60,
              quota_kb: 2048,
              r2_public_base_url: 'https://media.kopi-nusantara.mdigi.my.id',
              r2_upload_worker_url: '',
              static_catalog_mode: true,
            },
            products: [
              {
                id: 'to-prd-1',
                sku: 'KOP-GAYO-250',
                name: 'Kopi Arabika Aceh Gayo Specialty 250g',
                category: 'Kopi & Minuman',
                cost: 52000,
                price: 89000,
                compare_price: 105000,
                stock: 28,
                weight_gram: 250,
                variants: ['Biji Utuh (Whole Bean)', 'Giling Halus (Tubruk/Espresso)', 'Giling Sedang (V60/Filter)'],
                description: 'Single origin Dataran Tinggi Takengon, roasting medium-dark dengan aroma cokelat hitam dan rempah lembut.',
                image: BUKAS_CONFIG.images.prdKopiGayo,
                active: true,
              },
              {
                id: 'to-prd-2',
                sku: 'SNK-PISANG-150',
                name: 'Keripik Pisang Cokelat Lumer Lampung 150g',
                category: 'Cemilan & Kue',
                cost: 16000,
                price: 32000,
                compare_price: 38000,
                stock: 42,
                weight_gram: 150,
                variants: ['Cokelat Dark', 'Matcha Greentea', 'Keju Susu'],
                description: 'Irisan pisang kepok pilihan dibalut cokelat premium tebal, renyah tanpa pengawet, kemasan pouch zip-lock.',
                image: BUKAS_CONFIG.images.prdKeripikPisang,
                active: true,
              },
              {
                id: 'to-prd-3',
                sku: 'MDU-HUTAN-350',
                name: 'Madu Hutan Liar Sumbawa Murni 350ml',
                category: 'Madu & Herbal',
                cost: 68000,
                price: 115000,
                compare_price: 135000,
                stock: 19,
                weight_gram: 550,
                variants: ['Jar Kaca 350ml', 'Botol Hemat 500ml'],
                description: '100% madu hutan asli panen lestari Sumbawa, kaya enzim alami tanpa campuran gula tambahan.',
                image: BUKAS_CONFIG.images.prdMaduHutan,
                active: true,
              },
              {
                id: 'to-prd-4',
                sku: 'SMB-CHILI-300',
                name: 'Sambal Chili Oil Bawang Rempah 300ml',
                category: 'Sambal & Bumbu',
                cost: 24000,
                price: 45000,
                compare_price: 0,
                stock: 34,
                weight_gram: 380,
                variants: ['Pedas Sedang', 'Extra Pedas Rawit'],
                description: 'Chili oil homemade dengan cabai pilihan, bawang putih goreng renyah dan minyak nabati aromatik.',
                image: BUKAS_CONFIG.images.prdSambalRoast,
                active: true,
              },
              {
                id: 'to-prd-5',
                sku: 'HMP-NUSANTARA',
                name: 'Paket Hampers Kopi Gayo + Madu + Keripik',
                category: 'Paket Hampers',
                cost: 135000,
                price: 215000,
                compare_price: 249000,
                stock: 4,
                weight_gram: 1100,
                variants: ['Box Eksklusif + Kartu Ucapan'],
                description: 'Hampers kado elegan berisi 1 Kopi Gayo 250g, 1 Madu Hutan 350ml & 1 Keripik Pisang Cokelat.',
                image: BUKAS_CONFIG.images.tokoonline,
                active: true,
              },
            ],
            orders: [
              {
                id: 'to-ord-6',
                order_no: 'ORD-70106',
                date: d0,
                customer_name: 'Ibu Ratna Dewi',
                customer_wa: '6281377889922',
                shipping_address: 'Jl. Tebet Barat Dalam IV No. 12, Jakarta Selatan',
                shipping_method: 'Kurir Lokal',
                shipping_cost: 0,
                tracking_no: '',
                courier_name: '',
                payment_method: 'QRIS Dinamis',
                subtotal: 178000,
                total: 178000,
                cost_total: 104000,
                profit: 74000,
                paid: 0,
                status: 'Menunggu Bayar',
                cashflow_logged: false,
                note: 'Giling halus untuk tubruk ya kak',
                items: [
                  { product_id: 'to-prd-1', name: 'Kopi Arabika Aceh Gayo Specialty 250g', variant: 'Giling Halus (Tubruk/Espresso)', qty: 2, price: 89000, cost: 52000, subtotal: 178000 },
                ],
              },
              {
                id: 'to-ord-5',
                order_no: 'ORD-70105',
                date: d0,
                customer_name: 'Ibu Kartini Sari',
                customer_wa: '6281288991100',
                shipping_address: 'Komplek Bintaro Jaya Sektor 7 Blok B4, Tangerang Selatan',
                shipping_method: 'Kurir Lokal',
                shipping_cost: 0,
                tracking_no: '',
                courier_name: '',
                payment_method: 'Transfer Bank',
                subtotal: 175000,
                total: 175000,
                cost_total: 100000,
                profit: 75000,
                paid: 175000,
                status: 'Diproses',
                cashflow_logged: true,
                note: 'Packing aman bubble wrap',
                items: [
                  { product_id: 'to-prd-3', name: 'Madu Hutan Liar Sumbawa Murni 350ml', variant: 'Jar Kaca 350ml', qty: 1, price: 115000, cost: 68000, subtotal: 115000 },
                  { product_id: 'to-prd-2', name: 'Keripik Pisang Cokelat Lumer Lampung 150g', variant: 'Cokelat Dark', qty: 1, price: 32000, cost: 16000, subtotal: 32000 },
                  { product_id: 'to-prd-4', name: 'Sambal Chili Oil Bawang Rempah 300ml', variant: 'Pedas Sedang', qty: 1, price: 28000, cost: 16000, subtotal: 28000 },
                ],
              },
              {
                id: 'to-ord-4',
                order_no: 'ORD-70104',
                date: d1,
                customer_name: 'Mas Fajar Siddiq',
                customer_wa: '6285712349988',
                shipping_address: 'Jl. Buah Batu No. 119, Bandung',
                shipping_method: 'Ekspedisi Reguler',
                shipping_cost: 0,
                tracking_no: 'JP8841209341',
                courier_name: 'J&T Express',
                payment_method: 'QRIS Dinamis',
                subtotal: 263000,
                total: 263000,
                cost_total: 159000,
                profit: 104000,
                paid: 263000,
                status: 'Dikirim',
                cashflow_logged: true,
                note: '',
                items: [
                  { product_id: 'to-prd-5', name: 'Paket Hampers Kopi Gayo + Madu + Keripik', variant: 'Box Eksklusif + Kartu Ucapan', qty: 1, price: 215000, cost: 135000, subtotal: 215000 },
                  { product_id: 'to-prd-4', name: 'Sambal Chili Oil Bawang Rempah 300ml', variant: 'Extra Pedas Rawit', qty: 1, price: 48000, cost: 24000, subtotal: 48000 },
                ],
              },
              {
                id: 'to-ord-3',
                order_no: 'ORD-70103',
                date: d2,
                customer_name: 'Kak Dinda Permata',
                customer_wa: '6281199882233',
                shipping_address: 'Jl. Darmo Permai Timur III No. 8, Surabaya',
                shipping_method: 'Ekspedisi Reguler',
                shipping_cost: 0,
                tracking_no: 'JN9920182734',
                courier_name: 'JNE Reguler',
                payment_method: 'QRIS Dinamis',
                subtotal: 185000,
                total: 185000,
                cost_total: 100000,
                profit: 85000,
                paid: 185000,
                status: 'Selesai',
                cashflow_logged: true,
                note: '',
                items: [
                  { product_id: 'to-prd-1', name: 'Kopi Arabika Aceh Gayo Specialty 250g', variant: 'Biji Utuh (Whole Bean)', qty: 1, price: 89000, cost: 52000, subtotal: 89000 },
                  { product_id: 'to-prd-2', name: 'Keripik Pisang Cokelat Lumer Lampung 150g', variant: 'Cokelat Dark', qty: 3, price: 32000, cost: 16000, subtotal: 96000 },
                ],
              },
              {
                id: 'to-ord-2',
                order_no: 'ORD-70102',
                date: d6,
                customer_name: 'Pak Hendra Gunawan',
                customer_wa: '6281234455667',
                shipping_address: 'Jl. Kaliurang KM 7, Sleman, Yogyakarta',
                shipping_method: 'Ekspedisi Reguler',
                shipping_cost: 0,
                tracking_no: 'SC0019283746',
                courier_name: 'SiCepat',
                payment_method: 'Transfer Bank',
                subtotal: 310000,
                total: 310000,
                cost_total: 187000,
                profit: 123000,
                paid: 310000,
                status: 'Selesai',
                cashflow_logged: true,
                note: '',
                items: [
                  { product_id: 'to-prd-3', name: 'Madu Hutan Liar Sumbawa Murni 350ml', variant: 'Jar Kaca 350ml', qty: 2, price: 115000, cost: 68000, subtotal: 230000 },
                  { product_id: 'to-prd-4', name: 'Sambal Chili Oil Bawang Rempah 300ml', variant: 'Extra Pedas Rawit', qty: 2, price: 40000, cost: 25500, subtotal: 80000 },
                ],
              },
              {
                id: 'to-ord-1',
                order_no: 'ORD-70101',
                date: d9,
                customer_name: 'Ibu Nadia Rahma',
                customer_wa: '6281390011223',
                shipping_address: 'Jl. Margonda Raya No. 201, Depok',
                shipping_method: 'Kurir Lokal',
                shipping_cost: 0,
                tracking_no: 'GK-220193',
                courier_name: 'Kurir Toko / GoSend',
                payment_method: 'QRIS Dinamis',
                subtotal: 235000,
                total: 235000,
                cost_total: 136000,
                profit: 99000,
                paid: 235000,
                status: 'Selesai',
                cashflow_logged: true,
                note: '',
                items: [
                  { product_id: 'to-prd-1', name: 'Kopi Arabika Aceh Gayo Specialty 250g', variant: 'Giling Sedang (V60/Filter)', qty: 2, price: 89000, cost: 52000, subtotal: 178000 },
                  { product_id: 'to-prd-2', name: 'Keripik Pisang Cokelat Lumer Lampung 150g', variant: 'Matcha Greentea', qty: 2, price: 28500, cost: 16000, subtotal: 57000 },
                ],
              },
            ],
          },
        },
        {
          id: 'tenant-undangan-raya',
          name: 'Undangan Raya WO & Event Official',
          subdomain: 'undangan-raya',
          app_type: 'undangan',
          plan: 'Langganan Penuh',
          price_monthly: 39000,
          admin_wa: '6281234569911',
          expired_date: offsetDateISO(180),
          suspended: false,
          referred_by: 'aff-rizky',
          created_at: offsetDateISO(-10),
          settings: {
            logo: '',
            address: 'Ballroom Graha Nusantara, Jl. Merdeka No. 18, Bandung',
            admin_wa: '6281234569911',
            bank_account: 'BCA 7740128945 a.n. Raka Pratama / BSI 7198204411 a.n. Nadia Kusuma',
            operating_hours: 'Layanan Tamu & Protokol 08:00 – 21:00 WIB',
            public_bio: 'Undangan digital pernikahan & acara resmi instansi dengan kartu gambar anti-phishing (tanpa link) dan QR Check-In.',
            public_page_enabled: true,
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
          },
          cashflow: [
            { id: 'und-cf-1', date: d6, type: 'in', category: 'Amplop Digital QRIS', amount: 1500000, note: 'Tanda kasih H. Ahmad Subagyo & Rekan' },
            { id: 'und-cf-2', date: d4, type: 'in', category: 'Amplop Digital Transfer', amount: 2250000, note: 'Transfer kolektif Divisi Proyek' },
            { id: 'und-cf-3', date: d2, type: 'out', category: 'Suvenir & Cetak Name Tag', amount: 650000, note: 'Pelunasan 100 pcs suvenir VIP' },
            { id: 'und-cf-4', date: d1, type: 'in', category: 'Amplop Digital QRIS', amount: 850000, note: 'Tanda kasih tamu luar kota' },
            { id: 'und-cf-5', date: d0, type: 'in', category: 'Amplop Digital Transfer', amount: 1200000, note: 'Kiriman keluarga besar Surabaya' },
          ],
          data: {
            event_config: {
              mode: 'wedding',
              theme: 'royal-ivory',
              title: 'Pernikahan Raka & Nadia',
              subtitle: 'Dengan memohon rahmat dan ridho Allah SWT, kami mengundang Bapak/Ibu/Saudara/i untuk menghadiri hari bahagia kami:',
              event_date: offsetDateISO(14),
              start_time: '09:00',
              end_time: '14:00',
              timezone: 'WIB',
              venue_name: 'Ballroom Graha Nusantara',
              venue_address: 'Jl. Merdeka No. 18, Sumur Bandung, Kota Bandung',
              maps_url: 'https://maps.google.com/?q=Gedung+Merdeka+Bandung',
              dresscode: 'Batik Elegan / Busana Muslim / Formal Pastel',
              cover_image: BUKAS_CONFIG.images.undanganWedding,
              groom_name: 'Raka Pratama, S.T.',
              groom_short: 'Raka',
              groom_parents: 'Putra pertama dari Bpk. H. Hendra Wijaya & Ibu Hj. Siti Aminah',
              bride_name: 'Nadia Kusuma, S.Psi.',
              bride_short: 'Nadia',
              bride_parents: 'Putri kedua dari Bpk. Drs. Bambang Kusuma & Ibu Ratna Dewi',
              instansi_name: 'PEMERINTAH KABUPATEN BANDUNG',
              instansi_unit: 'DINAS KOMUNIKASI, INFORMATIKA DAN STATISTIK',
              instansi_address: 'Jl. Raya Soreang KM. 17, Kab. Bandung · Telp. (022) 5891234',
              letter_no: '005 / 1428 / DISKOMINFO / 2026',
              letter_nature: 'Penting / Resmi',
              letter_attachment: '1 (Satu) Lembar Susunan Acara',
              letter_subject: 'Undangan Rapat Koordinasi & Peluncuran Layanan Digital Daerah',
              signer_role: 'Kepala Dinas Komunikasi & Informatika',
              signer_name: 'Dr. H. Arifin Hidayat, M.Si.',
              signer_nip: 'NIP. 19740512 199903 1 004',
              sessions: [
                { id: 'ses-1', title: 'Akad Nikah', date: offsetDateISO(14), time: '08:00 – 10:00 WIB', location: 'Masjid Al-Ikhlas Graha Nusantara' },
                { id: 'ses-2', title: 'Resepsi Pernikahan', date: offsetDateISO(14), time: '11:00 – 14:00 WIB', location: 'Ballroom Utama Graha Nusantara' },
              ],
              stories: [
                { year: '2022', title: 'Pertemuan Pertama', text: 'Dipertemukan dalam proyek pengembangan komunitas di Bandung.' },
                { year: '2025', title: 'Khittbah & Lamaran', text: 'Kedua keluarga besar bersilaturahmi dan memantapkan niat suci.' },
              ],
              gift_enabled: true,
              gift_accounts: [
                { bank: 'BCA', number: '7740128945', holder: 'Raka Pratama' },
                { bank: 'BSI', number: '7198204411', holder: 'Nadia Kusuma' },
              ],
              gift_address: 'Jl. Melati Indah No. 12, Buah Batu, Bandung 40286',
            },
            gallery: [
              { id: 'gal-1', caption: 'Dekorasi Conservatory & Floral Archway', url: BUKAS_CONFIG.images.undanganWedding },
              { id: 'gal-2', caption: 'Kartu Undangan & QR Check-In Pass', url: BUKAS_CONFIG.images.undangan },
              { id: 'gal-3', caption: 'Auditorium Acara Resmi Instansi', url: BUKAS_CONFIG.images.undanganInstansi },
            ],
            guests: [
              { id: 'g-1', name: 'Bpk. H. Ahmad Subagyo & Ibu', org: 'Kepala Dinas Pendidikan Kab. Bandung', wa: '6281222334455', category: 'VIP', table_no: 'VIP-01', ticket_code: 'RYN-101', rsvp_status: 'Hadir', pax: 2, checked_in: true, checkin_time: '09:12', souvenir_taken: true },
              { id: 'g-2', name: 'Ibu Dr. Ratna Sari, M.Pd.', org: 'Universitas Padjadjaran', wa: '6281333445566', category: 'VIP', table_no: 'VIP-02', ticket_code: 'RYN-102', rsvp_status: 'Hadir', pax: 2, checked_in: true, checkin_time: '09:24', souvenir_taken: false },
              { id: 'g-3', name: 'Bpk. Ir. Budi Santoso & Keluarga', org: 'Bappeda Jawa Barat', wa: '6281555667788', category: 'Instansi', table_no: 'A-04', ticket_code: 'RYN-103', rsvp_status: 'Hadir', pax: 4, checked_in: false, checkin_time: '', souvenir_taken: false },
              { id: 'g-4', name: 'Sdr. Dimas Pratama & Partner', org: 'Alumni ITB 2018', wa: '6281777889900', category: 'Umum', table_no: 'B-08', ticket_code: 'RYN-104', rsvp_status: 'Hadir', pax: 2, checked_in: false, checkin_time: '', souvenir_taken: false },
              { id: 'g-5', name: 'Keluarga Besar Bpk. H. Ridwan', org: 'Keluarga Mempelai', wa: '6281999112233', category: 'Keluarga', table_no: 'VIP-03', ticket_code: 'RYN-105', rsvp_status: 'Ragu', pax: 3, checked_in: false, checkin_time: '', souvenir_taken: false },
              { id: 'g-6', name: 'Ibu Siti Rahmawati', org: 'PT Nusantara Energi', wa: '6281666778899', category: 'Instansi', table_no: 'A-07', ticket_code: 'RYN-106', rsvp_status: 'Tidak Hadir', pax: 0, checked_in: false, checkin_time: '', souvenir_taken: false },
            ],
            wishes: [
              { id: 'w-1', name: 'Bpk. H. Ahmad Subagyo & Ibu', status: 'Hadir', message: 'Barakallahu lakuma wa baraka alaikuma. Semoga menjadi keluarga sakinah, mawaddah, warahmah. Sangat suka undangan gambarnya, aman tanpa link!', date: d1 },
              { id: 'w-2', name: 'Ibu Dr. Ratna Sari, M.Pd.', status: 'Hadir', message: 'Selamat menempuh hidup baru Raka & Nadia. InsyaAllah hadir tepat waktu di Ballroom Graha Nusantara.', date: d1 },
              { id: 'w-3', name: 'Sdr. Dimas Pratama & Partner', status: 'Hadir', message: 'Lancar sampai hari-H bro! QR e-ticket sudah disimpan di galeri HP.', date: d0 },
              { id: 'w-4', name: 'Ibu Siti Rahmawati', status: 'Tidak Hadir', message: 'Mohon maaf sedang dinas luar kota, tanda kasih sudah dikirimkan via QRIS. Doa terbaik selalu!', date: d0 },
            ],
            media_config: { max_kb: 60, max_width: 800, r2_public_url: '' },
          },
        },
        {
          id: 'tenant-nusantara-corp',
          name: 'PT Nusantara Karya Mandiri',
          subdomain: 'nusantarahr',
          app_type: 'hris',
          plan: 'Langganan Penuh',
          price_monthly: 69000,
          admin_wa: '6281234567901',
          expired_date: offsetDateISO(180),
          suspended: false,
          created_at: offsetDateISO(-45),
          settings: {
            address: 'Menara Karya Lt. 8, Jl. HR Rasuna Said Kav. X-5, Jakarta Selatan',
            admin_wa: '6281234567901',
            bank_account: 'BCA 5420198811 a.n. PT Nusantara Karya Mandiri',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin – Jumat, 08:00 – 17:00 WIB',
            public_bio: 'Portal resmi HRIS, Absensi Online GPS, Cuti/Lembur & Payroll PT Nusantara Karya Mandiri.',
            public_page_enabled: true,
            footer_note: 'Divisi Human Capital & Payroll — PT Nusantara Karya Mandiri',
            logo: '',
            auth: { initialized: false, users: [] },
          },
          cashflow: [
            { id: 'cf-hr-1', date: d9, type: 'in', category: 'Anggaran Operasional & Payroll', description: 'Droping Dana Payroll Bulanan dari Kas Pusat', amount: 65000000, method: 'Transfer Bank' },
            { id: 'cf-hr-2', date: d4, type: 'out', category: 'Gaji & Payroll Karyawan', description: 'Tunjangan Kesehatan & Operasional Kantor', amount: 3850000, method: 'Transfer Bank' },
          ],
          data: {
            hris_config: {
              office_name: 'Kantor Pusat PT Nusantara Karya Mandiri',
              office_lat: -6.2297,
              office_lng: 106.8315,
              geofence_radius_m: 150,
              work_days_per_month: 22,
              late_tolerance_min: 10,
              late_penalty_per_min: 1000,
              overtime_mode: 'pp35',
              overtime_flat_rate: 35000,
              bpjs_kes_enabled: true,
              bpjs_tk_enabled: true,
              pph21_enabled: true,
              default_annual_leave: 12,
            },
            hris_shifts: [
              { id: 'sh-reg', name: 'Shift Reguler (Office)', start_time: '08:00', end_time: '17:00', break_min: 60 },
              { id: 'sh-pagi', name: 'Shift Pagi Operasional', start_time: '07:00', end_time: '15:00', break_min: 60 },
              { id: 'sh-siang', name: 'Shift Siang Operasional', start_time: '14:00', end_time: '22:00', break_min: 60 },
            ],
            hris_employees: [
              { id: 'emp-101', nik: 'NKM-001', name: 'Rizky Pratama, S.E.', position: 'Finance & Tax Manager', division: 'Keuangan', contract_type: 'PKWTT', join_date: '2022-03-01', contract_end: '', shift_id: 'sh-reg', base_salary: 10500000, fixed_allowance: 2000000, meal_transport_daily: 50000, ptkp: 'K/1', annual_leave_balance: 10, phone: '6281211110001', bank_account: 'BCA 1200881101', bpjs_kes_active: true, bpjs_tk_active: true, status: 'Aktif' },
              { id: 'emp-102', nik: 'NKM-002', name: 'Ayu Lestari, S.Psi.', position: 'HRD & GA Lead', division: 'HR & GA', contract_type: 'PKWTT', join_date: '2022-07-15', contract_end: '', shift_id: 'sh-reg', base_salary: 8500000, fixed_allowance: 1500000, meal_transport_daily: 45000, ptkp: 'TK/0', annual_leave_balance: 11, phone: '6281211110002', bank_account: 'Mandiri 1320091122', bpjs_kes_active: true, bpjs_tk_active: true, status: 'Aktif' },
              { id: 'emp-103', nik: 'NKM-003', name: 'Dimas Nugroho, S.Kom.', position: 'Full-Stack Developer', division: 'IT & Digital', contract_type: 'PKWTT', join_date: '2023-01-10', contract_end: '', shift_id: 'sh-reg', base_salary: 9000000, fixed_allowance: 1200000, meal_transport_daily: 45000, ptkp: 'TK/0', annual_leave_balance: 9, phone: '6281211110003', bank_account: 'BCA 8820114433', bpjs_kes_active: true, bpjs_tk_active: true, status: 'Aktif' },
              { id: 'emp-104', nik: 'NKM-004', name: 'Siti Rahmawati', position: 'Staff Accounting', division: 'Keuangan', contract_type: 'PKWT', join_date: '2025-05-01', contract_end: offsetDateISO(18), shift_id: 'sh-reg', base_salary: 5800000, fixed_allowance: 700000, meal_transport_daily: 35000, ptkp: 'TK/0', annual_leave_balance: 8, phone: '6281211110004', bank_account: 'BRI 0098112233', bpjs_kes_active: true, bpjs_tk_active: true, status: 'Aktif' },
              { id: 'emp-105', nik: 'NKM-005', name: 'Budi Santoso', position: 'Supervisor Gudang & Logistik', division: 'Operasional', contract_type: 'PKWTT', join_date: '2021-11-01', contract_end: '', shift_id: 'sh-pagi', base_salary: 6500000, fixed_allowance: 1000000, meal_transport_daily: 40000, ptkp: 'K/2', annual_leave_balance: 12, phone: '6281211110005', bank_account: 'BNI 0441122334', bpjs_kes_active: true, bpjs_tk_active: true, status: 'Aktif' },
              { id: 'emp-106', nik: 'NKM-006', name: 'Nadia Putri', position: 'Digital Marketing Specialist', division: 'Marketing', contract_type: 'PKWT', join_date: '2025-08-01', contract_end: offsetDateISO(32), shift_id: 'sh-reg', base_salary: 6200000, fixed_allowance: 800000, meal_transport_daily: 35000, ptkp: 'TK/0', annual_leave_balance: 10, phone: '6281211110006', bank_account: 'BCA 5510992211', bpjs_kes_active: true, bpjs_tk_active: true, status: 'Aktif' },
            ],
            hris_attendance: [
              { id: 'att-1', employee_id: 'emp-101', employee_name: 'Rizky Pratama, S.E.', date: d0, clock_in: '07:54', clock_out: '', work_mode: 'WFO', distance_m: 18, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-2', employee_id: 'emp-102', employee_name: 'Ayu Lestari, S.Psi.', date: d0, clock_in: '07:58', clock_out: '', work_mode: 'WFO', distance_m: 24, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-3', employee_id: 'emp-103', employee_name: 'Dimas Nugroho, S.Kom.', date: d0, clock_in: '08:18', clock_out: '', work_mode: 'WFH', distance_m: 0, geofence_ok: true, late_minutes: 18, note: 'Deploy release server' },
              { id: 'att-4', employee_id: 'emp-104', employee_name: 'Siti Rahmawati', date: d0, clock_in: '08:03', clock_out: '', work_mode: 'WFO', distance_m: 31, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-5', employee_id: 'emp-105', employee_name: 'Budi Santoso', date: d0, clock_in: '06:55', clock_out: '', work_mode: 'WFO', distance_m: 42, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-6', employee_id: 'emp-101', employee_name: 'Rizky Pratama, S.E.', date: d1, clock_in: '07:55', clock_out: '17:12', work_mode: 'WFO', distance_m: 14, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-7', employee_id: 'emp-102', employee_name: 'Ayu Lestari, S.Psi.', date: d1, clock_in: '08:02', clock_out: '17:05', work_mode: 'WFO', distance_m: 21, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-8', employee_id: 'emp-103', employee_name: 'Dimas Nugroho, S.Kom.', date: d1, clock_in: '08:05', clock_out: '19:30', work_mode: 'WFO', distance_m: 29, geofence_ok: true, late_minutes: 0, note: 'Lembur integrasi API' },
              { id: 'att-9', employee_id: 'emp-104', employee_name: 'Siti Rahmawati', date: d1, clock_in: '08:22', clock_out: '17:04', work_mode: 'WFO', distance_m: 35, geofence_ok: true, late_minutes: 22, note: 'Macet hujan' },
              { id: 'att-10', employee_id: 'emp-105', employee_name: 'Budi Santoso', date: d1, clock_in: '06:58', clock_out: '15:10', work_mode: 'WFO', distance_m: 40, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-11', employee_id: 'emp-106', employee_name: 'Nadia Putri', date: d1, clock_in: '08:00', clock_out: '17:15', work_mode: 'Dinas Luar', distance_m: 0, geofence_ok: true, late_minutes: 0, note: 'Meeting vendor konten' },
              { id: 'att-12', employee_id: 'emp-101', employee_name: 'Rizky Pratama, S.E.', date: d2, clock_in: '07:52', clock_out: '17:08', work_mode: 'WFO', distance_m: 15, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-13', employee_id: 'emp-102', employee_name: 'Ayu Lestari, S.Psi.', date: d2, clock_in: '07:59', clock_out: '17:01', work_mode: 'WFO', distance_m: 19, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-14', employee_id: 'emp-103', employee_name: 'Dimas Nugroho, S.Kom.', date: d2, clock_in: '08:04', clock_out: '17:15', work_mode: 'WFH', distance_m: 0, geofence_ok: true, late_minutes: 0, note: '' },
              { id: 'att-15', employee_id: 'emp-105', employee_name: 'Budi Santoso', date: d2, clock_in: '07:15', clock_out: '15:05', work_mode: 'WFO', distance_m: 38, geofence_ok: true, late_minutes: 15, note: '' },
            ],
            hris_leaves: [
              { id: 'lv-1', employee_id: 'emp-106', employee_name: 'Nadia Putri', kind: 'Cuti Tahunan', start_date: offsetDateISO(3), end_date: offsetDateISO(4), days: 2, overtime_hours: 0, overtime_multiplier: 1, reason: 'Acara keluarga di Yogyakarta', status: 'Menunggu', created_at: d0 },
              { id: 'lv-2', employee_id: 'emp-103', employee_name: 'Dimas Nugroho, S.Kom.', kind: 'Lembur', start_date: d1, end_date: d1, days: 0, overtime_hours: 3, overtime_multiplier: 1.75, reason: 'Migrasi server & backup akhir bulan', status: 'Disetujui', created_at: d1, reviewed_at: d1 },
              { id: 'lv-3', employee_id: 'emp-105', employee_name: 'Budi Santoso', kind: 'Lembur', start_date: d0, end_date: d0, days: 0, overtime_hours: 2, overtime_multiplier: 1.75, reason: 'Stock opname kiriman kontainer', status: 'Menunggu', created_at: d0 },
            ],
            hris_payrolls: [
              {
                id: 'pay-' + m.replace('-', '') + '-emp-101',
                period: m,
                employee_id: 'emp-101',
                employee_name: 'Rizky Pratama, S.E.',
                employee_nik: 'NKM-001',
                position: 'Finance & Tax Manager',
                division: 'Keuangan',
                bank_account: 'BCA 1200881101',
                status: 'Draft',
                paid_at: '',
                base_salary: 10500000,
                fixed_allowance: 2000000,
                daily_allowance_total: 1100000,
                overtime_hours: 0,
                overtime_pay: 0,
                bonus: 0,
                gross_income: 13600000,
                present_days: 22,
                late_minutes: 0,
                late_deduction: 0,
                unpaid_leave_days: 0,
                unpaid_leave_deduction: 0,
                bpjs_kes_emp: 120000,
                bpjs_kes_comp: 480000,
                bpjs_tk_emp: 350423,
                bpjs_jht_emp: 250000,
                bpjs_jp_emp: 100423,
                bpjs_tk_comp: 730846,
                ptkp: 'K/1',
                ter_category: 'B',
                ter_rate_pct: 5.0,
                pph21: 707375,
                kasbon: 0,
                other_deduction: 0,
                total_deductions: 1177798,
                take_home_pay: 12422202,
              },
              {
                id: 'pay-' + m.replace('-', '') + '-emp-103',
                period: m,
                employee_id: 'emp-103',
                employee_name: 'Dimas Nugroho, S.Kom.',
                employee_nik: 'NKM-003',
                position: 'Full-Stack Developer',
                division: 'IT & Digital',
                bank_account: 'BCA 8820114433',
                status: 'Draft',
                paid_at: '',
                base_salary: 9000000,
                fixed_allowance: 1200000,
                daily_allowance_total: 990000,
                overtime_hours: 3,
                overtime_pay: 309538,
                bonus: 0,
                gross_income: 11499538,
                present_days: 22,
                late_minutes: 18,
                late_deduction: 18000,
                unpaid_leave_days: 0,
                unpaid_leave_deduction: 0,
                bpjs_kes_emp: 102000,
                bpjs_kes_comp: 408000,
                bpjs_tk_emp: 304423,
                bpjs_jht_emp: 204000,
                bpjs_jp_emp: 100423,
                bpjs_tk_comp: 633326,
                ptkp: 'TK/0',
                ter_category: 'A',
                ter_rate_pct: 4.0,
                pph21: 478505,
                kasbon: 0,
                other_deduction: 0,
                total_deductions: 902928,
                take_home_pay: 10596610,
              },
            ],
          },
        },
        {
          id: 'tenant-sinergi-office',
          name: 'PT Sinergi Karya Nusantara',
          subdomain: 'sinergioffice',
          app_type: 'eoffice',
          plan: 'Langganan Penuh',
          price_monthly: 59000,
          admin_wa: '6281234567902',
          expired_date: offsetDateISO(180),
          suspended: false,
          created_at: offsetDateISO(-40),
          settings: {
            address: 'Gedung Graha Sinergi Lt. 5, Jl. Jend. Sudirman Kav. 28, Jakarta Pusat',
            admin_wa: '6281234567902',
            bank_account: 'Mandiri 122000991188 a.n. PT Sinergi Karya Nusantara',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin – Jumat, 08:00 – 17:00 WIB',
            public_bio: 'Portal resmi E-Office Persuratan Dinas, Disposisi & Arsip Digital PT Sinergi Karya Nusantara.',
            public_page_enabled: true,
            footer_note: 'Sekretariat Direksi & Tata Usaha — PT Sinergi Karya Nusantara',
            logo: '',
            auth: { initialized: false, users: [] },
          },
          cashflow: [
            { id: 'cf-eo-1', date: d9, type: 'in', category: 'Anggaran Operasional Kantor', description: 'Alokasi Kas Kecil Sekretariat & Pengiriman Dokumen', amount: 8500000, method: 'Transfer Bank' },
            { id: 'cf-eo-2', date: d4, type: 'out', category: 'ATK & Kertas Kop', description: 'Cetak Kertas Kop Surat & Ordner Arsip 2026', amount: 1450000, method: 'Transfer Bank' },
            { id: 'cf-eo-3', date: d1, type: 'out', category: 'Biaya Kurir & Pengiriman Surat', description: 'Pengiriman Kontrak Asli & Meterai 10.000 (20 pcs)', amount: 345000, method: 'Tunai' },
          ],
          data: {
            eoffice_config: {
              org_code: 'SKN',
              city: 'Jakarta',
              signer_name: 'Drs. Hendra Wijaya, M.M.',
              signer_title: 'Direktur Utama',
              signer_nip: 'DIR-2021-001',
              letterhead_sub: 'Sekretariat Direksi, Tata Usaha & Manajemen Arsip Digital',
              units: [
                'Direksi / Pimpinan',
                'Sekretariat & Tata Usaha',
                'Divisi Keuangan & Pajak',
                'Divisi HRD & Umum',
                'Divisi Operasional & Proyek',
                'Divisi Pemasaran & Klien',
                'Divisi IT & Digital',
                'Divisi Legal & Kepatuhan',
              ],
            },
            eoffice_classifications: [
              { code: '000', name: 'Umum & Kesekretariatan', retention_years: 2 },
              { code: '100', name: 'Legalitas, Akta & Perizinan', retention_years: 10 },
              { code: '200', name: 'SDM & Kepegawaian', retention_years: 5 },
              { code: '300', name: 'Keuangan, Pajak & Audit', retention_years: 10 },
              { code: '400', name: 'Operasional, Proyek & Pengadaan', retention_years: 5 },
              { code: '500', name: 'Perjanjian, MoU & Kerja Sama', retention_years: 5 },
              { code: '600', name: 'Pemasaran, Klien & Humas', retention_years: 3 },
            ],
            eoffice_incoming: [
              {
                id: 'in-101',
                agenda_no: 'AGD/001/XI/2026',
                letter_no: '412/DPMPTSP-JKT/XI/2026',
                letter_date: d2,
                received_date: d1,
                sender: 'Dinas Penanaman Modal & PTSP DKI Jakarta',
                subject: 'Undangan Verifikasi Lapangan Pembaruan Izin Operasional',
                classification: '100',
                priority: 'Sangat Segera',
                status: 'Didisposisikan',
                summary: 'Verifikasi dijadwalkan pekan depan, wajib menyiapkan berkas NIB, Akta Perubahan, dan bukti sewa gedung.',
                attachment_url: '',
                attachment_image: '',
              },
              {
                id: 'in-102',
                agenda_no: 'AGD/002/XI/2026',
                letter_no: '089/MITRA-LOG/XI/2026',
                letter_date: d4,
                received_date: d2,
                sender: 'PT Mitra Logistik Nusantara',
                subject: 'Penawaran Perpanjangan Kontrak Pengiriman & Tarif Korporasi 2027',
                classification: '500',
                priority: 'Penting',
                status: 'Diproses',
                summary: 'Pengajuan penyesuaian tarif kontrak pengiriman tahunan sebesar 4% beserta SLA pengiriman same-day.',
                attachment_url: '',
                attachment_image: '',
              },
              {
                id: 'in-103',
                agenda_no: 'AGD/003/XI/2026',
                letter_no: 'S-221/KPP-PRATAMA/XI/2026',
                letter_date: d1,
                received_date: d0,
                sender: 'KPP Pratama Jakarta Setiabudi',
                subject: 'Imbauan Pelaporan SPT Masa & Pemutakhiran Data NPWP 16 Digit',
                classification: '300',
                priority: 'Segera',
                status: 'Baru',
                summary: 'Diminta memastikan sinkronisasi NPWP/NIK karyawan sebelum pelaporan masa Desember.',
                attachment_url: '',
                attachment_image: '',
              },
            ],
            eoffice_outgoing: [
              {
                id: 'out-101',
                letter_no: '001/SK-DIR/SKN/XI/2026',
                letter_date: d4,
                recipient: 'Seluruh Kepala Divisi & Staf',
                recipient_org: 'PT Sinergi Karya Nusantara',
                subject: 'Keputusan Direksi tentang Pembentukan Tim Digitalisasi Arsip 2026',
                classification: '100',
                priority: 'Penting',
                attachment_note: '1 Lampiran',
                cc_list: 'Dewan Komisaris, Arsip Tata Usaha',
                body:
                  'Menimbang perlunya percepatan tata kelola persuratan tanpa kertas (paperless office) dan ketertiban arsip perusahaan:\n\n' +
                  'MEMUTUSKAN:\n' +
                  'Pertama: Menetapkan seluruh surat masuk, surat keluar, dan disposisi wajib dicatat melalui portal E-Office mulai bulan berjalan.\n' +
                  'Kedua: Seluruh perjanjian aktif wajib dipindai dan diberi jadwal retensi arsip (JRA) oleh Sekretariat.',
                signer_name: 'Drs. Hendra Wijaya, M.M.',
                signer_title: 'Direktur Utama',
                status: 'Disetujui & Terbit',
                verify_code: 'TTE-8K4M-2P9Q',
                signed_at: d4,
              },
              {
                id: 'out-102',
                letter_no: '002/ST/SKN/XI/2026',
                letter_date: d0,
                recipient: 'Bpk. Agus Firmansyah (Manajer Proyek)',
                recipient_org: 'Divisi Operasional & Proyek',
                subject: 'Surat Tugas Supervisi Proyek & Penyerahan Berita Acara di Surabaya',
                classification: '200',
                priority: 'Segera',
                attachment_note: '1 Berkas BAST',
                cc_list: 'Divisi Keuangan, HRD',
                body:
                  'Dengan ini menugaskan kepada Bpk. Agus Firmansyah untuk melaksanakan supervisi lapangan dan penandatanganan Berita Acara Serah Terima (BAST) bersama klien di Surabaya selama 2 hari kerja.\n\n' +
                  'Segala biaya perjalanan dinas dibebankan pada anggaran proyek terkait sesuai ketentuan perusahaan.',
                signer_name: 'Drs. Hendra Wijaya, M.M.',
                signer_title: 'Direktur Utama',
                status: 'Menunggu TTE',
                verify_code: '',
                signed_at: '',
              },
            ],
            eoffice_dispositions: [
              {
                id: 'disp-101',
                incoming_id: 'in-101',
                agenda_no: 'AGD/001/XI/2026',
                letter_subject: 'Undangan Verifikasi Lapangan Pembaruan Izin Operasional',
                from_role: 'Direktur Utama',
                to_unit: 'Divisi Legal & Kepatuhan',
                to_person: 'Ratna Dewi, S.H.',
                to_wa: '6281211119001',
                instruction: 'Hadiri / Wakili',
                urgency: 'Sangat Segera',
                deadline: offsetDateISO(2),
                note: 'Siapkan bundel NIB, akta terbaru, dan koordinasikan ruang penerimaan tim verifikasi.',
                status: 'Menunggu',
                followup_note: '',
                created_at: d1,
                completed_at: '',
              },
              {
                id: 'disp-102',
                incoming_id: 'in-102',
                agenda_no: 'AGD/002/XI/2026',
                letter_subject: 'Penawaran Perpanjangan Kontrak Pengiriman & Tarif Korporasi 2027',
                from_role: 'Direktur Utama',
                to_unit: 'Divisi Keuangan & Pajak',
                to_person: 'Rina Kartika, S.E.',
                to_wa: '6281211119002',
                instruction: 'Telaah & Laporkan',
                urgency: 'Segera',
                deadline: offsetDateISO(4),
                note: 'Bandingkan dengan 2 vendor pembanding sebelum rapat direksi pekan depan.',
                status: 'Diproses',
                followup_note: 'Sedang menyusun matriks perbandingan biaya ekspedisi dari 3 vendor.',
                created_at: d2,
                completed_at: '',
              },
            ],
            eoffice_archives: [
              {
                id: 'arc-101',
                doc_no: 'AKTA/008/NOT-JKT/2021',
                title: 'Akta Pendirian & SK Kemenkumham PT Sinergi Karya Nusantara',
                classification: '100',
                doc_date: '2021-04-12',
                retention_until: '2031-04-12',
                physical_location: 'Brankas Legal · Map Merah 01',
                access_level: 'Rahasia',
                file_url: '',
                notes: 'Dokumen legalitas utama perusahaan beserta NIB berbasis risiko.',
                status: 'Aktif',
              },
              {
                id: 'arc-102',
                doc_no: 'MOU/014/SKN/2024',
                title: 'Perjanjian Sewa Ruang Kantor Graha Sinergi Lt. 5',
                classification: '500',
                doc_date: '2024-12-15',
                retention_until: offsetDateISO(24),
                physical_location: 'Lemari Legal · Ordner Kontrak 02',
                access_level: 'Terbatas',
                file_url: '',
                notes: 'Segera evaluasi opsi perpanjangan sewa 2 tahun sebelum tanggal berakhir.',
                status: 'Aktif',
              },
              {
                id: 'arc-103',
                doc_no: '001/SK-DIR/SKN/XI/2026',
                title: '[Surat Keluar] Keputusan Direksi tentang Pembentukan Tim Digitalisasi Arsip 2026',
                classification: '100',
                doc_date: d4,
                retention_until: '2036-11-25',
                physical_location: 'Ordner SK Direksi 2026',
                access_level: 'Umum',
                file_url: '',
                notes: 'Terverifikasi TTE: TTE-8K4M-2P9Q.',
                status: 'Aktif',
              },
            ],
            eoffice_minutes: [
              {
                id: 'mom-101',
                title: 'Rapat Koordinasi Kesiapan Audit & Digitalisasi Arsip Q4',
                meeting_date: d2,
                meeting_time: '09:30 - 11:15 WIB',
                location: 'Ruang Rapat Utama Lt. 5',
                chair: 'Drs. Hendra Wijaya, M.M.',
                attendees: 'Direktur Utama, Sekretaris, Kepala Legal, Kepala Keuangan, Kepala IT',
                decisions:
                  '1. Semua surat keluar mulai bulan ini menggunakan Tanda Tangan QR verifikasi E-Office.\n' +
                  '2. Kontrak sewa gedung yang habis dalam 30 hari wajib dinegosiasikan ulang paling lambat minggu depan.',
                action_items: [
                  { id: 'ai-1', task: 'Kirim surat permintaan penawaran perpanjangan sewa ke pengelola gedung', pic: 'Divisi Legal', due: offsetDateISO(3), done: false },
                  { id: 'ai-2', task: 'Migrasi indeks seluruh folder kontrak 2024-2026 ke Arsip Digital', pic: 'Sekretariat', due: offsetDateISO(7), done: true },
                ],
              },
            ],
            eoffice_memos: [
              {
                id: 'memo-101',
                memo_no: 'MEMO/001/XI/2026',
                memo_date: d1,
                author: 'Sekretariat & Tata Usaha',
                target_unit: 'Seluruh Divisi',
                priority: 'Penting',
                title: 'Batas Akhir Pengajuan Surat Keluar & Permintaan Nomor Surat Harian',
                content:
                  'Untuk menjaga kerapian registrasi dan persetujuan TTE Direksi, pengajuan draft surat keluar yang membutuhkan penandatanganan pada hari yang sama harap masuk ke portal E-Office maksimal pukul 14:30 WIB.',
                read_count: 14,
              },
            ],
          },
        },
      ],
      standalone_licenses: [
        {
          id: 'wl-apotek-sumber-sehat',
          license_id: 'MDG-WL-2026-1001',
          key_format: 'alphanumeric',
          serial_key: 'MDG-APTK-8F4K-Q9N2-7X5P',
          duration_days: null,
          source_tenant_id: 'tenant-apotek-sehat',
          brand_name: 'POS Apotek Sumber Sehat',
          app_type: 'apotek',
          domain: 'kasir.apoteksumbersehat.com',
          buyer_name: 'apt. Hendra Wijaya, S.Farm.',
          buyer_wa: '6281299887766',
          support_wa: BUKAS_CONFIG.ownerWa,
          buyout_price: 199000,
          license_tier: 'lifetime',
          expires_at: null,
          theme_color: '#059669',
          logo_url: '',
          white_label: true,
          allow_localhost: true,
          status: 'active',
          revision: 1,
          issued_at: offsetDateISO(-12),
          activated_at: offsetDateISO(-12),
          updated_at: offsetDateISO(-12),
          license_key: '',
          public_jwk: null,
          key_id: '',
        },
        {
          id: 'wl-klinik-harapan',
          license_id: 'MDG-WL-2026-1002',
          key_format: 'uuid',
          serial_key: '5f8e9a12-7c3b-4d6e-9a21-4b8c3f7e1d05',
          duration_days: 365,
          source_tenant_id: 'tenant-klinik-bunda',
          brand_name: 'Klinik Pratama Harapan',
          app_type: 'klinik',
          domain: 'app.klinikharapan.id',
          buyer_name: 'dr. Rina Puspita',
          buyer_wa: '6281377665544',
          support_wa: BUKAS_CONFIG.ownerWa,
          buyout_price: 199000,
          license_tier: 'annual',
          expires_at: offsetDateISO(340),
          theme_color: '#0284c7',
          logo_url: '',
          white_label: true,
          allow_localhost: true,
          status: 'active',
          revision: 1,
          issued_at: offsetDateISO(-25),
          activated_at: offsetDateISO(-25),
          updated_at: offsetDateISO(-25),
          license_key: '',
          public_jwk: null,
          key_id: '',
        },
        {
          id: 'wl-kopi-nusantara',
          license_id: 'MDG-WL-2026-1003',
          key_format: 'alphanumeric',
          serial_key: 'MDG-SHOP-3M7V-K2R9-4H8W',
          duration_days: null,
          source_tenant_id: 'tenant-kopi-nusantara',
          brand_name: 'Kopi Nusantara Store',
          app_type: 'tokoonline',
          domain: 'shop.kopinusantara.co.id',
          buyer_name: 'CV Kopi Nusantara Jaya',
          buyer_wa: '6281566778899',
          support_wa: BUKAS_CONFIG.ownerWa,
          buyout_price: 199000,
          license_tier: 'lifetime',
          expires_at: null,
          theme_color: '#b45309',
          logo_url: '',
          white_label: true,
          allow_localhost: true,
          status: 'pending',
          revision: 1,
          issued_at: offsetDateISO(-1),
          activated_at: null,
          updated_at: offsetDateISO(-1),
          license_key: '',
          public_jwk: null,
          key_id: '',
        },
      ],
      web_analytics: createSeedWebAnalytics(),
    };
  }

  function createSeedWebAnalytics() {
    const daily = [];
    // Deterministic 30-day growth curve with natural weekday/weekend cadence
    for (let i = 29; i >= 0; i--) {
      const iso = offsetDateISO(-i);
      const dt = new Date(iso + 'T12:00:00');
      const dow = dt.getDay(); // 0=Sun..6=Sat
      const isWeekend = dow === 0 || dow === 6;
      const growth = (29 - i) * 4.6;
      const wave = Math.sin((29 - i) * 0.65) * 18 + Math.cos((29 - i) * 1.15) * 9;
      const baseVisitors = Math.round((isWeekend ? 132 : 186) + growth + wave);
      const visitors = Math.max(85, baseVisitors);
      const sessions = Math.round(visitors * (1.18 + ((i % 4) * 0.03)));
      const pageviews = Math.round(sessions * (3.1 + ((i % 5) * 0.14)));
      const demoClicks = Math.max(12, Math.round(visitors * (0.21 + ((i % 3) * 0.02))));
      const conversions = Math.max(2, Math.round(demoClicks * 0.14));
      const bounces = Math.round(sessions * (0.31 + ((i % 4) * 0.018)));
      const avgDurationSec = 148 + ((29 - i) % 7) * 9 + (isWeekend ? -12 : 14);

      const organic = Math.round(visitors * 0.41);
      const whatsapp = Math.round(visitors * 0.23);
      const direct = Math.round(visitors * 0.17);
      const social = Math.round(visitors * 0.12);
      const referral = Math.max(0, visitors - organic - whatsapp - direct - social);

      const mobile = Math.round(visitors * 0.69);
      const desktop = Math.round(visitors * 0.27);
      const tablet = Math.max(0, visitors - mobile - desktop);

      daily.push({
        date: iso,
        visitors,
        sessions,
        pageviews,
        demo_clicks: demoClicks,
        conversions,
        bounces,
        avg_duration_sec: avgDurationSec,
        sources: { organic, whatsapp, direct, social, referral },
        devices: { mobile, desktop, tablet },
      });
    }

    const pages = [
      { path: '/', title: 'Landing Page Utama mdigi.my.id', views: 5420, uniques: 3890, avg_sec: 164, bounce_rate: 31.4, demo_starts: 742 },
      { path: '/#pilihan-aplikasi', title: 'Katalog 18 Aplikasi Bisnis', views: 3680, uniques: 2740, avg_sec: 192, bounce_rate: 24.8, demo_starts: 618 },
      { path: '/s/eoffice', title: 'Demo mdigi E-Office & Arsip', views: 1940, uniques: 1410, avg_sec: 238, bounce_rate: 21.2, demo_starts: 412 },
      { path: '/s/hris', title: 'Demo mdigi HRIS & Payroll', views: 1715, uniques: 1255, avg_sec: 226, bounce_rate: 23.5, demo_starts: 368 },
      { path: '/s/toko', title: 'Demo mdigi Toko Umum POS', views: 1580, uniques: 1120, avg_sec: 204, bounce_rate: 26.1, demo_starts: 335 },
      { path: '/s/klinik', title: 'Demo mdigi Klinik & Bidan', views: 1320, uniques: 945, avg_sec: 215, bounce_rate: 24.9, demo_starts: 284 },
      { path: '/s/undangan', title: 'Demo mdigi Undangan Digital', views: 1290, uniques: 980, avg_sec: 178, bounce_rate: 29.3, demo_starts: 276 },
      { path: '/s/apotek', title: 'Demo mdigi Apotek & Batch ED', views: 1140, uniques: 830, avg_sec: 219, bounce_rate: 25.0, demo_starts: 241 },
      { path: '/s/sekolah', title: 'Demo mdigi Sekolah & SPP', views: 1085, uniques: 790, avg_sec: 208, bounce_rate: 27.4, demo_starts: 229 },
      { path: '/s/tokoonline', title: 'Demo mdigi Toko Online UMKM', views: 960, uniques: 715, avg_sec: 185, bounce_rate: 28.6, demo_starts: 198 },
    ];

    const regions = [
      { city: 'Surabaya', province: 'Jawa Timur', visitors: 1284, conversions: 64 },
      { city: 'Jakarta', province: 'DKI Jakarta', visitors: 1192, conversions: 58 },
      { city: 'Bandung', province: 'Jawa Barat', visitors: 846, conversions: 41 },
      { city: 'Kediri', province: 'Jawa Timur', visitors: 694, conversions: 39 },
      { city: 'Yogyakarta', province: 'DI Yogyakarta', visitors: 548, conversions: 28 },
      { city: 'Semarang', province: 'Jawa Tengah', visitors: 492, conversions: 23 },
      { city: 'Medan', province: 'Sumatera Utara', visitors: 384, conversions: 17 },
      { city: 'Makassar', province: 'Sulawesi Selatan', visitors: 318, conversions: 14 },
    ];

    const browsers = [
      { name: 'Chrome Mobile', share: 54.2, sessions: 4120 },
      { name: 'Chrome Desktop', share: 22.8, sessions: 1732 },
      { name: 'Safari iOS', share: 15.1, sessions: 1148 },
      { name: 'Edge / Firefox', share: 7.9, sessions: 601 },
    ];

    const nowTs = Date.now();
    const recent_visits = [
      { id: 'vis-seed-1', ts: new Date(nowTs - 1000 * 60 * 4).toISOString(), path: '/', title: 'Landing Page Utama mdigi.my.id', source: 'organic', device: 'mobile', browser: 'Chrome Mobile', city: 'Surabaya', is_new: true, is_demo: false },
      { id: 'vis-seed-2', ts: new Date(nowTs - 1000 * 60 * 11).toISOString(), path: '/s/eoffice', title: 'Demo mdigi E-Office & Arsip', source: 'whatsapp', device: 'desktop', browser: 'Chrome Desktop', city: 'Jakarta', is_new: true, is_demo: true },
      { id: 'vis-seed-3', ts: new Date(nowTs - 1000 * 60 * 19).toISOString(), path: '/s/toko', title: 'Demo mdigi Toko Umum POS', source: 'referral', device: 'mobile', browser: 'Safari iOS', city: 'Kediri', is_new: false, is_demo: true },
      { id: 'vis-seed-4', ts: new Date(nowTs - 1000 * 60 * 28).toISOString(), path: '/#pilihan-aplikasi', title: 'Katalog 18 Aplikasi Bisnis', source: 'direct', device: 'mobile', browser: 'Chrome Mobile', city: 'Bandung', is_new: true, is_demo: false },
      { id: 'vis-seed-5', ts: new Date(nowTs - 1000 * 60 * 42).toISOString(), path: '/s/hris', title: 'Demo mdigi HRIS & Payroll', source: 'organic', device: 'desktop', browser: 'Chrome Desktop', city: 'Yogyakarta', is_new: true, is_demo: true },
      { id: 'vis-seed-6', ts: new Date(nowTs - 1000 * 60 * 57).toISOString(), path: '/s/klinik', title: 'Demo mdigi Klinik & Bidan', source: 'social', device: 'mobile', browser: 'Chrome Mobile', city: 'Semarang', is_new: false, is_demo: true },
      { id: 'vis-seed-7', ts: new Date(nowTs - 1000 * 60 * 74).toISOString(), path: '/s/undangan', title: 'Demo mdigi Undangan Digital', source: 'whatsapp', device: 'mobile', browser: 'Safari iOS', city: 'Surabaya', is_new: true, is_demo: true },
      { id: 'vis-seed-8', ts: new Date(nowTs - 1000 * 60 * 96).toISOString(), path: '/s/apotek', title: 'Demo mdigi Apotek & Batch ED', source: 'organic', device: 'tablet', browser: 'Safari iOS', city: 'Medan', is_new: true, is_demo: true },
    ];

    return {
      daily,
      pages,
      regions,
      browsers,
      recent_visits,
      updated_at: new Date().toISOString(),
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
            'tenant-bimbel-cerdas',
            'tenant-pondok-tahfidz',
            'tenant-paud-ceria',
            'tenant-kilat-doorsmeer',
            'tenant-barber-raja',
            'tenant-dokter-gadget',
            'tenant-nusantara-rental',
            'tenant-kopi-nusantara',
            'tenant-undangan-raya',
            'tenant-nusantara-corp',
            'tenant-sinergi-office',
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
        // Auto-migrate: sync legacy brand platform_config to mdigi.my.id & backfill new Super Admin platform settings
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
              'app_buyout_prices',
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
            // Ensure all 18 app_prices and app_buyout_prices keys exist
            const all18AppKeys = ['sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel', 'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp', 'rental', 'tokoonline', 'undangan', 'hris', 'eoffice'];
            all18AppKeys.forEach((appKey) => {
              if (pc.app_prices && !(Number(pc.app_prices[appKey]) > 0)) {
                pc.app_prices[appKey] = defaults.app_prices[appKey];
                dirty = true;
              }
              if (pc.app_buyout_prices && !(Number(pc.app_buyout_prices[appKey]) > 0)) {
                pc.app_buyout_prices[appKey] = defaults.app_buyout_prices[appKey];
                dirty = true;
              }
            });
            // One-time migration: sync flat Rp 199.000 buyout price across all 17 apps
            if (!pc._buyout_199k_synced) {
              pc.app_buyout_prices = Object.assign({}, defaults.app_buyout_prices);
              if (Array.isArray(pc.faqs)) {
                pc.faqs.forEach((item) => {
                  if (item && typeof item.a === 'string' && item.a.includes('Rp 950.000')) {
                    item.a = item.a.replace('mulai Rp 950.000 per lisensi aplikasi', 'Rp 199.000 per lisensi untuk semua aplikasi');
                  }
                });
              }
              if (Array.isArray(parsed.standalone_licenses)) {
                parsed.standalone_licenses.forEach((lic) => {
                  if (['wl-apotek-sumber-sehat', 'wl-klinik-harapan', 'wl-kopi-nusantara'].includes(lic.id)) {
                    lic.buyout_price = 199000;
                  }
                });
              }
              pc._buyout_199k_synced = true;
              dirty = true;
            }
            if (!hadAppPrices && Array.isArray(parsed.tenants)) {
              parsed.tenants.forEach((t) => {
                const tiered = defaults.app_prices[t.app_type];
                if (tiered && Number(t.price_monthly) === 29000 && tiered !== 29000) {
                  t.price_monthly = tiered;
                  dirty = true;
                }
              });
            }
            // Backfill newly added verticals into enabled_apps, app_taglines & role_permissions
            ['apotek', 'klinik', 'bengkel', 'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp', 'rental', 'tokoonline', 'undangan', 'hris', 'eoffice'].forEach((appKey) => {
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
              const hasWlFaq = pc.faqs.some((item) => item && typeof item.q === 'string' && /white.?label|beli putus/i.test(item.q));
              if (!hasWlFaq) {
                const wlFaqDefault = BUKAS_CONFIG.faqs.find((item) => /white.?label|beli putus/i.test(item.q));
                if (wlFaqDefault) {
                  pc.faqs.push({ q: wlFaqDefault.q, a: wlFaqDefault.a });
                  dirty = true;
                }
              }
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
        // Auto-migrate: ensure affiliate registration_open, closed_message & separated subscription vs white-label commission keys exist
        if (parsed && parsed.affiliate_settings && typeof parsed.affiliate_settings === 'object') {
          const aset = parsed.affiliate_settings;
          if (typeof aset.registration_open !== 'boolean') {
            aset.registration_open = true;
            dirty = true;
          }
          if (typeof aset.closed_message !== 'string') {
            aset.closed_message = '';
            dirty = true;
          }
          if (!aset.commission_flat_10k_v1) {
            aset.subscription_commission_enabled = true;
            aset.subscription_commission_type = 'flat';
            aset.default_commission_pct = 20;
            aset.subscription_commission_flat = 10000;
            aset.whitelabel_commission_enabled = true;
            aset.whitelabel_commission_type = 'flat';
            aset.whitelabel_commission_flat = 10000;
            aset.whitelabel_commission_pct = 10;
            aset.commission_flat_10k_v1 = true;
            if (Array.isArray(parsed.affiliates)) {
              parsed.affiliates.forEach((a) => {
                if (a && typeof a === 'object') {
                  a.subscription_commission_type = 'flat';
                  a.subscription_commission_flat = 10000;
                  a.commission_pct = 20;
                  a.whitelabel_commission_type = 'flat';
                  a.whitelabel_commission_flat = 10000;
                  a.whitelabel_commission_pct = 10;
                }
              });
            }
            if (Array.isArray(parsed.affiliate_commissions)) {
              const seedCommIds = new Set(['comm-1', 'comm-2', 'comm-3', 'comm-4', 'comm-5', 'comm-6', 'comm-7']);
              parsed.affiliate_commissions.forEach((c) => {
                if (c && seedCommIds.has(c.id)) {
                  c.commission_source = 'subscription';
                  c.commission_type = 'flat';
                  c.commission_pct = 0;
                  c.commission_amount = 10000;
                }
              });
            }
            dirty = true;
          }
          if (typeof aset.subscription_commission_enabled !== 'boolean') {
            aset.subscription_commission_enabled = true;
            dirty = true;
          }
          if (aset.subscription_commission_type !== 'flat' && aset.subscription_commission_type !== 'percent') {
            aset.subscription_commission_type = 'flat';
            dirty = true;
          }
          if (!Number.isFinite(Number(aset.subscription_commission_flat)) || Number(aset.subscription_commission_flat) < 0) {
            aset.subscription_commission_flat = 10000;
            dirty = true;
          }
          if (!Number.isFinite(Number(aset.default_commission_pct)) || Number(aset.default_commission_pct) <= 0) {
            aset.default_commission_pct = 20;
            dirty = true;
          }
          if (typeof aset.whitelabel_commission_enabled !== 'boolean') {
            aset.whitelabel_commission_enabled = true;
            dirty = true;
          }
          if (aset.whitelabel_commission_type !== 'flat' && aset.whitelabel_commission_type !== 'percent') {
            aset.whitelabel_commission_type = 'flat';
            dirty = true;
          }
          if (!Number.isFinite(Number(aset.whitelabel_commission_flat)) || Number(aset.whitelabel_commission_flat) < 0) {
            aset.whitelabel_commission_flat = 10000;
            dirty = true;
          }
          if (!Number.isFinite(Number(aset.whitelabel_commission_pct)) || Number(aset.whitelabel_commission_pct) <= 0) {
            aset.whitelabel_commission_pct = 10;
            dirty = true;
          }
        }
        if (parsed && Array.isArray(parsed.affiliates)) {
          const aset = parsed.affiliate_settings || {};
          const fallbackSubType = aset.subscription_commission_type === 'percent' ? 'percent' : 'flat';
          const fallbackSubFlat = Number.isFinite(Number(aset.subscription_commission_flat))
            ? Math.max(0, Math.round(Number(aset.subscription_commission_flat)))
            : 10000;
          const fallbackSubPct = Number.isFinite(Number(aset.default_commission_pct)) && Number(aset.default_commission_pct) > 0
            ? Math.min(80, Math.max(1, Math.round(Number(aset.default_commission_pct))))
            : 20;
          const fallbackWlType = aset.whitelabel_commission_type === 'percent' ? 'percent' : 'flat';
          const fallbackWlFlat = Number.isFinite(Number(aset.whitelabel_commission_flat))
            ? Math.max(0, Math.round(Number(aset.whitelabel_commission_flat)))
            : 10000;
          const fallbackWlPct = Number.isFinite(Number(aset.whitelabel_commission_pct)) && Number(aset.whitelabel_commission_pct) > 0
            ? Math.min(80, Math.max(1, Math.round(Number(aset.whitelabel_commission_pct))))
            : 10;
          parsed.affiliates.forEach((a) => {
            if (a && typeof a === 'object') {
              if (a.subscription_commission_type !== 'flat' && a.subscription_commission_type !== 'percent') {
                a.subscription_commission_type = fallbackSubType;
                dirty = true;
              }
              if (!Number.isFinite(Number(a.subscription_commission_flat)) || Number(a.subscription_commission_flat) < 0) {
                a.subscription_commission_flat = fallbackSubFlat;
                dirty = true;
              }
              if (!Number.isFinite(Number(a.commission_pct)) || Number(a.commission_pct) <= 0) {
                a.commission_pct = fallbackSubPct;
                dirty = true;
              }
              if (a.whitelabel_commission_type !== 'flat' && a.whitelabel_commission_type !== 'percent') {
                a.whitelabel_commission_type = fallbackWlType;
                dirty = true;
              }
              if (!Number.isFinite(Number(a.whitelabel_commission_flat)) || Number(a.whitelabel_commission_flat) < 0) {
                a.whitelabel_commission_flat = fallbackWlFlat;
                dirty = true;
              }
              if (!Number.isFinite(Number(a.whitelabel_commission_pct)) || Number(a.whitelabel_commission_pct) <= 0) {
                a.whitelabel_commission_pct = fallbackWlPct;
                dirty = true;
              }
            }
          });
        }
        // Auto-migrate: backfill standalone_licenses and platform licenses permission
        if (parsed && !Array.isArray(parsed.standalone_licenses)) {
          parsed.standalone_licenses = createSeedDatabase().standalone_licenses;
          dirty = true;
        }
        if (parsed && parsed.platform_config && parsed.platform_config.role_permissions && parsed.platform_config.role_permissions.platform) {
          const platPerms = parsed.platform_config.role_permissions.platform;
          if (platPerms.owner && platPerms.owner.licenses === undefined) {
            platPerms.owner.licenses = true;
            dirty = true;
          }
          if (platPerms.admin_ops && platPerms.admin_ops.licenses === undefined) {
            platPerms.admin_ops.licenses = false;
            dirty = true;
          }
          if (platPerms.finance && platPerms.finance.licenses === undefined) {
            platPerms.finance.licenses = false;
            dirty = true;
          }
          ['owner', 'admin_ops', 'finance'].forEach((rKey) => {
            if (platPerms[rKey] && platPerms[rKey].visitors === undefined) {
              platPerms[rKey].visitors = true;
              dirty = true;
            }
          });
        }
        // Auto-migrate: backfill modern web_analytics visitor dataset & roll dates forward to today
        if (parsed && (!parsed.web_analytics || !Array.isArray(parsed.web_analytics.daily) || parsed.web_analytics.daily.length === 0)) {
          parsed.web_analytics = createSeedWebAnalytics();
          dirty = true;
        }
        // Auto-migrate: fix legacy 5919BERSIH KILAT LAUNDRY length -> 5920, normalize expired_date/suspended, and finalize static QRIS
        if (parsed && Array.isArray(parsed.tenants)) {
          parsed.tenants.forEach((t) => {
            if (!t || typeof t !== 'object') return;
            if (!t.expired_date) {
              const fallbackExp = t.expiry_date || t.expires_at;
              t.expired_date =
                typeof fallbackExp === 'string' && /^\d{4}-\d{2}-\d{2}/.test(fallbackExp)
                  ? fallbackExp.slice(0, 10)
                  : offsetDateISO(60);
              dirty = true;
            }
            if (typeof t.suspended !== 'boolean') {
              t.suspended = Boolean(t.is_locked);
              dirty = true;
            }
            if (!t.admin_wa && t.settings && t.settings.admin_wa) {
              t.admin_wa = t.settings.admin_wa;
              dirty = true;
            }
            if (t.settings && typeof t.settings === 'object') {
              if (!t.settings.qris_static) {
                t.settings.qris_static = BUKAS_CONFIG.ownerQrisStatic;
                dirty = true;
              } else if (typeof t.settings.qris_static === 'string') {
                if (t.settings.qris_static.includes('5919BERSIH KILAT LAUNDRY')) {
                  const fixedRaw = t.settings.qris_static.replace('5919BERSIH KILAT LAUNDRY', '5920BERSIH KILAT LAUNDRY');
                  const idx63 = fixedRaw.lastIndexOf('6304');
                  const base = idx63 !== -1 ? fixedRaw.slice(0, idx63 + 4) : fixedRaw;
                  t.settings.qris_static = QRISUtil.finalizeStatic(base);
                  dirty = true;
                } else if (t.settings.qris_static.endsWith('6304')) {
                  t.settings.qris_static = QRISUtil.finalizeStatic(t.settings.qris_static);
                  dirty = true;
                }
              }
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
        // Auto-migrate: upgrade legacy FAQ copy to highlight PWA Android/iPhone & active background push notifications
        if (parsed && parsed.platform_config && Array.isArray(parsed.platform_config.faqs)) {
          const faqs = parsed.platform_config.faqs;
          const legacyInstallIdx = faqs.findIndex((f) => f && /menginstal aplikasi berat/i.test(String(f.q || '')));
          if (legacyInstallIdx !== -1) {
            faqs[legacyInstallIdx] = { q: BUKAS_CONFIG.faqs[0].q, a: BUKAS_CONFIG.faqs[0].a };
            dirty = true;
          }
          const hasPushFaq = faqs.some((f) => f && /notifikasi.*ditutup|notifikasi operasional/i.test(String(f.q || '')));
          if (!hasPushFaq) {
            faqs.splice(1, 0, { q: BUKAS_CONFIG.faqs[1].q, a: BUKAS_CONFIG.faqs[1].a });
            dirty = true;
          }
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
      if (partial.app_buyout_prices && typeof partial.app_buyout_prices === 'object') {
        const mergedBuyout = Object.assign(
          {},
          cur.app_buyout_prices || createSeedDatabase().platform_config.app_buyout_prices
        );
        Object.keys(partial.app_buyout_prices).forEach((k) => {
          const val = Number(partial.app_buyout_prices[k]);
          if (Number.isFinite(val) && val >= 50000) {
            mergedBuyout[k] = Math.round(val);
          }
        });
        next.app_buyout_prices = mergedBuyout;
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

    getAppBuyoutPrice(appKey, cfg) {
      return getAppBuyoutPrice(appKey, cfg || this.getPlatformConfig());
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
      if (!matrix || !Object.prototype.hasOwnProperty.call(matrix, roleId)) return false;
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

        const allowedApps = ['sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel', 'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp', 'rental', 'tokoonline', 'undangan', 'hris', 'eoffice'];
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
        const seedDb = createSeedDatabase();
        if (!parsed.platform_config || typeof parsed.platform_config !== 'object') {
          parsed.platform_config = seedDb.platform_config;
        } else {
          const pc = parsed.platform_config;
          const seedPc = seedDb.platform_config;
          const cleanPrices = Object.assign({}, seedPc.app_prices);
          if (pc.app_prices && typeof pc.app_prices === 'object') {
            allowedApps.forEach((k) => {
              const v = Number(pc.app_prices[k]);
              if (Number.isFinite(v) && v >= 1000 && v <= 50000000) {
                cleanPrices[k] = Math.round(v);
              }
            });
          }
          pc.app_prices = cleanPrices;
          const priceVals = Object.values(cleanPrices).filter((v) => Number(v) > 0);
          pc.price_monthly = priceVals.length > 0 ? Math.min.apply(null, priceVals) : seedPc.price_monthly;
          const impYearly = Number(pc.yearly_months);
          pc.yearly_months = Number.isFinite(impYearly) ? Math.min(12, Math.max(6, Math.round(impYearly))) : seedPc.yearly_months;
          const impWarn = Number(pc.warning_days);
          pc.warning_days = Number.isFinite(impWarn) ? Math.min(30, Math.max(1, Math.round(impWarn))) : seedPc.warning_days;
          pc.tax_enabled = pc.tax_enabled !== false;
          const impTax = Number(pc.tax_rate);
          pc.tax_rate = Number.isFinite(impTax) ? Math.min(30, Math.max(0, Math.round(impTax * 100) / 100)) : seedPc.tax_rate;
          if (pc.owner_wa !== undefined) pc.owner_wa = normalizePhone(pc.owner_wa) || seedPc.owner_wa;
          if (pc.owner_qris_static !== undefined) {
            pc.owner_qris_static = QRISUtil.finalizeStatic(String(pc.owner_qris_static || '')) || seedPc.owner_qris_static;
          }
        }
        // Preserve existing platform auth credentials so backup import cannot hijack /admin accounts
        parsed.platform_config.auth = currentPlatformAuth;

        // Normalize & clamp affiliate settings and affiliates list
        const rawAffSet = parsed.affiliate_settings && typeof parsed.affiliate_settings === 'object' ? parsed.affiliate_settings : {};
        const impCommPct = Number(rawAffSet.default_commission_pct);
        const impSubFlat = Number(rawAffSet.subscription_commission_flat);
        const impWlFlat = Number(rawAffSet.whitelabel_commission_flat);
        const impWlPct = Number(rawAffSet.whitelabel_commission_pct);
        const impMinPay = Number(rawAffSet.min_payout);
        parsed.affiliate_settings = {
          subscription_commission_enabled: rawAffSet.subscription_commission_enabled !== false,
          subscription_commission_type: rawAffSet.subscription_commission_type === 'percent' ? 'percent' : 'flat',
          subscription_commission_flat: Number.isFinite(impSubFlat) && impSubFlat >= 0 ? Math.min(100000000, Math.round(impSubFlat)) : 10000,
          default_commission_pct: Number.isFinite(impCommPct) && impCommPct > 0 ? Math.min(80, Math.max(1, Math.round(impCommPct))) : 20,
          commission_mode: rawAffSet.commission_mode === 'first_only' ? 'first_only' : 'recurring',
          whitelabel_commission_enabled: rawAffSet.whitelabel_commission_enabled !== false,
          whitelabel_commission_type: rawAffSet.whitelabel_commission_type === 'percent' ? 'percent' : 'flat',
          whitelabel_commission_flat: Number.isFinite(impWlFlat) && impWlFlat >= 0 ? Math.min(100000000, Math.round(impWlFlat)) : 10000,
          whitelabel_commission_pct: Number.isFinite(impWlPct) && impWlPct > 0 ? Math.min(80, Math.max(1, Math.round(impWlPct))) : 10,
          min_payout: Number.isFinite(impMinPay) && impMinPay >= 0 ? Math.min(100000000, Math.round(impMinPay)) : 50000,
          registration_open: rawAffSet.registration_open !== false,
          closed_message: String(rawAffSet.closed_message || '').trim().slice(0, 240),
          commission_flat_10k_v1: true,
        };
        if (Array.isArray(parsed.affiliates)) {
          const defSubType = parsed.affiliate_settings.subscription_commission_type;
          const defSubFlat = parsed.affiliate_settings.subscription_commission_flat;
          const defSubPct = parsed.affiliate_settings.default_commission_pct;
          const defWlType = parsed.affiliate_settings.whitelabel_commission_type;
          const defWlFlat = parsed.affiliate_settings.whitelabel_commission_flat;
          const defWlPct = parsed.affiliate_settings.whitelabel_commission_pct;
          parsed.affiliates = parsed.affiliates
            .filter((a) => a && typeof a === 'object' && a.name && a.code)
            .map((a, idx) => {
              const pct = Number(a.commission_pct);
              const subFlat = Number(a.subscription_commission_flat);
              const wlFlat = Number(a.whitelabel_commission_flat);
              const wlPct = Number(a.whitelabel_commission_pct);
              return {
                id: String(a.id || 'aff-imp-' + idx).slice(0, 64),
                name: String(a.name || '').trim().slice(0, 120),
                code: String(a.code || '')
                  .toUpperCase()
                  .replace(/[^A-Z0-9]+/g, '')
                  .slice(0, 14) || 'MITRA' + idx,
                wa: normalizePhone(a.wa || ''),
                bank: String(a.bank || 'Belum diisi').trim().slice(0, 160),
                subscription_commission_type: a.subscription_commission_type === 'percent' ? 'percent' : a.subscription_commission_type === 'flat' ? 'flat' : defSubType,
                subscription_commission_flat: Number.isFinite(subFlat) && subFlat >= 0 ? Math.min(100000000, Math.round(subFlat)) : defSubFlat,
                commission_pct: Number.isFinite(pct) && pct > 0 ? Math.min(80, Math.max(1, Math.round(pct))) : defSubPct,
                whitelabel_commission_type: a.whitelabel_commission_type === 'percent' ? 'percent' : a.whitelabel_commission_type === 'flat' ? 'flat' : defWlType,
                whitelabel_commission_flat: Number.isFinite(wlFlat) && wlFlat >= 0 ? Math.min(100000000, Math.round(wlFlat)) : defWlFlat,
                whitelabel_commission_pct: Number.isFinite(wlPct) && wlPct > 0 ? Math.min(80, Math.max(1, Math.round(wlPct))) : defWlPct,
                status: a.status === 'inactive' ? 'inactive' : 'active',
                clicks: Number.isFinite(Number(a.clicks)) && Number(a.clicks) >= 0 ? Math.round(Number(a.clicks)) : 0,
                joined_at: String(a.joined_at || todayISO()).slice(0, 24),
                note: String(a.note || '').trim().slice(0, 200),
              };
            });
        }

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
      let beforeTenant = null;
      try {
        beforeTenant = JSON.parse(JSON.stringify(db.tenants[idx]));
      } catch (e) {}
      updaterFn(db.tenants[idx]);
      this._write(db);
      try {
        if (global.AppNotifications && typeof global.AppNotifications.handleTenantUpdate === 'function') {
          global.AppNotifications.handleTenantUpdate(beforeTenant, db.tenants[idx]);
        }
      } catch (e) {}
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
      } else if (app_type === 'bimbel') {
        appData = {
          packages: [
            { id: 'pkg-init-1', name: 'Paket 8x Pertemuan Reguler', program: 'Umum', sessions: 8, price: 400000 },
            { id: 'pkg-init-2', name: 'Paket 12x Intensif', program: 'Intensif', sessions: 12, price: 650000 },
          ],
          students: [
            { id: 'bstu-init-1', name: 'Siswa Contoh Pertama', level: 'SMP Kelas 8', program: 'Umum', package_name: 'Paket 8x Pertemuan Reguler', quota_total: 8, quota_remaining: 8, parent_name: 'Orang Tua Siswa', parent_wa: admin_wa || '6281200000001' },
          ],
          tutors: [
            { id: 'tut-init-1', name: 'Tentor Utama', subject: 'Matematika & IPA', rate_per_session: 50000, wa: admin_wa || '6281200000001' },
          ],
          sessions: [],
          payments: [],
          tutor_payouts: [],
        };
      } else if (app_type === 'pesantren') {
        appData = {
          santri: [
            { id: 'snt-init-1', nis: 'SNT-01', name: 'Santri Contoh Pertama', kamar: 'Asrama 1', halaqah: 'Ust. Pembimbing', current_juz: 1, wali: 'Wali Santri', wa: admin_wa || '6281200000001' },
          ],
          bills: [
            { id: 'pb-init-1', santri_id: 'snt-init-1', title: 'Syahriah Bulan ' + currentMonthISO(), kind: 'Syahriah Bulanan', amount: 750000, status: 'belum', paid_at: null, method: null, receipt_no: null },
          ],
          tahfidz: [],
          wallet_tx: [],
          permits: [],
        };
      } else if (app_type === 'paud') {
        appData = {
          pickup_cutoff: '17:00',
          late_fee_per_hour: 25000,
          children: [
            { id: 'ch-init-1', name: 'Anak Contoh Pertama', group: 'Playgroup / KB', age: '3 Tahun', parent_name: 'Orang Tua Anak', parent_wa: admin_wa || '6281200000001', authorized_pickups: 'Orang Tua Anak', allergies: 'Tidak ada', monthly_fee: 850000 },
          ],
          daily_logs: [],
          pickups: [],
          bills: [
            { id: 'db-init-1', child_id: 'ch-init-1', title: 'SPP PAUD Bulan ' + currentMonthISO(), kind: 'SPP Bulanan', amount: 850000, status: 'belum', paid_at: null, method: null, receipt_no: null },
          ],
        };
      } else if (app_type === 'cucimobil') {
        appData = {
          loyalty_target: 5,
          washers: [
            { id: 'wsh-init-1', name: 'Pencuci 1', role: 'Tim Hidrolik', commission_type: 'percent', commission_value: 25 },
          ],
          services: [
            { id: 'cws-init-1', name: 'Cuci Steam Motor', size: 'Motor', price: 20000, is_addon: false, desc: 'Cuci salju + semir ban' },
            { id: 'cws-init-2', name: 'Cuci Hidrolik Mobil MPV', size: 'MPV / Medium', price: 55000, is_addon: false, desc: 'Bodi + kolong + vakum' },
            { id: 'cws-init-3', name: 'Add-On Waxing Body', size: 'Semua', price: 40000, is_addon: true, desc: 'Kilap daun talas' },
          ],
          members: [],
          orders: [],
          commission_payouts: [],
        };
      } else if (app_type === 'barbershop') {
        appData = {
          capsters: [
            { id: 'cap-init-1', name: 'Capster Utama', specialty: 'Fade & Classic Cut', service_comm_pct: 40, product_comm_pct: 10 },
          ],
          services: [
            { id: 'bsv-init-1', name: 'Gentlemen Cut + Wash', category: 'Haircut', duration: '45 mnt', price: 50000 },
            { id: 'bsv-init-2', name: 'Beard Trim & Shave', category: 'Grooming', duration: '25 mnt', price: 25000 },
          ],
          products: [
            { id: 'bpr-init-1', name: 'Waterbased Pomade 100g', cost: 35000, price: 65000, stock: 10 },
          ],
          bookings: [],
          customers: [],
          transactions: [],
        };
      } else if (app_type === 'servishp') {
        appData = {
          technicians: [
            { id: 'tech-init-1', name: 'Teknisi Utama', specialty: 'Smartphone & Laptop', comm_pct: 25 },
          ],
          parts: [
            { id: 'prt-init-1', sku: 'LCD-001', name: 'LCD Replacement Standar', cost: 250000, price: 450000, stock: 5 },
            { id: 'prt-init-2', sku: 'BAT-001', name: 'Baterai Original OEM', cost: 120000, price: 225000, stock: 8 },
          ],
          tickets: [],
        };
      } else if (app_type === 'rental') {
        appData = {
          units: [
            { id: 'unt-init-1', code: 'UNIT-01', name: 'Unit Sewa Contoh 1', category: 'Mobil', daily_rate: 350000, late_fee_per_hour: 35000, default_deposit: 300000, status: 'Tersedia' },
          ],
          rentals: [],
        };
      } else if (app_type === 'tokoonline') {
        appData = {
          store_config: {
            tagline: 'Belanja langsung dari UMKM lokal — fresh, asli & kirim cepat',
            open_hours: '08:00 – 21:00 WIB',
            free_shipping_min: 150000,
            local_courier_fee: 10000,
            expedition_fee: 18000,
            allow_cod: true,
          },
          media_config: {
            max_width: 800,
            webp_quality: 0.75,
            target_max_kb: 60,
            quota_kb: 2048,
            r2_public_base_url: '',
            r2_upload_worker_url: '',
            static_catalog_mode: true,
          },
          products: [
            {
              id: 'to-init-1',
              sku: 'SKU-001',
              name: 'Produk Unggulan Pertama',
              category: 'Kopi & Minuman',
              cost: 30000,
              price: 55000,
              compare_price: 65000,
              stock: 25,
              weight_gram: 250,
              variants: ['Original', 'Varian Spesial'],
              description: 'Produk contoh siap jual di etalase toko online Anda. Edit atau ganti foto WebP kapan saja.',
              image: BUKAS_CONFIG.images.prdKopiGayo,
              active: true,
            },
          ],
          orders: [],
        };
      } else if (app_type === 'undangan') {
        const cleanName = String(name || 'Undangan & Event').trim();
        appData = {
          event_config: {
            mode: 'wedding',
            theme: 'royal-ivory',
            title: cleanName,
            subtitle: 'Dengan memohon rahmat dan ridho Tuhan YME, kami mengundang Bapak/Ibu/Saudara/i:',
            event_date: offsetDateISO(14),
            start_time: '09:00',
            end_time: '14:00',
            timezone: 'WIB',
            venue_name: 'Gedung / Ballroom Utama',
            venue_address: 'Alamat acara (ubah di Editor Acara)',
            maps_url: 'https://maps.google.com/',
            dresscode: 'Batik / Formal Elegan',
            cover_image: BUKAS_CONFIG.images.undanganWedding,
            groom_name: 'Mempelai Pria',
            groom_short: 'Pria',
            groom_parents: 'Putra dari Bpk. ... & Ibu ...',
            bride_name: 'Mempelai Wanita',
            bride_short: 'Wanita',
            bride_parents: 'Putri dari Bpk. ... & Ibu ...',
            instansi_name: cleanName.toUpperCase(),
            instansi_unit: 'PANITIA PENYELENGGARA ACARA RESMI',
            instansi_address: 'Alamat Instansi',
            letter_no: '005 / 001 / UND / 2026',
            letter_nature: 'Penting / Resmi',
            letter_attachment: '-',
            letter_subject: 'Undangan Resmi ' + cleanName,
            signer_role: 'Ketua Panitia / Pimpinan',
            signer_name: 'Nama Pejabat Penandatangan',
            signer_nip: '',
            sessions: [
              { id: 'ses-init-1', title: 'Sesi Utama Acara', date: offsetDateISO(14), time: '09:00 – 13:00 WIB', location: 'Gedung Utama' },
            ],
            stories: [],
            gift_enabled: true,
            gift_accounts: [],
            gift_address: '',
          },
          gallery: [
            { id: 'gal-init-1', caption: 'Sampul Acara', url: BUKAS_CONFIG.images.undanganWedding },
          ],
          guests: [
            { id: 'g-init-1', name: 'Bpk. Tamu Kehormatan & Ibu', org: 'Tamu VIP', wa: '', category: 'VIP', table_no: 'VIP-01', ticket_code: 'UND-101', rsvp_status: 'Hadir', pax: 2, checked_in: false, checkin_time: '', souvenir_taken: false },
          ],
          wishes: [],
          media_config: { max_kb: 60, max_width: 800, r2_public_url: '' },
        };
      } else if (app_type === 'hris') {
        appData = {
          hris_config: {
            office_name: String(name || 'Kantor Pusat').trim(),
            office_lat: -6.2088,
            office_lng: 106.8456,
            geofence_radius_m: 150,
            work_days_per_month: 22,
            late_tolerance_min: 10,
            late_penalty_per_min: 1000,
            overtime_mode: 'pp35',
            overtime_flat_rate: 35000,
            bpjs_kes_enabled: true,
            bpjs_tk_enabled: true,
            pph21_enabled: true,
            default_annual_leave: 12,
          },
          hris_shifts: [
            { id: 'sh-reg', name: 'Shift Reguler (Office)', start_time: '08:00', end_time: '17:00', break_min: 60 },
            { id: 'sh-pagi', name: 'Shift Pagi Operasional', start_time: '07:00', end_time: '15:00', break_min: 60 },
          ],
          hris_employees: [
            { id: 'emp-init-1', nik: 'EMP-001', name: 'Admin HRD Contoh', position: 'HR & Finance', division: 'HR & GA', contract_type: 'PKWTT', join_date: todayISO(), contract_end: '', shift_id: 'sh-reg', base_salary: 6500000, fixed_allowance: 1000000, meal_transport_daily: 40000, ptkp: 'TK/0', annual_leave_balance: 12, phone: admin_wa || '', bank_account: '', bpjs_kes_active: true, bpjs_tk_active: true, status: 'Aktif' },
          ],
          hris_attendance: [],
          hris_leaves: [],
          hris_payrolls: [],
        };
      } else if (app_type === 'eoffice') {
        const cleanCode = String(name || 'EO').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3) || 'EO';
        appData = {
          eoffice_config: {
            org_code: cleanCode,
            city: 'Jakarta',
            signer_name: 'Pimpinan / Direktur',
            signer_title: 'Direktur Utama',
            signer_nip: '',
            letterhead_sub: 'Tata Usaha, Persuratan Dinas & Arsip Digital',
            units: ['Direksi / Pimpinan', 'Sekretariat & Tata Usaha', 'Divisi Keuangan', 'Divisi HRD & Umum', 'Divisi Operasional', 'Divisi Pemasaran'],
          },
          eoffice_classifications: [
            { code: '000', name: 'Umum & Kesekretariatan', retention_years: 2 },
            { code: '100', name: 'Legalitas, Akta & Perizinan', retention_years: 10 },
            { code: '200', name: 'SDM & Kepegawaian', retention_years: 5 },
            { code: '300', name: 'Keuangan, Pajak & Audit', retention_years: 10 },
            { code: '400', name: 'Operasional, Proyek & Pengadaan', retention_years: 5 },
            { code: '500', name: 'Perjanjian, MoU & Kerja Sama', retention_years: 5 },
          ],
          eoffice_incoming: [],
          eoffice_outgoing: [],
          eoffice_dispositions: [],
          eoffice_archives: [],
          eoffice_minutes: [],
          eoffice_memos: [],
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

      // Catat komisi affiliate langganan otomatis saat closing tenant baru (terpisah dari komisi lisensi White-Label)
      if (aff && aff.status === 'active') {
        const isYear = days >= 365;
        const saleAmount = isYear ? globalMonthly * yearlyMonths : globalMonthly;
        const calc = this.calculateAffiliateCommission('subscription', aff, saleAmount, db.affiliate_settings);
        if (calc.enabled && calc.amount > 0) {
          if (!Array.isArray(db.affiliate_commissions)) db.affiliate_commissions = [];
          db.affiliate_commissions.unshift({
            id: 'comm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
            affiliate_id: aff.id,
            tenant_id: newTenant.id,
            tenant_name: newTenant.name,
            app_type: newTenant.app_type,
            event_type: isYear ? 'Closing Langganan (1 Tahun)' : 'Closing Langganan (1 Bulan)',
            commission_source: 'subscription',
            commission_type: calc.type,
            sale_amount: saleAmount,
            commission_pct: calc.type === 'percent' ? calc.pct : 0,
            commission_amount: calc.amount,
            status: 'pending',
            created_at: todayISO(),
            paid_at: null,
            payout_ref: '',
          });
        }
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

      // Catat komisi recurring affiliate langganan otomatis jika komisi langganan & mode recurring aktif
      const affSettings = db.affiliate_settings || {};
      const yearlyMonths = Number((db.platform_config || {}).yearly_months) || 10;
      if (
        tenant.referred_by &&
        affSettings.subscription_commission_enabled !== false &&
        (affSettings.commission_mode || 'recurring') === 'recurring'
      ) {
        const aff = (db.affiliates || []).find((a) => a.id === tenant.referred_by && a.status === 'active');
        if (aff) {
          const isYear = addDays >= 365;
          const monthlyPrice = Number(tenant.price_monthly) || getAppPrice(tenant.app_type, db.platform_config);
          const saleAmount = isYear ? monthlyPrice * yearlyMonths : monthlyPrice;
          const calc = this.calculateAffiliateCommission('subscription', aff, saleAmount, affSettings);
          if (calc.enabled && calc.amount > 0) {
            if (!Array.isArray(db.affiliate_commissions)) db.affiliate_commissions = [];
            db.affiliate_commissions.unshift({
              id: 'comm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
              affiliate_id: aff.id,
              tenant_id: tenant.id,
              tenant_name: tenant.name,
              app_type: tenant.app_type,
              event_type: isYear ? 'Perpanjangan Langganan +1 Tahun' : 'Perpanjangan Langganan +30 Hari',
              commission_source: 'subscription',
              commission_type: calc.type,
              sale_amount: saleAmount,
              commission_pct: calc.type === 'percent' ? calc.pct : 0,
              commission_amount: calc.amount,
              status: 'pending',
              created_at: todayISO(),
              paid_at: null,
              payout_ref: '',
            });
          }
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
    calculateAffiliateCommission(kind, aff, saleAmount, settingsOverride) {
      const s = settingsOverride && typeof settingsOverride === 'object' ? settingsOverride : this.getAffiliateSettings();
      const sale = Math.max(0, Number(saleAmount) || 0);
      if (kind === 'whitelabel') {
        const enabled = s.whitelabel_commission_enabled !== false;
        const type =
          aff && (aff.whitelabel_commission_type === 'percent' || aff.whitelabel_commission_type === 'flat')
            ? aff.whitelabel_commission_type
            : s.whitelabel_commission_type === 'percent'
              ? 'percent'
              : 'flat';
        const settingsFlat = Number.isFinite(Number(s.whitelabel_commission_flat)) && Number(s.whitelabel_commission_flat) >= 0
          ? Math.round(Number(s.whitelabel_commission_flat))
          : 10000;
        const flat =
          aff && Number.isFinite(Number(aff.whitelabel_commission_flat)) && Number(aff.whitelabel_commission_flat) >= 0
            ? Math.round(Number(aff.whitelabel_commission_flat))
            : settingsFlat;
        const settingsPct = Number.isFinite(Number(s.whitelabel_commission_pct)) && Number(s.whitelabel_commission_pct) > 0
          ? Math.min(80, Math.max(1, Math.round(Number(s.whitelabel_commission_pct))))
          : 10;
        const pct =
          aff && Number.isFinite(Number(aff.whitelabel_commission_pct)) && Number(aff.whitelabel_commission_pct) > 0
            ? Math.min(80, Math.max(1, Math.round(Number(aff.whitelabel_commission_pct))))
            : settingsPct;
        const amount = !enabled ? 0 : type === 'percent' ? Math.round((sale * pct) / 100) : flat;
        return {
          enabled,
          source: 'whitelabel',
          type,
          flat,
          pct,
          amount,
          label: !enabled ? 'Nonaktif' : type === 'percent' ? `${pct}% / lisensi` : `${formatRp(flat)} / lisensi`,
        };
      }
      // Default: 'subscription' (Langganan Aplikasi SaaS)
      const enabled = s.subscription_commission_enabled !== false;
      const type =
        aff && (aff.subscription_commission_type === 'percent' || aff.subscription_commission_type === 'flat')
          ? aff.subscription_commission_type
          : s.subscription_commission_type === 'percent'
            ? 'percent'
            : 'flat';
      const settingsFlat = Number.isFinite(Number(s.subscription_commission_flat)) && Number(s.subscription_commission_flat) >= 0
        ? Math.round(Number(s.subscription_commission_flat))
        : 10000;
      const flat =
        aff && Number.isFinite(Number(aff.subscription_commission_flat)) && Number(aff.subscription_commission_flat) >= 0
          ? Math.round(Number(aff.subscription_commission_flat))
          : settingsFlat;
      const settingsPct = Number.isFinite(Number(s.default_commission_pct)) && Number(s.default_commission_pct) > 0
        ? Math.min(80, Math.max(1, Math.round(Number(s.default_commission_pct))))
        : 20;
      const pct =
        aff && Number.isFinite(Number(aff.commission_pct)) && Number(aff.commission_pct) > 0
          ? Math.min(80, Math.max(1, Math.round(Number(aff.commission_pct))))
          : settingsPct;
      const amount = !enabled ? 0 : type === 'percent' ? Math.round((sale * pct) / 100) : flat;
      return {
        enabled,
        source: 'subscription',
        type,
        flat,
        pct,
        amount,
        label: !enabled ? 'Nonaktif' : type === 'percent' ? `${pct}% / langganan` : `${formatRp(flat)} / transaksi`,
      };
    },

    getAffiliateSettings() {
      const db = this._read();
      const s = db.affiliate_settings && typeof db.affiliate_settings === 'object' ? db.affiliate_settings : {};
      const subFlat = Number(s.subscription_commission_flat);
      const subPct = Number(s.default_commission_pct);
      const wlFlat = Number(s.whitelabel_commission_flat);
      const wlPct = Number(s.whitelabel_commission_pct);
      return {
        subscription_commission_enabled: s.subscription_commission_enabled !== false,
        subscription_commission_type: s.subscription_commission_type === 'percent' ? 'percent' : 'flat',
        subscription_commission_flat: Number.isFinite(subFlat) && subFlat >= 0 ? Math.min(100000000, Math.round(subFlat)) : 10000,
        default_commission_pct: Number.isFinite(subPct) && subPct > 0 ? Math.min(80, Math.max(1, Math.round(subPct))) : 20,
        commission_mode: s.commission_mode === 'first_only' ? 'first_only' : 'recurring',
        whitelabel_commission_enabled: s.whitelabel_commission_enabled !== false,
        whitelabel_commission_type: s.whitelabel_commission_type === 'percent' ? 'percent' : 'flat',
        whitelabel_commission_flat: Number.isFinite(wlFlat) && wlFlat >= 0 ? Math.min(100000000, Math.round(wlFlat)) : 10000,
        whitelabel_commission_pct: Number.isFinite(wlPct) && wlPct > 0 ? Math.min(80, Math.max(1, Math.round(wlPct))) : 10,
        min_payout: Number.isFinite(Number(s.min_payout)) && Number(s.min_payout) >= 0 ? Math.round(Number(s.min_payout)) : 50000,
        registration_open: s.registration_open !== false,
        closed_message: String(s.closed_message || '').trim(),
        commission_flat_10k_v1: true,
      };
    },

    updateAffiliateSettings(partial) {
      const db = this._read();
      const cur = this.getAffiliateSettings();
      const p = partial && typeof partial === 'object' ? partial : {};
      const next = Object.assign({}, cur);
      if (p.subscription_commission_enabled !== undefined) {
        next.subscription_commission_enabled = Boolean(p.subscription_commission_enabled);
      }
      if (p.subscription_commission_type !== undefined) {
        next.subscription_commission_type = p.subscription_commission_type === 'percent' ? 'percent' : 'flat';
      }
      if (p.default_commission_pct !== undefined) {
        const pct = Number(p.default_commission_pct);
        next.default_commission_pct = Number.isFinite(pct) && pct > 0 ? Math.min(80, Math.max(1, Math.round(pct))) : cur.default_commission_pct;
      }
      if (p.subscription_commission_flat !== undefined) {
        const subFlat = Number(p.subscription_commission_flat);
        next.subscription_commission_flat = Number.isFinite(subFlat) && subFlat >= 0 ? Math.min(100000000, Math.round(subFlat)) : cur.subscription_commission_flat;
      }
      if (p.commission_mode !== undefined) {
        next.commission_mode = p.commission_mode === 'first_only' ? 'first_only' : 'recurring';
      }
      if (p.whitelabel_commission_enabled !== undefined) {
        next.whitelabel_commission_enabled = Boolean(p.whitelabel_commission_enabled);
      }
      if (p.whitelabel_commission_type !== undefined) {
        next.whitelabel_commission_type = p.whitelabel_commission_type === 'percent' ? 'percent' : 'flat';
      }
      if (p.whitelabel_commission_flat !== undefined) {
        const wlFlat = Number(p.whitelabel_commission_flat);
        next.whitelabel_commission_flat = Number.isFinite(wlFlat) && wlFlat >= 0 ? Math.min(100000000, Math.round(wlFlat)) : cur.whitelabel_commission_flat;
      }
      if (p.whitelabel_commission_pct !== undefined) {
        const wlPct = Number(p.whitelabel_commission_pct);
        next.whitelabel_commission_pct = Number.isFinite(wlPct) && wlPct > 0 ? Math.min(80, Math.max(1, Math.round(wlPct))) : cur.whitelabel_commission_pct;
      }
      if (p.min_payout !== undefined) {
        const mp = Number(p.min_payout);
        next.min_payout = Number.isFinite(mp) && mp >= 0 ? Math.min(100000000, Math.round(mp)) : cur.min_payout;
      }
      if (p.registration_open !== undefined) {
        next.registration_open = Boolean(p.registration_open);
      }
      if (p.closed_message !== undefined) {
        next.closed_message = String(p.closed_message || '').trim().slice(0, 240);
      }
      next.commission_flat_10k_v1 = true;
      db.affiliate_settings = next;
      if (p.sync_scope === 'subscription' && Array.isArray(db.affiliates)) {
        db.affiliates.forEach((a) => {
          if (a && typeof a === 'object') {
            a.subscription_commission_type = next.subscription_commission_type;
            a.subscription_commission_flat = next.subscription_commission_flat;
            a.commission_pct = next.default_commission_pct;
          }
        });
      } else if (p.sync_scope === 'whitelabel' && Array.isArray(db.affiliates)) {
        db.affiliates.forEach((a) => {
          if (a && typeof a === 'object') {
            a.whitelabel_commission_type = next.whitelabel_commission_type;
            a.whitelabel_commission_flat = next.whitelabel_commission_flat;
            a.whitelabel_commission_pct = next.whitelabel_commission_pct;
          }
        });
      }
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

    createAffiliate({
      name,
      code,
      wa,
      bank,
      subscription_commission_type,
      subscription_commission_flat,
      commission_pct,
      whitelabel_commission_type,
      whitelabel_commission_flat,
      whitelabel_commission_pct,
      note,
    }) {
      const db = this._read();
      if (!Array.isArray(db.affiliates)) db.affiliates = [];
      const aset = this.getAffiliateSettings();
      const parsedSubFlat = Number(subscription_commission_flat);
      const parsedSubPct = Number(commission_pct);
      const parsedWlFlat = Number(whitelabel_commission_flat);
      const parsedWlPct = Number(whitelabel_commission_pct);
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
        subscription_commission_type:
          subscription_commission_type === 'percent'
            ? 'percent'
            : subscription_commission_type === 'flat'
              ? 'flat'
              : aset.subscription_commission_type,
        subscription_commission_flat:
          Number.isFinite(parsedSubFlat) && parsedSubFlat >= 0
            ? Math.min(100000000, Math.round(parsedSubFlat))
            : aset.subscription_commission_flat,
        commission_pct:
          Number.isFinite(parsedSubPct) && parsedSubPct > 0
            ? Math.min(80, Math.max(1, Math.round(parsedSubPct)))
            : aset.default_commission_pct,
        whitelabel_commission_type:
          whitelabel_commission_type === 'percent'
            ? 'percent'
            : whitelabel_commission_type === 'flat'
              ? 'flat'
              : aset.whitelabel_commission_type,
        whitelabel_commission_flat:
          Number.isFinite(parsedWlFlat) && parsedWlFlat >= 0
            ? Math.min(100000000, Math.round(parsedWlFlat))
            : aset.whitelabel_commission_flat,
        whitelabel_commission_pct:
          Number.isFinite(parsedWlPct) && parsedWlPct > 0
            ? Math.min(80, Math.max(1, Math.round(parsedWlPct)))
            : aset.whitelabel_commission_pct,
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
      if (partial.subscription_commission_type !== undefined) {
        cur.subscription_commission_type = partial.subscription_commission_type === 'percent' ? 'percent' : 'flat';
      }
      if (partial.commission_pct !== undefined) {
        const pct = Number(partial.commission_pct);
        if (Number.isFinite(pct) && pct > 0) {
          cur.commission_pct = Math.min(80, Math.max(1, Math.round(pct)));
        }
      }
      if (partial.subscription_commission_flat !== undefined) {
        const subFlat = Number(partial.subscription_commission_flat);
        if (Number.isFinite(subFlat) && subFlat >= 0) {
          cur.subscription_commission_flat = Math.min(100000000, Math.round(subFlat));
        }
      }
      if (partial.whitelabel_commission_type !== undefined) {
        cur.whitelabel_commission_type = partial.whitelabel_commission_type === 'percent' ? 'percent' : 'flat';
      }
      if (partial.whitelabel_commission_flat !== undefined) {
        const wlFlat = Number(partial.whitelabel_commission_flat);
        if (Number.isFinite(wlFlat) && wlFlat >= 0) {
          cur.whitelabel_commission_flat = Math.min(100000000, Math.round(wlFlat));
        }
      }
      if (partial.whitelabel_commission_pct !== undefined) {
        const wlPct = Number(partial.whitelabel_commission_pct);
        if (Number.isFinite(wlPct) && wlPct > 0) {
          cur.whitelabel_commission_pct = Math.min(80, Math.max(1, Math.round(wlPct)));
        }
      }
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

    getStandaloneLicenses() {
      const db = this._read();
      return Array.isArray(db.standalone_licenses) ? db.standalone_licenses : [];
    },

    getStandaloneLicense(idOrLicenseId) {
      const target = String(idOrLicenseId || '').trim();
      if (!target) return null;
      return (
        this.getStandaloneLicenses().find((l) => l.id === target || l.license_id === target) || null
      );
    },

    saveStandaloneLicense(record) {
      if (!record || typeof record !== 'object') return null;
      const db = this._read();
      if (!Array.isArray(db.standalone_licenses)) db.standalone_licenses = [];
      const clean = sanitizePlainObject(record);
      // Defense-in-depth: never allow private key material into the shared app database
      delete clean.privateJwk;
      delete clean.private_jwk;
      if (clean.public_jwk && typeof clean.public_jwk === 'object') {
        const pub = sanitizePlainObject(clean.public_jwk);
        delete pub.d;
        clean.public_jwk = pub;
      }
      if ('logo_url' in clean) {
        clean.logo_url = sanitizeLogoUrl(clean.logo_url);
      }

      // Resolve affiliate referral if provided (by affiliate id or referral code)
      const refInput = String(clean.referred_by || clean.referred_code || '').trim();
      const refAff = refInput
        ? (db.affiliates || []).find((a) => a.id === refInput || String(a.code || '').toUpperCase() === refInput.toUpperCase())
        : null;
      if (refAff) {
        clean.referred_by = refAff.id;
        clean.referred_code = refAff.code;
      } else if ('referred_by' in clean && !clean.referred_by) {
        clean.referred_by = null;
        clean.referred_code = '';
      }

      if (!clean.id) {
        clean.id = clean.license_id || 'lic-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      }

      const idx = db.standalone_licenses.findIndex(
        (l) => (clean.id && l.id === clean.id) || (clean.license_id && l.license_id === clean.license_id)
      );
      let saved;
      if (idx === -1) {
        db.standalone_licenses.unshift(clean);
        saved = db.standalone_licenses[0];
      } else {
        db.standalone_licenses[idx] = Object.assign({}, db.standalone_licenses[idx], clean);
        saved = db.standalone_licenses[idx];
      }

      // Auto-record white-label license affiliate commission (terpisah dari komisi langganan SaaS) once when license is active
      if (saved && saved.status === 'active' && saved.referred_by) {
        const aff = (db.affiliates || []).find((a) => a.id === saved.referred_by && a.status === 'active');
        if (!Array.isArray(db.affiliate_commissions)) db.affiliate_commissions = [];
        const alreadyRecorded =
          Boolean(saved.affiliate_commission_recorded) ||
          db.affiliate_commissions.some(
            (c) =>
              c &&
              c.license_id &&
              ((saved.id && c.license_id === saved.id) || (saved.license_id && c.license_id === saved.license_id))
          );
        if (aff && !alreadyRecorded) {
          const saleAmount = Number(saved.buyout_price) || 0;
          const calc = this.calculateAffiliateCommission('whitelabel', aff, saleAmount, db.affiliate_settings);
          if (calc.enabled && calc.amount > 0) {
            db.affiliate_commissions.unshift({
              id: 'comm-wl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
              affiliate_id: aff.id,
              tenant_id: saved.source_tenant_id || null,
              license_id: saved.id,
              tenant_name: `${saved.brand_name || saved.buyer_name || 'Klien White-Label'} (${saved.license_id || saved.domain})`,
              app_type: saved.app_type,
              event_type:
                calc.type === 'percent'
                  ? `Penjualan Lisensi White-Label (${calc.pct}%)`
                  : 'Penjualan Lisensi White-Label (Flat/Lisensi)',
              commission_source: 'whitelabel',
              commission_type: calc.type,
              sale_amount: saleAmount,
              commission_pct: calc.type === 'percent' ? calc.pct : 0,
              commission_amount: calc.amount,
              status: 'pending',
              created_at: todayISO(),
              paid_at: null,
              payout_ref: '',
            });
            saved.affiliate_commission_recorded = true;
            saved.affiliate_commission_amount = calc.amount;
          }
        }
      }

      this._write(db);
      return saved;
    },

    deleteStandaloneLicense(id) {
      const db = this._read();
      if (!Array.isArray(db.standalone_licenses)) return false;
      const before = db.standalone_licenses.length;
      db.standalone_licenses = db.standalone_licenses.filter((l) => l.id !== id && l.license_id !== id);
      if (db.standalone_licenses.length !== before) {
        this._write(db);
        return true;
      }
      return false;
    },

    /* ---- Modern Web Visitor Analytics Store & Live Auto-Tracker ---- */
    getWebAnalytics() {
      const db = this._read();
      if (!db.web_analytics || !Array.isArray(db.web_analytics.daily)) {
        db.web_analytics = createSeedWebAnalytics();
        this._write(db);
      }
      // Ensure today's bucket exists even if cached data is from an earlier day
      const today = todayISO();
      const wa = db.web_analytics;
      if (!wa.daily.some((d) => d && d.date === today)) {
        const last = wa.daily[wa.daily.length - 1] || {
          visitors: 195,
          sessions: 235,
          pageviews: 740,
          demo_clicks: 44,
          conversions: 6,
          bounces: 74,
          avg_duration_sec: 168,
        };
        const v = Math.max(40, Math.round(last.visitors * 0.45));
        const s = Math.max(45, Math.round(v * 1.18));
        const p = Math.max(120, Math.round(s * 3.1));
        wa.daily.push({
          date: today,
          visitors: v,
          sessions: s,
          pageviews: p,
          demo_clicks: Math.max(5, Math.round(v * 0.22)),
          conversions: Math.max(1, Math.round(v * 0.03)),
          bounces: Math.round(s * 0.32),
          avg_duration_sec: last.avg_duration_sec || 168,
          sources: {
            organic: Math.round(v * 0.41),
            whatsapp: Math.round(v * 0.23),
            direct: Math.round(v * 0.17),
            social: Math.round(v * 0.12),
            referral: Math.max(0, v - Math.round(v * 0.41) - Math.round(v * 0.23) - Math.round(v * 0.17) - Math.round(v * 0.12)),
          },
          devices: {
            mobile: Math.round(v * 0.69),
            desktop: Math.round(v * 0.27),
            tablet: Math.max(0, v - Math.round(v * 0.69) - Math.round(v * 0.27)),
          },
        });
        if (wa.daily.length > 60) {
          wa.daily = wa.daily.slice(-60);
        }
        this._write(db);
      }
      return wa;
    },

    trackPageVisit(opts) {
      try {
        const info = opts || {};
        const db = this._read();
        if (!db.web_analytics || !Array.isArray(db.web_analytics.daily)) {
          db.web_analytics = createSeedWebAnalytics();
        }
        const wa = db.web_analytics;
        const today = todayISO();
        let todayRec = wa.daily.find((d) => d && d.date === today);
        if (!todayRec) {
          todayRec = {
            date: today,
            visitors: 0,
            sessions: 0,
            pageviews: 0,
            demo_clicks: 0,
            conversions: 0,
            bounces: 0,
            avg_duration_sec: 165,
            sources: { organic: 0, whatsapp: 0, direct: 0, social: 0, referral: 0 },
            devices: { mobile: 0, desktop: 0, tablet: 0 },
          };
          wa.daily.push(todayRec);
        }

        // Detect real device & browser from browser navigator
        const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
        const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua);
        const isMobile = !isTablet && /Mobi|Android|iPhone|iPod/i.test(ua);
        const device = isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop';
        const browser = /Edg\//i.test(ua)
          ? 'Edge / Firefox'
          : /Firefox\//i.test(ua)
          ? 'Edge / Firefox'
          : /Safari\//i.test(ua) && !/Chrome|CriOS/i.test(ua)
          ? 'Safari iOS'
          : isMobile
          ? 'Chrome Mobile'
          : 'Chrome Desktop';

        // Detect real traffic source from URL params or document.referrer
        let source = 'direct';
        try {
          const qs = new URLSearchParams((typeof window !== 'undefined' && window.location && window.location.search) || '');
          const utm = String(qs.get('utm_source') || '').toLowerCase();
          const refCode = qs.get('ref');
          const docRef = String((typeof document !== 'undefined' && document.referrer) || '').toLowerCase();
          if (refCode || utm.includes('aff') || utm.includes('ref')) source = 'referral';
          else if (utm.includes('wa') || utm.includes('whatsapp') || docRef.includes('whatsapp') || docRef.includes('wa.me')) source = 'whatsapp';
          else if (utm.includes('ig') || utm.includes('fb') || utm.includes('tiktok') || /facebook|instagram|tiktok|twitter|t\.co|linkedin/i.test(docRef)) source = 'social';
          else if (utm.includes('google') || /google\.|bing\.|yahoo\.|duckduckgo\./i.test(docRef)) source = 'organic';
        } catch (e) {}

        // Persistent visitor & session detection
        let isNewVisitor = false;
        let isNewSession = false;
        try {
          if (!localStorage.getItem('mdigi_vid_v1')) {
            localStorage.setItem('mdigi_vid_v1', 'v-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6));
            isNewVisitor = true;
          }
          const lastVisitDay = localStorage.getItem('mdigi_vday_v1');
          if (lastVisitDay !== today) {
            localStorage.setItem('mdigi_vday_v1', today);
            isNewVisitor = true;
          }
          if (typeof sessionStorage !== 'undefined' && !sessionStorage.getItem('mdigi_sid_v1')) {
            sessionStorage.setItem('mdigi_sid_v1', 's-' + Date.now());
            isNewSession = true;
          }
        } catch (e) {}

        todayRec.pageviews = (Number(todayRec.pageviews) || 0) + 1;
        if (isNewSession) {
          todayRec.sessions = (Number(todayRec.sessions) || 0) + 1;
        }
        if (isNewVisitor) {
          todayRec.visitors = (Number(todayRec.visitors) || 0) + 1;
          todayRec.sources = todayRec.sources || { organic: 0, whatsapp: 0, direct: 0, social: 0, referral: 0 };
          todayRec.sources[source] = (Number(todayRec.sources[source]) || 0) + 1;
          todayRec.devices = todayRec.devices || { mobile: 0, desktop: 0, tablet: 0 };
          todayRec.devices[device] = (Number(todayRec.devices[device]) || 0) + 1;
        }
        if (info.isDemo) {
          todayRec.demo_clicks = (Number(todayRec.demo_clicks) || 0) + 1;
        }

        const cleanPath = String(info.path || '/').slice(0, 80);
        const cleanTitle = String(info.title || cleanPath).slice(0, 80);
        if (!Array.isArray(wa.pages)) wa.pages = [];
        let pageRec = wa.pages.find((p) => p && p.path === cleanPath);
        if (!pageRec) {
          pageRec = { path: cleanPath, title: cleanTitle, views: 0, uniques: 0, avg_sec: 150, bounce_rate: 28.0, demo_starts: 0 };
          wa.pages.push(pageRec);
        }
        pageRec.views = (Number(pageRec.views) || 0) + 1;
        if (isNewVisitor || isNewSession) {
          pageRec.uniques = (Number(pageRec.uniques) || 0) + 1;
        }
        if (info.isDemo) {
          pageRec.demo_starts = (Number(pageRec.demo_starts) || 0) + 1;
        }

        if (!Array.isArray(wa.recent_visits)) wa.recent_visits = [];
        wa.recent_visits.unshift({
          id: 'vis-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
          ts: new Date().toISOString(),
          path: cleanPath,
          title: cleanTitle,
          source,
          device,
          browser,
          city: info.city || 'Sesi Browser Ini',
          is_new: isNewVisitor,
          is_demo: Boolean(info.isDemo),
        });
        if (wa.recent_visits.length > 60) {
          wa.recent_visits = wa.recent_visits.slice(0, 60);
        }
        wa.updated_at = new Date().toISOString();
        this._write(db);
        return true;
      } catch (e) {
        return false;
      }
    },

    trackDemoConversion(appType) {
      try {
        const db = this._read();
        const wa = this.getWebAnalytics();
        const today = todayISO();
        const todayRec = wa.daily.find((d) => d && d.date === today);
        if (todayRec) {
          todayRec.conversions = (Number(todayRec.conversions) || 0) + 1;
          wa.updated_at = new Date().toISOString();
          db.web_analytics = wa;
          this._write(db);
        }
        return true;
      } catch (e) {
        return false;
      }
    },

    exportWebAnalyticsCsv(days) {
      const wa = this.getWebAnalytics();
      const limit = Number(days) || 30;
      const slice = (wa.daily || []).slice(-limit);
      const header = 'Tanggal,Pengunjung Unik,Sesi,Pageviews,Klik Demo,Konversi,Bounce Rate (%),Durasi Rata-rata (dtk),Organic,WhatsApp,Direct,Sosial,Affiliate,Mobile,Desktop,Tablet';
      const rows = slice.map((d) => {
        const br = d.sessions > 0 ? ((d.bounces / d.sessions) * 100).toFixed(1) : '0.0';
        const src = d.sources || {};
        const dev = d.devices || {};
        return [
          d.date,
          d.visitors || 0,
          d.sessions || 0,
          d.pageviews || 0,
          d.demo_clicks || 0,
          d.conversions || 0,
          br,
          d.avg_duration_sec || 0,
          src.organic || 0,
          src.whatsapp || 0,
          src.direct || 0,
          src.social || 0,
          src.referral || 0,
          dev.mobile || 0,
          dev.desktop || 0,
          dev.tablet || 0,
        ].join(',');
      });
      return [header, ...rows].join('\n');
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

  function formatSignedRp(num) {
    const val = Math.round(Number(num) || 0);
    if (val > 0) return '+' + formatRp(val);
    return formatRp(val);
  }

  function formatDateID(iso) {
    if (!iso) return '-';
    const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function daysRemaining(expiredDateISO) {
    if (!expiredDateISO || typeof expiredDateISO !== 'string') return 0;
    const datePart = expiredDateISO.slice(0, 10);
    const today = new Date(todayISO() + 'T12:00:00');
    const exp = new Date(datePart + 'T12:00:00');
    const diff = Math.round((exp - today) / (1000 * 60 * 60 * 24));
    return Number.isFinite(diff) ? diff : 0;
  }

  function getTenantStatus(tenant) {
    const expDate = tenant && (tenant.expired_date || tenant.expiry_date || tenant.expires_at);
    const days = daysRemaining(expDate);
    if (tenant && (tenant.suspended || tenant.is_locked)) {
      return { code: 'suspended', label: 'Dikunci / Suspend', days, locked: true };
    }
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
    if (typeof ThemeManager !== 'undefined' && typeof ThemeManager.syncToggleButtons === 'function') {
      ThemeManager.syncToggleButtons();
    }
  }

  /* ========================================================================
     6B. GLOBAL THEME MANAGER (Light / Dark Mode + Live Chart.js Sync)
     ======================================================================== */
  const ThemeManager = {
    storageKey: 'mdigi_theme_v1',
    _initialized: false,
    isDark() {
      return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    },
    getTheme() {
      return this.isDark() ? 'dark' : 'light';
    },
    getSavedTheme() {
      try {
        const v = localStorage.getItem(this.storageKey);
        return v === 'dark' || v === 'light' ? v : null;
      } catch (e) {
        return null;
      }
    },
    applyTheme(mode, opts) {
      const options = opts || {};
      const isDark = mode === 'dark';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', isDark);
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
          metaTheme.setAttribute('content', isDark ? '#0b1120' : '#059669');
        }
      }
      if (options.persist !== false) {
        try {
          localStorage.setItem(this.storageKey, isDark ? 'dark' : 'light');
        } catch (e) {}
      }
      this.syncToggleButtons();
      if (typeof ChartRegistry !== 'undefined' && typeof ChartRegistry.applyThemeToAll === 'function') {
        ChartRegistry.applyThemeToAll();
      }
    },
    toggle() {
      const next = this.isDark() ? 'light' : 'dark';
      this.applyTheme(next, { persist: true });
      return next;
    },
    syncToggleButtons() {
      if (typeof document === 'undefined') return;
      const dark = this.isDark();
      const label = dark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap';
      const shortText = dark ? 'Terang' : 'Gelap';
      document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
        btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
        btn.setAttribute('aria-label', label);
        btn.setAttribute('title', label);
        const sunEl = btn.querySelector('[data-theme-icon="sun"]');
        const moonEl = btn.querySelector('[data-theme-icon="moon"]');
        if (sunEl) sunEl.classList.toggle('hidden', !dark);
        if (moonEl) moonEl.classList.toggle('hidden', dark);
        const textEl = btn.querySelector('[data-theme-label]');
        if (textEl) textEl.textContent = shortText;
      });
    },
    renderToggleButton(opts) {
      const o = opts || {};
      const dark = this.isDark();
      const showLabel = Boolean(o.showLabel);
      const compact = Boolean(o.compact);
      const extraClass = o.className ? ' ' + o.className : '';
      const label = dark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap';
      const padCls = compact ? 'p-2 rounded-lg' : showLabel ? 'px-3 py-2 rounded-xl' : 'p-2 rounded-xl';
      const toneCls = o.onDark
        ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white'
        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900';

      return `
        <button
          type="button"
          data-theme-toggle="1"
          aria-pressed="${dark ? 'true' : 'false'}"
          aria-label="${label}"
          title="${label}"
          class="inline-flex items-center justify-center gap-1.5 ${padCls} ${toneCls} text-xs font-semibold transition-colors whitespace-nowrap shrink-0${extraClass}"
        >
          <span data-theme-icon="sun" class="${dark ? '' : 'hidden'} inline-flex items-center text-amber-400">
            <i data-lucide="sun" class="w-4 h-4"></i>
          </span>
          <span data-theme-icon="moon" class="${dark ? 'hidden' : ''} inline-flex items-center text-slate-500">
            <i data-lucide="moon" class="w-4 h-4"></i>
          </span>
          ${showLabel ? `<span data-theme-label class="hidden sm:inline">${dark ? 'Terang' : 'Gelap'}</span>` : ''}
        </button>
      `;
    },
    init() {
      if (this._initialized || typeof document === 'undefined') return;
      this._initialized = true;
      const saved = this.getSavedTheme();
      const prefersDark =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      this.applyTheme(saved || (prefersDark ? 'dark' : 'light'), { persist: false });

      document.addEventListener('click', (e) => {
        const target = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-theme-toggle]') : null;
        if (!target) return;
        e.preventDefault();
        this.toggle();
      });

      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        try {
          const mq = window.matchMedia('(prefers-color-scheme: dark)');
          const onChange = (ev) => {
            if (!this.getSavedTheme()) {
              this.applyTheme(ev.matches ? 'dark' : 'light', { persist: false });
            }
          };
          if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
        } catch (e) {}
      }
    },
  };

  const ChartRegistry = {
    instances: {},
    pending: {},
    _applyThemeToOptions(options, chartType, isDark) {
      const opts = options || {};
      const tickColor = isDark ? '#94a3b8' : '#64748b';
      const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(226, 232, 240, 0.85)';
      const legendColor = isDark ? '#cbd5e1' : '#334155';
      const tooltipBg = isDark ? '#0f172a' : 'rgba(15, 23, 42, 0.94)';
      const tooltipBorder = isDark ? '#334155' : 'rgba(15, 23, 42, 0.1)';

      opts.plugins = opts.plugins || {};
      if (opts.plugins.legend !== false) {
        opts.plugins.legend = opts.plugins.legend || {};
        opts.plugins.legend.labels = opts.plugins.legend.labels || {};
        opts.plugins.legend.labels.color = legendColor;
      }
      opts.plugins.tooltip = opts.plugins.tooltip || {};
      opts.plugins.tooltip.backgroundColor = tooltipBg;
      opts.plugins.tooltip.titleColor = '#f8fafc';
      opts.plugins.tooltip.bodyColor = '#e2e8f0';
      opts.plugins.tooltip.borderColor = tooltipBorder;
      opts.plugins.tooltip.borderWidth = 1;

      const isCartesian = chartType !== 'doughnut' && chartType !== 'pie' && chartType !== 'polarArea';
      if (isCartesian) {
        opts.scales = opts.scales || {};
        const scaleKeys = Object.keys(opts.scales);
        if (scaleKeys.length === 0) {
          opts.scales.x = {};
          opts.scales.y = {};
        }
        Object.keys(opts.scales).forEach((k) => {
          const sc = opts.scales[k];
          if (!sc || sc === false) return;
          sc.ticks = sc.ticks || {};
          sc.ticks.color = tickColor;
          if (sc.grid !== false) {
            sc.grid = sc.grid || {};
            if (sc.grid.display !== false) {
              sc.grid.color = gridColor;
            }
          }
          if (sc.title && sc.title.display) {
            sc.title.color = legendColor;
          }
        });
      }
      return opts;
    },
    register(canvasId, configOrInstance) {
      if (this.instances[canvasId]) {
        try {
          this.instances[canvasId].destroy();
        } catch (e) {}
        delete this.instances[canvasId];
      }
      if (configOrInstance && typeof configOrInstance.destroy === 'function') {
        this.instances[canvasId] = configOrInstance;
        return configOrInstance;
      }
      const el = document.getElementById(canvasId);
      if (!el) return null;
      if (typeof window.Chart !== 'function') {
        this.pending[canvasId] = configOrInstance;
        return null;
      }
      delete this.pending[canvasId];
      if (typeof window.Chart.getChart === 'function') {
        const existing = window.Chart.getChart(el);
        if (existing) {
          try {
            existing.destroy();
          } catch (e) {}
        }
      }
      const isDark = ThemeManager.isDark();
      if (configOrInstance && typeof configOrInstance === 'object') {
        configOrInstance.options = this._applyThemeToOptions(configOrInstance.options, configOrInstance.type, isDark);
        if (
          (configOrInstance.type === 'doughnut' || configOrInstance.type === 'pie') &&
          configOrInstance.data &&
          Array.isArray(configOrInstance.data.datasets)
        ) {
          configOrInstance.data.datasets.forEach((ds) => {
            if (!ds.borderColor || ds.borderColor === '#ffffff' || ds.borderColor === '#fff' || ds.borderColor === '#111827') {
              ds.borderColor = isDark ? '#111827' : '#ffffff';
            }
          });
        }
      }
      const chart = new window.Chart(el.getContext('2d'), configOrInstance);
      this.instances[canvasId] = chart;
      return chart;
    },
    applyThemeToAll() {
      const isDark = ThemeManager.isDark();
      Object.keys(this.instances).forEach((k) => {
        const chart = this.instances[k];
        if (!chart || !chart.options) return;
        try {
          const chartType = chart.config && chart.config.type;
          this._applyThemeToOptions(chart.options, chartType, isDark);
          if ((chartType === 'doughnut' || chartType === 'pie') && chart.data && Array.isArray(chart.data.datasets)) {
            chart.data.datasets.forEach((ds) => {
              if (!ds.borderColor || ds.borderColor === '#ffffff' || ds.borderColor === '#fff' || ds.borderColor === '#111827') {
                ds.borderColor = isDark ? '#111827' : '#ffffff';
              }
            });
          }
          if (typeof chart.update === 'function') {
            chart.update('none');
          }
        } catch (e) {}
      });
    },
    flushPending() {
      if (typeof window.Chart !== 'function') return;
      const keys = Object.keys(this.pending || {});
      keys.forEach((canvasId) => {
        const cfg = this.pending[canvasId];
        delete this.pending[canvasId];
        if (cfg && document.getElementById(canvasId)) {
          this.register(canvasId, cfg);
        }
      });
    },
    destroyAll() {
      Object.keys(this.instances).forEach((k) => {
        try {
          this.instances[k].destroy();
        } catch (e) {}
      });
      this.instances = {};
      this.pending = {};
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
      const wordColor = dark ? 'text-white' : 'text-slate-900 dark:text-white';
      const domainColor = dark ? 'text-cyan-400' : 'text-cyan-600 dark:text-cyan-400';
      const pillBg = dark ? '#1e293b' : '#0f172a';
      const pillStroke = dark ? '#334155' : '#1e293b';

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

    renderBrandLoader(title, subtitle, opts) {
      const compact = Boolean(opts && opts.compact);
      const inline = Boolean(opts && opts.inline);
      const cls = compact
        ? 'mdigi-boot-loader mdigi-loader-compact'
        : inline
        ? 'mdigi-boot-loader mdigi-loader-inline'
        : 'mdigi-boot-loader';
      const safeTitle = title ? escapeHtml(title) : '';
      const safeSub = escapeHtml(subtitle || 'Menyiapkan ruang kerja aplikasi Anda...');
      return `
        <div class="${cls}" role="status" aria-live="polite" aria-label="${safeTitle || 'Memuat mdigi.my.id'}">
          <div class="mdigi-loader-stage">
            <div class="mdigi-loader-glow"></div>
            <div class="mdigi-loader-orbit"></div>
            <div class="mdigi-loader-orbit-inner"></div>
            <svg class="mdigi-loader-svg" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <rect x="1" y="1" width="38" height="38" rx="10" fill="#0f172a" stroke="#1e293b" stroke-width="1.5"/>
              <path class="mdigi-arch-left" d="M9.5 29V18.5C9.5 16.0147 11.5147 14 14 14C16.4853 14 18.5 16.0147 18.5 18.5V29" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
              <path class="mdigi-arch-right" d="M18.5 29V16C18.5 13.5147 20.5147 11.5 23 11.5C25.4853 11.5 27.5 13.5147 27.5 16V29" stroke="#22d3ee" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M8.5 32.5H31.5" stroke="#334155" stroke-width="1.4" stroke-linecap="round"/>
              <circle class="mdigi-dot-ripple" cx="30.5" cy="10" r="3.2" fill="none" stroke="#10b981" stroke-width="1.3"/>
              <circle class="mdigi-dot-core" cx="30.5" cy="10" r="3.2" fill="#10b981"/>
            </svg>
          </div>
          ${
            safeTitle
              ? `<div class="mdigi-loader-title">${safeTitle}</div>`
              : `<div class="mdigi-loader-wordmark"><span class="mdigi-loader-brand">mdigi</span><span class="mdigi-loader-domain">.my.id</span></div>`
          }
          <div class="mdigi-loader-track" aria-hidden="true">
            <div class="mdigi-loader-bar"></div>
          </div>
          <div class="mdigi-loader-subtitle">${safeSub}</div>
        </div>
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

    openPrintPreview(opts) {
      const o = opts && typeof opts === 'object' ? opts : {};
      const byPaper = o.htmlByPaper && typeof o.htmlByPaper === 'object' ? Object.assign({}, o.htmlByPaper) : {};
      if (o.html58) byPaper['58mm'] = o.html58;
      if (o.htmlA5) byPaper['A5'] = o.htmlA5;
      if (o.htmlA4) byPaper['A4'] = o.htmlA4;
      const paperKeys = Object.keys(byPaper);
      return this.openPrintModal({
        title: o.title || 'Pratinjau Cetak Dokumen',
        paper: o.paper || o.defaultPaper || (paperKeys[0] || '58mm'),
        htmlByPaper: paperKeys.length > 0 ? byPaper : null,
        htmlContent: o.htmlContent || (paperKeys.length > 0 ? byPaper[paperKeys[0]] : ''),
        waSummary: o.waSummary || '',
        waPhone: o.waPhone || (o.tenant && ((o.tenant.settings && o.tenant.settings.admin_wa) || o.tenant.admin_wa)) || '',
        waName: o.waName || (o.tenant && o.tenant.name) || '',
      });
    },

    openDynamicQrisModal(opts) {
      const o = opts && typeof opts === 'object' ? opts : {};
      return this.openQrisModal({
        title: o.title,
        subtitle: o.subtitle,
        merchantName: o.merchantName || o.title || 'Merchant QRIS',
        staticQris: o.staticQris || o.qrisStatic,
        amount: o.amount,
        taxBreakdown: o.taxBreakdown,
        waPhone: o.waPhone,
        waName: o.waName,
        waMessage: o.waMessage,
        onConfirmPaid: typeof o.onConfirmPaid === 'function' ? o.onConfirmPaid : o.onConfirm,
      });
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
      const activeSubTab = container.dataset.cfSubTab || 'bku';
      if (activeSubTab !== 'bku' && global.EnterpriseSuite) {
        global.EnterpriseSuite.renderSubTabContent(activeSubTab, container, tenant, { readOnly, onMutate });
        return;
      }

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
        <div class="space-y-5">
          ${global.EnterpriseSuite ? global.EnterpriseSuite.renderEnterpriseTabsNav('bku', tenant) : ''}

          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-slate-900">Arus Kas &amp; Buku Kas Umum (BKU)</h2>
              <p class="text-sm text-slate-500 mt-0.5">Mutasi kas operasional tercatat otomatis dari transaksi kasir, pembayaran &amp; pengeluaran.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="cf-month-filter" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="all" ${selectedMonth === 'all' ? 'selected' : ''}>Semua Periode</option>
                ${allMonths.map((m) => `<option value="${m}" ${selectedMonth === m ? 'selected' : ''}>Periode ${m}</option>`).join('')}
              </select>
              <button type="button" id="cf-export-csv-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="file-spreadsheet" class="w-4 h-4"></i>
                Ekspor Excel / CSV
              </button>
              <button type="button" id="cf-print-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
                <i data-lucide="printer" class="w-4 h-4"></i>
                Cetak BKU (A4)
              </button>
              ${
                !readOnly
                  ? `<button type="button" id="cf-add-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0">
                      <i data-lucide="plus" class="w-4 h-4"></i>
                      Catat Kas / Pengeluaran
                    </button>`
                  : ''
              }
            </div>
          </div>

          <!-- KPI 4 Kolom: Pemasukan, Pengeluaran, Laba/Rugi Periode, Saldo Berjalan -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
            <div class="rounded-xl border p-5 ${netSaldo < 0 ? 'bg-rose-50/60 border-rose-300' : 'bg-white border-slate-200'}">
              <div class="text-xs font-semibold ${netSaldo < 0 ? 'text-rose-700' : 'text-slate-500'}">${netSaldo < 0 ? 'Rugi / Defisit Periode (Minus)' : 'Laba / Untung Periode'}</div>
              <div class="font-mono text-2xl font-bold ${netSaldo < 0 ? 'text-rose-600' : netSaldo > 0 ? 'text-emerald-600' : 'text-slate-900'} tabular-nums mt-2">${formatSignedRp(netSaldo)}</div>
              <div class="text-xs ${netSaldo < 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'} mt-1">${netSaldo < 0 ? 'Status: RUGI / MINUS (Pengeluaran > Pemasukan)' : netSaldo > 0 ? 'Status: UNTUNG / SURPLUS' : 'Status: IMPAS (Break Even)'}</div>
            </div>
            <div class="rounded-xl border p-5 ${latestRunning < 0 ? 'bg-rose-50/60 border-rose-300' : 'bg-white border-slate-200'}">
              <div class="text-xs font-semibold ${latestRunning < 0 ? 'text-rose-700' : 'text-slate-500'}">Saldo Kas Berjalan ${latestRunning < 0 ? '(MINUS)' : ''}</div>
              <div class="font-mono text-2xl font-bold ${latestRunning >= 0 ? 'text-slate-900' : 'text-rose-600'} tabular-nums mt-2">${formatRp(latestRunning)}</div>
              <div class="text-xs ${latestRunning < 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'} mt-1">${latestRunning < 0 ? 'Catatan keuangan minus — perlu evaluasi kas' : 'Akumulasi saldo buku kas umum'}</div>
            </div>
          </div>

          ${
            netSaldo < 0 || latestRunning < 0
              ? `<div class="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3.5 flex items-start gap-3">
                  <i data-lucide="alert-triangle" class="w-5 h-5 text-rose-600 shrink-0 mt-0.5"></i>
                  <div class="text-xs sm:text-sm text-rose-900 space-y-0.5">
                    <div class="font-bold">Catatan Keuangan Minus / Rugi Terdeteksi</div>
                    <div>
                      ${netSaldo < 0 ? `Periode ${selectedMonth === 'all' ? 'keseluruhan' : selectedMonth} mengalami <strong>RUGI sebesar <span class="font-mono">${formatRp(netSaldo)}</span></strong> karena pengeluaran (${formatRp(totalOut)}) lebih besar dari pemasukan (${formatRp(totalIn)}).` : ''}
                      ${latestRunning < 0 ? ` Saldo kas berjalan saat ini tercatat <strong>MINUS <span class="font-mono">${formatRp(latestRunning)}</span></strong>.` : ''}
                    </div>
                  </div>
                </div>`
              : ''
          }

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
                        <tr class="${r.running_balance < 0 ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/80'} transition-colors">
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
                          <td class="py-3 px-4 text-right font-mono tabular-nums font-semibold ${r.running_balance < 0 ? 'text-rose-600' : 'text-slate-900'} whitespace-nowrap">
                            ${formatRp(r.running_balance)}${r.running_balance < 0 ? '<span class="ml-1.5 text-[10px] font-sans font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">Minus</span>' : ''}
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

      // Sub-tab switchers & CSV export
      if (global.EnterpriseSuite) {
        global.EnterpriseSuite.bindSubTabButtons(container, tenant, {
          readOnly,
          reload: () => UI.renderCashflowView(container, API.getTenant(tenant.id), { readOnly, onMutate }),
        });
      }
      const csvExportBtn = document.getElementById('cf-export-csv-btn');
      if (csvExportBtn && global.EnterpriseSuite) {
        csvExportBtn.addEventListener('click', () => {
          global.EnterpriseSuite.exportCashflowCsv(tenant, filtered, selectedMonth);
        });
      }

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
                      <option value="out">Pengeluaran / Rugi (Kas Keluar)</option>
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
                  <input type="text" name="category" placeholder="Misal: Listrik, Bahan Baku, Kulakan, Kerugian Barang" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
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
                <p class="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">Jika pengeluaran melebihi pemasukan, sistem otomatis mencatat status <strong>Rugi / Saldo Minus (-)</strong> berwarna merah di Buku Kas Umum.</p>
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
          const row = (tenant.cashflow || []).find((c) => c.id === id);
          API.deleteCashflow(tenant.id, id);
          if (row && global.EnterpriseSuite) {
            global.EnterpriseSuite.logAudit(tenant.id, {
              category: 'Buku Kas (BKU)',
              action: `Hapus Entri BKU ${row.ref || row.id}`,
              detail: `${row.type === 'in' ? 'Pemasukan' : 'Pengeluaran'} ${formatRp(row.amount)} · ${row.description}`,
              severity: 'high',
            });
          }
          UI.toast('Entri arus kas dihapus dan direkam ke Audit Log.', 'warning');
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
              <div class="grid grid-cols-4 gap-3 text-xs">
                <div class="border border-slate-200 rounded p-2.5">
                  <div class="text-slate-500">Total Pemasukan</div>
                  <div class="font-mono font-bold text-emerald-700 text-sm mt-0.5">${formatRp(totalIn)}</div>
                </div>
                <div class="border border-slate-200 rounded p-2.5">
                  <div class="text-slate-500">Total Pengeluaran</div>
                  <div class="font-mono font-bold text-rose-700 text-sm mt-0.5">${formatRp(totalOut)}</div>
                </div>
                <div class="border ${netSaldo < 0 ? 'border-rose-300 bg-rose-50' : 'border-slate-200'} rounded p-2.5">
                  <div class="${netSaldo < 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}">${netSaldo < 0 ? 'Rugi / Minus Periode' : 'Laba / Untung Periode'}</div>
                  <div class="font-mono font-bold ${netSaldo < 0 ? 'text-rose-700' : 'text-emerald-700'} text-sm mt-0.5">${formatSignedRp(netSaldo)}</div>
                </div>
                <div class="border ${latestRunning < 0 ? 'border-rose-300 bg-rose-50' : 'border-slate-200'} rounded p-2.5">
                  <div class="${latestRunning < 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}">Saldo Akhir Berjalan</div>
                  <div class="font-mono font-bold ${latestRunning < 0 ? 'text-rose-700' : 'text-slate-900'} text-sm mt-0.5">${formatRp(latestRunning)}${latestRunning < 0 ? ' (MINUS)' : ''}</div>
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
                    <tr class="${r.running_balance < 0 ? 'bg-rose-50/40' : ''}">
                      <td class="border border-slate-300 p-2 font-mono whitespace-nowrap">${formatDateID(r.date)}</td>
                      <td class="border border-slate-300 p-2 font-mono">${escapeHtml(r.ref)}</td>
                      <td class="border border-slate-300 p-2">${escapeHtml(r.description)} <span class="text-slate-500">(${escapeHtml(r.category)})</span></td>
                      <td class="border border-slate-300 p-2 text-right font-mono">${r.type === 'in' ? formatRp(r.amount) : '-'}</td>
                      <td class="border border-slate-300 p-2 text-right font-mono">${r.type === 'out' ? formatRp(r.amount) : '-'}</td>
                      <td class="border border-slate-300 p-2 text-right font-mono font-semibold ${r.running_balance < 0 ? 'text-rose-700' : ''}">${formatRp(r.running_balance)}${r.running_balance < 0 ? ' (Minus)' : ''}</td>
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
            waSummary: `Ringkasan BKU ${tenant.name} (${selectedMonth === 'all' ? 'Semua Periode' : selectedMonth}):\n- Pemasukan: ${formatRp(totalIn)}\n- Pengeluaran: ${formatRp(totalOut)}\n- Laba/Rugi Periode: ${formatSignedRp(netSaldo)} (${netSaldo < 0 ? 'RUGI / MINUS' : netSaldo > 0 ? 'UNTUNG' : 'IMPAS'})\n- Saldo Berjalan: ${formatRp(latestRunning)}${latestRunning < 0 ? ' (MINUS)' : ''}`,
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
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Jam Operasional (tampil di Halaman Publik)</label>
                  <input type="text" name="operating_hours" value="${escapeHtml(s.operating_hours || '')}" ${readOnly ? 'disabled' : ''} placeholder="Senin–Minggu, 08:00 – 21:00 WIB" class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm disabled:bg-slate-50" />
                </div>
                <div class="flex items-end">
                  <label class="w-full flex items-start gap-2.5 p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 cursor-pointer">
                    <input type="checkbox" name="public_page_enabled" value="1" ${s.public_page_enabled !== false ? 'checked' : ''} ${readOnly ? 'disabled' : ''} class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                    <span class="text-xs leading-snug text-slate-700">
                      <strong class="block text-slate-900">Aktifkan Halaman Publik Subdomain</strong>
                      <span>Buka <span class="font-mono text-emerald-700">${escapeHtml(tenant.subdomain)}.mdigi.my.id</span> langsung tampilkan etalase/profil usaha; admin masuk lewat <span class="font-mono">/login</span>.</span>
                    </span>
                  </label>
                </div>
                <div class="md:col-span-2">
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Deskripsi Singkat Profil Publik (Opsional)</label>
                  <input type="text" name="public_bio" value="${escapeHtml(s.public_bio || '')}" ${readOnly ? 'disabled' : ''} placeholder="Contoh: Melayani pemesanan harian, pengiriman cepat, dan pembayaran QRIS 0% tanpa potongan." class="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm disabled:bg-slate-50" />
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
              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <button type="button" id="tenant-open-public-page-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0">
                  <i data-lucide="globe" class="w-3.5 h-3.5 text-emerald-700"></i>
                  Lihat Halaman Publik
                </button>
                <button type="button" id="tenant-open-login-page-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0">
                  <i data-lucide="log-in" class="w-3.5 h-3.5 text-cyan-700"></i>
                  Buka Halaman Login (/login)
                </button>
              </div>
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
          ${global.EnterpriseSuite ? global.EnterpriseSuite.renderBackupSyncSectionHtml(tenant, readOnly) : ''}
        </div>
      `;

      refreshIcons();
      if (global.EnterpriseSuite) {
        global.EnterpriseSuite.bindBackupSyncHandlers(container, tenant, { readOnly, onMutate });
      }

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
            t.settings.operating_hours = String(fd.get('operating_hours') || '').trim();
            t.settings.public_bio = String(fd.get('public_bio') || '').trim();
            t.settings.public_page_enabled = fd.get('public_page_enabled') === '1';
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

      // Open tenant subdomain public page button
      const openSubPublicBtn = document.getElementById('tenant-open-public-page-btn');
      if (openSubPublicBtn) {
        openSubPublicBtn.addEventListener('click', () => {
          if (global.BukasApp && typeof global.BukasApp.openTenantPublic === 'function') {
            global.BukasApp.openTenantPublic(tenant.subdomain);
          }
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

  function getAppBuyoutPrice(appKey, cfg) {
    const platformCfg = cfg || (API && typeof API.getPlatformConfig === 'function' ? API.getPlatformConfig() : null) || {};
    const map = platformCfg.app_buyout_prices || {};
    if (appKey && Number(map[appKey]) > 0) return Math.round(Number(map[appKey]));
    return 199000;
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
  global.SEO_CONFIG = BUKAS_CONFIG.seo;
  global.AuthUtil = AuthUtil;
  global.API = API;
  global.QRISUtil = QRISUtil;
  global.ImageUtil = ImageUtil;
  global.ThemeManager = ThemeManager;
  global.ChartRegistry = ChartRegistry;
  global.UI = UI;
  global.formatRp = formatRp;
  global.formatSignedRp = formatSignedRp;
  global.getAppPrice = getAppPrice;
  global.getAppBuyoutPrice = getAppBuyoutPrice;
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

  // Boot theme manager immediately
  ThemeManager.init();
})(window);
