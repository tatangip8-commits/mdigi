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
    appVersion: 'v2.13.0',
    ownerWa: '6285946000019',
    ownerName: 'Admin mdigi.my.id',
    ownerBank: 'BCA 8820-4451-90 a.n. PT Mdigi Solusi Digital',
    ownerQrisStatic: QRISUtil.finalizeStatic(SAMPLE_STATIC_QRIS_OWNER),
    defaultReleaseNotes: [
      {
        id: 'rel-2-13-0',
        version: 'v2.13.0',
        date: '2026-12-14',
        title: 'Aplikasi Baru #36: Aplikasi Web Profil Perusahaan (5 Template Modern Responsive & Ekspor HTML)',
        scope: 'Semua 36 Aplikasi',
        new_features: [
          'Aplikasi #36 Aplikasi Web Profil Perusahaan: CMS lengkap dengan 5 template modern responsive (Corporate Navy, Editorial Studio, Tech Dark Minimal, Industrial Amber, Consulting Emerald)',
          'Live preview Desktop & Mobile langsung di dashboard, kelola Layanan, Portofolio berfilter kategori, Tim, Testimoni, FAQ & Kotak Masuk Prospek (RFQ) terhubung WhatsApp',
          'Ekspor 1-klik ke file HTML statis siap unggah ke hosting/domain sendiri serta pembaruan skema database MySQL v2.13.0 (7 tabel cp_*)',
        ],
        bug_fixes: [
          'Perbaikan fokus pencarian prospek, penyempurnaan ekspor HTML statis interaktif & sinkronisasi katalog 36 aplikasi',
        ],
      },
      {
        id: 'rel-2-12-0',
        version: 'v2.12.0',
        date: '2026-12-12',
        title: 'Ekspansi 35 Aplikasi: 6 Modul Baru (PAMSIMAS, BRILink, Bank Sampah, Catering PO, Kontraktor RAB & Depot Galon Gas)',
        scope: 'Semua 35 Aplikasi',
        new_features: [
          'Aplikasi #30 mdigi PAMSIMAS & HIPPAM: catat meter air m³ per blok/dusun, tarif progresif otomatis, tagihan bulanan, cetak struk 58mm, WA & Portal Pelanggan QRIS 0%',
          'Aplikasi #31 mdigi Agen BRILink & Konter: multi-dompet real-time (Tunai, BRI, BCA, Mandiri, DANA, Server Pulsa), kasir Tarik Tunai/Transfer/Top-Up otomatis mutasi 2 dompet, laba admin bersih & tutup shift',
          'Aplikasi #32 mdigi Bank Sampah Digital: kasir timbang sampah kg, buku tabungan nasabah, pencairan tunai/sembako, stok gudang & jual ke pengepul + Portal Nasabah',
          'Aplikasi #33 mdigi Catering & Bakery PO: jadwal produksi & kirim per tanggal, kalkulator Daftar Belanja Bahan (Shopping List) & HPP porsi otomatis, DP/Pelunasan QRIS 0% & Surat Jalan',
          'Aplikasi #34 mdigi Kontraktor & Proyek RAB: kontrol RAB vs realisasi, termin klien & Invoice A4, nota material per proyek, absensi harian + kasbon + slip upah mingguan tukang',
          'Aplikasi #35 mdigi Depot Air Galon & Gas LPG: kasir eceran/warung & kurir delivery, pelacakan galon/tabung kosong yang dipinjam pelanggan & kartu loyalitas 10x isi gratis 1x',
          'Penambahan 6 artikel panduan SEO gratis di Pusat Artikel & Blog (total 20 panduan praktis UMKM & Lembaga)',
        ],
        bug_fixes: [
          'Penyempurnaan format tanggal lintas modul serta pembaruan skema database MySQL v2.12.0',
        ],
      },
      {
        id: 'rel-2-10-0',
        version: 'v2.10.0',
        date: '2026-12-12',
        title: 'Aplikasi Baru #29: mdigi ZISWAF & LAZ (Standar PSAK 109, BSZ, Koin Infaq & 8 Asnaf)',
        scope: 'Semua 29 Aplikasi',
        new_features: [
          'Aplikasi baru #29 mdigi ZISWAF & LAZ untuk BAZNAS, LAZISNU, LAZISMU, UPZIS, DKM & Lembaga Filantropi Islam',
          'Pemisahan Ledger Dana PSAK 109 (Dana Zakat, Infaq/Sedekah, Wakaf, DSKL & Hak Amil otomatis) + cetak Laporan Perubahan Dana A4',
          'Bukti Setor Zakat (BSZ) pengurang PPh siap cetak A5/Thermal 58mm, QRIS Dinamis 0% & kirim WA 1-klik ke Muzakki',
          'Gerakan Kotak Infaq / KOIN (ala Koin NU / UPZIS) per ranting & kolektor jemput bulanan otomatis masuk Dana Infaq',
          'Database Muzakki (NPWZ), Mustahik 8 Asnaf + Survei Kelayakan, Penyaluran 5 Pilar + BAST A4, Sertifikat Wakaf A4 & Kalkulator Zakat',
        ],
        bug_fixes: [
          'Penambahan tombol Fitur Aplikasi di kartu katalog & tombol Tutup di bagian bawah detail fitur aplikasi',
          'Perbaikan konsistensi tombol di layar mobile pada modal detail & pembayaran',
        ],
      },
      {
        id: 'rel-2-9-0',
        version: 'v2.9.0',
        date: '2026-12-11',
        title: 'Program Pengabdian Masyarakat — Kontribusi Sukarela 1 Bulan & 5 Fitur Spesialis Baru',
        scope: 'Semua 28 Aplikasi',
        new_features: [
          'Langganan cloud 28 aplikasi kini sepenuhnya Sukarela / Seikhlasnya tiap 1 bulan (30 hari) untuk perawatan website & server',
          'Modul Stok Opname fisik di aplikasi ritel, apotek, bengkel, toko online & pet shop',
          'Koneksi langsung MikroTik REST API pada aplikasi Billing WiFi (RT/RW Net)',
          'Standar ICD-10 & Rekam Medis SOAP pada aplikasi Klinik, Rooming List & Label Koper QR pada Travel Umroh, serta PPDB/PSB Online di Sekolah & Pesantren',
          'Penyederhanaan sistem: penghapusan program affiliate dan penyeragaman masa aktif sukarela 1 bulan (30 hari); biaya lisensi Beli Putus White-Label tetap',
        ],
        bug_fixes: [
          'Alur aktivasi dan perpanjangan bulanan kini lebih ringkas dengan QRIS Dinamis sesuai nominal seikhlasnya',
          'Pembaruan skema database MySQL v2.9.0 agar lebih bersih dan ringan tanpa tabel komisi affiliate',
        ],
      },
      {
        id: 'rel-2-8-0',
        version: 'v2.8.0',
        date: '2026-12-10',
        title: 'Rilis Bulanan Desember 2026 — 7 Fitur Pro Lintas 28 Aplikasi & Modul Gereja',
        scope: 'Semua 28 Aplikasi',
        new_features: [
          'Cetak Struk Bluetooth Thermal langsung (ESC/POS 58mm & 80mm) di semua jendela cetak nota/struk',
          'Shift Kasir & Tutup Buku Harian dengan rekonsiliasi laci uang, berita acara cetak & laporan WA Owner',
          'Export Laporan Excel (.xls) / CSV dan Import Data Massal (CSV / tempel langsung dari Excel)',
          'Scanner Barcode & QR Universal via kamera HP & barcode scanner USB di bar atas semua aplikasi',
          'Buku Hutang, Piutang & Pengingat Jatuh Tempo WhatsApp terpusat dengan sinkronisasi otomatis ke Arus Kas',
          'Audit Trail otomatis yang merekam aktivitas tambah, ubah, dan hapus data oleh staf',
          'Poin Member Loyalitas, Tier otomatis & Kode Voucher Diskon dengan kalkulator kasir',
          'Aplikasi baru ke-28: Manajemen Gereja & Jemaat (ChMS) lengkap dengan data jemaat, persembahan QRIS & keuangan',
        ],
        bug_fixes: [
          'Perbaikan konsistensi simpan data (mutateTenant) dan modal cetak struk di seluruh 28 modul',
          'Perbaikan kontras teks pada banner utama agar selalu tajam dan mudah dibaca di layar HP maupun desktop',
          'Sinkronisasi nomor WhatsApp Admin resmi dan peningkatan struktur SEO seluruh halaman',
        ],
      },
      {
        id: 'rel-2-7-0',
        version: 'v2.7.0',
        date: '2026-11-15',
        title: 'Rilis Bulanan November 2026 — Ekspansi Ekosistem 27 Aplikasi & Performa PWA',
        scope: 'Semua Aplikasi',
        new_features: [
          'Penambahan modul Travel Umroh & Tour Organizer, Pet Shop & Pet Hotel, Kas RT/RW & DKM Masjid',
          'Penambahan modul Gym & Pilates, Koperasi Simpan Pinjam (KSP), Booking Lapangan Padel/Badminton/Futsal, WiFi RT/RW Net, Kost & Cafe Resto',
          'Tampilan etalase katalog 2 kolom responsif di perangkat seluler',
        ],
        bug_fixes: [
          'Optimalisasi kecepatan muat awal dengan sistem pemuatan modul per aplikasi (lazy-load)',
          'Perbaikan cache offline PWA agar laporan keuangan tetap terbuka stabil saat koneksi internet terputus',
        ],
      },
      {
        id: 'rel-2-6-0',
        version: 'v2.6.0',
        date: '2026-10-12',
        title: 'Rilis Bulanan Oktober 2026 — QRIS Dinamis 0%, Multi-Role RBAC & Halaman Publik',
        scope: 'Semua Aplikasi',
        new_features: [
          'Generator QRIS Dinamis 0% potongan otomatis dengan nominal terkunci langsung ke rekening pemilik usaha',
          'Pengaturan Hak Akses Multi-Role (RBAC) per staf serta Pusat Notifikasi & pengingat jatuh tempo',
          'Halaman Publik resmi per subdomain tenant untuk katalog online dan profil usaha',
        ],
        bug_fixes: [
          'Perbaikan tata letak cetak struk thermal 58mm pada browser Chrome Android',
          'Penyempurnaan fitur cadangan data (Backup JSON & SQL) agar lebih cepat dan aman',
        ],
      },
    ],

    articleCategories: [
      { id: 'troubleshooting', label: 'Hosting, Domain & Web' },
      { id: 'umkm', label: 'UMKM & Kasir POS' },
      { id: 'bisnis', label: 'Web & Bisnis' },
      { id: 'lembaga', label: 'ZISWAF & Lembaga' },
      { id: 'kesehatan', label: 'Apotek & Klinik' },
      { id: 'jasa', label: 'Jasa & RT/RW Net' },
      { id: 'pendidikan', label: 'Sekolah & Pesantren' },
    ],

    defaultArticles: [
      {
        id: 'art-kasir-pos-gratis-umkm',
        slug: 'cara-memilih-aplikasi-kasir-pos-gratis-android-umkm',
        title: 'Cara Memilih Aplikasi Kasir POS Gratis di Android untuk UMKM Tanpa Potongan Tersembunyi',
        excerpt: 'Panduan lengkap memilih aplikasi kasir POS Android gratis coba untuk warung, toko kelontong, dan UMKM: cek fitur cetak Bluetooth 58mm, QRIS 0% potongan, shift kasir, hingga stok opname.',
        category: 'umkm',
        related_app: 'toko',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi kasir gratis, aplikasi kasir android gratis, aplikasi pos umkm gratis, cetak struk bluetooth 58mm, qris 0 persen potongan',
        is_published: true,
        content: `Memilih aplikasi kasir (POS) yang tepat untuk warung, toko kelontong, maupun ritel UMKM sering kali membingungkan. Banyak aplikasi yang menawarkan label "gratis" di awal, tetapi kemudian membatasi jumlah transaksi harian, mengunci laporan laba rugi, atau mengenakan biaya MDR tambahan di luar ketentuan resmi.

Berikut panduan praktis agar Anda mendapatkan aplikasi kasir Android yang ringan, aman, dan benar-benar membantu pertumbuhan usaha.

## 1. Pastikan Bisa Dicoba Gratis Tanpa Ribet Daftar Kartu Kredit
Sebelum memindahkan ratusan daftar barang ke sebuah sistem, uji langsung alur transaksinya. Aplikasi kasir yang ramah UMKM seharusnya menyediakan **Demo Gratis tanpa login** sehingga Anda bisa langsung mencoba memindai barcode, menghitung kembalian, hingga mencetak struk uji coba dalam hitungan menit.

## 2. Cek Dukungan Printer Thermal Bluetooth 58mm & 80mm
Di kasir toko, kecepatan antrean adalah segalanya. Pastikan aplikasi dapat mencetak struk langsung dari browser Chrome Android ke printer thermal Bluetooth 58mm maupun 80mm tanpa perlu memasang aplikasi jembatan tambahan yang sering terputus.

## 3. Gunakan QRIS Dinamis 0% Potongan Tambahan
Salah satu kebocoran margin terbesar di usaha kecil adalah potongan biaya transaksi aplikasi. Pilih aplikasi POS yang mendukung **QRIS Dinamis langsung ke rekening usaha Anda sendiri** (menggunakan payload QRIS statis milik Anda yang dikunci nominalnya otomatis). Pelanggan tidak perlu mengetik angka manual, antrean cepat, dan dana langsung masuk ke rekening bisnis Anda.

## 4. Wajib Ada Shift Kasir, Stok Opname & Laba Rugi Harian
Pencatatan penjualan saja tidak cukup untuk menjaga kesehatan arus kas. Pastikan 4 fitur kontrol ini tersedia:
- **Shift Kasir & Tutup Buku Harian:** membandingkan uang fisik di laci dengan total penjualan tunai sistem secara otomatis.
- **Stok Opname Fisik:** memudahkan pengecekan selisih barang di rak vs catatan komputer per minggu atau per bulan.
- **Harga Modal (HPP) & Laba Kotor:** mengetahui produk mana yang paling laku sekaligus paling menguntungkan.
- **Export Excel / Backup Mandiri:** agar data penjualan dan stok selalu berada dalam kendali penuh pemilik usaha.

## 5. Pilih Skema Biaya yang Transparan & Tidak Memberatkan
Jika usaha baru merintis, hindari kontrak langganan mahal yang memberatkan biaya operasional bulanan. Di ekosistem **mdigi.my.id**, Anda bisa mencoba Demo Gratis seluruh fitur kasir tanpa login, lalu mengaktifkan akun cloud dengan **kontribusi sukarela seikhlasnya** tiap 1 bulan untuk perawatan server—atau memilih **Beli Putus White-Label** sekali bayar untuk dipasang di domain milik sendiri.`,
      },
      {
        id: 'art-akuntansi-ziswaf-psak-109',
        slug: 'panduan-akuntansi-ziswaf-psak-109-laz-baznas-lazisnu',
        title: 'Panduan Pencatatan ZISWAF Standar PSAK 109 untuk BAZNAS, LAZISNU, LAZISMU & UPZIS',
        excerpt: 'Cara rapi memisahkan Dana Zakat, Infaq/Sedekah, Wakaf, DSKL, dan Hak Amil sesuai PSAK 109, menerbitkan Bukti Setor Zakat (BSZ), hingga mengelola Gerakan Kotak Infaq (KOIN) secara transparan.',
        category: 'lembaga',
        related_app: 'ziswaf',
        cover_image: '',
        author_name: 'Tim Pengabdian mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi lembaga zakat gratis, panduan akuntansi psak 109, software lazisnu lazismu baznas, bukti setor zakat bsz, aplikasi koin infaq upzis',
        is_published: true,
        content: `Kepercayaan muzakki dan donatur adalah aset utama setiap Lembaga Amil Zakat (LAZ), BAZNAS daerah, UPZIS, maupun DKM Masjid. Salah satu kunci utama menjaga amanah tersebut adalah pencatatan keuangan yang tertib sesuai **PSAK 109 (Akuntansi Zakat dan Infak/Sedekah)**.

Sayangnya, masih banyak pengurus UPZIS ranting atau LAZ lokal yang mencampur seluruh penerimaan zakat, infaq kotak keliling, dan dana operasional amil dalam satu buku kas umum.

## 1. Prinsip Utama PSAK 109: Pemisahan Ledger Dana
Dalam standar PSAK 109, setiap jenis dana memiliki hukum syariah dan peruntukan yang berbeda sehingga **tidak boleh tercampur**:
- **Dana Zakat:** hanya boleh disalurkan kepada 8 Asnaf (Fakir, Miskin, Amil, Muallaf, Riqab, Gharimin, Fisabilillah, Ibnu Sabil).
- **Dana Infaq / Sedekah (Terikat & Tidak Terikat):** lebih fleksibel untuk program sosial, pendidikan, kesehatan, dan dakwah.
- **Dana Wakaf:** pokok aset/uang harus dijaga utuh, sedangkan hasil manfaatnya disalurkan kepada Mauquf 'Alaih.
- **Dana Sosial Keagamaan Lainnya (DSKL) & Non-Halal:** dipisahkan secara tegas dalam akun tersendiri.
- **Dana Amil:** hak operasional pengelola yang dihitung proporsional (maksimal 12,5% dari Zakat atau 20% dari Infaq sesuai kebijakan lembaga).

## 2. Terbitkan Bukti Setor Zakat (BSZ) Bernomor Resmi
Muzakki yang menunaikan zakat melalui lembaga resmi berhak menerima **Bukti Setor Zakat (BSZ)** lengkap dengan NPWZ, jenis zakat (Profesi/Maal/Fitrah/Emas), dan nominal bersih. Selain meningkatkan kredibilitas, BSZ yang sah juga dapat digunakan muzakki sebagai pengurang penghasilan kena pajak (PPh).

## 3. Digitalisasi Gerakan Kotak Infaq / KOIN UPZIS
Bagi pengelola ranting seperti program Koin NU atau kaleng infaq bulanan, pencatatan manual di kertas sering memicu selisih saat rekap akhir bulan. Dengan sistem digital per ranting & kolektor, setiap penarikan kotak langsung tercatat per donatur, terakumulasi otomatis ke **Dana Infaq**, dan kuitansi terima dapat dikirim via WhatsApp 1-klik.

## 4. Survei Kelayakan Mustahik 8 Asnaf & BAST Penyaluran
Agar penyaluran tepat sasaran dan bebas tumpang tindih, catat profil mustahik berdasarkan NIK/KK, kategori 8 Asnaf, hasil survei lapangan, serta cetak **Berita Acara Serah Terima (BAST) A4** untuk 5 Pilar Program (Kemanusiaan, Kesehatan, Pendidikan, Ekonomi Produktif, dan Dakwah).

## 5. Mulai Transparansi ZISWAF Lebih Mudah
Seluruh alur di atas—mulai dari pemisahan ledger PSAK 109, cetak BSZ A5/58mm, modul Koin Infaq, hingga Portal Muzakki dengan Kalkulator Zakat—sudah tersedia siap pakai di **mdigi ZISWAF & LAZ** yang bisa dicoba gratis sekarang juga.`,
      },
      {
        id: 'art-stok-opname-toko-apotek',
        slug: 'cara-stok-opname-toko-dan-apotek-anti-selisih',
        title: 'Cara Stok Opname Toko & Apotek Anti Selisih + Cek Obat Mendekati Kedaluwarsa (ED)',
        excerpt: 'Langkah praktis melakukan stok opname fisik tanpa harus menutup toko seharian, memantau batch & tanggal kedaluwarsa obat (FEFO), serta memperbaiki selisih stok secara rapi.',
        category: 'kesehatan',
        related_app: 'apotek',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-11',
        seo_keywords: 'cara stok opname apotek, aplikasi apotek stok opname gratis, cara cek obat kadaluarsa fefo, manajemen stok obat batch ed',
        is_published: true,
        content: `Stok barang yang tercatat di komputer sering berbeda dengan jumlah fisik di rak. Di apotek dan toko ritel, selisih stok bukan hanya menggerus omzet, tetapi juga berisiko menyebabkan obat kedaluwarsa (Expired Date / ED) terlanjur terjual atau menumpuk tak terpantau.

Dengan metode stok opname yang terstruktur, pemeriksaan stok dapat dilakukan cepat tanpa harus menghentikan layanan pelanggan.

## 1. Terapkan Metode Cycle Counting (Per Rak / Kategori)
Daripada menunggu akhir tahun lalu menutup toko selama 2 hari, lakukan **stok opname parsial (cycle counting)**:
- **Minggu 1:** Obat keras, resep dokter & produk bernilai tinggi (fast-moving).
- **Minggu 2:** Obat bebas (OTC), vitamin & suplemen.
- **Minggu 3:** Alat kesehatan, kosmetik & produk harian.
- **Minggu 4:** Audit khusus produk mendekati ED (3–6 bulan ke depan).

## 2. Pisahkan Nomor Batch & Tanggal Kedaluwarsa (FEFO)
Untuk apotek, prinsip **FEFO (First Expired, First Out)** jauh lebih penting daripada FIFO biasa. Catat nomor batch dan tanggal ED setiap kali faktur PBF diterima. Sistem kasir apotek yang baik akan memberi peringatan otomatis jauh hari sebelum obat melewati masa edar, sehingga apoteker bisa segera melakukan retur ke distributor atau promo percepatan keluar.

## 3. Gunakan Scanner Barcode Kamera HP Saat Menghitung Rak
Mengetik nama obat satu per satu rawan salah baca antara dosis 500mg dan 250mg. Gunakan fitur **Scanner Barcode kamera HP** untuk memindai kemasan langsung di rak, lalu masukkan jumlah fisik aktual. Sistem akan langsung menghitung selisih (surplus/minus) beserta nilai rupiahnya.

## 4. Catat Alasan Penyesuaian dalam Audit Trail
Setiap koreksi stok hasil opname wajib memiliki keterangan jelas (misalnya: rusak kemasan, retur PBF, salah input satuan strip vs box, atau hilang). Riwayat penyesuaian ini akan sangat membantu pemilik usaha melakukan evaluasi SOP kasir dan gudang.

## 5. Uji Coba Modul Stok Opname & Batch ED Secara Gratis
Anda bisa mencoba alur kasir resep, pemantauan batch ED otomatis, hingga berita acara **Stok Opname Fisik** di **mdigi Apotek** secara gratis tanpa login sebelum menerapkannya di apotek Anda.`,
      },
      {
        id: 'art-billing-wifi-rtrwnet-mikrotik',
        slug: 'cara-kelola-tagihan-wifi-rt-rw-net-mikrotik-otomatis',
        title: 'Cara Kelola Tagihan WiFi RT/RW Net & MikroTik Tanpa Pusing Pelanggan Telat Bayar',
        excerpt: 'Tips praktis menata billing pelanggan PPPoE RT/RW Net: generate tagihan bulanan massal, pengingat WA sebelum jatuh tempo, auto-isolir MikroTik REST API, dan cetak voucher hotspot 58mm.',
        category: 'jasa',
        related_app: 'rtrwnet',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-11',
        seo_keywords: 'aplikasi billing rt rw net gratis, billing mikrotik rest api, cara isolir pelanggan pppoe otomatis, aplikasi tagihan wifi bulanan qris',
        is_published: true,
        content: `Saat jumlah pelanggan WiFi rumahan (RT/RW Net) masih di bawah 25 rumah, mencatat tagihan di buku tulis atau spreadsheet masih terasa mudah. Namun begitu pelanggan tembus 50 hingga ratusan rumah, menagih manual satu per satu, mengecek bukti transfer, hingga mengisolir pelanggan telat di Winbox bisa menyita seluruh waktu teknisi.

Berikut 5 langkah membangun sistem billing RT/RW Net yang rapi dan otomatis.

## 1. Standarkan Tanggal Jatuh Tempo & Generate Tagihan Massal
Kelompokkan pelanggan PPPoE berdasarkan tanggal jatuh tempo (misalnya tanggal 5, 10, atau 20 setiap bulan). Gunakan fitur **Generator Tagihan Bulanan Massal 1-Klik** di awal bulan agar seluruh invoice tercipta otomatis tanpa ada pelanggan yang terlewat ditagih.

## 2. Kirim Pengingat WhatsApp H-3 Lengkap Link QRIS Dinamis
Pelanggan sering telat membayar bukan karena tidak mau bayar, melainkan lupa tanggal atau malas mengetik nomor rekening. Kirim pesan pengingat ramah via WhatsApp yang langsung mencantumkan paket, nominal tagihan, dan **QRIS Dinamis 0% potongan** agar pelanggan cukup scan dari m-banking atau e-wallet mereka.

## 3. Integrasikan Auto-Isolir dengan MikroTik REST API
Untuk pelanggan yang melewati masa tenggang, hindari memutus kabel secara manual. Hubungkan aplikasi billing ke router via **MikroTik REST API (RouterOS v7)** atau ekspor script otomatis untuk memindahkan profil PPPoE ke profil *isolir* secara instan—dan otomatis aktif kembali begitu tagihan dinyatakan lunas.

## 4. Petakan Port ODP & Tiket Gangguan Teknisi
Jangan biarkan teknisi menebak-nebak jalur fiber saat ada komplain lampu merah (LOS). Catat nama ODP, nomor port, serta alamat rumah di profil pelanggan. Setiap laporan gangguan masuk ke **Tiket Teknisi** lengkap dengan status pengerjaan agar kualitas layanan terjaga.

## 5. Kelola Voucher Hotspot & Pembukuan dalam Satu Tempat
Jika Anda juga menjual voucher WiFi harian/mingguan lewat warung mitra, gunakan generator **Batch Voucher Hotspot** siap cetak 58mm agar pemasukan PPPoE dan voucher langsung masuk ke Buku Kas Umum (BKU) yang sama. Coba langsung demo gratis **mdigi Billing WiFi RT/RW Net** sekarang.`,
      },
      {
        id: 'art-rekam-medis-soap-icd10-klinik',
        slug: 'panduan-rekam-medis-soap-icd-10-klinik-dan-bidan',
        title: 'Panduan Penerapan Rekam Medis Elektronik SOAP & ICD-10 di Klinik Pratama dan Praktik Bidan',
        excerpt: 'Memahami alur rekam medis elektronik standar SOAP dan kode diagnosa ICD-10 yang cepat dipakai dokter & bidan, antrean poli rapi, hingga kasir tindakan dan obat terintegrasi.',
        category: 'kesehatan',
        related_app: 'klinik',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-10',
        seo_keywords: 'aplikasi klinik gratis, rekam medis elektronik soap icd 10, aplikasi bidan praktik mandiri gratis, software klinik pratama qris',
        is_published: true,
        content: `Transformasi ke Rekam Medis Elektronik (RME) menjadi kebutuhan mendesak bagi klinik pratama, praktik dokter umum, maupun Praktik Mandiri Bidan (PMB). Selain mempercepat pencarian riwayat pasien dibanding map kertas yang menumpuk, RME yang terstruktur juga meningkatkan keselamatan pasien.

## 1. Struktur Standar Catatan Medis SOAP
Format **SOAP** memudahkan tenaga medis menulis hasil pemeriksaan secara ringkas namun lengkap:
- **S (Subjective):** keluhan utama pasien, durasi gejala, serta riwayat alergi obat.
- **O (Objective):** tanda vital (tekanan darah, suhu, nadi, berat badan) dan temuan pemeriksaan fisik.
- **A (Assessment):** diagnosa kerja berbasis kode standar **ICD-10** (misalnya J06.9 ISPA, I10 Hipertensi Esensial, atau Z34 Pengawasan Kehamilan Normal).
- **P (Plan):** rencana terapi, tindakan medis, resep obat, edukasi, serta jadwal kontrol ulang.

## 2. Alur Cepat dari Pendaftaran ke Poli hingga Kasir
Klinik yang ramai membutuhkan koordinasi mulus antara resepsionis, dokter/bidan, dan apotek/kasir:
1. Resepsionis mendaftarkan pasien baru atau memanggil data pasien lama via nomor RM/HP lalu memasukkan ke antrean poli.
2. Dokter atau bidan melihat riwayat kunjungan sebelumnya, mengisi catatan SOAP + ICD-10, serta memilih tindakan & obat.
3. Kasir otomatis menerima rincian tagihan tindakan + obat tanpa perlu membaca tulisan tangan yang rawan keliru.

## 3. Jadwal Kontrol & Pengingat WhatsApp Pasien
Untuk layanan KIA/KB bidan, imunisasi anak, maupun pasien kronis, kirim pengingat jadwal kontrol otomatis melalui WhatsApp. Langkah sederhana ini sangat membantu kepatuhan pengobatan sekaligus meningkatkan retensi kunjungan pasien.

## 4. Coba Gratis Alur Klinik SOAP & ICD-10
Anda dapat langsung menguji pendaftaran pasien, antrean poli, input SOAP & ICD-10, cetak resep, hingga pembayaran QRIS 0% melalui Demo Gratis **mdigi Klinik & Bidan**.`,
      },
      {
        id: 'art-ppdb-online-spp-sekolah-pesantren',
        slug: 'cara-mengatur-ppdb-online-dan-spp-sekolah-pesantren',
        title: 'Cara Mengatur PPDB Online, Pembayaran SPP & Tabungan Siswa agar Bendahara Sekolah Bebas Lembur',
        excerpt: 'Panduan digitalisasi administrasi sekolah, madrasah, dan pesantren: formulir PPDB/PSB Online tanpa tumpukan berkas, tagihan SPP otomatis via WA + QRIS, dan transparansi BKU untuk kepala sekolah.',
        category: 'pendidikan',
        related_app: 'sekolah',
        cover_image: '',
        author_name: 'Tim Pengabdian mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-10',
        seo_keywords: 'aplikasi spp sekolah gratis, aplikasi ppdb online gratis, aplikasi pesantren tahfidz psb online, aplikasi tabungan siswa dan bku',
        is_published: true,
        content: `Setiap memasuki tahun ajaran baru dan awal bulan, meja tata usaha serta bendahara sekolah maupun pondok pesantren hampir selalu penuh dengan tumpukan formulir pendaftaran, kartu SPP kertas, dan rekap mutasi transfer orang tua yang tidak mencantumkan nama siswa.

Digitalisasi administrasi pendidikan sebenarnya tidak harus mahal atau rumit. Berikut tahapan praktis yang bisa langsung diterapkan.

## 1. Buka Pendaftaran PPDB / PSB Online Terpusat
Gantikan formulir kertas dengan link pendaftaran online resmi sekolah atau pesantren. Orang tua mengisi data calon siswa/santri dari HP, panitia memverifikasi kelengkapan berkas serta status seleksi, lalu data pendaftar yang **Diterima** langsung dikonversi menjadi data siswa aktif hanya dengan 1 klik tanpa mengetik ulang.

## 2. Tagihan SPP Rutin & Bebas dengan Kwitansi Instan
Pisahkan **tagihan rutin bulanan** (SPP / Syahriah pondok) dan **tagihan bebas** (daftar ulang, seragam, kegiatan studi, atau buku paket). Ketika wali murid membayar di loket maupun melalui QRIS Dinamis, kwitansi digital langsung tercetak di printer 58mm/A5 dan dapat dikirim ke WhatsApp wali murid.

## 3. Sediakan Portal Wali Murid Mandiri (Cek NIS)
Salah satu penyebab chat bendahara membludak adalah pertanyaan *"Bu, anak saya bulan kemarin sudah bayar SPP belum?"*. Dengan **Portal Wali Murid**, orang tua cukup memasukkan NIS/NISN siswa untuk mengecek riwayat lunas, sisa tunggakan, serta saldo tabungan siswa kapan saja secara transparan.

## 4. Akses Read-Only Kepala Sekolah & Buku Kas Umum (BKU)
Setiap penerimaan SPP, daftar ulang, maupun pembayaran gaji guru otomatis membentuk **Buku Kas Umum (BKU)** lengkap dengan grafik pemasukan vs pengeluaran. Kepala Sekolah atau Ketua Yayasan cukup diberikan akun **Read-Only** untuk memantau laporan secara real-time tanpa risiko data terubah.

## 5. Mulai Gratis Tanpa Beban Biaya Awal
Baik untuk SDIT, SMP/SMA, Madrasah, maupun Pondok Pesantren Tahfidz, Anda dapat mencoba langsung Demo Gratis **mdigi Sekolah** dan **mdigi Pesantren** hari ini—lalu menggunakannya dengan kontribusi sukarela tiap 1 bulan atau lisensi Beli Putus di domain sekolah sendiri.`,
      },
      {
        id: 'art-qr-menu-self-order-cafe-resto',
        slug: 'cara-membuat-qr-menu-self-order-cafe-resto-gratis',
        title: 'Cara Membuat QR Menu Self-Order & Layar Dapur (KDS) untuk Cafe dan Resto Tanpa Biaya Mahal',
        excerpt: 'Panduan lengkap menata cafe & kedai kopi modern: QR Self-Order langsung dari meja, Open Bill & Split Bill, Layar Dapur/Barista (KDS), serta kontrol stok bahan baku berbasis resep.',
        category: 'umkm',
        related_app: 'caferesto',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi kasir cafe gratis, qr menu self order gratis, aplikasi resto kds split bill, cara buat menu barcode meja cafe, kasir coffee shop android',
        is_published: true,
        content: `Saat jam makan siang atau malam minggu tiba, antrean di meja kasir cafe sering memanjang hanya karena pelanggan baru memilih menu saat berdiri di depan kasir. Akibatnya, pesanan salah catat, barista kewalahan membaca kertas bon, dan meja berputar lebih lambat.

Kabar baiknya, teknologi **QR Menu Self-Order** dan **Kitchen Display System (KDS)** kini tidak lagi eksklusif untuk jaringan restoran besar.

## 1. Pasang QR Menu Self-Order di Setiap Meja
Cukup cetak stiker QR per nomor meja (Meja 01, Meja 02, dst.). Pelanggan duduk, scan QR dari kamera HP mereka, melihat foto menu + varian es/gula/level pedas, lalu mengirim pesanan langsung ke kasir tanpa harus menginstal aplikasi apa pun.

## 2. Gunakan Open Bill & Split Bill Anti Ribet
Nongkrong bareng teman atau rekan kerja hampir selalu berujung pada permintaan *"Mbak, bisa pisah nota nggak?"*. Dengan fitur **Denah Meja & Open Bill**, pelanggan bisa menambah pesanan berkali-kali selama duduk, lalu saat membayar kasir cukup memilih menu per orang dengan **Split Bill** dan mencetak struk thermal 58mm secara terpisah.

## 3. Pisahkan Layar Dapur & Barista (KDS)
Gantikan kertas pesanan dapur yang mudah basah atau terselip dengan **Layar Dapur (KDS)** di tablet/HP bekas. Pesanan makanan otomatis tampil di dapur, sementara pesanan minuman langsung muncul di meja barista lengkap dengan status *Menunggu → Dimasak → Siap Saji*.

## 4. Kontrol HPP dengan Stok Bahan Baku Berbasis Resep
Kebocoran terbesar bisnis F&B sering terjadi pada biji kopi, susu UHT, sirup, dan daging. Atur resep per menu (misalnya 1 Es Kopi Susu = 18g kopi + 120ml susu + 1 cup) agar setiap penjualan langsung memotong stok bahan baku secara otomatis.

## 5. Coba Langsung Demo Gratis Cafe & Resto
Uji alur Denah Meja, QR Self-Order, KDS, PB1/Service Charge, hingga QRIS Dinamis 0% potongan melalui Demo Gratis **mdigi Cafe & Resto** sekarang juga.`,
      },
      {
        id: 'art-kelola-bisnis-kost-tagihan-wa',
        slug: 'cara-kelola-bisnis-kost-dan-tagihan-sewa-otomatis-whatsapp',
        title: 'Cara Kelola Bisnis Kost & Kontrakan: Hitung Listrik kWh, Tagihan Sewa WA & Surat Kontrak',
        excerpt: 'Strategi pemilik kost & kontrakan agar arus kas selalu lancar: denah kamar per lantai, hitung otomatis meteran listrik kWh & air, denda telat, deposit, hingga kirim tagihan 1-klik ke WhatsApp.',
        category: 'jasa',
        related_app: 'kost',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi pengelola kost android gratis, cara kelola bisnis kost anti nunggak, tagihan kost otomatis whatsapp, hitung listrik kwh kost, surat kontrak sewa kost',
        is_published: true,
        content: `Bisnis kost dan kontrakan sering dianggap sebagai *passive income*, tetapi tanpa pencatatan yang rapi, pemilik kost justru pusing setiap awal bulan: lupa siapa yang sudah bayar, salah hitung meteran listrik kWh, hingga uang deposit yang tidak tercatat saat penghuni keluar.

Berikut sistem pengelolaan kost modern yang mudah diterapkan baik untuk 5 kamar maupun 100+ kamar.

## 1. Pantau Okupansi Lewat Denah Kamar Interaktif per Lantai
Visualisasi status kamar (**Terisi**, **Kosong Siap Huni**, **Jatuh Tempo**, atau **Perbaikan**) membantu pemilik maupun penjaga kost menjawab calon penyewa dengan cepat tanpa harus berkeliling mengecek kunci kamar satu per satu.

## 2. Generate Tagihan Bulanan Massal + Kalkulator Listrik kWh
Jika kamar menggunakan sub-meteran listrik atau air, cukup masukkan angka meteran akhir bulan—sistem akan otomatis menghitung selisih kWh dikali tarif per kWh dan menggabungkannya dengan biaya sewa kamar, iuran sampah/WiFi, serta denda keterlambatan jika ada.

## 3. Kirim Invoice & QRIS Dinamis 1-Klik ke WhatsApp Penghuni
Kirim rincian tagihan rapi ke WhatsApp masing-masing penghuni 3 hari sebelum tanggal jatuh tempo. Lampirkan **QRIS Dinamis 0% potongan** sehingga penghuni bisa langsung membayar saat itu juga dan menerima kuitansi lunas digital.

## 4. Tertibkan Surat Kontrak A4, Deposit & Tiket Komplain
Catat foto identitas, tanggal Check-In/Out, dan nominal uang jaminan (deposit) dalam **Surat Perjanjian Sewa Kost A4** siap cetak. Sediakan juga catatan keluhan fasilitas (AC bocor, lampu mati, kunci rusak) agar perawatan gedung tetap terjaga dan penghuni betah memperpanjang sewa.

## 5. Coba Demo Gratis Pengelola Kost & Kontrakan
Lihat langsung bagaimana denah kamar, kalkulator kWh, surat kontrak A4, dan Portal Penghuni bekerja di Demo Gratis **mdigi Kost & Kontrakan**.`,
      },
      {
        id: 'art-booking-lapangan-padel-futsal',
        slug: 'cara-sistem-booking-lapangan-padel-futsal-badminton-anti-bentrok',
        title: 'Cara Mengatur Jadwal Booking Lapangan Padel, Futsal & Badminton Anti Double-Booking',
        excerpt: 'Panduan pengelola GOR & arena olahraga: matriks jadwal per jam anti bentrok, pisahkan tarif Reguler vs Prime-Time, kelola DP QRIS, member kuota jam, hingga kasir sewa raket & kantin.',
        category: 'jasa',
        related_app: 'olahraga',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-11',
        seo_keywords: 'aplikasi booking lapangan padel gratis, sistem booking lapangan futsal badminton, tarif prime time lapangan olahraga, jadwal lapangan anti bentrok, kasir gor olahraga',
        is_published: true,
        content: `Tren olahraga **Padel**, **Badminton**, **Futsal**, hingga **Mini Soccer** membuat jadwal penyewaan lapangan semakin padat—terutama di jam sore hingga malam hari dan akhir pekan. Kesalahan paling fatal yang merusak reputasi pengelola GOR adalah **double-booking** akibat admin salah menulis jam di buku agenda atau chat WhatsApp yang tertumpuk.

## 1. Gunakan Matriks Jadwal Lapangan per Jam dengan Validasi Otomatis
Setiap slot lapangan (Court 1, Court 2, dst.) harus terlihat jelas dalam tampilan matriks jam dari buka hingga tutup. Sistem otomatis menolak jika ada dua penyewa memesan lapangan dan jam yang tumpang tindih.

## 2. Pisahkan Tarif Reguler (Pagi/Siang) vs Prime-Time (Sore/Weekend)
Optimalkan pendapatan arena dengan skema harga dinamis:
- **Jam Reguler (07.00–16.00):** tarif lebih terjangkau untuk menarik komunitas pagi, pelajar, atau sesi latihan rutin.
- **Jam Prime-Time (16.00–23.00 & Akhir Pekan):** tarif premium dihitung otomatis oleh sistem tanpa admin perlu menghafal tabel harga.

## 3. Wajibkan DP Cepat via QRIS Dinamis 0% untuk Cegah Cancel Mendadak
*Hit-and-run booking* (pesan slot tapi batal mendadak) membuat lapangan kosong saat jam ramai. Terapkan DP minimal 50% menggunakan **QRIS Dinamis 0% potongan**—slot baru terkunci penuh setelah DP terverifikasi, lalu sisanya dilunasi di lokasi dengan cetak struk 58mm.

## 4. Tambah Pendapatan dari Member Kuota Jam, Sewa Raket & Kantin Mini
Jangan hanya mengandalkan sewa lapangan. Catat paket **Member Bulanan / Kuota Jam** yang otomatis terpotong saat bermain, plus kasir terintegrasi untuk sewa raket padel/bola, shuttlecock, air mineral, dan minuman isotonik agar omzet kantin ikut terekap rapi.

## 5. Uji Coba Matriks Booking Lapangan Gratis
Coba langsung simulasi booking lapangan Padel, Badminton, dan Futsal beserta Portal Cek Jadwal Pemain di Demo Gratis **mdigi Booking Lapangan**.`,
      },
      {
        id: 'art-laporan-kas-rtrw-dkm-masjid',
        slug: 'cara-membuat-laporan-kas-rt-rw-dan-dkm-masjid-transparan-online',
        title: 'Cara Membuat Laporan Kas RT/RW, Iuran Warga (IPL) & Keuangan DKM Masjid yang Transparan via HP',
        excerpt: 'Panduan pengurus RT/RW, perumahan, dan DKM Masjid: buat tagihan IPL bulanan massal 1-klik, pisahkan 4 pos kas masjid, cetak Surat Pengantar A4 bernomor, dan buka Portal Transparansi Warga.',
        category: 'lembaga',
        related_app: 'warga',
        cover_image: '',
        author_name: 'Tim Pengabdian mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-11',
        seo_keywords: 'aplikasi kas rt rw gratis, aplikasi iuran warga ipl qris, contoh laporan keuangan dkm masjid transparan, surat pengantar rt rw digital, aplikasi perumahan warga',
        is_published: true,
        content: `Salah satu kunci kerukunan lingkungan perumahan, RT/RW, maupun jamaah masjid adalah **transparansi keuangan**. Ketika warga dapat melihat dengan jelas berapa total iuran keamanan/sampah yang terkumpul dan untuk apa saja dana kas digunakan, partisipasi warga pun meningkat drastis.

## 1. Buat Tagihan IPL / Iuran Warga Bulanan Massal dalam 1 Klik
Bendahara RT/RW tidak perlu lagi menulis kartu iuran satu per satu setiap awal bulan. Daftarkan data Kepala Keluarga (KK) & nomor blok rumah, tentukan nominal IPL (Keamanan, Kebersihan/Sampah, Kas Sosial), lalu generate tagihan bulanan serentak lengkap dengan pengingat WhatsApp & pembayaran **QRIS Dinamis 0%**.

## 2. Pisahkan 4 Pos Kas DKM Masjid secara Amanah
Untuk pengurus DKM Masjid atau Mushola, pisahkan pembukuan agar tidak bercampur antar peruntukan:
- **Kas Operasional Masjid:** listrik, air, marbot, konsumsi kajian, dan kebersihan.
- **Kas Pembangunan & Renovasi:** dana khusus perbaikan sarana ibadah.
- **Kas Sosial & Santunan Yatim/Dhuafa:** zakat/infaq khusus bantuan warga.
- **Kas Qurban & Hari Besar Islam (PHBI):** pencatatan terpisah jelang Ramadhan & Idul Adha.

## 3. Terbitkan Surat Pengantar RT/RW A4 Bernomor Resmi Otomatis
Warga sering membutuhkan Surat Pengantar untuk mengurus KTP, KK, SKCK, atau domisili. Dengan template digital bernomor registrasi otomatis, Ketua RT cukup mengisi data dari HP dan langsung mencetak PDF rapi siap tanda tangan.

## 4. Bagikan Portal Transparansi Warga ke Grup WhatsApp RT
Bagikan link **Portal Transparansi Warga** di grup WA lingkungan agar warga bisa mengecek status lunas iuran rumah masing-masing sekaligus melihat ringkasan saldo kas masuk & keluar kapan saja. Coba gratis langsung di **mdigi Kas RT/RW & DKM Masjid**.`,
      },
      {
        id: 'art-manifest-rooming-travel-umroh',
        slug: 'cara-mengatur-manifest-jamaah-rooming-list-travel-umroh',
        title: 'Cara Mengatur Manifest Jamaah, Rooming List, Label Koper QR & Cicilan Tabungan Travel Umroh',
        excerpt: 'Panduan operasional biro travel umroh & halal tour (PPIU): cek paspor kedaluwarsa < 7 bulan otomatis, atur Rooming List hotel Quad/Triple/Double, cetak Label Koper QR, dan hitung komisi agen syiar.',
        category: 'jasa',
        related_app: 'umroh',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-10',
        seo_keywords: 'aplikasi travel umroh gratis, cara buat rooming list umroh, sistem manifest jamaah dan paspor umroh, label koper qr umroh, aplikasi tabungan umroh',
        is_published: true,
        content: `Mengelola satu kloter keberangkatan umroh berisi 45 jamaah berarti menangani puluhan dokumen krusial sekaligus: paspor, KTP, KK, buku nikah, kartu vaksin meningitis, visa, tiket pesawat, kamar hotel Makkah–Madinah, hingga koper bagasi. Jika masih mengandalkan file Excel terpisah, risiko satu paspor terlewat atau salah pasangan kamar sangat tinggi.

## 1. Checklist Dokumen & Deteksi Otomatis Paspor < 7 Bulan
Syarat mutlak penerbitan visa umroh adalah masa berlaku paspor minimal 6–7 bulan sebelum keberangkatan. Gunakan sistem yang memberi **peringatan otomatis** begitu ada jamaah dengan masa berlaku paspor mendekati batas aman agar tim operasional bisa segera mengarahkan perpanjangan ke Imigrasi.

## 2. Susun Rooming List Hotel (Quad / Triple / Double) & Manifest A4
Kelompokkan jamaah berdasarkan keluarga/mahram dan pilihan tipe kamar (Quad ber-4, Triple ber-3, Double ber-2) untuk hotel Madinah dan Makkah. Dari satu data terpusat, Anda bisa langsung mencetak **Manifest Jamaah A4** dan **Rooming List** untuk diserahkan ke muthawwif dan pihak hotel.

## 3. Cetak Label Koper QR untuk Mencegah Bagasi Tertukar
Di bandara Jeddah atau hotel yang ramai, koper jamaah sering tertukar. Cetak **Label Koper dilengkapi QR Code** berisi nama jamaah, nomor kloter, hotel, dan kontak tour leader sehingga memudahkan identifikasi cepat saat bongkar muat bagasi.

## 4. Catat Tabungan Cicilan Jamaah & Komisi Agen Syiar Otomatis
Banyak jamaah mendaftar lewat program tabungan umroh bertahap. Rekam setiap setoran cicilan lengkap dengan kwitansi A5/58mm dan QRIS 0%, pantau sisa pelunasan sebelum H-30, serta hitung komisi **Agen / Syiar** otomatis yang langsung tercatat ke Buku Kas Umum (BKU) saat dicairkan.

## 5. Coba Gratis Alur Travel Umroh & Portal Jamaah
Uji langsung manajemen kloter, checklist dokumen, Rooming List, Label Koper QR, dan Portal Jamaah Mandiri di Demo Gratis **mdigi Travel Umroh**.`,
      },
      {
        id: 'art-hitung-gaji-bpjs-pph21-ter-umkm',
        slug: 'panduan-hitung-gaji-karyawan-bpjs-pph-21-ter-umkm',
        title: 'Panduan Praktis Hitung Gaji Karyawan UMKM, Potongan BPJS & PPh 21 TER + Absensi GPS Online',
        excerpt: 'Cara mudah menghitung payroll karyawan setiap bulan: rekap absensi GPS & swafoto, lembur/cuti, potongan BPJS Kesehatan & Ketenagakerjaan, PPh 21 Tarif Efektif Rata-rata (TER), hingga kirim slip gaji ke WA.',
        category: 'lembaga',
        related_app: 'hris',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-10',
        seo_keywords: 'aplikasi hris payroll gratis, cara hitung pph 21 ter karyawan umkm, aplikasi absensi gps swafoto gratis, slip gaji karyawan whatsapp, software penggajian umkm',
        is_published: true,
        content: `Saat tim berkembang dari 3 orang menjadi 15 atau 50 karyawan, menghitung absensi, keterlambatan, lembur, potongan BPJS, hingga pajak PPh 21 secara manual di spreadsheet setiap tanggal 25 sering menyita waktu berhari-hari dan rawan salah hitung.

## 1. Beralih ke Absensi GPS Geofencing & Swafoto di HP Karyawan
Tidak perlu membeli mesin fingerprint mahal untuk setiap cabang. Dengan **Absensi Online GPS Geofencing & Swafoto**, karyawan cukup melakukan clock-in dan clock-out dari HP masing-masing ketika berada di dalam radius lokasi kantor/toko yang ditentukan.

## 2. Terapkan Approval Cuti, Izin & Lembur Digital
Setiap pengajuan cuti tahunan, izin sakit, atau surat perintah lembur tercatat rapi lengkap dengan status persetujuan atasan. Data jam lembur dan potongan absen otomatis tersambung ke perhitungan payroll akhir bulan tanpa input ulang.

## 3. Hitung BPJS & PPh 21 TER (Tarif Efektif Rata-rata) Otomatis
Sesuai aturan perpajakan terbaru, pemotongan PPh 21 bulanan menggunakan skema **TER (Kategori A, B, atau C berdasarkan status PTKP TK/0, K/0, K/1, dst.)**. Pastikan sistem payroll Anda menghitung:
- Gaji pokok, tunjangan tetap, tunjangan makan/transport, dan upah lembur.
- Iuran BPJS Kesehatan (1% karyawan / 4% perusahaan) dan BPJS Ketenagakerjaan (JHT, JP, JKK, JKM).
- Potongan PPh 21 TER, kasbon karyawan, dan keterlambatan secara transparan.

## 4. Cetak & Kirim Slip Gaji PDF 1-Klik ke WhatsApp Karyawan
Setelah payroll disetujui, kirim rincian **Slip Gaji resmi** langsung ke WhatsApp masing-masing karyawan sekaligus rekap total pengeluaran gaji ke Buku Kas Umum (BKU) perusahaan. Coba langsung di Demo Gratis **mdigi HRIS & Payroll**.`,
      },
      {
        id: 'art-kelola-laundry-kiloan-anti-tertukar',
        slug: 'cara-meningkatkan-omzet-laundry-kiloan-nota-whatsapp-otomatis',
        title: '7 Cara Mengelola Usaha Laundry Kiloan Anti Tertukar + Kirim Nota & Status Cucian ke WA',
        excerpt: 'Tips praktis pemilik laundry kiloan & satuan: sistem tracking 4 tahap cucian, cetak nota thermal 58mm, pengingat WA otomatis saat cucian siap ambil, hingga paket deposit/member pelanggan.',
        category: 'umkm',
        related_app: 'laundry',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-09',
        seo_keywords: 'aplikasi kasir laundry gratis, cara kelola usaha laundry kiloan anti tertukar, nota laundry whatsapp otomatis, cetak struk laundry 58mm, aplikasi laundry android',
        is_published: true,
        content: `Keluhan paling sering terjadi di usaha laundry kiloan maupun satuan bukanlah soal wangi parfum, melainkan **pakaian tertukar**, **nota kertas hilang**, dan **pelanggan tidak tahu cuciannya sudah selesai**.

Berikut 7 kebiasaan operasional yang langsung menaikkan kepercayaan pelanggan dan mempercepat perputaran kas outlet laundry Anda.

## 1. Catat Jumlah Potong Baju & Catatan Khusus Sejak Terima Order
Selain menimbang berat (kg), biasakan kasir menghitung jumlah helai pakaian serta menuliskan catatan khusus (misalnya: *kemeja putih luntur, noda tinta di saku, bedcover king*) langsung di nota digital agar terhindar dari komplain saat pengambilan.

## 2. Gunakan Papan Tracking Status 4 Tahap
Pisahkan alur kerja operator cuci dan setrika dengan status yang jelas: **Diterima → Dicuci/Kering → Disetrika/Packing → Siap Ambil → Selesai**. Pemilik usaha bisa memantau order express yang mendekati tenggat waktu secara real-time.

## 3. Kirim Nota Digital & Notifikasi "Cucian Siap Ambil" via WhatsApp
Gantikan nota karbon tulis tangan yang mudah pudar. Kirim nota order langsung ke WhatsApp pelanggan saat terima barang, lalu klik 1 tombol kirim pesan otomatis begitu cucian masuk status **Siap Ambil** lengkap dengan sisa tagihan jika pelanggan baru membayar DP.

## 4. Cetak Label & Struk Thermal 58mm via Bluetooth
Struk thermal 58mm yang rapi berisi nomor order, nama pelanggan, estimasi selesai, dan rincian layanan bisa langsung ditempel di plastik packing sehingga rak pengambilan tertata rapi dan anti tertukar.

## 5. Sediakan QRIS Dinamis 0% & Kontrol Omzet Harian
Banyak pelanggan datang mengambil cucian tanpa membawa uang tunai pas. Dengan **QRIS Dinamis 0% potongan**, pelunasan cepat tercatat dan langsung masuk ke laporan arus kas harian. Coba gratis sekarang di **mdigi Laundry**.`,
      },
      {
        id: 'art-hitung-shu-rat-koperasi-ksp',
        slug: 'cara-hitung-shu-rat-dan-angsuran-koperasi-simpan-pinjam',
        title: 'Cara Menghitung Bunga Pinjaman Flat vs Menurun dan Pembagian SHU RAT Koperasi Simpan Pinjam',
        excerpt: 'Panduan pengurus Koperasi Simpan Pinjam (KSP): kelola Simpanan Pokok, Wajib & Sukarela, bandingkan simulasi bunga Flat vs Menurun/Anuitas, cetak Akad Pinjaman A4, dan hitung SHU RAT otomatis.',
        category: 'lembaga',
        related_app: 'koperasi',
        cover_image: '',
        author_name: 'Tim Pengabdian mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-09',
        seo_keywords: 'aplikasi koperasi simpan pinjam ksp gratis, cara hitung shu rat koperasi, rumus bunga flat vs menurun koperasi, buku tabungan anggota koperasi digital, surat akad pinjaman koperasi',
        is_published: true,
        content: `Rapat Anggota Tahunan (RAT) adalah momen pembuktian akuntabilitas setiap Koperasi Simpan Pinjam (KSP), Koperasi Karyawan, maupun Koperasi Desa/Syariah. Pengurus sering kewalahan merekap mutasi simpanan wajib 12 bulan, menghitung tunggakan angsuran, hingga membagi **Sisa Hasil Usaha (SHU)** secara adil kepada ratusan anggota.

## 1. Tertibkan 3 Jenis Simpanan Anggota (Pokok, Wajib, Sukarela)
Pastikan saldo setiap anggota terpisah jelas antara:
- **Simpanan Pokok:** dibayarkan sekali saat mendaftar menjadi anggota.
- **Simpanan Wajib:** dibayarkan rutin tiap bulan—gunakan fitur **Batch Tagihan 1-Klik** agar tidak perlu input manual satu per satu.
- **Simpanan Sukarela:** dapat disetor dan ditarik sewaktu-waktu layaknya tabungan anggota lengkap dengan cetak mutasi.

## 2. Pahami Perbedaan Bunga Flat vs Menurun / Anuitas
Sebelum pencairan pinjaman, berikan simulasi jadwal angsuran yang transparan kepada anggota:
- **Bunga Flat:** cicilan pokok dan jasa/bunga tetap sama setiap bulan dari pokok awal, mudah dipahami untuk pinjaman jangka pendek.
- **Bunga Menurun / Efektif:** jasa/bunga dihitung dari sisa pokok pinjaman yang terus berkurang setiap bulan sehingga semakin ringan di akhir tenor.
Setelah disetujui, langsung cetak **Surat Akad Pinjaman A4** sebagai arsip resmi koperasi.

## 3. Rumus Pembagian SHU RAT yang Adil & Otomatis
Sesuai prinsip koperasi, bagian SHU anggota umumnya dibagi menjadi dua komponen utama berdasarkan AD/ART:
1. **Jasa Modal (Simpanan):** proporsional terhadap total Simpanan Pokok + Wajib anggota dibagi total simpanan seluruh anggota.
2. **Jasa Usaha (Transaksi/Pinjaman):** proporsional terhadap kontribusi jasa pinjaman atau transaksi anggota terhadap total pendapatan usaha koperasi.

## 4. Buka Portal Anggota Mandiri untuk Meningkatkan Kepercayaan
Dengan **Portal Anggota**, setiap anggota dapat mengecek saldo simpanan, sisa cicilan angsuran, dan estimasi SHU dari HP masing-masing. Coba langsung seluruh fitur ini di Demo Gratis **mdigi Koperasi Simpan Pinjam (KSP)**.`,
      },
      {
        id: 'art-pamsimas-hippam-gratis',
        slug: 'aplikasi-pamsimas-hippam-gratis-catat-meter-air-desa',
        title: 'Aplikasi PAMSIMAS & HIPPAM Gratis Coba: Cara Catat Meter Air m³, Tarif Progresif & Tagih WA Otomatis',
        excerpt: 'Panduan lengkap pengurus KPSPAMS, HIPPAM, dan BUMDes Air Bersih: catat meteran air pakai HP Android di lapangan, hitung tarif progresif + biaya beban otomatis, cetak struk thermal 58mm & bayar QRIS 0%.',
        category: 'lembaga',
        related_app: 'pamsimas',
        cover_image: '',
        author_name: 'Tim Pengabdian mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi pamsimas gratis, aplikasi hippam android gratis, aplikasi catat meter air desa, aplikasi tagihan air bumdes gratis, software kpspams tarif progresif, struk tagihan air 58mm qris',
        is_published: true,
        content: `Pengurus **KPSPAMS (Kelompok Pengelola Sistem Penyediaan Air Minum dan Sanitasi)**, **HIPPAM**, dan unit usaha air bersih **BUMDes** di seluruh Indonesia sering menghadapi masalah klasik setiap awal bulan: buku catat meter kertas rusak kena hujan, salah hitung selisih kubikasi (m³), hingga rekap tunggakan warga yang memakan waktu berhari-hari.

Kini Anda dapat menggunakan **aplikasi PAMSIMAS & HIPPAM gratis coba** langsung dari HP Android tanpa beli mesin khusus yang mahal.

## 1. Catat Meteran Air m³ Langsung di Lapangan per Blok/Dusun
Petugas pencatat meter cukup membuka daftar pelanggan berdasarkan **Blok / Dusun / RT**, melihat angka meteran bulan lalu secara otomatis, lalu mengetikkan angka meteran terbaru. Sistem langsung menghitung pemakaian kubikasi (**m³ = Meter Kini − Meter Lalu**) dan memvalidasi agar tidak terjadi salah input angka lebih kecil.

## 2. Hitung Tarif Progresif & Biaya Beban (Abonemen) Tanpa Rumus Excel
Agar warga lebih hemat air, mayoritas KPSPAMS menerapkan tarif berjenjang/progresif:
- **0 – 10 m³ pertama:** tarif dasar sosial (misalnya Rp 2.000/m³).
- **11 – 20 m³ berikutnya:** tarif menengah (misalnya Rp 2.500/m³).
- **Di atas 20 m³:** tarif pemakaian tinggi (misalnya Rp 3.500/m³).
- Ditambah **Biaya Beban / Abonemen** bulanan serta denda keterlambatan bila melewati tanggal jatuh tempo.
Semua perhitungan tersebut otomatis selesai dalam 1 detik saat meteran disimpan.

## 3. Cetak Struk Thermal Bluetooth 58mm & Tagih via WhatsApp 1-Klik
Begitu tagihan terbit, petugas dapat langsung mencetak struk lunas di rumah warga menggunakan printer Bluetooth 58mm, atau mengirimkan rincian kubikasi dan nominal tagihan langsung ke WhatsApp pelanggan dalam 1 klik.

## 4. Portal Cek Tagihan Air Mandiri & QRIS Dinamis 0% Potongan
Warga cukup mengetik **Nomor Sambungan Rumah (No. SR)** di Portal Pelanggan untuk mengecek riwayat pemakaian air dan membayar tagihan lewat **QRIS Dinamis gratis potongan (0%)** yang dananya langsung masuk ke rekening kas KPSPAMS/BUMDes. Coba Demo Gratis tanpa login di **mdigi PAMSIMAS & HIPPAM** sekarang.`,
      },
      {
        id: 'art-agen-brilink-konter-gratis',
        slug: 'aplikasi-pembukuan-agen-brilink-konter-pulsa-gratis',
        title: 'Aplikasi Pembukuan Agen BRILink & Konter Pulsa Gratis Coba: Kontrol Multi-Dompet & Laba Admin Anti Selisih',
        excerpt: 'Stop catat manual di buku tulis! Pelajari cara mengelola saldo Laci Tunai, Rekening BRI/BCA/Mandiri, E-Wallet & Server Pulsa otomatis di setiap transaksi tarik tunai dan transfer dengan aplikasi Agen BRILink gratis coba.',
        category: 'jasa',
        related_app: 'brilink',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi pembukuan agen brilink gratis, aplikasi catatan brilink android gratis, pembukuan konter pulsa dan brilink, hitung laba admin brilink otomatis, aplikasi mini atm multi dompet gratis',
        is_published: true,
        content: `Menjalankan usaha **Agen BRILink, Agen BNI46, Mini ATM, sekaligus Konter Pulsa & Top-Up E-Wallet** memiliki tantangan akuntansi yang sangat berbeda dari toko kelontong biasa. Uang pelanggan ratusan juta rupiah keluar-masuk setiap hari, tetapi yang menjadi **laba bersih pemilik agen** hanyalah selisih **biaya admin** dikurangi potongan bank.

Jika pencatatan masih dilakukan di buku tulis, sangat rawan terjadi laci tunai selisih ratusan ribu saat tutup shift malam hari.

## 1. Prinsip Mutasi 2 Dompet Otomatis di Setiap Transaksi
Dengan **aplikasi pembukuan Agen BRILink gratis coba**, setiap jenis transaksi otomatis menggeser saldo dua dompet sekaligus:
- **Tarik Tunai:** Saldo Rekening Bank (BRI/EDC) **bertambah** sebesar nominal + admin, sedangkan **Laci Tunai berkurang** sebesar uang yang diserahkan ke pelanggan.
- **Transfer / Setor Tunai:** Saldo **Laci Tunai bertambah** sebesar nominal + biaya admin, sedangkan Saldo Rekening Bank **berkurang** sebesar nominal + biaya transfer bank.
- **Top-Up DANA/GoPay/OVO & Pulsa/Token PLN:** Saldo Server/E-Wallet berkurang sesuai harga modal, Laci Tunai bertambah sesuai harga jual, dan margin bersih langsung tercatat sebagai **Laba Admin Hari Ini**.

## 2. Tabel Skema Tarif Biaya Admin Otomatis
Tidak perlu lagi kasir bingung menentukan biaya admin atau lupa menagih biaya transfer antarbank. Atur daftar skema admin bertingkat (misal Rp 10rb–1jt = Rp 5.000, Rp 1jt–5jt = Rp 10.000, Rp 5jt–10jt = Rp 15.000) agar setiap kasir menerapkan tarif seragam dan transparan.

## 3. Balancing Pindah Saldo & Tutup Shift Anti Selisih
Saat uang di laci tunai menumpuk atau saldo BRI menipis, catat transaksi **Balancing / Setor ke Bank** agar total aset tunai + digital tetap akurat. Di akhir hari, kasir tinggal mencocokkan total fisik uang laci dengan saldo sistem serta mencetak **Struk Mini ATM Thermal 58mm** untuk setiap pelanggan.

Coba seluruh fitur multi-dompet dan laporan laba admin secara langsung melalui Demo Gratis **mdigi Agen BRILink & Konter** tanpa perlu registrasi.`,
      },
      {
        id: 'art-bank-sampah-digital-gratis',
        slug: 'aplikasi-bank-sampah-digital-gratis-tabungan-nasabah',
        title: 'Aplikasi Bank Sampah Digital Gratis Coba: Timbang Sampah Kg, Buku Tabungan Nasabah & Laporan DLH',
        excerpt: 'Panduan pengurus Bank Sampah Unit (BSU), PKK, RT/RW & Karang Taruna: kelola setor timbang sampah per jenis, buku tabungan nasabah, penarikan tunai/sembako & stok jual pengepul secara gratis coba.',
        category: 'lembaga',
        related_app: 'banksampah',
        cover_image: '',
        author_name: 'Tim Pengabdian mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi bank sampah digital gratis, software bank sampah unit bsu gratis, buku tabungan bank sampah online, aplikasi timbang sampah nasabah, laporan bank sampah dlh',
        is_published: true,
        content: `**Bank Sampah Unit (BSU)** yang dikelola ibu-ibu PKK, pengurus RW, Karang Taruna, sekolah Adiwiyata, maupun desa sangat berperan mengurangi sampah rumah tangga sekaligus menambah tabungan warga. Namun, pencatatan di puluhan buku tabungan kertas sering membuat pengurus lelah saat hari penimbangan tiba.

Dengan **aplikasi Bank Sampah Digital gratis coba**, seluruh proses timbang hingga pencairan saldo menjelang Lebaran berjalan cepat, rapi, dan transparan.

## 1. Kasir Timbang Sampah Multi-Jenis Langsung Masuk Tabungan
Setiap jenis sampah (Botol Plastik PET, Kardus/Karton, Besi/Logam, Aluminium Kaleng, Kaca, hingga Minyak Jelantah) memiliki **Harga Beli dari Nasabah** dan **Harga Jual ke Pengepul/BSI**. Saat nasabah menyetor beberapa jenis sampah sekaligus, petugas cukup menginput berat (kg/liter) → sistem langsung menghitung total rupiah, menambah **Saldo Tabungan Nasabah**, menambah **Stok Gudang (kg)**, serta mencetak **Bukti Timbang 58mm** atau mengirim notifikasi ke WhatsApp nasabah.

## 2. Pencairan Saldo Tabungan Tunai atau Tukar Sembako
Warga dapat mencairkan tabungan kapan saja—baik ditarik tunai, ditukar paket sembako (beras/minyak goreng), maupun dicairkan serentak menjelang Hari Raya. Riwayat mutasi debit dan kredit setiap nasabah tersimpan rapi layaknya buku tabungan bank.

## 3. Pantau Stok Gudang & Laba Jual ke Pengepul / BSI
Saat gudang penuh dan pengepul datang mengambil sampah, catat penjualan keluar per jenis sampah (kg). Sistem otomatis memotong stok gudang dan menghitung **margin operasional Bank Sampah** (selisih harga jual pengepul dikurangi harga beli nasabah) sekaligus menyajikan rekap total kilogram terdaur ulang yang siap dilaporkan ke **Dinas Lingkungan Hidup (DLH)**.

## 4. Portal Cek Saldo Tabungan Mandiri untuk Nasabah
Nasabah cukup memasukkan **Nomor Rekening Bank Sampah** di HP mereka untuk melihat total tabungan dan total kg sampah yang telah diselamatkan. Coba Demo Gratis **mdigi Bank Sampah Digital** sekarang juga.`,
      },
      {
        id: 'art-catering-bakery-po-gratis',
        slug: 'aplikasi-usaha-catering-nasi-box-bakery-po-gratis',
        title: 'Aplikasi Usaha Catering Nasi Box, Bakery PO & Dapur MBG Gratis Coba: Jadwal Kirim & Daftar Belanja Bahan Otomatis',
        excerpt: 'Anti salah kirim dan bahan kurang! Kelola Pre-Order (PO) nasi box, tumpeng, rantangan, kue kering & dapur MBG dengan kalkulator Daftar Belanja Bahan otomatis, HPP per porsi & Surat Jalan di aplikasi catering gratis coba.',
        category: 'umkm',
        related_app: 'catering',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi usaha catering gratis, aplikasi catering nasi box android gratis, aplikasi bakery po pre order gratis, kalkulator belanja bahan catering, aplikasi dapur mbg catering gratis, hitung hpp catering',
        is_published: true,
        content: `Usaha **Catering Nasi Box, Aqiqah, Tumpeng, Rantangan Harian, Bakery/Kue Pre-Order (PO)**, hingga **Dapur Makan Bergizi Gratis (MBG)** tidak cocok memakai aplikasi kasir toko biasa. Penjual catering menerima pesanan berhari-hari sebelumnya dengan sistem **DP (Uang Muka)**, jadwal jam kirim ketat, serta kebutuhan menghitung takaran belanja bahan pasar secara presisi.

Gunakan **aplikasi catering & bakery PO gratis coba** agar dapur Anda makin teratur dan margin keuntungan terjaga.

## 1. Jadwal Produksi & Pengiriman Berdasarkan Tanggal & Jam
Pantau semua pesanan yang harus dikirim **Hari Ini**, **Besok**, dan minggu depan dalam satu papan produksi. Setiap order memiliki status alur kerja dapur yang jelas: **PO Diterima → Belanja Bahan → Sedang Dimasak → Dalam Pengiriman → Selesai**, sehingga tidak ada lagi kasus nasi box telat kirim atau lupa catatan alergi/request pedas pelanggan.

## 2. Kalkulator Daftar Belanja Bahan (Shopping List) & HPP Otomatis
Inilah fitur favorit pemilik dapur catering: masukkan komposisi resep standar per porsi (contoh: 1 Nasi Box Ayam Bakar butuh 0,15 kg beras, 0,25 kg ayam, 1 box mika, dst.). Saat Anda memilih tanggal kirim tertentu—misalnya total 250 porsi dari 4 pemesan berbeda—sistem otomatis menjumlahkan **Total Daftar Belanja Bahan (kg/pcs)** yang harus dibeli di pasar besok pagi lengkap dengan estimasi **HPP dan Margin Laba Bersih**.

## 3. Kelola DP, Pelunasan QRIS 0% & Cetak Surat Jalan / Label Box
Catat uang muka (DP) saat pemesanan dan kirim link atau tagihan sisa pelunasan via WhatsApp lengkap dengan **QRIS Dinamis 0% potongan**. Sebelum kurir berangkat, cetak **Surat Jalan A5** dan **Label Tempel Box Thermal 58mm** berisi nama pemesan, jumlah box, dan jam acara.

Langsung uji coba kalkulator belanja bahan & jadwal produksi di Demo Gratis **mdigi Catering & Bakery PO** tanpa perlu login.`,
      },
      {
        id: 'art-kontraktor-proyek-rab-gratis',
        slug: 'aplikasi-kas-proyek-kontraktor-rab-kasbon-tukang-gratis',
        title: 'Aplikasi Kas Proyek Kontraktor, RAB & Kasbon Tukang Gratis Coba: Anti Boncos di Setiap Proyek Renovasi',
        excerpt: 'Panduan kontraktor rumah, mandor bangunan & jasa interior: pisahkan kas per proyek, pantau RAB vs realisasi belanja material, kelola termin klien, absensi & kasbon tukang mingguan otomatis dengan aplikasi proyek gratis coba.',
        category: 'jasa',
        related_app: 'kontraktor',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi kas proyek kontraktor gratis, aplikasi rab kontraktor android gratis, aplikasi absensi dan kasbon tukang bangunan, software manajemen proyek konstruksi gratis, pembukuan mandor bangunan',
        is_published: true,
        content: `Banyak pemborong rumah, kontraktor renovasi, dan jasa interior mengalami fenomena **"proyek ramai tapi uang tidak tersisa"**. Penyebab utamanya hampir selalu sama: uang termin dari Proyek A tercampur dengan belanja material Proyek B, nota toko bangunan hilang, dan **kasbon tukang** lupa dipotong saat bayaran hari Sabtu.

Dengan **aplikasi kas proyek kontraktor & RAB gratis coba**, setiap rupiah pengeluaran proyek dapat dipantau secara real-time dari HP.

## 1. Pantau Anggaran RAB vs Realisasi Biaya per Proyek
Pisahkan pembukuan setiap proyek (Proyek Rumah Pak Budi, Renovasi Ruko, Interior Kantor, dst.). Begitu Anda memasukkan **Nilai Kontrak & Target RAB**, sistem terus membandingkan realisasi belanja material + upah tukang + biaya subkon terhadap anggaran. Jika realisasi mendekati 85% RAB, Anda langsung mendapat peringatan dini sebelum proyek merugi (boncos).

## 2. Kelola Termin Pembayaran Klien & Cetak Invoice A4
Jadwalkan pembayaran proyek berdasarkan progres lapangan: **DP 30%, Termin 1 (50%), Termin 2 (80%), dan Retensi/Pelunasan (100%)**. Cetak **Invoice / Kwitansi Termin A4** resmi ber-kop perusahaan lengkap dengan QRIS/rekening transfer dan kirim langsung ke WhatsApp pemilik rumah/klien.

## 3. Absensi Harian, Kasbon & Slip Upah Mingguan Tukang Tiap Sabtu
Catat kehadiran harian tukang dan kenek (Hadir Penuh, Setengah Hari, Lembur) beserta setiap **kasbon tengah minggu** (uang makan, rokok, atau keperluan keluarga). Saat hari bayaran tiba, sistem otomatis menghitung:
- **Upah Kotor** = (Hari Hadir × Tarif Harian) + Lembur
- **Upah Bersih Diterima** = Upah Kotor − Total Kasbon
Lalu cetak **Slip Upah Tukang 58mm/A5** agar transparan tanpa perdebatan.

Coba seluruh alur kontrol RAB, nota material, dan upah tukang secara langsung di Demo Gratis **mdigi Kontraktor & Proyek RAB**.`,
      },
      {
        id: 'art-depot-galon-gas-lpg-gratis',
        slug: 'aplikasi-depot-air-galon-isi-ulang-pangkalan-gas-lpg-gratis',
        title: 'Aplikasi Depot Air Galon Isi Ulang & Pangkalan Gas LPG Gratis Coba: Lacak Galon Dipinjam & Kupon 10x Gratis 1x',
        excerpt: 'Solusi lengkap pemilik Depot Air Minum RO/Isi Ulang & Pangkalan Gas LPG 3kg/12kg: kasir delivery kurir, lacak galon & tabung kosong di rumah pelanggan, harga warung vs eceran & kartu kupon 10x isi gratis 1x.',
        category: 'umkm',
        related_app: 'galongas',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-12',
        seo_keywords: 'aplikasi depot air galon isi ulang gratis, aplikasi pangkalan gas lpg 3kg gratis, aplikasi kasir galon dan gas android gratis, cara lacak galon dipinjam pelanggan, kartu kupon 10x isi gratis 1x digital',
        is_published: true,
        content: `Aset terbesar milik **Depot Air Minum Isi Ulang (RO / Bio / Mineral)** dan **Pangkalan / Agen Gas LPG 3kg & 12kg** bukanlah meja kasir, melainkan ratusan **galon kosong dan tabung gas besi** yang berputar di rumah pelanggan dan warung langganan. Kehilangan 20–30 galon atau tabung gas saja sudah memakan keuntungan bersih sebulan penuh.

Dengan **aplikasi depot air galon & pangkalan gas gratis coba**, Anda bisa menertibkan aset wadah sekaligus meningkatkan pelanggan setia.

## 1. Pelacakan Galon & Tabung Gas Kosong yang Dipinjam Pelanggan
Saat pelanggan memesan air galon atau gas LPG tanpa menukar wadah kosong (pinjam galon/tabung sementara), cukup centang status **"Pinjam Wadah"** di kasir. Sistem langsung menambah catatan pinjaman wadah pada profil pelanggan tersebut, sehingga Anda tahu persis siapa saja yang sedang memegang galon/tabung kosong, sejak kapan, dan dapat mengirim **pengingat WhatsApp 1-klik** atau menandai kembali dengan 1 klik saat kurir mengambilnya.

## 2. Harga Otomatis Eceran Rumah Tangga vs Agen / Warung
Pelanggan rumah tangga, kantor, dan warung kelontong biasanya memiliki tarif berbeda. Cukup tandai tipe pelanggan (*Rumah Tangga*, *Warung/Grosir*, atau *Kantor*), maka kasir otomatis menerapkan harga eceran atau harga grosir tanpa perlu hafal daftar harga, termasuk pencatatan **kasbon/piutang warung** yang dibayar mingguan.

## 3. Kartu Loyalitas Digital "10x Isi Ulang Gratis 1x"
Tidak perlu lagi cetak kartu kupon kertas yang sering hilang atau dipalsukan. Setiap kali pelanggan mengisi ulang galon, poin kupon mereka bertambah otomatis **(1/10 → 10/10)**. Begitu mencapai 10 kali isi, kasir langsung memunculkan tombol **Tukar 1x Isi Gratis** sehingga pelanggan makin betah berlangganan di depot Anda.

## 4. Antrean Order Delivery Kurir & Pisahkan Stok Isi vs Kosong
Kelola pesanan masuk dari WhatsApp, tugaskan ke kurir pengantar, dan pantau stok **Tabung/Galon Berisi** vs **Wadah Kosong di Gudang** secara real-time. Coba Demo Gratis **mdigi Depot Air Galon & Gas LPG** sekarang tanpa perlu registrasi.`,
      },
      {
        id: 'art-web-profil-perusahaan-gratis',
        slug: 'aplikasi-web-profil-perusahaan-gratis-template-modern-responsive',
        title: 'Aplikasi Web Profil Perusahaan Gratis Coba: 5 Pilihan Template Modern Responsive untuk PT, CV & UMKM',
        excerpt: 'Bangun website company profile profesional tanpa coding: pilih 5 template modern responsive, atur layanan, portofolio proyek, tim & testimoni, terima prospek RFQ ke WhatsApp, dan ekspor HTML statis 1-klik.',
        category: 'bisnis',
        related_app: 'companyprofile',
        cover_image: '',
        author_name: 'Tim Redaksi mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-14',
        seo_keywords: 'aplikasi web profil perusahaan gratis, website company profile modern responsive gratis, buat web perusahaan tanpa coding, template company profile pt cv umkm, aplikasi pembuat web profil bisnis gratis',
        is_published: true,
        content: `Memiliki **website profil perusahaan (*company profile*)** yang modern dan rapi di HP maupun laptop kini menjadi syarat utama membangun kepercayaan klien B2B, tender instansi, maupun pelanggan korporat. Sayangnya, jasa pembuatan website perusahaan sering memakan biaya jutaan rupiah dan lambat saat ingin mengganti foto proyek atau daftar layanan.

Dengan **Aplikasi Web Profil Perusahaan gratis coba** dari mdigi.my.id, pemilik PT, CV, kontraktor, agensi, maupun UMKM dapat membuat dan mengelola website resmi perusahaan sendiri tanpa perlu keahlian coding.

## 1. Pilihan 5 Template Modern Responsive (Ganti Desain 1 Klik)
Tidak perlu bongkar ulang konten saat ingin menyegarkan tampilan web. Cukup pilih salah satu dari 5 template siap pakai yang otomatis rapi di layar Desktop, Tablet, dan Smartphone:
- **Executive Corporate:** Tegas dan terpercaya untuk PT, manufaktur, konsultan & logistik.
- **Editorial Studio:** Tipografi berani & bento-grid asimetris untuk agensi kreatif, arsitek & software house.
- **Obsidian Enterprise:** Tampilan gelap modern berkelas untuk startup teknologi, energi & fintech.
- **Industrial & Proyek:** Menonjolkan sertifikasi NIB/ISO/K3 dan rekam jejak proyek lapangan.
- **Clean Minimalist:** Lapang, bersih, dan menenangkan untuk klinik korporat, edukasi & jasa profesional.

## 2. Kelola Profil, Layanan, Portofolio & Tim dari 1 Dasbor
Semua isi website—mulai dari Banner Hero, Visi-Misi, 4 Angka Pencapaian, daftar layanan beserta estimasi harga, galeri portofolio dengan filter kategori, struktur direksi, testimoni klien, hingga FAQ—dapat diubah langsung dari HP atau laptop, lengkap dengan kompresi gambar WebP otomatis.

## 3. Formulir Permintaan Penawaran (RFQ) Terhubung ke Kotak Masuk & WhatsApp
Setiap calon klien yang mengisi formulir penawaran di website perusahaan otomatis masuk ke menu **Pesan & Prospek** di dasbor Anda lengkap dengan status tindak lanjut (*Baru*, *Dihubungi*, *Penawaran*, *Deal*), tombol balas 1-klik ke WhatsApp, serta ekspor CSV. Tersedia juga tombol **Unduh HTML Statis** bila ingin menaruh file langsung di hosting mandiri.

Coba langsung **Demo Gratis Aplikasi Web Profil Perusahaan** sekarang tanpa login dan rasakan kemudahan mengganti 5 template modernnya secara langsung.`,
      },
      {
        id: 'art-troubleshoot-error-500-cpanel',
        slug: 'cara-mengatasi-error-500-internal-server-error-cpanel-hosting',
        title: 'Cara Mengatasi Error 500 Internal Server Error di cPanel & Hosting Web (Panduan Lengkap)',
        excerpt: 'Panduan langkah demi langkah memperbaiki Error 500 Internal Server Error di hosting cPanel: cek error_log, perbaiki .htaccess rusak, permission file 644/755, versi PHP, dan batas memory_limit.',
        category: 'troubleshooting',
        related_app: 'companyprofile',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-22',
        seo_keywords: 'cara mengatasi error 500 internal server error, error 500 cpanel, perbaiki htaccess error 500, error_log php cpanel, troubleshooting hosting web',
        is_published: true,
        content: `Munculnya pesan **500 Internal Server Error** membuat website tiba-tiba tidak bisa diakses tanpa penjelasan teknis yang jelas di layar pengunjung. Kabar baiknya, mayoritas kasus Error 500 di shared hosting maupun cPanel bisa diperbaiki dalam hitungan menit asalkan Anda memeriksa penyebabnya secara berurutan.

## 1. Cek File error_log di cPanel Terlebih Dahulu
Jangan menebak-nebak sebelum melihat pesan error aslinya:
1. Login ke **cPanel** → buka menu **File Manager** → masuk ke folder \`public_html\`.
2. Cari file bernama \`error_log\` (atau buka menu **Errors** di bagian Metrics cPanel).
3. Gulir ke baris paling bawah untuk melihat file, baris kode, atau ekstensi PHP mana yang memicu crash.

## 2. Periksa File .htaccess yang Rusak atau Salah Sintaks
Salah satu penyebab paling sering Error 500 adalah aturan rewrite yang salah di \`.htaccess\`:
1. Aktifkan opsi **Show Hidden Files (dotfiles)** di pojok kanan atas File Manager cPanel.
2. Ubah nama \`.htaccess\` menjadi \`.htaccess.bak\`, lalu refresh website Anda.
3. Jika website kembali normal, artinya masalah ada di \`.htaccess\`. Buat ulang file \`.htaccess\` standar yang bersih seperti berikut:

\`\`\`apache
RewriteEngine On
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ index.html [L]
\`\`\`

## 3. Betulkan Izin Akses (File Permission)
Server Apache/LiteSpeed akan menolak menjalankan script dengan permission terlalu longgar (misalnya \`777\`):
- Semua **folder** di dalam \`public_html\` harus diset ke \`755\`.
- Semua **file** (PHP, HTML, JS, CSS) harus diset ke \`644\`.
- File konfigurasi database sensitif dapat diset ke \`600\` atau \`640\` bila didukung server.

## 4. Sesuaikan Versi PHP & Naikkan memory_limit
Aplikasi web lama sering gagal jalan di PHP 8.2/8.3, sedangkan aplikasi baru justru error di PHP 7.4:
1. Buka **Select PHP Version** atau **MultiPHP Manager** di cPanel.
2. Pastikan ekstensi penting seperti \`pdo_mysql\`, \`mysqli\`, \`mbstring\`, \`curl\`, \`json\`, dan \`openssl\` dalam kondisi aktif.
3. Naikkan \`memory_limit\` minimal ke \`256M\` dan \`max_execution_time\` ke \`120\` di tab **Options / MultiPHP INI Editor**.

## 5. Nonaktifkan Sementara Plugin atau Tema Bermasalah
Jika Anda memakai CMS (seperti WordPress), ubah nama folder \`wp-content/plugins\` menjadi \`plugins.bak\` untuk memastikan apakah ada plugin yang bentrok setelah update. Jika website langsung normal, aktifkan kembali plugin satu per satu untuk menemukan penyebab pastinya.

## Tips Pencegahan
Selalu lakukan **backup file & database** sebelum mengedit \`.htaccess\`, memperbarui PHP, atau mengganti kode produksi. Bila Anda ingin aplikasi bisnis maupun web profil perusahaan yang ringan dan siap dijalankan langsung di cPanel tanpa konflik plugin, Anda bisa mencoba demo gratis aplikasi siap pakai dari **mdigi.my.id**.`,
      },
      {
        id: 'art-troubleshoot-dns-nxdomain',
        slug: 'cara-mengatasi-dns-probe-finished-nxdomain-domain-tidak-bisa-dibuka',
        title: 'Cara Mengatasi DNS_PROBE_FINISHED_NXDOMAIN & Domain Tidak Bisa Dibuka',
        excerpt: 'Solusi lengkap mengatasi website tidak bisa diakses akibat DNS_PROBE_FINISHED_NXDOMAIN: cek masa aktif domain, setting A Record & Nameserver, waktu propagasi DNS, hingga flush DNS di HP dan laptop.',
        category: 'troubleshooting',
        related_app: 'companyprofile',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-22',
        seo_keywords: 'cara mengatasi dns_probe_finished_nxdomain, domain tidak bisa dibuka, cara setting a record dan nameserver, cek propagasi dns, flush dns windows android',
        is_published: true,
        content: `Error **DNS_PROBE_FINISHED_NXDOMAIN** berarti browser tidak berhasil menerjemahkan nama domain Anda menjadi alamat IP server tujuan. Masalah ini sangat umum terjadi setelah membeli domain baru, memindahkan hosting, atau mengubah pengaturan DNS.

## 1. Pastikan Masa Aktif Domain Tidak Expired atau Suspend
Sebelum mengubah teknis apa pun, cek status domain di panel registrar tempat Anda membeli domain:
- Pastikan status domain **Active** (bukan *Expired*, *Pending Verification*, atau *ClientHold*).
- Cek email konfirmasi ICANN/registrar bila Anda baru membeli domain — link verifikasi email yang belum diklik bisa menahan domain hingga tidak aktif dalam 15 hari.

## 2. Periksa Nameserver (NS) dan A Record di Zone Editor
Ada dua cara umum menghubungkan domain ke hosting:
- **Via Nameserver:** pastikan \`NS1\` dan \`NS2\` di registrar persis sama dengan yang diberikan penyedia hosting (tanpa spasi atau salah ketik).
- **Via Zone Editor / Cloudflare:** pastikan ada **A Record** untuk \`@\` (domain utama) yang mengarah ke alamat IPv4 server hosting Anda, serta **CNAME Record** untuk \`www\` yang mengarah ke domain utama Anda.

Contoh record DNS yang benar:
\`\`\`text
Type: A      | Name: @   | Value: 103.xxx.xxx.xxx | TTL: 300
Type: CNAME  | Name: www | Value: domainanda.com  | TTL: 300
\`\`\`

## 3. Tunggu Propagasi DNS (Biasanya 15 Menit – 24 Jam)
Setiap kali Nameserver atau A Record diubah, jaringan internet di seluruh dunia membutuhkan waktu untuk memperbarui cache DNS. Gunakan alat pengecek global (seperti DNS Checker) untuk melihat apakah domain Anda sudah mengarah ke IP server yang benar di berbagai negara dan ISP.

## 4. Bersihkan Cache DNS di Perangkat Anda (Flush DNS)
Kadang website sudah aktif di jaringan lain, namun masih error di laptop atau HP Anda sendiri karena cache lama:
- **Windows (Command Prompt):** jalankan perintah berikut:
\`\`\`bat
ipconfig /flushdns
\`\`\`
- **Chrome Desktop:** buka \`chrome://net-internals/#dns\` lalu klik **Clear host cache**.
- **Android / iPhone:** aktifkan **Mode Pesawat** selama 10 detik lalu matikan kembali, atau uji buka menggunakan jaringan data seluler (bukan WiFi yang sama).

## 5. Coba Gunakan DNS Publik (1.1.1.1 atau 8.8.8.8)
Beberapa ISP lokal lambat memperbarui DNS baru. Mengganti DNS perangkat sementara ke **Cloudflare (1.1.1.1)** atau **Google DNS (8.8.8.8)** membantu memastikan apakah masalah hanya berasal dari cache ISP Anda.`,
      },
      {
        id: 'art-troubleshoot-ssl-mixed-content',
        slug: 'cara-mengatasi-ssl-tidak-aman-mixed-content-https-cpanel',
        title: 'Cara Mengatasi SSL Tidak Aman, ERR_SSL_PROTOCOL_ERROR & Mixed Content HTTPS di cPanel',
        excerpt: 'Panduan lengkap memperbaiki gembok merah "Not Secure" pada website: aktifkan AutoSSL gratis di cPanel, paksa redirect HTTPS di .htaccess, bereskan Mixed Content, dan atur SSL Cloudflare.',
        category: 'troubleshooting',
        related_app: 'tokoonline',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-22',
        seo_keywords: 'cara mengatasi ssl tidak aman, err_ssl_protocol_error cpanel, cara perbaiki mixed content https, force https htaccess, autossl lets encrypt cpanel',
        is_published: true,
        content: `Tampilan peringatan **Your connection is not private** atau label **Not Secure** langsung menurunkan kepercayaan pengunjung sekaligus menghambat peringkat Google (SEO). Google secara resmi memprioritaskan website yang berjalan aman di atas **HTTPS**.

## 1. Terbitkan atau Perbarui AutoSSL / Let's Encrypt di cPanel
1. Login ke **cPanel** → buka menu **SSL/TLS Status**.
2. Centang domain utama, \`www\`, serta seluruh subdomain aktif Anda.
3. Klik tombol **Run AutoSSL** dan tunggu beberapa menit hingga ikon gembok berubah menjadi hijau (*AutoSSL Domain Validated*).
4. Jika AutoSSL gagal, pastikan A Record domain sudah benar-benar mengarah ke IP server hosting tersebut dan tidak ada aturan \`.htaccess\` yang memblokir folder \`/.well-known/acme-challenge/\`.

## 2. Paksa Pengunjung Selalu Membuka HTTPS (Redirect 301)
Meskipun SSL sudah aktif, pengunjung masih bisa membuka versi \`http://\` jika Anda belum menambahkan pengalihan otomatis. Tambahkan baris ini di bagian paling atas \`.htaccess\`:

\`\`\`apache
RewriteEngine On
RewriteCond %{HTTPS} !=on
RewriteCond %{HTTP:X-Forwarded-Proto} !https
RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
\`\`\`

## 3. Perbaiki Error Mixed Content (Gembok Tidak Muncul Sempurna)
Mixed Content terjadi saat halaman utama dibuka lewat \`https://\`, tetapi masih ada gambar, CSS, JS, atau font yang dipanggil menggunakan alamat \`http://\`:
1. Buka website di Chrome → tekan \`F12\` → pilih tab **Console**.
2. Cari pesan berwarna kuning/merah bertuliskan *Mixed Content: The page at ... was loaded over HTTPS, but requested an insecure resource*.
3. Ubah seluruh tautan \`http://\` tersebut menjadi \`https://\` atau gunakan path relatif (misalnya \`/assets/logo.png\`).

## 4. Hindari Redirect Loop di Cloudflare (ERR_TOO_MANY_REDIRECTS)
Jika domain Anda menggunakan **Cloudflare**, kesalahan paling umum adalah mode SSL **Flexible** bertemu aturan Force HTTPS di server asal:
- Buka dashboard **Cloudflare** → **SSL/TLS** → **Overview**.
- Ubah mode enkripsi dari **Flexible** menjadi **Full** atau **Full (Strict)** (wajib jika AutoSSL di cPanel sudah aktif).

## 5. Cek Tanggal & Jam Perangkat serta Masa Berlaku SSL
Jika \`ERR_SSL_PROTOCOL_ERROR\` hanya muncul di satu laptop atau HP, periksa pengaturan tanggal dan jam perangkat (aktifkan *Set time automatically*). Sertifikat SSL akan selalu dianggap tidak valid apabila jam perangkat meleset jauh.`,
      },
      {
        id: 'art-troubleshoot-database-mysql-cpanel',
        slug: 'cara-mengatasi-error-establishing-a-database-connection-mysql-cpanel',
        title: 'Cara Mengatasi Error Establishing a Database Connection & Gagal Koneksi MySQL cPanel',
        excerpt: 'Cara cepat memperbaiki website gagal terhubung ke database MySQL di cPanel: cocokkan host, nama database, user, privilege ALL PRIVILEGES, repair tabel phpMyAdmin, dan cek limit koneksi.',
        category: 'troubleshooting',
        related_app: 'eoffice',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-21',
        seo_keywords: 'error establishing a database connection, gagal koneksi mysql cpanel, cara perbaiki database rusak phpmyadmin, access denied for user mysql, setting config-db php cpanel',
        is_published: true,
        content: `Saat website menampilkan **Error Establishing a Database Connection** atau pesan \`Access denied for user\`, berarti kode PHP/web Anda tidak berhasil membuka koneksi ke server MySQL. Ikuti langkah pemeriksaan cepat ini dari yang paling sering terjadi.

## 1. Cocokkan Nama Database, Username, Password & Host
Di hosting cPanel, nama database dan username MySQL **selalu memiliki awalan prefix akun cPanel** (contoh: \`u12345_mdigi\`, bukan sekadar \`mdigi\`):
- \`DB_HOST\`: hampir selalu \`localhost\` atau \`127.0.0.1\` pada shared hosting.
- \`DB_NAME\`: salin persis dari menu **MySQL Databases** di cPanel.
- \`DB_USER\` & \`DB_PASS\`: pastikan tidak ada spasi tersembunyi di awal/akhir saat copy-paste.

## 2. Pastikan User Sudah Ditambahkan ke Database dengan ALL PRIVILEGES
Kesalahan klasik setelah migrasi atau membuat database baru adalah lupa mengaitkan user ke database:
1. Buka cPanel → **MySQL Databases**.
2. Gulir ke bagian **Add User To Database**.
3. Pilih user dan database yang sesuai → klik **Add** → centang **ALL PRIVILEGES** → klik **Make Changes**.

## 3. Cek Kuota Disk Hosting & Limit max_user_connections
Server MySQL akan otomatis menolak koneksi baru apabila:
- **Disk Usage hosting penuh 100%** (MySQL tidak bisa menulis file sementara/session). Hapus file backup lama yang menumpuk atau log berukuran besar.
- **Jumlah koneksi serentak melebihi batas paket** (\`max_user_connections\`). Pastikan script PHP Anda tidak membuka koneksi ganda berulang dalam satu request dan tutup query berat yang berjalan terlalu lama.

## 4. Perbaiki Tabel Rusak (Corrupt) via phpMyAdmin
Jika error muncul hanya pada halaman tertentu (misalnya *Table is marked as crashed*):
1. Buka **phpMyAdmin** di cPanel lalu pilih database website Anda.
2. Centang semua tabel (atau tabel yang error) → pada dropdown *With selected:* pilih **Repair table**.
3. Untuk pencegahan jangka panjang, gunakan engine **InnoDB** dan jadwalkan ekspor backup \`.sql\` rutin setiap minggu.

## 5. Pastikan Layanan MySQL di Server Sedang Berjalan
Jika semua kredensial benar tetapi tetap gagal terhubung, cek status layanan di panel penyedia hosting atau hubungi dukungan teknis hosting Anda — terutama bila menggunakan VPS di mana layanan \`mysqld\`/\`mariadb\` bisa berhenti saat kehabisan RAM.`,
      },
      {
        id: 'art-troubleshoot-403-404-cpanel',
        slug: 'cara-mengatasi-error-403-forbidden-dan-404-not-found-cpanel',
        title: 'Cara Mengatasi Error 403 Forbidden & 404 Not Found di Hosting cPanel',
        excerpt: 'Kenali perbedaan Error 403 Forbidden dan 404 Not Found di website cPanel serta cara cepat mengatasinya: file index hilang, permission folder, ModSecurity, dan routing SPA .htaccess.',
        category: 'troubleshooting',
        related_app: 'companyprofile',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '5 mnt baca',
        published_at: '2026-12-21',
        seo_keywords: 'cara mengatasi error 403 forbidden cpanel, cara mengatasi 404 not found website, routing spa htaccess 404 refresh, modsecurity 403 hosting, permission public_html',
        is_published: true,
        content: `Error **403 Forbidden** dan **404 Not Found** termasuk dua masalah web paling sering dialami pemilik website dan toko online. Keduanya sangat merugikan pengalaman pengguna maupun performa SEO Google apabila dibiarkan.

## Perbedaan Singkat 403 vs 404
- **403 Forbidden:** server mengenali alamatnya, tetapi **menolak memberi izin akses**.
- **404 Not Found:** server tidak menemukan file atau rute halaman yang diminta pengunjung.

## Cara Mengatasi Error 403 Forbidden
1. **Cek File Index di \`public_html\`:** pastikan ada file \`index.html\` atau \`index.php\` langsung di root folder (bukan terjebak di dalam subfolder hasil ekstrak zip seperti \`public_html/dist/index.html\`).
2. **Perbaiki File Permission:** set folder ke \`755\` dan file ke \`644\`. Khusus folder \`public_html\`, pastikan izin aksesnya \`750\` atau \`755\`.
3. **Cek Rule \`.htaccess\` & IP Blocking:** pastikan tidak ada baris \`Deny from all\` atau aturan **IP Blocker** di cPanel yang tidak sengaja memblokir alamat IP Anda sendiri.
4. **Uji ModSecurity (WAF):** jika 403 hanya muncul saat menyimpan form atau mengirim teks kode/HTML, aturan firewall **ModSecurity** mungkin mengira request Anda mencurigakan. Cek log di hosting atau nonaktifkan sementara aturan spesifik melalui support hosting.

## Cara Mengatasi Error 404 Not Found (Termasuk Saat Refresh SPA)
1. **Periksa Huruf Besar & Kecil Nama File:** server Linux bersifat *case-sensitive*. File \`Gambar.JPG\` berbeda dengan \`gambar.jpg\` dan akan menghasilkan 404 jika tidak persis sama.
2. **Tambahkan Fallback Rewrite untuk Aplikasi Web Modern / SPA:** jika halaman \`/admin\` atau \`/profil\` normal saat diklik tetapi **404 saat di-refresh**, tambahkan aturan berikut di \`.htaccess\`:

\`\`\`apache
RewriteEngine On
RewriteBase /
RewriteRule ^index\\.html$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.html [L]
\`\`\`

3. **Pasang Redirect 301 untuk Halaman Lama yang Dihapus:** jika Anda mengganti slug artikel atau URL produk yang sudah terindeks Google, arahkan URL lama ke URL baru dengan \`Redirect 301\` agar peringkat SEO dan tautan balik (*backlink*) tetap terjaga.
4. **Perbarui \`sitemap.xml\` & Pantau Google Search Console:** gunakan laporan *Pages* di Search Console secara berkala untuk mendeteksi tautan 404 baru sebelum menurunkan reputasi situs.`,
      },
      {
        id: 'art-troubleshoot-502-503-504-hosting',
        slug: 'cara-mengatasi-error-502-503-504-hosting-website-lemot',
        title: 'Cara Mengatasi Error 502 Bad Gateway, 503 Service Unavailable & 504 Gateway Timeout',
        excerpt: 'Panduan mengatasi website tumbang karena Error 502, 503, dan 504 di shared hosting maupun VPS: cek CPU/RAM CloudLinux, Entry Processes, optimasi script berat, dan pasang cache CDN.',
        category: 'troubleshooting',
        related_app: 'rtrwnet',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-21',
        seo_keywords: 'cara mengatasi error 502 bad gateway, error 503 service unavailable cpanel, error 504 gateway timeout, resource limit is reached hosting, optimasi entry processes cpu ram',
        is_published: true,
        content: `Saat trafik pengunjung naik atau proses backend terlalu berat, website di shared hosting maupun VPS dapat menampilkan **502 Bad Gateway**, **503 Service Unavailable**, atau **504 Gateway Timeout**. Berikut arti masing-masing kode serta langkah penanganannya.

## Kenali Arti Error 502, 503, dan 504
- **502 Bad Gateway:** server proxy (misalnya Cloudflare atau Nginx) menerima respons tidak valid dari server utama PHP/Node/Apache.
- **503 Service Unavailable:** server sementara **kelebihan beban** atau limit CPU/RAM/Entry Processes hosting Anda penuh.
- **504 Gateway Timeout:** proses permintaan terlalu lama sehingga koneksi diputus sebelum server selesai menjawab.

## 1. Periksa CloudLinux Resource Usage di cPanel
1. Buka cPanel → menu **Resource Usage** (bagian Metrics).
2. Cek grafik **CPU Usage**, **Physical Memory (RAM)**, **I/O Usage**, dan **Entry Processes (EP)**.
3. Jika grafik menyentuh angka 100% atau muncul *Your site had been limited within the past 24 hours*, berarti beban website melebihi kapasitas paket saat ini.

## 2. Kurangi Proses Berat & Query Berulang
- Periksa apakah ada **cron job** yang berjalan terlalu rapat (misalnya tiap 1 menit padahal cukup tiap 15–60 menit).
- Hindari bot spam atau crawler nakal yang terus memukul endpoint berat. Anda dapat membatasi trafik mencurigakan menggunakan **Rate Limit / Bot Fight Mode** di Cloudflare.
- Pada aplikasi PHP/CMS, kurangi plugin berat dan hindari menampilkan ribuan baris data tanpa pagination dalam satu halaman.

## 3. Gunakan Cache Halaman & Cloudflare CDN
Dengan mengaktifkan caching, server tidak perlu menjalankan PHP dan query MySQL berulang kali untuk setiap pengunjung:
- Simpan aset statis (gambar, CSS, JS, font) di **Browser Cache & CDN Cloudflare** agar beban langsung pindah ke jaringan edge.
- Gunakan arsitektur **file statis / frontend ringan** sehingga penggunaan Entry Processes tetap sangat rendah bahkan saat ratusan orang mengakses bersamaan.

## 4. Perpanjang Timeout Bila Diperlukan (Untuk Impor/Backup Besar)
Untuk proses sah yang memang butuh waktu lama (seperti impor data besar), sesuaikan nilai sementara di PHP Options:
- \`max_execution_time\`: \`120\` atau \`180\` detik
- \`post_max_size\` & \`upload_max_filesize\`: sesuaikan dengan ukuran file impor Anda

## 5. Kapan Saatnya Upgrade Hosting?
Jika setelah optimasi cache dan pembersihan bot grafik CPU/RAM tetap penuh setiap hari, segera pertimbangkan upgrade paket hosting atau berpindah ke aplikasi web ringan berbasis arsitektur **0-EP (tanpa beban PHP berlebih)** seperti yang diterapkan pada katalog aplikasi **mdigi.my.id**.`,
      },
      {
        id: 'art-troubleshoot-email-domain-spam-spf-dkim',
        slug: 'cara-mengatasi-email-domain-masuk-spam-spf-dkim-dmarc-cpanel',
        title: 'Cara Mengatasi Email Bisnis / Webmail Masuk Spam dengan Setting SPF, DKIM & DMARC di cPanel',
        excerpt: 'Panduan praktis agar email domain sendiri (admin@namadomain.com) tidak masuk folder Spam Gmail/Yahoo: setting SPF, DKIM, DMARC di Email Deliverability cPanel & konfigurasi port SMTP SSL/TLS.',
        category: 'troubleshooting',
        related_app: 'hris',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-20',
        seo_keywords: 'email domain masuk spam gmail, cara setting spf dkim dmarc cpanel, email deliverability cpanel, setting smtp port 465 587 ssl tls, webmail tidak bisa kirim email',
        is_published: true,
        content: `Mengirim invoice, slip gaji, atau penawaran bisnis menggunakan alamat resmi \`nama@perusahaananda.com\` terlihat jauh lebih profesional. Namun masalah klasik yang sering muncul adalah email masuk ke folder **Spam** penerima atau ditolak oleh Gmail dan Outlook.

## 1. Perbaiki Status SPF & DKIM di Menu Email Deliverability cPanel
Sejak kebijakan keamanan Google & Yahoo terbaru, autentikasi **SPF** dan **DKIM** bersifat wajib:
1. Login ke **cPanel** → buka **Email Deliverability**.
2. Lihat kolom *Email Deliverability Status* di samping domain Anda.
3. Jika tertulis *Problems Exist*, klik tombol **Manage** lalu klik **Install the Suggested Record** untuk otomatis menambahkan **DKIM** dan **SPF**.
4. Bila DNS domain dikelola di luar cPanel (misalnya di Cloudflare), salin nilai TXT record \`SPF\` dan \`DKIM\` tersebut lalu tempel manual di DNS Cloudflare dengan status **DNS Only**.

Contoh record TXT dasar:
\`\`\`text
Name: @       | Type: TXT | Value: v=spf1 a mx include:_spf.namahosting.com ~all
Name: _dmarc  | Type: TXT | Value: v=DMARC1; p=none; rua=mailto:admin@domainanda.com
\`\`\`

## 2. Tambahkan Record DMARC untuk Kepercayaan Tambahan
Setelah SPF dan DKIM berstatus *Valid*, buat record **TXT** baru bernama \`_dmarc\` seperti contoh di atas. Mulailah dengan kebijakan \`p=none\` untuk memantau laporan pengiriman, lalu tingkatkan ke \`p=quarantine\` setelah semua pengirim email resmi Anda sudah terverifikasi.

## 3. Gunakan Port SMTP SSL/TLS yang Benar
Jika website atau aplikasi HP gagal mengirim email melalui SMTP, periksa konfigurasi port berikut:
- **SMTP SSL (disarankan):** Host \`mail.domainanda.com\`, Port \`465\`, Enkripsi \`SSL\`.
- **SMTP STARTTLS:** Host \`mail.domainanda.com\`, Port \`587\`, Enkripsi \`TLS\`.
- Hindari port \`25\` karena hampir selalu diblokir oleh firewall hosting dan ISP.

## 4. Hindari Perilaku yang Memicu Filter Spam
- Jangan mengirim ribuan email promosi sekaligus dari akun shared hosting (gunakan layanan transaksional/email marketing khusus).
- Hindari subjek dengan HURUF KAPITAL SEMUA atau tanda seru berlebihan.
- Cek reputasi IP server Anda secara berkala di tools blacklist (seperti MXToolbox). Bila IP server shared hosting masuk blacklist, laporkan segera ke tim support hosting Anda agar dipindah atau diajukan *delisting*.`,
      },
      {
        id: 'art-troubleshoot-website-lambat-pagespeed',
        slug: 'cara-mempercepat-website-lambat-optimasi-pagespeed-core-web-vitals',
        title: 'Cara Mempercepat Website Lambat & Naikkan Skor Google PageSpeed (Core Web Vitals)',
        excerpt: 'Checklist praktis mempercepat loading website dan menaikkan peringkat Google: kompres gambar WebP, aktifkan Gzip/Brotli & Browser Cache, lazy loading, kurangi JS berlebih, dan optimasi LCP/CLS.',
        category: 'troubleshooting',
        related_app: 'tokoonline',
        cover_image: '',
        author_name: 'Tim Teknis mdigi.my.id',
        read_time: '6 mnt baca',
        published_at: '2026-12-20',
        seo_keywords: 'cara mempercepat website lambat, optimasi google pagespeed insights, cara memperbaiki core web vitals lcp cls inp, kompres gambar webp, aktifkan gzip browser cache htaccess',
        is_published: true,
        content: `Kecepatan website bukan hanya soal kenyamanan pengunjung, tetapi juga **faktor langsung dalam peringkat Google (Core Web Vitals)** dan tingkat konversi penjualan. Lebih dari separuh pengguna HP meninggalkan halaman jika waktu muat melewati 3 detik.

## 1. Kenali 3 Metrik Utama Core Web Vitals Google
- **LCP (Largest Contentful Paint):** waktu munculnya gambar hero atau judul utama. Target terbaik: **≤ 2,5 detik**.
- **INP (Interaction to Next Paint):** seberapa responsif halaman saat tombol diklik atau form diisi. Target: **≤ 200 ms**.
- **CLS (Cumulative Layout Shift):** seberapa stabil tata letak saat memuat gambar/font agar tidak "melompat". Target: **≤ 0,1**.

## 2. Kompres & Ubah Semua Gambar ke Format WebP
Gambar berukuran 2–5 MB adalah biang kerok terbesar website lambat:
- Ubah format JPG/PNG menjadi **WebP** (hemat ukuran 50–80% dengan ketajaman tetap bagus).
- Sesuaikan dimensi gambar dengan ukuran tampilannya (misalnya lebar \`800–1200 px\` untuk banner, bukan \`4000 px\`).
- Selalu beri atribut \`width\` dan \`height\` atau \`aspect-ratio\` agar skor **CLS** tetap rendah.
- Gunakan \`loading="lazy"\` pada gambar di bawah lipatan layar, tetapi biarkan gambar hero utama memakai \`loading="eager"\`.

## 3. Aktifkan Kompresi Gzip/Brotli & Browser Caching di .htaccess
Tambahkan aturan caching agar pengunjung berulang tidak perlu mengunduh ulang file CSS, JS, font, dan gambar yang sama:

\`\`\`apache
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType image/webp "access plus 1 year"
  ExpiresByType image/jpeg "access plus 1 year"
  ExpiresByType image/png "access plus 1 year"
  ExpiresByType text/css "access plus 1 month"
  ExpiresByType application/javascript "access plus 1 month"
</IfModule>
\`\`\`

## 4. Minify CSS/JS & Hapus Skrip Tidak Terpakai
Setiap skrip pelacak, font eksternal berlebih, atau plugin yang tidak benar-benar dipakai menambah waktu tunggu di perangkat mobile. Gabung dan perkecil (*minify*) file JavaScript/CSS, lalu muat modul sekunder secara **lazy load** hanya saat pengguna membutuhkannya.

## 5. Gunakan CDN & Pilih Lokasi Server Dekat Pengunjung
Jika mayoritas pengunjung Anda berada di Indonesia, gunakan server berlokasi **Indonesia / Singapura** untuk menekan waktu respons awal (**TTFB**) serta aktifkan **Cloudflare CDN** agar aset statis disajikan lebih cepat dan tahan lonjakan trafik.

## 6. Rutin Uji dengan Google PageSpeed Insights & Search Console
Ukur skor website Anda pada mode **Mobile** terlebih dahulu (karena Google menerapkan *Mobile-First Indexing*). Perbaiki masalah yang paling besar pengaruhnya terhadap LCP dan INP, lalu pantau peningkatannya setiap bulan di **Google Search Console**.`,
      },
    ],

    images: (function () {
      const base =
        global && typeof global.__MDIGI_ASSET_BASE__ === 'string'
          ? global.__MDIGI_ASSET_BASE__.replace(/\/+$/, '')
          : '';
      return {
        hero: base + '/src/assets/images/hero_mdigi_showcase_1796887418688.jpg',
        heroShowcase: base + '/src/assets/images/hero_mdigi_showcase_1796887418688.jpg',
        heroWhiteLabel: base + '/src/assets/images/hero_mdigi_whitelabel_1796887419526.jpg',
        heroQrisCheckout: base + '/src/assets/images/hero_mdigi_qris_checkout_1796887419540.jpg',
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
        caferesto: base + '/src/assets/images/app_caferesto_pos_1796743987278.jpg',
        kost: base + '/src/assets/images/app_kost_kontrakan_1796744756940.jpg',
        rtrwnet: base + '/src/assets/images/app_rtrwnet_wifi_1796745434830.jpg',
        olahraga: base + '/src/assets/images/app_olahraga_arena_1796746383929.jpg',
        koperasi: base + '/src/assets/images/app_koperasi_ksp_1796747060340.jpg',
        gym: base + '/src/assets/images/app_gym_studio_1796747996779.jpg',
        warga: base + '/src/assets/images/app_warga_rtrw_1796749017539.jpg',
        petshop: base + '/src/assets/images/app_petshop_grooming_1796750026147.jpg',
        umroh: base + '/src/assets/images/app_umroh_travel_1796751028854.jpg',
        gereja: base + '/src/assets/images/gereja_catalog_thumb_1796781014243.jpg',
        ziswaf: base + '/src/assets/images/ziswaf_catalog_thumb_1797020710075.jpg',
        pamsimas: base + '/src/assets/images/pamsimas_catalog_thumb_1797138938753.jpg',
        brilink: base + '/src/assets/images/brilink_catalog_thumb_1797138935038.jpg',
        banksampah: base + '/src/assets/images/banksampah_catalog_thumb_1797138933481.jpg',
        catering: base + '/src/assets/images/catering_catalog_thumb_1797138937629.jpg',
        kontraktor: base + '/src/assets/images/kontraktor_catalog_thumb_1797138937147.jpg',
        galongas: base + '/src/assets/images/galongas_catalog_thumb_1797138938158.jpg',
        companyprofile: base + '/src/assets/images/card_companyprofile_1797235975033.jpg',
      };
    })(),

    appMeta: {
      sekolah: {
        label: 'mdigi Sekolah',
        short: 'Sekolah',
        tagline: 'SPP, PPDB Online, Tabungan Siswa, Penggajian Guru & BKU',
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
        tagline: 'Kalkulator Luas PxL & Lembaran, Tracking Produksi, Shift Kasir & DP/Pelunasan',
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
        tagline: 'Kasir POS Cepat, Stok Opname, Barcode/QR, Shift Kasir & Laporan Laba Harian',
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
        tagline: 'Kasir Timbang Kiloan & Satuan, Tracking 5 Tahap, Shift Kasir & WA Siap Ambil',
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
        tagline: 'Kasir Obat OTC & Resep, Stok Opname, Batch & Alert ED, Barcode & Etiket WA',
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
        tagline: 'Antrean Poli, Rekam Medis SOAP & ICD-10, Jadwal Kontrol WA & Kasir Medis',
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
        tagline: 'Work Order (No. Pol), Stok Opname Sparepart & Oli, Mekanik & Garansi Servis',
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
        tagline: 'Syahriah Pondok, PSB Online, Mutabaah Tahfidz, Uang Saku Cashless & Portal Wali',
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
        tagline: 'Kasir Jasa + Retail, Stok Opname Produk, Komisi Capster & Booking Kursi',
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
        tagline: 'Terima Unit & IMEI, ACC Biaya WA, Stok Opname Sparepart, Garansi & Laba',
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
        tagline: 'Etalase Web + Keranjang WA, Stok Opname, Auto-WebP ≤60 KB, Mode CDN R2 & 0-EP',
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
      caferesto: {
        label: 'mdigi Cafe & Resto',
        short: 'Cafe & Resto',
        tagline: 'Kasir F&B POS, Denah Meja & Open Bill, QR Self-Order, KDS & Stok Opname Bahan',
        icon: 'coffee',
        colorText: 'text-amber-700',
        colorBg: 'bg-amber-50',
        demoTenantId: 'tenant-kopi-senja',
        roles: [
          { id: 'owner', label: 'Owner / Manajer Cafe' },
          { id: 'kasir', label: 'Kasir / Waiter' },
          { id: 'dapur', label: 'Barista / Kitchen KDS' },
        ],
      },
      kost: {
        label: 'mdigi Kost & Kontrakan',
        short: 'Kost & Kontrakan',
        tagline: 'Denah Kamar, Tagihan Bulanan + Meteran Listrik kWh, Denda Telat, Kontrak A4 & Portal Penghuni',
        icon: 'home',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-kost-harmoni',
        roles: [
          { id: 'owner', label: 'Pemilik / Ibu Kos' },
          { id: 'penjaga', label: 'Penjaga / Admin Kos' },
          { id: 'penghuni', label: 'Portal Penghuni Kos' },
        ],
      },
      rtrwnet: {
        label: 'mdigi Billing WiFi / RT-RW Net',
        short: 'Billing WiFi',
        tagline: 'Pelanggan PPPoE, MikroTik REST API & Auto-Isolir 1-Klik, Voucher Hotspot, ODP & Portal Pelanggan',
        icon: 'wifi',
        colorText: 'text-cyan-700',
        colorBg: 'bg-cyan-50',
        demoTenantId: 'tenant-wifi-nusantara',
        roles: [
          { id: 'owner', label: 'Pemilik / Admin ISP' },
          { id: 'teknisi', label: 'Teknisi Lapangan / Kolektor' },
          { id: 'pelanggan', label: 'Portal Pelanggan WiFi' },
        ],
      },
      olahraga: {
        label: 'mdigi Booking Lapangan',
        short: 'Booking Lapangan',
        tagline: 'Jadwal Padel, Badminton, Futsal & Mini Soccer, Anti Double-Booking, Member Kuota, Sewa Alat & QRIS 0%',
        icon: 'trophy',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-arena-olahraga',
        roles: [
          { id: 'owner', label: 'Pemilik / Manajer Arena' },
          { id: 'kasir', label: 'Kasir / Admin Lapangan' },
          { id: 'pemain', label: 'Portal Booking Pemain' },
        ],
      },
      koperasi: {
        label: 'mdigi Koperasi Simpan Pinjam',
        short: 'Koperasi KSP',
        tagline: 'Simpanan Pokok/Wajib/Sukarela, Pinjaman Flat & Anuitas, Akad A4, Tagihan Angsuran QRIS 0%, Kalkulator SHU RAT & Portal Anggota',
        icon: 'landmark',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-ksp-sejahtera',
        roles: [
          { id: 'pengurus', label: 'Pengurus / Ketua & Bendahara' },
          { id: 'teller', label: 'Teller / Kolektor Lapangan' },
          { id: 'anggota', label: 'Portal Anggota Koperasi' },
        ],
      },
      gym: {
        label: 'mdigi Gym, Fitness & Studio',
        short: 'Gym & Studio',
        tagline: 'Check-In QR Member, Daily Pass, Paket Pilates/Yoga, Freeze Cuti, Jadwal Kelas Anti-Overbook, Personal Trainer & Portal Member',
        icon: 'dumbbell',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-pulse-gym',
        roles: [
          { id: 'owner', label: 'Pemilik / Manajer Studio' },
          { id: 'frontdesk', label: 'Resepsionis / Instruktur' },
          { id: 'member', label: 'Portal Member Studio' },
        ],
      },
      warga: {
        label: 'mdigi Kas RT/RW & DKM Masjid',
        short: 'RT/RW & DKM',
        tagline: 'Iuran Warga (IPL/Keamanan/Sampah) Batch 1-Klik, Data KK, Surat Pengantar A4, Kas DKM Masjid (Infaq/Zakat/Qurban), QRIS 0% & Portal Transparansi',
        icon: 'building-2',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-rt05-harmoni',
        roles: [
          { id: 'pengurus', label: 'Pengurus RT / Bendahara & DKM' },
          { id: 'sekretaris', label: 'Sekretaris / Petugas Ronda' },
          { id: 'warga', label: 'Portal Transparansi Warga' },
        ],
      },
      petshop: {
        label: 'mdigi Pet Shop, Grooming & Pet Hotel',
        short: 'Pet Shop',
        tagline: 'Kasir POS & Stok Opname Pakan, Antrean Grooming 4 Tahap, Denah Pet Hotel + Laporan WA, Vaksin & QRIS 0%',
        icon: 'paw-print',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-pawshouse',
        roles: [
          { id: 'owner', label: 'Owner / Admin Pet Shop' },
          { id: 'groomer', label: 'Groomer & Kasir' },
          { id: 'pemilik', label: 'Portal Pemilik Anabul' },
        ],
      },
      umroh: {
        label: 'mdigi Travel Umroh & Tour Organizer',
        short: 'Travel Umroh',
        tagline: 'Paket & Kloter, Manifest A4, Rooming List & Label Koper QR, Checklist Paspor <7 Bln/Visa, Cicilan QRIS 0% & Agen',
        icon: 'plane',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-alharamain',
        roles: [
          { id: 'owner', label: 'Pimpinan / Admin Travel' },
          { id: 'staff', label: 'Staf Operasional / CS' },
          { id: 'jamaah', label: 'Portal Jamaah' },
        ],
      },
      gereja: {
        label: 'mdigi Manajemen Gereja & Jemaat (ChMS)',
        short: 'Gereja & Jemaat',
        tagline: 'Database Jemaat & KK, Jadwal Ibadah & Roster Pelayan (Musik/WL/Usher), Persembahan & Perpuluhan QRIS 0%, Warta Jemaat Digital, Pokok Doa & Pastoral, Surat Gereja A4 & Portal Jemaat',
        icon: 'church',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-gki-kasihkarunia',
        roles: [
          { id: 'majelis', label: 'Gembala / Majelis & Bendahara' },
          { id: 'pelayan', label: 'Sekretariat / Koordinator Pelayan' },
          { id: 'jemaat', label: 'Portal Jemaat Digital' },
        ],
      },
      ziswaf: {
        label: 'mdigi ZISWAF & LAZ (Zakat, Infaq, Sedekah & Wakaf)',
        short: 'ZISWAF & LAZ',
        tagline: 'Ledger Pemisahan Dana PSAK 109, Bukti Setor Zakat (BSZ) Pengurang PPh, Gerakan Kotak Infaq / KOIN (UPZIS), Database Muzakki (NPWZ) & Mustahik 8 Asnaf + Survei, Penyaluran 5 Pilar (BAST A4), Sertifikat Wakaf & Kalkulator Zakat QRIS 0%',
        icon: 'heart-handshake',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-laz-amanah',
        roles: [
          { id: 'amil', label: 'Ketua / Amil & Bendahara' },
          { id: 'relawan', label: 'UPZIS / Kolektor Koin & Survei' },
          { id: 'muzakki', label: 'Portal Muzakki & Transparansi' },
        ],
      },
      pamsimas: {
        label: 'mdigi PAMSIMAS & HIPPAM (Air Bersih Desa)',
        short: 'PAMSIMAS & HIPPAM',
        tagline: 'Catat Meter Air m³ Lapangan per Blok/Dusun, Tarif Progresif & Biaya Beban Otomatis, Tagihan Bulanan & Tunggakan, Cetak Struk Bluetooth 58mm, Kirim WA & Portal Pelanggan QRIS 0%',
        icon: 'droplets',
        colorText: 'text-sky-700',
        colorBg: 'bg-sky-50',
        demoTenantId: 'tenant-pamsimas-tirta-mandiri',
        roles: [
          { id: 'pengurus', label: 'Pengurus / Bendahara KPSPAMS' },
          { id: 'petugas', label: 'Petugas Catat Meter Lapangan' },
          { id: 'pelanggan', label: 'Portal Pelanggan (Cek No. SR)' },
        ],
      },
      brilink: {
        label: 'mdigi Agen BRILink & Konter Pulsa',
        short: 'Agen BRILink',
        tagline: 'Multi-Dompet Real-Time (Laci Tunai, BRI, BCA, Mandiri, DANA, Server Pulsa), Kasir Tarik Tunai/Transfer/Top-Up Otomatis Mutasi 2 Dompet, Laba Biaya Admin Bersih, Balancing & Struk Mini ATM 58mm',
        icon: 'landmark',
        colorText: 'text-blue-700',
        colorBg: 'bg-blue-50',
        demoTenantId: 'tenant-brilink-berkah-jaya',
        roles: [
          { id: 'owner', label: 'Pemilik Agen / Owner' },
          { id: 'kasir', label: 'Kasir / Operator Loket' },
        ],
      },
      banksampah: {
        label: 'mdigi Bank Sampah Digital (BSU)',
        short: 'Bank Sampah',
        tagline: 'Kasir Timbang Sampah Kg per Jenis, Buku Tabungan Nasabah Digital, Pencairan Tunai/Tukar Sembako, Stok Gudang & Penjualan ke Pengepul, Laba Operasional & Portal Cek Saldo Nasabah',
        icon: 'recycle',
        colorText: 'text-emerald-700',
        colorBg: 'bg-emerald-50',
        demoTenantId: 'tenant-banksampah-hijau-lestari',
        roles: [
          { id: 'pengurus', label: 'Direktur / Bendahara BSU' },
          { id: 'petugas', label: 'Petugas Timbang & Gudang' },
          { id: 'nasabah', label: 'Portal Nasabah (Cek Tabungan)' },
        ],
      },
      catering: {
        label: 'mdigi Catering, Bakery PO & Dapur MBG',
        short: 'Catering & Bakery PO',
        tagline: 'Jadwal Produksi & Pengiriman per Tanggal/Jam, Kalkulator Daftar Belanja Bahan (Shopping List) & HPP Otomatis dari Resep, Manajemen DP/Pelunasan QRIS 0%, Surat Jalan A5 & Label Box 58mm',
        icon: 'chef-hat',
        colorText: 'text-amber-700',
        colorBg: 'bg-amber-50',
        demoTenantId: 'tenant-catering-dapur-nusantara',
        roles: [
          { id: 'owner', label: 'Owner / Admin Order' },
          { id: 'dapur', label: 'Tim Dapur & Kurir Pengantar' },
        ],
      },
      kontraktor: {
        label: 'mdigi Kontraktor, Proyek RAB & Tukang',
        short: 'Kontraktor & RAB',
        tagline: 'Kontrol Anggaran RAB vs Realisasi per Proyek, Jadwal Termin Klien & Invoice A4, Pencatatan Nota Belanja Material & Subkon, Absensi Harian + Kasbon + Slip Upah Mingguan Tukang Otomatis',
        icon: 'hard-hat',
        colorText: 'text-orange-700',
        colorBg: 'bg-orange-50',
        demoTenantId: 'tenant-kontraktor-karya-bangun',
        roles: [
          { id: 'owner', label: 'Direktur / Kontraktor' },
          { id: 'mandor', label: 'Mandor Lapangan & Logistik' },
        ],
      },
      galongas: {
        label: 'mdigi Depot Air Galon & Pangkalan Gas LPG',
        short: 'Depot Galon & Gas',
        tagline: 'Kasir Cepat & Antrean Kurir Delivery, Harga Eceran vs Warung/Grosir, Pelacakan Galon & Tabung Gas Kosong Dipinjam Pelanggan + Pengingat WA, Kartu Kupon 10x Isi Gratis 1x & Stok Isi/Kosong',
        icon: 'flame',
        colorText: 'text-cyan-700',
        colorBg: 'bg-cyan-50',
        demoTenantId: 'tenant-galongas-tirta-segar',
        roles: [
          { id: 'owner', label: 'Pemilik Depot / Kasir' },
          { id: 'kurir', label: 'Kurir Antar Jemput' },
        ],
      },
      companyprofile: {
        label: 'mdigi Web Profil Perusahaan',
        short: 'Web Profil Perusahaan',
        tagline: 'Website Company Profile Siap Pakai dengan 5 Pilihan Template Modern Responsive, Editor Layanan & Portofolio, Kompres WebP Otomatis, Kotak Masuk Prospek RFQ + WA & Ekspor HTML Statis',
        icon: 'globe',
        colorText: 'text-blue-700',
        colorBg: 'bg-blue-50',
        demoTenantId: 'tenant-companyprofile-nusantara',
        roles: [
          { id: 'owner', label: 'Admin / Pemilik Perusahaan' },
          { id: 'editor', label: 'Tim Marketing / Konten' },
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
          title: 'mdigi.my.id — 36 Aplikasi Kasir POS Gratis, Web Profil Perusahaan, UMKM & Lembaga',
          description:
            'Coba GRATIS 36 aplikasi kasir POS Android, Web Profil Perusahaan, Agen BRILink, PAMSIMAS/HIPPAM, Bank Sampah, Catering PO, Kontraktor RAB, Depot Galon Gas, ZISWAF LAZ, sekolah & klinik. QRIS 0% potongan!',
          keywords:
            'aplikasi kasir gratis, aplikasi web profil perusahaan, aplikasi kasir android gratis, software pos gratis indonesia, aplikasi pembukuan umkm gratis, aplikasi pamsimas hippam gratis, aplikasi pembukuan agen brilink gratis, aplikasi bank sampah digital gratis, aplikasi usaha catering bakery po gratis, aplikasi kas proyek kontraktor rab tukang gratis, aplikasi depot air galon gas lpg gratis, aplikasi lembaga zakat ziswaf laz gratis, aplikasi ppdb online sekolah pesantren gratis, aplikasi klinik rekam medis soap icd 10 gratis, aplikasi billing rt rw net mikrotik gratis, aplikasi beli putus white label, mdigi.my.id',
          canonicalPath: '/',
          ogType: 'website',
          imageKey: 'heroShowcase',
          imageAlt: 'mdigi.my.id — 36 Aplikasi Kasir POS Android Gratis Coba, Web Profil Perusahaan, Agen BRILink, PAMSIMAS Air Desa, Bank Sampah, Catering PO, Kontraktor RAB, Depot Galon Gas & ZISWAF PSAK 109',
          robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
        },
        landingCategories: {
          perkantoran: {
            title: 'Aplikasi PAMSIMAS, Bank Sampah, ZISWAF, E-Office, HRIS & Koperasi Gratis Coba — mdigi.my.id',
            description:
              'Coba GRATIS software PAMSIMAS/HIPPAM catat meter air m³, Bank Sampah Digital tabungan nasabah, ZISWAF & LAZ PSAK 109, E-Office TTE QR, HRIS PPh 21, Koperasi KSP, Kas RT/RW & Gereja ChMS.',
            keywords:
              'aplikasi pamsimas hippam gratis, aplikasi bank sampah digital gratis, aplikasi zakat infaq shadaqah wakaf gratis, aplikasi e-office gratis, software hris payroll umkm gratis, aplikasi koperasi simpan pinjam ksp gratis, aplikasi kas rt rw dkm masjid gratis, aplikasi manajemen gereja chms gratis, mdigi.my.id',
            imageKey: 'eoffice',
          },
          jasa: {
            title: 'Aplikasi Agen BRILink, Kontraktor RAB, WiFi MikroTik, Umroh & Kost Gratis Coba — mdigi.my.id',
            description:
              'Coba GRATIS aplikasi pembukuan Agen BRILink & Konter multi-dompet, Kontraktor & Proyek RAB kasbon tukang, billing WiFi MikroTik, travel umroh, booking padel/futsal, pet shop, kost, gym & servis HP.',
            keywords:
              'aplikasi pembukuan agen brilink gratis, aplikasi kas proyek kontraktor rab gratis, aplikasi billing rt rw net mikrotik gratis, aplikasi travel umroh gratis, aplikasi booking lapangan padel gratis, aplikasi pet shop grooming pet hotel gratis, aplikasi pengelola kost android gratis, aplikasi gym fitness pilates gratis, mdigi.my.id',
            imageKey: 'olahraga',
          },
          pendidikan: {
            title: 'Aplikasi SPP & PPDB Sekolah, Pesantren, Bimbel & PAUD Gratis Coba — mdigi.my.id',
            description:
              'Coba GRATIS aplikasi SPP & PPDB Online sekolah, syahriah, tahfidz & PSB Online pesantren, kuota bimbel, serta buku penghubung PAUD/Daycare. Gratis potongan QRIS 0%.',
            keywords:
              'aplikasi spp sekolah gratis, aplikasi ppdb online gratis, aplikasi pembayaran sekolah qris gratis, aplikasi pesantren tahfidz psb online gratis, aplikasi bimbel kursus gratis, aplikasi paud daycare gratis, mdigi.my.id',
            imageKey: 'sekolah',
          },
          kesehatan: {
            title: 'Aplikasi Apotek Stok Opname & Klinik Rekam Medis Gratis Coba — mdigi.my.id',
            description:
              'Coba GRATIS aplikasi apotek stok obat batch ED & Stok Opname, tebus resep, serta aplikasi klinik bidan antrean poli, Rekam Medis SOAP & ICD-10 dengan QRIS 0%.',
            keywords:
              'aplikasi apotek gratis, aplikasi apotek stok opname terbaik, aplikasi stok obat batch ed gratis, aplikasi klinik bidan gratis, rekam medis elektronik soap icd 10 gratis, kasir apotek qris, mdigi.my.id',
            imageKey: 'bannerApotekKlinik',
          },
          retail: {
            title: 'Aplikasi Kasir POS, Catering PO, Depot Galon Gas, Cafe KDS & Toko Gratis Coba — mdigi.my.id',
            description:
              'Coba GRATIS aplikasi kasir POS Android Bluetooth 58mm, Catering & Bakery PO kalkulator belanja bahan, Depot Air Galon & Gas LPG lacak galon pinjaman, Cafe KDS, Toko Online WA, Bengkel & Laundry.',
            keywords:
              'aplikasi kasir gratis, aplikasi usaha catering bakery po gratis, aplikasi depot air galon gas lpg gratis, aplikasi kasir android gratis, aplikasi kasir cafe resto kds gratis, aplikasi toko online umkm whatsapp gratis, aplikasi bengkel work order gratis, aplikasi laundry kiloan gratis, qris 0 persen, mdigi.my.id',
            imageKey: 'caferesto',
          },
        },
        'platform-login': {
          title: 'Login Super Admin Platform — mdigi.my.id',
          description:
            'Masuk ke panel administrator platform mdigi.my.id untuk mengelola tenant, katalog 36 aplikasi, kontribusi sukarela 1 bulan, dan lisensi White-Label.',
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
            'Dashboard kendali utama platform multi-tenant mdigi.my.id untuk manajemen tenant aktif, kontribusi sukarela perawatan server, katalog 36 aplikasi, dan lisensi White-Label.',
          keywords: 'dashboard super admin mdigi.my.id, manajemen tenant saas',
          canonicalPath: '/admin',
          ogType: 'website',
          imageKey: 'hero',
          robots: 'noindex, nofollow',
          tabs: {
            overview: 'Ringkasan Platform',
            tenants: 'Manajemen Tenant',
            articles: 'Artikel & Blog SEO',
            catalog: 'Katalog & Harga Lisensi',
            platform: 'Pengaturan Platform',
            roles: 'Role & Hak Akses',
            system: 'Backup & Sistem',
          },
        },
        article: {
          titleTemplate: '{articleTitle} — mdigi.my.id',
          descriptionTemplate: '{articleExcerpt}',
          ogType: 'article',
          robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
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
          defaultTitle: 'mdigi Sekolah — Aplikasi SPP, PPDB Online, Tabungan & BKU',
          descriptionTemplate:
            'Kelola pembayaran SPP, PPDB Online, tabungan siswa, penggajian guru, portal wali murid & BKU {tenantName} secara transparan dengan {appLabel} (QRIS 0%, cetak Bluetooth & Export Excel).',
          loginDescriptionTemplate:
            'Portal login Bendahara, Kepala Sekolah & Wali Murid {tenantName}. Cek tagihan SPP, PPDB Online, tabungan siswa, dan laporan keuangan sekolah via {appLabel}.',
          keywords:
            'aplikasi spp sekolah, ppdb online sekolah, tabungan siswa, penggajian guru, buku kas umum sekolah, portal wali murid, {tenantName}, mdigi sekolah',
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
          defaultTitle: 'mdigi Pesantren — Syahriah, PSB Online, Tahfidz & Uang Saku',
          descriptionTemplate:
            'Digitalisasi syahriah pondok, PSB Online santri baru, buku mutabaah setoran tahfidz, dompet uang saku cashless & portal wali santri {tenantName} dengan {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Pengasuh, Ustadz/Musyrif & Wali Santri {tenantName}. Pantau hafalan tahfidz, PSB Online, syahriah, dan saldo uang saku santri via {appLabel}.',
          keywords:
            'aplikasi pesantren, psb online pesantren, aplikasi tahfidz, pembayaran syahriah pondok, uang saku cashless santri, portal wali santri, {tenantName}, mdigi pesantren',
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
          defaultTitle: 'mdigi Toko Umum — Kasir POS, Stok Opname & Laba Rugi',
          descriptionTemplate:
            'Layani transaksi kasir POS cepat, Stok Opname fisik, Shift Kasir, scan barcode/QR, cetak Bluetooth 58mm/80mm, dan cek laba harian {tenantName} menggunakan {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Owner & Kasir {tenantName} ({appLabel}). Catat penjualan retail, stok opname barang, shift kasir, pembayaran QRIS 0%, dan laporan laba rugi harian.',
          keywords:
            'aplikasi kasir toko, stok opname toko, pos retail umkm, manajemen stok barang, cetak struk bluetooth 58mm 80mm, laporan laba rugi toko, {tenantName}, mdigi toko',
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
          defaultTitle: 'mdigi Apotek — Kasir Obat, Stok Opname, Batch & Alert ED',
          descriptionTemplate:
            'Kelola penjualan obat OTC & tebus resep dokter, Stok Opname fisik obat, nomor batch & peringatan ED, serta cetak etiket {tenantName} dengan {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Apoteker & Kasir {tenantName} ({appLabel}) untuk transaksi obat bebas/resep, stok opname & batch/ED, dan pembukuan apotek.',
          keywords:
            'aplikasi apotek, stok opname apotek, kasir obat resep otc, manajemen stok batch obat, alert kedaluwarsa obat ed, etiket obat, {tenantName}, mdigi apotek',
          schemaCategory: 'MedicalApplication',
          imageKey: 'apotek',
        },
        klinik: {
          titleSuffix: 'mdigi Klinik & Bidan',
          defaultTitle: 'mdigi Klinik & Bidan — Antrean, Rekam Medis SOAP & ICD-10',
          descriptionTemplate:
            'Atur antrean poli pasien, Rekam Medis SOAP & kode diagnosa ICD-10, pengingat jadwal kontrol via WhatsApp, dan kasir tindakan {tenantName} dengan {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Dokter, Bidan & Admin Pendaftaran {tenantName} ({appLabel}) untuk mengelola antrean pasien, rekam medis SOAP ICD-10, dan kasir klinik.',
          keywords:
            'aplikasi klinik bidan, rekam medis soap icd 10, antrean poli pasien, jadwal kontrol pasien wa, kasir tindakan medis, {tenantName}, mdigi klinik',
          schemaCategory: 'MedicalApplication',
          imageKey: 'klinik',
        },
        bengkel: {
          titleSuffix: 'mdigi Bengkel',
          defaultTitle: 'mdigi Bengkel — Work Order, Stok Opname Sparepart & Mekanik',
          descriptionTemplate:
            'Catat Work Order servis (No. Polisi & KM), Stok Opname sparepart/oli, tracking pengerjaan mekanik & garansi servis {tenantName} via {appLabel}.',
          loginDescriptionTemplate:
            'Portal login Service Advisor & Mekanik {tenantName} ({appLabel}) untuk work order kendaraan, stok opname suku cadang, dan nota servis bengkel.',
          keywords:
            'aplikasi bengkel, stok opname sparepart bengkel, kasir work order bengkel, stok sparepart dan oli, tracking servis mekanik, garansi bengkel motor mobil, {tenantName}, mdigi bengkel',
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
        caferesto: {
          titleSuffix: 'mdigi Cafe & Resto POS',
          defaultTitle: 'mdigi Cafe & Resto — Aplikasi Kasir F&B POS, Denah Meja, QR Self-Order & KDS',
          descriptionTemplate:
            'Portal kasir & menu {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Open bill meja, QR self-order, layar dapur KDS, split bill & QRIS 0%.',
          loginDescriptionTemplate:
            'Login Owner, Kasir & Dapur {tenantName} ({appLabel}). Kelola pesanan meja, KDS barista/dapur, stok bahan baku & laporan kas harian.',
          keywords:
            'aplikasi kasir cafe resto, software pos f&b indonesia, qr self order meja, layar dapur kds, kasir restoran bluetooth 58mm, {tenantName}, mdigi caferesto',
          schemaCategory: 'BusinessApplication',
          imageKey: 'caferesto',
        },
        kost: {
          titleSuffix: 'mdigi Kost & Kontrakan',
          defaultTitle: 'mdigi Kost & Kontrakan — Aplikasi Pengelola Indekos, Tagihan Sewa & kWh',
          descriptionTemplate:
            'Portal manajemen {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Denah kamar, tagihan sewa & meteran listrik kWh otomatis, surat kontrak A4 & QRIS 0%.',
          loginDescriptionTemplate:
            'Login Pemilik, Penjaga & Penghuni {tenantName} ({appLabel}). Pantau kamar kosong, tagihan bulanan & keluhan penghuni.',
          keywords:
            'aplikasi pengelola kost android, software manajemen indekos indonesia, pms kost tagihan otomatis, aplikasi kontrakan meteran kwh, {tenantName}, mdigi kost',
          schemaCategory: 'BusinessApplication',
          imageKey: 'kost',
        },
        rtrwnet: {
          titleSuffix: 'mdigi Billing WiFi RT-RW Net',
          defaultTitle: 'mdigi Billing WiFi RT-RW Net — MikroTik REST API, PPPoE & Voucher',
          descriptionTemplate:
            'Portal billing WiFi {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Koneksi langsung MikroTik REST API, tagihan PPPoE, auto-isolir 1-klik, voucher hotspot & QRIS 0%.',
          loginDescriptionTemplate:
            'Login Admin, Teknisi & Pelanggan {tenantName} ({appLabel}). Kelola pelanggan PPPoE, MikroTik REST API, ODP, tiket gangguan LOS & tagihan WiFi.',
          keywords:
            'aplikasi billing rt rw net, mikrotik rest api routeros v7, software mikrotik hotspot voucher, billing wifi pppoe auto isolir, aplikasi isp lokal indonesia, {tenantName}, mdigi rtrwnet',
          schemaCategory: 'BusinessApplication',
          imageKey: 'rtrwnet',
        },
        olahraga: {
          titleSuffix: 'mdigi Booking Lapangan Padel & GOR',
          defaultTitle: 'mdigi Booking Lapangan — Aplikasi Sewa Lapangan Padel, Badminton & Futsal',
          descriptionTemplate:
            'Booking online lapangan {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Jadwal real-time anti double-booking, tarif prime-time & bayar QRIS 0%.',
          loginDescriptionTemplate:
            'Login Pengelola, Kasir & Pemain {tenantName} ({appLabel}). Kelola jadwal padel, badminton, futsal, mini soccer & kuota member.',
          keywords:
            'aplikasi booking lapangan padel, software manajemen lapangan padel, aplikasi sewa lapangan badminton futsal, reservasi sport center online, {tenantName}, mdigi olahraga',
          schemaCategory: 'SportsApplication',
          imageKey: 'olahraga',
        },
        koperasi: {
          titleSuffix: 'mdigi Koperasi Simpan Pinjam (KSP)',
          defaultTitle: 'mdigi Koperasi KSP — Simpanan, Pinjaman Anuitas/Flat & Pembagian SHU RAT',
          descriptionTemplate:
            'Portal anggota {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Transparansi simpanan pokok/wajib/sukarela, angsuran pinjaman, akad A4 & SHU RAT.',
          loginDescriptionTemplate:
            'Login Pengurus, Teller & Anggota {tenantName} ({appLabel}). Kelola simpan pinjam, denda otomatis & laporan SHU.',
          keywords:
            'aplikasi koperasi simpan pinjam ksp, software pembagian shu rat, kalkulator pinjaman anuitas flat menurun, aplikasi koperasi indonesia, {tenantName}, mdigi koperasi',
          schemaCategory: 'FinanceApplication',
          imageKey: 'koperasi',
        },
        gym: {
          titleSuffix: 'mdigi Gym, Fitness & Studio Pilates',
          defaultTitle: 'mdigi Gym & Studio — Check-In QR Member, Kelas Pilates/Yoga & Personal Trainer',
          descriptionTemplate:
            'Portal member {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Check-in QR, booking kelas pilates/yoga, paket PT & pembayaran QRIS 0%.',
          loginDescriptionTemplate:
            'Login Owner, Frontdesk & Member {tenantName} ({appLabel}). Kelola membership gym, freeze cuti, jadwal kelas & komisi PT.',
          keywords:
            'aplikasi gym fitness indonesia, software pilates yoga studio, aplikasi membership gym check in qr, aplikasi personal trainer, {tenantName}, mdigi gym',
          schemaCategory: 'HealthApplication',
          imageKey: 'gym',
        },
        warga: {
          titleSuffix: 'mdigi Kas RT/RW & DKM Masjid',
          defaultTitle: 'mdigi Kas RT/RW & DKM Masjid — Iuran Warga IPL, Surat Pengantar & Infaq QRIS',
          descriptionTemplate:
            'Portal transparansi {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Tagihan iuran IPL warga, kas DKM masjid 4 pos, surat pengantar A4 & QRIS 0%.',
          loginDescriptionTemplate:
            'Login Pengurus RT/RW, DKM & Warga {tenantName} ({appLabel}). Pantau kas transparan, iuran warga & pengajuan surat pengantar.',
          keywords:
            'aplikasi kas rt rw iuran warga ipl, aplikasi kas dkm masjid infaq zakat, aplikasi surat pengantar rt rw online, transparansi kas komplek, {tenantName}, mdigi warga',
          schemaCategory: 'BusinessApplication',
          imageKey: 'warga',
        },
        petshop: {
          titleSuffix: 'mdigi Pet Shop, Grooming & Pet Hotel',
          defaultTitle: 'mdigi Pet Shop — Kasir POS Pakan, Antrean Grooming & Pet Hotel Laporan WA',
          descriptionTemplate:
            'Portal pelanggan {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Kasir pakan, antrean grooming 4 tahap, pet hotel + laporan harian WA & pengingat vaksin.',
          loginDescriptionTemplate:
            'Login Owner, Groomer & Pemilik Anabul {tenantName} ({appLabel}). Pantau progres grooming, suite pet hotel & jadwal vaksin.',
          keywords:
            'aplikasi pet shop kasir pakan, aplikasi grooming kucing anjing, software pet hotel laporan harian wa, aplikasi klinik hewan vaksin anabul, {tenantName}, mdigi petshop',
          schemaCategory: 'BusinessApplication',
          imageKey: 'petshop',
        },
        umroh: {
          titleSuffix: 'mdigi Travel Umroh & Halal Tour',
          defaultTitle: 'mdigi Travel Umroh PPIU — Manifest A4, Rooming List, Label Koper QR & Cicilan QRIS 0%',
          descriptionTemplate:
            'Portal jamaah {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Cek kloter keberangkatan, Rooming List hotel, Label Koper QR, status paspor/visa, tabungan cicilan umroh QRIS 0% & manasik.',
          loginDescriptionTemplate:
            'Login Admin Travel, Agen & Jamaah {tenantName} ({appLabel}). Kelola paket umroh, manifest A4, rooming list hotel, label koper QR, dokumen visa & komisi syiar.',
          keywords:
            'software manajemen umroh, rooming list umroh, label koper qr umroh, aplikasi travel haji dan umroh ppiu, aplikasi manifest jamaah umroh, tabungan cicilan umroh qris, {tenantName}, mdigi umroh',
          schemaCategory: 'TravelApplication',
          imageKey: 'umroh',
        },
        gereja: {
          titleSuffix: 'mdigi Manajemen Gereja & Jemaat (ChMS)',
          defaultTitle: 'mdigi Gereja (ChMS) — Data Jemaat & KK, Roster Pelayan & Persembahan QRIS 0%',
          descriptionTemplate:
            'Portal jemaat {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Jadwal ibadah & pelayan, warta digital, persembahan/perpuluhan QRIS 0% & pokok doa pastoral.',
          loginDescriptionTemplate:
            'Login Majelis, Pelayan & Jemaat {tenantName} ({appLabel}). Kelola data jemaat KK, baptis/sidi, roster pelayanan & kas gereja.',
          keywords:
            'aplikasi manajemen gereja chms, software database jemaat kk baptis sidi, aplikasi persembahan perpuluhan qris gereja, jadwal pelayan ibadah warta jemaat, {tenantName}, mdigi gereja',
          schemaCategory: 'BusinessApplication',
          imageKey: 'gereja',
        },
        ziswaf: {
          titleSuffix: 'mdigi ZISWAF & LAZ (PSAK 109)',
          defaultTitle: 'mdigi ZISWAF & LAZ — Akuntansi PSAK 109, BSZ, Koin Infaq, 8 Asnaf & Wakaf QRIS 0%',
          descriptionTemplate:
            'Portal Muzakki & Transparansi Publik {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Kalkulator zakat nisab otomatis, bayar QRIS 0%, unduh BSZ & laporan dana PSAK 109.',
          loginDescriptionTemplate:
            'Login Amil, Kolektor UPZIS & Portal Muzakki {tenantName} ({appLabel}). Kelola penghimpunan BSZ, Koin Infaq, Mustahik 8 Asnaf, Penyaluran 5 Pilar & Wakaf.',
          keywords:
            'aplikasi lembaga zakat ziswaf, software lazisnu lazismu baznas, akuntansi zakat psak 109, bukti setor zakat bsz, aplikasi koin infaq upzis, database mustahik 8 asnaf, {tenantName}, mdigi ziswaf',
          schemaCategory: 'FinanceApplication',
          imageKey: 'ziswaf',
        },
        pamsimas: {
          titleSuffix: 'mdigi PAMSIMAS & HIPPAM (Air Bersih Desa)',
          defaultTitle: 'mdigi PAMSIMAS & HIPPAM Gratis Coba — Catat Meter Air m³, Tarif Progresif & QRIS 0%',
          descriptionTemplate:
            'Portal Pelanggan Air Bersih {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Cek No. SR, riwayat pemakaian meter m³, tagihan bulanan & bayar QRIS 0% potongan.',
          loginDescriptionTemplate:
            'Login Pengurus KPSPAMS, Petugas Catat Meter & Portal Pelanggan {tenantName} ({appLabel}). Catat meteran air lapangan, tarif progresif otomatis & cetak struk 58mm.',
          keywords:
            'aplikasi pamsimas gratis, aplikasi hippam android gratis, catat meter air desa m3, aplikasi tagihan air bumdes, tarif progresif air bersih, {tenantName}, mdigi pamsimas',
          schemaCategory: 'UtilitiesApplication',
          imageKey: 'pamsimas',
        },
        brilink: {
          titleSuffix: 'mdigi Agen BRILink & Konter Pulsa',
          defaultTitle: 'mdigi Agen BRILink & Konter Gratis Coba — Multi-Dompet, Laba Admin & Struk Mini ATM 58mm',
          descriptionTemplate:
            'Layanan Mini ATM, Transfer, Tarik Tunai & Konter Pulsa {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Pencatatan multi-dompet real-time & struk resmi 58mm.',
          loginDescriptionTemplate:
            'Login Owner & Kasir Loket {tenantName} ({appLabel}). Kelola saldo Laci Tunai, Rekening Bank, E-Wallet, Server Pulsa, laba biaya admin bersih & balancing shift.',
          keywords:
            'aplikasi pembukuan agen brilink gratis, aplikasi brilink android gratis, pembukuan konter pulsa brilink, hitung laba admin brilink, multi dompet mini atm, {tenantName}, mdigi brilink',
          schemaCategory: 'FinanceApplication',
          imageKey: 'brilink',
        },
        banksampah: {
          titleSuffix: 'mdigi Bank Sampah Digital (BSU)',
          defaultTitle: 'mdigi Bank Sampah Digital Gratis Coba — Timbang Sampah Kg, Buku Tabungan Nasabah & DLH',
          descriptionTemplate:
            'Portal Nasabah Bank Sampah {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Cek saldo tabungan sampah, riwayat timbang kg & pencairan tunai/sembako.',
          loginDescriptionTemplate:
            'Login Pengurus BSU, Petugas Timbang & Portal Nasabah {tenantName} ({appLabel}). Timbang sampah per jenis, buku tabungan digital, stok gudang & jual ke pengepul.',
          keywords:
            'aplikasi bank sampah digital gratis, software bank sampah unit bsu gratis, buku tabungan bank sampah, aplikasi timbang sampah nasabah, laporan bank sampah dlh, {tenantName}, mdigi banksampah',
          schemaCategory: 'UtilitiesApplication',
          imageKey: 'banksampah',
        },
        catering: {
          titleSuffix: 'mdigi Catering, Bakery PO & Dapur MBG',
          defaultTitle: 'mdigi Catering & Bakery PO Gratis Coba — Jadwal Kirim, Daftar Belanja Bahan & HPP Otomatis',
          descriptionTemplate:
            'Pemesanan Pre-Order Catering & Bakery {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Menu nasi box, tumpeng, kue PO & pembayaran DP QRIS 0%.',
          loginDescriptionTemplate:
            'Login Owner, Admin Order & Tim Dapur {tenantName} ({appLabel}). Jadwal produksi PO, kalkulator Daftar Belanja Bahan otomatis, HPP porsi, Surat Jalan & Label Box 58mm.',
          keywords:
            'aplikasi usaha catering gratis, aplikasi catering nasi box gratis, aplikasi bakery po pre order gratis, kalkulator belanja bahan catering, aplikasi dapur mbg, {tenantName}, mdigi catering',
          schemaCategory: 'BusinessApplication',
          imageKey: 'catering',
        },
        kontraktor: {
          titleSuffix: 'mdigi Kontraktor, Proyek RAB & Tukang',
          defaultTitle: 'mdigi Kontraktor & Proyek RAB Gratis Coba — Kontrol RAB, Termin Klien & Kasbon Tukang',
          descriptionTemplate:
            'Profil Jasa Konstruksi & Kontraktor {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Manajemen proyek RAB transparan, termin klien & Invoice A4.',
          loginDescriptionTemplate:
            'Login Direktur Proyek & Mandor Lapangan {tenantName} ({appLabel}). Kontrol RAB vs realisasi, nota belanja material, absensi harian, kasbon & upah mingguan tukang.',
          keywords:
            'aplikasi kas proyek kontraktor gratis, aplikasi rab kontraktor android gratis, aplikasi absensi kasbon tukang bangunan, software pembukuan mandor proyek, {tenantName}, mdigi kontraktor',
          schemaCategory: 'BusinessApplication',
          imageKey: 'kontraktor',
        },
        galongas: {
          titleSuffix: 'mdigi Depot Air Galon & Gas LPG',
          defaultTitle: 'mdigi Depot Air Galon & Gas LPG Gratis Coba — Lacak Galon Dipinjam & Kupon 10x Gratis 1x',
          descriptionTemplate:
            'Pesan Antar Air Galon & Gas LPG {tenantName} ({subdomain}.mdigi.my.id) berbasis {appLabel}. Delivery cepat, kupon loyalitas 10x isi gratis 1x & bayar QRIS 0%.',
          loginDescriptionTemplate:
            'Login Pemilik Depot & Kurir Delivery {tenantName} ({appLabel}). Kasir eceran/warung, lacak galon & tabung kosong yang dipinjam pelanggan, kupon 10x gratis 1x & stok.',
          keywords:
            'aplikasi depot air galon isi ulang gratis, aplikasi pangkalan gas lpg 3kg gratis, lacak galon dipinjam pelanggan, kupon 10x isi gratis 1x, kasir depot air android gratis, {tenantName}, mdigi galongas',
          schemaCategory: 'BusinessApplication',
          imageKey: 'galongas',
        },
        companyprofile: {
          titleSuffix: 'Aplikasi Web Profil Perusahaan',
          defaultTitle: 'Aplikasi Web Profil Perusahaan Gratis Coba — 5 Template Modern Responsive',
          descriptionTemplate:
            'Profil Resmi {tenantName} ({subdomain}.mdigi.my.id) — Layanan, portofolio proyek, profil tim, legalitas perusahaan, dan permintaan penawaran online.',
          loginDescriptionTemplate:
            'Login Admin & Tim Marketing {tenantName} ({appLabel}). Kelola 5 template modern responsive, layanan, portofolio, testimoni & prospek penawaran.',
          keywords:
            'aplikasi web profil perusahaan gratis, website company profile modern responsive, buat website perusahaan tanpa coding, template company profile pt cv umkm, {tenantName}, web profil perusahaan',
          schemaCategory: 'BusinessApplication',
          imageKey: 'companyprofile',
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
          { id: 'overview', label: 'Ringkasan Platform & Aktivitas', group: 'Operasional' },
          { id: 'visitors', label: 'Analitik Visitor Web & Trafik', group: 'Operasional' },
          { id: 'tenants', label: 'Manajemen Tenant (Tambah, Perpanjang 30 Hr, Kunci)', group: 'Operasional' },
          { id: 'licenses', label: 'Paket Standalone White-Label & Lisensi', group: 'Operasional' },
          { id: 'affiliates', label: 'Affiliate & Komisi White-Label', group: 'Operasional' },
          { id: 'articles', label: 'Artikel & Blog SEO (Tulis, Edit, Publikasi)', group: 'Konten & SEO' },
          { id: 'catalog', label: 'Katalog & Harga Lisensi 36 Aplikasi', group: 'Pengaturan' },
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
      caferesto: {
        label: 'mdigi Cafe & Resto',
        desc: 'Centang menu dan hak akses untuk Owner/Manajer Cafe, Kasir/Waiter, dan Barista/Kitchen KDS.',
        roles: [
          { id: 'owner', label: 'Owner / Manajer Cafe' },
          { id: 'kasir', label: 'Kasir / Waiter' },
          { id: 'dapur', label: 'Barista / Kitchen KDS' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan F&B, Omzet & Menu Terlaris', group: 'Menu' },
          { id: 'pos', label: 'Kasir F&B POS, Varian/Topping & Split Bill', group: 'Menu' },
          { id: 'meja', label: 'Denah Meja, Open Bill & Pelunasan QRIS', group: 'Menu' },
          { id: 'kds', label: 'Layar Dapur & Barista (Kitchen Display KDS)', group: 'Menu' },
          { id: 'qrorder', label: 'QR Self-Order Meja & Simulasi Pesan Mandiri', group: 'Menu' },
          { id: 'menu', label: 'Daftar Menu, Resep & Stok Bahan Baku', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Laba Harian', group: 'Menu' },
          { id: 'pengaturan', label: 'PB1, Service Charge, WiFi Struk & Profil', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Tambah Pesanan, Edit Menu & Restok Bahan', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'], dapur: ['kds'] },
      },
      kost: {
        label: 'mdigi Kost & Kontrakan',
        desc: 'Centang menu dan hak akses untuk Pemilik/Ibu Kos, Penjaga/Admin Kos, dan Portal Penghuni.',
        roles: [
          { id: 'owner', label: 'Pemilik / Ibu Kos' },
          { id: 'penjaga', label: 'Penjaga / Admin Kos' },
          { id: 'penghuni', label: 'Portal Penghuni Kos' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan Hunian, Okupansi & Tunggakan', group: 'Menu' },
          { id: 'kamar', label: 'Denah Kamar, Check-In & Check-Out Deposit', group: 'Menu' },
          { id: 'tagihan', label: 'Tagihan Bulanan, Meteran kWh, Denda & QRIS 0%', group: 'Menu' },
          { id: 'penghuni', label: 'Data Penghuni, KTP, Deposit & Kontrak A4', group: 'Menu' },
          { id: 'komplain', label: 'Tiket Komplain Perbaikan & Portal Penghuni', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) Sewa & Maintenance', group: 'Menu' },
          { id: 'pengaturan', label: 'Tarif Listrik/Air, Denda Telat & Tata Tertib', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Check-In/Out, Terima Bayar & Edit Tarif', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'], penghuni: ['komplain'] },
      },
      rtrwnet: {
        label: 'mdigi Billing WiFi / RT-RW Net',
        desc: 'Centang menu dan hak akses untuk Pemilik/Admin ISP, Teknisi Lapangan/Kolektor, dan Portal Pelanggan WiFi.',
        roles: [
          { id: 'owner', label: 'Pemilik / Admin ISP' },
          { id: 'teknisi', label: 'Teknisi Lapangan / Kolektor' },
          { id: 'pelanggan', label: 'Portal Pelanggan WiFi' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan Jaringan, Pendapatan & Status Isolir', group: 'Menu' },
          { id: 'pelanggan', label: 'Data Pelanggan, PPPoE & Script MikroTik', group: 'Menu' },
          { id: 'tagihan', label: 'Tagihan Bulanan, Auto-Isolir & Pembayaran QRIS 0%', group: 'Menu' },
          { id: 'paket', label: 'Paket Bandwidth & Batch Voucher Hotspot', group: 'Menu' },
          { id: 'odp', label: 'Monitoring ODP, Access Point & Kapasitas Port', group: 'Menu' },
          { id: 'gangguan', label: 'Tiket Gangguan Teknisi & Portal Pelanggan', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Rekap Material', group: 'Menu' },
          { id: 'pengaturan', label: 'Tarif PSB, Jatuh Tempo, Profile Isolir MikroTik', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Tambah Pelanggan, Isolir, Bayar & Generate Voucher', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'], pelanggan: ['gangguan'] },
      },
      olahraga: {
        label: 'mdigi Booking Lapangan',
        desc: 'Centang menu dan hak akses untuk Pemilik/Manajer Arena, Kasir/Admin Lapangan, dan Portal Booking Pemain.',
        roles: [
          { id: 'owner', label: 'Pemilik / Manajer Arena' },
          { id: 'kasir', label: 'Kasir / Admin Lapangan' },
          { id: 'pemain', label: 'Portal Booking Pemain' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan Okupansi, Omzet & Jadwal Hari Ini', group: 'Menu' },
          { id: 'jadwal', label: 'Matriks Jadwal Lapangan per Jam (Anti Bentrok)', group: 'Menu' },
          { id: 'booking', label: 'Daftar Booking, DP/Pelunasan QRIS 0% & Struk 58mm', group: 'Menu' },
          { id: 'member', label: 'Member Rutin Klub & Paket Kuota Jam', group: 'Menu' },
          { id: 'lapangan', label: 'Master Lapangan, Sewa Alat & Kasir Kantin Mini', group: 'Menu' },
          { id: 'portal', label: 'Portal Booking Mandiri Pemain (Cek Slot Real-Time)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Rekap Operasional Arena', group: 'Menu' },
          { id: 'pengaturan', label: 'Jam Operasional, Prime-Time, Min DP & Branding Arena', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Buat Booking, Terima DP/Lunas, Edit Lapangan & Member', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'], pemain: ['portal'] },
      },
      koperasi: {
        label: 'mdigi Koperasi Simpan Pinjam (KSP)',
        desc: 'Centang menu dan hak akses untuk Pengurus/Ketua & Bendahara, Teller/Kolektor Lapangan, dan Portal Anggota Koperasi.',
        roles: [
          { id: 'pengurus', label: 'Pengurus / Ketua & Bendahara' },
          { id: 'teller', label: 'Teller / Kolektor Lapangan' },
          { id: 'anggota', label: 'Portal Anggota Koperasi' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan Dana Simpanan, Pinjaman Beredar & Kolektibilitas', group: 'Menu' },
          { id: 'simpanan', label: 'Buku Simpanan Pokok, Wajib (Batch 1-Klik) & Sukarela', group: 'Menu' },
          { id: 'pinjaman', label: 'Pengajuan, Simulasi Flat/Menurun, Approval & Akad A4', group: 'Menu' },
          { id: 'angsuran', label: 'Tagihan Angsuran, Denda Otomatis, QRIS 0% & Pengingat WA', group: 'Menu' },
          { id: 'anggota', label: 'Buku Induk Anggota & Kalkulator Pembagian SHU RAT', group: 'Menu' },
          { id: 'portal', label: 'Portal Anggota Mandiri (Cek Saldo, Angsuran & Estimasi SHU)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Neraca Kas Koperasi', group: 'Menu' },
          { id: 'pengaturan', label: 'Tarif Simpanan, Suku Bunga, Provisi, Denda & Porsi SHU', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Setor/Tarik Simpanan, Setujui Pinjaman & Terima Angsuran', group: 'Hak Aksi' },
        ],
        lockedCells: { pengurus: ['pengaturan'], anggota: ['portal'] },
      },
      gym: {
        label: 'mdigi Gym, Fitness & Studio (Pilates / Yoga)',
        desc: 'Centang menu dan hak akses untuk Pemilik/Manajer Studio, Resepsionis/Instruktur, dan Portal Member Studio.',
        roles: [
          { id: 'owner', label: 'Pemilik / Manajer Studio' },
          { id: 'frontdesk', label: 'Resepsionis / Instruktur' },
          { id: 'member', label: 'Portal Member Studio' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan Member Aktif, Check-In, Kelas Hari Ini & Omzet', group: 'Menu' },
          { id: 'checkin', label: 'Pos Check-In QR Member & Kasir Daily Pass Walk-In', group: 'Menu' },
          { id: 'member', label: 'Daftar Member, Paket Membership/Kuota, Freeze & Perpanjang', group: 'Menu' },
          { id: 'kelas', label: 'Jadwal Kelas Studio (Pilates/Yoga/Zumba/HIIT) & Booking Slot', group: 'Menu' },
          { id: 'pt', label: 'Personal Trainer (Sisa Sesi PT, Catat Latihan & Komisi Trainer)', group: 'Menu' },
          { id: 'portal', label: 'Portal Member Mandiri (Kartu Digital, Kuota & Perpanjang QRIS 0%)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Laporan Keuangan Studio', group: 'Menu' },
          { id: 'pengaturan', label: 'Jam Operasional, Tarif Daily Pass, Aturan Freeze & Profil Studio', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Check-In, Daftar/Perpanjang Member, Booking Kelas & Bayar Komisi', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'], member: ['portal'] },
      },
      warga: {
        label: 'mdigi Kas RT/RW, Iuran Warga & DKM Masjid',
        desc: 'Centang menu dan hak akses untuk Pengurus RT/Bendahara & DKM, Sekretaris/Petugas Ronda, dan Portal Transparansi Warga.',
        roles: [
          { id: 'pengurus', label: 'Pengurus RT / Bendahara & DKM' },
          { id: 'sekretaris', label: 'Sekretaris / Petugas Ronda' },
          { id: 'warga', label: 'Portal Transparansi Warga' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan KK Aktif, Iuran Bulan Ini, Tunggakan & Saldo DKM', group: 'Menu' },
          { id: 'iuran', label: 'Tagihan Iuran Warga (IPL/Keamanan/Sampah), Batch 1-Klik & WA', group: 'Menu' },
          { id: 'warga', label: 'Buku Induk Data KK, Rumah & Status Hunian Warga', group: 'Menu' },
          { id: 'surat', label: 'Surat Pengantar RT/RW Resmi A4 & Papan Pengumuman Warga', group: 'Menu' },
          { id: 'dkm', label: 'Kas DKM Masjid (Kotak Jumat, Pembangunan, Yatim & Qurban)', group: 'Menu' },
          { id: 'portal', label: 'Portal Transparansi Warga (Cek Iuran, Saldo Kas & Infaq QRIS 0%)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Laporan Keuangan Gabungan', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil RT/RW, DKM Masjid, Tarif Iuran & Jatuh Tempo', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Terbitkan Iuran, Terima Bayar, TTD Surat & Catat Kas DKM', group: 'Hak Aksi' },
        ],
        lockedCells: { pengurus: ['pengaturan'], warga: ['portal'] },
      },
      petshop: {
        label: 'mdigi Pet Shop, Grooming & Pet Hotel',
        desc: 'Centang menu dan hak akses untuk Owner/Admin Pet Shop, Groomer & Kasir, serta Portal Pemilik Anabul.',
        roles: [
          { id: 'owner', label: 'Owner / Admin Pet Shop' },
          { id: 'groomer', label: 'Groomer & Kasir' },
          { id: 'pemilik', label: 'Portal Pemilik Anabul' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Ringkasan Omzet, Antrean Grooming, Okupansi Hotel & Vaksin', group: 'Menu' },
          { id: 'kasir', label: 'Kasir POS Pakan, Pasir, Vitamin & Manajemen Stok Modal', group: 'Menu' },
          { id: 'grooming', label: 'Antrean Grooming 4 Tahap, WA Siap Jemput & Komisi Groomer', group: 'Menu' },
          { id: 'hotel', label: 'Denah Kandang Pet Hotel, Check-In/Out & Laporan Harian', group: 'Menu' },
          { id: 'hewan', label: 'Data Profil Anabul, Alergi & Pengingat Jadwal Vaksin WA', group: 'Menu' },
          { id: 'portal', label: 'Portal Pemilik Anabul (Status Grooming, Laporan Hotel & QRIS 0%)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Laporan Laba Rugi Pet Shop', group: 'Menu' },
          { id: 'pengaturan', label: 'Jam Operasional, Komisi Groomer, Denda Hotel & Profil Usaha', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Transaksi POS, Update Grooming/Hotel & Input Data Anabul', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'], pemilik: ['portal'] },
      },
      umroh: {
        label: 'mdigi Travel Umroh & Tour Organizer',
        desc: 'Centang menu dan hak akses untuk Pimpinan/Admin Travel, Staf Operasional/CS, serta Portal Jamaah Mandiri.',
        roles: [
          { id: 'owner', label: 'Pimpinan / Admin Travel' },
          { id: 'staff', label: 'Staf Operasional / CS' },
          { id: 'jamaah', label: 'Portal Jamaah' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Dana Masuk, Piutang Pelunasan, Kuota Kloter & Alert Paspor/Visa', group: 'Menu' },
          { id: 'paket', label: 'Paket & Kloter Keberangkatan (Quad/Triple/Double), Brosur WA & Jadwal Manasik', group: 'Menu' },
          { id: 'jamaah', label: 'Manifest Jamaah A4, Checklist KTP/KK/Paspor/Vaksin, Status Visa & Koper', group: 'Menu' },
          { id: 'pembayaran', label: 'Tabungan Umroh, DP, Cicilan, Pelunasan QRIS 0% & Kwitansi A5/58mm', group: 'Menu' },
          { id: 'agen', label: 'Mitra Agen Syiar, Perhitungan Komisi per Pax & Pencairan Fee', group: 'Menu' },
          { id: 'portal', label: 'Portal Jamaah Mandiri (Cek Pelunasan, Paspor/Visa, Jadwal Manasik & QRIS 0%)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Laporan Arus Kas Travel Umroh', group: 'Menu' },
          { id: 'pengaturan', label: 'Izin PPIU Kemenag, Fee Agen Default, Batas Paspor/Pelunasan & Profil Biro', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Tambah Kloter, Daftar Jamaah, Terima Setoran & Update Dokumen/Visa', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'], jamaah: ['portal'] },
      },
      gereja: {
        label: 'mdigi Manajemen Gereja & Jemaat (ChMS)',
        desc: 'Centang menu dan hak akses untuk Gembala/Majelis & Bendahara, Sekretariat/Koordinator Pelayan, serta Portal Jemaat Digital.',
        roles: [
          { id: 'majelis', label: 'Gembala / Majelis & Bendahara' },
          { id: 'pelayan', label: 'Sekretariat / Koordinator Pelayan' },
          { id: 'jemaat', label: 'Portal Jemaat Digital' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Jemaat, Persembahan, Ulang Tahun & Pengingat Ibadah', group: 'Menu' },
          { id: 'jemaat', label: 'Database Jemaat & Keluarga (KK), Baptis/Sidi, Wilayah/Komsel & Surat A4', group: 'Menu' },
          { id: 'ibadah', label: 'Jadwal Ibadah, Roster Pelayan (Pengkhotbah, WL, Musik, Usher) & Kehadiran', group: 'Menu' },
          { id: 'persembahan', label: 'Persembahan Ibadah, Perpuluhan, Diakonia, QRIS 0% & Tanda Terima A5/58mm', group: 'Menu' },
          { id: 'warta', label: 'Warta Jemaat Digital, Renungan Mingguan & Bagikan ke Grup WA', group: 'Menu' },
          { id: 'pastoral', label: 'Pokok Doa, Kunjungan Jemaat Sakit, Pendaftaran Baptis/Nikah & Pastoral', group: 'Menu' },
          { id: 'portal', label: 'Portal Jemaat Digital (Warta, Jadwal Ibadah, QRIS Persembahan & Pokok Doa)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Transparansi Keuangan Gereja', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil Gereja, Sinode/Denominasi, Gembala & Kop Surat Resmi', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input Jemaat, Roster, Persembahan, Warta & Tindak Lanjut Pastoral', group: 'Hak Aksi' },
        ],
        lockedCells: { majelis: ['pengaturan'], jemaat: ['portal'] },
      },
      ziswaf: {
        label: 'mdigi ZISWAF & LAZ (Zakat, Infaq, Sedekah & Wakaf)',
        desc: 'Centang menu dan hak akses untuk Ketua/Amil & Bendahara, Kolektor UPZIS/Relawan Survei, serta Portal Muzakki & Transparansi Publik.',
        roles: [
          { id: 'amil', label: 'Ketua / Amil & Bendahara' },
          { id: 'relawan', label: 'UPZIS / Kolektor Koin & Survei' },
          { id: 'muzakki', label: 'Portal Muzakki & Transparansi' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard PSAK 109, Saldo 5 Pos Dana, Rasio ACR & Grafik 8 Asnaf', group: 'Menu' },
          { id: 'penghimpunan', label: 'Penghimpunan ZISWAF, Split Hak Amil Otomatis, BSZ A5/58mm & QRIS 0%', group: 'Menu' },
          { id: 'koin', label: 'Gerakan Kotak Infaq / KOIN (Master Kotak, Jemput Bulanan Kolektor UPZIS)', group: 'Menu' },
          { id: 'mustahik', label: 'Database Muzakki (NPWZ) & Mustahik 8 Asnaf + Survei Kelayakan', group: 'Menu' },
          { id: 'penyaluran', label: 'Penyaluran & Pendayagunaan 5 Pilar Program (Konsumtif/Produktif) + BAST A4', group: 'Menu' },
          { id: 'wakaf', label: 'Manajemen Wakaf Uang & Aset Wakaf Produktif + Sertifikat Wakaf A4', group: 'Menu' },
          { id: 'portal', label: 'Portal Muzakki (Kalkulator Zakat Nisab Otomatis, Cek NPWZ/BSZ & Transparansi)', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Sinkronisasi Mutasi ZISWAF', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil Lembaga/SK BAZNAS, Harga Emas Nisab, Hak Amil & QRIS Lembaga', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input BSZ, Jemput Koin, Verifikasi Mustahik, BAST & Sertifikat Wakaf', group: 'Hak Aksi' },
        ],
        lockedCells: { amil: ['pengaturan'], muzakki: ['portal'] },
      },
      pamsimas: {
        label: 'mdigi PAMSIMAS & HIPPAM (Air Bersih Desa)',
        desc: 'Centang menu dan hak akses untuk Pengurus/Bendahara KPSPAMS, Petugas Catat Meter Lapangan, dan Portal Pelanggan.',
        roles: [
          { id: 'pengurus', label: 'Pengurus / Bendahara KPSPAMS' },
          { id: 'petugas', label: 'Petugas Catat Meter Lapangan' },
          { id: 'pelanggan', label: 'Portal Pelanggan (Cek No. SR)' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Kubikasi m³, Tingkat Tagih & Grafik Pemakaian', group: 'Menu' },
          { id: 'catat', label: 'Catat Meter Air Lapangan per Blok/Dusun (Hitung Progresif Otomatis)', group: 'Menu' },
          { id: 'tagihan', label: 'Tagihan Bulanan, Tunggakan, Bayar QRIS 0%, Struk 58mm & WA', group: 'Menu' },
          { id: 'pelanggan', label: 'Database Sambungan Rumah (SR), Meteran & Golongan Tarif', group: 'Menu' },
          { id: 'tarif', label: 'Skema Tarif Progresif m³, Biaya Beban & Denda Keterlambatan', group: 'Menu' },
          { id: 'portal', label: 'Portal Pelanggan Cek No. SR & Riwayat Pemakaian Air', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Laporan Keuangan KPSPAMS', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil KPSPAMS/HIPPAM, QRIS Lembaga & Kop Struk', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Catat Meter, Terima Pembayaran & Ubah Tarif', group: 'Hak Aksi' },
        ],
        lockedCells: { pengurus: ['pengaturan'], pelanggan: ['portal'] },
      },
      brilink: {
        label: 'mdigi Agen BRILink & Konter Pulsa',
        desc: 'Centang menu dan hak akses untuk Pemilik Agen/Owner dan Kasir/Operator Loket.',
        roles: [
          { id: 'owner', label: 'Pemilik Agen / Owner' },
          { id: 'kasir', label: 'Kasir / Operator Loket' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Total Aset Multi-Dompet, Laba Admin Hari Ini & Grafik', group: 'Menu' },
          { id: 'kasir', label: 'Kasir Tarik Tunai, Transfer, Setor, Top-Up E-Wallet, Pulsa & Struk 58mm', group: 'Menu' },
          { id: 'dompet', label: 'Saldo Multi-Dompet (Laci Tunai, Bank, E-Wallet, Server) & Balancing', group: 'Menu' },
          { id: 'tarif', label: 'Skema Tarif Biaya Admin Otomatis & Harga Produk PPOB/Pulsa', group: 'Menu' },
          { id: 'riwayat', label: 'Riwayat Transaksi Loket, Cetak Ulang Struk & Rekap Tutup Shift', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Rekap Operasional Agen', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil Loket Agen BRILink, Kode Agen & Pengaturan Struk', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Transaksi Loket, Balancing Dompet & Ubah Tarif Admin', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      banksampah: {
        label: 'mdigi Bank Sampah Digital (BSU)',
        desc: 'Centang menu dan hak akses untuk Direktur/Bendahara BSU, Petugas Timbang & Gudang, dan Portal Nasabah.',
        roles: [
          { id: 'pengurus', label: 'Direktur / Bendahara BSU' },
          { id: 'petugas', label: 'Petugas Timbang & Gudang' },
          { id: 'nasabah', label: 'Portal Nasabah (Cek Tabungan)' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Total Sampah Kg, Saldo Tabungan, Laba & Grafik DLH', group: 'Menu' },
          { id: 'timbang', label: 'Kasir Timbang Setor Sampah Multi-Jenis + Cetak Bukti 58mm & WA', group: 'Menu' },
          { id: 'nasabah', label: 'Buku Tabungan Nasabah, No. Rekening & Pencairan Tunai/Sembako', group: 'Menu' },
          { id: 'gudang', label: 'Stok Gudang Sampah (Kg) & Penjualan ke Pengepul / BSI', group: 'Menu' },
          { id: 'katalog', label: 'Katalog Jenis Sampah (Harga Beli Nasabah vs Harga Jual Pengepul)', group: 'Menu' },
          { id: 'portal', label: 'Portal Nasabah Cek Saldo Tabungan & Kg Sampah Terdaur Ulang', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Laporan Operasional Bank Sampah', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil Bank Sampah Unit (BSU), SK RW/DLH & Kop Struk', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Timbang Setoran, Cairkan Tabungan & Jual Stok Gudang', group: 'Hak Aksi' },
        ],
        lockedCells: { pengurus: ['pengaturan'], nasabah: ['portal'] },
      },
      catering: {
        label: 'mdigi Catering, Bakery PO & Dapur MBG',
        desc: 'Centang menu dan hak akses untuk Owner/Admin Order dan Tim Dapur & Kurir Pengantar.',
        roles: [
          { id: 'owner', label: 'Owner / Admin Order' },
          { id: 'dapur', label: 'Tim Dapur & Kurir Pengantar' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Omzet PO, Estimasi HPP/Laba, Jadwal Kirim Hari Ini', group: 'Menu' },
          { id: 'orders', label: 'Papan Jadwal Pre-Order (PO), Status 5 Tahap, DP/Pelunasan & Surat Jalan', group: 'Menu' },
          { id: 'belanja', label: 'Kalkulator Daftar Belanja Bahan (Shopping List) Otomatis per Tanggal', group: 'Menu' },
          { id: 'menu', label: 'Katalog Menu Paket, Resep Takaran Bahan & HPP per Porsi', group: 'Menu' },
          { id: 'pelanggan', label: 'Database Pelanggan, Instansi & Riwayat Pesanan Catering', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Rekap Keuangan Dapur', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil Dapur Catering, QRIS 0% & Pengaturan Label/Surat Jalan', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Input PO, Ubah Status Dapur, Resep & Pelunasan', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      kontraktor: {
        label: 'mdigi Kontraktor, Proyek RAB & Tukang',
        desc: 'Centang menu dan hak akses untuk Direktur/Kontraktor dan Mandor Lapangan & Logistik.',
        roles: [
          { id: 'owner', label: 'Direktur / Kontraktor' },
          { id: 'mandor', label: 'Mandor Lapangan & Logistik' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Nilai Kontrak, RAB vs Realisasi, Margin Proyek & Grafik', group: 'Menu' },
          { id: 'proyek', label: 'Daftar Proyek Aktif, Progres Fisik (%) & Detail Laba Rugi per Proyek', group: 'Menu' },
          { id: 'termin', label: 'Jadwal Termin Pembayaran Klien, Cetak Invoice/Kwitansi A4 & WA', group: 'Menu' },
          { id: 'material', label: 'Pencatatan Nota Belanja Material, Subkon & Sewa Alat per Proyek', group: 'Menu' },
          { id: 'tukang', label: 'Absensi Harian, Kasbon & Hitung Slip Upah Mingguan Tukang', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Arus Kas Lintas Proyek', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil CV/Kontraktor, Kop Invoice A4 & Rekening Perusahaan', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Kelola Proyek, Nota Material, Absensi, Kasbon & Termin', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      galongas: {
        label: 'mdigi Depot Air Galon & Pangkalan Gas LPG',
        desc: 'Centang menu dan hak akses untuk Pemilik Depot/Kasir dan Kurir Antar Jemput.',
        roles: [
          { id: 'owner', label: 'Pemilik Depot / Kasir' },
          { id: 'kurir', label: 'Kurir Antar Jemput' },
        ],
        permissions: [
          { id: 'dashboard', label: 'Dashboard Omzet Harian, Galon/Tabung Dipinjam, Stok & Grafik', group: 'Menu' },
          { id: 'kasir', label: 'Kasir Cepat, Order Delivery Kurir, Kupon 10x Gratis 1x & Struk 58mm', group: 'Menu' },
          { id: 'pinjaman', label: 'Pelacakan Galon & Tabung Gas Kosong Dipinjam Pelanggan + WA', group: 'Menu' },
          { id: 'pelanggan', label: 'Database Pelanggan Eceran/Warung, Saldo Kupon & Piutang Warung', group: 'Menu' },
          { id: 'stok', label: 'Katalog Produk (Harga Eceran vs Warung) & Stok Isi vs Wadah Kosong', group: 'Menu' },
          { id: 'aruskas', label: 'Buku Kas Umum (BKU) & Laporan Harian Depot/Pangkalan', group: 'Menu' },
          { id: 'pengaturan', label: 'Profil Depot/Pangkalan, Target Kupon Gratis & QRIS 0%', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Transaksi Kasir, Delivery, Kembali Wadah & Ubah Stok', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['pengaturan'] },
      },
      companyprofile: {
        label: 'Aplikasi Web Profil Perusahaan',
        desc: 'Centang menu dan hak akses untuk Admin Perusahaan dan Tim Marketing/Konten.',
        roles: [
          { id: 'owner', label: 'Admin / Pemilik Perusahaan' },
          { id: 'editor', label: 'Tim Marketing / Konten' },
        ],
        permissions: [
          { id: 'preview', label: 'Pilih 5 Template Modern Responsive, Warna Aksen, Pratinjau & Ekspor HTML', group: 'Menu' },
          { id: 'profil', label: 'Editor Identitas Perusahaan, Banner Hero, Visi-Misi, Legalitas & Kontak', group: 'Menu' },
          { id: 'layanan', label: 'Kelola Daftar Layanan, Solusi & Estimasi Harga', group: 'Menu' },
          { id: 'portofolio', label: 'Kelola Portofolio Proyek & Studi Kasus Berfoto WebP', group: 'Menu' },
          { id: 'tim', label: 'Kelola Direksi/Tim Inti, Testimoni Klien & FAQ Perusahaan', group: 'Menu' },
          { id: 'leads', label: 'Kotak Masuk Permintaan Penawaran (RFQ), Balas WA & Ekspor CSV', group: 'Menu' },
          { id: 'can_edit', label: 'Izin Ubah Template, Konten Website & Status Prospek', group: 'Hak Aksi' },
        ],
        lockedCells: { owner: ['preview'] },
      },
    },

    defaultRolePermissions: {
      platform: {
        owner: { overview: true, visitors: true, tenants: true, licenses: true, affiliates: true, articles: true, catalog: true, platform: true, roles: true, system: true },
        admin_ops: { overview: true, visitors: true, tenants: true, licenses: false, affiliates: true, articles: true, catalog: true, platform: false, roles: false, system: false },
        finance: { overview: true, visitors: true, tenants: false, licenses: false, affiliates: true, articles: false, catalog: false, platform: false, roles: false, system: false },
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
      caferesto: {
        owner: { dashboard: true, pos: true, meja: true, kds: true, qrorder: true, menu: true, aruskas: true, pengaturan: true, can_edit: true },
        kasir: { dashboard: true, pos: true, meja: true, kds: true, qrorder: true, menu: false, aruskas: false, pengaturan: false, can_edit: true },
        dapur: { dashboard: true, pos: false, meja: false, kds: true, qrorder: false, menu: true, aruskas: false, pengaturan: false, can_edit: true },
      },
      kost: {
        owner: { dashboard: true, kamar: true, tagihan: true, penghuni: true, komplain: true, aruskas: true, pengaturan: true, can_edit: true },
        penjaga: { dashboard: true, kamar: true, tagihan: true, penghuni: true, komplain: true, aruskas: false, pengaturan: false, can_edit: true },
        penghuni: { dashboard: false, kamar: false, tagihan: false, penghuni: false, komplain: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      rtrwnet: {
        owner: { dashboard: true, pelanggan: true, tagihan: true, paket: true, odp: true, gangguan: true, aruskas: true, pengaturan: true, can_edit: true },
        teknisi: { dashboard: true, pelanggan: true, tagihan: true, paket: false, odp: true, gangguan: true, aruskas: false, pengaturan: false, can_edit: true },
        pelanggan: { dashboard: false, pelanggan: false, tagihan: false, paket: false, odp: false, gangguan: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      olahraga: {
        owner: { dashboard: true, jadwal: true, booking: true, member: true, lapangan: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        kasir: { dashboard: true, jadwal: true, booking: true, member: true, lapangan: true, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        pemain: { dashboard: false, jadwal: false, booking: false, member: false, lapangan: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      koperasi: {
        pengurus: { dashboard: true, simpanan: true, pinjaman: true, angsuran: true, anggota: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        teller: { dashboard: true, simpanan: true, pinjaman: true, angsuran: true, anggota: true, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        anggota: { dashboard: false, simpanan: false, pinjaman: false, angsuran: false, anggota: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      gym: {
        owner: { dashboard: true, checkin: true, member: true, kelas: true, pt: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        frontdesk: { dashboard: true, checkin: true, member: true, kelas: true, pt: true, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        member: { dashboard: false, checkin: false, member: false, kelas: false, pt: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      warga: {
        pengurus: { dashboard: true, iuran: true, warga: true, surat: true, dkm: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        sekretaris: { dashboard: true, iuran: true, warga: true, surat: true, dkm: true, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        warga: { dashboard: false, iuran: false, warga: false, surat: false, dkm: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      petshop: {
        owner: { dashboard: true, kasir: true, grooming: true, hotel: true, hewan: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        groomer: { dashboard: true, kasir: true, grooming: true, hotel: true, hewan: true, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        pemilik: { dashboard: false, kasir: false, grooming: false, hotel: false, hewan: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      umroh: {
        owner: { dashboard: true, paket: true, jamaah: true, pembayaran: true, agen: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        staff: { dashboard: true, paket: true, jamaah: true, pembayaran: true, agen: true, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        jamaah: { dashboard: false, paket: false, jamaah: false, pembayaran: false, agen: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      gereja: {
        majelis: { dashboard: true, jemaat: true, ibadah: true, persembahan: true, warta: true, pastoral: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        pelayan: { dashboard: true, jemaat: true, ibadah: true, persembahan: false, warta: true, pastoral: true, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        jemaat: { dashboard: false, jemaat: false, ibadah: false, persembahan: false, warta: false, pastoral: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      ziswaf: {
        amil: { dashboard: true, penghimpunan: true, koin: true, mustahik: true, penyaluran: true, wakaf: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        relawan: { dashboard: true, penghimpunan: true, koin: true, mustahik: true, penyaluran: true, wakaf: false, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        muzakki: { dashboard: false, penghimpunan: false, koin: false, mustahik: false, penyaluran: false, wakaf: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      pamsimas: {
        pengurus: { dashboard: true, catat: true, tagihan: true, pelanggan: true, tarif: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        petugas: { dashboard: true, catat: true, tagihan: true, pelanggan: true, tarif: false, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        pelanggan: { dashboard: false, catat: false, tagihan: false, pelanggan: false, tarif: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      brilink: {
        owner: { dashboard: true, kasir: true, dompet: true, tarif: true, riwayat: true, aruskas: true, pengaturan: true, can_edit: true },
        kasir: { dashboard: true, kasir: true, dompet: true, tarif: false, riwayat: true, aruskas: false, pengaturan: false, can_edit: true },
      },
      banksampah: {
        pengurus: { dashboard: true, timbang: true, nasabah: true, gudang: true, katalog: true, portal: true, aruskas: true, pengaturan: true, can_edit: true },
        petugas: { dashboard: true, timbang: true, nasabah: true, gudang: true, katalog: false, portal: true, aruskas: false, pengaturan: false, can_edit: true },
        nasabah: { dashboard: false, timbang: false, nasabah: false, gudang: false, katalog: false, portal: true, aruskas: false, pengaturan: false, can_edit: false },
      },
      catering: {
        owner: { dashboard: true, orders: true, belanja: true, menu: true, pelanggan: true, aruskas: true, pengaturan: true, can_edit: true },
        dapur: { dashboard: true, orders: true, belanja: true, menu: false, pelanggan: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      kontraktor: {
        owner: { dashboard: true, proyek: true, termin: true, material: true, tukang: true, aruskas: true, pengaturan: true, can_edit: true },
        mandor: { dashboard: true, proyek: true, termin: false, material: true, tukang: true, aruskas: false, pengaturan: false, can_edit: true },
      },
      galongas: {
        owner: { dashboard: true, kasir: true, pinjaman: true, pelanggan: true, stok: true, aruskas: true, pengaturan: true, can_edit: true },
        kurir: { dashboard: true, kasir: true, pinjaman: true, pelanggan: true, stok: false, aruskas: false, pengaturan: false, can_edit: true },
      },
      companyprofile: {
        owner: { preview: true, profil: true, layanan: true, portofolio: true, tim: true, leads: true, can_edit: true },
        editor: { preview: true, profil: true, layanan: true, portofolio: true, tim: true, leads: true, can_edit: true },
      },
    },

    pricing: {
      sekolah: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk PAUD, TK, SDIT, Madrasah hingga Yayasan',
        monthly: 29000,
        limit: 'Semua Fitur · Siswa Unlimited',
        demoTitle: 'SDIT Al-Hikmah (5 siswa, 3 guru, PPDB Online)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji PPDB Online (formulir publik, bukti A5 & terima siswa 1-klik)',
          'Uji tagih SPP 1-klik ke WA, QRIS Dinamis & cetak Bluetooth 58mm/80mm',
          'Coba peran Bendahara, Kepala Sekolah & Portal Wali Murid',
        ],
        features: [
          'Jumlah siswa, kelas & transaksi tanpa batas (Unlimited) + Halaman Publik Sekolah',
          'PPDB Online terpadu: formulir pendaftaran publik, cetak bukti A5, seleksi & konversi 1-klik ke siswa aktif',
          'Tagihan SPP rutin & bebas + tagih 1-klik ke WhatsApp wali murid & bayar QRIS Dinamis 0% potongan',
          'Tabungan siswa terpisah, buku tabungan digital & cetak mutasi + Modul Penggajian Guru & Slip 58mm/A5',
          'Portal Wali Murid cek NIS + Notifikasi operasional otomatis tunggakan SPP & jatuh tempo (aktif di HP)',
          'Cetak Struk Bluetooth Thermal 58mm/80mm, Export Laporan Excel/CSV, Import Data Massal & Audit Trail Staf',
          'Buku Kas Umum (BKU) bisa dibuka offline, grafik Chart.js & akses Kepala Sekolah Read-Only',
        ],
      },
      percetakan: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk usaha digital printing, sablon & percetakan',
        monthly: 49000,
        limit: 'Semua Fitur · Unlimited Nota',
        demoTitle: 'Bintang Digital Printing (5 bahan, 4 order)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kalkulator cetak per m² (P × L), per lembar & pelunasan DP via QRIS',
          'Coba papan tracking produksi, Shift Kasir & Buku Hutang/Piutang',
          'Uji cetak Bluetooth 58mm/80mm, Export Excel & peran Operator Produksi',
        ],
        features: [
          'Nota order cetak tanpa batas + Etalase Katalog Publik untuk terima order online',
          'Kalkulator cetak otomatis per m² (P × L), per lembar/pcs & biaya finishing',
          'Papan Tracking Produksi (Desain → Cetak → Siap Ambil → Selesai) + kabari pelanggan 1-klik ke WA',
          'Sistem DP, pelunasan piutang, Buku Hutang/Piutang terpusat & pembayaran QRIS Dinamis 0% potongan',
          'Shift Kasir & Tutup Buku Harian + Cetak Nota Bluetooth Thermal 58mm/80mm & A5 PDF',
          'Poin Member Loyalitas, Kode Voucher Diskon, Scanner QR Nota, Export/Import Excel & Audit Trail Staf',
          'Peran terpisah Admin/Kasir & Operator Produksi + Arus Kas BKU akses offline & Web Push',
        ],
      },
      toko: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk toko sembako, warung, retail & minimarket',
        monthly: 39000,
        limit: 'Semua Fitur · Unlimited Produk & Stok',
        demoTitle: 'Toko Sembako Berkah (8 produk, Stok Opname & POS)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir POS cepat + Scanner Barcode/QR (kamera HP & USB) & QRIS Dinamis',
          'Coba Stok Opname fisik (hitung selisih & cetak berita acara A4/Excel) & Shift Kasir',
          'Coba cetak struk Bluetooth Thermal 58mm/80mm & kirim struk ke WA',
        ],
        features: [
          'Input produk, SKU, barcode & kategori tanpa batas (Unlimited) + Halaman Katalog Publik',
          'Kasir POS cepat + Scanner Barcode/QR (kamera HP & USB), diskon, voucher & QRIS Dinamis 0% potongan',
          'Modul Stok Opname Fisik lengkap hitung selisih stok, nilai selisih & cetak Berita Acara A4/Excel',
          'Pemotongan stok otomatis, alert stok kritis di HP Owner, HPP modal & laporan laba kotor harian',
          'Shift Kasir & Tutup Buku Harian (rekonsiliasi laci & laporan WA Owner) + Cetak Bluetooth Thermal 58mm/80mm',
          'Buku Hutang/Piutang kasbon, Poin Member Loyalitas, Export Laporan Excel/CSV, Import Massal & Audit Trail',
          'Pemisahan peran Owner & Kasir POS + Buku Kas Umum (BKU) akses offline & auto-sinkron',
        ],
      },
      laundry: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk laundry kiloan, express, satuan & sepatu',
        monthly: 49000,
        limit: 'Semua Fitur · Unlimited Nota Cucian',
        demoTitle: 'Bersih Kilat Laundry (6 layanan, 4 nota)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir timbang kiloan desimal & satuan dalam 1 nota + QRIS Dinamis',
          'Coba tracking 5 tahap cucian, kabari WA siap ambil & Shift Kasir',
          'Uji cetak Bluetooth 58mm/80mm, Member/Voucher & peran Operator Cuci',
        ],
        features: [
          'Nota cucian & daftar layanan tanpa batas (Unlimited) + Halaman Daftar Tarif Publik',
          'Kasir timbang kiloan (desimal), satuan/pcs, ekspres & pilihan parfum dengan QRIS Dinamis 0% potongan',
          'Tracking 5 tahap (Antrean → Cuci → Setrika → Siap Ambil → Selesai) + kabari WA 1-klik siap ambil',
          'Shift Kasir & Tutup Buku Harian + Cetak Nota Bluetooth Thermal 58mm/80mm & A5 PDF',
          'Buku Hutang/Piutang (DP & bayar saat ambil), Poin Member Loyalitas & Kode Voucher Diskon',
          'Scanner QR Nota, Export Laporan Excel/CSV, Import Data Massal & Audit Trail Aktivitas Staf',
          'Notifikasi tenggat ekspres di HP, peran Operator terpisah & Arus Kas BKU akses offline',
        ],
      },
      apotek: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk apotek mandiri, toko obat & farmasi lokal',
        monthly: 69000,
        limit: 'Semua Fitur · Unlimited SKU Obat & Resep',
        demoTitle: 'Apotek Sehat Sentosa (7 obat, Stok Opname, ED & resep)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir OTC & tebus resep dokter + Scanner Barcode/QR & biaya tuslah',
          'Coba Stok Opname fisik obat & pantau peringatan otomatis obat hampir ED',
          'Cetak struk Bluetooth 58mm/80mm + Salinan Resep A5 & kirim etiket WA',
        ],
        features: [
          'SKU obat, alkes & transaksi tanpa batas (Unlimited) + Katalog Publik & Scanner Barcode/QR',
          'Mode kasir Penjualan Bebas (OTC) & Tebus Resep Dokter + biaya tuslah/embalase & QRIS Dinamis 0%',
          'Modul Stok Opname Fisik Obat & Alkes + Berita Acara A4/Excel untuk audit stok berkala',
          'Kontrol nomor batch + notifikasi otomatis obat hampir/lewat ED (≤90 hari) & stok kritis ke HP',
          'Cetak Struk Bluetooth Thermal 58mm/80mm, Salinan Resep A5 & kirim etiket aturan pakai via WA',
          'Shift Kasir & Tutup Buku Harian, Buku Hutang/Piutang PBF, Poin Member, Export/Import Excel & Audit Trail',
          'Peran terpisah Apoteker/Owner & Kasir TTK + Buku Kas Umum (BKU) akses offline & cetak PDF',
        ],
      },
      klinik: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk klinik pratama, praktek dokter umum & bidan (PMB)',
        monthly: 69000,
        limit: 'Semua Fitur · Unlimited Pasien & Rekam Medis',
        demoTitle: 'Klinik & PMB Bunda Sehat (Antrean, SOAP & ICD-10)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji Rekam Medis SOAP (S-O-A-P) & pencarian cepat kode diagnosa ICD-10',
          'Cetak Resume Medis SOAP A5, kwitansi Bluetooth 58mm/80mm & jadwal kontrol WA',
          'Uji pendaftaran antrean Poli Umum, KIA Bidan, KB, Imunisasi & kasir tindakan',
        ],
        features: [
          'Database pasien (No. RM) & riwayat kunjungan tanpa batas + Halaman Info Layanan Publik',
          'Antrean pasien lintas Poli Umum, KIA/Bidan, KB & Imunisasi secara real-time',
          'Rekam Medis SOAP terstruktur (Subjective, Objective/TTV, Assessment, Plan) & Standar Kode Diagnosa ICD-10',
          'Cetak Resume Medis SOAP A5, peringatan alergi pasien & pengingat jadwal kontrol 1-klik ke WhatsApp',
          'Kasir tindakan + obat klinik dengan QRIS Dinamis 0%, cetak Bluetooth Thermal 58mm/80mm & kwitansi A5',
          'Shift Kasir & Tutup Buku Harian, Buku Hutang/Piutang, Export Laporan Excel/CSV, Import Massal & Audit Trail',
          'Peran Dokter/Bidan Owner & Admin Pendaftaran + Notifikasi HP & Arus Kas BKU akses offline',
        ],
      },
      bengkel: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk bengkel motor, mobil, ganti oli & servis kendaraan',
        monthly: 39000,
        limit: 'Semua Fitur · Unlimited Work Order & Sparepart',
        demoTitle: 'Bengkel Maju Jaya Motor (Stok Opname, 5 part & 4 WO)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir Work Order (No. Polisi, KM, Mekanik, Jasa + Sparepart)',
          'Coba Stok Opname fisik sparepart/oli, tracking 5 tahap servis & kabari WA',
          'Cetak nota servis Bluetooth 58mm/80mm + garansi A5 & QRIS Dinamis',
        ],
        features: [
          'Work Order (WO), jasa servis & stok sparepart tanpa batas + Halaman Publik Bengkel',
          'Catat No. Polisi, tipe kendaraan, odometer KM, mekanik, garansi servis & tracking 5 tahap',
          'Modul Stok Opname Fisik Sparepart & Oli lengkap hitung selisih & cetak Berita Acara A4/Excel',
          'Potong stok sparepart otomatis saat WO dibuat + Scanner Barcode/QR & alert stok menipis di HP',
          'Shift Kasir & Tutup Buku Harian, Buku Hutang/Piutang, Poin Member Pelanggan & Kode Voucher Diskon',
          'Kabari pelanggan 1-klik ke WA saat unit selesai + QRIS Dinamis 0% & cetak Bluetooth Thermal 58mm/80mm',
          'Export/Import Excel, Audit Trail Staf, peran Service Advisor & Mekanik + Arus Kas BKU akses offline',
        ],
      },
      bimbel: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk lembaga bimbel, les privat, kursus bahasa, coding & musik',
        monthly: 49000,
        limit: 'Semua Fitur · Siswa, Paket & Tentor Unlimited',
        demoTitle: 'Bimbel Cerdas Nusantara (5 siswa, 4 paket, 3 tentor)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji absen hadir yang otomatis memotong kuota paket pertemuan',
          'Kirim WA otomatis sisa kuota belajar & materi ke orang tua',
          'Hitung honor tentor otomatis, Export Excel & cetak slip Bluetooth 58mm/80mm',
        ],
        features: [
          'Sistem paket berbasis kuota (4x, 8x, 12x pertemuan) potong otomatis saat absen & Halaman Publik program',
          'Notifikasi real-time siswa sisa kuota ≤2x / habis agar perpanjangan paket tepat waktu',
          'Perpanjangan paket via Tunai, Transfer & QRIS Dinamis 0% potongan + kirim laporan materi 1-klik ke WA',
          'Hitung honor tentor otomatis per sesi mengajar + cetak slip honor Bluetooth 58mm/80mm & A5 ke BKU',
          'Shift Kasir & Tutup Buku Harian, Buku Piutang cicilan kursus, Poin Member & Kode Voucher Diskon',
          'Export Laporan Excel/CSV, Import Data Siswa Massal (CSV/Excel) & Audit Trail Aktivitas Staf',
          'Peran Owner/Admin & Tentor + Grafik Analitik Owner & Arus Kas BKU akses offline',
        ],
      },
      pesantren: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk pondok pesantren, rumah tahfidz, TPQ & boarding school',
        monthly: 69000,
        limit: 'Semua Fitur · Santri Unlimited + Portal Wali',
        demoTitle: 'Pondok Tahfidz Al-Falah (PSB Online, Mutabaah & Cashless)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji PSB Online (formulir calon santri, cetak bukti A5 & terima santri 1-klik)',
          'Uji Buku Mutabaah Tahfidz (Ziyadah/Murajaah) & dompet uang saku cashless',
          'Uji Portal Wali Santri (cek NIS, bayar Syahriah QRIS 0% & cek hafalan)',
        ],
        features: [
          'Loket Syahriah / SPP pondok & uang makan dengan QRIS Dinamis 0% potongan & cetak Bluetooth 58mm/80mm',
          'PSB Online terpadu: formulir pendaftaran santri baru, bukti daftar A5, seleksi & konversi 1-klik ke santri aktif',
          'Buku Mutabaah Tahfidz digital (Ziyadah, Murajaah, Juz, Halaman & Predikat) + kirim laporan ke WA wali',
          'Dompet uang saku cashless santri (top-up wali & jajan kantin aman terpisah dari kas pondok)',
          'Perizinan pulang/sakit santri + cetak surat izin resmi & notifikasi real-time di HP pengurus',
          'Portal Wali Santri mandiri (cek NIS: tagihan, tahfidz & saldo) + Export Excel/CSV, Import Massal & Audit Trail',
          'Peran Pengasuh/Bendahara, Ustadz/Musyrif & Wali + Arus Kas BKU akses offline',
        ],
      },
      paud: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk PAUD, Kelompok Bermain (KB), TK & Daycare (Penitipan Anak)',
        monthly: 69000,
        limit: 'Semua Fitur · Anak Didik Unlimited + Buku Penghubung',
        demoTitle: 'PAUD & Daycare Ceria Kids (5 anak, buku penghubung & antar-jemput)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Isi Buku Penghubung Harian (mood, makan, tidur, suhu °C) & kirim WA',
          'Uji check-in/out antar-jemput dengan hitung denda telat otomatis',
          'Cetak kuitansi Bluetooth 58mm/80mm, Export Excel & kelola SPP catering',
        ],
        features: [
          'Buku Penghubung Digital harian (mood, porsi makan, tidur siang, suhu °C) + kirim 1-klik ke WA orang tua',
          'Absensi antar-jemput aman (catat pengantar, verifikasi penjemput resmi & hitung denda telat otomatis)',
          'Notifikasi real-time anak belum dijemput, keterlambatan jemput & tunggakan SPP/catering di HP',
          'Profil anak lengkap dengan peringatan alergi makanan/obat untuk keamanan aktivitas kelas',
          'Tagihan SPP, catering & denda otomatis via QRIS Dinamis 0% + cetak kuitansi Bluetooth 58mm/80mm & A5',
          'Rekap Kas Harian, Export Laporan Excel/CSV, Import Data Anak Massal & Audit Trail Aktivitas Staf',
          'Peran Kepala/Owner PAUD & Bunda Kelas + Grafik Analitik & Buku Kas Umum (BKU) akses offline',
        ],
      },
      cucimobil: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk usaha cuci mobil hidrolik, steam motor, auto detailing & doorsmeer',
        monthly: 49000,
        limit: 'Semua Fitur · Kendaraan & Komisi Unlimited',
        demoTitle: 'Kilat Doorsmeer & Auto Wash (4 pencuci, 5 antrean & loyalitas)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir cepat Plat Nomor + deteksi kartu loyalitas 5x gratis 1x',
          'Coba papan antrean 4 tahap, kabari WA siap ambil & Shift Kasir',
          'Hitung komisi pencuci otomatis & cetak struk Bluetooth 58mm/80mm',
        ],
        features: [
          'Kasir masuk cepat berbasis Plat Nomor, ukuran kendaraan & add-on detailing/waxing',
          'Kartu member loyalitas otomatis per plat nomor (Cuci 5x Gratis 1x) + Poin Member & Kode Voucher Diskon',
          'Papan antrean 4 tahap real-time (Antre → Dicuci → Vakum/Wax → Siap Ambil) + notifikasi WA 1-klik',
          'Hitung komisi tukang cuci otomatis (% atau flat per unit) + cetak slip komisi langsung ke BKU',
          'Shift Kasir & Tutup Buku Harian + Cetak Struk Bluetooth Thermal 58mm/80mm & QRIS Dinamis 0% potongan',
          'Buku Hutang/Piutang langganan korporat, Scanner QR Nota, Export/Import Excel & Audit Trail Staf',
          'Peran Owner/Kasir & Tim Pencuci + Grafik Analitik Owner & Arus Kas BKU akses offline',
        ],
      },
      barbershop: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk barbershop modern, pangkas rambut, salon kecantikan, spa & refleksi',
        monthly: 49000,
        limit: 'Semua Fitur · Capster, Jasa & Produk Unlimited',
        demoTitle: 'Raja Barbershop & Grooming (Stok Opname, 3 capster & antrean)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji kasir gabungan Jasa Cukur + Produk Pomade dengan potong stok otomatis',
          'Coba Stok Opname produk retail, komisi capster terpisah & Shift Kasir',
          'Coba booking antrean kursi, cetak Bluetooth 58mm/80mm & WA repeat order',
        ],
        features: [
          'Kasir gabungan Jasa Cukur/Treatment + Produk Retail (pomade, serum, clay, tonik) & QRIS Dinamis 0%',
          'Hitung komisi capster/terapis terpisah (% jasa vs % upsell produk) langsung tercatat ke BKU',
          'Modul Stok Opname Fisik Produk Retail lengkap hitung selisih stok & cetak Berita Acara A4/Excel',
          'Booking slot & antrean kursi per capster + Halaman Publik daftar harga & pengingat WA repeat order (≥21 hari)',
          'Shift Kasir & Tutup Buku Harian + Cetak Struk Bluetooth Thermal 58mm/80mm & Scanner Barcode/QR',
          'Poin Member Loyalitas, Kode Voucher Diskon, Buku Hutang/Piutang, Export/Import Excel & Audit Trail',
          'Peran Owner/Kasir & Capster/Terapis + Grafik Analitik Owner & BKU akses offline',
        ],
      },
      servishp: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk konter servis HP, laptop, komputer, AC & reparasi elektronik',
        monthly: 49000,
        limit: 'Semua Fitur · Tiket Servis, IMEI & Sparepart Unlimited',
        demoTitle: 'Dokter Gadget & Laptop Care (Stok Opname, 3 teknisi & garansi)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Cetak Tanda Terima Servis Bluetooth 58mm/80mm & A5 lengkap IMEI/SN',
          'Kirim konfirmasi ACC estimasi biaya ke WA & coba Stok Opname sparepart',
          'Hitung laba bersih otomatis (Biaya − Modal Part − Komisi) & Shift Kasir',
        ],
        features: [
          'Form terima servis lengkap (Merk/Tipe, IMEI/SN, keluhan, kelengkapan, pola & DP) + Scanner Barcode/QR',
          'Papan progres 5 tahap + tombol WA minta ACC estimasi biaya & kabari unit selesai 1-klik',
          'Manajemen stok sparepart (LCD, baterai, IC, SSD) + Modul Stok Opname Fisik & Berita Acara A4/Excel',
          'Kalkulator laba bersih & komisi teknisi otomatis langsung tercatat ke Buku Kas Umum (BKU)',
          'Pelacak masa garansi otomatis (7/14/30/90 hari) + QRIS Dinamis 0% & cetak Bluetooth Thermal 58mm/80mm',
          'Shift Kasir & Tutup Buku Harian, Buku Hutang/Piutang, Poin Member, Export/Import Excel & Audit Trail',
          'Peran Owner/Front Desk & Teknisi Servis + Notifikasi HP & BKU akses offline',
        ],
      },
      rental: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk rental mobil/motor, sewa kamera, PlayStation, alat camping & tenda',
        monthly: 59000,
        limit: 'Semua Fitur · Unit Aset & Kontrak Sewa Unlimited',
        demoTitle: 'Nusantara Rent Car & Gear (6 unit, anti double-booking)',
        demoHighlights: [
          'Langsung buka tanpa daftar & tanpa login',
          'Uji validasi Anti Double-Booking yang menolak bentrok jadwal per unit',
          'Coba pengembalian unit dengan kalkulator denda telat & potong deposit otomatis',
          'Pantau laporan ROI unit, Shift Kasir & cetak kontrak Bluetooth 58mm/80mm',
        ],
        features: [
          'Kalender & validasi Anti Double-Booking otomatis agar 1 unit tidak ter-order 2 kali',
          'Catat jaminan identitas (E-KTP/SIM/STNK), uang deposit, checklist kondisi unit & Mode Servis armada',
          'Kalkulator denda keterlambatan per jam otomatis + potong deposit & notifikasi unit terlambat di HP',
          'Laporan performa & ROI pendapatan per unit aset + Halaman Publik katalog armada & QRIS Dinamis 0%',
          'Shift Kasir & Tutup Buku Harian + Cetak Kontrak/Nota Bluetooth Thermal 58mm/80mm & pengingat WA 1-klik',
          'Buku Hutang/Piutang sewa, Poin Member Pelanggan, Voucher Diskon, Export/Import Excel & Audit Trail',
          'Peran Owner/Admin & Petugas Serah-Terima + Grafik Analitik Owner & BKU akses offline',
        ],
      },
      tokoonline: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk toko online UMKM, brand lokal, kuliner kemasan, fashion & reseller',
        monthly: 49000,
        limit: 'Semua Fitur · Anti Penuh Storage & 0-EP Ready',
        demoTitle: 'Kopi & Cemilan Nusantara Store (Etalase, Stok Opname & Auto-WebP)',
        demoHighlights: [
          'Langsung buka tanpa daftar — coba peran Owner, CS & Etalase Pembeli',
          'Uji belanja di Etalase: varian, keranjang, ongkir otomatis & checkout WA/QRIS',
          'Coba Stok Opname katalog, Auto-Kompres WebP (≤60 KB) & Mode CDN R2',
          'Download catalog.json (Static 0-EP) & cetak label Bluetooth 58mm/80mm',
        ],
        features: [
          'Etalase Toko Online modern + filter kategori, varian, keranjang, voucher diskon & pelacakan pesanan',
          'Auto-Kompresi Foto ke WebP ≤60 KB di browser + Mode Link CDN/R2 (0 KB) & Export Static JSON (0-EP)',
          'Modul Stok Opname Fisik Katalog lengkap hitung selisih stok & cetak Berita Acara A4/Excel',
          'Checkout QRIS Dinamis 0% potongan, Transfer Bank, COD & kirim order 1-klik ke WhatsApp',
          'Pipeline Pesanan (Bayar → Packing → Input Resi WA → Selesai) + Cetak Label Bluetooth 58mm/80mm',
          'Shift Kasir & Tutup Buku, Buku Hutang/Piutang reseller, Poin Member, Export/Import Excel & Audit Trail',
          'Potong stok otomatis, hitung laba HPP, Buku Kas Umum (BKU) akses offline & Grafik Owner',
        ],
      },
      undangan: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Wedding Organizer (WO), EO, Instansi Pemerintah/Dinas, Kampus & Pasangan Pengantin',
        monthly: 39000,
        limit: 'Semua Fitur · Tamu Unlimited & Unduh Gambar HD',
        demoTitle: 'Raka & Nadia / Acara Resmi Instansi (Kartu PNG, QR Check-In & RSVP)',
        demoHighlights: [
          'Unduh Kartu Undangan Gambar PNG/JPG per nama tamu — kirim WA aman tanpa link/APK',
          'Beralih 1-klik antara Mode Pernikahan Elegan & Mode Surat Resmi Instansi (Kop + No. Surat)',
          'Pos Check-In QR & Penukaran Suvenir Hari-H + Ekspor Excel/CSV Manifes Katering',
          'Halaman publik subdomain (?to=Nama+Tamu), RSVP, Wishes Wall & Amplop QRIS 0%',
        ],
        features: [
          'Studio Kartu Undangan Gambar HD (1080×1440 & Story) anti-phishing tanpa harus klik link',
          '2 Mode Instan: Pernikahan (4 tema premium) & Acara Resmi Instansi (Kop Surat, No. Surat, NIP)',
          'Generator Teks WA Aman Tanpa Link + Import Massal Daftar Tamu (CSV/Excel) & Unduh PNG per Tamu',
          'Pos Check-In QR Hari-H via kamera HP, tanda VIP/Nomor Meja & pelacak pengambilan suvenir/seminar kit',
          'Halaman Publik Subdomain (?to=Nama+Tamu), Countdown, Google Maps, Simpan Kalender (.ics) & RSVP live',
          'Amplop Digital QRIS Dinamis 0%, Galeri Auto-Kompres WebP ≤60 KB, Export Excel & Audit Trail Panitia',
          'Cetak Bukti/Struk Bluetooth Thermal 58mm/80mm, notifikasi RSVP baru & mode offline stabil',
        ],
      },
      hris: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk PT, CV, Kantor Cabang, Startup, Pabrik, Agensi & UMKM Berkembang',
        monthly: 69000,
        limit: 'Semua Fitur · Karyawan Unlimited & Payroll Otomatis',
        demoTitle: 'PT Nusantara Karya Mandiri (6 karyawan, GPS Geofence & Payroll PPh 21 TER)',
        demoHighlights: [
          'Uji Absensi Online GPS/Geofencing (radius meter) + Swafoto + deteksi telat otomatis',
          'Approval Cuti Tahunan (potong kuota otomatis), Izin, Sakit & Lembur PP 35/2021',
          'Hitung Payroll otomatis: BPJS Kesehatan 1%/4%, BPJS TK (JHT+JP) & PPh 21 TER (PP 58/2023)',
          'Cetak Slip Gaji A4/A5/Bluetooth 58mm, Export Excel Payroll & catat otomatis ke BKU',
        ],
        features: [
          'Absensi Online GPS Geofencing (Haversine) + Swafoto + mode WFO, WFH & Dinas Luar',
          'Approval Cuti Tahunan (saldo cuti live), Izin, Sakit & Lembur terhubung langsung ke Payroll',
          'Mesin Payroll Indonesia: Gaji Pokok, Tunjangan, Lembur PP 35/2021, BPJS Kes/TK & PPh 21 TER',
          'Bayar Gaji 1-Klik langsung tercatat sebagai pengeluaran di Buku Kas Umum (BKU)',
          'Cetak Slip Gaji Profesional (A4/A5/Bluetooth Thermal 58mm & 80mm) + kirim ringkasan via WhatsApp',
          'Export Laporan Excel (.xls)/CSV, Import Data Karyawan Massal & Audit Trail Perubahan Data HRD',
          'Database Karyawan PKWT/PKWTT, notifikasi kontrak habis & Portal Karyawan Mandiri (ESS) installable di HP',
        ],
      },
      eoffice: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk PT, CV, Instansi, Yayasan, Sekolah, Klinik, BUMN & Kantor Cabang',
        monthly: 59000,
        limit: 'Semua Fitur · Surat, Disposisi & Arsip Unlimited',
        demoTitle: 'PT Sinergi Karya Nusantara (Surat, Disposisi, TTE QR & Arsip JRA)',
        demoHighlights: [
          'Coba Buku Agenda Surat Masuk dengan nomor agenda otomatis & unggah foto scan',
          'Buat Surat Keluar dari 6 template resmi + generator nomor surat bulan Romawi otomatis',
          'Setujui surat dengan Tanda Tangan Elektronik QR (TTE) & cetak Kop Surat Resmi A4',
          'Terbitkan Lembar Disposisi Digital, Export Excel Agenda & Audit Trail persuratan',
        ],
        features: [
          'Buku Agenda Surat Masuk & Keluar dengan penomoran otomatis (Kode/Unit/Bulan Romawi/Tahun)',
          '6 Template Naskah Resmi Siap Pakai (SK, Surat Tugas, Undangan, Penawaran, Keterangan, Nota Dinas)',
          'Alur Approval Pimpinan & Tanda Tangan Elektronik QR Verifikasi + Cetak Kop Surat Resmi A4',
          'Lembar Disposisi Digital dengan instruksi, tenggat, tracking progres staf & pengingat WhatsApp',
          'Arsip Digital Terklasifikasi (000–600), pemetaan rak fisik & pengingat Jadwal Retensi (JRA) di HP',
          'Notulen Rapat (MoM) dengan Action Items, Export Laporan Excel/CSV, Import Massal & Audit Trail Staf',
          'Buku Kas Sekretariat akses offline, Cetak Tanda Terima Bluetooth 58mm/80mm & hak akses Multi-Role',
        ],
      },
      caferesto: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Coffee Shop, Cafe, Restoran, Rumah Makan, Angkringan Modern & Bistro',
        monthly: 49000,
        limit: 'Semua Fitur · Meja, Menu & Transaksi Unlimited',
        demoTitle: 'Kopi & Bistro Senja (7 Meja, KDS, QR Self-Order & Stok Opname)',
        demoHighlights: [
          'Uji Kasir F&B POS lengkap varian Hot/Ice, Sugar/Pedas, Topping, PB1/Service & Split Bill',
          'Kelola Denah Meja per zona dengan Open Bill, Layar Dapur/Barista (KDS) & QR Self-Order',
          'Coba Stok Opname bahan baku dapur, Shift Kasir & cetak Bluetooth Thermal 58mm/80mm',
          'Uji Poin Member, Kode Voucher Diskon, Export Excel & pelunasan QRIS 0%',
        ],
        features: [
          'Kasir F&B POS super cepat: Dine-In, Takeaway & Delivery lengkap varian, topping & catatan dapur',
          'Denah Meja interaktif (Indoor, Outdoor, VIP) dengan Open Bill, Split Bill & QR Self-Order Meja (A5)',
          'Layar Dapur & Barista (KDS) real-time terpisah Bar Kopi vs Dapur + cetak tiket Bluetooth 58mm/80mm',
          'Auto-potong Stok Bahan Baku berbasis resep + Modul Stok Opname Fisik Bahan & Berita Acara A4/Excel',
          'Kalkulator PB1 Pajak Restoran, Service Charge, WiFi di struk thermal, QRIS Dinamis 0% & kirim WA',
          'Shift Kasir & Tutup Buku Harian, Buku Hutang/Piutang supplier, Poin Member, Voucher & Audit Trail',
          'Export/Import Excel, notifikasi bahan kritis di HP & pencatatan otomatis ke Buku Kas Umum (BKU)',
        ],
      },
      kost: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Pemilik Kos Eksklusif, Kos Mahasiswa/Karyawan, Kontrakan Petak & Coliving',
        monthly: 49000,
        limit: 'Semua Fitur · Kamar, Penghuni & Tagihan Unlimited',
        demoTitle: 'Kost Eksklusif Harmoni (8 Kamar, Meteran Listrik kWh, Deposit & Portal)',
        demoHighlights: [
          'Pantau Denah Kamar per lantai (Terisi, Kosong, Perbaikan) & proses Check-In / Check-Out cepat',
          'Terbitkan tagihan bulanan massal 1-klik + kalkulator meteran listrik kWh & denda telat otomatis',
          'Kirim tagihan ke WA penghuni, terima QRIS 0% & cetak Kwitansi Bluetooth 58mm/80mm / Kontrak A4',
          'Coba Portal Penghuni Mandiri, Buku Piutang & Export Laporan Excel/CSV',
        ],
        features: [
          'Denah Kamar & Unit Kontrakan per lantai/blok dengan status real-time & pencatatan angka kWh',
          'Generator Tagihan Sewa Bulanan massal + kalkulator listrik (kWh), air, WiFi & denda keterlambatan',
          'Pengingat jatuh tempo otomatis (H-3 & lewat tempo) dengan kirim rincian tagihan 1-klik ke WA',
          'Manajemen Penghuni lengkap NIK/KTP, kontak darurat, deposit jaminan & cetak Surat Kontrak A4',
          'Check-Out otomatis hitung potongan kerusakan & pengembalian deposit + Tiket Maintenance ke BKU',
          'Pembayaran QRIS Dinamis 0%, cetak Kwitansi Bluetooth 58mm/80mm, Shift Kasir & Buku Piutang Sewa',
          'Portal Penghuni Mandiri + Export Laporan Excel/CSV, Import Data Massal & Audit Trail Aktivitas Staf',
        ],
      },
      rtrwnet: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Pengusaha RT-RW Net, ISP Lokal FTTH/Wireless & Pengelola WiFi Voucher Hotspot',
        monthly: 49000,
        limit: 'Semua Fitur · Pelanggan, ODP & Voucher Unlimited',
        demoTitle: 'Nusantara Net RT-RW (MikroTik REST API, PPPoE, 3 ODP & Voucher)',
        demoHighlights: [
          'Uji Koneksi Langsung MikroTik REST API (RouterOS v7): Test Koneksi, Sinkron PPPoE & Isolir 1-Klik',
          'Terbitkan tagihan bulanan massal 1-klik + Auto-Isolir & fallback script Winbox siap tempel',
          'Terima pembayaran Tunai/Transfer/QRIS 0% — otomatis buka isolir & cetak Bluetooth 58mm/80mm',
          'Generate batch Voucher Hotspot, pantau port ODP, tiket LOS Merah & Portal Pelanggan',
        ],
        features: [
          'Koneksi Langsung MikroTik REST API (RouterOS v7): Test Koneksi, Sinkron Secret PPPoE, Isolir & Buka Isolir 1-klik',
          'Manajemen Pelanggan PPPoE/Hotspot lengkap ID Pelanggan, paket Mbps, ODP/Port, SN ONT & status isolir',
          'Generator Tagihan Bulanan Massal 1-klik + fallback Script MikroTik Terminal (Winbox) siap tempel',
          'Pembayaran Tunai, Transfer & QRIS Dinamis 0% potongan — otomatis buka isolir & tercatat di BKU',
          'Cetak Struk Bluetooth Thermal 58mm/80mm / Nota A5 & kirim tagihan atau info isolir 1-klik ke WhatsApp',
          'Monitoring Kapasitas Port ODP/AP, Generator Batch Voucher Hotspot & Tiket Gangguan Teknisi (LOS Merah)',
          'Shift Kolektor/Kasir, Buku Piutang, Export Laporan Excel/CSV, Import Massal, Audit Trail & Portal Pelanggan',
        ],
      },
      olahraga: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Pengelola Lapangan Padel, GOR Badminton, Futsal, Mini Soccer, Tenis & Sport Center',
        monthly: 49000,
        limit: 'Semua Fitur · Lapangan, Booking & Member Unlimited',
        demoTitle: 'Nusantara Padel & Sport Arena (5 Lapangan, Member Kuota & Portal)',
        demoHighlights: [
          'Matriks jadwal lapangan per jam dengan proteksi Anti Double-Booking & tarif Reguler vs Prime-Time',
          'Terima DP atau Pelunasan via Tunai/Transfer/QRIS 0% — langsung masuk BKU & cetak Bluetooth 58mm/80mm',
          'Kelola Member Klub paket kuota jam, Shift Kasir & Kasir Sewa Alat (raket padel, bola, rompi)',
          'Portal Booking Mandiri pemain, Kode Voucher Diskon & Export Laporan Excel/CSV',
        ],
        features: [
          'Matriks Jadwal Lapangan per Jam visual dengan validasi Anti Double-Booking & tarif Reguler vs Prime-Time',
          'Manajemen Booking lengkap DP / Pelunasan via Tunai, Transfer & QRIS Dinamis 0% (otomatis ke BKU)',
          'Cetak Bukti Booking Bluetooth Thermal 58mm/80mm / Nota A5 & kirim pengingat jadwal H-2 Jam via WA 1-klik',
          'Manajemen Member Rutin Klub & Paket Kuota Jam (auto-potong jam saat booking & tombol top-up kuota)',
          'Master Lapangan (Padel, Badminton, Futsal, Mini Soccer, Tenis) + Mode Maintenance & Kasir Sewa Alat',
          'Shift Kasir & Tutup Buku Harian, Buku Piutang DP, Poin Member, Voucher Diskon, Export Excel & Audit Trail',
          'Portal Booking Mandiri Pemain: cek slot kosong real-time, pesan lapangan & bayar DP QRIS 0%',
        ],
      },
      koperasi: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Koperasi Simpan Pinjam (KSP), Koperasi Karyawan, Koperasi Desa Merah Putih & Credit Union',
        monthly: 59000,
        limit: 'Semua Fitur · Anggota, Simpanan & Pinjaman Unlimited',
        demoTitle: 'KSP Sejahtera Bersama (Simpanan, Pinjaman Flat/Anuitas & SHU RAT)',
        demoHighlights: [
          'Catat Simpanan Pokok, Wajib (Batch 1-Klik) & Sukarela + bukti cetak Bluetooth 58mm/80mm & A5',
          'Simulasi pinjaman Flat vs Menurun/Anuitas, biaya provisi, approval & cetak Akad Pinjaman A4',
          'Tagihan angsuran bulanan dengan denda telat otomatis, bayar QRIS 0% & pengingat WA 1-klik',
          'Kalkulator Pembagian SHU Tahunan siap cetak RAT, Export Excel & Portal Anggota Mandiri',
        ],
        features: [
          'Buku Simpanan Anggota terpisah (Pokok, Wajib & Sukarela) lengkap Setor Simpanan Wajib Massal 1-Klik',
          'Pengajuan Pinjaman dengan Kalkulator Bunga Flat vs Menurun/Anuitas, Provisi, Agunan & Approval Pengurus',
          'Cetak Surat Akad Pinjaman A4 beserta jadwal cicilan bulanan + pencatatan otomatis pencairan ke BKU',
          'Penagihan Angsuran Bulanan otomatis hitung denda telat harian, QRIS 0% & Kwitansi Bluetooth 58mm/80mm',
          'Kalkulator Pembagian SHU RAT (Jasa Modal + Jasa Usaha) proporsional per anggota siap cetak A4 & Excel',
          'Rekap Kas Teller Harian, Export Laporan Excel (.xls)/CSV, Import Anggota Massal & Audit Trail Pengurus',
          'Portal Anggota Mandiri (cek saldo simpanan, mutasi terakhir, bayar angsuran QRIS 0% & estimasi SHU)',
        ],
      },
      gym: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Gym Modern, Reformer Pilates Studio, Yoga Studio, Zumba, CrossFit & Sanggar Senam',
        monthly: 49000,
        limit: 'Semua Fitur · Member, Kelas & Personal Trainer Unlimited',
        demoTitle: 'Pulse Fitness & Pilates Studio (Check-In QR, Kelas & Personal Trainer)',
        demoHighlights: [
          'Pos Check-In cepat validasi status Aktif/Freeze/Expired + Scanner QR & Kasir Daily Pass',
          'Paket membership bulanan & kuota visit (Pilates 10x, Yoga Unlimited), Freeze Cuti & Perpanjang 1-Klik',
          'Jadwal kelas studio (Pilates Reformer, Yoga, HIIT) dengan kapasitas slot anti-overbook',
          'Personal Trainer (PT) catat sesi, hitung komisi, Shift Kasir & Portal Member Digital',
        ],
        features: [
          'Check-In Cepat Member via Scanner QR dengan validasi Aktif/Freeze/Expired, potong kuota & Daily Pass',
          'Manajemen Member & Katalog Paket (Bulanan Unlimited, 10x Pilates/Yoga, Paket PT) + Freeze/Unfreeze Cuti',
          'Jadwal Kelas Studio harian lengkap slot kapasitas anti-overbook untuk Reformer Pilates, Yoga & HIIT',
          'Modul Personal Trainer (PT): pantau sisa sesi klien, catat latihan selesai & bayar komisi ke BKU',
          'QRIS Dinamis 0% potongan, cetak Struk Bluetooth Thermal 58mm/80mm & pengingat WA H-7 otomatis',
          'Shift Kasir & Tutup Buku, Buku Piutang cicilan, Poin Member, Voucher Diskon, Export Excel & Audit Trail',
          'Portal Member Mandiri: Kartu Member Digital QR, cek masa aktif/kuota PT & perpanjang via QRIS 0%',
        ],
      },
      warga: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Pengurus RT/RW, Paguyuban Cluster Perumahan, Desa & DKM Masjid / Musholla',
        monthly: 29000,
        limit: 'Semua Fitur · KK/Rumah, Iuran, Surat & Kas DKM Unlimited',
        demoTitle: 'Paguyuban RT 05 / RW 02 & DKM Al-Ikhlas (Iuran IPL, Surat A4 & Kas DKM)',
        demoHighlights: [
          'Terbitkan tagihan iuran bulanan massal 1-klik (Keamanan + Sampah + Kas RT), QRIS 0% & tagih WA',
          'Buku Induk KK/Rumah & Surat Pengantar RT/RW (Domisili, KTP/KK, SKTM, Nikah) siap cetak A4',
          'Kas DKM Masjid terpisah 4 pos dana + bukti terima Bluetooth 58mm/80mm & Export Excel',
          'Portal Transparansi Warga: cek iuran per Blok/Rumah, saldo kas real-time & Kotak Infaq QRIS 0%',
        ],
        features: [
          'Generate Tagihan Iuran Warga (IPL, Keamanan, Sampah, Kas RT) Massal 1-Klik tiap bulan tanpa dobel tagih',
          'Terima pembayaran iuran via Tunai, Transfer & QRIS Dinamis 0% + cetak Kwitansi Bluetooth 58mm/80mm & tagih WA',
          'Buku Induk KK & Rumah (Pemilik, Kontrak, Kosong) lengkap jumlah jiwa, nomor KK & kontak WA warga',
          'Surat Pengantar RT/RW resmi penomoran otomatis & cetak A4 + Papan Pengumuman siap bagikan ke Grup WA',
          'Kas DKM Masjid terpisah per amanah pos dana (Kotak Jumat, Pembangunan, Yatim & Qurban) + tanda terima',
          'Rekap Kas Harian, Export Laporan Excel (.xls)/CSV, Import Data Warga Massal & Audit Trail Pengurus',
          'Portal Transparansi Warga mandiri: cek iuran per nomor rumah, lihat laporan kas terbuka & Infaq QRIS 0%',
        ],
      },
      petshop: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Pet Shop, Salon Grooming Kucing/Anjing, Pet Hotel & Cat Boarding Modern',
        monthly: 49000,
        limit: 'Semua Fitur · Produk, Anabul, Grooming & Hotel Unlimited',
        demoTitle: 'Paws & Whiskers Pet Care (Stok Opname, Grooming & Pet Hotel)',
        demoHighlights: [
          'Kasir POS pakan, pasir & vitamin + Scanner Barcode/QR & Stok Opname fisik',
          'Antrean Grooming 4 tahap + kirim WA siap jemput & rekap komisi groomer',
          'Denah Suite Pet Hotel, laporan harian makan/pup/mood ke WA & pelunasan QRIS 0%',
          'Shift Kasir, cetak Bluetooth 58mm/80mm, jadwal vaksin WA & Portal Pemilik Anabul',
        ],
        features: [
          'Kasir POS Pet Shop + Scanner Barcode/QR, harga modal, laba otomatis & cetak Bluetooth Thermal 58mm/80mm',
          'Modul Stok Opname Fisik Pakan, Pasir & Vitamin lengkap hitung selisih & cetak Berita Acara A4/Excel',
          'Papan Antrean Grooming 4 tahap dengan perhitungan komisi groomer otomatis & notifikasi WA Siap Jemput',
          'Denah Kandang & Suite Pet Hotel (Kucing/Anjing) + Buku Laporan Harian Makan/Pup/Mood langsung kirim WA',
          'Database Profil Anabul (ras, berat badan, alergi grooming) + Pengingat otomatis jadwal vaksin via WA',
          'Shift Kasir & Tutup Buku Harian, Buku Hutang/Piutang, Poin Member, Voucher, Export Excel & Audit Trail',
          'Portal Pemilik Anabul mandiri: cek progres grooming live, laporan harian hotel & bayar QRIS 0%',
        ],
      },
      umroh: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Biro Travel Umroh PPIU, Penyelenggara Haji Khusus, KBIHU & Halal Tour Organizer',
        monthly: 69000,
        limit: 'Semua Fitur · Kloter, Rooming, Label QR & Agen Unlimited',
        demoTitle: 'Al-Haramain Safar Umroh (Rooming List, Label Koper QR & Cicilan)',
        demoHighlights: [
          'Kelola Paket & Kloter (Quad/Triple/Double), Manifest A4 & Rooming List hotel Makkah–Madinah',
          'Cetak Massal Label Koper QR Jamaah siap tempel + Checklist paspor <7 bulan, vaksin & visa',
          'Tabungan Umroh, DP & Cicilan QRIS Dinamis 0% + Kwitansi Bluetooth 58mm/80mm & A5',
          'Komisi Mitra Agen Syiar otomatis, Export Excel Manifest & Portal Jamaah Mandiri',
        ],
        features: [
          'Kelola Paket Umroh Reguler, VIP, Umroh Plus, Haji Khusus & Halal Tour (kuota seat & harga Quad/Triple/Double)',
          'Rooming List Hotel interaktif (atur kamar Makkah–Madinah) & Manifest Keberangkatan A4 siap cetak',
          'Cetak Massal Label Koper QR Jamaah (nama, kloter, nomor kamar, kontak Muthawwif & QR verifikasi)',
          'Checklist berkas 1-klik (KTP, KK, Paspor, Vaksin) + deteksi otomatis masa berlaku paspor < 7 bulan & status Visa',
          'Tabungan Cicilan, DP & Pelunasan QRIS Dinamis 0% + Kwitansi Bluetooth Thermal 58mm/80mm & A5 otomatis ke BKU',
          'Manajemen Mitra Agen Syiar, Buku Piutang cicilan, Export Laporan Excel/CSV, Import Jamaah & Audit Trail',
          'Jadwal Manasik & Portal Jamaah Mandiri cek nomor registrasi, progres paspor/visa & pembayaran QRIS 0%',
        ],
      },
      gereja: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Gereja Protestan, Katolik, Pantekosta, Karismatik, Persekutuan Doa & Komisi Pemuda/Sekolah Minggu',
        monthly: 29000,
        limit: 'Semua Fitur · Data Jemaat, KK, Ibadah & Persembahan Unlimited',
        demoTitle: 'GKI Kasih Karunia (Jemaat/KK, Roster Pelayan, QRIS 0% & Warta)',
        demoHighlights: [
          'Database Jemaat & KK, wilayah/komsel, baptis/sidi, ulang tahun WA 1-klik & cetak Surat Gereja A4',
          'Jadwal Ibadah & Roster Pelayan (Pengkhotbah, WL, Musik, Usher, Multimedia), WA reminder & cetak A4',
          'Transparansi Persembahan, Perpuluhan & Diakonia QRIS 0% + bukti Bluetooth 58mm/80mm & Export Excel',
          'Warta Jemaat Digital paperless, Pokok Doa & Pastoral, serta Portal Jemaat Mandiri di HP',
        ],
        features: [
          'Database Jemaat & Keluarga (KK) lengkap pembagian wilayah/komsel, status Baptis/Sidi & pengingat ulang tahun WA',
          'Jadwal Ibadah Raya, Pemuda & Sekolah Minggu lengkap Roster Pelayan (Pengkhotbah, WL, Musik, Usher, Multimedia)',
          'Pencatatan Persembahan, Perpuluhan, Dana Pembangunan & Diakonia QRIS 0% + tanda terima Bluetooth 58mm/80mm & A5',
          'Warta Jemaat Digital & Renungan Mingguan paperless yang langsung tampil di Portal Jemaat & kirim ke grup WA',
          'Layanan Pastoral & Pokok Doa (kunjungan sakit/duka, baptis/katekisasi/nikah) + cetak Surat Gereja A4',
          'Rekap Kas Bendahara Harian, Export Laporan Excel (.xls)/CSV, Import Data Jemaat Massal & Audit Trail Majelis',
          'Portal Jemaat Mandiri di HP Android & iPhone: baca warta, cek jadwal ibadah, kirim pokok doa & QRIS 0%',
        ],
      },
      ziswaf: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk LAZISNU, LAZISMU, BAZNAS/UPZ, UPZIS Ranting, DKM Masjid, Yayasan Yatim & Lembaga Filantropi Islam',
        monthly: 29000,
        limit: 'Semua Fitur · Muzakki, Mustahik 8 Asnaf, Kotak Koin & BSZ Unlimited',
        demoTitle: 'LAZIS Amanah Umat (PSAK 109, BSZ, Koin Infaq, 8 Asnaf & Wakaf)',
        demoHighlights: [
          'Ledger pemisahan dana PSAK 109 otomatis (Zakat, Infaq, Wakaf, DSKL & Hak Amil) + cetak Laporan Perubahan Dana A4',
          'Cetak Bukti Setor Zakat (BSZ) pengurang PPh A5/Bluetooth 58mm, QRIS Dinamis 0% & kirim WA Muzakki',
          'Gerakan Kotak Infaq / KOIN per rumah/ranting & jemput bulanan kolektor UPZIS otomatis masuk Dana Infaq',
          'Database Muzakki (NPWZ), Mustahik 8 Asnaf + survei, Penyaluran 5 Pilar (BAST A4), Sertifikat Wakaf & Kalkulator Zakat',
        ],
        features: [
          'Akuntansi Pemisahan Dana PSAK 109 (Dana Zakat, Infaq/Sedekah, Wakaf, DSKL & Hak Amil otomatis) + Laporan A4',
          'Penghimpunan Zakat (Profesi/Maal/Fitrah/Emas/Perdagangan), Infaq, Fidyah & Wakaf Uang dengan QRIS Dinamis 0%',
          'Bukti Setor Zakat (BSZ) bernomor resmi (pengurang PPh UU 23/2011) cetak A5 & Bluetooth Thermal 58mm/80mm + WA 1-klik',
          'Gerakan Kotak Infaq / KOIN (ala Koin NU / UPZIS): master kotak per warga/ranting, penjemputan kolektor & rekap bulanan',
          'Database Muzakki (NPWZ otomatis) & Mustahik terklasifikasi 8 Asnaf (Fakir s.d. Ibnu Sabil) lengkap status survei kelayakan',
          'Penyaluran & Pendayagunaan 5 Pilar Program (Pendidikan, Kesehatan, Ekonomi UMKM, Dakwah, Kemanusiaan) + cetak BAST A4',
          'Manajemen Wakaf Uang & Aset Wakaf Produktif (cetak Sertifikat Wakaf A4) + Portal Muzakki & Kalkulator Zakat Nisab Otomatis',
        ],
      },
      pamsimas: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk KPSPAMS Desa, HIPPAM, BUMDes Air Bersih, Pengelola Air Klaster & Perumahan',
        monthly: 29000,
        limit: 'Semua Fitur · Sambungan Rumah (SR) & Catat Meter Unlimited',
        demoTitle: 'KPSPAMS Tirta Mandiri (Catat Meter m³, Tarif Progresif & Portal SR)',
        demoHighlights: [
          'Input meteran air m³ lapangan cepat per Blok/Dusun dari HP Android tanpa buku kertas',
          'Hitung tarif progresif berjenjang (0-10 m³, 11-20 m³, >20 m³) + biaya beban & denda otomatis',
          'Cetak struk tagihan air Bluetooth Thermal 58mm, kirim tagihan WA 1-klik & bayar QRIS Dinamis 0%',
          'Portal Pelanggan mandiri cek No. SR & riwayat pemakaian + Buku Kas Umum (BKU) KPSPAMS',
        ],
        features: [
          'Catat meter air m³ lapangan per Blok/Dusun dengan validasi otomatis meter akhir >= meter awal',
          'Skema tarif progresif bertingkat (Rumah Tangga, Sosial/Masjid, Niaga) + biaya beban/abonemen & denda telat',
          'Penerbitan tagihan bulanan otomatis, filter lunas vs menunggak & kirim pengingat WA 1-klik ke warga',
          'Pembayaran lunas tunai maupun QRIS Dinamis 0% potongan + cetak struk Bluetooth Thermal 58mm/80mm',
          'Database Sambungan Rumah (No. SR), status meter aktif/segel & riwayat kubikasi per pelanggan',
          'Portal Pelanggan Mandiri untuk cek tagihan berdasarkan No. SR & transparansi kas air desa',
          'Buku Kas Umum (BKU), grafik pemakaian air bulanan Chart.js & Export Laporan Excel (.xls)/CSV',
        ],
      },
      brilink: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Agen BRILink, Agen BNI46, Mini ATM, Konter Pulsa, Top-Up E-Wallet & Loket PPOB',
        monthly: 29000,
        limit: 'Semua Fitur · Multi-Dompet & Transaksi Loket Unlimited',
        demoTitle: 'Agen BRILink & Konter Berkah Jaya (Multi-Dompet & Laba Admin Otomatis)',
        demoHighlights: [
          'Pantau saldo real-time Laci Tunai, Rekening BRI/BCA/Mandiri, DANA/GoPay & Server Pulsa dalam 1 layar',
          'Kasir Tarik Tunai, Transfer, Setor, Top-Up & Pulsa otomatis menggeser saldo 2 dompet sekaligus',
          'Skema tarif biaya admin bertingkat otomatis + hitung laba bersih admin harian anti selisih',
          'Balancing pindah saldo antar dompet, rekap tutup shift & cetak Struk Mini ATM 58mm',
        ],
        features: [
          'Dompet Multi-Saldo real-time: Laci Uang Tunai, Rekening EDC BRI, BCA, Mandiri, E-Wallet & Server Pulsa',
          'Kasir cepat Tarik Tunai, Transfer Bank, Setor Tunai, Top-Up DANA/OVO/GoPay, Pulsa & Token PLN',
          'Mutasi otomatis 2 dompet di setiap transaksi (nominal + biaya admin vs potongan bank) tanpa hitung manual',
          'Tabel skema biaya admin bertingkat otomatis sehingga kasir selalu menerapkan tarif konsisten',
          'Fitur Balancing / Pindah Saldo (misal setor uang laci ke bank atau tarik kas) agar saldo selalu klop',
          'Cetak Struk Mini ATM Bluetooth Thermal 58mm dengan nomor referensi & kirim bukti WA 1-klik',
          'Rekap Tutup Shift Kasir anti selisih, laporan Laba Admin Harian/Bulanan & Buku Kas Umum (BKU)',
        ],
      },
      banksampah: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Bank Sampah Unit (BSU), PKK RW/Desa, Karang Taruna, Sekolah Adiwiyata & Komunitas Hijau',
        monthly: 29000,
        limit: 'Semua Fitur · Nasabah, Timbang Sampah & Mutasi Tabungan Unlimited',
        demoTitle: 'Bank Sampah Hijau Lestari RW 05 (Timbang Kg, Tabungan & Jual Pengepul)',
        demoHighlights: [
          'Kasir timbang sampah multi-jenis (Plastik PET, Kardus, Besi, Jelantah) langsung tambah saldo tabungan nasabah',
          'Buku tabungan nasabah digital, riwayat mutasi & pencairan saldo tunai atau tukar paket sembako',
          'Pantau stok gudang per jenis (kg) & catat penjualan ke pengepul/BSI otomatis hitung laba operasional',
          'Cetak bukti timbang 58mm, kirim WA nasabah, Portal Cek Saldo & rekap tonase laporan DLH',
        ],
        features: [
          'Kasir timbang sampah multi-item dalam 1 transaksi langsung mengkredit buku tabungan nasabah & stok gudang',
          'Katalog jenis sampah fleksibel dengan Harga Beli Nasabah vs Harga Jual Pengepul/BSI per kg/liter',
          'Database Nasabah bernomor rekening otomatis, cetak buku tabungan & pencairan tunai/tukar sembako',
          'Manajemen stok gudang sampah (kg) & transaksi jual ke pengepul lengkap hitung margin operasional BSU',
          'Cetak Bukti Timbang & Penarikan Tabungan Bluetooth Thermal 58mm + kirim notifikasi WA 1-klik',
          'Portal Nasabah Mandiri cek saldo tabungan & kontribusi kg sampah terdaur ulang dari HP',
          'Laporan tonase sampah per kategori siap setor DLH, Buku Kas Umum (BKU) & Export Excel (.xls)',
        ],
      },
      catering: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Usaha Catering Nasi Box, Aqiqah, Tumpeng, Rantangan, Bakery/Kue PO & Dapur MBG',
        monthly: 29000,
        limit: 'Semua Fitur · Jadwal PO, Resep Bahan & Pelanggan Unlimited',
        demoTitle: 'Dapur Nusantara Catering & Bakery (Jadwal PO & Daftar Belanja Otomatis)',
        demoHighlights: [
          'Papan jadwal Pre-Order (PO) per tanggal & jam kirim dengan 5 tahap progres dapur hingga selesai',
          'Kalkulator Daftar Belanja Bahan (Shopping List) otomatis menjumlahkan takaran resep semua PO di tanggal terpilih',
          'Hitung estimasi HPP per porsi & margin laba bersih otomatis sebelum belanja ke pasar',
          'Kelola DP/pelunasan QRIS Dinamis 0%, cetak Surat Jalan A5, Label Box 58mm & kirim WA konfirmasi',
        ],
        features: [
          'Papan Jadwal Produksi & Pengiriman PO berdasarkan tanggal, jam acara & alamat antar',
          'Status 5 tahap alur dapur: PO Diterima → Belanja Bahan → Sedang Dimasak → Dalam Pengiriman → Selesai',
          'Master Menu Paket & Resep Komposisi Bahan per porsi lengkap hitung HPP dan harga jual otomatis',
          'Kalkulator Daftar Belanja Bahan (Shopping List) otomatis agregasi kebutuhan kg/pcs seluruh pesanan per tanggal',
          'Pencatatan DP (Uang Muka) & sisa pelunasan via Tunai/Transfer/QRIS Dinamis 0% + tagih WA 1-klik',
          'Cetak Surat Jalan Pengiriman A5 & Label Tempel Box Bluetooth Thermal 58mm',
          'Database pelanggan/instansi, Buku Kas Umum (BKU), grafik omzet Chart.js & Export Excel (.xls)',
        ],
      },
      kontraktor: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Kontraktor Bangunan, Jasa Renovasi Rumah, Mandor Proyek, Interior & Sipil',
        monthly: 29000,
        limit: 'Semua Fitur · Proyek RAB, Nota Material & Data Tukang Unlimited',
        demoTitle: 'CV Karya Bangun Konstruksi (RAB vs Realisasi, Termin & Upah Tukang)',
        demoHighlights: [
          'Pantau Nilai Kontrak & Target RAB vs Realisasi biaya material + upah tukang per proyek agar anti boncos',
          'Manajemen jadwal termin pembayaran klien (DP/Termin 1/2/Pelunasan) + cetak Invoice/Kwitansi A4',
          'Catat nota belanja material toko bangunan & biaya subkon terpisah per proyek',
          'Absensi harian, kasbon tengah minggu & hitung otomatis Slip Upah Mingguan Tukang tiap Sabtu (58mm/A5)',
        ],
        features: [
          'Kontrol Proyek & Anggaran RAB vs Realisasi real-time lengkap indikator persentase serapan & estimasi margin',
          'Jadwal Termin Pembayaran Klien (DP, Progres 50%, 80%, Retensi) + cetak Invoice & Kwitansi A4 resmi',
          'Pencatatan Nota Belanja Material, sewa alat & pembayaran subkon terhubung langsung ke kas masing-masing proyek',
          'Database Tukang & Kenek dengan tarif harian/lembur, pencatatan absensi harian & buku kasbon tukang',
          'Kalkulator Bayaran Mingguan Tukang otomatis (Upah Kotor - Potongan Kasbon = Upah Bersih) + cetak Slip 58mm/A5',
          'Kirim Invoice Termin ke klien & Slip Upah ke tukang dalam 1 klik via WhatsApp + dukungan QRIS 0%',
          'Buku Kas Umum (BKU) lintas proyek, grafik perbandingan proyek Chart.js & Export Laporan Excel (.xls)',
        ],
      },
      galongas: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk Depot Air Minum Isi Ulang (RO/Mineral), Agen Galon Bermerek, Pangkalan Gas LPG 3kg/12kg & Es Kristal',
        monthly: 29000,
        limit: 'Semua Fitur · Pelanggan, Order Delivery & Pelacakan Galon Unlimited',
        demoTitle: 'Depot Air RO Tirta Segar & Pangkalan Gas (Lacak Galon & Kupon 10x Gratis 1x)',
        demoHighlights: [
          'Kasir cepat & antrean order delivery kurir dengan harga otomatis Eceran Rumah Tangga vs Warung/Grosir',
          'Pelacakan akurat galon & tabung gas kosong yang sedang dipinjam pelanggan + tombol 1-klik kembali & WA',
          'Kartu loyalitas digital otomatis "10x Isi Ulang Gratis 1x" langsung bisa ditukar di layar kasir',
          'Pisahkan stok tabung/galon berisi vs wadah kosong, piutang warung, struk Bluetooth 58mm & QRIS 0%',
        ],
        features: [
          'Kasir cepat & papan order delivery kurir (Menunggu → Diantar Kurir → Selesai) untuk air RO, galon merek & LPG',
          'Dual harga otomatis: Tarif Eceran Rumah Tangga vs Tarif Warung/Grosir/Kantor + pencatatan kasbon warung',
          'Pelacakan Aset Wadah (Galon & Tabung Gas Kosong) yang dipinjam pelanggan lengkap tanggal pinjam & pengingat WA',
          'Kartu Kupon Loyalitas Digital "10x Isi Gratis 1x" otomatis bertambah per galon & penukaran 1-klik di kasir',
          'Kontrol stok terpisah antara Stok Isi Siap Jual vs Stok Galon/Tabung Kosong di gudang depot',
          'Cetak Struk Bluetooth Thermal 58mm untuk pelanggan/kurir & pembayaran QRIS Dinamis 0% potongan',
          'Buku Kas Umum (BKU) harian, laporan penjualan per produk Chart.js & Export Excel (.xls)',
        ],
      },
      companyprofile: {
        plan: 'Kontribusi Sukarela',
        audience: 'Untuk PT, CV, Kontraktor, Konsultan, Agensi Kreatif, Pabrik/Supplier B2B & UMKM Profesional',
        monthly: 29000,
        limit: 'Semua Fitur · 5 Template Modern Responsive & Halaman Unlimited',
        demoTitle: 'PT Nusantara Karya Mandiri (5 Pilihan Template Modern Responsive)',
        demoHighlights: [
          'Ganti 5 template modern responsive 1-klik (Executive Corporate, Editorial Studio, Obsidian Dark, Industrial, Minimalist)',
          'Pratinjau langsung tampilan Desktop, Tablet & HP + 7 pilihan warna aksen merek perusahaan',
          'Editor lengkap Profil, Hero Banner WebP, Layanan, Portofolio Proyek Berfilter, Tim, Testimoni & FAQ',
          'Formulir Permintaan Penawaran (RFQ) langsung masuk ke kotak masuk prospek, balas WA 1-klik & ekspor HTML statis',
        ],
        features: [
          '5 pilihan template company profile modern responsive siap pakai tanpa coding & 7 pilihan warna aksen',
          'Pratinjau langsung layar Desktop, Tablet & Smartphone + halaman publik subdomain langsung aktif',
          'Editor CMS lengkap: Identitas, Legalitas NIB/ISO, Visi-Misi, 4 Metrik Pencapaian, Alamat & Google Maps',
          'Manajemen Layanan & Solusi lengkap estimasi harga serta Galeri Portofolio Proyek dengan filter kategori',
          'Kompresi foto WebP otomatis untuk Hero Banner dan foto proyek agar website terbuka super cepat di HP',
          'Manajemen Jajaran Direksi/Tim, Testimoni Klien, Daftar Mitra, serta FAQ Akordeon interaktif',
          'Kotak Masuk Prospek & Permintaan Penawaran (RFQ) lengkap status tindak lanjut, balas WA 1-klik, CSV & ekspor 1-file HTML statis',
        ],
      },
    },

    faqs: [
      {
        q: 'Mengapa langganan 36 aplikasi mdigi.my.id bersifat sukarela / seikhlasnya?',
        a: 'mdigi.my.id lahir dari niat tulus pengabdian masyarakat. Kami melihat banyak UMKM, sekolah, pesantren, lembaga ZISWAF/LAZ, pengurus PAMSIMAS, Bank Sampah, Agen BRILink, masjid, gereja, klinik, dan pengurus warga yang sangat membutuhkan pencatatan digital rapi namun terbebani biaya aplikasi bulanan yang mahal. Karena itu, tidak ada patokan tarif bulanan—Anda cukup berkontribusi sukarela seikhlasnya setiap 1 bulan sekali untuk membantu biaya perawatan website, domain, dan server agar layanan ini terus hidup untuk semua.',
      },
      {
        q: 'Bagaimana aturan masa aktif kontribusi sukarela? Apakah ada paket tahunan?',
        a: 'Masa aktif kontribusi sukarela hanya tersedia 1 periode, yaitu 1 bulan (30 hari), sehingga konfirmasi dan kontribusi sukarela dilakukan setiap sebulan sekali sesuai kemampuan Anda tanpa dikurangi satu pun fitur. Data Anda tidak pernah dihapus bila masa aktif habis—cukup perpanjang kembali untuk 30 hari berikutnya.',
      },
      {
        q: 'Apakah tersedia paket Beli Putus (White-Label) untuk dipasang di hosting & domain sendiri?',
        a: 'Tersedia! Bagi instansi, usaha, atau konsultan yang ingin memiliki aplikasi secara mandiri di domain & hosting sendiri tanpa perpanjangan bulanan, tersedia Lisensi Standalone White-Label dengan biaya lisensi tetap (Rp 199.000 / lisensi, 1x bayar) lengkap dengan merek/logo sendiri, Web Installer 1 Klik, dan kunci aktivasi resmi.',
      },
      {
        q: 'Apakah aplikasi bisa diinstall di HP Android dan iPhone seperti aplikasi asli?',
        a: 'Bisa! Seluruh 36 aplikasi mdigi.my.id dibangun dengan teknologi Progressive Web App (PWA) modern. Cukup klik tombol "Pasang App" di Chrome Android atau "Tambahkan ke Layar Utama" di Safari iPhone/iPad agar aplikasi tampil layar penuh dengan ikon sendiri di HP, sekaligus tetap nyaman dibuka dari tablet dan laptop.',
      },
      {
        q: 'Apakah mdigi.my.id memotong uang dari pembayaran QRIS pelanggan saya?',
        a: 'Tidak sama sekali (0% potongan dari mdigi.my.id). Anda cukup memasukkan gambar QRIS statis milik rekening sekolah, masjid, atau usaha Anda sendiri. mdigi.my.id mengubahnya otomatis menjadi QRIS Dinamis sesuai nominal tagihan menggunakan standar CRC16-CCITT sehingga dana masuk 100% langsung ke rekening Anda.',
      },
      {
        q: 'Apakah laporan keuangan tetap bisa dibuka saat internet mati (offline)?',
        a: 'Ya! Berkat caching PWA & penyimpanan lokal yang disinkronkan ke server, laporan keuangan (Arus Kas / BKU) yang telah dimuat tetap dapat dibuka saat koneksi internet terputus, lalu otomatis tersinkronisasi kembali ketika perangkat kembali online.',
      },
      {
        q: 'Bisakah Owner atau Pimpinan memantau laporan tanpa takut salah klik?',
        a: 'Bisa. Setiap aplikasi mendukung pemisahan peran (Multi-Role RBAC) seperti Owner/Pimpinan, Admin/Kasir, Operator/Teknisi, hingga mode pantau laporan & grafik PDF tanpa risiko mengubah atau menghapus transaksi.',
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
        subscription_mode: 'voluntary',
        subscription_duration_days: 30,
        price_monthly: 0,
        app_prices: {
          sekolah: 0,
          percetakan: 0,
          toko: 0,
          laundry: 0,
          apotek: 0,
          klinik: 0,
          bengkel: 0,
          bimbel: 0,
          pesantren: 0,
          paud: 0,
          cucimobil: 0,
          barbershop: 0,
          servishp: 0,
          rental: 0,
          tokoonline: 0,
          undangan: 0,
          hris: 0,
          eoffice: 0,
          caferesto: 0,
          kost: 0,
          rtrwnet: 0,
          olahraga: 0,
          koperasi: 0,
          gym: 0,
          warga: 0,
          petshop: 0,
          umroh: 0,
          gereja: 0,
          ziswaf: 0,
          pamsimas: 0,
          brilink: 0,
          banksampah: 0,
          catering: 0,
          kontraktor: 0,
          galongas: 0,
          companyprofile: 0,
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
          caferesto: 199000,
          kost: 199000,
          rtrwnet: 199000,
          olahraga: 199000,
          koperasi: 199000,
          gym: 199000,
          warga: 199000,
          petshop: 199000,
          umroh: 199000,
          gereja: 199000,
          ziswaf: 199000,
          pamsimas: 199000,
          brilink: 199000,
          banksampah: 199000,
          catering: 199000,
          kontraktor: 199000,
          galongas: 199000,
          companyprofile: 199000,
        },
        tax_enabled: false,
        tax_rate: 0,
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
          caferesto: true,
          kost: true,
          rtrwnet: true,
          olahraga: true,
          koperasi: true,
          gym: true,
          warga: true,
          petshop: true,
          umroh: true,
          gereja: true,
          ziswaf: true,
          pamsimas: true,
          brilink: true,
          banksampah: true,
          catering: true,
          kontraktor: true,
          galongas: true,
          companyprofile: true,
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
          caferesto: BUKAS_CONFIG.appMeta.caferesto.tagline,
          kost: BUKAS_CONFIG.appMeta.kost.tagline,
          rtrwnet: BUKAS_CONFIG.appMeta.rtrwnet.tagline,
          olahraga: BUKAS_CONFIG.appMeta.olahraga.tagline,
          koperasi: BUKAS_CONFIG.appMeta.koperasi.tagline,
          gym: BUKAS_CONFIG.appMeta.gym.tagline,
          warga: BUKAS_CONFIG.appMeta.warga.tagline,
          petshop: BUKAS_CONFIG.appMeta.petshop.tagline,
          umroh: BUKAS_CONFIG.appMeta.umroh.tagline,
          gereja: BUKAS_CONFIG.appMeta.gereja.tagline,
          ziswaf: BUKAS_CONFIG.appMeta.ziswaf.tagline,
          pamsimas: BUKAS_CONFIG.appMeta.pamsimas.tagline,
          brilink: BUKAS_CONFIG.appMeta.brilink.tagline,
          banksampah: BUKAS_CONFIG.appMeta.banksampah.tagline,
          catering: BUKAS_CONFIG.appMeta.catering.tagline,
          kontraktor: BUKAS_CONFIG.appMeta.kontraktor.tagline,
          galongas: BUKAS_CONFIG.appMeta.galongas.tagline,
          companyprofile: BUKAS_CONFIG.appMeta.companyprofile.tagline,
        },
        faqs: BUKAS_CONFIG.faqs.map((item) => ({ q: item.q, a: item.a })),
        app_version: BUKAS_CONFIG.appVersion,
        release_notes: JSON.parse(JSON.stringify(BUKAS_CONFIG.defaultReleaseNotes)),
        articles: JSON.parse(JSON.stringify(BUKAS_CONFIG.defaultArticles)),
        role_permissions: JSON.parse(JSON.stringify(BUKAS_CONFIG.defaultRolePermissions)),
        auth: {
          initialized: false,
          users: [],
        },
      },
      affiliate_settings: {},
      affiliates: [],
      affiliate_commissions: [],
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
        {
          id: 'tenant-kopi-senja',
          name: 'Kopi & Bistro Senja',
          subdomain: 'kopisenja',
          app_type: 'caferesto',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          expired_date: offsetDateISO(180),
          suspended: false,
          settings: {
            address: 'Jl. Kemang Raya No. 48, Jakarta Selatan',
            admin_wa: '6281299448811',
            bank_account: 'BCA 8820918821 a.n. Kopi & Bistro Senja',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Setiap Hari 08:00 – 23:00 WIB',
            public_bio: 'Specialty coffee roastery & bistro keluarga dengan WiFi kencang, area outdoor nyaman, dan QR self-order langsung dari meja.',
            public_page_enabled: true,
            footer_note: 'Terima kasih telah berkunjung ke Kopi & Bistro Senja — Sampai jumpa kembali!',
          },
          cashflow: [
            {
              id: 'cf-cafe-1',
              date: d1,
              type: 'out',
              category: 'Belanja Bahan Baku',
              desc: 'Restok Biji Kopi Arabika Gayo 5 kg & Fresh Milk 20L',
              amount: 1450000,
              ref: 'PO-CAFE-001',
            },
            {
              id: 'cf-cafe-2',
              date: d0,
              type: 'in',
              category: 'Penjualan Cafe & Resto',
              desc: 'Order #CS-2601 (Meja 01 — Dine-In · QRIS)',
              amount: 147200,
              ref: 'CS-2601',
            },
            {
              id: 'cf-cafe-3',
              date: d0,
              type: 'in',
              category: 'Penjualan Cafe & Resto',
              desc: 'Order #CS-2602 (Takeaway — Raka Pratama · Tunai)',
              amount: 82800,
              ref: 'CS-2602',
            },
          ],
          data: {
            cafe_config: {
              pb1_pct: 10,
              service_pct: 5,
              wifi_name: 'KopiSenja_FreeWiFi',
              wifi_pass: 'kopisenja2026',
              auto_print_kitchen: true,
            },
            cafe_tables: [
              { id: 'tbl-1', code: 'M-01', name: 'Meja 01', zone: 'Indoor', capacity: 4, status: 'Kosong', active_order_id: null },
              { id: 'tbl-2', code: 'M-02', name: 'Meja 02', zone: 'Indoor', capacity: 4, status: 'Terisi', active_order_id: 'ord-cafe-3' },
              { id: 'tbl-3', code: 'M-03', name: 'Meja 03', zone: 'Indoor', capacity: 2, status: 'Kosong', active_order_id: null },
              { id: 'tbl-4', code: 'M-04', name: 'Meja 04', zone: 'Indoor', capacity: 6, status: 'Kosong', active_order_id: null },
              { id: 'tbl-5', code: 'T-01', name: 'Teras 01', zone: 'Outdoor', capacity: 4, status: 'Terisi', active_order_id: 'ord-cafe-4' },
              { id: 'tbl-6', code: 'T-02', name: 'Teras 02', zone: 'Outdoor', capacity: 4, status: 'Kosong', active_order_id: null },
              { id: 'tbl-7', code: 'VIP-1', name: 'Ruang VIP 1', zone: 'VIP', capacity: 10, status: 'Kosong', active_order_id: null },
            ],
            cafe_ingredients: [
              { id: 'ing-1', name: 'Biji Kopi Arabika Gayo', unit: 'gr', stock: 3400, min_stock: 1000, cost_per_unit: 240 },
              { id: 'ing-2', name: 'Susu Fresh Milk', unit: 'ml', stock: 12500, min_stock: 3000, cost_per_unit: 24 },
              { id: 'ing-3', name: 'Susu Oat Barista', unit: 'ml', stock: 900, min_stock: 1500, cost_per_unit: 48 },
              { id: 'ing-4', name: 'Sirup Gula Aren Organik', unit: 'ml', stock: 2600, min_stock: 800, cost_per_unit: 45 },
              { id: 'ing-5', name: 'Beras Pandan Wangi', unit: 'gr', stock: 8500, min_stock: 2000, cost_per_unit: 18 },
              { id: 'ing-6', name: 'Ayam Fillet Dada', unit: 'gr', stock: 4200, min_stock: 1500, cost_per_unit: 65 },
            ],
            cafe_menus: [
              {
                id: 'mn-1',
                name: 'Es Kopi Susu Gula Aren',
                category: 'Kopi & Espresso',
                station: 'Bar Kopi',
                price: 26000,
                cost: 9500,
                available: true,
                variants: ['Ice', 'Hot', 'Less Sugar', 'Normal Sugar', 'Oat Milk (+8rb)'],
                recipe: [
                  { ingredient_id: 'ing-1', qty: 18 },
                  { ingredient_id: 'ing-2', qty: 140 },
                  { ingredient_id: 'ing-4', qty: 25 },
                ],
              },
              {
                id: 'mn-2',
                name: 'Caramel Macchiato',
                category: 'Kopi & Espresso',
                station: 'Bar Kopi',
                price: 34000,
                cost: 12500,
                available: true,
                variants: ['Ice', 'Hot', 'Extra Shot (+6rb)', 'Oat Milk (+8rb)'],
                recipe: [
                  { ingredient_id: 'ing-1', qty: 18 },
                  { ingredient_id: 'ing-2', qty: 160 },
                ],
              },
              {
                id: 'mn-3',
                name: 'Oat Matcha Latte',
                category: 'Non-Kopi',
                station: 'Bar Kopi',
                price: 36000,
                cost: 14000,
                available: true,
                variants: ['Ice', 'Hot', 'Less Sugar'],
                recipe: [{ ingredient_id: 'ing-3', qty: 160 }],
              },
              {
                id: 'mn-4',
                name: 'Lychee Iced Tea',
                category: 'Non-Kopi',
                station: 'Bar Kopi',
                price: 24000,
                cost: 7500,
                available: true,
                variants: ['Ice', 'Less Ice', 'Less Sugar'],
                recipe: [],
              },
              {
                id: 'mn-5',
                name: 'Nasi Goreng Kampung Senja',
                category: 'Makanan Utama',
                station: 'Dapur',
                price: 42000,
                cost: 17000,
                available: true,
                variants: ['Tidak Pedas', 'Pedas Sedang', 'Pedas Level 3', 'Tambah Telur (+6rb)'],
                recipe: [
                  { ingredient_id: 'ing-5', qty: 200 },
                  { ingredient_id: 'ing-6', qty: 90 },
                ],
              },
              {
                id: 'mn-6',
                name: 'Chicken Katsu Curry Rice',
                category: 'Makanan Utama',
                station: 'Dapur',
                price: 48000,
                cost: 20000,
                available: true,
                variants: ['Original', 'Pedas Sedang', 'Extra Keju (+7rb)'],
                recipe: [
                  { ingredient_id: 'ing-5', qty: 200 },
                  { ingredient_id: 'ing-6', qty: 150 },
                ],
              },
              {
                id: 'mn-7',
                name: 'Butter Croissant Almond',
                category: 'Snack & Pastry',
                station: 'Dapur',
                price: 28000,
                cost: 11000,
                available: true,
                variants: ['Hangatkan', 'Suhu Ruang'],
                recipe: [],
              },
              {
                id: 'mn-8',
                name: 'Truffle French Fries',
                category: 'Snack & Pastry',
                station: 'Dapur',
                price: 30000,
                cost: 10500,
                available: true,
                variants: ['Original', 'Extra Mayo', 'Pedas Tabur'],
                recipe: [],
              },
            ],
            cafe_orders: [
              {
                id: 'ord-cafe-1',
                order_no: 'CS-2601',
                date: d0,
                time: '09:40',
                order_type: 'Dine-In',
                table_id: 'tbl-1',
                table_name: 'Meja 01',
                customer_name: 'Nadia Kusuma',
                customer_wa: '6281233445566',
                source: 'POS',
                items: [
                  { menu_id: 'mn-1', name: 'Es Kopi Susu Gula Aren', station: 'Bar Kopi', qty: 2, unit_price: 26000, variant: 'Ice · Less Sugar', note: '', subtotal: 52000, cost: 19000 },
                  { menu_id: 'mn-5', name: 'Nasi Goreng Kampung Senja', station: 'Dapur', qty: 1, unit_price: 42000, variant: 'Pedas Sedang', note: 'Tanpa acar', subtotal: 42000, cost: 17000 },
                  { menu_id: 'mn-2', name: 'Caramel Macchiato', station: 'Bar Kopi', qty: 1, unit_price: 34000, variant: 'Hot', note: '', subtotal: 34000, cost: 12500 },
                ],
                subtotal: 128000,
                discount: 0,
                service_charge: 6400,
                pb1_tax: 12800,
                total: 147200,
                profit: 79500,
                payment_method: 'QRIS',
                payment_status: 'Lunas',
                kitchen_status: 'Disajikan',
                split_count: 2,
              },
              {
                id: 'ord-cafe-2',
                order_no: 'CS-2602',
                date: d0,
                time: '10:15',
                order_type: 'Takeaway',
                table_id: '',
                table_name: 'Takeaway',
                customer_name: 'Raka Pratama',
                customer_wa: '6281355667788',
                source: 'POS',
                items: [
                  { menu_id: 'mn-3', name: 'Oat Matcha Latte', station: 'Bar Kopi', qty: 2, unit_price: 36000, variant: 'Ice · Less Sugar', note: 'Pisah es', subtotal: 72000, cost: 28000 },
                ],
                subtotal: 72000,
                discount: 0,
                service_charge: 3600,
                pb1_tax: 7200,
                total: 82800,
                profit: 44000,
                payment_method: 'Tunai',
                payment_status: 'Lunas',
                kitchen_status: 'Disajikan',
                split_count: 1,
              },
              {
                id: 'ord-cafe-3',
                order_no: 'CS-2603',
                date: d0,
                time: '11:25',
                order_type: 'Dine-In',
                table_id: 'tbl-2',
                table_name: 'Meja 02',
                customer_name: 'Dimas & Tim',
                customer_wa: '6281277889900',
                source: 'POS',
                items: [
                  { menu_id: 'mn-6', name: 'Chicken Katsu Curry Rice', station: 'Dapur', qty: 2, unit_price: 48000, variant: 'Pedas Sedang', note: 'Saus kari dipisah 1', subtotal: 96000, cost: 40000 },
                  { menu_id: 'mn-1', name: 'Es Kopi Susu Gula Aren', station: 'Bar Kopi', qty: 2, unit_price: 26000, variant: 'Ice · Normal Sugar', note: '', subtotal: 52000, cost: 19000 },
                  { menu_id: 'mn-8', name: 'Truffle French Fries', station: 'Dapur', qty: 1, unit_price: 30000, variant: 'Extra Mayo', note: '', subtotal: 30000, cost: 10500 },
                ],
                subtotal: 178000,
                discount: 0,
                service_charge: 8900,
                pb1_tax: 17800,
                total: 204700,
                profit: 108500,
                payment_method: 'Open Bill',
                payment_status: 'Belum Bayar',
                kitchen_status: 'Dimasak',
                split_count: 1,
              },
              {
                id: 'ord-cafe-4',
                order_no: 'QR-2604',
                date: d0,
                time: '11:42',
                order_type: 'Dine-In',
                table_id: 'tbl-5',
                table_name: 'Teras 01',
                customer_name: 'Sinta Dewi (QR Meja)',
                customer_wa: '',
                source: 'QR Self-Order',
                items: [
                  { menu_id: 'mn-2', name: 'Caramel Macchiato', station: 'Bar Kopi', qty: 1, unit_price: 34000, variant: 'Ice', note: 'Sedikit es', subtotal: 34000, cost: 12500 },
                  { menu_id: 'mn-7', name: 'Butter Croissant Almond', station: 'Dapur', qty: 1, unit_price: 28000, variant: 'Hangatkan', note: '', subtotal: 28000, cost: 11000 },
                ],
                subtotal: 62000,
                discount: 0,
                service_charge: 3100,
                pb1_tax: 6200,
                total: 71300,
                profit: 38500,
                payment_method: 'Open Bill',
                payment_status: 'Belum Bayar',
                kitchen_status: 'Menunggu',
                split_count: 1,
              },
            ],
          },
        },
        {
          id: 'tenant-kost-harmoni',
          name: 'Kost Eksklusif Harmoni',
          subdomain: 'kostharmoni',
          app_type: 'kost',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          expired_date: offsetDateISO(180),
          suspended: false,
          settings: {
            address: 'Jl. Kaliurang KM 6,5 No. 18, Sleman, Yogyakarta',
            admin_wa: '6281277665500',
            bank_account: 'BCA 4560192837 a.n. Kost Eksklusif Harmoni',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Layanan Pengelola 07:00 – 21:00 WIB',
            public_bio: 'Kost eksklusif modern dekat kampus & perkantoran. Fasilitas AC, KM Dalam water heater, WiFi 100 Mbps, parkir mobil/motor, CCTV 24 jam.',
            public_page_enabled: true,
            footer_note: 'Terima kasih telah mempercayakan hunian Anda di Kost Eksklusif Harmoni.',
          },
          cashflow: [
            {
              id: 'cf-kost-1',
              date: d4,
              type: 'in',
              category: 'Sewa Kamar & Utilitas',
              desc: 'Sewa A-01 — Dimas Anggara (' + m + ' · QRIS)',
              amount: 1938400,
              ref: 'KST-' + m.replace('-', '') + '-A01',
            },
            {
              id: 'cf-kost-2',
              date: d2,
              type: 'in',
              category: 'Sewa Kamar & Utilitas',
              desc: 'Sewa A-02 — Putri Rahmawati (' + m + ' · Transfer Bank)',
              amount: 1861900,
              ref: 'KST-' + m.replace('-', '') + '-A02',
            },
            {
              id: 'cf-kost-3',
              date: d1,
              type: 'out',
              category: 'Perawatan & Perbaikan Kamar',
              desc: 'Servis cuci AC rutin 4 unit Lantai 1',
              amount: 320000,
              ref: 'MNT-AC-01',
            },
          ],
          data: {
            kost_config: {
              kwh_rate: 1700,
              water_flat: 50000,
              trash_wifi_fee: 50000,
              late_fee_per_day: 25000,
              grace_days: 3,
              house_rules: '1. Tamu harap melapor penjaga & batas jam bertamu pukul 22:00 WIB.\n2. Dilarang merokok di dalam kamar ber-AC.\n3. Pembayaran sewa maksimal H+3 tanggal jatuh tempo.',
            },
            kost_rooms: [
              { id: 'rm-1', code: 'A-01', floor: 'Lantai 1', type: 'Deluxe AC + KM Dalam', monthly_rate: 1750000, facilities: 'AC, KM Dalam, Water Heater, WiFi, Meja Kerja', status: 'Terisi', resident_id: 'res-1', resident_name: 'Dimas Anggara', last_kwh: 1242 },
              { id: 'rm-2', code: 'A-02', floor: 'Lantai 1', type: 'Deluxe AC + KM Dalam', monthly_rate: 1750000, facilities: 'AC, KM Dalam, Water Heater, WiFi, Meja Kerja', status: 'Terisi', resident_id: 'res-2', resident_name: 'Putri Rahmawati', last_kwh: 985 },
              { id: 'rm-3', code: 'A-03', floor: 'Lantai 1', type: 'Standard AC + KM Dalam', monthly_rate: 1450000, facilities: 'AC, KM Dalam, WiFi, Lemari', status: 'Terisi', resident_id: 'res-3', resident_name: 'Fajar Nugroho', last_kwh: 740 },
              { id: 'rm-4', code: 'A-04', floor: 'Lantai 1', type: 'Standard AC + KM Dalam', monthly_rate: 1450000, facilities: 'AC, KM Dalam, WiFi, Lemari', status: 'Kosong', resident_id: '', resident_name: '', last_kwh: 410 },
              { id: 'rm-5', code: 'B-01', floor: 'Lantai 2', type: 'VIP Balkon + Smart TV', monthly_rate: 2250000, facilities: 'AC, Balkon, Smart TV, Kulkas Mini, KM Dalam', status: 'Terisi', resident_id: 'res-4', resident_name: 'Nadia Safitri', last_kwh: 1580 },
              { id: 'rm-6', code: 'B-02', floor: 'Lantai 2', type: 'Deluxe AC + KM Dalam', monthly_rate: 1750000, facilities: 'AC, KM Dalam, Water Heater, WiFi, Meja Kerja', status: 'Terisi', resident_id: 'res-5', resident_name: 'Reza Mahendra', last_kwh: 820 },
              { id: 'rm-7', code: 'B-03', floor: 'Lantai 2', type: 'Deluxe AC + KM Dalam', monthly_rate: 1750000, facilities: 'AC, KM Dalam, WiFi, Lemari', status: 'Kosong', resident_id: '', resident_name: '', last_kwh: 300 },
              { id: 'rm-8', code: 'K-01', floor: 'Kontrakan', type: 'Kontrakan 2KT + Dapur', monthly_rate: 2600000, facilities: '2 Kamar Tidur, Dapur, Garasi Motor, Token Mandiri', status: 'Perbaikan', resident_id: '', resident_name: '', last_kwh: 0 },
            ],
            kost_residents: [
              { id: 'res-1', name: 'Dimas Anggara', phone: '6281234001122', ktp_no: '3404071205960002', emergency_contact: 'Bpk. Hendra (081234009988)', room_id: 'rm-1', room_code: 'A-01', monthly_rate: 1750000, check_in: offsetDateISO(-120), check_out: '', billing_day: 5, deposit_amount: 500000, deposit_status: 'Ditahan', status: 'Aktif' },
              { id: 'res-2', name: 'Putri Rahmawati', phone: '6281355112233', ktp_no: '3578095408980001', emergency_contact: 'Ibu Wati (081355119900)', room_id: 'rm-2', room_code: 'A-02', monthly_rate: 1750000, check_in: offsetDateISO(-95), check_out: '', billing_day: 6, deposit_amount: 500000, deposit_status: 'Ditahan', status: 'Aktif' },
              { id: 'res-3', name: 'Fajar Nugroho', phone: '6281566223344', ktp_no: '3374112203970004', emergency_contact: 'Bpk. Slamet (081566228877)', room_id: 'rm-3', room_code: 'A-03', monthly_rate: 1450000, check_in: offsetDateISO(-65), check_out: '', billing_day: 3, deposit_amount: 500000, deposit_status: 'Ditahan', status: 'Aktif' },
              { id: 'res-4', name: 'Nadia Safitri', phone: '6281788334455', ktp_no: '3174056109950003', emergency_contact: 'Ibu Rina (081788337766)', room_id: 'rm-5', room_code: 'B-01', monthly_rate: 2250000, check_in: offsetDateISO(-150), check_out: '', billing_day: 10, deposit_amount: 1000000, deposit_status: 'Ditahan', status: 'Aktif' },
              { id: 'res-5', name: 'Reza Mahendra', phone: '6281999445566', ktp_no: '3273021807990005', emergency_contact: 'Bpk. Agus (081999441122)', room_id: 'rm-6', room_code: 'B-02', monthly_rate: 1750000, check_in: offsetDateISO(-40), check_out: '', billing_day: 9, deposit_amount: 500000, deposit_status: 'Ditahan', status: 'Aktif' },
            ],
            kost_invoices: [
              { id: 'inv-k-1', invoice_no: 'KST-' + m.replace('-', '') + '-A01', room_id: 'rm-1', room_code: 'A-01', resident_id: 'res-1', resident_name: 'Dimas Anggara', resident_wa: '6281234001122', period: m, due_date: d4, rent_amount: 1750000, kwh_prev: 1190, kwh_curr: 1242, kwh_used: 52, electric_cost: 88400, water_cost: 50000, other_fee: 50000, late_fee: 0, discount: 0, total: 1938400, status: 'Lunas', paid_date: d4, payment_method: 'QRIS' },
              { id: 'inv-k-2', invoice_no: 'KST-' + m.replace('-', '') + '-A02', room_id: 'rm-2', room_code: 'A-02', resident_id: 'res-2', resident_name: 'Putri Rahmawati', resident_wa: '6281355112233', period: m, due_date: d2, rent_amount: 1750000, kwh_prev: 948, kwh_curr: 985, kwh_used: 37, electric_cost: 62900, water_cost: 50000, other_fee: 0, late_fee: 0, discount: 1000, total: 1861900, status: 'Lunas', paid_date: d2, payment_method: 'Transfer Bank' },
              { id: 'inv-k-3', invoice_no: 'KST-' + m.replace('-', '') + '-A03', room_id: 'rm-3', room_code: 'A-03', resident_id: 'res-3', resident_name: 'Fajar Nugroho', resident_wa: '6281566223344', period: m, due_date: d6, rent_amount: 1450000, kwh_prev: 685, kwh_curr: 740, kwh_used: 55, electric_cost: 93500, water_cost: 50000, other_fee: 50000, late_fee: 0, discount: 0, total: 1643500, status: 'Belum Bayar', paid_date: '', payment_method: '' },
              { id: 'inv-k-4', invoice_no: 'KST-' + m.replace('-', '') + '-B01', room_id: 'rm-5', room_code: 'B-01', resident_id: 'res-4', resident_name: 'Nadia Safitri', resident_wa: '6281788334455', period: m, due_date: offsetDateISO(2), rent_amount: 2250000, kwh_prev: 1510, kwh_curr: 1580, kwh_used: 70, electric_cost: 119000, water_cost: 50000, other_fee: 50000, late_fee: 0, discount: 0, total: 2469000, status: 'Belum Bayar', paid_date: '', payment_method: '' },
              { id: 'inv-k-5', invoice_no: 'KST-' + m.replace('-', '') + '-B02', room_id: 'rm-6', room_code: 'B-02', resident_id: 'res-5', resident_name: 'Reza Mahendra', resident_wa: '6281999445566', period: m, due_date: offsetDateISO(1), rent_amount: 1750000, kwh_prev: 775, kwh_curr: 820, kwh_used: 45, electric_cost: 76500, water_cost: 50000, other_fee: 50000, late_fee: 0, discount: 0, total: 1926500, status: 'Belum Bayar', paid_date: '', payment_method: '' },
            ],
            kost_complaints: [
              { id: 'cmp-1', room_code: 'B-01', reporter_name: 'Nadia Safitri', category: 'AC / Elektronik', priority: 'Mendesak', description: 'AC kamar kurang dingin dan terdengar bunyi tetesan air dari unit indoor.', date: d0, status: 'Baru', repair_cost: 0 },
              { id: 'cmp-2', room_code: 'A-03', reporter_name: 'Fajar Nugroho', category: 'Air / Sanitasi', priority: 'Normal', description: 'Kran shower kamar mandi agak longgar saat diputar penuh.', date: d1, status: 'Diproses', repair_cost: 0 },
            ],
          },
        },
        {
          id: 'tenant-wifi-nusantara',
          name: 'Nusantara Net RT-RW',
          subdomain: 'nusantaranet',
          app_type: 'rtrwnet',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          expired_date: offsetDateISO(180),
          suspended: false,
          settings: {
            address: 'Jl. Raya Sukamakmur No. 42, RW 03, Kab. Malang, Jawa Timur',
            admin_wa: '6281299008811',
            bank_account: 'BRI 005101029384501 a.n. Nusantara Net RT-RW',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'NOC & Teknisi 07:00 – 21:00 WIB',
            public_bio: 'Layanan internet fiber optic (FTTH) rumahan & voucher hotspot unlimited tanpa FUP untuk wilayah RT 01–05 Sukamakmur. Teknisi lokal cepat tanggap.',
            public_page_enabled: true,
            footer_note: 'Terima kasih telah berlangganan internet Nusantara Net RT-RW. Simpan struk ini sebagai bukti pembayaran sah.',
          },
          cashflow: [
            {
              id: 'cf-wifi-1',
              date: d4,
              type: 'in',
              category: 'Tagihan Internet Bulanan',
              desc: 'Tagihan WiFi NET-0101 — Budi Santoso (' + m + ' · QRIS)',
              amount: 200000,
              ref: 'INV-' + m.replace('-', '') + '-001',
            },
            {
              id: 'cf-wifi-2',
              date: d2,
              type: 'in',
              category: 'Tagihan Internet Bulanan',
              desc: 'Tagihan WiFi NET-0102 — Siti Aminah (' + m + ' · Transfer Bank)',
              amount: 250000,
              ref: 'INV-' + m.replace('-', '') + '-002',
            },
            {
              id: 'cf-wifi-3',
              date: d1,
              type: 'out',
              category: 'Material & Perbaikan Jaringan',
              desc: 'Beli kabel dropcore 1 roll + konektor SC/UPC',
              amount: 285000,
              ref: 'MAT-FO-01',
            },
          ],
          data: {
            wifi_config: {
              due_day: 10,
              grace_days: 3,
              psb_fee: 150000,
              isolir_profile: 'isolir-tagihan',
              mikrotik_host: '192.168.88.1',
              cs_hours: '07:00 - 21:00 WIB',
              wa_footer: 'Pembayaran bisa lewat QRIS 0% atau transfer BRI resmi Nusantara Net. Internet otomatis aktif setelah lunas.',
            },
            wifi_packages: [
              { id: 'pkg-1', name: 'Paket Hemat 10 Mbps', speed_label: '10 Mbps', monthly_price: 150000, mikrotik_profile: 'paket-10mbps' },
              { id: 'pkg-2', name: 'Paket Keluarga 20 Mbps', speed_label: '20 Mbps', monthly_price: 200000, mikrotik_profile: 'paket-20mbps' },
              { id: 'pkg-3', name: 'Paket Ngebut 30 Mbps', speed_label: '30 Mbps', monthly_price: 250000, mikrotik_profile: 'paket-30mbps' },
              { id: 'pkg-4', name: 'Paket Usaha / Warkop 50 Mbps', speed_label: '50 Mbps', monthly_price: 350000, mikrotik_profile: 'paket-50mbps' },
            ],
            wifi_odps: [
              { id: 'odp-1', code: 'ODP-RT01-A', area: 'Perumahan Griya Asri RT 01', location_note: 'Tiang PLN #08 depan Pos Kamling', total_ports: 8, status: 'Normal' },
              { id: 'odp-2', code: 'ODP-RT02-B', area: 'Jl. Melati & Gang Mawar RT 02', location_note: 'Tiang Fiber #14 dekat Masjid Al-Huda', total_ports: 8, status: 'Normal' },
              { id: 'odp-3', code: 'ODP-RT03-C', area: 'Ruko Pasar & Warkop RT 03', location_note: 'Tiang Sudut #21 samping Indomaret', total_ports: 16, status: 'Normal' },
            ],
            wifi_customers: [
              { id: 'cust-1', customer_code: 'NET-0101', name: 'Budi Santoso', phone: '6281234560101', pppoe_user: 'budi.rt01@net', address: 'Perum Griya Asri Blok A-04, RT 01', package_id: 'pkg-2', package_name: 'Paket Keluarga 20 Mbps', mikrotik_profile: 'paket-20mbps', monthly_price: 200000, odp_code: 'ODP-RT01-A', ont_sn: 'ZTEGC81A0101', join_date: offsetDateISO(-180), due_day: 5, status: 'Aktif' },
              { id: 'cust-2', customer_code: 'NET-0102', name: 'Siti Aminah', phone: '6281345670102', pppoe_user: 'siti.rt01@net', address: 'Perum Griya Asri Blok A-11, RT 01', package_id: 'pkg-3', package_name: 'Paket Ngebut 30 Mbps', mikrotik_profile: 'paket-30mbps', monthly_price: 250000, odp_code: 'ODP-RT01-A', ont_sn: 'ZTEGC81A0102', join_date: offsetDateISO(-150), due_day: 6, status: 'Aktif' },
              { id: 'cust-3', customer_code: 'NET-0103', name: 'Ahmad Fauzi', phone: '6281567890103', pppoe_user: 'ahmad.rt02@net', address: 'Jl. Melati No. 19, RT 02', package_id: 'pkg-1', package_name: 'Paket Hemat 10 Mbps', mikrotik_profile: 'paket-10mbps', monthly_price: 150000, odp_code: 'ODP-RT02-B', ont_sn: 'HWTC49B20103', join_date: offsetDateISO(-120), due_day: 3, status: 'Isolir' },
              { id: 'cust-4', customer_code: 'NET-0104', name: 'Warkop Kopi Kawan', phone: '6281789010104', pppoe_user: 'warkop.rt03@net', address: 'Ruko Pasar Blok C-02, RT 03', package_id: 'pkg-4', package_name: 'Paket Usaha / Warkop 50 Mbps', mikrotik_profile: 'paket-50mbps', monthly_price: 350000, odp_code: 'ODP-RT03-C', ont_sn: 'ZTEGC81A0104', join_date: offsetDateISO(-210), due_day: 4, status: 'Aktif' },
              { id: 'cust-5', customer_code: 'NET-0105', name: 'Rina Kusuma', phone: '6281901230105', pppoe_user: 'rina.rt02@net', address: 'Gang Mawar No. 07, RT 02', package_id: 'pkg-2', package_name: 'Paket Keluarga 20 Mbps', mikrotik_profile: 'paket-20mbps', monthly_price: 200000, odp_code: 'ODP-RT02-B', ont_sn: 'HWTC49B20105', join_date: offsetDateISO(-90), due_day: 12, status: 'Aktif' },
              { id: 'cust-6', customer_code: 'NET-0106', name: 'Hendra Wijaya', phone: '6282112340106', pppoe_user: 'hendra.rt03@net', address: 'Ruko Pasar Blok C-09, RT 03', package_id: 'pkg-3', package_name: 'Paket Ngebut 30 Mbps', mikrotik_profile: 'paket-30mbps', monthly_price: 250000, odp_code: 'ODP-RT03-C', ont_sn: 'ZTEGC81A0106', join_date: offsetDateISO(-60), due_day: 11, status: 'Aktif' },
            ],
            wifi_invoices: [
              { id: 'inv-w-1', invoice_no: 'INV-' + m.replace('-', '') + '-001', customer_id: 'cust-1', customer_code: 'NET-0101', customer_name: 'Budi Santoso', customer_wa: '6281234560101', pppoe_user: 'budi.rt01@net', package_name: 'Paket Keluarga 20 Mbps', period: m, due_date: d4, amount: 200000, other_fee: 0, discount: 0, total: 200000, status: 'Lunas', paid_date: d4, payment_method: 'QRIS' },
              { id: 'inv-w-2', invoice_no: 'INV-' + m.replace('-', '') + '-002', customer_id: 'cust-2', customer_code: 'NET-0102', customer_name: 'Siti Aminah', customer_wa: '6281345670102', pppoe_user: 'siti.rt01@net', package_name: 'Paket Ngebut 30 Mbps', period: m, due_date: d2, amount: 250000, other_fee: 0, discount: 0, total: 250000, status: 'Lunas', paid_date: d2, payment_method: 'Transfer Bank' },
              { id: 'inv-w-3', invoice_no: 'INV-' + m.replace('-', '') + '-003', customer_id: 'cust-3', customer_code: 'NET-0103', customer_name: 'Ahmad Fauzi', customer_wa: '6281567890103', pppoe_user: 'ahmad.rt02@net', package_name: 'Paket Hemat 10 Mbps', period: m, due_date: d6, amount: 150000, other_fee: 0, discount: 0, total: 150000, status: 'Belum Bayar', paid_date: null, payment_method: null },
              { id: 'inv-w-4', invoice_no: 'INV-' + m.replace('-', '') + '-004', customer_id: 'cust-4', customer_code: 'NET-0104', customer_name: 'Warkop Kopi Kawan', customer_wa: '6281789010104', pppoe_user: 'warkop.rt03@net', package_name: 'Paket Usaha / Warkop 50 Mbps', period: m, due_date: d4, amount: 350000, other_fee: 0, discount: 0, total: 350000, status: 'Belum Bayar', paid_date: null, payment_method: null },
              { id: 'inv-w-5', invoice_no: 'INV-' + m.replace('-', '') + '-005', customer_id: 'cust-5', customer_code: 'NET-0105', customer_name: 'Rina Kusuma', customer_wa: '6281901230105', pppoe_user: 'rina.rt02@net', package_name: 'Paket Keluarga 20 Mbps', period: m, due_date: offsetDateISO(2), amount: 200000, other_fee: 0, discount: 0, total: 200000, status: 'Belum Bayar', paid_date: null, payment_method: null },
              { id: 'inv-w-6', invoice_no: 'INV-' + m.replace('-', '') + '-006', customer_id: 'cust-6', customer_code: 'NET-0106', customer_name: 'Hendra Wijaya', customer_wa: '6282112340106', pppoe_user: 'hendra.rt03@net', package_name: 'Paket Ngebut 30 Mbps', period: m, due_date: offsetDateISO(1), amount: 250000, other_fee: 0, discount: 0, total: 250000, status: 'Belum Bayar', paid_date: null, payment_method: null },
            ],
            wifi_vouchers: [
              { id: 'vch-1', code: 'WF24K9M', profile_name: 'Voucher Harian', duration_label: '24 Jam', price: 5000, status: 'Terjual', sold_date: d1, created_date: d4 },
              { id: 'vch-2', code: 'WF7D3RP', profile_name: 'Voucher Mingguan', duration_label: '7 Hari', price: 20000, status: 'Terjual', sold_date: d0, created_date: d4 },
              { id: 'vch-3', code: 'WF24H8N', profile_name: 'Voucher Harian', duration_label: '24 Jam', price: 5000, status: 'Tersedia', sold_date: null, created_date: d2 },
              { id: 'vch-4', code: 'WF24B6T', profile_name: 'Voucher Harian', duration_label: '24 Jam', price: 5000, status: 'Tersedia', sold_date: null, created_date: d2 },
              { id: 'vch-5', code: 'WF6J4QX', profile_name: 'Voucher 6 Jam', duration_label: '6 Jam', price: 3000, status: 'Tersedia', sold_date: null, created_date: d1 },
              { id: 'vch-6', code: 'WF7D9YV', profile_name: 'Voucher Mingguan', duration_label: '7 Hari', price: 20000, status: 'Tersedia', sold_date: null, created_date: d1 },
            ],
            wifi_tickets: [
              { id: 'tkt-w-1', customer_code: 'NET-0105', customer_name: 'Rina Kusuma', category: 'LOS Merah / Putus Total', priority: 'Mendesak', description: 'Lampu indikator LOS di modem ZTE berkedip merah sejak hujan deras tadi sore, kemungkinan kabel dropcore ketarik dahan.', report_date: d0, status: 'Baru', technician: '', material_cost: 0 },
              { id: 'tkt-w-2', customer_code: 'NET-0104', customer_name: 'Warkop Kopi Kawan', category: 'Koneksi Lambat', priority: 'Normal', description: 'Ping game online sedikit naik saat jam ramai malam, mohon dicek redaman ODP-RT03-C.', report_date: d1, status: 'Diproses', technician: 'Mas Dani', material_cost: 0 },
            ],
          },
        },
        {
          id: 'tenant-arena-olahraga',
          name: 'Nusantara Padel & Sport Arena',
          subdomain: 'nusantaraarena',
          app_type: 'olahraga',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          referred_by: 'aff-001',
          referred_code: 'RINA20',
          expired_date: offsetDateISO(52),
          suspended: false,
          created_at: offsetDateISO(-18),
          settings: {
            address: 'Jl. Kemang Selatan Raya No. 88, Jakarta Selatan',
            admin_wa: '6281277008811',
            bank_account: 'BCA 8820-9911-33 a.n. Nusantara Padel & Sport Arena',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Setiap Hari 07:00 – 23:00 WIB',
            public_bio: 'Arena Padel Panoramic, Badminton Karpet BWF & Futsal modern dengan sistem booking anti-bentrok, sewa raket pro & pembayaran QRIS 0%.',
            public_page_enabled: true,
            footer_note: 'Terima kasih telah bermain di Nusantara Padel & Sport Arena. Tunjukkan bukti booking ini di resepsionis.',
          },
          cashflow: [
            { id: 'cf-sp-1', date: d0, type: 'in', category: 'Booking Lapangan Olahraga', desc: 'Lunas BKG-101 · Padel Panoramic 1 (Padel Club Selatan)', amount: 500000, ref: 'BKG-101' },
            { id: 'cf-sp-2', date: d0, type: 'in', category: 'Booking Lapangan Olahraga', desc: 'DP Masuk BKG-102 · Padel Panoramic 2 (Dimas & Friends)', amount: 350000, ref: 'BKG-102' },
            { id: 'cf-sp-3', date: d0, type: 'in', category: 'Sewa Alat Olahraga', desc: 'Sewa Raket Padel Pro x2 + Tabung Bola Padel isi 3 x1 (QRIS)', amount: 210000, ref: 'POS-101' },
            { id: 'cf-sp-4', date: d1, type: 'out', category: 'Operasional Arena', desc: 'Perawatan jaring & pembersihan karpet BWF + lampu LED', amount: 185000, ref: 'OPS-SP-01' },
          ],
          data: {
            sport_config: {
              open_hour: 7,
              close_hour: 23,
              prime_start_hour: 17,
              dp_min_pct: 50,
              cancel_cutoff_hours: 6,
              wa_footer: 'Harap hadir 15 menit sebelum jadwal main. Sisa pelunasan bisa lewat QRIS 0% tanpa potongan di meja resepsionis.',
            },
            sport_courts: [
              { id: 'crt-1', code: 'PADEL-1', name: 'Padel Panoramic Court 1', sport_type: 'Padel', surface: 'Rumput Sintetis Mondo Blue + Kaca Tempered', rate_regular: 250000, rate_prime: 350000, status: 'Aktif' },
              { id: 'crt-2', code: 'PADEL-2', name: 'Padel Panoramic Court 2', sport_type: 'Padel', surface: 'Rumput Sintetis Mondo Blue + Kaca Tempered', rate_regular: 250000, rate_prime: 350000, status: 'Aktif' },
              { id: 'crt-3', code: 'BDM-1', name: 'Badminton Karpet BWF 1', sport_type: 'Badminton', surface: 'Karpet Vinyl BWF Hijau 4.5mm', rate_regular: 75000, rate_prime: 100000, status: 'Aktif' },
              { id: 'crt-4', code: 'BDM-2', name: 'Badminton Karpet BWF 2', sport_type: 'Badminton', surface: 'Karpet Vinyl BWF Hijau 4.5mm', rate_regular: 75000, rate_prime: 100000, status: 'Aktif' },
              { id: 'crt-5', code: 'FTS-1', name: 'Futsal Vinyl Arena 1', sport_type: 'Futsal', surface: 'Interlock Pro + Jaring Pelindung', rate_regular: 150000, rate_prime: 220000, status: 'Aktif' },
            ],
            sport_addons: [
              { id: 'add-1', name: 'Sewa Raket Padel Pro Carbon', category: 'Sewa Alat', price: 50000, unit: 'sesi', stock: 12 },
              { id: 'add-2', name: 'Tabung Bola Padel Head (isi 3)', category: 'Perlengkapan', price: 110000, unit: 'tabung', stock: 18 },
              { id: 'add-3', name: 'Shuttlecock Tournament (1 Slop)', category: 'Perlengkapan', price: 125000, unit: 'slop', stock: 24 },
              { id: 'add-4', name: 'Sewa Rompi Futsal Tim (10 pcs)', category: 'Sewa Alat', price: 25000, unit: 'set', stock: 10 },
              { id: 'add-5', name: 'Minuman Isotonik Dingin 500ml', category: 'Minuman & Kantin', price: 12000, unit: 'botol', stock: 48 },
            ],
            sport_members: [
              { id: 'mbr-1', member_code: 'MBR-101', name: 'Rendi Saputra', phone: '6281288112201', club_name: 'Padel Club Selatan', sport_type: 'Padel', routine_schedule: 'Selasa & Kamis 19:00', quota_hours: 10, used_hours: 4, expires_at: offsetDateISO(38), status: 'Aktif' },
              { id: 'mbr-2', member_code: 'MBR-102', name: 'Bagus Santoso', phone: '6281377223302', club_name: 'PB Garuda Jaya', sport_type: 'Badminton', routine_schedule: 'Rabu & Sabtu 20:00', quota_hours: 12, used_hours: 10, expires_at: offsetDateISO(21), status: 'Aktif' },
              { id: 'mbr-3', member_code: 'MBR-103', name: 'Fajar Ramadhan', phone: '6281599334403', club_name: 'FC Nusantara Muda', sport_type: 'Futsal', routine_schedule: 'Jumat 20:00-22:00', quota_hours: 8, used_hours: 2, expires_at: offsetDateISO(45), status: 'Aktif' },
            ],
            sport_bookings: [
              { id: 'bkg-1', booking_no: 'BKG-101', court_id: 'crt-1', court_code: 'PADEL-1', court_name: 'Padel Panoramic Court 1', sport_type: 'Padel', booking_date: d0, start_hour: 9, duration_hours: 2, end_hour: 11, customer_name: 'Padel Club Selatan', customer_wa: '6281288112201', member_id: 'mbr-1', court_fee: 500000, addon_total: 0, discount: 0, total: 500000, dp_amount: 500000, paid_amount: 500000, payment_method: 'QRIS', status: 'Lunas', addons: [], notes: 'Potong kuota member rutin 2 jam', created_at: d0 },
              { id: 'bkg-2', booking_no: 'BKG-102', court_id: 'crt-2', court_code: 'PADEL-2', court_name: 'Padel Panoramic Court 2', sport_type: 'Padel', booking_date: d0, start_hour: 18, duration_hours: 2, end_hour: 20, customer_name: 'Dimas & Friends', customer_wa: '6281299445511', member_id: '', court_fee: 700000, addon_total: 100000, discount: 0, total: 800000, dp_amount: 400000, paid_amount: 400000, payment_method: 'QRIS', status: 'DP Masuk', addons: [{ id: 'add-1', name: 'Sewa Raket Padel Pro Carbon', qty: 2, price: 50000 }], notes: 'Prime-time malam + 2 raket sewa', created_at: d0 },
              { id: 'bkg-3', booking_no: 'BKG-103', court_id: 'crt-3', court_code: 'BDM-1', court_name: 'Badminton Karpet BWF 1', sport_type: 'Badminton', booking_date: d0, start_hour: 19, duration_hours: 2, end_hour: 21, customer_name: 'PB Garuda Jaya', customer_wa: '6281377223302', member_id: 'mbr-2', court_fee: 200000, addon_total: 125000, discount: 0, total: 325000, dp_amount: 325000, paid_amount: 325000, payment_method: 'Transfer Bank', status: 'Lunas', addons: [{ id: 'add-3', name: 'Shuttlecock Tournament (1 Slop)', qty: 1, price: 125000 }], notes: 'Latihan rutin mingguan', created_at: d0 },
              { id: 'bkg-4', booking_no: 'BKG-104', court_id: 'crt-5', court_code: 'FTS-1', court_name: 'Futsal Vinyl Arena 1', sport_type: 'Futsal', booking_date: d0, start_hour: 20, duration_hours: 2, end_hour: 22, customer_name: 'Komunitas Kantor SCBD', customer_wa: '6281788556622', member_id: '', court_fee: 440000, addon_total: 25000, discount: 0, total: 465000, dp_amount: 0, paid_amount: 0, payment_method: '', status: 'Menunggu DP', addons: [{ id: 'add-4', name: 'Sewa Rompi Futsal Tim (10 pcs)', qty: 1, price: 25000 }], notes: 'Booking lewat portal, tunggu DP 50%', created_at: d0 },
              { id: 'bkg-5', booking_no: 'BKG-105', court_id: 'crt-1', court_code: 'PADEL-1', court_name: 'Padel Panoramic Court 1', sport_type: 'Padel', booking_date: offsetDateISO(1), start_hour: 17, duration_hours: 2, end_hour: 19, customer_name: 'Salsa & Tim Padel', customer_wa: '6281911223344', member_id: '', court_fee: 700000, addon_total: 0, discount: 0, total: 700000, dp_amount: 350000, paid_amount: 350000, payment_method: 'QRIS', status: 'DP Masuk', addons: [], notes: 'DP 50% sudah masuk via QRIS', created_at: d0 },
            ],
            sport_addon_sales: [
              { id: 'ads-1', sale_no: 'POS-101', sale_date: d0, customer_name: 'Padel Club Selatan', items: [{ id: 'add-1', name: 'Sewa Raket Padel Pro Carbon', qty: 2, price: 50000 }, { id: 'add-2', name: 'Tabung Bola Padel Head (isi 3)', qty: 1, price: 110000 }], total: 210000, payment_method: 'QRIS', booking_no: 'BKG-101' },
              { id: 'ads-2', sale_no: 'POS-102', sale_date: d0, customer_name: 'Walk-in Lapangan BDM-1', items: [{ id: 'add-5', name: 'Minuman Isotonik Dingin 500ml', qty: 4, price: 12000 }], total: 48000, payment_method: 'Tunai', booking_no: '' },
            ],
          },
        },
        {
          id: 'tenant-ksp-sejahtera',
          name: 'KSP Sejahtera Bersama',
          subdomain: 'kspsejahtera',
          app_type: 'koperasi',
          plan: 'Langganan Penuh',
          price_monthly: 59000,
          referred_by: 'aff-001',
          referred_code: 'RINA20',
          expired_date: offsetDateISO(56),
          suspended: false,
          created_at: offsetDateISO(-24),
          settings: {
            address: 'Jl. Diponegoro No. 42, Kota Kediri, Jawa Timur',
            admin_wa: '6281277009922',
            bank_account: 'BRI 0033-01-004422-30-9 a.n. KSP Sejahtera Bersama',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin – Sabtu 08:00 – 16:00 WIB',
            public_bio: 'Koperasi Simpan Pinjam modern & transparan melayani Simpanan Pokok, Wajib, Sukarela, Pinjaman Modal UMKM bunga ringan & pembagian SHU RAT akuntabel.',
            public_page_enabled: true,
            footer_note: 'Terima kasih atas kepercayaan Anda sebagai Anggota KSP Sejahtera Bersama. Simpan bukti transaksi ini dengan baik.',
          },
          cashflow: [
            { id: 'cf-ksp-1', date: d0, type: 'in', category: 'Simpanan Sukarela', desc: 'SMP-105 · KSP-001 Bambang Sutrisno (QRIS)', amount: 500000, ref: 'SMP-105' },
            { id: 'cf-ksp-2', date: d1, type: 'in', category: 'Angsuran Pinjaman KSP', desc: 'ANG-101-01 · PJM-101 Ke-1 (Bambang Sutrisno · Transfer Bank)', amount: 1150000, ref: 'ANG-101-01' },
            { id: 'cf-ksp-3', date: d2, type: 'in', category: 'Angsuran Pinjaman KSP', desc: 'ANG-102-01 · PJM-102 Ke-1 (Sri Wahyuni · QRIS)', amount: 1090000, ref: 'ANG-102-01' },
            { id: 'cf-ksp-4', date: d4, type: 'in', category: 'Simpanan Wajib', desc: 'Batch Simpanan Wajib Bulanan 5 Anggota Aktif', amount: 250000, ref: 'SMP-104' },
            { id: 'cf-ksp-5', date: d6, type: 'out', category: 'Operasional Koperasi', desc: 'Biaya ATK, buku tabungan anggota & rapat pengurus', amount: 275000, ref: 'OPS-KSP-01' },
          ],
          data: {
            ksp_config: {
              simpanan_pokok: 100000,
              simpanan_wajib: 50000,
              interest_rate_pct: 1.5,
              interest_type: 'Flat',
              admin_fee_pct: 1.0,
              late_fee_pct_day: 0.2,
              shu_modal_pct: 40,
              shu_usaha_pct: 40,
              wa_footer: 'Pembayaran simpanan/angsuran dapat dilakukan via QRIS 0% tanpa potongan atau transfer ke rekening resmi KSP Sejahtera Bersama.',
            },
            ksp_members: [
              { id: 'km-1', member_no: 'KSP-001', name: 'Bambang Sutrisno', nik: '3571011204800001', phone: '6281234500101', address: 'Jl. Dhoho No. 15, Kediri', occupation: 'Pedagang Grosir Sembako', join_date: '2024-02-10', simpanan_pokok: 100000, simpanan_wajib: 1200000, simpanan_sukarela: 3500000, status: 'Aktif' },
              { id: 'km-2', member_no: 'KSP-002', name: 'Sri Wahyuni', nik: '3571025407850002', phone: '6281334500102', address: 'Perum Mojoroto Indah Blok B-4', occupation: 'Pemilik Katering & Kue', join_date: '2024-04-18', simpanan_pokok: 100000, simpanan_wajib: 1100000, simpanan_sukarela: 2400000, status: 'Aktif' },
              { id: 'km-3', member_no: 'KSP-003', name: 'Agus Prasetyo', nik: '3571030911880003', phone: '6281534500103', address: 'Jl. Panglima Sudirman No. 89', occupation: 'Bengkel & Suku Cadang', join_date: '2024-07-05', simpanan_pokok: 100000, simpanan_wajib: 950000, simpanan_sukarela: 1850000, status: 'Aktif' },
              { id: 'km-4', member_no: 'KSP-004', name: 'Dewi Kartika', nik: '3571016203910004', phone: '6281734500104', address: 'Jl. Hayam Wuruk No. 27', occupation: 'Karyawan Swasta', join_date: '2025-01-12', simpanan_pokok: 100000, simpanan_wajib: 650000, simpanan_sukarela: 4200000, status: 'Aktif' },
              { id: 'km-5', member_no: 'KSP-005', name: 'Eko Nugroho', nik: '3571021809920005', phone: '6281934500105', address: 'Desa Ngasem RT 04/RW 02', occupation: 'Petani & Agen Pupuk', join_date: '2025-05-20', simpanan_pokok: 100000, simpanan_wajib: 450000, simpanan_sukarela: 1100000, status: 'Aktif' },
            ],
            ksp_savings_tx: [
              { id: 'smp-5', tx_no: 'SMP-105', tx_date: d0, member_id: 'km-1', member_no: 'KSP-001', member_name: 'Bambang Sutrisno', saving_type: 'Sukarela', direction: 'Setor', amount: 500000, payment_method: 'QRIS', notes: 'Tabungan sukarela harian usaha' },
              { id: 'smp-4', tx_no: 'SMP-104', tx_date: d2, member_id: 'km-4', member_no: 'KSP-004', member_name: 'Dewi Kartika', saving_type: 'Sukarela', direction: 'Setor', amount: 750000, payment_method: 'Transfer Bank', notes: 'Setoran tabungan pendidikan' },
              { id: 'smp-3', tx_no: 'SMP-103', tx_date: d4, member_id: 'km-2', member_no: 'KSP-002', member_name: 'Sri Wahyuni', saving_type: 'Wajib', direction: 'Setor', amount: 50000, payment_method: 'Tunai', notes: 'Simpanan Wajib Bulan ' + m },
              { id: 'smp-2', tx_no: 'SMP-102', tx_date: d4, member_id: 'km-3', member_no: 'KSP-003', member_name: 'Agus Prasetyo', saving_type: 'Wajib', direction: 'Setor', amount: 50000, payment_method: 'Tunai', notes: 'Simpanan Wajib Bulan ' + m },
              { id: 'smp-1', tx_no: 'SMP-101', tx_date: d6, member_id: 'km-5', member_no: 'KSP-005', member_name: 'Eko Nugroho', saving_type: 'Sukarela', direction: 'Tarik', amount: 200000, payment_method: 'Tunai', notes: 'Penarikan dana operasional panen' },
            ],
            ksp_loans: [
              { id: 'ln-1', loan_no: 'PJM-101', member_id: 'km-1', member_no: 'KSP-001', member_name: 'Bambang Sutrisno', member_wa: '6281234500101', apply_date: offsetDateISO(-40), disburse_date: offsetDateISO(-38), principal: 10000000, interest_rate_pct: 1.5, interest_type: 'Flat', tenor_months: 10, admin_fee: 100000, monthly_installment: 1150000, total_payable: 11500000, remaining_principal: 9000000, paid_installments: 1, collateral: 'BPKB Mobil Pickup L300', purpose: 'Tambah Stok Sembako Lebaran', status: 'Berjalan' },
              { id: 'ln-2', loan_no: 'PJM-102', member_id: 'km-2', member_no: 'KSP-002', member_name: 'Sri Wahyuni', member_wa: '6281334500102', apply_date: offsetDateISO(-36), disburse_date: offsetDateISO(-34), principal: 6000000, interest_rate_pct: 1.5, interest_type: 'Flat', tenor_months: 6, admin_fee: 60000, monthly_installment: 1090000, total_payable: 6540000, remaining_principal: 5000000, paid_installments: 1, collateral: 'BPKB Motor Honda PCX', purpose: 'Beli Oven Deck Katering', status: 'Berjalan' },
              { id: 'ln-3', loan_no: 'PJM-103', member_id: 'km-3', member_no: 'KSP-003', member_name: 'Agus Prasetyo', member_wa: '6281534500103', apply_date: d0, disburse_date: '', principal: 4000000, interest_rate_pct: 1.5, interest_type: 'Menurun', tenor_months: 6, admin_fee: 40000, monthly_installment: 702101, total_payable: 4212606, remaining_principal: 4000000, paid_installments: 0, collateral: 'BPKB Motor Yamaha NMAX', purpose: 'Pembelian Kompresor & Sparepart Bengkel', status: 'Menunggu' },
            ],
            ksp_installments: [
              { id: 'ang-1', installment_no: 'ANG-101-01', loan_id: 'ln-1', loan_no: 'PJM-101', member_id: 'km-1', member_no: 'KSP-001', member_name: 'Bambang Sutrisno', member_wa: '6281234500101', period_no: 1, due_date: offsetDateISO(-8), principal_part: 1000000, interest_part: 150000, late_fee: 0, total_due: 1150000, status: 'Lunas', paid_date: d1, payment_method: 'Transfer Bank' },
              { id: 'ang-2', installment_no: 'ANG-101-02', loan_id: 'ln-1', loan_no: 'PJM-101', member_id: 'km-1', member_no: 'KSP-001', member_name: 'Bambang Sutrisno', member_wa: '6281234500101', period_no: 2, due_date: offsetDateISO(2), principal_part: 1000000, interest_part: 150000, late_fee: 0, total_due: 1150000, status: 'Belum Bayar', paid_date: '', payment_method: '' },
              { id: 'ang-3', installment_no: 'ANG-101-03', loan_id: 'ln-1', loan_no: 'PJM-101', member_id: 'km-1', member_no: 'KSP-001', member_name: 'Bambang Sutrisno', member_wa: '6281234500101', period_no: 3, due_date: offsetDateISO(32), principal_part: 1000000, interest_part: 150000, late_fee: 0, total_due: 1150000, status: 'Belum Bayar', paid_date: '', payment_method: '' },
              { id: 'ang-4', installment_no: 'ANG-102-01', loan_id: 'ln-2', loan_no: 'PJM-102', member_id: 'km-2', member_no: 'KSP-002', member_name: 'Sri Wahyuni', member_wa: '6281334500102', period_no: 1, due_date: offsetDateISO(-10), principal_part: 1000000, interest_part: 90000, late_fee: 0, total_due: 1090000, status: 'Lunas', paid_date: d2, payment_method: 'QRIS' },
              { id: 'ang-5', installment_no: 'ANG-102-02', loan_id: 'ln-2', loan_no: 'PJM-102', member_id: 'km-2', member_no: 'KSP-002', member_name: 'Sri Wahyuni', member_wa: '6281334500102', period_no: 2, due_date: d4, principal_part: 1000000, interest_part: 90000, late_fee: 0, total_due: 1090000, status: 'Belum Bayar', paid_date: '', payment_method: '' },
              { id: 'ang-6', installment_no: 'ANG-102-03', loan_id: 'ln-2', loan_no: 'PJM-102', member_id: 'km-2', member_no: 'KSP-002', member_name: 'Sri Wahyuni', member_wa: '6281334500102', period_no: 3, due_date: offsetDateISO(26), principal_part: 1000000, interest_part: 90000, late_fee: 0, total_due: 1090000, status: 'Belum Bayar', paid_date: '', payment_method: '' },
            ],
            ksp_shu_periods: [
              { id: 'shu-2025', fiscal_year: 2025, total_shu: 15200000, shu_modal_pct: 40, shu_usaha_pct: 40, status: 'Dibagikan', distributed_date: '2026-01-25', notes: 'Disahkan pada RAT Tahun Buku 2025' },
            ],
          },
        },
        {
          id: 'tenant-pulse-gym',
          name: 'Pulse Fitness & Pilates Studio',
          subdomain: 'pulsefitness',
          app_type: 'gym',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          expired_date: offsetDateISO(29),
          suspended: false,
          created_at: offsetDateISO(-40),
          settings: {
            address: 'Jl. Kemang Raya No. 48, Jakarta Selatan',
            admin_wa: '6281299004455',
            bank_account: 'BCA 8820-4411-90 a.n. Pulse Fitness & Pilates Studio',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin–Minggu, 06:00 – 22:00 WIB',
            public_bio: 'Boutique Gym, Reformer Pilates & Yoga Studio dengan instruktur bersertifikat, kelas small-group eksklusif, Personal Trainer privat & pembayaran QRIS 0%.',
            public_page_enabled: true,
            footer_note: 'Bawa handuk latihan & sepatu indoor bersih. Perpanjangan paket bisa via QRIS 0% tanpa potongan.',
          },
          cashflow: [
            { id: 'cf-gym-1', date: d9, type: 'in', category: 'Paket Pilates Studio', desc: 'FIT-101 · Reformer Pilates 10x Sesi — Nadia Larasati (QRIS)', amount: 1850000, ref: 'FIT-101' },
            { id: 'cf-gym-2', date: d6, type: 'in', category: 'Personal Trainer', desc: 'FIT-102 · Paket Personal Trainer 8 Sesi — Nadia Larasati (Transfer)', amount: 2400000, ref: 'FIT-102' },
            { id: 'cf-gym-3', date: d4, type: 'in', category: 'Paket Kelas Studio', desc: 'FIT-103 · Yoga & Zumba Unlimited — Tasya Putri (QRIS)', amount: 450000, ref: 'FIT-103' },
            { id: 'cf-gym-4', date: d1, type: 'in', category: 'Daily Pass Gym', desc: 'FIT-104 · Daily Pass Walk-In — Bagas Prakoso (Tunai)', amount: 75000, ref: 'FIT-104' },
            { id: 'cf-gym-5', date: d2, type: 'out', category: 'Operasional Studio', desc: 'Laundry handuk member, mat cleaner & air mineral dispenser', amount: 340000, ref: 'OPS-GYM-01' },
          ],
          data: {
            gym_config: {
              open_hours: '06:00 – 22:00 WIB',
              daily_pass_price: 75000,
              max_freeze_days: 14,
              remind_before_days: 7,
              studio_rooms: 'Main Gym Floor, Studio Reformer A, Studio Mind & Body B',
              wa_footer: 'Tunjukkan nomor member saat check-in di resepsionis. Perpanjangan paket bisa via QRIS 0% tanpa biaya admin.',
            },
            gym_plans: [
              { id: 'pln-1', code: 'GYM-1M', name: 'Gym All-Access Bulanan', category: 'Gym Membership', duration_days: 30, visit_quota: 0, price: 350000, description: 'Akses penuh area beban, cardio & loker selama 30 hari', is_active: true },
              { id: 'pln-2', code: 'PIL-10X', name: 'Reformer Pilates 10x Sesi', category: 'Paket Kelas Studio', duration_days: 60, visit_quota: 10, price: 1850000, description: '10 kali kelas Reformer Pilates small-group maks 6 orang', is_active: true },
              { id: 'pln-3', code: 'YOG-1M', name: 'Yoga & Zumba Unlimited', category: 'Paket Kelas Studio', duration_days: 30, visit_quota: 0, price: 450000, description: 'Bebas ikut semua jadwal kelas Yoga, Mat Pilates & Zumba', is_active: true },
              { id: 'pln-4', code: 'PT-8X', name: 'Paket Personal Trainer 8 Sesi', category: 'Personal Trainer', duration_days: 45, visit_quota: 8, price: 2400000, description: '8 sesi latihan 1-on-1 bersama Coach bersertifikat + cek InBody', is_active: true },
            ],
            gym_trainers: [
              { id: 'tr-1', name: 'Coach Dimas Pratama', specialty: 'Strength & Hypertrophy', phone: '6281234511001', pt_rate_per_session: 150000, class_fee: 120000, sessions_done: 14, classes_taught: 6, commission_unpaid: 450000, status: 'Aktif' },
              { id: 'tr-2', name: 'Coach Clara Wijaya', specialty: 'Reformer Pilates & Posture', phone: '6281234511002', pt_rate_per_session: 175000, class_fee: 150000, sessions_done: 10, classes_taught: 12, commission_unpaid: 350000, status: 'Aktif' },
              { id: 'tr-3', name: 'Coach Sinta Dewi', specialty: 'Vinyasa Yoga & Zumba', phone: '6281234511003', pt_rate_per_session: 125000, class_fee: 120000, sessions_done: 6, classes_taught: 15, commission_unpaid: 0, status: 'Aktif' },
            ],
            gym_members: [
              { id: 'gm-1', member_no: 'GYM-001', name: 'Nadia Larasati', phone: '6281288001101', gender: 'Wanita', plan_id: 'pln-2', plan_name: 'Reformer Pilates 10x Sesi', join_date: offsetDateISO(-32), expires_at: offsetDateISO(28), remaining_visits: 6, pt_trainer_id: 'tr-2', pt_trainer_name: 'Coach Clara Wijaya', pt_sessions_left: 4, freeze_days_used: 0, status: 'Aktif', notes: 'Fokus posture & core stability' },
              { id: 'gm-2', member_no: 'GYM-002', name: 'Raka Mahendra', phone: '6281388001102', gender: 'Pria', plan_id: 'pln-1', plan_name: 'Gym All-Access Bulanan', join_date: offsetDateISO(-27), expires_at: offsetDateISO(3), remaining_visits: 0, pt_trainer_id: 'tr-1', pt_trainer_name: 'Coach Dimas Pratama', pt_sessions_left: 2, freeze_days_used: 0, status: 'Aktif', notes: 'Program fat loss 12 minggu' },
              { id: 'gm-3', member_no: 'GYM-003', name: 'Tasya Putri', phone: '6281588001103', gender: 'Wanita', plan_id: 'pln-3', plan_name: 'Yoga & Zumba Unlimited', join_date: offsetDateISO(-11), expires_at: offsetDateISO(19), remaining_visits: 0, pt_trainer_id: '', pt_trainer_name: '', pt_sessions_left: 0, freeze_days_used: 0, status: 'Aktif', notes: 'Rutin kelas pagi' },
              { id: 'gm-4', member_no: 'GYM-004', name: 'Kevin Sanjaya', phone: '6281788001104', gender: 'Pria', plan_id: 'pln-1', plan_name: 'Gym All-Access Bulanan', join_date: offsetDateISO(-33), expires_at: offsetDateISO(-3), remaining_visits: 0, pt_trainer_id: '', pt_trainer_name: '', pt_sessions_left: 0, freeze_days_used: 0, status: 'Expired', notes: 'Perlu follow-up perpanjangan' },
              { id: 'gm-5', member_no: 'GYM-005', name: 'Ayu Lestari', phone: '6281988001105', gender: 'Wanita', plan_id: 'pln-2', plan_name: 'Reformer Pilates 10x Sesi', join_date: offsetDateISO(-25), expires_at: offsetDateISO(15), remaining_visits: 4, pt_trainer_id: '', pt_trainer_name: '', pt_sessions_left: 0, freeze_days_used: 7, status: 'Freeze', notes: 'Sedang dinas luar kota 1 minggu' },
            ],
            gym_classes: [
              {
                id: 'cls-1',
                class_code: 'CLS-101',
                title: 'Reformer Pilates Core & Posture',
                category: 'Pilates',
                trainer_id: 'tr-2',
                trainer_name: 'Coach Clara Wijaya',
                room: 'Studio Reformer A',
                schedule_date: d0,
                start_time: '08:00',
                duration_min: 55,
                capacity: 6,
                booked_members: [
                  { member_id: 'gm-1', member_no: 'GYM-001', member_name: 'Nadia Larasati', booked_at: d1 },
                  { member_id: 'gm-3', member_no: 'GYM-003', member_name: 'Tasya Putri', booked_at: d0 },
                ],
                status: 'Terjadwal',
              },
              {
                id: 'cls-2',
                class_code: 'CLS-102',
                title: 'Morning Vinyasa Flow Yoga',
                category: 'Yoga',
                trainer_id: 'tr-3',
                trainer_name: 'Coach Sinta Dewi',
                room: 'Studio Mind & Body B',
                schedule_date: d0,
                start_time: '09:30',
                duration_min: 60,
                capacity: 12,
                booked_members: [
                  { member_id: 'gm-3', member_no: 'GYM-003', member_name: 'Tasya Putri', booked_at: d1 },
                  { member_id: 'gm-1', member_no: 'GYM-001', member_name: 'Nadia Larasati', booked_at: d0 },
                ],
                status: 'Terjadwal',
              },
              {
                id: 'cls-3',
                class_code: 'CLS-103',
                title: 'Evening HIIT Fat Burn',
                category: 'HIIT',
                trainer_id: 'tr-1',
                trainer_name: 'Coach Dimas Pratama',
                room: 'Main Gym Floor',
                schedule_date: d0,
                start_time: '18:30',
                duration_min: 45,
                capacity: 15,
                booked_members: [
                  { member_id: 'gm-2', member_no: 'GYM-002', member_name: 'Raka Mahendra', booked_at: d0 },
                ],
                status: 'Terjadwal',
              },
            ],
            gym_checkins: [
              { id: 'chk-1', checkin_no: 'CHK-101', checkin_date: d0, checkin_time: '07:45', member_id: 'gm-1', member_no: 'GYM-001', member_name: 'Nadia Larasati', entry_type: 'Kelas Studio', note: 'Reformer Pilates Core & Posture · Sisa kuota: 6x', trainer_id: 'tr-2', fee_paid: 0, payment_method: '' },
              { id: 'chk-2', checkin_no: 'CHK-102', checkin_date: d0, checkin_time: '08:20', member_id: 'gm-2', member_no: 'GYM-002', member_name: 'Raka Mahendra', entry_type: 'Sesi PT', note: 'Latihan 1-on-1 bersama Coach Dimas Pratama (Sisa 2 sesi)', trainer_id: 'tr-1', fee_paid: 0, payment_method: '' },
              { id: 'chk-3', checkin_no: 'CHK-103', checkin_date: d1, checkin_time: '17:10', member_id: '', member_no: 'DAILY', member_name: 'Bagas Prakoso', entry_type: 'Daily Pass', note: 'Pengunjung Harian Walk-In', trainer_id: '', fee_paid: 75000, payment_method: 'Tunai' },
            ],
            gym_payments: [
              { id: 'gpay-1', invoice_no: 'FIT-101', tx_date: d9, member_id: 'gm-1', member_no: 'GYM-001', member_name: 'Nadia Larasati', plan_name: 'Reformer Pilates 10x Sesi', category: 'Paket Kelas Studio', amount: 1850000, payment_method: 'QRIS', notes: 'Aktif 60 hari · 10x kuota kelas' },
              { id: 'gpay-2', invoice_no: 'FIT-102', tx_date: d6, member_id: 'gm-1', member_no: 'GYM-001', member_name: 'Nadia Larasati', plan_name: 'Paket Personal Trainer 8 Sesi', category: 'Personal Trainer', amount: 2400000, payment_method: 'Transfer Bank', notes: '8 sesi PT bersama Coach Clara Wijaya' },
              { id: 'gpay-3', invoice_no: 'FIT-103', tx_date: d4, member_id: 'gm-3', member_no: 'GYM-003', member_name: 'Tasya Putri', plan_name: 'Yoga & Zumba Unlimited', category: 'Paket Kelas Studio', amount: 450000, payment_method: 'QRIS', notes: 'Aktif 30 hari unlimited kelas' },
              { id: 'gpay-4', invoice_no: 'FIT-104', tx_date: d1, member_id: '', member_no: 'DAILY', member_name: 'Bagas Prakoso', plan_name: 'Daily Pass / Walk-In Gym', category: 'Daily Pass', amount: 75000, payment_method: 'Tunai', notes: 'Akses harian walk-in' },
            ],
          },
        },
        {
          id: 'tenant-rt05-harmoni',
          name: 'Paguyuban RT 05 / RW 02 & DKM Al-Ikhlas',
          subdomain: 'rt05harmoni',
          app_type: 'warga',
          plan: 'Langganan Penuh',
          price_monthly: 29000,
          expired_date: offsetDateISO(29),
          suspended: false,
          created_at: offsetDateISO(-50),
          settings: {
            address: 'Perumahan Harmoni Asri RT 05 / RW 02, Kel. Mekarsari, Depok',
            admin_wa: '6281290118899',
            bank_account: 'BSI 7120-5544-88 a.n. Kas RT 05 & DKM Al-Ikhlas',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Sekretariat RT: 08:00 – 20:00 WIB · Masjid 24 Jam',
            public_bio: 'Portal Transparansi Iuran Warga (IPL, Keamanan, Sampah), Surat Pengantar RT/RW & Laporan Kas DKM Masjid Al-Ikhlas dengan pembayaran QRIS 0%.',
            public_page_enabled: true,
            footer_note: 'Terima kasih atas dukungan & amanah warga RT 05 / RW 02.',
          },
          cashflow: [
            { id: 'cf-wrg-1', date: d4, type: 'in', category: 'Iuran Warga (IPL)', desc: `IPL-${m.replace('-', '')}-101 · Iuran ${m} — A-01 Bpk. Hendra Kusuma (QRIS)`, amount: 150000, ref: `IPL-${m.replace('-', '')}-101` },
            { id: 'cf-wrg-2', date: d2, type: 'in', category: 'Iuran Warga (IPL)', desc: `IPL-${m.replace('-', '')}-102 · Iuran ${m} — A-02 Bpk. Agus Santoso (Transfer Bank)`, amount: 150000, ref: `IPL-${m.replace('-', '')}-102` },
            { id: 'cf-wrg-3', date: d1, type: 'in', category: 'Iuran Warga (IPL)', desc: `IPL-${m.replace('-', '')}-105 · Iuran ${m} — B-02 Bpk. Budi Hartono (Tunai)`, amount: 150000, ref: `IPL-${m.replace('-', '')}-105` },
            { id: 'cf-wrg-4', date: d4, type: 'in', category: 'DKM · Kas Operasional Masjid', desc: 'DKM-101 · Kotak Amal Jumat — Jamaah Sholat Jumat (Tunai)', amount: 1850000, ref: 'DKM-101' },
            { id: 'cf-wrg-5', date: d2, type: 'in', category: 'DKM · Dana Pembangunan', desc: 'DKM-102 · Infaq Renovasi Tempat Wudhu — Hamba Allah (QRIS)', amount: 2500000, ref: 'DKM-102' },
            { id: 'cf-wrg-6', date: d1, type: 'out', category: 'DKM · Kas Operasional Masjid', desc: 'DKM-105 · Token Listrik & Kebersihan Masjid — PLN & Marbot (Tunai)', amount: 620000, ref: 'DKM-105' },
          ],
          data: {
            warga_config: {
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
            },
            warga_households: [
              { id: 'hh-1', house_no: 'A-01', block_name: 'A', kk_no: '3276011205880001', head_name: 'Bpk. Hendra Kusuma', phone: '6281290110001', members_count: 4, occupancy_status: 'Pemilik', notes: '1 Mobil, 2 Motor', is_active: true },
              { id: 'hh-2', house_no: 'A-02', block_name: 'A', kk_no: '3276011408850002', head_name: 'Bpk. Agus Santoso', phone: '6281390110002', members_count: 3, occupancy_status: 'Pemilik', notes: 'Koordinator Seksi Keamanan', is_active: true },
              { id: 'hh-3', house_no: 'A-03', block_name: 'A', kk_no: '3276012004900003', head_name: 'Ibu Dewi Kartika', phone: '6281590110003', members_count: 5, occupancy_status: 'Pemilik', notes: 'Ada lansia di rumah', is_active: true },
              { id: 'hh-4', house_no: 'B-01', block_name: 'B', kk_no: '3276010511940004', head_name: 'Bpk. Rizky Pratama', phone: '6281790110004', members_count: 2, occupancy_status: 'Kontrak', notes: 'Kontrak s.d. Desember 2027', is_active: true },
              { id: 'hh-5', house_no: 'B-02', block_name: 'B', kk_no: '3276011803820005', head_name: 'Bpk. Budi Hartono', phone: '6281990110005', members_count: 4, occupancy_status: 'Pemilik', notes: 'Pengurus DKM Bidang Sosial', is_active: true },
              { id: 'hh-6', house_no: 'B-03', block_name: 'B', kk_no: '', head_name: 'Bpk. Dedi Kurniawan', phone: '6281190110006', members_count: 0, occupancy_status: 'Kosong', notes: 'Rumah investasi belum dihuni', is_active: true },
            ],
            warga_dues: [
              { id: 'dues-1', bill_no: `IPL-${m.replace('-', '')}-101`, period_month: m, household_id: 'hh-1', house_no: 'A-01', head_name: 'Bpk. Hendra Kusuma', phone: '6281290110001', security_fee: 75000, trash_fee: 35000, kas_fee: 40000, other_fee: 0, total_amount: 150000, due_date: offsetDateISO(2), status: 'Lunas', paid_date: d4, payment_method: 'QRIS' },
              { id: 'dues-2', bill_no: `IPL-${m.replace('-', '')}-102`, period_month: m, household_id: 'hh-2', house_no: 'A-02', head_name: 'Bpk. Agus Santoso', phone: '6281390110002', security_fee: 75000, trash_fee: 35000, kas_fee: 40000, other_fee: 0, total_amount: 150000, due_date: offsetDateISO(2), status: 'Lunas', paid_date: d2, payment_method: 'Transfer Bank' },
              { id: 'dues-3', bill_no: `IPL-${m.replace('-', '')}-103`, period_month: m, household_id: 'hh-3', house_no: 'A-03', head_name: 'Ibu Dewi Kartika', phone: '6281590110003', security_fee: 75000, trash_fee: 35000, kas_fee: 40000, other_fee: 0, total_amount: 150000, due_date: offsetDateISO(-2), status: 'Belum Bayar', paid_date: '', payment_method: '' },
              { id: 'dues-4', bill_no: `IPL-${m.replace('-', '')}-104`, period_month: m, household_id: 'hh-4', house_no: 'B-01', head_name: 'Bpk. Rizky Pratama', phone: '6281790110004', security_fee: 75000, trash_fee: 35000, kas_fee: 40000, other_fee: 0, total_amount: 150000, due_date: offsetDateISO(2), status: 'Belum Bayar', paid_date: '', payment_method: '' },
              { id: 'dues-5', bill_no: `IPL-${m.replace('-', '')}-105`, period_month: m, household_id: 'hh-5', house_no: 'B-02', head_name: 'Bpk. Budi Hartono', phone: '6281990110005', security_fee: 75000, trash_fee: 35000, kas_fee: 40000, other_fee: 0, total_amount: 150000, due_date: offsetDateISO(2), status: 'Lunas', paid_date: d1, payment_method: 'Tunai' },
            ],
            warga_letters: [
              { id: 'sp-1', letter_no: '001/SP-RT05RW02/XII/2026', issue_date: d0, household_id: 'hh-4', house_no: 'B-01', resident_name: 'Rizky Pratama', nik: '3276010511940004', letter_type: 'Surat Keterangan Domisili', purpose: 'Persyaratan administrasi perbankan & NPWP', status: 'Menunggu' },
              { id: 'sp-2', letter_no: '002/SP-RT05RW02/XII/2026', issue_date: d2, household_id: 'hh-1', house_no: 'A-01', resident_name: 'Hendra Kusuma', nik: '3276011205880001', letter_type: 'Surat Pengantar KTP / KK', purpose: 'Penambahan anggota keluarga baru pada Kartu Keluarga', status: 'Disetujui' },
            ],
            warga_dkm_tx: [
              { id: 'dkm-1', tx_no: 'DKM-101', tx_date: d4, fund_type: 'Kas Operasional Masjid', direction: 'Masuk', donor_or_payee: 'Jamaah Sholat Jumat', phone: '', category: 'Kotak Amal Jumat', amount: 1850000, payment_method: 'Tunai', notes: 'Dihitung bersama 3 pengurus DKM' },
              { id: 'dkm-2', tx_no: 'DKM-102', tx_date: d2, fund_type: 'Dana Pembangunan', direction: 'Masuk', donor_or_payee: 'Hamba Allah (Blok A)', phone: '', category: 'Infaq Renovasi Tempat Wudhu', amount: 2500000, payment_method: 'QRIS', notes: 'Renovasi keramik & kran wudhu' },
              { id: 'dkm-3', tx_no: 'DKM-103', tx_date: d6, fund_type: 'Dana Yatim & Sosial', direction: 'Masuk', donor_or_payee: 'Ibu Dewi Kartika (A-03)', phone: '6281590110003', category: 'Santunan Anak Yatim Bulanan', amount: 750000, payment_method: 'Transfer Bank', notes: 'Untuk santunan pekan ke-4' },
              { id: 'dkm-4', tx_no: 'DKM-104', tx_date: d9, fund_type: 'Dana Qurban', direction: 'Masuk', donor_or_payee: 'Bpk. Agus Santoso (A-02)', phone: '6281390110002', category: 'Tabungan Qurban Patungan Sapi', amount: 1500000, payment_method: 'Transfer Bank', notes: 'Cicilan ke-2 tabungan qurban' },
              { id: 'dkm-5', tx_no: 'DKM-105', tx_date: d1, fund_type: 'Kas Operasional Masjid', direction: 'Keluar', donor_or_payee: 'PLN & Marbot Masjid', phone: '', category: 'Token Listrik & Kebersihan Masjid', amount: 620000, payment_method: 'Tunai', notes: 'Listrik AC utama & perlengkapan kebersihan' },
            ],
            warga_announcements: [
              { id: 'ann-1', publish_date: d2, event_date: offsetDateISO(4), category: 'Kerja Bakti', title: 'Kerja Bakti Bersih Saluran Air Blok A & B', location: 'Titik Kumpul Balai Warga RT 05', content: 'Mohon kehadiran Bapak/Ibu warga RT 05 mulai pukul 07:00 WIB membawa peralatan kebersihan. Konsumsi sarapan disediakan kas RT.' },
              { id: 'ann-2', publish_date: d1, event_date: offsetDateISO(5), category: 'Kajian Masjid', title: 'Kajian Subuh & Sarapan Bersama Jamaah', location: 'Masjid Al-Ikhlas', content: 'Mengundang seluruh warga mengikuti kajian Subuh bersama Ust. Ahmad Fauzi dilanjutkan ramah tamah & sarapan pagi bersama.' },
            ],
            warga_reports: [
              { id: 'rep-1', report_date: d1, house_no: 'A-02', reporter_name: 'Bpk. Agus Santoso', category: 'Fasilitas Umum', description: 'Lampu PJU di pertigaan Blok B mati sejak kemarin malam', status: 'Diproses' },
            ],
          },
        },
        {
          id: 'tenant-pawshouse',
          name: 'Paws & Whiskers Pet Care & Hotel',
          subdomain: 'pawshouse',
          app_type: 'petshop',
          plan: 'Langganan Penuh',
          price_monthly: 49000,
          expired_date: offsetDateISO(27),
          suspended: false,
          created_at: offsetDateISO(-40),
          settings: {
            address: 'Jl. Kemang Timur No. 48, Jakarta Selatan',
            admin_wa: '6281290887766',
            bank_account: 'BCA 8820-4411-90 a.n. Paws & Whiskers Pet Care',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Setiap Hari: 08:00 – 20:00 WIB',
            public_bio: 'Butik Pet Shop, Salon Grooming Kucing & Anjing, serta Luxury Pet Hotel ber-AC dengan laporan harian langsung ke WhatsApp pemilik.',
            public_page_enabled: true,
            footer_note: 'Terima kasih telah mempercayakan anabul kesayangan Anda di Paws & Whiskers Pet Care!',
          },
          cashflow: [
            { id: 'cf-pet-1', date: d0, type: 'in', category: 'Penjualan Pet Shop', desc: 'POS-PET-001 — Ibu Nadia Putri (Royal Canin Indoor Cat 2kg x1, Snack Churu x2)', amount: 329000, ref: 'POS-PET-001' },
            { id: 'cf-pet-2', date: d1, type: 'in', category: 'Penjualan Pet Shop', desc: 'POS-PET-002 — Bpk. Kevin Pratama (Pedigree Adult 3kg x1, Vitamin Nutri-Plus Gel x1)', amount: 320000, ref: 'POS-PET-002' },
            { id: 'cf-pet-3', date: d1, type: 'in', category: 'Jasa Grooming', desc: 'GRM-2612-004 — Oyen (Grooming Sehat + Blow Dry Kucing)', amount: 85000, ref: 'GRM-2612-004' },
            { id: 'cf-pet-4', date: d2, type: 'in', category: 'DP Pet Hotel', desc: 'HTL-2612-001 — DP Mochi (CAT-VIP, 2 mlm)', amount: 100000, ref: 'HTL-2612-001' },
            { id: 'cf-pet-5', date: d0, type: 'in', category: 'DP Pet Hotel', desc: 'HTL-2612-003 — DP Bruno (DOG-VIP, 3 mlm)', amount: 250000, ref: 'HTL-2612-003' },
            { id: 'cf-pet-6', date: d4, type: 'out', category: 'Belanja Stok Pet Shop', desc: 'Restok Shampoo Anti Jamur & Pasir Tofu', amount: 420000, ref: 'PO-PET-01' },
          ],
          data: {
            pet_config: {
              open_hours: '08:00 - 20:00 WIB',
              groomer_commission_pct: 20,
              late_pickup_fee: 25000,
              vaccine_remind_days: 14,
              wa_footer: 'Terima kasih telah mempercayakan anabul kesayangan Anda di Paws & Whiskers Pet Care!',
            },
            pet_products: [
              { id: 'p1', sku: 'PET-001', name: 'Royal Canin Indoor Cat 2kg', category: 'Pakan Kucing', cost_price: 210000, sell_price: 265000, stock: 14, min_stock: 5, unit: 'sak' },
              { id: 'p2', sku: 'PET-002', name: 'Pasir Kucing Tofu Soya 7L Lavender', category: 'Pasir & Kebersihan', cost_price: 48000, sell_price: 68000, stock: 3, min_stock: 5, unit: 'pack' },
              { id: 'p3', sku: 'PET-003', name: 'Pedigree Adult Chicken & Veg 3kg', category: 'Pakan Anjing', cost_price: 128000, sell_price: 165000, stock: 9, min_stock: 4, unit: 'sak' },
              { id: 'p4', sku: 'PET-004', name: 'Vitamin Bulu Nutri-Plus Gel 120g', category: 'Vitamin & Obat', cost_price: 115000, sell_price: 155000, stock: 6, min_stock: 3, unit: 'tube' },
              { id: 'p5', sku: 'PET-005', name: 'Shampoo Anti Jamur & Kutu 250ml', category: 'Perawatan', cost_price: 55000, sell_price: 85000, stock: 11, min_stock: 3, unit: 'botol' },
              { id: 'p6', sku: 'PET-006', name: 'Snack Churu Tuna Isi 4 Sachet', category: 'Snack', cost_price: 22000, sell_price: 32000, stock: 24, min_stock: 8, unit: 'pack' },
            ],
            pet_profiles: [
              { id: 'pet-1', pet_code: 'PET-001', pet_name: 'Mochi', species: 'Kucing', breed: 'British Shorthair', gender: 'Betina', weight_kg: 4.2, owner_name: 'Ibu Nadia Putri', owner_wa: '6281234567811', last_vaccine_date: offsetDateISO(-362), next_vaccine_date: offsetDateISO(3), allergies: 'Sensitif parfum menyengat' },
              { id: 'pet-2', pet_code: 'PET-002', pet_name: 'Bruno', species: 'Anjing', breed: 'Golden Retriever', gender: 'Jantan', weight_kg: 24.5, owner_name: 'Bpk. Kevin Pratama', owner_wa: '6281234567822', last_vaccine_date: offsetDateISO(-320), next_vaccine_date: offsetDateISO(45), allergies: 'Alergi ayam mentah' },
              { id: 'pet-3', pet_code: 'PET-003', pet_name: 'Oyen', species: 'Kucing', breed: 'Persia Peaknose', gender: 'Jantan', weight_kg: 4.8, owner_name: 'Kak Sinta Dewi', owner_wa: '6281234567833', last_vaccine_date: offsetDateISO(-367), next_vaccine_date: offsetDateISO(-2), allergies: '-' },
              { id: 'pet-4', pet_code: 'PET-004', pet_name: 'Boba', species: 'Anjing', breed: 'Poodle Toy', gender: 'Betina', weight_kg: 3.6, owner_name: 'Ibu Clara Wijaya', owner_wa: '6281234567844', last_vaccine_date: offsetDateISO(-285), next_vaccine_date: offsetDateISO(80), allergies: '-' },
              { id: 'pet-5', pet_code: 'PET-005', pet_name: 'Snowy', species: 'Kucing', breed: 'Ragdoll', gender: 'Betina', weight_kg: 5.1, owner_name: 'Bpk. Dimas Saputra', owner_wa: '6281234567855', last_vaccine_date: offsetDateISO(-305), next_vaccine_date: offsetDateISO(60), allergies: 'Tidak suka pengering terlalu panas' },
            ],
            pet_groomings: [
              { id: 'grm-1', order_no: 'GRM-2612-001', groom_date: d0, pet_id: 'pet-1', pet_name: 'Mochi', species: 'Kucing', owner_name: 'Ibu Nadia Putri', owner_wa: '6281234567811', service_name: 'Grooming Jamur & Kutu (Kucing)', groomer_name: 'Rani', price: 110000, commission_amount: 22000, stage: 'Siap Jemput', payment_status: 'Belum Bayar', payment_method: '', paid_date: '', notes: 'Sudah kering, halus & wangi, siap dijemput' },
              { id: 'grm-2', order_no: 'GRM-2612-002', groom_date: d0, pet_id: 'pet-2', pet_name: 'Bruno', species: 'Anjing', owner_name: 'Bpk. Kevin Pratama', owner_wa: '6281234567822', service_name: 'Full Grooming & Potong Kuku (Anjing Besar)', groomer_name: 'Bimo', price: 185000, commission_amount: 37000, stage: 'Mandi & Treatment', payment_status: 'Belum Bayar', payment_method: '', paid_date: '', notes: 'Extra conditioner bulu panjang' },
              { id: 'grm-3', order_no: 'GRM-2612-003', groom_date: d0, pet_id: 'pet-4', pet_name: 'Boba', species: 'Anjing', owner_name: 'Ibu Clara Wijaya', owner_wa: '6281234567844', service_name: 'Styling Trim & Spa (Anjing Kecil)', groomer_name: 'Rani', price: 145000, commission_amount: 29000, stage: 'Antre', payment_status: 'Belum Bayar', payment_method: '', paid_date: '', notes: 'Model teddy bear cut' },
              { id: 'grm-4', order_no: 'GRM-2612-004', groom_date: d1, pet_id: 'pet-3', pet_name: 'Oyen', species: 'Kucing', owner_name: 'Kak Sinta Dewi', owner_wa: '6281234567833', service_name: 'Grooming Sehat + Blow Dry (Kucing)', groomer_name: 'Rani', price: 85000, commission_amount: 17000, stage: 'Selesai', payment_status: 'Lunas', payment_method: 'QRIS', paid_date: d1, notes: 'Selesai tepat waktu' },
            ],
            pet_kennels: [
              { id: 'k1', code: 'CAT-01', name: 'Cat Suite Standard 01', pet_type: 'Kucing', nightly_rate: 75000, status: 'Terisi', current_pet_name: 'Snowy' },
              { id: 'k2', code: 'CAT-02', name: 'Cat Suite Standard 02', pet_type: 'Kucing', nightly_rate: 75000, status: 'Tersedia', current_pet_name: '' },
              { id: 'k3', code: 'CAT-VIP', name: 'Cat Penthouse AC & CCTV', pet_type: 'Kucing', nightly_rate: 125000, status: 'Terisi', current_pet_name: 'Mochi' },
              { id: 'k4', code: 'DOG-01', name: 'Dog Cozy Room (Small/Med)', pet_type: 'Anjing', nightly_rate: 110000, status: 'Tersedia', current_pet_name: '' },
              { id: 'k5', code: 'DOG-VIP', name: 'Dog Large Suite + Yard', pet_type: 'Anjing', nightly_rate: 165000, status: 'Terisi', current_pet_name: 'Bruno' },
              { id: 'k6', code: 'ISO-01', name: 'Kamar Observasi / Steril', pet_type: 'Kucing / Anjing', nightly_rate: 95000, status: 'Sterilisasi', current_pet_name: '' },
            ],
            pet_hotel_stays: [
              {
                id: 'stay-1',
                stay_no: 'HTL-2612-001',
                kennel_id: 'k3',
                kennel_code: 'CAT-VIP',
                pet_id: 'pet-1',
                pet_name: 'Mochi',
                owner_name: 'Ibu Nadia Putri',
                owner_wa: '6281234567811',
                check_in: d2,
                check_out: d0,
                nights: 2,
                nightly_rate: 125000,
                addon_fee: 35000,
                total: 285000,
                dp_amount: 100000,
                paid_amount: 100000,
                status: 'Menginap',
                payment_method: 'QRIS',
                paid_date: d2,
                notes: 'Dry food 2x sehari + snack Churu sore',
                daily_logs: [
                  { date: d0, time: '09:00', appetite: 'Lahap', litter: 'Normal', mood: 'Aktif & Ceria', note: 'Sarapan Royal Canin habis tuntas, senang main laser pointer!' },
                  { date: d1, time: '17:00', appetite: 'Normal', litter: 'Normal', mood: 'Tenang & Manja', note: 'Tidur nyenyak di bantal penthouse.' },
                ],
              },
              {
                id: 'stay-2',
                stay_no: 'HTL-2612-002',
                kennel_id: 'k1',
                kennel_code: 'CAT-01',
                pet_id: 'pet-5',
                pet_name: 'Snowy',
                owner_name: 'Bpk. Dimas Saputra',
                owner_wa: '6281234567855',
                check_in: d1,
                check_out: offsetDateISO(2),
                nights: 3,
                nightly_rate: 75000,
                addon_fee: 0,
                total: 225000,
                dp_amount: 100000,
                paid_amount: 100000,
                status: 'Menginap',
                payment_method: 'Transfer',
                paid_date: d1,
                notes: 'Pakan bawa sendiri',
                daily_logs: [
                  { date: d0, time: '08:30', appetite: 'Lahap', litter: 'Normal', mood: 'Tenang & Manja', note: 'Sudah nyaman dan suka dielus.' },
                ],
              },
              {
                id: 'stay-3',
                stay_no: 'HTL-2612-003',
                kennel_id: 'k5',
                kennel_code: 'DOG-VIP',
                pet_id: 'pet-2',
                pet_name: 'Bruno',
                owner_name: 'Bpk. Kevin Pratama',
                owner_wa: '6281234567822',
                check_in: d0,
                check_out: offsetDateISO(3),
                nights: 3,
                nightly_rate: 165000,
                addon_fee: 50000,
                total: 545000,
                dp_amount: 250000,
                paid_amount: 250000,
                status: 'Menginap',
                payment_method: 'QRIS',
                paid_date: d0,
                notes: 'Ajak jalan pagi di yard 20 menit',
                daily_logs: [
                  { date: d0, time: '10:00', appetite: 'Lahap', litter: 'Normal', mood: 'Aktif & Ceria', note: 'Senang bermain bola di yard berpagar.' },
                ],
              },
              {
                id: 'stay-4',
                stay_no: 'HTL-2612-004',
                kennel_id: 'k4',
                kennel_code: 'DOG-01',
                pet_id: 'pet-4',
                pet_name: 'Boba',
                owner_name: 'Ibu Clara Wijaya',
                owner_wa: '6281234567844',
                check_in: d6,
                check_out: d4,
                nights: 2,
                nightly_rate: 110000,
                addon_fee: 0,
                total: 220000,
                dp_amount: 100000,
                paid_amount: 220000,
                status: 'Selesai',
                payment_method: 'QRIS',
                paid_date: d4,
                notes: 'Check-out lancar',
                daily_logs: [],
              },
            ],
            pet_sales: [
              {
                id: 'sale-1',
                invoice_no: 'POS-PET-001',
                tx_date: d0,
                customer_name: 'Ibu Nadia Putri',
                items_summary: 'Royal Canin Indoor Cat 2kg x1, Snack Churu Tuna Isi 4 Sachet x2',
                items_json: [
                  { id: 'p1', name: 'Royal Canin Indoor Cat 2kg', price: 265000, cost: 210000, qty: 1 },
                  { id: 'p6', name: 'Snack Churu Tuna Isi 4 Sachet', price: 32000, cost: 22000, qty: 2 },
                ],
                total: 329000,
                profit: 75000,
                payment_method: 'QRIS',
              },
              {
                id: 'sale-2',
                invoice_no: 'POS-PET-002',
                tx_date: d1,
                customer_name: 'Bpk. Kevin Pratama',
                items_summary: 'Pedigree Adult Chicken & Veg 3kg x1, Vitamin Bulu Nutri-Plus Gel 120g x1',
                items_json: [
                  { id: 'p3', name: 'Pedigree Adult Chicken & Veg 3kg', price: 165000, cost: 128000, qty: 1 },
                  { id: 'p4', name: 'Vitamin Bulu Nutri-Plus Gel 120g', price: 155000, cost: 115000, qty: 1 },
                ],
                total: 320000,
                profit: 77000,
                payment_method: 'Transfer',
              },
            ],
          },
        },
        {
          id: 'tenant-alharamain',
          name: 'Al-Haramain Safar Tour & Umroh',
          subdomain: 'alharamain',
          app_type: 'umroh',
          plan: 'Langganan Penuh',
          price_monthly: 69000,
          expired_date: offsetDateISO(29),
          suspended: false,
          created_at: offsetDateISO(-45),
          settings: {
            address: 'Jl. Ahmad Yani No. 118, Gayungan, Surabaya',
            admin_wa: '6281234009988',
            bank_account: 'BSI 7711-2288-90 a.n. PT Al-Haramain Safar Wisata',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin – Sabtu: 08:30 – 17:00 WIB',
            public_bio: 'Biro Penyelenggara Perjalanan Ibadah Umroh (PPIU) Resmi Kemenag & Halal Tour Internasional — Amanah, Nyaman, Transparan & Sesuai Sunnah.',
            public_page_enabled: true,
            footer_note: 'Al-Haramain Safar Tour & Umroh — Semoga menjadi Umroh yang mabrur & penuh keberkahan.',
          },
          cashflow: [
            { id: 'cf-umr-1', date: d12, type: 'in', category: 'Pembayaran Umroh & Tour', desc: 'KW-UMR-001 — Pelunasan H. Ahmad Fauzi (UMR-2501)', amount: 33000000, ref: 'KW-UMR-001' },
            { id: 'cf-umr-2', date: d12, type: 'in', category: 'Pembayaran Umroh & Tour', desc: 'KW-UMR-002 — Pelunasan Hj. Siti Aminah (UMR-2501)', amount: 33000000, ref: 'KW-UMR-002' },
            { id: 'cf-umr-3', date: d9, type: 'in', category: 'Pembayaran Umroh & Tour', desc: 'KW-UMR-003 — DP + Cicilan Bpk. Hendra Kusuma (UMR-2501)', amount: 15000000, ref: 'KW-UMR-003' },
            { id: 'cf-umr-4', date: d6, type: 'in', category: 'Pembayaran Umroh & Tour', desc: 'KW-UMR-004 — Pelunasan Ibu Kartini Wulandari (UMR-2501)', amount: 28500000, ref: 'KW-UMR-004' },
            { id: 'cf-umr-5', date: d4, type: 'in', category: 'Pembayaran Umroh & Tour', desc: 'KW-UMR-005 — DP + Cicilan dr. Farhan Pratama (UMR-2502)', amount: 20000000, ref: 'KW-UMR-005' },
            { id: 'cf-umr-6', date: d1, type: 'in', category: 'Pembayaran Umroh & Tour', desc: 'KW-UMR-006 — DP Pendaftaran Ibu Nadia Rahma (UMR-2502)', amount: 10000000, ref: 'KW-UMR-006' },
            { id: 'cf-umr-7', date: d2, type: 'out', category: 'Komisi Agen Syiar', desc: 'PO-AGN-001 — Pencairan Fee Agen Ust. Hasan Basri (AGN-01)', amount: 1500000, ref: 'PO-AGN-001' },
            { id: 'cf-umr-8', date: d4, type: 'out', category: 'Operasional Kloter', desc: 'DP Booking Tiket Maskapai Saudia & Perlengkapan Koper Kloter UMR-2501', amount: 42000000, ref: 'OP-UMR-01' },
          ],
          data: {
            umroh_config: {
              ppiu_license: 'SK Kemenag PPIU No. U.218 / 2024',
              office_hours: '08:30 - 17:00 WIB (Senin - Sabtu)',
              default_agent_fee: 1500000,
              passport_min_months: 7,
              pelunasan_days_before: 30,
              wa_footer: 'Al-Haramain Safar Tour & Umroh — Semoga menjadi Umroh yang mabrur & penuh keberkahan.',
            },
            umroh_packages: [
              {
                id: 'pkg-1',
                code: 'UMR-2501',
                name: 'Umroh Syawal Ekonomis 9 Hari',
                category: 'Umroh Reguler',
                departure_date: offsetDateISO(22),
                duration_days: 9,
                airline: 'Saudia Airlines (Direct SUB-JED)',
                hotel_makkah: 'Emaar Grand Hotel (Bintang 4)',
                hotel_madinah: 'Grand Plaza Al Madinah (Bintang 4)',
                price_quad: 28500000,
                price_triple: 30500000,
                price_double: 33000000,
                quota: 45,
                booked_count: 4,
                muthawwif_name: 'Ust. H. M. Ridwan, Lc., M.A.',
                status: 'Buka',
              },
              {
                id: 'pkg-2',
                code: 'UMR-2502',
                name: 'Umroh Plus Turki Cappadocia 12 Hari',
                category: 'Umroh Plus Turki',
                departure_date: offsetDateISO(55),
                duration_days: 12,
                airline: 'Turkish Airlines (SUB-IST-MED)',
                hotel_makkah: 'Swissotel Al Maqam (Bintang 5)',
                hotel_madinah: 'Anwar Al Madinah Movenpick (Bintang 5)',
                price_quad: 37500000,
                price_triple: 39800000,
                price_double: 42500000,
                quota: 35,
                booked_count: 2,
                muthawwif_name: 'Ust. H. Syarif Hidayatullah, Lc.',
                status: 'Buka',
              },
              {
                id: 'pkg-3',
                code: 'TUR-2503',
                name: 'Halal Tour Aqsa, Jordan & Mesir 10 Hari',
                category: 'Halal Tour',
                departure_date: offsetDateISO(85),
                duration_days: 10,
                airline: 'Emirates Airlines (SUB-DXB-AMM)',
                hotel_makkah: 'Grand Palace Amman & Cairo Nile',
                hotel_madinah: 'National Hotel Jerusalem',
                price_quad: 34900000,
                price_triple: 36900000,
                price_double: 39500000,
                quota: 30,
                booked_count: 0,
                muthawwif_name: 'Ust. H. Ahmad Zaki, M.Pd.I',
                status: 'Buka',
              },
            ],
            umroh_pilgrims: [
              {
                id: 'plg-1',
                reg_no: 'REG-001',
                package_id: 'pkg-1',
                package_code: 'UMR-2501',
                package_name: 'Umroh Syawal Ekonomis 9 Hari',
                departure_date: offsetDateISO(22),
                full_name: 'H. Ahmad Fauzi',
                gender: 'Laki-laki',
                phone_wa: '6281234567001',
                room_type: 'Double',
                room_group: 'Kamar D-01 (Suami-Istri)',
                package_price: 33000000,
                paid_amount: 33000000,
                passport_no: 'C4829104',
                passport_expiry: offsetDateISO(540),
                doc_ktp: true,
                doc_kk: true,
                doc_passport: true,
                doc_vaccine: true,
                doc_visa: 'Terbit',
                kit_status: 'Sudah Ambil',
                agent_id: 'agn-1',
                agent_name: 'Ust. Hasan Basri',
                agent_fee: 1500000,
                notes: 'Request kursi roda di bandara Jeddah',
              },
              {
                id: 'plg-2',
                reg_no: 'REG-002',
                package_id: 'pkg-1',
                package_code: 'UMR-2501',
                package_name: 'Umroh Syawal Ekonomis 9 Hari',
                departure_date: offsetDateISO(22),
                full_name: 'Hj. Siti Aminah',
                gender: 'Perempuan',
                phone_wa: '6281234567002',
                room_type: 'Double',
                room_group: 'Kamar D-01 (Suami-Istri)',
                package_price: 33000000,
                paid_amount: 33000000,
                passport_no: 'C4829105',
                passport_expiry: offsetDateISO(500),
                doc_ktp: true,
                doc_kk: true,
                doc_passport: true,
                doc_vaccine: true,
                doc_visa: 'Terbit',
                kit_status: 'Sudah Ambil',
                agent_id: 'agn-1',
                agent_name: 'Ust. Hasan Basri',
                agent_fee: 1500000,
                notes: 'Istri H. Ahmad Fauzi (1 kamar)',
              },
              {
                id: 'plg-3',
                reg_no: 'REG-003',
                package_id: 'pkg-1',
                package_code: 'UMR-2501',
                package_name: 'Umroh Syawal Ekonomis 9 Hari',
                departure_date: offsetDateISO(22),
                full_name: 'Bpk. Hendra Kusuma',
                gender: 'Laki-laki',
                phone_wa: '6281234567003',
                room_type: 'Quad',
                room_group: 'Kamar Q-01 (Ikhwan)',
                package_price: 28500000,
                paid_amount: 15000000,
                passport_no: 'C7712049',
                passport_expiry: offsetDateISO(420),
                doc_ktp: true,
                doc_kk: true,
                doc_passport: true,
                doc_vaccine: true,
                doc_visa: 'Proses',
                kit_status: 'Belum Ambil',
                agent_id: 'agn-2',
                agent_name: 'Ibu Dewi Syiar',
                agent_fee: 1500000,
                notes: 'Rencana pelunasan minggu ini via transfer BSI',
              },
              {
                id: 'plg-4',
                reg_no: 'REG-004',
                package_id: 'pkg-1',
                package_code: 'UMR-2501',
                package_name: 'Umroh Syawal Ekonomis 9 Hari',
                departure_date: offsetDateISO(22),
                full_name: 'Ibu Kartini Wulandari',
                gender: 'Perempuan',
                phone_wa: '6281234567004',
                room_type: 'Quad',
                room_group: 'Kamar Q-02 (Akhwat)',
                package_price: 28500000,
                paid_amount: 28500000,
                passport_no: 'B9934120',
                passport_expiry: offsetDateISO(120),
                doc_ktp: true,
                doc_kk: true,
                doc_passport: true,
                doc_vaccine: false,
                doc_visa: 'Belum',
                kit_status: 'Belum Ambil',
                agent_id: '',
                agent_name: 'Kantor Pusat',
                agent_fee: 0,
                notes: 'Segera perpanjang paspor (<7 bln) sebelum pengajuan visa',
              },
              {
                id: 'plg-5',
                reg_no: 'REG-005',
                package_id: 'pkg-2',
                package_code: 'UMR-2502',
                package_name: 'Umroh Plus Turki Cappadocia 12 Hari',
                departure_date: offsetDateISO(55),
                full_name: 'dr. Farhan Pratama',
                gender: 'Laki-laki',
                phone_wa: '6281234567005',
                room_type: 'Double',
                room_group: 'Kamar D-02',
                package_price: 42500000,
                paid_amount: 20000000,
                passport_no: 'C8810392',
                passport_expiry: offsetDateISO(700),
                doc_ktp: true,
                doc_kk: true,
                doc_passport: true,
                doc_vaccine: true,
                doc_visa: 'Belum',
                kit_status: 'Belum Ambil',
                agent_id: 'agn-2',
                agent_name: 'Ibu Dewi Syiar',
                agent_fee: 1750000,
                notes: 'Cicilan tabungan tahap 2 dijadwalkan awal bulan depan',
              },
              {
                id: 'plg-6',
                reg_no: 'REG-006',
                package_id: 'pkg-2',
                package_code: 'UMR-2502',
                package_name: 'Umroh Plus Turki Cappadocia 12 Hari',
                departure_date: offsetDateISO(55),
                full_name: 'Ibu Nadia Rahma',
                gender: 'Perempuan',
                phone_wa: '6281234567006',
                room_type: 'Double',
                room_group: 'Kamar D-02',
                package_price: 42500000,
                paid_amount: 10000000,
                passport_no: 'C8810393',
                passport_expiry: offsetDateISO(650),
                doc_ktp: true,
                doc_kk: true,
                doc_passport: true,
                doc_vaccine: false,
                doc_visa: 'Belum',
                kit_status: 'Belum Ambil',
                agent_id: '',
                agent_name: 'Kantor Pusat',
                agent_fee: 0,
                notes: 'DP awal pendaftaran Umroh Plus Turki',
              },
            ],
            umroh_payments: [
              { id: 'pay-1', receipt_no: 'KW-UMR-001', pay_date: d12, pilgrim_id: 'plg-1', reg_no: 'REG-001', pilgrim_name: 'H. Ahmad Fauzi', package_name: 'Umroh Syawal Ekonomis 9 Hari', payment_type: 'Pelunasan', amount: 33000000, method: 'Transfer Bank', notes: 'Lunas langsung paket Double' },
              { id: 'pay-2', receipt_no: 'KW-UMR-002', pay_date: d12, pilgrim_id: 'plg-2', reg_no: 'REG-002', pilgrim_name: 'Hj. Siti Aminah', package_name: 'Umroh Syawal Ekonomis 9 Hari', payment_type: 'Pelunasan', amount: 33000000, method: 'Transfer Bank', notes: 'Lunas langsung paket Double' },
              { id: 'pay-3', receipt_no: 'KW-UMR-003', pay_date: d9, pilgrim_id: 'plg-3', reg_no: 'REG-003', pilgrim_name: 'Bpk. Hendra Kusuma', package_name: 'Umroh Syawal Ekonomis 9 Hari', payment_type: 'Cicilan Tabungan', amount: 15000000, method: 'Transfer Bank', notes: 'DP & cicilan pertama' },
              { id: 'pay-4', receipt_no: 'KW-UMR-004', pay_date: d6, pilgrim_id: 'plg-4', reg_no: 'REG-004', pilgrim_name: 'Ibu Kartini Wulandari', package_name: 'Umroh Syawal Ekonomis 9 Hari', payment_type: 'Pelunasan', amount: 28500000, method: 'QRIS', notes: 'Pelunasan paket Quad via QRIS' },
              { id: 'pay-5', receipt_no: 'KW-UMR-005', pay_date: d4, pilgrim_id: 'plg-5', reg_no: 'REG-005', pilgrim_name: 'dr. Farhan Pratama', package_name: 'Umroh Plus Turki Cappadocia 12 Hari', payment_type: 'Cicilan Tabungan', amount: 20000000, method: 'Transfer Bank', notes: 'DP + cicilan 1 Umroh Plus Turki' },
              { id: 'pay-6', receipt_no: 'KW-UMR-006', pay_date: d1, pilgrim_id: 'plg-6', reg_no: 'REG-006', pilgrim_name: 'Ibu Nadia Rahma', package_name: 'Umroh Plus Turki Cappadocia 12 Hari', payment_type: 'DP Pendaftaran', amount: 10000000, method: 'QRIS', notes: 'DP pendaftaran seat' },
            ],
            umroh_agents: [
              { id: 'agn-1', agent_code: 'AGN-01', name: 'Ust. Hasan Basri', city: 'Sidoarjo', phone_wa: '6281234568001', bank_info: 'BSI 7001234567 a.n. Hasan Basri', fee_per_pax: 1500000, total_pax: 2, total_commission: 3000000, paid_commission: 1500000, status: 'Aktif' },
              { id: 'agn-2', agent_code: 'AGN-02', name: 'Ibu Dewi Syiar', city: 'Malang', phone_wa: '6281234568002', bank_info: 'BCA 4410987654 a.n. Dewi Lestari', fee_per_pax: 1500000, total_pax: 2, total_commission: 3250000, paid_commission: 0, status: 'Aktif' },
            ],
            umroh_agent_payouts: [
              { id: 'po-1', payout_no: 'PO-AGN-001', payout_date: d2, agent_id: 'agn-1', agent_name: 'Ust. Hasan Basri', amount: 1500000, method: 'Transfer Bank', notes: 'Pencairan sebagian komisi Kloter UMR-2501 (1 pax)' },
            ],
            umroh_manasik: [
              { id: 'mnk-1', package_id: 'pkg-1', package_code: 'UMR-2501', event_date: offsetDateISO(5), event_time: '08:30 - 12:30 WIB', title: 'Manasik Praktik Ihram, Tawaf & Pembagian Koper Kloter UMR-2501', location: 'Aula Masjid Al-Akbar Surabaya', speaker: 'Ust. H. M. Ridwan, Lc., M.A.', notes: 'Harap membawa paspor asli & buku vaksin meningitis' },
              { id: 'mnk-2', package_id: 'pkg-2', package_code: 'UMR-2502', event_date: offsetDateISO(35), event_time: '09:00 - 12:00 WIB', title: 'Briefing Persiapan Dokumen & Manasik Teori Umroh Plus Turki', location: 'Ballroom Hotel Mercure Grand Mirama Surabaya', speaker: 'Ust. H. Syarif Hidayatullah, Lc.', notes: 'Penjelasan itinerary Istanbul & Cappadocia' },
            ],
          },
        },
        {
          id: 'tenant-gki-kasihkarunia',
          name: 'GKI Kasih Karunia',
          subdomain: 'kasihkarunia',
          app_type: 'gereja',
          plan: 'Langganan Penuh',
          price_monthly: 29000,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-40),
          settings: {
            address: 'Jl. Diponegoro No. 84, Menteng, Jakarta Pusat',
            admin_wa: '6281288005544',
            bank_account: 'BCA 5210-8899-12 a.n. Majelis GKI Kasih Karunia',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Selasa – Minggu: 08:00 – 17:00 WIB',
            public_bio: 'Gereja yang ramah keluarga — Bertumbuh dalam Iman, Sehati dalam Pelayanan, dan Menjadi Berkat bagi Sesama.',
            public_page_enabled: true,
            footer_note: 'Tuhan Yesus memberkati — Sekretariat GKI Kasih Karunia.',
          },
          cashflow: [
            { id: 'cf-grj-1', date: d6, type: 'in', category: 'Persembahan Ibadah Raya', desc: 'PRB-2026-001 — Kolekte Ibadah Raya I & II Minggu Lalu', amount: 8450000, ref: 'PRB-2026-001' },
            { id: 'cf-grj-2', date: d4, type: 'in', category: 'Perpuluhan', desc: 'PRB-2026-002 — Perpuluhan Kel. Bpk. Andreas Wijaya (QRIS)', amount: 2500000, ref: 'PRB-2026-002' },
            { id: 'cf-grj-3', date: d2, type: 'in', category: 'Dana Pembangunan', desc: 'PRB-2026-003 — Persembahan Pembangunan Ruang Sekolah Minggu (NN)', amount: 5000000, ref: 'PRB-2026-003' },
            { id: 'cf-grj-4', date: d1, type: 'in', category: 'Diakonia & Misi', desc: 'PRB-2026-004 — Kas Diakonia & Pelayanan Panti Asuhan', amount: 1850000, ref: 'PRB-2026-004' },
            { id: 'cf-grj-5', date: d2, type: 'out', category: 'Pelayanan Diakonia', desc: 'Bantuan Sembako & Kunjungan Jemaat Lansia Wilayah 1-3', amount: 2200000, ref: 'DIAK-01' },
            { id: 'cf-grj-6', date: d1, type: 'out', category: 'Operasional Ibadah', desc: 'Perawatan Sound System, Listrik Gedung & Materi Sekolah Minggu', amount: 1650000, ref: 'OPS-GRJ-01' },
          ],
          data: {
            gereja_config: {
              denomination: 'Gereja Kristen Indonesia (GKI)',
              pastor_name: 'Pdt. Daniel Pratama, M.Th.',
              church_motto: 'Bertumbuh dalam Iman, Melayani dengan Kasih',
              sunday_schedule: 'Ibadah Raya I: 07.30 WIB • Ibadah Raya II: 10.00 WIB • Sekolah Minggu: 10.00 WIB • Pemuda: Sabtu 17.00 WIB',
              wa_footer: 'Tuhan Yesus memberkati — Sekretariat GKI Kasih Karunia.',
            },
            gereja_members: [
              {
                id: 'jmt-1',
                member_no: 'JMT-001',
                family_code: 'KK-01',
                full_name: 'Andreas Wijaya',
                gender: 'L',
                birth_date: `${new Date().getFullYear() - 42}-${String(new Date().getMonth() + 1).padStart(2, '0')}-14`,
                phone_wa: '6281234561001',
                address: 'Jl. Cemara Raya No. 12, Menteng',
                sector: 'Wilayah 1 - Utara',
                family_role: 'Kepala Keluarga',
                status_baptis: 'Sudah Baptis',
                status_sidi: 'Sudah Sidi',
                ministry_role: 'Majelis / Penatua',
                status: 'Aktif',
                notes: 'Koordinator Bidang Keuangan Majelis',
              },
              {
                id: 'jmt-2',
                member_no: 'JMT-002',
                family_code: 'KK-01',
                full_name: 'Ester Liana Wijaya',
                gender: 'P',
                birth_date: '1986-09-22',
                phone_wa: '6281234561002',
                address: 'Jl. Cemara Raya No. 12, Menteng',
                sector: 'Wilayah 1 - Utara',
                family_role: 'Istri',
                status_baptis: 'Sudah Baptis',
                status_sidi: 'Sudah Sidi',
                ministry_role: 'Guru Sekolah Minggu',
                status: 'Aktif',
                notes: 'Koordinator Kelas Madya Sekolah Minggu',
              },
              {
                id: 'jmt-3',
                member_no: 'JMT-003',
                family_code: 'KK-02',
                full_name: 'Kevin Natanael',
                gender: 'L',
                birth_date: `${new Date().getFullYear() - 25}-${String(new Date().getMonth() + 1).padStart(2, '0')}-24`,
                phone_wa: '6281234561003',
                address: 'Jl. Cikini Tengah No. 45',
                sector: 'Pemuda & Remaja',
                family_role: 'Pemuda',
                status_baptis: 'Sudah Baptis',
                status_sidi: 'Sudah Sidi',
                ministry_role: 'Pemusik',
                status: 'Aktif',
                notes: 'Pianist & Music Director Ibadah Raya II',
              },
              {
                id: 'jmt-4',
                member_no: 'JMT-004',
                family_code: 'KK-03',
                full_name: 'Grace Margaretha',
                gender: 'P',
                birth_date: '1997-03-11',
                phone_wa: '6281234561004',
                address: 'Jl. Teuku Umar No. 19',
                sector: 'Komsel Anugerah',
                family_role: 'Anak',
                status_baptis: 'Sudah Baptis',
                status_sidi: 'Sudah Sidi',
                ministry_role: 'WL / Singer',
                status: 'Aktif',
                notes: 'Worship Leader & Pemimpin Komsel Anugerah',
              },
              {
                id: 'jmt-5',
                member_no: 'JMT-005',
                family_code: 'KK-04',
                full_name: 'Opa Yohanes Santoso',
                gender: 'L',
                birth_date: '1954-11-08',
                phone_wa: '6281234561005',
                address: 'Jl. Raden Saleh No. 7',
                sector: 'Wilayah 2 - Selatan',
                family_role: 'Lansia',
                status_baptis: 'Sudah Baptis',
                status_sidi: 'Sudah Sidi',
                ministry_role: 'Tim Diakonia',
                status: 'Aktif',
                notes: 'Perlu kunjungan rutin & perjamuan kudus di rumah',
              },
              {
                id: 'jmt-6',
                member_no: 'JMT-006',
                family_code: 'KK-05',
                full_name: 'Jonathan Saputra',
                gender: 'L',
                birth_date: '2007-08-19',
                phone_wa: '6281234561006',
                address: 'Jl. Salemba Raya No. 31',
                sector: 'Pemuda & Remaja',
                family_role: 'Anak',
                status_baptis: 'Sudah Baptis',
                status_sidi: 'Katekisasi',
                ministry_role: 'Multimedia / Sound',
                status: 'Aktif',
                notes: 'Peserta kelas Katekisasi Sidi 2026 & operator LCD/Live Stream',
              },
            ],
            gereja_services: [
              {
                id: 'sv-1',
                service_code: 'IBD-001',
                title: 'Ibadah Raya Minggu I (Umum & Lansia)',
                service_date: offsetDateISO(3),
                service_time: '07:30 - 09:00 WIB',
                location: 'Gedung Gereja Utama',
                theme: 'Kasih yang Memulihkan Keluarga (Yohanes 15:9-12)',
                preacher: 'Pdt. Daniel Pratama, M.Th.',
                liturgist: 'Pnt. Andreas Wijaya',
                musicians: 'Ibu Ratna (Organ), Paduan Suara Serafim',
                ushers: 'Pnt. Hendra, Ibu Lidya, Jonathan (Multimedia)',
                attendance_adult: 0,
                attendance_youth: 0,
                offering_total: 0,
                status: 'Terjadwal',
              },
              {
                id: 'sv-2',
                service_code: 'IBD-002',
                title: 'Ibadah Raya Minggu II & Sekolah Minggu',
                service_date: offsetDateISO(3),
                service_time: '10:00 - 11:45 WIB',
                location: 'Gedung Utama & Ruang SM Lt. 2',
                theme: 'Bertumbuh dalam Anugerah & Kebenaran (2 Petrus 3:18)',
                preacher: 'Pdt. Daniel Pratama, M.Th.',
                liturgist: 'Grace Margaretha (WL)',
                musicians: 'Kevin Natanael (Piano), Rio (Drum), Tim Singer Pemuda',
                ushers: 'Tim Usher Wilayah 2, Ibu Ester (Koord. SM)',
                attendance_adult: 0,
                attendance_youth: 0,
                offering_total: 0,
                status: 'Terjadwal',
              },
              {
                id: 'sv-3',
                service_code: 'IBD-000',
                title: 'Ibadah Raya Minggu Lalu (Rekap)',
                service_date: d6,
                service_time: '07:30 & 10:00 WIB',
                location: 'Gedung Gereja Utama',
                theme: 'Tuhan adalah Gembalaku (Mazmur 23:1-6)',
                preacher: 'Pdt. Daniel Pratama, M.Th.',
                liturgist: 'Grace Margaretha',
                musicians: 'Kevin Natanael & Tim Musik A',
                ushers: 'Tim Usher Wilayah 1 & Multimedia',
                attendance_adult: 245,
                attendance_youth: 68,
                offering_total: 8450000,
                status: 'Selesai',
              },
            ],
            gereja_offerings: [
              { id: 'off-1', receipt_no: 'PRB-2026-001', offering_date: d6, category: 'Persembahan Ibadah Raya', donor_name: 'Kolekte Ibadah Raya I & II', member_id: '', service_id: 'sv-3', amount: 8450000, method: 'Tunai / Kantong Kolekte', notes: 'Total kantong merah & putih 2 sesi ibadah' },
              { id: 'off-2', receipt_no: 'PRB-2026-002', offering_date: d4, category: 'Perpuluhan', donor_name: 'Kel. Andreas Wijaya', member_id: 'jmt-1', service_id: '', amount: 2500000, method: 'QRIS Dinamis 0%', notes: 'Perpuluhan bulan berjalan' },
              { id: 'off-3', receipt_no: 'PRB-2026-003', offering_date: d2, category: 'Dana Pembangunan', donor_name: 'Hamba Tuhan (NN)', member_id: '', service_id: '', amount: 5000000, method: 'Transfer Bank', notes: 'Renovasi ruang kelas Sekolah Minggu Lt. 2' },
              { id: 'off-4', receipt_no: 'PRB-2026-004', offering_date: d1, category: 'Diakonia & Misi', donor_name: 'Komsel Anugerah', member_id: '', service_id: '', amount: 1850000, method: 'QRIS Dinamis 0%', notes: 'Dukungan misi & bakti sosial panti asuhan' },
            ],
            gereja_bulletins: [
              {
                id: 'wrt-1',
                edition_no: 'WRT-2026-01',
                publish_date: d1,
                category: 'Warta Mingguan',
                title: 'Warta Jemaat Minggu Ini: Sakramen Perjamuan Kudus & Komsel',
                bible_verse: 'Yohanes 15:12 — "Inilah perintah-Ku, yaitu supaya kamu saling mengasihi."',
                content: '1. Ibadah Perjamuan Kudus akan dilaksanakan Minggu depan pada Ibadah Raya I (07.30) & II (10.00 WIB).\n2. Pendaftaran Kelas Katekisasi Sidi & Baptis Dewasa gelombang 2 dibuka hingga akhir bulan ini melalui Portal Jemaat.\n3. Persekutuan Komsel Anugerah diadakan Kamis pukul 19.00 WIB di rumah Kel. Andreas Wijaya.',
                is_pinned: true,
              },
              {
                id: 'wrt-2',
                edition_no: 'WRT-2026-02',
                publish_date: d0,
                category: 'Renungan Harian',
                title: 'Damai Sejahtera di Tengah Kesibukan Kerja',
                bible_verse: 'Filipi 4:6-7 — "Janganlah hendaknya kamu kuatir tentang apapun juga..."',
                content: 'Di tengah rutinitas pekerjaan dan tantangan keluarga, firman Tuhan mengingatkan kita untuk membawa setiap kekhawatiran dalam doa dengan ucapan syukur. Damai sejahtera Allah yang melampaui segala akal akan memelihara hati dan pikiran kita.',
                is_pinned: false,
              },
            ],
            gereja_pastoral: [
              {
                id: 'pst-1',
                ticket_no: 'PST-001',
                request_date: d1,
                requester_name: 'Keluarga Opa Yohanes Santoso',
                phone_wa: '6281234561005',
                request_type: 'Kunjungan Sakit / Duka',
                details: 'Mohon doa dan kunjungan pastoral dari Bapak Pendeta untuk Opa Yohanes yang baru pulang rawat jalan pasca operasi katarak.',
                assigned_to: 'Pdt. Daniel Pratama, M.Th.',
                status: 'Menunggu',
                is_confidential: false,
              },
              {
                id: 'pst-2',
                ticket_no: 'PST-002',
                request_date: d0,
                requester_name: 'Kevin Natanael & Grace',
                phone_wa: '6281234561003',
                request_type: 'Konseling & Pemberkatan Nikah',
                details: 'Pendaftaran kelas Bimbingan Pra-Nikah untuk rencana pemberkatan nikah bulan Oktober mendatang.',
                assigned_to: 'Pdt. Daniel Pratama, M.Th.',
                status: 'Ditindaklanjuti',
                is_confidential: true,
              },
            ],
          },
        },
        /* ---------------- TENANT 29: LAZIS AMANAH UMAT (ZISWAF & LAZ - Aktif) ---------------- */
        {
          id: 'tenant-laz-amanah',
          name: 'LAZIS Amanah Umat',
          subdomain: 'laz-amanah',
          app_type: 'ziswaf',
          plan: 'Kontribusi Sukarela (1 Bulan)',
          price_monthly: 0,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-35),
          settings: {
            address: 'Jl. KH. Ahmad Dahlan No. 29, Kota Bekasi, Jawa Barat',
            admin_wa: '6281288007799',
            bank_account: 'BSI 7120-9988-01 a.n. LAZIS Amanah Umat (Rekening Zakat)',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin – Sabtu: 08:00 – 16:30 WIB (Jemput Zakat 24 Jam)',
            public_bio: 'Lembaga Amil Zakat, Infaq, Shadaqah & Wakaf Amanah — Mengelola dana umat secara transparan sesuai PSAK 109 & 8 Asnaf.',
            public_page_enabled: true,
            footer_note: 'Jazakumullahu Khairan Katsiran — LAZIS Amanah Umat.',
          },
          cashflow: [
            { id: 'cf-zis-1', date: d6, type: 'in', category: 'Dana Zakat', desc: 'Zakat Maal / Tabungan — H. Irfan Hakim (BSZ-2026-0001)', amount: 12500000, ref: 'BSZ-2026-0001' },
            { id: 'cf-zis-2', date: d4, type: 'in', category: 'Dana Zakat', desc: 'Zakat Penghasilan / Profesi — dr. Hj. Nabila Putri (BSZ-2026-0002)', amount: 3200000, ref: 'BSZ-2026-0002' },
            { id: 'cf-zis-3', date: d2, type: 'in', category: 'Dana Infaq/Sedekah', desc: 'Setoran Kotak Infaq / KOIN Ranting 01 & 02 (BSZ-2026-0003)', amount: 4650000, ref: 'BSZ-2026-0003' },
            { id: 'cf-zis-4', date: d1, type: 'in', category: 'Dana Wakaf', desc: 'Wakaf Uang Produktif — PT Berkah Mandiri (BSZ-2026-0004)', amount: 15000000, ref: 'BSZ-2026-0004' },
            { id: 'cf-zis-5', date: d2, type: 'out', category: 'Penyaluran Dana Zakat', desc: 'Beasiswa Santri & Yatim Dhuafa — 15 Siswa (BAST-2026-001)', amount: 6000000, ref: 'BAST-2026-001' },
            { id: 'cf-zis-6', date: d1, type: 'out', category: 'Penyaluran Dana Zakat', desc: 'Modal Usaha Gerobak UMKM Dhuafa — Ibu Siti Aminah (BAST-2026-002)', amount: 3500000, ref: 'BAST-2026-002' },
            { id: 'cf-zis-7', date: d0, type: 'out', category: 'Penyaluran Dana Infaq/Sedekah', desc: 'Bantuan Layanan Ambulans & Tebus Obat Dhuafa (BAST-2026-003)', amount: 1800000, ref: 'BAST-2026-003' },
          ],
          data: {
            ziswaf_config: {
              institution_type: 'Lembaga Amil Zakat (LAZ / UPZIS)',
              sk_number: 'SK Operasional LAZ/UPZIS No. 114/ZISWAF/2026',
              chairman_name: 'KH. Ahmad Fauzi, Lc.',
              treasurer_name: 'H. Ridwan Kamiluddin, SE',
              gold_price_gram: 1450000,
              fitrah_rice_kg: 2.5,
              fitrah_nominal: 45000,
              amil_pct_zakat: 12.5,
              amil_pct_infaq: 20,
              wa_footer: 'Jazakumullahu Khairan Katsiran. Semoga harta yang ditunaikan menjadi pembersih jiwa dan pembawa keberkahan.',
            },
            ziswaf_muzakki: [
              { id: 'mzk-1', npwz: 'NPWZ-2026-0001', full_name: 'H. Irfan Hakim', phone_wa: '6281234562001', muzakki_type: 'Perorangan', region: 'Bekasi Timur', join_date: d12 },
              { id: 'mzk-2', npwz: 'NPWZ-2026-0002', full_name: 'dr. Hj. Nabila Putri', phone_wa: '6281234562002', muzakki_type: 'Perorangan', region: 'Bekasi Selatan', join_date: d9 },
              { id: 'mzk-3', npwz: 'NPWZ-2026-0003', full_name: 'PT Berkah Mandiri Sejahtera', phone_wa: '6281234562003', muzakki_type: 'Instansi / Perusahaan', region: 'Kawasan Industri Cikarang', join_date: d6 },
              { id: 'mzk-4', npwz: 'NPWZ-2026-0004', full_name: 'UPZ Masjid Al-Ikhlas RW 05', phone_wa: '6281234562004', muzakki_type: 'UPZ / Masjid / Ranting', region: 'Ranting 01 - Margahayu', join_date: d4 },
            ],
            ziswaf_mustahik: [
              { id: 'mst-1', mustahik_no: 'MST-2026-001', full_name: 'Ibu Siti Aminah', nik: '3275014502790002', region: 'Kel. Margahayu RW 03', asnaf: 'Miskin', dependents: 4, monthly_income: 850000, survey_status: 'Terverifikasi', survey_notes: 'Janda 3 anak sekolah, layak terima modal usaha gorengan & sembako.', created_at: d9 },
              { id: 'mst-2', mustahik_no: 'MST-2026-002', full_name: 'Bapak Kakek Darmo', nik: '3275011207510001', region: 'Kel. Duren Jaya RW 07', asnaf: 'Fakir', dependents: 2, monthly_income: 350000, survey_status: 'Terverifikasi', survey_notes: 'Lansia tidak mampu bekerja, perlu santunan pangan bulanan.', created_at: d6 },
              { id: 'mst-3', mustahik_no: 'MST-2026-003', full_name: 'Ust. Muhammad Iqbal (Guru Ngaji)', nik: '3275021905880004', region: 'Ranting 02 - Jatiasih', asnaf: 'Fisabilillah', dependents: 5, monthly_income: 1200000, survey_status: 'Terverifikasi', survey_notes: 'Pengajar TPQ gratis untuk 45 anak dhuafa.', created_at: d4 },
              { id: 'mst-4', mustahik_no: 'MST-2026-004', full_name: 'Bapak Hendra Kusuma', nik: '3275032109820007', region: 'Bekasi Utara RW 04', asnaf: 'Gharimin', dependents: 3, monthly_income: 1500000, survey_status: 'Menunggu Survei', survey_notes: 'Terlilit biaya rawat inap rumah sakit anak di ICU.', created_at: d1 },
              { id: 'mst-5', mustahik_no: 'MST-2026-005', full_name: 'Sdr. Daniel Ramadhan', nik: '3275040804950003', region: 'Bekasi Barat', asnaf: 'Muallaf', dependents: 1, monthly_income: 1100000, survey_status: 'Terverifikasi', survey_notes: 'Pembinaan keislaman & dukungan kemandirian kerja.', created_at: d2 },
            ],
            ziswaf_collections: [
              { id: 'col-1', bsz_no: 'BSZ-2026-0001', trans_date: d6, muzakki_id: 'mzk-1', muzakki_name: 'H. Irfan Hakim', muzakki_npwz: 'NPWZ-2026-0001', phone_wa: '6281234562001', fund_pool: 'Dana Zakat', sub_type: 'Zakat Maal / Tabungan', amount: 12500000, amil_share: 1562500, net_fund: 10937500, method: 'Transfer Bank Syariah', program_note: 'Zakat Maal Haul 1447H', collector: 'H. Ridwan Kamiluddin, SE' },
              { id: 'col-2', bsz_no: 'BSZ-2026-0002', trans_date: d4, muzakki_id: 'mzk-2', muzakki_name: 'dr. Hj. Nabila Putri', muzakki_npwz: 'NPWZ-2026-0002', phone_wa: '6281234562002', fund_pool: 'Dana Zakat', sub_type: 'Zakat Penghasilan / Profesi', amount: 3200000, amil_share: 400000, net_fund: 2800000, method: 'QRIS Dinamis 0%', program_note: 'Zakat Profesi bulanan', collector: 'H. Ridwan Kamiluddin, SE' },
              { id: 'col-3', bsz_no: 'BSZ-2026-0003', trans_date: d2, muzakki_id: 'mzk-4', muzakki_name: 'UPZ Masjid Al-Ikhlas RW 05', muzakki_npwz: 'NPWZ-2026-0004', phone_wa: '6281234562004', fund_pool: 'Dana Infaq/Sedekah', sub_type: 'Setoran Kotak Infaq / KOIN', amount: 4650000, amil_share: 930000, net_fund: 3720000, method: 'Tunai / Jemput Zakat', program_note: 'Rekap Koin Infaq Ranting 01 & 02', collector: 'Ust. Syahrul (UPZIS)' },
              { id: 'col-4', bsz_no: 'BSZ-2026-0004', trans_date: d1, muzakki_id: 'mzk-3', muzakki_name: 'PT Berkah Mandiri Sejahtera', muzakki_npwz: 'NPWZ-2026-0003', phone_wa: '6281234562003', fund_pool: 'Dana Wakaf', sub_type: 'Wakaf Uang Produktif', amount: 15000000, amil_share: 0, net_fund: 15000000, method: 'Transfer Bank Syariah', program_note: 'Wakaf Uang Pengembangan Kios Produktif', collector: 'KH. Ahmad Fauzi, Lc.' },
              { id: 'col-5', bsz_no: 'BSZ-2026-0005', trans_date: d0, muzakki_id: '', muzakki_name: 'Ibu Hj. Fatimah', muzakki_npwz: '', phone_wa: '6281234562099', fund_pool: 'Dana Sosial/DSKL', sub_type: 'Fidyah', amount: 900000, amil_share: 0, net_fund: 900000, method: 'QRIS Dinamis 0%', program_note: 'Fidyah 30 hari lansia', collector: 'H. Ridwan Kamiluddin, SE' },
            ],
            ziswaf_koin_boxes: [
              { id: 'box-1', box_code: 'KOIN-0001', holder_name: 'Kel. H. Slamet Rahardjo', phone_wa: '6281234563001', region: 'Ranting 01 - Margahayu', collector_name: 'Ust. Syahrul', status: 'Aktif', installed_date: d12, total_collected: 285000, last_pickup_date: d2 },
              { id: 'box-2', box_code: 'KOIN-0002', holder_name: 'Warung Berkah Ibu Tini', phone_wa: '6281234563002', region: 'Ranting 01 - Margahayu', collector_name: 'Ust. Syahrul', status: 'Aktif', installed_date: d12, total_collected: 420000, last_pickup_date: d2 },
              { id: 'box-3', box_code: 'KOIN-0003', holder_name: 'Kel. Bpk. Agus Widodo', phone_wa: '6281234563003', region: 'Ranting 02 - Jatiasih', collector_name: 'Sdr. Fahmi', status: 'Aktif', installed_date: d9, total_collected: 165000, last_pickup_date: '' },
              { id: 'box-4', box_code: 'KOIN-0004', holder_name: 'Apotek & Klinik Insani', phone_wa: '6281234563004', region: 'Ranting 02 - Jatiasih', collector_name: 'Sdr. Fahmi', status: 'Aktif', installed_date: d9, total_collected: 510000, last_pickup_date: '' },
            ],
            ziswaf_koin_pickups: [
              { id: 'knp-1', receipt_no: 'KNP-2026-0001', box_id: 'box-1', box_code: 'KOIN-0001', holder_name: 'Kel. H. Slamet Rahardjo', region: 'Ranting 01 - Margahayu', collector_name: 'Ust. Syahrul', pickup_date: d2, period_month: m, amount: 135000, notes: 'Dihitung bersama keluarga' },
              { id: 'knp-2', receipt_no: 'KNP-2026-0002', box_id: 'box-2', box_code: 'KOIN-0002', holder_name: 'Warung Berkah Ibu Tini', region: 'Ranting 01 - Margahayu', collector_name: 'Ust. Syahrul', pickup_date: d2, period_month: m, amount: 215000, notes: 'Kotak kasir warung' },
            ],
            ziswaf_distributions: [
              { id: 'dst-1', bast_no: 'BAST-2026-001', dist_date: d2, fund_pool: 'Dana Zakat', pillar: 'Pendidikan', dist_type: 'Konsumtif', asnaf: 'Fisabilillah', mustahik_id: 'mst-3', recipient_name: '15 Santri Yatim & TPQ Ust. Iqbal', beneficiaries_count: 15, amount: 6000000, program_name: 'Beasiswa Santri & Kafalah Guru Ngaji', officer_name: 'KH. Ahmad Fauzi, Lc.', notes: 'Diserahkan di Masjid Al-Ikhlas' },
              { id: 'dst-2', bast_no: 'BAST-2026-002', dist_date: d1, fund_pool: 'Dana Zakat', pillar: 'Ekonomi / UMKM', dist_type: 'Produktif / Modal Usaha', asnaf: 'Miskin', mustahik_id: 'mst-1', recipient_name: 'Ibu Siti Aminah', beneficiaries_count: 4, amount: 3500000, program_name: 'Gerobak UMKM & Modal Usaha Dhuafa', officer_name: 'Ust. Syahrul', notes: 'Pendampingan usaha bulanan tanpa bunga' },
              { id: 'dst-3', bast_no: 'BAST-2026-003', dist_date: d0, fund_pool: 'Dana Infaq/Sedekah', pillar: 'Kesehatan', dist_type: 'Konsumtif', asnaf: 'Fakir', mustahik_id: 'mst-2', recipient_name: 'Bapak Kakek Darmo & Dhuafa RW 07', beneficiaries_count: 6, amount: 1800000, program_name: 'Layanan Ambulans Gratis & Tebus Obat', officer_name: 'Sdr. Fahmi', notes: 'Didanai dari hasil Koin Infaq warga' },
            ],
            ziswaf_wakaf: [
              { id: 'wkf-1', cert_no: 'WKF-2026-001', wakaf_date: d12, wakif_name: 'PT Berkah Mandiri Sejahtera', wakif_phone: '6281234562003', wakaf_type: 'Wakaf Produktif (Kebun/Kios/Usaha)', nazhir_name: 'LAZIS Amanah Umat', asset_desc: '2 Unit Kios Minimarket Wakaf Produktif', nominal_value: 15000000, annual_yield: 2400000, mauquf_alaih: 'Beasiswa Yatim & Operasional Ambulans Gratis', status: 'Aktif Produktif' },
              { id: 'wkf-2', cert_no: 'WKF-2026-002', wakaf_date: d6, wakif_name: 'Keluarga Besar Alm. H. Abdul Majid', wakif_phone: '6281234562088', wakaf_type: 'Wakaf Melalui Uang (Masjid/Sumur/Sekolah)', nazhir_name: 'LAZIS Amanah Umat', asset_desc: 'Sumur Bor & Tempat Wudhu Pesantren Tahfidz', nominal_value: 22000000, annual_yield: 0, mauquf_alaih: 'Air Bersih 180 Santri & Warga Sekitar', status: 'Aktif Produktif' },
            ],
          },
        },
        /* ---------------- TENANT 30: KPSPAMS TIRTA MANDIRI (PAMSIMAS & HIPPAM) ---------------- */
        {
          id: 'tenant-pamsimas-tirta-mandiri',
          name: 'KPSPAMS Tirta Mandiri Desa Sukamaju',
          subdomain: 'tirtamandiri',
          app_type: 'pamsimas',
          plan: 'Kontribusi Sukarela (1 Bulan)',
          price_monthly: 0,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-30),
          settings: {
            address: 'Balai Desa Sukamaju RT 02/RW 01, Kec. Cicalengka, Kab. Bandung',
            admin_wa: '6281244556601',
            bank_account: 'BRI 4021-0102-8891-530 a.n. KPSPAMS Tirta Mandiri',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin – Sabtu: 08:00 – 15:00 WIB (Loket & Pengaduan Pipa 24 Jam)',
            public_bio: 'Kelompok Pengelola Sistem Penyediaan Air Minum dan Sanitasi (KPSPAMS / HIPPAM) Desa Sukamaju — Air bersih amanah, meteran transparan & bayar QRIS 0%.',
            public_page_enabled: true,
            footer_note: 'Hemat Air untuk Masa Depan Desa — KPSPAMS Tirta Mandiri.',
          },
          cashflow: [
            { id: 'cf-pam-1', date: d4, type: 'in', category: 'Tagihan Air SR', desc: 'Pelunasan Tagihan Air SR-001 (Bpk. H. Suparman) — 18 m³', amount: 47000, ref: 'PAM-2026-001' },
            { id: 'cf-pam-2', date: d2, type: 'in', category: 'Tagihan Air SR', desc: 'Pelunasan Tagihan Air SR-002 (Ibu Hj. Yati Rohayati) — 12 m³', amount: 30000, ref: 'PAM-2026-002' },
            { id: 'cf-pam-3', date: d1, type: 'in', category: 'Tagihan Air SR', desc: 'Pelunasan Tagihan Air SR-005 (Warung Makan Sunda Kang Asep) — 28 m³', amount: 88000, ref: 'PAM-2026-005' },
            { id: 'cf-pam-4', date: d1, type: 'out', category: 'Listrik Pompa & Perawatan', desc: 'Token Listrik Pompa Submersible Bak Reservoir 1', amount: 450000, ref: 'OPS-PAM-01' },
            { id: 'cf-pam-5', date: d0, type: 'out', category: 'Pipa & Kaporit', desc: 'Pembelian Pipa PVC 2 Inch, Lem & Kaporit Penjernih', amount: 215000, ref: 'OPS-PAM-02' },
          ],
          data: {
            pamsimas_config: {
              chairman_name: 'H. Dedi Mulyana',
              treasurer_name: 'Ibu Rina Kartika',
              due_day: 20,
              late_fee: 5000,
              wa_footer: 'Terima kasih telah membayar iuran air bersih tepat waktu demi kelancaran operasional pompa desa.',
            },
            pamsimas_tariffs: [
              { id: 'trf-rt', code: 'RT', name: 'Rumah Tangga', admin_fee: 5000, tier1_max: 10, tier1_rate: 2000, tier2_max: 20, tier2_rate: 2500, tier3_rate: 3500 },
              { id: 'trf-sos', code: 'SOS', name: 'Sosial / Masjid / Sekolah', admin_fee: 0, tier1_max: 15, tier1_rate: 1000, tier2_max: 30, tier2_rate: 1500, tier3_rate: 2000 },
              { id: 'trf-nia', code: 'NIA', name: 'Niaga / Warung / Usaha', admin_fee: 10000, tier1_max: 10, tier1_rate: 2500, tier2_max: 20, tier2_rate: 3000, tier3_rate: 4000 },
            ],
            pamsimas_customers: [
              { id: 'sr-1', sr_no: 'SR-001', full_name: 'Bpk. H. Suparman', block: 'Dusun 1 - RT 01', phone_wa: '6281234564001', tariff_code: 'RT', last_meter: 148, status: 'Aktif' },
              { id: 'sr-2', sr_no: 'SR-002', full_name: 'Ibu Hj. Yati Rohayati', block: 'Dusun 1 - RT 01', phone_wa: '6281234564002', tariff_code: 'RT', last_meter: 94, status: 'Aktif' },
              { id: 'sr-3', sr_no: 'SR-003', full_name: 'Bpk. Ujang Sutarman', block: 'Dusun 1 - RT 02', phone_wa: '6281234564003', tariff_code: 'RT', last_meter: 215, status: 'Aktif' },
              { id: 'sr-4', sr_no: 'SR-004', full_name: 'Masjid Jami Al-Falah', block: 'Dusun 2 - RT 03', phone_wa: '6281234564004', tariff_code: 'SOS', last_meter: 320, status: 'Aktif' },
              { id: 'sr-5', sr_no: 'SR-005', full_name: 'Warung Makan Sunda Kang Asep', block: 'Dusun 2 - RT 04', phone_wa: '6281234564005', tariff_code: 'NIA', last_meter: 412, status: 'Aktif' },
              { id: 'sr-6', sr_no: 'SR-006', full_name: 'Bpk. Hendra Kurniawan', block: 'Dusun 2 - RT 04', phone_wa: '6281234564006', tariff_code: 'RT', last_meter: 162, status: 'Aktif' },
            ],
            pamsimas_readings: [
              { id: 'rd-1', bill_no: 'PAM-2026-001', period: m, customer_id: 'sr-1', sr_no: 'SR-001', customer_name: 'Bpk. H. Suparman', block: 'Dusun 1 - RT 01', tariff_code: 'RT', prev_meter: 130, curr_meter: 148, usage_m3: 18, usage_cost: 40000, admin_fee: 5000, late_fee: 0, total: 45000, status: 'Lunas', read_date: d6, paid_date: d4, method: 'QRIS Dinamis 0%', officer: 'Kang Tatang' },
              { id: 'rd-2', bill_no: 'PAM-2026-002', period: m, customer_id: 'sr-2', sr_no: 'SR-002', customer_name: 'Ibu Hj. Yati Rohayati', block: 'Dusun 1 - RT 01', tariff_code: 'RT', prev_meter: 82, curr_meter: 94, usage_m3: 12, usage_cost: 25000, admin_fee: 5000, late_fee: 0, total: 30000, status: 'Lunas', read_date: d6, paid_date: d2, method: 'Tunai Loket', officer: 'Kang Tatang' },
              { id: 'rd-3', bill_no: 'PAM-2026-003', period: m, customer_id: 'sr-3', sr_no: 'SR-003', customer_name: 'Bpk. Ujang Sutarman', block: 'Dusun 1 - RT 02', tariff_code: 'RT', prev_meter: 192, curr_meter: 215, usage_m3: 23, usage_cost: 55500, admin_fee: 5000, late_fee: 0, total: 60500, status: 'Belum Lunas', read_date: d4, paid_date: '', method: '', officer: 'Kang Tatang' },
              { id: 'rd-4', bill_no: 'PAM-2026-004', period: m, customer_id: 'sr-4', sr_no: 'SR-004', customer_name: 'Masjid Jami Al-Falah', block: 'Dusun 2 - RT 03', tariff_code: 'SOS', prev_meter: 295, curr_meter: 320, usage_m3: 25, usage_cost: 30000, admin_fee: 0, late_fee: 0, total: 30000, status: 'Belum Lunas', read_date: d4, paid_date: '', method: '', officer: 'Kang Tatang' },
              { id: 'rd-5', bill_no: 'PAM-2026-005', period: m, customer_id: 'sr-5', sr_no: 'SR-005', customer_name: 'Warung Makan Sunda Kang Asep', block: 'Dusun 2 - RT 04', tariff_code: 'NIA', prev_meter: 384, curr_meter: 412, usage_m3: 28, usage_cost: 87000, admin_fee: 10000, late_fee: 0, total: 97000, status: 'Lunas', read_date: d2, paid_date: d1, method: 'QRIS Dinamis 0%', officer: 'Kang Tatang' },
              { id: 'rd-6', bill_no: 'PAM-2026-006', period: m, customer_id: 'sr-6', sr_no: 'SR-006', customer_name: 'Bpk. Hendra Kurniawan', block: 'Dusun 2 - RT 04', tariff_code: 'RT', prev_meter: 147, curr_meter: 162, usage_m3: 15, usage_cost: 32500, admin_fee: 5000, late_fee: 5000, total: 42500, status: 'Belum Lunas', read_date: d2, paid_date: '', method: '', officer: 'Kang Tatang' },
            ],
          },
        },
        /* ---------------- TENANT 31: AGEN BRILINK BERKAH JAYA ---------------- */
        {
          id: 'tenant-brilink-berkah-jaya',
          name: 'Agen BRILink & Konter Berkah Jaya',
          subdomain: 'brilinkberkah',
          app_type: 'brilink',
          plan: 'Kontribusi Sukarela (1 Bulan)',
          price_monthly: 0,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-28),
          settings: {
            address: 'Jl. Raya Pasar Lama No. 14, Kec. Tambun Selatan, Kab. Bekasi',
            admin_wa: '6281244556602',
            bank_account: 'BRI 0421-01-009812-50-4 a.n. Agen BRILink Berkah Jaya',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Setiap Hari: 07:00 – 21:30 WIB (Tarik Tunai, Transfer & PPOB)',
            public_bio: 'Agen Resmi BRILink & Konter Pulsa Berkah Jaya — Layanan Tarik Tunai, Transfer Semua Bank, Top-Up E-Wallet, Token PLN & BPJS cepat aman.',
            public_page_enabled: true,
            footer_note: 'Simpan struk ini sebagai bukti transaksi sah — Agen BRILink Berkah Jaya.',
          },
          cashflow: [
            { id: 'cf-bri-1', date: d1, type: 'in', category: 'Laba Biaya Admin Loket', desc: 'Rekap Laba Bersih Admin BRILink & PPOB Kemarin', amount: 245000, ref: 'SHIFT-KEMARIN' },
            { id: 'cf-bri-2', date: d0, type: 'in', category: 'Laba Biaya Admin Loket', desc: 'Laba Admin Tarik Tunai & Transfer Hari Ini', amount: 41500, ref: 'BRI-HARI-INI' },
            { id: 'cf-bri-3', date: d0, type: 'out', category: 'Operasional Konter', desc: 'Pembelian 5 Roll Kertas Thermal 58mm & Listrik Konter', amount: 75000, ref: 'OPS-BRI-01' },
          ],
          data: {
            brilink_config: {
              agent_code: 'BRL-3216-88412',
              owner_name: 'H. Rudi Hartono',
              cashier_name: 'Siti Nurhaliza',
              shift_open_cash: 15000000,
              wa_footer: 'Terima kasih telah bertransaksi di Agen BRILink Berkah Jaya.',
            },
            brilink_wallets: [
              { id: 'w-tunai', name: 'Laci Uang Tunai', type: 'Tunai', account_no: 'Laci Kasir Utama', balance: 14250000 },
              { id: 'w-bri', name: 'Rekening EDC BRI', type: 'Bank', account_no: '0421-01-009812-50-4', balance: 28650000 },
              { id: 'w-bca', name: 'Rekening BCA Bisnis', type: 'Bank', account_no: '8820-7712-90', balance: 9400000 },
              { id: 'w-mandiri', name: 'Livin Mandiri', type: 'Bank', account_no: '133-00-1882910-4', balance: 5150000 },
              { id: 'w-ewallet', name: 'Saldo DANA / GoPay / OVO', type: 'E-Wallet', account_no: '081244556602', balance: 3280000 },
              { id: 'w-pulsa', name: 'Server Pulsa & PPOB', type: 'PPOB', account_no: 'ID-SRV-9921', balance: 2450000 },
            ],
            brilink_fee_rules: [
              { id: 'fr-1', label: 'Rp 10.000 – Rp 500.000', min_amount: 10000, max_amount: 500000, customer_fee: 5000, bank_cost: 1500 },
              { id: 'fr-2', label: 'Rp 500.001 – Rp 2.000.000', min_amount: 500001, max_amount: 2000000, customer_fee: 10000, bank_cost: 2500 },
              { id: 'fr-3', label: 'Rp 2.000.001 – Rp 5.000.000', min_amount: 2000001, max_amount: 5000000, customer_fee: 15000, bank_cost: 3000 },
              { id: 'fr-4', label: 'Rp 5.000.001 – Rp 10.000.000', min_amount: 5000001, max_amount: 10000000, customer_fee: 20000, bank_cost: 3000 },
              { id: 'fr-5', label: 'Di atas Rp 10.000.000', min_amount: 10000001, max_amount: 100000000, customer_fee: 25000, bank_cost: 3000 },
            ],
            brilink_transactions: [
              { id: 'bt-1', ref_no: 'BRL-2026-0001', trans_date: d0, time: '08:15', service_type: 'Tarik Tunai', customer_name: 'Bpk. Wahyu Pratama', target_info: 'Kartu BRI ****4421', wallet_id: 'w-bri', nominal: 1500000, customer_fee: 10000, bank_cost: 2500, net_profit: 7500, cash_delta: -1490000, wallet_delta: 1497500, phone_wa: '6281234565001' },
              { id: 'bt-2', ref_no: 'BRL-2026-0002', trans_date: d0, time: '09:02', service_type: 'Transfer Bank', customer_name: 'Ibu Dewi Sartika', target_info: 'BCA 5210-8812-33 a.n. Rian', wallet_id: 'w-bca', nominal: 2500000, customer_fee: 15000, bank_cost: 2500, net_profit: 12500, cash_delta: 2515000, wallet_delta: -2502500, phone_wa: '6281234565002' },
              { id: 'bt-3', ref_no: 'BRL-2026-0003', trans_date: d0, time: '10:25', service_type: 'Top-Up E-Wallet', customer_name: 'Sdr. Dimas Anggara', target_info: 'DANA 0857-8821-9011', wallet_id: 'w-ewallet', nominal: 300000, customer_fee: 5000, bank_cost: 1000, net_profit: 4000, cash_delta: 305000, wallet_delta: -301000, phone_wa: '6281234565003' },
              { id: 'bt-4', ref_no: 'BRL-2026-0004', trans_date: d0, time: '11:10', service_type: 'Pulsa / Token PLN', customer_name: 'Ibu Marni', target_info: 'Token PLN 1422-8810-991 (100rb)', wallet_id: 'w-pulsa', nominal: 100000, customer_fee: 3500, bank_cost: 1000, net_profit: 2500, cash_delta: 103500, wallet_delta: -101000, phone_wa: '6281234565004' },
              { id: 'bt-5', ref_no: 'BRL-2026-0005', trans_date: d1, time: '15:40', service_type: 'Setor Tunai', customer_name: 'Toko Kelontong Jaya', target_info: 'BRI 0421-01-012233-50-1', wallet_id: 'w-bri', nominal: 4000000, customer_fee: 15000, bank_cost: 2000, net_profit: 13000, cash_delta: 4015000, wallet_delta: -4002000, phone_wa: '6281234565005' },
            ],
            brilink_transfers: [
              { id: 'btr-1', trans_date: d1, from_wallet_id: 'w-tunai', to_wallet_id: 'w-bri', amount: 5000000, note: 'Setor Tunai ke Teller BRI (Balancing Kas Sore)' },
            ],
          },
        },
        /* ---------------- TENANT 32: BANK SAMPAH HIJAU LESTARI RW 05 ---------------- */
        {
          id: 'tenant-banksampah-hijau-lestari',
          name: 'Bank Sampah Hijau Lestari RW 05',
          subdomain: 'banksampahhijau',
          app_type: 'banksampah',
          plan: 'Kontribusi Sukarela (1 Bulan)',
          price_monthly: 0,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-26),
          settings: {
            address: 'Balai Warga RW 05 Kel. Jatimakmur, Pondok Gede, Bekasi',
            admin_wa: '6281244556603',
            bank_account: 'Bank Mandiri 167-00-0441289-1 a.n. Bank Sampah Hijau Lestari',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Sabtu & Minggu: 08:00 – 12:00 WIB (Jadwal Timbang Rutin)',
            public_bio: 'Bank Sampah Unit (BSU) Hijau Lestari RW 05 — Ubah sampah terpilah menjadi tabungan emas, sembako & lingkungan bersih bebas sampah.',
            public_page_enabled: true,
            footer_note: 'Pilah Sampah dari Rumah, Menabung untuk Masa Depan — BSU Hijau Lestari.',
          },
          cashflow: [
            { id: 'cf-bs-1', date: d4, type: 'in', category: 'Penjualan Pengepul / BSI', desc: 'Jual Stok Kardus 85 kg & Plastik PET 40 kg ke BSI Kota', amount: 525000, ref: 'JUAL-BS-001' },
            { id: 'cf-bs-2', date: d2, type: 'out', category: 'Pencairan Tabungan Nasabah', desc: 'Tarik Tunai Tabungan — Ibu Hj. Rahmawati (BSU-0001)', amount: 150000, ref: 'TRK-2026-001' },
            { id: 'cf-bs-3', date: d1, type: 'out', category: 'Operasional BSU', desc: 'Pembelian Karung Goni 50 Pcs & Sarung Tangan', amount: 85000, ref: 'OPS-BS-01' },
          ],
          data: {
            bs_config: {
              director_name: 'Ibu Hj. Sri Wahyuni',
              sk_dlh: 'SK BSU DLH No. 045/BSU-RW05/2026',
              unit_label: 'kg',
              wa_footer: 'Terima kasih telah memilah sampah dari rumah. Saldo tabungan Anda terus bertambah!',
            },
            bs_categories: [
              { id: 'cat-pet', code: 'PL-PET', name: 'Botol Plastik PET Bersih', unit: 'kg', buy_price: 4500, sell_price: 6000, stock_kg: 38.5 },
              { id: 'cat-kds', code: 'KR-KDS', name: 'Kardus / Karton Kering', unit: 'kg', buy_price: 2200, sell_price: 3000, stock_kg: 64.0 },
              { id: 'cat-besi', code: 'LG-BSI', name: 'Besi Tua & Kaleng', unit: 'kg', buy_price: 5500, sell_price: 7200, stock_kg: 22.0 },
              { id: 'cat-jel', code: 'MN-JEL', name: 'Minyak Jelantah', unit: 'liter', buy_price: 6000, sell_price: 8000, stock_kg: 18.5 },
              { id: 'cat-krt', code: 'KR-HVS', name: 'Kertas Buku / HVS Putih', unit: 'kg', buy_price: 2800, sell_price: 3800, stock_kg: 29.0 },
              { id: 'cat-alu', code: 'LG-ALU', name: 'Aluminium Kaleng Minuman', unit: 'kg', buy_price: 14000, sell_price: 17500, stock_kg: 9.5 },
            ],
            bs_members: [
              { id: 'bsm-1', account_no: 'BSU-0001', full_name: 'Ibu Hj. Rahmawati', rt_rw: 'RT 01 / RW 05', phone_wa: '6281234566001', balance: 284500, total_kg: 76.5, join_date: d12 },
              { id: 'bsm-2', account_no: 'BSU-0002', full_name: 'Ibu Nurul Hidayah', rt_rw: 'RT 02 / RW 05', phone_wa: '6281234566002', balance: 196000, total_kg: 52.0, join_date: d12 },
              { id: 'bsm-3', account_no: 'BSU-0003', full_name: 'Bpk. Bambang Sutrisno', rt_rw: 'RT 03 / RW 05', phone_wa: '6281234566003', balance: 142500, total_kg: 39.5, join_date: d9 },
              { id: 'bsm-4', account_no: 'BSU-0004', full_name: 'Ibu Yuniarti', rt_rw: 'RT 04 / RW 05', phone_wa: '6281234566004', balance: 318000, total_kg: 84.0, join_date: d6 },
            ],
            bs_deposits: [
              { id: 'dep-1', receipt_no: 'TMB-2026-001', trans_date: d4, member_id: 'bsm-1', account_no: 'BSU-0001', member_name: 'Ibu Hj. Rahmawati', items: [{ cat_id: 'cat-pet', name: 'Botol Plastik PET Bersih', weight: 6.5, price: 4500, subtotal: 29250 }, { cat_id: 'cat-kds', name: 'Kardus / Karton Kering', weight: 12.0, price: 2200, subtotal: 26400 }], total_kg: 18.5, total_amount: 55650 },
              { id: 'dep-2', receipt_no: 'TMB-2026-002', trans_date: d2, member_id: 'bsm-2', account_no: 'BSU-0002', member_name: 'Ibu Nurul Hidayah', items: [{ cat_id: 'cat-jel', name: 'Minyak Jelantah', weight: 4.5, price: 6000, subtotal: 27000 }, { cat_id: 'cat-besi', name: 'Besi Tua & Kaleng', weight: 5.0, price: 5500, subtotal: 27500 }], total_kg: 9.5, total_amount: 54500 },
              { id: 'dep-3', receipt_no: 'TMB-2026-003', trans_date: d0, member_id: 'bsm-4', account_no: 'BSU-0004', member_name: 'Ibu Yuniarti', items: [{ cat_id: 'cat-alu', name: 'Aluminium Kaleng Minuman', weight: 3.5, price: 14000, subtotal: 49000 }, { cat_id: 'cat-krt', name: 'Kertas Buku / HVS Putih', weight: 8.0, price: 2800, subtotal: 22400 }], total_kg: 11.5, total_amount: 71400 },
            ],
            bs_withdrawals: [
              { id: 'wd-1', receipt_no: 'TRK-2026-001', trans_date: d2, member_id: 'bsm-1', account_no: 'BSU-0001', member_name: 'Ibu Hj. Rahmawati', type: 'Tarik Tunai', amount: 150000, note: 'Pencairan tabungan bulanan' },
              { id: 'wd-2', receipt_no: 'TRK-2026-002', trans_date: d1, member_id: 'bsm-3', account_no: 'BSU-0003', member_name: 'Bpk. Bambang Sutrisno', type: 'Tukar Sembako', amount: 75000, note: 'Tukar Beras 5kg Premium' },
            ],
            bs_sales: [
              { id: 'sal-1', sale_no: 'JUAL-BS-001', trans_date: d4, buyer_name: 'Bank Sampah Induk (BSI) Patriot', cat_id: 'cat-kds', cat_name: 'Kardus / Karton Kering', weight_kg: 85, sell_price: 3000, buy_cost: 2200, revenue: 255000, profit: 68000 },
              { id: 'sal-2', sale_no: 'JUAL-BS-002', trans_date: d4, buyer_name: 'Pengepul CV Daur Ulang Jaya', cat_id: 'cat-pet', cat_name: 'Botol Plastik PET Bersih', weight_kg: 45, sell_price: 6000, buy_cost: 4500, revenue: 270000, profit: 67500 },
            ],
          },
        },
        /* ---------------- TENANT 33: DAPUR NUSANTARA CATERING & BAKERY PO ---------------- */
        {
          id: 'tenant-catering-dapur-nusantara',
          name: 'Dapur Nusantara Catering & Bakery PO',
          subdomain: 'dapurnusantara',
          app_type: 'catering',
          plan: 'Kontribusi Sukarela (1 Bulan)',
          price_monthly: 0,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-25),
          settings: {
            address: 'Jl. Melati Raya Blok C4 No. 12, Depok, Jawa Barat',
            admin_wa: '6281244556604',
            bank_account: 'BCA 5460-2211-88 a.n. Dapur Nusantara Catering',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Setiap Hari: 05:00 – 20:00 WIB (Menerima PO Nasi Box, Tumpeng & Snack Box)',
            public_bio: 'Dapur Nusantara Catering & Bakery — Spesialis Nasi Box Kantoran, Aqiqah, Tumpeng, Snack Box & Dapur MBG higienis, tepat waktu & halal.',
            public_page_enabled: true,
            footer_note: 'Halal, Higienis & Tepat Waktu — Dapur Nusantara Catering.',
          },
          cashflow: [
            { id: 'cf-cat-1', date: d2, type: 'in', category: 'DP / Pelunasan PO Catering', desc: 'DP 50% PO-2026-001 (Dinas Pendidikan — 120 Nasi Box)', amount: 1800000, ref: 'PO-2026-001' },
            { id: 'cf-cat-2', date: d1, type: 'in', category: 'DP / Pelunasan PO Catering', desc: 'Lunas PO-2026-002 (Ibu Ratna — 80 Snack Box & 2 Tumpeng)', amount: 2250000, ref: 'PO-2026-002' },
            { id: 'cf-cat-3', date: d0, type: 'out', category: 'Belanja Bahan Pasar', desc: 'Belanja Ayam Kampung, Beras Pandan Wangi, Sayur & Mika Box', amount: 1650000, ref: 'BLJ-CAT-01' },
          ],
          data: {
            cat_config: {
              kitchen_lead: 'Chef Ibu Hj. Ratih Wulandari',
              default_dp_pct: 50,
              wa_footer: 'Pesanan PO Anda telah tercatat di jadwal dapur kami. Mohon konfirmasi jika ada perubahan jam kirim.',
            },
            cat_menus: [
              {
                id: 'mn-1',
                name: 'Nasi Box Ayam Bakar Madu Komplit',
                category: 'Nasi Box',
                price: 30000,
                hpp: 17500,
                ingredients: [
                  { name: 'Beras Pandan Wangi', qty: 0.15, unit: 'kg', cost: 2400 },
                  { name: 'Ayam Potong 4', qty: 0.25, unit: 'kg', cost: 9500 },
                  { name: 'Tempe & Tahu Bacem', qty: 1, unit: 'porsi', cost: 2000 },
                  { name: 'Lalapan & Sambal Terasi', qty: 1, unit: 'porsi', cost: 1600 },
                  { name: 'Box Mika + Sendok Tisu', qty: 1, unit: 'pcs', cost: 2000 },
                ],
              },
              {
                id: 'mn-2',
                name: 'Nasi Box Rendang Daging Sapi',
                category: 'Nasi Box',
                price: 42000,
                hpp: 25500,
                ingredients: [
                  { name: 'Beras Pandan Wangi', qty: 0.15, unit: 'kg', cost: 2400 },
                  { name: 'Daging Sapi Rendang', qty: 0.12, unit: 'kg', cost: 16800 },
                  { name: 'Telur Balado & Daun Singkong', qty: 1, unit: 'porsi', cost: 4300 },
                  { name: 'Box Mika + Sendok Tisu', qty: 1, unit: 'pcs', cost: 2000 },
                ],
              },
              {
                id: 'mn-3',
                name: 'Snack Box Premium (3 Kue + Air)',
                category: 'Bakery / Snack Box',
                price: 15000,
                hpp: 8500,
                ingredients: [
                  { name: 'Risol Mayo Smoked Beef', qty: 1, unit: 'pcs', cost: 2800 },
                  { name: 'Lemper Ayam Bakar', qty: 1, unit: 'pcs', cost: 2500 },
                  { name: 'Brownies Fudgy Mini', qty: 1, unit: 'pcs', cost: 2200 },
                  { name: 'Dus Snack + Air Mineral', qty: 1, unit: 'pcs', cost: 1000 },
                ],
              },
              {
                id: 'mn-4',
                name: 'Tumpeng Tampah 20 Porsi Spesial',
                category: 'Tumpeng',
                price: 550000,
                hpp: 320000,
                ingredients: [
                  { name: 'Beras Kuning & Santan', qty: 3, unit: 'kg', cost: 60000 },
                  { name: 'Ayam Goreng Serundeng', qty: 2.5, unit: 'kg', cost: 95000 },
                  { name: 'Perkedel, Orek Tempe, Urap & Telur', qty: 20, unit: 'porsi', cost: 120000 },
                  { name: 'Tampah Bambu + Hiasan Daun Pisang', qty: 1, unit: 'pcs', cost: 45000 },
                ],
              },
            ],
            cat_orders: [
              { id: 'po-1', po_no: 'PO-2026-001', delivery_date: d0, delivery_time: '11:00', customer_name: 'Dinas Pendidikan Kota Depok', phone_wa: '6281234567001', address: 'Gedung Balai Kota Lt. 3, Margonda', menu_id: 'mn-1', menu_name: 'Nasi Box Ayam Bakar Madu Komplit', qty: 120, unit_price: 30000, total: 3600000, dp_paid: 1800000, status: 'Dimasak', notes: 'Sambal dipisah plastik kecil, 10 box tanpa pedas' },
              { id: 'po-2', po_no: 'PO-2026-002', delivery_date: d0, delivery_time: '09:00', customer_name: 'Ibu Ratna Dewi (Syukuran)', phone_wa: '6281234567002', address: 'Perum Pesona Khayangan Blok D7', menu_id: 'mn-3', menu_name: 'Snack Box Premium (3 Kue + Air)', qty: 80, unit_price: 15000, total: 1200000, dp_paid: 1200000, status: 'Dikirim', notes: 'Tempel stiker ucapan tasyakuran di tutup box' },
              { id: 'po-3', po_no: 'PO-2026-003', delivery_date: offsetDateISO(1), delivery_time: '11:30', customer_name: 'PT Sinar Pratama Mandiri', phone_wa: '6281234567003', address: 'Jl. Juanda No. 88 Depok', menu_id: 'mn-2', menu_name: 'Nasi Box Rendang Daging Sapi', qty: 65, unit_price: 42000, total: 2730000, dp_paid: 1500000, status: 'Belanja', notes: 'Kirim tepat sebelum jam makan siang rapat direksi' },
              { id: 'po-4', po_no: 'PO-2026-004', delivery_date: offsetDateISO(1), delivery_time: '16:00', customer_name: 'Klinik Utama Sehat', phone_wa: '6281234567004', address: 'Jl. Arif Rahman Hakim No. 40', menu_id: 'mn-4', menu_name: 'Tumpeng Tampah 20 Porsi Spesial', qty: 2, unit_price: 550000, total: 1100000, dp_paid: 550000, status: 'PO Diterima', notes: 'Grand Opening cabang baru, kirim dengan mobil box' },
            ],
          },
        },
        /* ---------------- TENANT 34: CV KARYA BANGUN KONSTRUKSI (KONTRAKTOR & RAB) ---------------- */
        {
          id: 'tenant-kontraktor-karya-bangun',
          name: 'CV Karya Bangun Konstruksi',
          subdomain: 'karyabangun',
          app_type: 'kontraktor',
          plan: 'Kontribusi Sukarela (1 Bulan)',
          price_monthly: 0,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-24),
          settings: {
            address: 'Ruko Graha Niaga Blok B-09, Cibubur, Jakarta Timur',
            admin_wa: '6281244556605',
            bank_account: 'Mandiri 129-00-8812099-5 a.n. CV Karya Bangun Konstruksi',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin – Sabtu: 08:00 – 17:00 WIB (Survei Lokasi & RAB Gratis)',
            public_bio: 'CV Karya Bangun Konstruksi — Jasa Bangun Rumah, Renovasi Ruko & Interior dengan kontrol RAB transparan dan tim tukang berpengalaman.',
            public_page_enabled: true,
            footer_note: 'Membangun dengan Presisi & Amanah — CV Karya Bangun Konstruksi.',
          },
          cashflow: [
            { id: 'cf-knt-1', date: d9, type: 'in', category: 'Termin Proyek Klien', desc: 'DP 30% Proyek Renovasi Rumah 2 Lantai Bpk. Hendro', amount: 75000000, ref: 'INV-PRJ-001' },
            { id: 'cf-knt-2', date: d4, type: 'in', category: 'Termin Proyek Klien', desc: 'Termin 1 (40%) Proyek Renovasi Rumah Bpk. Hendro', amount: 100000000, ref: 'INV-PRJ-002' },
            { id: 'cf-knt-3', date: d6, type: 'out', category: 'Belanja Material Proyek', desc: 'TB Sumber Makmur — Semen 80 Sak, Besi 10mm & Hebel', amount: 28500000, ref: 'MAT-001' },
            { id: 'cf-knt-4', date: d2, type: 'out', category: 'Upah Mingguan Tukang', desc: 'Bayaran Mingguan 4 Tukang & Kenek (Potong Kasbon)', amount: 4650000, ref: 'UPH-001' },
          ],
          data: {
            knt_config: {
              director_name: 'Ir. Bagus Prasetyo',
              company_npwp: '84.221.904.3-009.000',
              wa_footer: 'Terima kasih atas kepercayaan Anda membangun bersama CV Karya Bangun Konstruksi.',
            },
            knt_projects: [
              { id: 'prj-1', code: 'PRJ-2026-01', name: 'Renovasi Rumah 2 Lantai Bpk. Hendro', client_name: 'Bpk. Hendro Wibowo', client_wa: '6281234568001', location: 'Cibubur Country Blok F12', contract_value: 250000000, rab_budget: 205000000, progress_pct: 65, status: 'Berjalan', start_date: d12 },
              { id: 'prj-2', code: 'PRJ-2026-02', name: 'Interior & Kanopi Cafe Kopi Senja', client_name: 'Ibu Nadia Putri', client_wa: '6281234568002', location: 'Jl. Alternatif Cibubur No. 22', contract_value: 85000000, rab_budget: 66000000, progress_pct: 40, status: 'Berjalan', start_date: d6 },
            ],
            knt_termins: [
              { id: 'trm-1', inv_no: 'INV-PRJ-001', project_id: 'prj-1', title: 'DP 30% Mobilisasi & Bongkaran', amount: 75000000, due_date: d9, status: 'Lunas', paid_date: d9 },
              { id: 'trm-2', inv_no: 'INV-PRJ-002', project_id: 'prj-1', title: 'Termin 1 (40%) Dak Lantai 2 & Bata', amount: 100000000, due_date: d4, status: 'Lunas', paid_date: d4 },
              { id: 'trm-3', inv_no: 'INV-PRJ-003', project_id: 'prj-1', title: 'Termin 2 (25%) Finishing Keramik & Cat', amount: 62500000, due_date: offsetDateISO(10), status: 'Belum Lunas', paid_date: '' },
              { id: 'trm-4', inv_no: 'INV-PRJ-004', project_id: 'prj-2', title: 'DP 50% Interior & Besi Hollow Kanopi', amount: 42500000, due_date: d2, status: 'Belum Lunas', paid_date: '' },
            ],
            knt_expenses: [
              { id: 'exp-1', ref_no: 'MAT-001', project_id: 'prj-1', trans_date: d6, category: 'Material Bangunan', vendor: 'TB Sumber Makmur', desc: 'Semen Tiga Roda 80 Sak, Besi Beton 10mm & Pasir Bangka', amount: 28500000 },
              { id: 'exp-2', ref_no: 'MAT-002', project_id: 'prj-1', trans_date: d4, category: 'Material Finishing', vendor: 'Depo Bangunan Cibubur', desc: 'Granit 60x60 75 Dus, Lem Keramik & Pipa PVC', amount: 19200000 },
              { id: 'exp-3', ref_no: 'SUB-001', project_id: 'prj-1', trans_date: d2, category: 'Subkon / Borongan', vendor: 'Bengkel Las Baja Ringan Jaya', desc: 'Borongan Rangka Atap Baja Ringan + Genteng Metal', amount: 16500000 },
              { id: 'exp-4', ref_no: 'MAT-003', project_id: 'prj-2', trans_date: d1, category: 'Material Interior', vendor: 'Gudang Plywood & HPL Nusantara', desc: 'Multiplek 18mm 20 Lembar, HPL Taco & Besi Hollow 4x8', amount: 14800000 },
            ],
            knt_workers: [
              { id: 'wk-1', name: 'Pak Slamet (Kepala Tukang)', role: 'Kepala Tukang', project_id: 'prj-1', daily_rate: 185000, days_worked: 6, overtime_pay: 100000, kasbon: 250000, phone_wa: '6281234568101' },
              { id: 'wk-2', name: 'Mas Agus (Tukang Batu/Keramik)', role: 'Tukang', project_id: 'prj-1', daily_rate: 165000, days_worked: 6, overtime_pay: 50000, kasbon: 200000, phone_wa: '6281234568102' },
              { id: 'wk-3', name: 'Mas Dodi (Kenek / Helper)', role: 'Kenek', project_id: 'prj-1', daily_rate: 125000, days_worked: 5.5, overtime_pay: 0, kasbon: 150000, phone_wa: '6281234568103' },
              { id: 'wk-4', name: 'Pak Tarno (Tukang Las & Kayu)', role: 'Tukang', project_id: 'prj-2', daily_rate: 175000, days_worked: 5, overtime_pay: 75000, kasbon: 100000, phone_wa: '6281234568104' },
            ],
            knt_payrolls: [
              { id: 'pay-1', slip_no: 'UPH-2026-001', pay_date: d6, worker_id: 'wk-1', worker_name: 'Pak Slamet (Kepala Tukang)', project_id: 'prj-1', days_worked: 6, gross_pay: 1110000, kasbon_deduct: 200000, net_pay: 910000 },
            ],
          },
        },
        /* ---------------- TENANT 35: DEPOT AIR RO TIRTA SEGAR & PANGKALAN GAS ---------------- */
        {
          id: 'tenant-galongas-tirta-segar',
          name: 'Depot Air RO Tirta Segar & Pangkalan Gas',
          subdomain: 'tirtasegar',
          app_type: 'galongas',
          plan: 'Kontribusi Sukarela (1 Bulan)',
          price_monthly: 0,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-22),
          settings: {
            address: 'Jl. Raya Meruyung No. 55, Limo, Kota Depok',
            admin_wa: '6281244556606',
            bank_account: 'BRI 1120-01-004511-53-9 a.n. Depot Tirta Segar',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Setiap Hari: 06:30 – 21:00 WIB (Antar Gratis Radius 3 Km)',
            public_bio: 'Depot Air Minum RO & Bio Energi Tirta Segar + Pangkalan Gas LPG 3kg/12kg — Antar cepat 15 menit, promo kupon 10x isi gratis 1x.',
            public_page_enabled: true,
            footer_note: 'Kumpulkan 10x isi ulang galon dapatkan GRATIS 1x isi! — Depot Tirta Segar.',
          },
          cashflow: [
            { id: 'cf-gg-1', date: d1, type: 'in', category: 'Penjualan Galon & Gas', desc: 'Omzet Harian Depot Air RO & Gas LPG Kemarin', amount: 1185000, ref: 'GG-KEMARIN' },
            { id: 'cf-gg-2', date: d0, type: 'in', category: 'Penjualan Galon & Gas', desc: 'Penjualan Air RO, Galon Merek & LPG 3kg Hari Ini', amount: 318000, ref: 'GG-HARI-INI' },
            { id: 'cf-gg-3', date: d1, type: 'out', category: 'Restok Gas & Tisu Tutup', desc: 'Tebus 40 Tabung LPG 3kg Agen Pertamina & Tutup Segel Galon', amount: 680000, ref: 'STK-GG-01' },
          ],
          data: {
            gg_config: {
              loyalty_target: 10,
              courier_default: 'Bang Jaka',
              wa_footer: 'Terima kasih sudah berlangganan di Depot Tirta Segar! Jangan lupa kumpulkan 10x isi untuk GRATIS 1x.',
            },
            gg_products: [
              { id: 'ggp-1', name: 'Air Isi Ulang RO Premium (19L)', container_type: 'Galon', price_retail: 7000, price_warung: 5500, cost: 2000, stock_full: 85, stock_empty: 32, counts_loyalty: true },
              { id: 'ggp-2', name: 'Galon Air Mineral Bermerek (Isi)', container_type: 'Galon', price_retail: 21000, price_warung: 19500, cost: 17000, stock_full: 42, stock_empty: 18, counts_loyalty: true },
              { id: 'ggp-3', name: 'Gas LPG 3 Kg Melon (Subsidi)', container_type: 'Tabung LPG 3kg', price_retail: 22000, price_warung: 19500, cost: 16500, stock_full: 36, stock_empty: 24, counts_loyalty: false },
              { id: 'ggp-4', name: 'Bright Gas 12 Kg Pink', container_type: 'Tabung LPG 12kg', price_retail: 205000, price_warung: 195000, cost: 182000, stock_full: 12, stock_empty: 8, counts_loyalty: false },
              { id: 'ggp-5', name: 'Es Kristal Higienis (5 Kg)', container_type: 'Non-Wadah', price_retail: 10000, price_warung: 8000, cost: 5000, stock_full: 28, stock_empty: 0, counts_loyalty: false },
            ],
            gg_customers: [
              { id: 'ggc-1', name: 'Ibu Maya Sari', customer_type: 'Rumah Tangga', address: 'Perum Meruyung Indah Blok A4', phone_wa: '6281234569001', loyalty_stamps: 10, borrowed_galon: 2, borrowed_lpg3: 0, borrowed_lpg12: 0, debt: 0 },
              { id: 'ggc-2', name: 'Warung Sembako Bu Yanti', customer_type: 'Warung / Grosir', address: 'Jl. Raya Meruyung Gg. Melati', phone_wa: '6281234569002', loyalty_stamps: 6, borrowed_galon: 4, borrowed_lpg3: 3, borrowed_lpg12: 0, debt: 117000 },
              { id: 'ggc-3', name: 'Klinik Pratama Harapan', customer_type: 'Kantor / Usaha', address: 'Jl. Limo Raya No. 12', phone_wa: '6281234569003', loyalty_stamps: 8, borrowed_galon: 3, borrowed_lpg3: 0, borrowed_lpg12: 0, debt: 0 },
              { id: 'ggc-4', name: 'Warteg Bahari Mas Eko', customer_type: 'Warung / Grosir', address: 'Simpang Meruyung No. 7', phone_wa: '6281234569004', loyalty_stamps: 4, borrowed_galon: 0, borrowed_lpg3: 2, borrowed_lpg12: 1, debt: 0 },
            ],
            gg_orders: [
              { id: 'ggo-1', order_no: 'GG-2026-001', trans_date: d0, time: '08:20', customer_id: 'ggc-1', customer_name: 'Ibu Maya Sari', address: 'Perum Meruyung Indah Blok A4', product_id: 'ggp-1', product_name: 'Air Isi Ulang RO Premium (19L)', qty: 2, unit_price: 7000, total: 14000, is_free_redeem: false, borrow_container: 1, container_type: 'Galon', payment_method: 'QRIS Dinamis 0%', delivery_status: 'Selesai', courier: 'Bang Jaka' },
              { id: 'ggo-2', order_no: 'GG-2026-002', trans_date: d0, time: '09:45', customer_id: 'ggc-2', customer_name: 'Warung Sembako Bu Yanti', address: 'Jl. Raya Meruyung Gg. Melati', product_id: 'ggp-3', product_name: 'Gas LPG 3 Kg Melon (Subsidi)', qty: 6, unit_price: 19500, total: 117000, is_free_redeem: false, borrow_container: 2, container_type: 'Tabung LPG 3kg', payment_method: 'Kasbon Warung', delivery_status: 'Diantar Kurir', courier: 'Bang Jaka' },
              { id: 'ggo-3', order_no: 'GG-2026-003', trans_date: d0, time: '10:30', customer_id: 'ggc-4', customer_name: 'Warteg Bahari Mas Eko', address: 'Simpang Meruyung No. 7', product_id: 'ggp-4', product_name: 'Bright Gas 12 Kg Pink', qty: 1, unit_price: 195000, total: 195000, is_free_redeem: false, borrow_container: 0, container_type: 'Tabung LPG 12kg', payment_method: 'Tunai', delivery_status: 'Menunggu Antar', courier: 'Mas Dani' },
            ],
          },
        },
        /* ---------------- TENANT 36: PT NUSANTARA KARYA MANDIRI (WEB PROFIL PERUSAHAAN) ---------------- */
        {
          id: 'tenant-companyprofile-nusantara',
          name: 'PT Nusantara Karya Mandiri',
          subdomain: 'ptnusantara',
          app_type: 'companyprofile',
          plan: 'Kontribusi Sukarela (1 Bulan)',
          price_monthly: 0,
          expired_date: offsetDateISO(30),
          suspended: false,
          created_at: offsetDateISO(-10),
          settings: {
            address: 'Jl. Jenderal Sudirman Kav. 45, Gedung Graha Nusantara Lt. 8, Jakarta Selatan',
            admin_wa: '6285946000019',
            bank_account: 'Bank Mandiri 124-00-8899123-4 a.n. PT Nusantara Karya Mandiri',
            logo: '',
            qris_static: BUKAS_CONFIG.ownerQrisStatic,
            operating_hours: 'Senin – Jumat, 08:30 – 17:30 WIB',
            public_bio: 'Mitra rancang-bangun gedung komersial, fasilitas industri & rekayasa infrastruktur B2B terpercaya sejak 2012 dengan 5 pilihan template website modern responsive.',
            public_page_enabled: true,
            footer_note: 'PT Nusantara Karya Mandiri — Presisi, Transparan & Tepat Waktu.',
          },
          cashflow: [],
          data: {},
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
     5. API DATA LAYER (Clean In-Memory State synced to MySQL via CloudSync)
     ======================================================================== */
  let MEMORY_FALLBACK_DB = null;
  let DEMO_SANDBOX_TENANTS = null;

  function createEmptyWebAnalytics() {
    return {
      daily: [],
      pages: [],
      regions: [],
      browsers: [],
      recent_visits: [],
      updated_at: new Date().toISOString(),
    };
  }

  function createEmptyProductionDatabase() {
    const template = createSeedDatabase();
    return {
      platform_config: template.platform_config,
      affiliate_settings: template.affiliate_settings,
      affiliates: [],
      affiliate_commissions: [],
      tenants: [],
      standalone_licenses: [],
      web_analytics: createEmptyWebAnalytics(),
    };
  }

  function getDemoSandboxTenants() {
    if (!Array.isArray(DEMO_SANDBOX_TENANTS)) {
      const seed = createSeedDatabase();
      DEMO_SANDBOX_TENANTS = (seed.tenants || []).map((t) => {
        t._isDemoSandbox = true;
        return t;
      });
    }
    return DEMO_SANDBOX_TENANTS;
  }

  // Bersihkan seluruh data localStorage lama agar tidak ada sisa data dummy/transaksi lokal
  function purgeLegacyLocalStorage() {
    try {
      if (typeof localStorage === 'undefined') return;
      const keepKeys = new Set(['mdigi_theme_v1', 'mdigi_sa_wl_ecdsa_vault_v1', 'mdigi_wl_ref']);
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (!k || keepKeys.has(k) || k.startsWith('mdigi_standalone_active_key_')) continue;
        if (k === STORAGE_KEY || /^(bukas_|mdigi_)/i.test(k)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => {
        try {
          localStorage.removeItem(k);
        } catch (e) {}
      });
    } catch (e) {}
  }
  purgeLegacyLocalStorage();

  function safeStorageGet() {
    return null;
  }

  function safeStorageSet() {
    return false;
  }

  const API = {
    _read() {
      if (!MEMORY_FALLBACK_DB || typeof MEMORY_FALLBACK_DB !== 'object') {
        MEMORY_FALLBACK_DB = createEmptyProductionDatabase();
      }
      const parsed = MEMORY_FALLBACK_DB;
      if (!Array.isArray(parsed.tenants)) parsed.tenants = [];
      if (!Array.isArray(parsed.affiliates)) parsed.affiliates = [];
      if (!Array.isArray(parsed.affiliate_commissions)) parsed.affiliate_commissions = [];
      if (!Array.isArray(parsed.standalone_licenses)) parsed.standalone_licenses = [];
      if (!parsed.web_analytics || !Array.isArray(parsed.web_analytics.daily)) {
        parsed.web_analytics = createEmptyWebAnalytics();
      }
      if (!parsed.platform_config) {
        parsed.platform_config = createEmptyProductionDatabase().platform_config;
      }
      return parsed;
    },

    _write(db) {
      MEMORY_FALLBACK_DB = db;
      return db;
    },

    init() {
      purgeLegacyLocalStorage();
      return this._read();
    },

    resetDemo(opts) {
      const prevConfig =
        MEMORY_FALLBACK_DB && MEMORY_FALLBACK_DB.platform_config && typeof MEMORY_FALLBACK_DB.platform_config === 'object'
          ? MEMORY_FALLBACK_DB.platform_config
          : null;
      const prevAffSettings =
        MEMORY_FALLBACK_DB && MEMORY_FALLBACK_DB.affiliate_settings && typeof MEMORY_FALLBACK_DB.affiliate_settings === 'object'
          ? MEMORY_FALLBACK_DB.affiliate_settings
          : null;
      const clean = createEmptyProductionDatabase();
      if (prevConfig) {
        clean.platform_config = Object.assign({}, clean.platform_config, prevConfig);
      }
      if (prevAffSettings) {
        clean.affiliate_settings = Object.assign({}, clean.affiliate_settings, prevAffSettings);
      }
      DEMO_SANDBOX_TENANTS = null;
      purgeLegacyLocalStorage();
      if (opts && opts.skipServerSync && typeof this._writeRaw === 'function') {
        return this._writeRaw(clean);
      }
      return this._write(clean);
    },

    getPlatformConfig() {
      return this._read().platform_config;
    },

    getReleaseNotes() {
      const pc = this.getPlatformConfig();
      const list = Array.isArray(pc && pc.release_notes) && pc.release_notes.length > 0
        ? pc.release_notes
        : BUKAS_CONFIG.defaultReleaseNotes || [];
      return list;
    },

    getLatestVersion() {
      const notes = this.getReleaseNotes();
      if (notes.length > 0 && notes[0] && notes[0].version) return String(notes[0].version);
      const pc = this.getPlatformConfig();
      return (pc && pc.app_version) || BUKAS_CONFIG.appVersion || 'v2.10.0';
    },

    slugifyArticle(input) {
      return String(input || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 120);
    },

    getArticles(includeDrafts) {
      const pc = this.getPlatformConfig();
      const defaults = Array.isArray(BUKAS_CONFIG.defaultArticles) ? BUKAS_CONFIG.defaultArticles : [];
      const deletedIds = new Set(Array.isArray(pc && pc.deleted_article_ids) ? pc.deleted_article_ids : []);
      let raw;
      if (pc && Array.isArray(pc.articles) && pc.articles.length > 0) {
        const seenIds = new Set(pc.articles.map((a) => a && a.id).filter(Boolean));
        const seenSlugs = new Set(pc.articles.map((a) => a && String(a.slug || '').toLowerCase()).filter(Boolean));
        const missingDefaults = defaults.filter(
          (d) =>
            d &&
            d.id &&
            d.slug &&
            !deletedIds.has(d.id) &&
            !seenIds.has(d.id) &&
            !seenSlugs.has(String(d.slug || '').toLowerCase())
        );
        raw = pc.articles.concat(missingDefaults);
      } else {
        raw = defaults.filter((d) => d && !deletedIds.has(d.id));
      }
      const list = raw
        .filter((a) => a && typeof a === 'object' && a.slug && a.title)
        .filter((a) => (includeDrafts ? true : a.is_published !== false));
      return list.slice().sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));
    },

    getArticleBySlug(slug, includeDrafts) {
      const target = String(slug || '').trim().toLowerCase();
      if (!target) return null;
      const list = this.getArticles(Boolean(includeDrafts));
      return list.find((a) => String(a.slug || '').toLowerCase() === target) || null;
    },

    saveArticle(articleInput) {
      if (!articleInput || typeof articleInput !== 'object') return null;
      const list = this.getArticles(true).slice();
      const title = String(articleInput.title || '').trim();
      if (!title) return null;
      const existingId = String(articleInput.id || '').trim();
      const idx = existingId ? list.findIndex((a) => a.id === existingId) : -1;
      let slug = this.slugifyArticle(articleInput.slug || title) || 'artikel-' + Date.now().toString(36);
      const slugClash = list.some((a, i) => i !== idx && String(a.slug || '').toLowerCase() === slug);
      if (slugClash) {
        slug = slug.slice(0, 110) + '-' + Date.now().toString(36).slice(-4);
      }
      const content = String(articleInput.content || '').trim();
      const words = content ? content.split(/\s+/).filter(Boolean).length : 0;
      const autoReadTime = Math.max(2, Math.ceil(words / 180)) + ' mnt baca';
      const record = {
        id: idx >= 0 ? list[idx].id : 'art-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        slug,
        title,
        excerpt: String(articleInput.excerpt || '').trim() || content.replace(/[#*_\-\n]+/g, ' ').trim().slice(0, 160),
        content,
        category: String(articleInput.category || 'umkm').trim().toLowerCase(),
        related_app: String(articleInput.related_app || 'toko').trim().toLowerCase(),
        cover_image: String(articleInput.cover_image || '').trim(),
        author_name: String(articleInput.author_name || 'Tim Redaksi mdigi.my.id').trim(),
        read_time: String(articleInput.read_time || '').trim() || autoReadTime,
        published_at: String(articleInput.published_at || todayISO()).trim(),
        seo_keywords: String(articleInput.seo_keywords || '').trim(),
        is_published: articleInput.is_published !== false,
        updated_at: new Date().toISOString(),
      };
      if (idx >= 0) {
        list[idx] = Object.assign({}, list[idx], record);
      } else {
        list.unshift(record);
      }
      this.updatePlatformConfig({ articles: list });
      return record;
    },

    deleteArticle(articleId) {
      const id = String(articleId || '').trim();
      if (!id) return false;
      const pc = this.getPlatformConfig();
      const list = this.getArticles(true).filter((a) => a.id !== id);
      const deletedIds = Array.isArray(pc && pc.deleted_article_ids) ? pc.deleted_article_ids.slice() : [];
      if (!deletedIds.includes(id)) deletedIds.push(id);
      this.updatePlatformConfig({ articles: list, deleted_article_ids: deletedIds });
      return true;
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

    filterNavItemsByRole(scope, roleId, navItems, tenant) {
      const items = Array.isArray(navItems) ? navItems : [];
      const matrix = this.getRolePermissions(scope, tenant);
      if (!matrix || !Object.prototype.hasOwnProperty.call(matrix, roleId)) return items;
      const rolePerms = matrix[roleId] || {};
      const filtered = items.filter((item) => {
        const key = 'tab_' + item.id;
        if (Object.prototype.hasOwnProperty.call(rolePerms, key)) return Boolean(rolePerms[key]);
        if (Object.prototype.hasOwnProperty.call(rolePerms, item.id)) return Boolean(rolePerms[item.id]);
        return true;
      });
      return filtered.length ? filtered : items.slice(0, 1);
    },

    canEditTenant(scope, roleId, tenant) {
      const matrix = this.getRolePermissions(scope, tenant);
      if (!matrix || !Object.prototype.hasOwnProperty.call(matrix, roleId)) return roleId !== 'member';
      const rolePerms = matrix[roleId] || {};
      if (Object.prototype.hasOwnProperty.call(rolePerms, 'can_edit')) return Boolean(rolePerms.can_edit);
      return roleId !== 'member' && roleId !== 'wali' && roleId !== 'pelanggan';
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
      const real = this.getTenants().find((t) => String(t.subdomain || '').trim().toLowerCase() === slug);
      if (real) return real;
      return getDemoSandboxTenants().find((t) => String(t.subdomain || '').trim().toLowerCase() === slug) || null;
    },

    getDemoSandboxTenantByApp(appType) {
      const list = getDemoSandboxTenants();
      return list.find((t) => t.app_type === appType) || list[0] || null;
    },

    getPlatformAuth() {
      const pc = this.getPlatformConfig() || {};
      const auth = pc.auth && typeof pc.auth === 'object' ? pc.auth : { initialized: false, users: [] };
      const users = Array.isArray(auth.users) ? auth.users : [];
      const isServerMode = Boolean(global.CloudSync && typeof global.CloudSync.isMySQLActive === 'function' && global.CloudSync.isMySQLActive());
      const serverOwnerInit = Boolean(global.CloudSync && typeof global.CloudSync.isOwnerInitialized === 'function' && global.CloudSync.isOwnerInitialized());
      return {
        initialized: isServerMode ? Boolean(auth.initialized || serverOwnerInit) : Boolean(auth.initialized && users.length > 0),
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
      const auth = t && t.settings && t.settings.auth && typeof t.settings.auth === 'object'
        ? t.settings.auth
        : t && t.auth && typeof t.auth === 'object'
          ? t.auth
          : { initialized: false, users: [] };
      const users = Array.isArray(auth.users) ? auth.users : [];
      const isServerMode = Boolean(global.CloudSync && typeof global.CloudSync.isMySQLActive === 'function' && global.CloudSync.isMySQLActive());
      return {
        initialized: isServerMode ? Boolean(auth.initialized) : Boolean(auth.initialized && users.length > 0),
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

        const allowedApps = ['sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel', 'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp', 'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost', 'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf', 'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'companyprofile'];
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
          subscription_commission_enabled: false,
          subscription_commission_type: rawAffSet.subscription_commission_type === 'percent' ? 'percent' : 'flat',
          subscription_commission_flat: Number.isFinite(impSubFlat) && impSubFlat >= 0 ? Math.min(100000000, Math.round(impSubFlat)) : 0,
          default_commission_pct: Number.isFinite(impCommPct) && impCommPct > 0 ? Math.min(80, Math.max(1, Math.round(impCommPct))) : 15,
          commission_mode: rawAffSet.commission_mode === 'first_only' ? 'first_only' : 'recurring',
          whitelabel_commission_enabled: rawAffSet.whitelabel_commission_enabled !== false,
          whitelabel_commission_type: rawAffSet.whitelabel_commission_type === 'flat' ? 'flat' : 'percent',
          whitelabel_commission_flat: Number.isFinite(impWlFlat) && impWlFlat >= 0 ? Math.min(100000000, Math.round(impWlFlat)) : 30000,
          whitelabel_commission_pct: Number.isFinite(impWlPct) && impWlPct > 0 ? Math.min(80, Math.max(1, Math.round(impWlPct))) : 15,
          min_payout: Number.isFinite(impMinPay) && impMinPay >= 0 ? Math.min(100000000, Math.round(impMinPay)) : 50000,
          registration_open: rawAffSet.registration_open !== false,
          auto_approve: Boolean(rawAffSet.auto_approve),
          cookie_days: Number.isFinite(Number(rawAffSet.cookie_days)) && Number(rawAffSet.cookie_days) >= 1 ? Math.min(365, Math.round(Number(rawAffSet.cookie_days))) : 30,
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
              const st = a.status === 'inactive' ? 'inactive' : a.status === 'pending' ? 'pending' : 'active';
              return {
                id: String(a.id || 'aff-imp-' + idx).slice(0, 64),
                name: String(a.name || '').trim().slice(0, 120),
                username: String(a.username || '').trim().toLowerCase().slice(0, 60),
                email: String(a.email || '').trim().toLowerCase().slice(0, 160),
                code: String(a.code || '')
                  .toUpperCase()
                  .replace(/[^A-Z0-9_-]+/g, '')
                  .slice(0, 20) || 'MITRA' + idx,
                wa: normalizePhone(a.wa || ''),
                bank: String(a.bank || 'Belum diisi').trim().slice(0, 160),
                subscription_commission_type: a.subscription_commission_type === 'percent' ? 'percent' : a.subscription_commission_type === 'flat' ? 'flat' : defSubType,
                subscription_commission_flat: Number.isFinite(subFlat) && subFlat >= 0 ? Math.min(100000000, Math.round(subFlat)) : defSubFlat,
                commission_pct: Number.isFinite(pct) && pct > 0 ? Math.min(80, Math.max(1, Math.round(pct))) : defSubPct,
                whitelabel_commission_type: a.whitelabel_commission_type === 'flat' ? 'flat' : a.whitelabel_commission_type === 'percent' ? 'percent' : defWlType,
                whitelabel_commission_flat: Number.isFinite(wlFlat) && wlFlat >= 0 ? Math.min(100000000, Math.round(wlFlat)) : defWlFlat,
                whitelabel_commission_pct: Number.isFinite(wlPct) && wlPct > 0 ? Math.min(80, Math.max(1, Math.round(wlPct))) : defWlPct,
                status: st,
                clicks: Number.isFinite(Number(a.clicks)) && Number(a.clicks) >= 0 ? Math.round(Number(a.clicks)) : 0,
                joined_at: String(a.joined_at || todayISO()).slice(0, 24),
                note: String(a.note || '').trim().slice(0, 240),
                password_hash: a.password_hash ? String(a.password_hash) : undefined,
                password_salt: a.password_salt ? String(a.password_salt) : undefined,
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
      const real = this._read().tenants.find((t) => t.id === id);
      if (real) return real;
      return getDemoSandboxTenants().find((t) => t.id === id) || null;
    },

    updateTenant(id, updaterFn) {
      const db = this._read();
      const idx = db.tenants.findIndex((t) => t.id === id);
      if (idx === -1) {
        // Izinkan mutasi sementara hanya pada sandbox Demo di memori (tidak pernah disimpan ke DB / MySQL)
        const demos = getDemoSandboxTenants();
        const dIdx = demos.findIndex((t) => t.id === id);
        if (dIdx === -1) return null;
        updaterFn(demos[dIdx]);
        return demos[dIdx];
      }
      let beforeTenant = null;
      try {
        beforeTenant = JSON.parse(JSON.stringify(db.tenants[idx]));
      } catch (e) {}
      updaterFn(db.tenants[idx]);
      try {
        if (global.AppPowerTools && typeof global.AppPowerTools.recordAutoAudit === 'function') {
          global.AppPowerTools.recordAutoAudit(beforeTenant, db.tenants[idx]);
        }
      } catch (e) {}
      this._write(db);
      try {
        if (global.AppNotifications && typeof global.AppNotifications.handleTenantUpdate === 'function') {
          global.AppNotifications.handleTenantUpdate(beforeTenant, db.tenants[idx]);
        }
      } catch (e) {}
      return db.tenants[idx];
    },

    mutateTenant(id, updaterFn) {
      return this.updateTenant(id, updaterFn);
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
      } else if (app_type === 'caferesto') {
        appData = {
          cafe_config: {
            pb1_pct: 10,
            service_pct: 0,
            wifi_name: String(name || 'Cafe').replace(/\s+/g, '') + '_WiFi',
            wifi_pass: 'selamatdatang',
            auto_print_kitchen: true,
          },
          cafe_tables: [
            { id: 'tbl-init-1', code: 'M-01', name: 'Meja 01', zone: 'Indoor', capacity: 4, status: 'Kosong', active_order_id: null },
            { id: 'tbl-init-2', code: 'M-02', name: 'Meja 02', zone: 'Indoor', capacity: 4, status: 'Kosong', active_order_id: null },
            { id: 'tbl-init-3', code: 'T-01', name: 'Teras 01', zone: 'Outdoor', capacity: 4, status: 'Kosong', active_order_id: null },
          ],
          cafe_ingredients: [
            { id: 'ing-init-1', name: 'Biji Kopi House Blend', unit: 'gr', stock: 2000, min_stock: 500, cost_per_unit: 220 },
            { id: 'ing-init-2', name: 'Susu Fresh Milk', unit: 'ml', stock: 6000, min_stock: 1500, cost_per_unit: 24 },
          ],
          cafe_menus: [
            { id: 'mn-init-1', name: 'Es Kopi Susu Gula Aren', category: 'Kopi & Espresso', station: 'Bar Kopi', price: 24000, cost: 9000, available: true, variants: ['Ice', 'Hot', 'Less Sugar'], recipe: [{ ingredient_id: 'ing-init-1', qty: 18 }, { ingredient_id: 'ing-init-2', qty: 140 }] },
            { id: 'mn-init-2', name: 'Nasi Goreng Spesial', category: 'Makanan Utama', station: 'Dapur', price: 32000, cost: 14000, available: true, variants: ['Tidak Pedas', 'Pedas Sedang', 'Pedas'], recipe: [] },
          ],
          cafe_orders: [],
        };
      } else if (app_type === 'kost') {
        appData = {
          kost_config: {
            kwh_rate: 1700,
            water_flat: 50000,
            trash_wifi_fee: 50000,
            late_fee_per_day: 25000,
            grace_days: 3,
            house_rules: 'Menjaga kebersihan, ketertiban, dan membayar sewa tepat waktu maksimal H+3 jatuh tempo.',
          },
          kost_rooms: [
            { id: 'rm-init-1', code: 'A-01', floor: 'Lantai 1', type: 'Deluxe AC + KM Dalam', monthly_rate: 1500000, facilities: 'AC, KM Dalam, WiFi, Lemari', status: 'Kosong', resident_id: '', resident_name: '', last_kwh: 0 },
            { id: 'rm-init-2', code: 'A-02', floor: 'Lantai 1', type: 'Deluxe AC + KM Dalam', monthly_rate: 1500000, facilities: 'AC, KM Dalam, WiFi, Lemari', status: 'Kosong', resident_id: '', resident_name: '', last_kwh: 0 },
            { id: 'rm-init-3', code: 'B-01', floor: 'Lantai 2', type: 'Standard + KM Dalam', monthly_rate: 1200000, facilities: 'Kipas, KM Dalam, WiFi', status: 'Kosong', resident_id: '', resident_name: '', last_kwh: 0 },
          ],
          kost_residents: [],
          kost_invoices: [],
          kost_complaints: [],
        };
      } else if (app_type === 'rtrwnet') {
        appData = {
          wifi_config: {
            due_day: 10,
            grace_days: 3,
            psb_fee: 150000,
            isolir_profile: 'isolir-tagihan',
            mikrotik_host: '192.168.88.1',
            cs_hours: '07:00 - 21:00 WIB',
            wa_footer: 'Pembayaran bisa via QRIS 0% atau transfer rekening resmi kami. Terima kasih.',
          },
          wifi_packages: [
            { id: 'pkg-init-1', name: 'Paket Hemat 10 Mbps', speed_label: '10 Mbps', monthly_price: 150000, mikrotik_profile: 'paket-10mbps' },
            { id: 'pkg-init-2', name: 'Paket Keluarga 20 Mbps', speed_label: '20 Mbps', monthly_price: 200000, mikrotik_profile: 'paket-20mbps' },
          ],
          wifi_odps: [
            { id: 'odp-init-1', code: 'ODP-01', area: 'Wilayah Utama RT 01', location_note: 'Tiang Utama #01', total_ports: 8, status: 'Normal' },
            { id: 'odp-init-2', code: 'ODP-02', area: 'Wilayah Timur RT 02', location_note: 'Tiang Utama #02', total_ports: 8, status: 'Normal' },
          ],
          wifi_customers: [],
          wifi_invoices: [],
          wifi_vouchers: [],
          wifi_tickets: [],
        };
      } else if (app_type === 'olahraga') {
        appData = {
          sport_config: {
            open_hour: 7,
            close_hour: 23,
            prime_start_hour: 17,
            dp_min_pct: 50,
            cancel_cutoff_hours: 6,
            wa_footer: 'Harap hadir 15 menit sebelum jadwal main. Pembayaran DP/pelunasan bisa via QRIS 0% tanpa potongan.',
          },
          sport_courts: [
            { id: 'crt-init-1', code: 'COURT-1', name: 'Lapangan Utama 1', sport_type: 'Padel', surface: 'Panoramic Sintetis', rate_regular: 200000, rate_prime: 300000, status: 'Aktif' },
            { id: 'crt-init-2', code: 'COURT-2', name: 'Lapangan Utama 2', sport_type: 'Badminton', surface: 'Karpet BWF', rate_regular: 75000, rate_prime: 100000, status: 'Aktif' },
          ],
          sport_addons: [
            { id: 'add-init-1', name: 'Sewa Raket', category: 'Sewa Alat', price: 35000, unit: 'sesi', stock: 10 },
            { id: 'add-init-2', name: 'Minuman Isotonik Dingin', category: 'Minuman & Kantin', price: 12000, unit: 'botol', stock: 30 },
          ],
          sport_members: [],
          sport_bookings: [],
          sport_addon_sales: [],
        };
      } else if (app_type === 'koperasi') {
        appData = {
          ksp_config: {
            simpanan_pokok: 100000,
            simpanan_wajib: 50000,
            interest_rate_pct: 1.5,
            interest_type: 'Flat',
            admin_fee_pct: 1.0,
            late_fee_pct_day: 0.2,
            shu_modal_pct: 40,
            shu_usaha_pct: 40,
            wa_footer: 'Pembayaran simpanan/angsuran dapat dilakukan via QRIS 0% tanpa potongan atau transfer rekening resmi koperasi.',
          },
          ksp_members: [
            { id: 'km-init-1', member_no: 'KSP-001', name: 'Anggota Pendiri Pertama', nik: '3500000000000001', phone: admin_wa || '6281200000001', address: 'Alamat Anggota', occupation: 'Wiraswasta', join_date: todayISO(), simpanan_pokok: 100000, simpanan_wajib: 50000, simpanan_sukarela: 0, status: 'Aktif' },
          ],
          ksp_savings_tx: [],
          ksp_loans: [],
          ksp_installments: [],
          ksp_shu_periods: [],
        };
      } else if (app_type === 'gym') {
        appData = {
          gym_config: {
            open_hours: '06:00 – 22:00 WIB',
            daily_pass_price: 75000,
            max_freeze_days: 14,
            remind_before_days: 7,
            studio_rooms: 'Main Gym Floor, Studio Reformer A, Studio Mind & Body B',
            wa_footer: 'Tunjukkan nomor member saat check-in di resepsionis. Perpanjangan paket bisa via QRIS 0% tanpa potongan.',
          },
          gym_plans: [
            { id: 'pln-init-1', code: 'GYM-1M', name: 'Gym All-Access Bulanan', category: 'Gym Membership', duration_days: 30, visit_quota: 0, price: 350000, description: 'Akses penuh area beban & cardio 30 hari', is_active: true },
            { id: 'pln-init-2', code: 'CLS-10X', name: 'Paket Kelas Studio 10x Sesi', category: 'Paket Kelas Studio', duration_days: 60, visit_quota: 10, price: 1500000, description: '10x kelas Pilates/Yoga/Zumba', is_active: true },
          ],
          gym_trainers: [
            { id: 'tr-init-1', name: 'Coach Utama', specialty: 'Strength & Pilates', phone: admin_wa || '6281200000001', pt_rate_per_session: 150000, class_fee: 120000, sessions_done: 0, classes_taught: 0, commission_unpaid: 0, status: 'Aktif' },
          ],
          gym_members: [],
          gym_classes: [],
          gym_checkins: [],
          gym_payments: [],
        };
      } else if (app_type === 'warga') {
        appData = {
          warga_config: {
            rt_rw_label: 'RT 01 / RW 01',
            kelurahan: 'Kelurahan Setempat',
            ketua_rt: 'Ketua RT',
            bendahara_rt: 'Bendahara RT',
            ketua_dkm: 'Ketua DKM Masjid',
            mosque_name: 'Masjid Lingkungan',
            security_fee: 75000,
            trash_fee: 35000,
            kas_fee: 40000,
            due_day: 10,
            wa_footer: 'Pembayaran iuran bulanan & infaq masjid dapat melalui QRIS Dinamis 0% tanpa potongan.',
          },
          warga_households: [
            { id: 'hh-init-1', house_no: 'A-01', block_name: 'A', kk_no: '', head_name: 'Kepala Keluarga Contoh', phone: admin_wa || '6281200000001', members_count: 4, occupancy_status: 'Pemilik', notes: '', is_active: true },
          ],
          warga_dues: [],
          warga_letters: [],
          warga_dkm_tx: [],
          warga_announcements: [],
          warga_reports: [],
        };
      } else if (app_type === 'petshop') {
        appData = {
          pet_config: {
            open_hours: '08:00 - 20:00 WIB',
            groomer_commission_pct: 20,
            late_pickup_fee: 25000,
            vaccine_remind_days: 14,
            wa_footer: `Terima kasih telah mempercayakan anabul kesayangan Anda di ${name}!`,
          },
          pet_products: [
            { id: 'p-init-1', sku: 'PET-001', name: 'Pakan Kucing Premium 1kg', category: 'Pakan Kucing', cost_price: 55000, sell_price: 78000, stock: 12, min_stock: 4, unit: 'pack' },
            { id: 'p-init-2', sku: 'PET-002', name: 'Pasir Kucing Tofu 7L', category: 'Pasir & Kebersihan', cost_price: 45000, sell_price: 65000, stock: 10, min_stock: 4, unit: 'pack' },
          ],
          pet_profiles: [
            { id: 'pet-init-1', pet_code: 'PET-001', pet_name: 'Milo', species: 'Kucing', breed: 'Domestic Shorthair', gender: 'Jantan', weight_kg: 3.8, owner_name: 'Pelanggan Contoh', owner_wa: admin_wa || '6281200000001', last_vaccine_date: todayISO(), next_vaccine_date: offsetDateISO(365), allergies: '-' },
          ],
          pet_groomings: [],
          pet_kennels: [
            { id: 'k-init-1', code: 'CAT-01', name: 'Cat Suite Standard 01', pet_type: 'Kucing', nightly_rate: 75000, status: 'Tersedia', current_pet_name: '' },
            { id: 'k-init-2', code: 'DOG-01', name: 'Dog Cozy Room 01', pet_type: 'Anjing', nightly_rate: 110000, status: 'Tersedia', current_pet_name: '' },
          ],
          pet_hotel_stays: [],
          pet_sales: [],
        };
      } else if (app_type === 'umroh') {
        appData = {
          umroh_config: {
            ppiu_license: 'Izin PPIU Kemenag RI',
            office_hours: '08:30 - 17:00 WIB (Senin - Sabtu)',
            default_agent_fee: 1500000,
            passport_min_months: 7,
            pelunasan_days_before: 30,
            wa_footer: `${name} — Amanah, Nyaman & Sesuai Sunnah.`,
          },
          umroh_packages: [
            {
              id: 'pkg-init-1',
              code: 'UMR-01',
              name: 'Paket Umroh Reguler 9 Hari',
              category: 'Umroh Reguler',
              departure_date: offsetDateISO(45),
              duration_days: 9,
              airline: 'Saudia / Garuda Indonesia',
              hotel_makkah: 'Hotel Bintang 4 Makkah',
              hotel_madinah: 'Hotel Bintang 4 Madinah',
              price_quad: 29500000,
              price_triple: 31500000,
              price_double: 34000000,
              quota: 45,
              booked_count: 0,
              muthawwif_name: 'Ustadz Pembimbing Ibadah',
              status: 'Buka',
            },
          ],
          umroh_pilgrims: [],
          umroh_payments: [],
          umroh_agents: [],
          umroh_agent_payouts: [],
          umroh_manasik: [],
        };
      } else if (app_type === 'gereja') {
        appData = {
          gereja_config: {
            denomination: 'Gereja Kristen Umum',
            pastor_name: 'Pdt. Gembala Sidang',
            church_motto: 'Bertumbuh dalam Iman, Melayani dengan Kasih',
            sunday_schedule: 'Ibadah Raya Minggu: 08.00 & 10.00 WIB • Sekolah Minggu: 10.00 WIB',
            wa_footer: `Tuhan Yesus memberkati — Sekretariat ${name}.`,
          },
          gereja_members: [],
          gereja_services: [
            {
              id: 'sv-init-1',
              service_code: 'IBD-001',
              title: 'Ibadah Raya Minggu',
              service_date: offsetDateISO(3),
              service_time: '09:00 - 11:00 WIB',
              location: 'Gedung Gereja Utama',
              theme: 'Bertumbuh dalam Kasih & Iman',
              preacher: 'Pdt. Gembala Sidang',
              liturgist: 'Tim Liturgos / WL',
              musicians: 'Tim Musik Gereja',
              ushers: 'Tim Usher & Multimedia',
              attendance_adult: 0,
              attendance_youth: 0,
              offering_total: 0,
              status: 'Terjadwal',
            },
          ],
          gereja_offerings: [],
          gereja_bulletins: [],
          gereja_pastoral: [],
        };
      } else if (app_type === 'ziswaf') {
        appData = {
          ziswaf_config: {
            institution_type: 'Lembaga Amil Zakat / UPZIS / BAZ',
            sk_number: 'SK Operasional LAZ / UPZIS',
            chairman_name: 'Ketua Lembaga',
            treasurer_name: 'Bendahara / Amil',
            gold_price_gram: 1450000,
            fitrah_rice_kg: 2.5,
            fitrah_nominal: 45000,
            amil_pct_zakat: 12.5,
            amil_pct_infaq: 20,
            wa_footer: `Jazakumullahu Khairan Katsiran — ${name}.`,
          },
          ziswaf_muzakki: [],
          ziswaf_mustahik: [],
          ziswaf_collections: [],
          ziswaf_koin_boxes: [],
          ziswaf_koin_pickups: [],
          ziswaf_distributions: [],
          ziswaf_wakaf: [],
        };
      } else if (app_type === 'pamsimas') {
        appData = {
          pamsimas_config: { chairman_name: 'Ketua KPSPAMS', treasurer_name: 'Bendahara Air', due_day: 20, late_fee: 5000, wa_footer: `Terima kasih — ${name}.` },
          pamsimas_tariffs: [
            { id: 'trf-rt', code: 'RT', name: 'Rumah Tangga', admin_fee: 5000, tier1_max: 10, tier1_rate: 2000, tier2_max: 20, tier2_rate: 2500, tier3_rate: 3500 },
            { id: 'trf-sos', code: 'SOS', name: 'Sosial / Masjid', admin_fee: 0, tier1_max: 15, tier1_rate: 1000, tier2_max: 30, tier2_rate: 1500, tier3_rate: 2000 },
            { id: 'trf-nia', code: 'NIA', name: 'Niaga / Usaha', admin_fee: 10000, tier1_max: 10, tier1_rate: 2500, tier2_max: 20, tier2_rate: 3000, tier3_rate: 4000 },
          ],
          pamsimas_customers: [],
          pamsimas_readings: [],
        };
      } else if (app_type === 'brilink') {
        appData = {
          brilink_config: { agent_code: 'BRL-0001', owner_name: 'Owner Agen', cashier_name: 'Kasir Loket', shift_open_cash: 0, wa_footer: `Terima kasih — ${name}.` },
          brilink_wallets: [
            { id: 'w-tunai', name: 'Laci Uang Tunai', type: 'Tunai', account_no: 'Kasir Utama', balance: 5000000 },
            { id: 'w-bri', name: 'Rekening EDC BRI', type: 'Bank', account_no: '-', balance: 10000000 },
            { id: 'w-ewallet', name: 'Saldo DANA / GoPay', type: 'E-Wallet', account_no: '-', balance: 1000000 },
            { id: 'w-pulsa', name: 'Server Pulsa & PPOB', type: 'PPOB', account_no: '-', balance: 1000000 },
          ],
          brilink_fee_rules: [
            { id: 'fr-1', label: 'Rp 10.000 – Rp 500.000', min_amount: 10000, max_amount: 500000, customer_fee: 5000, bank_cost: 1500 },
            { id: 'fr-2', label: 'Rp 500.001 – Rp 2.000.000', min_amount: 500001, max_amount: 2000000, customer_fee: 10000, bank_cost: 2500 },
            { id: 'fr-3', label: 'Rp 2.000.001 – Rp 5.000.000', min_amount: 2000001, max_amount: 5000000, customer_fee: 15000, bank_cost: 3000 },
            { id: 'fr-4', label: 'Rp 5.000.001 – Rp 10.000.000', min_amount: 5000001, max_amount: 10000000, customer_fee: 20000, bank_cost: 3000 },
          ],
          brilink_transactions: [],
          brilink_transfers: [],
        };
      } else if (app_type === 'banksampah') {
        appData = {
          bs_config: { director_name: 'Ketua BSU', sk_dlh: 'SK Bank Sampah Unit', unit_label: 'kg', wa_footer: `Terima kasih telah memilah sampah — ${name}.` },
          bs_categories: [
            { id: 'cat-pet', code: 'PL-PET', name: 'Botol Plastik PET', unit: 'kg', buy_price: 4500, sell_price: 6000, stock_kg: 0 },
            { id: 'cat-kds', code: 'KR-KDS', name: 'Kardus / Karton', unit: 'kg', buy_price: 2200, sell_price: 3000, stock_kg: 0 },
            { id: 'cat-besi', code: 'LG-BSI', name: 'Besi / Logam', unit: 'kg', buy_price: 5500, sell_price: 7200, stock_kg: 0 },
          ],
          bs_members: [],
          bs_deposits: [],
          bs_withdrawals: [],
          bs_sales: [],
        };
      } else if (app_type === 'catering') {
        appData = {
          cat_config: { kitchen_lead: 'Kepala Dapur', default_dp_pct: 50, wa_footer: `Terima kasih atas pesanan Anda — ${name}.` },
          cat_menus: [
            { id: 'mn-init-1', name: 'Nasi Box Ayam Bakar', category: 'Nasi Box', price: 28000, hpp: 16500, ingredients: [{ name: 'Beras', qty: 0.15, unit: 'kg', cost: 2400 }, { name: 'Ayam Potong', qty: 0.25, unit: 'kg', cost: 9500 }, { name: 'Box Mika + Sendok', qty: 1, unit: 'pcs', cost: 2000 }] },
          ],
          cat_orders: [],
        };
      } else if (app_type === 'kontraktor') {
        appData = {
          knt_config: { director_name: 'Direktur Proyek', company_npwp: '-', wa_footer: `Terima kasih — ${name}.` },
          knt_projects: [],
          knt_termins: [],
          knt_expenses: [],
          knt_workers: [],
          knt_payrolls: [],
        };
      } else if (app_type === 'galongas') {
        appData = {
          gg_config: { loyalty_target: 10, courier_default: 'Kurir 1', wa_footer: `Terima kasih — ${name}.` },
          gg_products: [
            { id: 'ggp-init-1', name: 'Air Isi Ulang RO (19L)', container_type: 'Galon', price_retail: 7000, price_warung: 5500, cost: 2000, stock_full: 50, stock_empty: 10, counts_loyalty: true },
            { id: 'ggp-init-2', name: 'Gas LPG 3 Kg', container_type: 'Tabung LPG 3kg', price_retail: 22000, price_warung: 19500, cost: 16500, stock_full: 20, stock_empty: 10, counts_loyalty: false },
          ],
          gg_customers: [],
          gg_orders: [],
        };
      } else if (app_type === 'companyprofile') {
        appData = {
          cp_config: {
            template_id: 'corporate-navy',
            accent_color: '',
            company_name: name.trim(),
            industry: 'Solusi Bisnis & Layanan Profesional',
            founded_year: String(new Date().getFullYear()),
            legal_credentials: 'NIB Terverifikasi · Layanan Resmi',
            hero_headline: `Mitra Terpercaya untuk Kemajuan Bisnis Bersama ${name.trim()}`,
            hero_subheadline: 'Menghadirkan produk dan layanan berkualitas tinggi dengan standar profesional, transparan, dan tepat waktu.',
            hero_cta_label: 'Ajukan Penawaran',
            hero_secondary_label: 'Lihat Portofolio',
            hero_image: '/src/assets/images/cp_hero_corporate_1797235976616.jpg',
            about_title: `Mengenal Lebih Dekat ${name.trim()}`,
            about_description: `${name.trim()} berkomitmen memberikan layanan terbaik melalui tim berpengalaman, proses kerja terukur, dan pelayanan responsif bagi setiap klien.`,
            vision: 'Menjadi perusahaan terdepan dan paling dipercaya di bidangnya melalui kualitas dan inovasi berkelanjutan.',
            mission: 'Memberikan solusi yang tepat guna, menjaga integritas kerja, dan membangun kemitraan jangka panjang dengan setiap pelanggan.',
            address: 'Indonesia',
            city: 'Indonesia',
            email: 'halo@perusahaan.co.id',
            phone: normalizePhone(admin_wa || '6281200000000'),
            operating_hours: 'Senin – Jumat, 08:30 – 17:00 WIB',
            maps_url: '',
            instagram: '',
            linkedin: '',
            youtube: '',
            stats: [
              { value: '10+ Thn', label: 'Pengalaman' },
              { value: '100+', label: 'Klien Dilayani' },
              { value: '98%', label: 'Kepuasan Klien' },
              { value: '24 Jam', label: 'Respon Cepat' },
            ],
            clients: [],
          },
          cp_services: [
            {
              id: 'srv-init-1',
              category: 'Layanan Utama',
              title: `Konsultasi & Solusi Bisnis ${name.trim()}`,
              price_hint: 'Hubungi Kami',
              description: `Pendampingan dan layanan profesional dari ${name.trim()} yang disesuaikan dengan target dan kebutuhan perusahaan Anda.`,
              highlights: 'Respon cepat, tim berpengalaman, transparansi progres',
            },
            {
              id: 'srv-init-2',
              category: 'Kemitraan',
              title: 'Paket Kerja Sama Korporat & Proyek',
              price_hint: 'Penawaran Khusus',
              description: 'Skema kemitraan jangka panjang dengan standar mutu terukur, kontrak jelas, dan dukungan purna jual.',
              highlights: 'Jadwal terukur, laporan berkala, garansi layanan',
            },
          ],
          cp_portfolios: [],
          cp_team: [],
          cp_testimonials: [],
          cp_faqs: [],
          cp_leads: [],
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

      // Langganan sukarela hanya memiliki 1 periode aktif: 1 bulan (30 hari)
      const days = 30;
      const newTenant = {
        id,
        name: name.trim(),
        subdomain: cleanSub,
        app_type,
        plan: 'Kontribusi Sukarela (1 Bulan)',
        price_monthly: 0,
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
      // Perpanjangan kontribusi sukarela tetap 1 bulan (30 hari)
      const safeDays = Math.min(30, Math.max(1, Number(addDays) || 30));
      base.setDate(base.getDate() + safeDays);
      tenant.expired_date = base.toISOString().slice(0, 10);
      tenant.plan = 'Kontribusi Sukarela (1 Bulan)';
      tenant.price_monthly = 0;
      tenant.suspended = false;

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
      const pcAff =
        db.platform_config && db.platform_config.affiliate_settings && typeof db.platform_config.affiliate_settings === 'object'
          ? db.platform_config.affiliate_settings
          : {};
      const topAff = db.affiliate_settings && typeof db.affiliate_settings === 'object' ? db.affiliate_settings : {};
      const s = Object.keys(topAff).length > 0 ? Object.assign({}, pcAff, topAff) : pcAff;
      const subFlat = Number(s.subscription_commission_flat);
      const subPct = Number(s.default_commission_pct);
      const wlFlat = Number(s.whitelabel_commission_flat);
      const wlPct = Number(s.whitelabel_commission_pct);
      return {
        subscription_commission_enabled: false,
        subscription_commission_type: s.subscription_commission_type === 'percent' ? 'percent' : 'flat',
        subscription_commission_flat: Number.isFinite(subFlat) && subFlat >= 0 ? Math.min(100000000, Math.round(subFlat)) : 0,
        default_commission_pct: Number.isFinite(subPct) && subPct > 0 ? Math.min(80, Math.max(1, Math.round(subPct))) : 15,
        commission_mode: s.commission_mode === 'first_only' ? 'first_only' : 'recurring',
        whitelabel_commission_enabled: s.whitelabel_commission_enabled !== false,
        whitelabel_commission_type: s.whitelabel_commission_type === 'flat' ? 'flat' : 'percent',
        whitelabel_commission_flat: Number.isFinite(wlFlat) && wlFlat >= 0 ? Math.min(100000000, Math.round(wlFlat)) : 30000,
        whitelabel_commission_pct: Number.isFinite(wlPct) && wlPct > 0 ? Math.min(80, Math.max(1, Math.round(wlPct))) : 15,
        min_payout: Number.isFinite(Number(s.min_payout)) && Number(s.min_payout) >= 0 ? Math.round(Number(s.min_payout)) : 50000,
        registration_open: s.registration_open !== false,
        auto_approve: Boolean(s.auto_approve),
        cookie_days: Number.isFinite(Number(s.cookie_days)) && Number(s.cookie_days) >= 1 ? Math.min(365, Math.round(Number(s.cookie_days))) : 30,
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
        next.subscription_commission_enabled = false; // Khusus Lisensi White-Label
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
        next.whitelabel_commission_type = p.whitelabel_commission_type === 'flat' ? 'flat' : 'percent';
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
      if (p.auto_approve !== undefined) {
        next.auto_approve = Boolean(p.auto_approve);
      }
      if (p.cookie_days !== undefined) {
        const cd = Number(p.cookie_days);
        next.cookie_days = Number.isFinite(cd) && cd >= 1 ? Math.min(365, Math.round(cd)) : cur.cookie_days;
      }
      if (p.closed_message !== undefined) {
        next.closed_message = String(p.closed_message || '').trim().slice(0, 240);
      }
      next.subscription_commission_enabled = false;
      next.commission_flat_10k_v1 = true;
      db.affiliate_settings = next;
      if (!db.platform_config || typeof db.platform_config !== 'object') db.platform_config = {};
      db.platform_config.affiliate_settings = next;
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
      username,
      email,
      code,
      wa,
      bank,
      subscription_commission_type,
      subscription_commission_flat,
      commission_pct,
      whitelabel_commission_type,
      whitelabel_commission_flat,
      whitelabel_commission_pct,
      status,
      note,
      password_hash,
      password_salt,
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
        .replace(/[^A-Z0-9_-]+/g, '')
        .slice(0, 20);
      if (!cleanCode) cleanCode = 'MITRA' + Date.now().toString().slice(-4);
      if (db.affiliates.some((a) => String(a.code || '').toUpperCase() === cleanCode)) {
        cleanCode = cleanCode.slice(0, 14) + Date.now().toString().slice(-3);
      }
      const normalizedStatus = status === 'inactive' ? 'inactive' : status === 'pending' ? 'pending' : 'active';
      const item = {
        id: 'aff-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
        name: String(name || '').trim().slice(0, 120),
        username: String(username || cleanCode.toLowerCase()).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, 60),
        email: String(email || '').trim().toLowerCase().slice(0, 160),
        code: cleanCode,
        wa: normalizePhone(wa || ''),
        bank: String(bank || 'Belum diisi').trim().slice(0, 160),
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
          whitelabel_commission_type === 'flat'
            ? 'flat'
            : whitelabel_commission_type === 'percent'
              ? 'percent'
              : aset.whitelabel_commission_type,
        whitelabel_commission_flat:
          Number.isFinite(parsedWlFlat) && parsedWlFlat >= 0
            ? Math.min(100000000, Math.round(parsedWlFlat))
            : aset.whitelabel_commission_flat,
        whitelabel_commission_pct:
          Number.isFinite(parsedWlPct) && parsedWlPct > 0
            ? Math.min(80, Math.max(1, Math.round(parsedWlPct)))
            : aset.whitelabel_commission_pct,
        status: normalizedStatus,
        clicks: 0,
        joined_at: todayISO(),
        note: String(note || '').trim().slice(0, 240),
      };
      if (password_hash && password_salt) {
        item.password_hash = String(password_hash);
        item.password_salt = String(password_salt);
      }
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
          .replace(/[^A-Z0-9_-]+/g, '')
          .slice(0, 20);
        if (cleanCode && !db.affiliates.some((a, i) => i !== idx && String(a.code || '').toUpperCase() === cleanCode)) {
          cur.code = cleanCode;
        }
      }
      if (partial.name !== undefined) cur.name = String(partial.name).trim().slice(0, 120);
      if (partial.username !== undefined) cur.username = String(partial.username).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, 60);
      if (partial.email !== undefined) cur.email = String(partial.email).trim().toLowerCase().slice(0, 160);
      if (partial.wa !== undefined) cur.wa = normalizePhone(partial.wa);
      if (partial.bank !== undefined) cur.bank = String(partial.bank).trim().slice(0, 160);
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
        cur.whitelabel_commission_type = partial.whitelabel_commission_type === 'flat' ? 'flat' : 'percent';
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
      if (partial.status !== undefined) {
        cur.status = partial.status === 'inactive' ? 'inactive' : partial.status === 'pending' ? 'pending' : 'active';
      }
      if (partial.note !== undefined) cur.note = String(partial.note).trim().slice(0, 240);
      if (partial.password_hash && partial.password_salt) {
        cur.password_hash = String(partial.password_hash);
        cur.password_salt = String(partial.password_salt);
      }
      this._write(db);
      return cur;
    },

    deleteAffiliate(id) {
      const db = this._read();
      if (!Array.isArray(db.affiliates)) return false;
      const before = db.affiliates.length;
      db.affiliates = db.affiliates.filter((a) => a.id !== id);
      if (db.affiliates.length !== before) {
        this._write(db);
        return true;
      }
      return false;
    },

    savePendingRefCode(rawCode) {
      const clean = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20);
      if (!clean || clean.length < 3) return '';
      const aset = this.getAffiliateSettings();
      const days = Math.max(1, Number(aset.cookie_days) || 30);
      const payload = { code: clean, expires_at: Date.now() + days * 86400000 };
      this._pendingRefCache = payload;
      try {
        if (typeof global !== 'undefined' && global.localStorage) {
          global.localStorage.setItem('mdigi_wl_ref', JSON.stringify(payload));
        }
      } catch (e) {}
      return clean;
    },

    getPendingRefCode() {
      let parsed = this._pendingRefCache || null;
      if (!parsed) {
        try {
          if (typeof global !== 'undefined' && global.localStorage) {
            const raw = global.localStorage.getItem('mdigi_wl_ref');
            if (raw) parsed = JSON.parse(raw);
          }
        } catch (e) {
          parsed = null;
        }
      }
      if (!parsed || !parsed.code) return '';
      if (parsed.expires_at && Date.now() > Number(parsed.expires_at)) {
        this.clearPendingRefCode();
        return '';
      }
      const clean = String(parsed.code).trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20);
      if (clean && !this._pendingRefCache) this._pendingRefCache = parsed;
      return clean;
    },

    clearPendingRefCode() {
      this._pendingRefCache = null;
      try {
        if (typeof global !== 'undefined' && global.localStorage) {
          global.localStorage.removeItem('mdigi_wl_ref');
        }
      } catch (e) {}
    },

    async registerAffiliateLocal(payload) {
      const aset = this.getAffiliateSettings();
      if (!aset.registration_open) {
        return { ok: false, error: aset.closed_message || 'Pendaftaran mitra affiliate sedang ditutup sementara.' };
      }
      const name = String((payload && payload.name) || '').trim();
      const username = String((payload && payload.username) || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '');
      const email = String((payload && payload.email) || '').trim().toLowerCase();
      const wa = normalizePhone((payload && payload.wa) || '');
      const bank = String((payload && payload.bank) || '').trim();
      const password = String((payload && payload.password) || '');
      const note = String((payload && payload.note) || '').trim();
      const rawCode = String((payload && payload.code) || username || name || '')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]+/g, '')
        .slice(0, 20);
      if (!name || name.length < 2) return { ok: false, error: 'Nama lengkap wajib diisi.' };
      if (!username || username.length < 3) return { ok: false, error: 'Username minimal 3 karakter (huruf/angka).' };
      if (!wa || wa.length < 9) return { ok: false, error: 'Nomor WhatsApp aktif wajib diisi.' };
      if (!bank) return { ok: false, error: 'Info bank / e-wallet pencairan komisi wajib diisi.' };
      if (password.length < 6) return { ok: false, error: 'Password minimal 6 karakter.' };
      if (!rawCode || rawCode.length < 3) return { ok: false, error: 'Kode referral minimal 3 karakter.' };

      const db = this._read();
      const existing = db.affiliates || [];
      if (existing.some((a) => String(a.code || '').toUpperCase() === rawCode)) {
        return { ok: false, error: `Kode referral "${rawCode}" sudah dipakai. Silakan pilih kode lain.` };
      }
      if (existing.some((a) => String(a.username || '').toLowerCase() === username)) {
        return { ok: false, error: `Username "${username}" sudah terdaftar. Silakan gunakan username lain atau login.` };
      }
      const salt = AuthUtil.generateSalt();
      const hash = await AuthUtil.hashPassword(password, salt);
      const initialStatus = aset.auto_approve ? 'active' : 'pending';
      const item = this.createAffiliate({
        name,
        username,
        email,
        code: rawCode,
        wa,
        bank,
        status: initialStatus,
        note,
        password_hash: hash,
        password_salt: salt,
      });
      const safeUser = Object.assign({}, item);
      delete safeUser.password_hash;
      delete safeUser.password_salt;
      return { ok: true, affiliate: safeUser, status: initialStatus };
    },

    async authenticateAffiliateLocal(identifier, password) {
      const idNorm = String(identifier || '').trim().toLowerCase();
      const idCode = idNorm.toUpperCase();
      const pwPlain = String(password || '');
      if (!idNorm || !pwPlain) return { ok: false, error: 'Masukkan username/kode referral dan password.' };
      const list = this.getAffiliates();
      const found = list.find(
        (a) =>
          (a.username && String(a.username).toLowerCase() === idNorm) ||
          (a.email && String(a.email).toLowerCase() === idNorm) ||
          String(a.code || '').toUpperCase() === idCode
      );
      if (!found || !found.password_hash || !found.password_salt) {
        return { ok: false, error: 'Akun affiliate tidak ditemukan atau password belum diatur.' };
      }
      const okPw = await AuthUtil.verifyPassword(pwPlain, found.password_salt, found.password_hash);
      if (!okPw) {
        return { ok: false, error: 'Username atau password affiliate tidak sesuai.' };
      }
      const safeUser = Object.assign({}, found);
      delete safeUser.password_hash;
      delete safeUser.password_salt;
      return { ok: true, affiliate: safeUser };
    },

    async updateAffiliateProfileLocal(id, payload) {
      const db = this._read();
      const cur = (db.affiliates || []).find((a) => a.id === id);
      if (!cur) return { ok: false, error: 'Akun affiliate tidak ditemukan.' };
      const p = payload && typeof payload === 'object' ? payload : {};
      const name = p.name !== undefined ? String(p.name).trim().slice(0, 120) : cur.name;
      const wa = p.wa !== undefined ? normalizePhone(p.wa) : cur.wa;
      const bank = p.bank !== undefined ? String(p.bank).trim().slice(0, 200) : cur.bank;
      const note = p.note !== undefined ? String(p.note).trim().slice(0, 240) : (cur.note || '');
      if (!name || name.length < 2) return { ok: false, error: 'Nama lengkap minimal 2 karakter.' };
      if (!wa || wa.length < 9) return { ok: false, error: 'Nomor WhatsApp aktif wajib valid.' };
      if (!bank) return { ok: false, error: 'Info rekening / e-wallet wajib diisi.' };
      if (p.new_password) {
        if (!cur.password_hash || !cur.password_salt) {
          return { ok: false, error: 'Kata sandi saat ini tidak dapat diverifikasi.' };
        }
        const okOld = await AuthUtil.verifyPassword(String(p.current_password || ''), cur.password_salt, cur.password_hash);
        if (!okOld) return { ok: false, error: 'Kata sandi saat ini tidak sesuai.' };
        if (String(p.new_password).trim().length < 6) return { ok: false, error: 'Kata sandi baru minimal 6 karakter.' };
        const salt = AuthUtil.generateSalt();
        cur.password_salt = salt;
        cur.password_hash = await AuthUtil.hashPassword(String(p.new_password), salt);
      }
      cur.name = name;
      cur.wa = wa;
      cur.bank = bank;
      cur.note = note;
      this._write(db);
      const safeUser = Object.assign({}, cur);
      delete safeUser.password_hash;
      delete safeUser.password_salt;
      return { ok: true, affiliate: safeUser };
    },

    getCommissionsByAffiliate(affId, affCode) {
      const cleanCode = String(affCode || '').trim().toUpperCase();
      return this.getCommissions().filter(
        (c) =>
          (affId && c.affiliate_id === affId) ||
          (cleanCode && String(c.affiliate_code || '').toUpperCase() === cleanCode)
      );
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
          description: String((entry && (entry.description || entry.desc || entry.note)) || '-').slice(0, 255),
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

      if (!clean.id) {
        clean.id = clean.license_id || 'lic-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      }

      // Normalize referral code for White-Label license attribution
      const rawRef = String(clean.referred_code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20);
      clean.referred_code = rawRef;
      if (rawRef && Array.isArray(db.affiliates)) {
        const matchedAff = db.affiliates.find((a) => String(a.code || '').toUpperCase() === rawRef);
        clean.referred_by = matchedAff ? matchedAff.id : '';
      } else {
        clean.referred_by = '';
      }

      const idx = db.standalone_licenses.findIndex(
        (l) => (clean.id && l.id === clean.id) || (clean.license_id && l.license_id === clean.license_id)
      );
      let saved;
      if (idx === -1) {
        db.standalone_licenses.unshift(clean);
        saved = db.standalone_licenses[0];
      } else {
        const prev = db.standalone_licenses[idx];
        db.standalone_licenses[idx] = Object.assign({}, prev, clean);
        if (prev.affiliate_commission_recorded) {
          db.standalone_licenses[idx].affiliate_commission_recorded = true;
          db.standalone_licenses[idx].affiliate_commission_amount = Number(prev.affiliate_commission_amount) || 0;
        }
        saved = db.standalone_licenses[idx];
      }

      // Record White-Label affiliate commission idempotently once when license is ACTIVE
      if (!Array.isArray(db.affiliate_commissions)) db.affiliate_commissions = [];
      const saleAmt = Math.max(0, Math.round(Number(saved.buyout_price) || 0));
      const alreadyRecorded =
        Boolean(saved.affiliate_commission_recorded) ||
        db.affiliate_commissions.some((c) => c && c.source === 'whitelabel' && c.license_id === saved.license_id);

      if (saved.status === 'active' && saleAmt > 0 && saved.referred_code && !alreadyRecorded) {
        const aff = (db.affiliates || []).find(
          (a) => String(a.code || '').toUpperCase() === saved.referred_code && a.status === 'active'
        );
        if (aff) {
          const calc = this.calculateAffiliateCommission('whitelabel', aff, saleAmt, this.getAffiliateSettings());
          if (calc.enabled && calc.amount > 0) {
            const commRec = {
              id: 'comm-wl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
              source: 'whitelabel',
              affiliate_id: aff.id,
              affiliate_code: aff.code,
              affiliate_name: aff.name,
              license_id: saved.license_id,
              tenant_id: saved.source_tenant_id || '',
              brand_name: saved.brand_name || '-',
              domain: saved.domain || '-',
              app_type: saved.app_type || '',
              buyer_name: saved.buyer_name || '-',
              sale_amount: saleAmt,
              commission_type: calc.type,
              commission_rate: calc.type === 'percent' ? calc.pct : calc.flat,
              commission_amount: calc.amount,
              commission_label: calc.label,
              status: 'pending',
              date: todayISO(),
              paid_at: null,
              payout_ref: '',
            };
            db.affiliate_commissions.unshift(commRec);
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

    /* ---- Modern Web Visitor Analytics Store & Live Auto-Tracker (starts clean at 0) ---- */
    getWebAnalytics() {
      const db = this._read();
      if (!db.web_analytics || !Array.isArray(db.web_analytics.daily)) {
        db.web_analytics = createEmptyWebAnalytics();
      }
      return db.web_analytics;
    },

    trackPageVisit(opts) {
      try {
        const info = opts || {};
        const db = this._read();
        if (!db.web_analytics || !Array.isArray(db.web_analytics.daily)) {
          db.web_analytics = createEmptyWebAnalytics();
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

        // Deteksi kunjungan sesi hanya di memori/sessionStorage (tanpa menulis localStorage)
        let isNewVisitor = false;
        let isNewSession = false;
        try {
          if (typeof sessionStorage !== 'undefined' && !sessionStorage.getItem('mdigi_sid_v1')) {
            sessionStorage.setItem('mdigi_sid_v1', 's-' + Date.now());
            isNewSession = true;
            isNewVisitor = true;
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

  function sanitizeExternalUrl(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return '';
    if (/^(https?:|mailto:|tel:)/i.test(trimmed)) return trimmed;
    if (/^(\/|#|\?)/.test(trimmed) && !/^\/\//.test(trimmed)) return trimmed;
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
          metaTheme.setAttribute('content', isDark ? '#0b1120' : '#ea580c');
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
      const domainColor = dark ? 'text-orange-400' : 'text-orange-600 dark:text-orange-400';
      const pillBg = dark ? '#1e293b' : '#0f172a';
      const pillStroke = dark ? '#334155' : '#1e293b';

      return `
        <span class="inline-flex items-center gap-2.5 select-none shrink-0" aria-label="mdigi.my.id">
          <svg class="${boxCls} shrink-0" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true">
            <rect x="1" y="1" width="38" height="38" rx="10" fill="${pillBg}" stroke="${pillStroke}" stroke-width="1.5"/>
            <!-- 3 Pilar Bertumbuh membentuk huruf 'm' (Multi-Usaha & Arus Kas Naik) -->
            <path d="M9.5 29V18.5C9.5 16.0147 11.5147 14 14 14C16.4853 14 18.5 16.0147 18.5 18.5V29" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M18.5 29V16C18.5 13.5147 20.5147 11.5 23 11.5C25.4853 11.5 27.5 13.5147 27.5 16V29" stroke="#fb923c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
            <!-- Baseline Pembukuan Presisi -->
            <path d="M8.5 32.5H31.5" stroke="#334155" stroke-width="1.4" stroke-linecap="round"/>
            <!-- Titik Pertumbuhan Oranye (Aksi Cepat & Penjualan Meningkat) -->
            <circle cx="30.5" cy="10" r="3.2" fill="#f97316"/>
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
              <path class="mdigi-arch-right" d="M18.5 29V16C18.5 13.5147 20.5147 11.5 23 11.5C25.4853 11.5 27.5 13.5147 27.5 16V29" stroke="#fb923c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M8.5 32.5H31.5" stroke="#334155" stroke-width="1.4" stroke-linecap="round"/>
              <circle class="mdigi-dot-ripple" cx="30.5" cy="10" r="3.2" fill="none" stroke="#f97316" stroke-width="1.3"/>
              <circle class="mdigi-dot-core" cx="30.5" cy="10" r="3.2" fill="#f97316"/>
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
      el.setAttribute('role', type === 'error' ? 'alert' : 'status');
      el.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
      el.className = `toast-anim pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm ${tone}`;
      el.innerHTML = `
        <i data-lucide="${iconName}" class="w-4 h-4 mt-0.5 shrink-0 ${iconColor}"></i>
        <div class="flex-1 leading-snug">${escapeHtml(message)}</div>
      `;
      while (root.children.length >= 4) {
        root.removeChild(root.firstElementChild);
      }
      root.appendChild(el);
      refreshIcons();
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(6px)';
        el.style.transition = 'opacity 180ms ease, transform 180ms ease';
        setTimeout(() => el.remove(), 200);
      }, 3400);
    },

    _prevModalFocus: null,
    _modalKeyHandler: null,

    closeModal() {
      const root = document.getElementById('modal-root');
      if (root) root.innerHTML = '';
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
        if (this._modalKeyHandler) {
          document.removeEventListener('keydown', this._modalKeyHandler);
          this._modalKeyHandler = null;
        }
        const prev = this._prevModalFocus;
        this._prevModalFocus = null;
        if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
          try { prev.focus(); } catch (e) {}
        }
      }
    },

    openModal(htmlOrOpts) {
      const root = document.getElementById('modal-root');
      if (!root) return;
      if (typeof document !== 'undefined') {
        if (!this._prevModalFocus && document.activeElement && document.activeElement !== document.body) {
          this._prevModalFocus = document.activeElement;
        }
      }
      let innerHtml = '';
      if (htmlOrOpts && typeof htmlOrOpts === 'object') {
        const title = htmlOrOpts.title || '';
        const subtitle = htmlOrOpts.subtitle || '';
        const body = htmlOrOpts.bodyHtml || htmlOrOpts.content || htmlOrOpts.html || '';
        const sizeMap = {
          sm: 'max-w-md',
          md: 'max-w-lg',
          lg: 'max-w-2xl',
          xl: 'max-w-4xl',
        };
        const widthCls = sizeMap[htmlOrOpts.size] || 'max-w-lg';
        innerHtml = `
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full ${widthCls} overflow-hidden my-auto">
            <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <h3 class="font-display font-bold text-base text-slate-900 truncate">${escapeHtml(title || 'Formulir')}</h3>
                ${subtitle ? `<p class="text-xs text-slate-500 mt-0.5 truncate">${escapeHtml(subtitle)}</p>` : ''}
              </div>
              <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors" aria-label="Tutup">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
            <div class="p-5 max-h-[82vh] overflow-y-auto">${body}</div>
          </div>
        `;
      } else {
        innerHtml = String(htmlOrOpts || '');
      }
      root.innerHTML = `
        <div role="dialog" aria-modal="true" class="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto" onclick="if(event.target===this) UI.closeModal()">
          ${innerHtml}
        </div>
      `;
      refreshIcons();
      if (typeof document !== 'undefined') {
        document.body.style.overflow = 'hidden';
        if (this._modalKeyHandler) {
          document.removeEventListener('keydown', this._modalKeyHandler);
        }
        this._modalKeyHandler = (ev) => {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            this.closeModal();
          }
        };
        document.addEventListener('keydown', this._modalKeyHandler);
        const focusTarget = root.querySelector('[autofocus], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])');
        if (focusTarget && typeof focusTarget.focus === 'function') {
          try { focusTarget.focus({ preventScroll: true }); } catch (e) {}
        }
      }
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

    openPrintModal(opts) {
      const root = document.getElementById('print-modal-root');
      if (!root) return;
      const o = opts && typeof opts === 'object' ? opts : {};
      const title = o.title || 'Pratinjau Cetak Dokumen';
      const normalizePaperKey = (k) => {
        const s = String(k || '').trim();
        if (!s) return '58mm';
        const lower = s.toLowerCase();
        if (lower === '58mm' || lower === 'thermal' || lower === 'struk') return '58mm';
        if (lower === 'a5') return 'A5';
        if (lower === 'a4') return 'A4';
        return s;
      };
      const normalizedByPaper = {};
      if (o.htmlByPaper && typeof o.htmlByPaper === 'object') {
        Object.keys(o.htmlByPaper).forEach((k) => {
          if (o.htmlByPaper[k]) normalizedByPaper[normalizePaperKey(k)] = o.htmlByPaper[k];
        });
      }
      if (o.html58) normalizedByPaper['58mm'] = o.html58;
      if (o.htmlA5) normalizedByPaper['A5'] = o.htmlA5;
      if (o.htmlA4) normalizedByPaper['A4'] = o.htmlA4;
      const paperKeys = Object.keys(normalizedByPaper);
      const htmlByPaper = paperKeys.length > 0 ? normalizedByPaper : null;
      const htmlContent = o.htmlContent || o.html || (htmlByPaper ? htmlByPaper[paperKeys[0]] : '');
      const requestedPaper = o.paper || o.defaultPaper ? normalizePaperKey(o.paper || o.defaultPaper) : '';
      const waSummary = o.waSummary || o.waMessage || '';
      const waPhone = o.waPhone || (o.tenant && ((o.tenant.settings && o.tenant.settings.admin_wa) || o.tenant.admin_wa)) || '';
      const waName = o.waName || (o.tenant && o.tenant.name) || '';

      const availablePapers = htmlByPaper ? Object.keys(htmlByPaper) : [requestedPaper || '58mm'];
      let activePaper = requestedPaper && availablePapers.includes(requestedPaper) ? requestedPaper : availablePapers[0];

      const renderInner = () => {
        const content = htmlByPaper ? htmlByPaper[activePaper] : htmlContent;
        const paperUpper = String(activePaper || '').toUpperCase();
        const paperClass = paperUpper === '58MM' ? 'paper-58mm' : paperUpper === 'A5' ? 'paper-A5' : 'paper-A4';

        root.innerHTML = `
          <div class="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 overflow-y-auto" onclick="if(event.target===this) UI.closePrintModal()">
            <div class="bg-slate-100 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
              <div class="bg-white px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
                <div class="min-w-0">
                  <h3 class="font-display font-bold text-base text-slate-900 truncate">${escapeHtml(title)}</h3>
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
                  <button type="button" id="print-ble-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs font-semibold hover:bg-cyan-100 transition-colors whitespace-nowrap shrink-0" title="Cetak langsung ke Printer Thermal Bluetooth 58mm/80mm (ESC/POS)">
                    <i data-lucide="bluetooth" class="w-3.5 h-3.5"></i>
                    Bluetooth Thermal
                  </button>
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

        const bleBtn = document.getElementById('print-ble-btn');
        if (bleBtn) {
          bleBtn.addEventListener('click', async () => {
            if (!global.AppPowerTools || !global.AppPowerTools.BluetoothPrinter) {
              UI.toast('Modul Printer Bluetooth belum siap.', 'warning');
              return;
            }
            const targetEl = document.getElementById('print-target');
            const htmlStr = targetEl ? targetEl.innerHTML : content;
            const printerCfg =
              o.tenant && o.tenant.data && o.tenant.data.powertools && o.tenant.data.powertools.printer
                ? o.tenant.data.powertools.printer
                : { paperWidth: 58, autoCut: true };
            bleBtn.disabled = true;
            try {
              const res = await global.AppPowerTools.BluetoothPrinter.printHtml(htmlStr, {
                paperWidth: printerCfg.paperWidth || 58,
                autoCut: printerCfg.autoCut !== false,
                headerNote: printerCfg.headerNote || '',
                footerNote: printerCfg.footerNote || '',
                tenantId: o.tenant ? o.tenant.id : '',
              });
              UI.toast(`Struk dikirim ke ${res.device} (${res.bytes} byte).`, 'success');
            } catch (err) {
              UI.toast(err && err.message ? err.message : 'Gagal mencetak lewat Bluetooth.', 'warning');
            } finally {
              bleBtn.disabled = false;
            }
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
    openQrisModal(opts) {
      const o = opts && typeof opts === 'object' ? opts : {};
      const tenantObj = o.tenant && typeof o.tenant === 'object' ? o.tenant : null;
      const title = o.title || 'Pembayaran QRIS Dinamis';
      const merchantName = o.merchantName || (tenantObj && tenantObj.name) || o.title || 'Merchant QRIS';
      const subtitle = o.subtitle || o.note || merchantName || '';
      const staticQris =
        o.staticQris ||
        o.qrisStatic ||
        (tenantObj && tenantObj.settings && tenantObj.settings.qris_static) ||
        (tenantObj && tenantObj.qris_static) ||
        BUKAS_CONFIG.ownerQrisStatic;
      const amount = o.amount;
      const taxBreakdown = o.taxBreakdown;
      const waPhone =
        o.waPhone ||
        o.phone ||
        (tenantObj && tenantObj.settings && tenantObj.settings.admin_wa) ||
        (tenantObj && tenantObj.admin_wa) ||
        '';
      const waName = o.waName || o.recipientName || merchantName || 'Admin';
      const waMessage = o.waMessage || o.message || '';
      const confirmLabel = o.confirmLabel || 'Tandai Pembayaran Diterima & Catat Kas';
      const onConfirmPaid =
        typeof o.onConfirmPaid === 'function'
          ? o.onConfirmPaid
          : typeof o.onConfirm === 'function'
          ? o.onConfirm
          : null;

      const hasTax = Boolean(taxBreakdown && taxBreakdown.enabled && Number(taxBreakdown.rate) > 0);
      const uniqueCode = Math.max(0, Math.round(Number(o.uniqueCode) || 0));
      const hasUniqueCode = uniqueCode > 0;
      const baseBeforeUnique = hasTax && Number(taxBreakdown.total) > 0
        ? Math.round(Number(taxBreakdown.total))
        : Math.max(0, Math.round(Number(o.baseAmount != null ? o.baseAmount : (hasUniqueCode ? Number(amount) - uniqueCode : amount)) || 0));
      const effectiveAmount = hasUniqueCode
        ? (Number(amount) === baseBeforeUnique + uniqueCode ? Number(amount) : baseBeforeUnique + uniqueCode)
        : (hasTax && Number(taxBreakdown.total) > 0 ? Number(taxBreakdown.total) : amount);
      const result = QRISUtil.generateDynamicQRIS(staticQris, effectiveAmount);
      if (result.error) {
        UI.toast(result.error, 'error');
        return;
      }

      const breakdownRowsHtml = hasTax || hasUniqueCode
        ? `
          <div class="w-full mt-3 pt-2.5 border-t border-slate-200/80 text-xs space-y-1 text-left">
            ${
              hasTax
                ? `
            <div class="flex items-center justify-between text-slate-500">
              <span>Subtotal</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${formatRp(taxBreakdown.subtotal)}</span>
            </div>
            <div class="flex items-center justify-between text-slate-500">
              <span>PPN (${escapeHtml(String(taxBreakdown.rate))}%)</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${formatRp(taxBreakdown.taxAmount)}</span>
            </div>`
                : `
            <div class="flex items-center justify-between text-slate-500">
              <span>Nominal Paket</span>
              <span class="font-mono font-semibold text-slate-700 tabular-nums">${formatRp(baseBeforeUnique)}</span>
            </div>`
            }
            ${
              hasUniqueCode
                ? `
            <div class="flex items-center justify-between text-amber-800">
              <span class="font-medium">Kode Unik Pembayaran</span>
              <span class="font-mono font-bold text-orange-600 tabular-nums">+${formatRp(uniqueCode)}</span>
            </div>`
                : ''
            }
            <div class="flex items-center justify-between pt-1.5 border-t border-slate-200/80 text-slate-900 font-bold">
              <span>Total Bayar Exact</span>
              <span class="font-mono text-emerald-700 tabular-nums">${formatRp(result.nominal)}</span>
            </div>
          </div>
        `
        : '';

      const modalHtml = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <h3 class="font-display font-bold text-base text-slate-900 truncate">${escapeHtml(title)}</h3>
              <p class="text-xs text-slate-500 mt-0.5 truncate">${escapeHtml(subtitle)}</p>
            </div>
            <button onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors" aria-label="Tutup">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
          <div class="p-6 flex flex-col items-center text-center space-y-4">
            <div class="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center">
              <div class="text-xs font-semibold text-slate-500">${escapeHtml(merchantName)}</div>
              <div class="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">${formatRp(result.nominal)}</div>
              ${
                hasUniqueCode
                  ? `<div class="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-100/90 border border-amber-200 text-[11px] font-bold text-amber-900">
                      <span>Kode Unik Identifikasi:</span>
                      <span class="font-mono text-orange-700">+${escapeHtml(String(uniqueCode))}</span>
                    </div>`
                  : ''
              }
              ${hasTax ? `<div class="text-[11px] text-emerald-700 font-semibold mt-0.5">Termasuk PPN ${escapeHtml(String(taxBreakdown.rate))}%</div>` : ''}
              <div id="dynamic-qris-canvas" class="mt-4 p-3 bg-white rounded-xl border border-slate-200 inline-block"></div>
              <div class="mt-3 text-xs text-slate-500 flex items-center gap-2">
                <span>QRIS Dinamis (010212)</span>
                <span aria-hidden="true">·</span>
                <span class="font-mono text-slate-700">CRC16: ${result.checksum}</span>
              </div>
              ${breakdownRowsHtml}
            </div>

            <div class="w-full text-left bg-cyan-50/70 border border-cyan-200 rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
              Nominal <strong class="font-mono">${formatRp(result.nominal)}</strong>${hasUniqueCode ? ` sudah termasuk kode unik <strong class="font-mono text-orange-700">+${escapeHtml(String(uniqueCode))}</strong>` : ''}${hasTax ? ` (termasuk PPN ${escapeHtml(String(taxBreakdown.rate))}%)` : ''} otomatis terkunci saat dipindai aplikasi bank atau e-wallet.${hasUniqueCode ? ' Pastikan nominal sesuai hingga 3 digit terakhir agar transaksi dikenali otomatis oleh Admin.' : ' Uang masuk 100% langsung ke rekening merchant tanpa potongan platform.'}
            </div>

            <div class="w-full flex flex-col gap-2">
              ${
                typeof onConfirmPaid === 'function'
                  ? `<button type="button" id="qris-mark-paid-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors">
                      <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                      ${escapeHtml(confirmLabel)}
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
    renderCashflowView(container, tenant, opts) {
      const o = opts && typeof opts === 'object' ? opts : {};
      const readOnly = typeof o.readOnly === 'boolean' ? o.readOnly : (typeof o.canEdit === 'boolean' ? !o.canEdit : false);
      const onMutate = typeof o.onMutate === 'function' ? o.onMutate : (typeof o.onUpdate === 'function' ? o.onUpdate : null);
      const activeSubTab = container.dataset.cfSubTab || 'bku';
      if (activeSubTab !== 'bku' && global.EnterpriseSuite) {
        global.EnterpriseSuite.renderSubTabContent(activeSubTab, container, tenant, { readOnly, onMutate });
        return;
      }

      const cashflowList = Array.isArray(tenant.cashflow) ? tenant.cashflow : [];
      const allMonths = Array.from(
        new Set([currentMonthISO(), ...cashflowList.map((c) => (c.date || '').slice(0, 7)).filter(Boolean)])
      ).sort().reverse();

      let selectedMonth = container.dataset.cfMonth || 'all';
      if (selectedMonth !== 'all' && !allMonths.includes(selectedMonth)) {
        selectedMonth = 'all';
      }

      const sorted = [...cashflowList].sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));
      let running = 0;
      const withBalance = sorted.map((row) => {
        running += row.type === 'in' ? Number(row.amount) : -Number(row.amount);
        return Object.assign({}, row, {
          description: row.description || row.desc || row.note || '-',
          ref: row.ref || '-',
          running_balance: running,
        });
      });

      const filtered = selectedMonth === 'all' ? withBalance : withBalance.filter((r) => (r.date || '').startsWith(selectedMonth));

      const totalIn = filtered.filter((r) => r.type === 'in').reduce((s, r) => s + Number(r.amount), 0);
      const totalOut = filtered.filter((r) => r.type === 'out').reduce((s, r) => s + Number(r.amount), 0);
      const netSaldo = totalIn - totalOut;
      const latestRunning = withBalance.length ? withBalance[withBalance.length - 1].running_balance : 0;

      const nonProfitTypes = new Set(['ziswaf', 'gereja', 'warga', 'sekolah', 'pesantren', 'paud', 'eoffice', 'hris', 'undangan', 'koperasi', 'pamsimas', 'banksampah']);
      const fallbackIsNonProfit = nonProfitTypes.has(tenant && tenant.app_type);
      const dp =
        global.EnterpriseSuite && typeof global.EnterpriseSuite.getDomainProfile === 'function'
          ? global.EnterpriseSuite.getDomainProfile(tenant && tenant.app_type)
          : {
              isNonProfit: fallbackIsNonProfit,
              hideHppAndTax: fallbackIsNonProfit,
              bkuSubtitle: fallbackIsNonProfit
                ? 'Mutasi kas tercatat otomatis dari penerimaan dana, iuran/persembahan & pengeluaran operasional.'
                : 'Mutasi kas operasional tercatat otomatis dari transaksi kasir, pembayaran & pengeluaran.',
              bkuSurplusTitle: fallbackIsNonProfit ? 'Surplus Kas Periode' : 'Laba / Untung Periode',
              bkuDeficitTitle: fallbackIsNonProfit ? 'Defisit Kas Periode (Minus)' : 'Rugi / Defisit Periode (Minus)',
              bkuSurplusStatus: fallbackIsNonProfit ? 'Status: SURPLUS (Pemasukan > Pengeluaran)' : 'Status: UNTUNG / SURPLUS',
              bkuDeficitStatus: fallbackIsNonProfit ? 'Status: DEFISIT / MINUS (Pengeluaran > Pemasukan)' : 'Status: RUGI / MINUS (Pengeluaran > Pemasukan)',
              bkuNeutralStatus: fallbackIsNonProfit ? 'Status: SEIMBANG' : 'Status: IMPAS (Break Even)',
              bkuAlertTitle: fallbackIsNonProfit ? 'Catatan Defisit Kas Terdeteksi' : 'Catatan Keuangan Minus / Rugi Terdeteksi',
              bkuAlertWord: fallbackIsNonProfit ? 'DEFISIT' : 'RUGI',
            };

      container.innerHTML = `
        <div class="space-y-5">
          ${global.EnterpriseSuite ? global.EnterpriseSuite.renderEnterpriseTabsNav('bku', tenant) : ''}

          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="font-display text-lg sm:text-xl font-bold text-slate-900">Arus Kas &amp; Buku Kas Umum (BKU)</h2>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${escapeHtml(dp.bkuSubtitle)}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="cf-month-filter" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="all" ${selectedMonth === 'all' ? 'selected' : ''}>Semua Periode</option>
                ${allMonths.map((m) => `<option value="${m}" ${selectedMonth === m ? 'selected' : ''}>Periode ${m}</option>`).join('')}
              </select>
              <button type="button" id="cf-export-csv-btn" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors">
                <i data-lucide="file-spreadsheet" class="w-4 h-4 shrink-0"></i>
                <span>Ekspor Excel</span>
              </button>
              <button type="button" id="cf-print-btn" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors">
                <i data-lucide="printer" class="w-4 h-4 shrink-0"></i>
                <span>Cetak BKU</span>
              </button>
              ${
                !readOnly
                  ? `<button type="button" id="cf-add-btn" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors">
                      <i data-lucide="plus" class="w-4 h-4 shrink-0"></i>
                      <span>Catat Kas</span>
                    </button>`
                  : ''
              }
            </div>
          </div>

          <!-- KPI 4 Kolom: Pemasukan, Pengeluaran, Surplus/Defisit (atau Laba/Rugi), Saldo Berjalan -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 min-w-0">
              <div class="text-xs font-medium text-slate-500">Total Pemasukan (${selectedMonth === 'all' ? 'Semua' : selectedMonth})</div>
              <div class="font-mono text-xl sm:text-2xl font-bold text-emerald-600 tabular-nums mt-2">${formatRp(totalIn)}</div>
              <div class="text-xs text-slate-500 mt-1">${filtered.filter((r) => r.type === 'in').length} catatan masuk</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 min-w-0">
              <div class="text-xs font-medium text-slate-500">Total Pengeluaran (${selectedMonth === 'all' ? 'Semua' : selectedMonth})</div>
              <div class="font-mono text-xl sm:text-2xl font-bold text-rose-600 tabular-nums mt-2">${formatRp(totalOut)}</div>
              <div class="text-xs text-slate-500 mt-1">${filtered.filter((r) => r.type === 'out').length} catatan keluar</div>
            </div>
            <div class="rounded-xl border p-4 sm:p-5 min-w-0 ${netSaldo < 0 ? 'bg-rose-50/60 border-rose-300' : 'bg-white border-slate-200'}">
              <div class="text-xs font-semibold ${netSaldo < 0 ? 'text-rose-700' : 'text-slate-500'}">${escapeHtml(netSaldo < 0 ? dp.bkuDeficitTitle : dp.bkuSurplusTitle)}</div>
              <div class="font-mono text-xl sm:text-2xl font-bold ${netSaldo < 0 ? 'text-rose-600' : netSaldo > 0 ? 'text-emerald-600' : 'text-slate-900'} tabular-nums mt-2">${formatSignedRp(netSaldo)}</div>
              <div class="text-xs ${netSaldo < 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'} mt-1">${escapeHtml(netSaldo < 0 ? dp.bkuDeficitStatus : netSaldo > 0 ? dp.bkuSurplusStatus : dp.bkuNeutralStatus)}</div>
            </div>
            <div class="rounded-xl border p-4 sm:p-5 min-w-0 ${latestRunning < 0 ? 'bg-rose-50/60 border-rose-300' : 'bg-white border-slate-200'}">
              <div class="text-xs font-semibold ${latestRunning < 0 ? 'text-rose-700' : 'text-slate-500'}">Saldo Kas Berjalan ${latestRunning < 0 ? '(MINUS)' : ''}</div>
              <div class="font-mono text-xl sm:text-2xl font-bold ${latestRunning >= 0 ? 'text-slate-900' : 'text-rose-600'} tabular-nums mt-2">${formatRp(latestRunning)}</div>
              <div class="text-xs ${latestRunning < 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'} mt-1">${latestRunning < 0 ? 'Catatan saldo kas minus — perlu evaluasi kas' : 'Akumulasi saldo buku kas umum'}</div>
            </div>
          </div>

          ${
            netSaldo < 0 || latestRunning < 0
              ? `<div class="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3.5 flex items-start gap-3">
                  <i data-lucide="alert-triangle" class="w-5 h-5 text-rose-600 shrink-0 mt-0.5"></i>
                  <div class="text-xs sm:text-sm text-rose-900 space-y-0.5">
                    <div class="font-bold">${escapeHtml(dp.bkuAlertTitle)}</div>
                    <div>
                      ${netSaldo < 0 ? `Periode ${selectedMonth === 'all' ? 'keseluruhan' : selectedMonth} mengalami <strong>${escapeHtml(dp.bkuAlertWord)} sebesar <span class="font-mono">${formatRp(Math.abs(netSaldo))}</span></strong> karena pengeluaran (${formatRp(totalOut)}) lebih besar dari pemasukan (${formatRp(totalIn)}).` : ''}
                      ${latestRunning < 0 ? ` Saldo kas berjalan saat ini tercatat <strong>MINUS <span class="font-mono">${formatRp(latestRunning)}</span></strong>.` : ''}
                    </div>
                  </div>
                </div>`
              : ''
          }

          <!-- Chart Arus Kas -->
          <div class="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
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
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 class="font-display font-bold text-sm text-slate-900">Rincian Mutasi Buku Kas Umum</h3>
              <span class="text-xs text-slate-500 font-mono shrink-0">${filtered.length} entri</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full min-w-[640px] text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th class="py-3 px-4">Tanggal</th>
                    <th class="py-3 px-4">Ref</th>
                    <th class="py-3 px-4">Kategori &amp; Keterangan</th>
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
                      <option value="out">${dp.hideHppAndTax ? 'Pengeluaran (Kas Keluar)' : 'Pengeluaran / Rugi (Kas Keluar)'}</option>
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
                  <input type="text" name="category" placeholder="${dp.hideHppAndTax ? 'Misal: Listrik, Operasional, Konsumsi, Diakonia / Sosial' : 'Misal: Listrik, Bahan Baku, Kulakan, Operasional'}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Keterangan</label>
                  <input type="text" name="description" placeholder="Rincian mutasi kas..." required class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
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
                <p class="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">Jika pengeluaran melebihi pemasukan, sistem otomatis menandai status <strong>${dp.hideHppAndTax ? 'Defisit / Saldo Minus (-)' : 'Rugi / Saldo Minus (-)'}</strong> berwarna merah di Buku Kas Umum.</p>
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
              detail: `${row.type === 'in' ? 'Pemasukan' : 'Pengeluaran'} ${formatRp(row.amount)} · ${row.description || row.desc || row.note || '-'}`,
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
                  <div class="${netSaldo < 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}">${escapeHtml(netSaldo < 0 ? dp.bkuDeficitTitle : dp.bkuSurplusTitle)}</div>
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
            waSummary: `Ringkasan BKU ${tenant.name} (${selectedMonth === 'all' ? 'Semua Periode' : selectedMonth}):\n- Pemasukan: ${formatRp(totalIn)}\n- Pengeluaran: ${formatRp(totalOut)}\n- ${netSaldo < 0 ? dp.bkuDeficitTitle : dp.bkuSurplusTitle}: ${formatSignedRp(netSaldo)} (${netSaldo < 0 ? dp.bkuAlertWord : netSaldo > 0 ? (dp.hideHppAndTax ? 'SURPLUS' : 'UNTUNG') : 'SEIMBANG'})\n- Saldo Berjalan: ${formatRp(latestRunning)}${latestRunning < 0 ? ' (MINUS)' : ''}`,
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
    renderSettingsView(container, tenant, opts) {
      const o = opts && typeof opts === 'object' ? opts : {};
      const readOnly = typeof o.readOnly === 'boolean' ? o.readOnly : (typeof o.canEdit === 'boolean' ? !o.canEdit : false);
      const onMutate = typeof o.onMutate === 'function' ? o.onMutate : (typeof o.onUpdate === 'function' ? o.onUpdate : null);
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
                  ? `<div class="flex flex-wrap items-center gap-2">
                      <label class="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700 cursor-pointer transition-colors">
                        <i data-lucide="qr-code" class="w-3.5 h-3.5 shrink-0"></i>
                        <span>Upload QRIS Statis</span>
                        <input type="file" id="qris-file-input" accept="image/*" class="hidden" />
                      </label>
                      <button type="button" id="qris-test-btn" class="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors">
                        <i data-lucide="scan-line" class="w-3.5 h-3.5 shrink-0"></i>
                        <span>Uji QRIS (Rp 50 rb)</span>
                      </button>
                    </div>`
                  : `<button type="button" id="qris-test-btn" class="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors">
                      <i data-lucide="scan-line" class="w-3.5 h-3.5 shrink-0"></i>
                      <span>Pratinjau QRIS (Rp 50 rb)</span>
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
                      ? `<button type="button" id="tenant-reset-roles-btn" class="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                          <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 shrink-0"></i>
                          <span>Reset Standar</span>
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
                    <button type="submit" class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors">
                      <i data-lucide="save" class="w-4 h-4 shrink-0"></i>
                      <span>Simpan Pengaturan</span>
                    </button>
                  </div>`
                : ''
            }
          </form>

          ${
            tenant && tenant._isDemoSandbox
              ? `
          <!-- 5. Mode Demo Interaktif -->
          <div class="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-3">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <h3 class="font-display font-bold text-base text-slate-900">5. Pratinjau Halaman Publik &amp; Mode Demo</h3>
                <p class="text-xs text-slate-500 mt-0.5">Pengelolaan akun login staf &amp; aktivasi subdomain aktif otomatis setelah Anda berlangganan atau memiliki lisensi sendiri.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button type="button" id="tenant-open-public-page-btn" class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
                  <i data-lucide="globe" class="w-3.5 h-3.5 text-emerald-700 shrink-0"></i>
                  <span>Halaman Publik</span>
                </button>
                <button type="button" id="tenant-demo-back-mdigi-btn" class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
                  <i data-lucide="arrow-left" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>Kembali ke mdigi.my.id</span>
                </button>
              </div>
            </div>
          </div>
              `
              : `
          <!-- 5. Akun Login Subdomain -->
          <div class="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <h3 class="font-display font-bold text-base text-slate-900">5. Akun Login Subdomain (<span class="font-mono text-cyan-700 break-all">${escapeHtml(tenant.subdomain)}.mdigi.my.id</span>)</h3>
                <p class="text-xs text-slate-500 mt-0.5">Kelola akun login staf sesuai peran pada halaman login khusus subdomain Anda. Kata sandi tersimpan aman dalam bentuk hash PBKDF2.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button type="button" id="tenant-open-public-page-btn" class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
                  <i data-lucide="globe" class="w-3.5 h-3.5 text-emerald-700 shrink-0"></i>
                  <span>Halaman Publik</span>
                </button>
                <button type="button" id="tenant-open-login-page-btn" class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <i data-lucide="log-in" class="w-3.5 h-3.5 text-cyan-700 shrink-0"></i>
                  <span>Halaman Login</span>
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
              `
          }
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

      // Demo return to landing page button
      const demoBackMdigiBtn = document.getElementById('tenant-demo-back-mdigi-btn');
      if (demoBackMdigiBtn) {
        demoBackMdigiBtn.addEventListener('click', () => {
          if (global.BukasApp && typeof global.BukasApp.returnToLanding === 'function') {
            global.BukasApp.returnToLanding(tenant.id);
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
          btn.addEventListener('click', async () => {
            const uid = btn.getAttribute('data-del-tenant-user');
            const res = await API.deleteTenantUser(tenant.id, uid);
            if (res && res.error) {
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
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div class="min-w-0">
              <h1 class="font-display font-bold text-lg sm:text-xl text-slate-900 tracking-tight break-words">${escapeHtml(title || 'Beranda')}</h1>
              ${subtitle ? `<p class="text-xs sm:text-sm text-slate-500 mt-0.5 break-words">${escapeHtml(subtitle)}</p>` : ''}
            </div>
            ${
              secondaryAction || primaryAction
                ? `<div class="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
                    ${
                      secondaryAction
                        ? `<button type="button" id="${escapeHtml(secondaryAction.id || 'seller-dash-sec-btn')}" ${
                            secondaryAction.tab ? `data-seller-nav="${escapeHtml(secondaryAction.tab)}"` : ''
                          } class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors text-center leading-snug">
                            ${secondaryAction.icon ? `<i data-lucide="${escapeHtml(secondaryAction.icon)}" class="w-4 h-4 text-slate-500 shrink-0"></i>` : ''}
                            <span>${escapeHtml(secondaryAction.label)}</span>
                          </button>`
                        : ''
                    }
                    ${
                      primaryAction
                        ? `<button type="button" id="${escapeHtml(primaryAction.id || 'seller-dash-pri-btn')}" ${
                            primaryAction.tab ? `data-seller-nav="${escapeHtml(primaryAction.tab)}"` : ''
                          } class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 transition-colors shadow-sm text-center leading-snug">
                            ${primaryAction.icon ? `<i data-lucide="${escapeHtml(primaryAction.icon)}" class="w-4 h-4 shrink-0"></i>` : ''}
                            <span>${escapeHtml(primaryAction.label)}</span>
                          </button>`
                        : ''
                    }
                  </div>`
                : ''
            }
          </div>

          <!-- 1. YANG PERLU DILAKUKAN (Seller Center Action Strip) -->
          ${
            todos.length > 0
              ? `
            <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
              <div class="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-display font-bold text-sm text-slate-900">${escapeHtml(todoTitle)}</h2>
                <span class="text-[11px] text-slate-400">Klik item untuk langsung proses</span>
              </div>
              <div class="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100">
                ${todos
                  .map(
                    (t) => `
                  <button type="button" ${
                    t.tab ? `data-seller-nav="${escapeHtml(t.tab)}"` : ''
                  } class="min-w-0 w-full p-3.5 sm:px-5 sm:py-4 text-left hover:bg-slate-50/80 transition-colors group focus:outline-none">
                    <div class="font-mono text-xl sm:text-2xl font-extrabold tabular-nums truncate ${toneValClass(t.tone)} group-hover:translate-x-0.5 transition-transform">${escapeHtml(String(t.value))}</div>
                    <div class="text-xs font-semibold text-slate-700 mt-1 flex items-center justify-between gap-1">
                      <span class="truncate">${escapeHtml(t.label)}</span>
                      ${t.tab ? `<i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-300 group-hover:text-orange-600 shrink-0 transition-colors"></i>` : ''}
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
            <section class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              ${shortcuts
                .map(
                  (sc) => `
                <button type="button" data-seller-nav="${escapeHtml(sc.tab)}" class="min-w-0 w-full flex items-center gap-2.5 sm:gap-3 px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left group">
                  <div class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg ${sc.accent || 'bg-emerald-50 text-emerald-700'} flex items-center justify-center shrink-0">
                    <i data-lucide="${escapeHtml(sc.icon)}" class="w-4 h-4"></i>
                  </div>
                  <div class="min-w-0 flex-1">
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
    // Mode pengabdian masyarakat: langganan bulanan bersifat sukarela / seikhlasnya (Rp 0 dasar)
    if (platformCfg.subscription_mode !== 'fixed') return 0;
    const map = platformCfg.app_prices || {};
    if (appKey && Number(map[appKey]) > 0) return Math.round(Number(map[appKey]));
    return Math.max(0, Math.round(Number(platformCfg.price_monthly) || 0));
  }

  const DEFAULT_BUYOUT_COMPARE_PRICES = {
    // Sistem Enterprise & Kompleks (Nilai Pasar Rp 2.490.000 -> Diskon 92% jadi Rp 199.000)
    hris: 2490000,
    eoffice: 2490000,
    klinik: 2490000,
    umroh: 2490000,
    ziswaf: 2490000,
    kontraktor: 2490000,
    koperasi: 2490000,
    sekolah: 2490000,
    pesantren: 2490000,
    rtrwnet: 2490000,
    // Sistem Operasional Khusus & Multi-Modul (Nilai Pasar Rp 1.890.000 -> Diskon 89% jadi Rp 199.000)
    apotek: 1890000,
    pamsimas: 1890000,
    brilink: 1890000,
    banksampah: 1890000,
    catering: 1890000,
    gereja: 1890000,
    caferesto: 1890000,
    gym: 1890000,
    petshop: 1890000,
    olahraga: 1890000,
    kost: 1890000,
    percetakan: 1890000,
    bengkel: 1890000,
    // Sistem Kasir POS & Jasa UMKM (Nilai Pasar Rp 1.490.000 -> Diskon 87% jadi Rp 199.000)
    toko: 1490000,
    galongas: 1490000,
    companyprofile: 1890000,
    laundry: 1490000,
    bimbel: 1490000,
    paud: 1490000,
    cucimobil: 1490000,
    barbershop: 1490000,
    servishp: 1490000,
    rental: 1490000,
    tokoonline: 1490000,
    undangan: 1490000,
    warga: 1490000,
  };

  function getAppBuyoutPrice(appKey, cfg) {
    const platformCfg = cfg || (API && typeof API.getPlatformConfig === 'function' ? API.getPlatformConfig() : null) || {};
    const map = platformCfg.app_buyout_prices || {};
    if (appKey && Number(map[appKey]) > 0) return Math.round(Number(map[appKey]));
    return Math.round(Number(platformCfg.price_buyout) || 199000);
  }

  function getAppBuyoutComparePrice(appKey, cfg) {
    const platformCfg = cfg || (API && typeof API.getPlatformConfig === 'function' ? API.getPlatformConfig() : null) || {};
    const customMap = platformCfg.app_buyout_compare_prices || {};
    const price = getAppBuyoutPrice(appKey, platformCfg);
    const customVal = appKey && Number(customMap[appKey]) > 0 ? Math.round(Number(customMap[appKey])) : 0;
    const baseCompare = customVal || (appKey && DEFAULT_BUYOUT_COMPARE_PRICES[appKey]) || 1490000;
    // Pastikan harga coret selalu di atas Rp 1.000.000 dan lebih tinggi dari harga promo
    const minCompare = Math.max(1250000, baseCompare);
    if (price >= minCompare) {
      return Math.ceil((price * 2.5) / 10000) * 10000;
    }
    return minCompare;
  }

  function getAppDiscountInfo(appKey, cfg) {
    const price = getAppBuyoutPrice(appKey, cfg);
    const comparePrice = getAppBuyoutComparePrice(appKey, cfg);
    const savings = Math.max(0, comparePrice - price);
    const discountPct = comparePrice > 0 && savings > 0 ? Math.round((savings / comparePrice) * 100) : 0;
    return {
      price,
      comparePrice,
      savings,
      discountPct,
      hasDiscount: savings > 0 && discountPct > 0,
    };
  }

  function calculateTax(subtotal, cfg) {
    const platformCfg = cfg || (API && typeof API.getPlatformConfig === 'function' ? API.getPlatformConfig() : null) || {};
    const base = Math.max(0, Math.round(Number(subtotal) || 0));
    const rawRate = platformCfg.tax_rate === undefined || platformCfg.tax_rate === null ? 0 : Number(platformCfg.tax_rate);
    const enabled = platformCfg.tax_enabled === true && Number.isFinite(rawRate) && rawRate > 0;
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
  global.getAppBuyoutComparePrice = getAppBuyoutComparePrice;
  global.getAppDiscountInfo = getAppDiscountInfo;
  global.calculateTax = calculateTax;
  global.formatDateID = formatDateID;
  global.daysRemaining = daysRemaining;
  global.getTenantStatus = getTenantStatus;
  global.normalizePhone = normalizePhone;
  global.buildWaUrl = buildWaUrl;
  global.escapeHtml = escapeHtml;
  global.sanitizeLogoUrl = sanitizeLogoUrl;
  global.sanitizeExternalUrl = sanitizeExternalUrl;
  global.refreshIcons = refreshIcons;
  global.todayISO = todayISO;
  global.offsetDateISO = offsetDateISO;
  global.currentMonthISO = currentMonthISO;

  // Boot theme manager immediately
  ThemeManager.init();
})(window);
